-- 훈련 영상 촬영 동의를 스파링 안전 동의서에서 떼어 「동의하고 찍기」 한 번으로 (2026-12-22 22:00 대표님 「그렇게하자」 · 문서 64)
--   · 한 줄 = 한 번의 결정(켬 · 거둠) · 가장 새 결정이 이긴다. 스파링 안전 동의서(부상 · 건강)는 그대로 sparring_consents.
--   · 만 18세 미만은 여기로 동의할 수 없다 — 보호자가 함께 쓰는 동의서(sparring_consents)로만. 거두는 것은 누구나.
create table if not exists public.sparvid_film_consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  ok boolean not null,
  adult_ok boolean not null default false,
  terms text not null default 'fc1',
  created_at timestamptz not null default now()
);
create index if not exists sparvid_film_consents_user_idx on public.sparvid_film_consents (user_id, created_at desc);
alter table public.sparvid_film_consents enable row level security;
revoke all on public.sparvid_film_consents from public, anon, authenticated;
grant all on public.sparvid_film_consents to service_role;

create or replace function public._sparvid_film_check(_uid uuid)
 returns text
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  c record;
  f record;
  v_has boolean;
  v_f boolean;
  v_age int := public._sparvid_age(_uid);
begin
  select s.status, s.video_ok, s.minor_under14, s.is_minor, s.guardian_name, s.created_at into c
    from public.sparring_consents s where s.user_id = _uid
   order by s.created_at desc limit 1;
  v_has := found;
  select x.ok, x.adult_ok, x.created_at into f
    from public.sparvid_film_consents x where x.user_id = _uid
   order by x.created_at desc, x.id desc limit 1;
  v_f := found;

  if v_age is not null and v_age < 14 then return '14세 미만'; end if;
  if v_has and c.status = 'revoked' then return '동의 철회'; end if;
  -- 한 번 누르기 동의가 더 새것이면 그쪽 결정
  if v_f and (not v_has or f.created_at >= c.created_at) then
    if not f.ok then return '영상 동의 없음'; end if;
    if v_has and coalesce(c.minor_under14, false) and v_age is null then return '14세 미만'; end if;
    if (v_age is not null and v_age >= 18) or (v_age is null and f.adult_ok and not (v_has and coalesce(c.is_minor, false))) then
      return null;
    end if;
    -- 18세 미만은 보호자가 함께 쓴 동의서로만 판단한다(아래)
  end if;
  if not v_has then return '동의서 없음'; end if;
  if not coalesce(c.video_ok, false) then return '영상 동의 없음'; end if;
  if coalesce(c.minor_under14, false) then return '14세 미만'; end if;
  if (coalesce(c.is_minor, false) or (v_age is not null and v_age < 18))
     and coalesce(trim(c.guardian_name), '') = '' then
    return '보호자 동의 없음';
  end if;
  return null;
end $function$;

-- 내 촬영 동의 — on(찍을 수 있음) · quick(한 번 누르기로 동의할 수 있음) · need_adult(생년월일이 없어 만 18세 이상인지 물어야 함)
create or replace function public.sparvid_film_my()
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  me uuid := auth.uid();
  v_age int;
  v_block text;
  v_kind text;
  v_minor boolean;
  v_status text;
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  v_age := public._sparvid_age(me);
  v_block := public._sparvid_film_check(me);
  select p.account_kind into v_kind from public.profiles p where p.user_id = me order by (p.merged_into is null) desc limit 1;
  select coalesce(s.is_minor, false) or coalesce(s.minor_under14, false), s.status into v_minor, v_status
    from public.sparring_consents s where s.user_id = me order by s.created_at desc limit 1;
  return jsonb_build_object(
    'on', v_block is null,
    'block', v_block,
    'quick', coalesce(v_kind, '') <> 'guardian' and coalesce(v_status, '') <> 'revoked'
             and case when v_age is null then not coalesce(v_minor, false) else v_age >= 18 end,
    'need_adult', v_age is null);
end $function$;

-- 동의 · 거두기. 거두면 내가 나온 링 카메라 영상도 내린다(동의서 문구 「동의를 거두면 영상을 내립니다」와 같게).
create or replace function public.sparvid_film_set(_ok boolean, _adult boolean default false)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  me uuid := auth.uid();
  v_ok boolean := coalesce(_ok, false);
  v_my jsonb;
  v_n int := 0;
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  if v_ok then
    v_my := public.sparvid_film_my();
    if not (v_my ->> 'quick')::boolean then
      raise exception '만 18세 미만은 보호자와 함께 동의서를 써 주세요';
    end if;
    if (v_my ->> 'need_adult')::boolean and not coalesce(_adult, false) then
      raise exception '만 18세 이상인지 확인해 주세요';
    end if;
  end if;
  insert into public.sparvid_film_consents (user_id, ok, adult_ok, terms, created_at)
  values (me, v_ok, v_ok and coalesce(_adult, false), 'fc1', clock_timestamp());
  if not v_ok then
    update public.member_videos v
       set status = 'deleted', deleted_at = now(), delete_reason = '촬영 동의를 거둬 지움'
     where v.provider = 'storage' and v.added_via = 'recorder' and v.status <> 'deleted'
       and exists (select 1 from public.member_video_people p where p.video_id = v.id and p.user_id = me);
    get diagnostics v_n = row_count;
  end if;
  return jsonb_build_object('ok', true, 'on', public._sparvid_film_check(me) is null, 'removed', v_n);
end $function$;

revoke all on function public.sparvid_film_my() from public, anon;
revoke all on function public.sparvid_film_set(boolean, boolean) from public, anon;
grant execute on function public.sparvid_film_my() to authenticated, service_role;
grant execute on function public.sparvid_film_set(boolean, boolean) to authenticated, service_role;

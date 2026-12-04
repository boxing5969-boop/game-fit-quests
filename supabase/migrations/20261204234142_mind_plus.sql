-- 153 마음 지도 — 성향 검사 2부 (2026-12-04 대표님 「요즘 유행하는 안정형 불안형 등등 … 심리테스트 더 추가 하자」
--   → 회원 + 코치 둘 다 · 관계 스타일(애착) · 운동 동기 · 힘들 때 반응 · 에니어그램). 문항 · 채점: supabase/functions/_shared/mindPlus.ts
--   새 표 1 · 새 함수만(기존 함수 그대로).
--   보는 사람: 본인(답 · 결과) · 회원 결과 = 그 회원을 지도하는 코치님 · 지점장님 · 대표님(_member_style_can_view — 1부 지도 카드와 같은 범위)
--             · 코치님 결과 = 대표님만(_strategy_hq — 코치 성향 카드와 같은 범위). 다른 사람에겐 답 원문을 주지 않는다.

create table if not exists public.mind_plus_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  answers jsonb not null,
  scores jsonb not null,
  version int not null default 1,
  consent_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.mind_plus_profiles enable row level security;
revoke all on public.mind_plus_profiles from anon, authenticated;

create or replace function public._mind_plus_json(p public.mind_plus_profiles, p_self boolean)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('scores', p.scores, 'version', p.version, 'consent_at', p.consent_at, 'updated_at', p.updated_at)
         || case when p_self then jsonb_build_object('answers', p.answers) else '{}'::jsonb end;
$$;

create or replace function public.mind_plus_me()
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare v_uid uuid := auth.uid(); p public.mind_plus_profiles;
begin
  if v_uid is null then return jsonb_build_object('on', false); end if;
  select * into p from public.mind_plus_profiles where user_id = v_uid;
  return jsonb_build_object('on', true, 'profile', case when found then public._mind_plus_json(p, true) end);
end $$;

-- 저장 — 48문항 모두(1~5) · 동의 필수. 점수는 화면이 같은 채점 파일로 만든 것을 받는다(본인 답이라 본인 책임 · 모양만 본다)
create or replace function public.mind_plus_save(p_answers jsonb, p_scores jsonb, p_consent boolean)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_uid uuid := auth.uid(); v_n int; v_bad int;
begin
  if v_uid is null then raise exception '다시 로그인해 주세요'; end if;
  if not coalesce(p_consent, false) then raise exception '동의해야 저장할 수 있어요'; end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then raise exception '답이 비었어요'; end if;
  select count(*), count(*) filter (where jsonb_typeof(value) <> 'number' or value::text !~ '^[1-5]$')
    into v_n, v_bad from jsonb_each(p_answers);
  if v_n <> 48 or v_bad > 0 then raise exception '48문항을 모두 1~5로 골라 주세요'; end if;
  if p_scores is null or jsonb_typeof(p_scores) <> 'object' or not (p_scores ? 'attach' and p_scores ? 'motive' and p_scores ? 'stress' and p_scores ? 'ennea') then
    raise exception '결과를 만들지 못했어요';
  end if;
  insert into public.mind_plus_profiles (user_id, answers, scores, consent_at)
  values (v_uid, p_answers, p_scores, now())
  on conflict (user_id) do update set answers = excluded.answers, scores = excluded.scores, consent_at = now(), updated_at = now();
  -- 회원 1부 지도 카드는 2부 결과를 함께 넣어 다시 만든다(코치님이 열면 · Edge member-style)
  update public.member_style_profiles set card = null, card_at = null where user_id = v_uid and card is not null;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.mind_plus_clear()
returns void language sql security definer set search_path to 'public' as $$
  delete from public.mind_plus_profiles where user_id = auth.uid();
  update public.member_style_profiles set card = null, card_at = null where user_id = auth.uid() and card is not null;
$$;

-- 다른 사람 결과(점수 · 유형만) — 회원은 지도하는 분, 코치님은 대표님만
create or replace function public.mind_plus_view(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare v_uid uuid := auth.uid(); p public.mind_plus_profiles; v_staff boolean;
begin
  if v_uid is null or p_user is null then return jsonb_build_object('ok', false); end if;
  v_staff := public._strategy_staff(p_user);
  if not ((v_staff and public._strategy_hq(v_uid)) or (not v_staff and public._member_style_can_view(v_uid, p_user))) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  select * into p from public.mind_plus_profiles where user_id = p_user;
  return jsonb_build_object('ok', true, 'profile', case when found then public._mind_plus_json(p, false) end);
end $$;

revoke all on function public._mind_plus_json(public.mind_plus_profiles, boolean) from public, anon, authenticated;
revoke all on function public.mind_plus_me() from public, anon;
revoke all on function public.mind_plus_save(jsonb, jsonb, boolean) from public, anon;
revoke all on function public.mind_plus_clear() from public, anon;
revoke all on function public.mind_plus_view(uuid) from public, anon;
grant execute on function public.mind_plus_me() to authenticated;
grant execute on function public.mind_plus_save(jsonb, jsonb, boolean) to authenticated;
grant execute on function public.mind_plus_clear() to authenticated;
grant execute on function public.mind_plus_view(uuid) to authenticated;

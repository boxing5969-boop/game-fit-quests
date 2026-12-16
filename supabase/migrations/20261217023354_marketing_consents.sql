-- 📨 광고성 정보 수신 동의 — 앱 알림 · 문자 · 카카오톡 따로 (2026-12-17 대표님 「추천대로 하자」 · 문서 93)
--   필수: 개인정보 수집·이용(privacy) · 선택: 광고 수신(push · sms · kakao, 처음엔 모두 꺼짐).
--   처음 한 번 + 동의한 지 23개월이 지나면 다시 확인(정보통신망법 제50조 제8항 · 2년마다 확인).
--   화면은 표를 직접 쓰지 못한다 — get_my_marketing_consent · set_my_marketing_consent 만.
--   기록(marketing_consent_log)은 쌓기만(고치기 · 지우기 없음). 처리 결과는 알림함에 한 통(같은 법 제50조 제7항).
--   153OS 는 Edge os-consent(X-Partner-Key)로 번호별 동의를 읽어 광고 문자를 거른다 — 앱에서 답한 회원은 앱 답이 이긴다.
--   앱 알림 광고(os_push_receive kind 'ad')는 push = false 인 회원에게 넣지 않는다.

create table if not exists public.marketing_consents (
  user_id uuid primary key references auth.users(id) on delete cascade,
  push boolean not null default false,
  sms boolean not null default false,
  kakao boolean not null default false,
  push_at timestamptz,
  sms_at timestamptz,
  kakao_at timestamptz,
  privacy_at timestamptz,
  version text not null,
  answered_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.marketing_consents enable row level security;
drop policy if exists marketing_consents_self_read on public.marketing_consents;
create policy marketing_consents_self_read on public.marketing_consents
  for select to authenticated using (user_id = auth.uid());

create table if not exists public.marketing_consent_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  item text not null check (item in ('privacy', 'push', 'sms', 'kakao')),
  agreed boolean not null,
  version text not null,
  source text not null check (source in ('first', 'settings', 'reconfirm')),
  created_at timestamptz not null default now()
);
create index if not exists marketing_consent_log_user_idx on public.marketing_consent_log (user_id, created_at desc);
alter table public.marketing_consent_log enable row level security;
drop policy if exists marketing_consent_log_self_read on public.marketing_consent_log;
create policy marketing_consent_log_self_read on public.marketing_consent_log
  for select to authenticated using (user_id = auth.uid());

revoke all on public.marketing_consents from anon;
revoke all on public.marketing_consent_log from anon;
revoke insert, update, delete, truncate on public.marketing_consents from authenticated;
revoke insert, update, delete, truncate on public.marketing_consent_log from authenticated;
grant select on public.marketing_consents to authenticated;
grant select on public.marketing_consent_log to authenticated;
grant all on public.marketing_consents to service_role;
grant all on public.marketing_consent_log to service_role;

-- 내 동의 — 답한 적이 없으면 answered false. reconfirm = 동의한 지 23개월이 지난 항목이 있음(다시 확인할 때)
create or replace function public.get_my_marketing_consent()
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  select case when auth.uid() is null then null else coalesce((
    select jsonb_build_object(
      'answered', true,
      'push', c.push, 'sms', c.sms, 'kakao', c.kakao,
      'push_at', c.push_at, 'sms_at', c.sms_at, 'kakao_at', c.kakao_at,
      'privacy_at', c.privacy_at, 'answered_at', c.answered_at, 'version', c.version,
      'reconfirm', c.privacy_at is null
        or (c.push and c.push_at < now() - interval '23 months')
        or (c.sms and c.sms_at < now() - interval '23 months')
        or (c.kakao and c.kakao_at < now() - interval '23 months'))
      from public.marketing_consents c where c.user_id = auth.uid()),
    jsonb_build_object('answered', false, 'push', false, 'sms', false, 'kakao', false, 'reconfirm', false)) end
$$;
revoke all on function public.get_my_marketing_consent() from public, anon;
grant execute on function public.get_my_marketing_consent() to authenticated, service_role;

-- 동의 저장 — 처음(first) · 다시 확인(reconfirm)은 필수(개인정보)가 꼭 true. 설정(settings)은 고른 것만 바꾼다(null = 그대로).
--   기록: 처음 · 다시 확인은 네 항목 모두(안 받음도 기록 = 고른 증거) · 설정은 바뀐 항목만.
--   처리 결과 알림: 처음 · 다시 확인 · 바뀐 것이 있을 때 알림함에 한 통(보낸 곳 · 처리 시각 · 항목별 받음/안 받음 · 바꾸는 곳).
create or replace function public.set_my_marketing_consent(
  p_privacy boolean,
  p_push boolean,
  p_sms boolean,
  p_kakao boolean,
  p_source text default 'settings'
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_ver constant text := '2026-12-17';
  v_src text := case when p_source in ('first', 'settings', 'reconfirm') then p_source else 'settings' end;
  v_now timestamptz := now();
  v_old public.marketing_consents%rowtype;
  v_has_old boolean;
  v_push boolean; v_sms boolean; v_kakao boolean;
  v_full boolean;
  v_changed int := 0;
  v_when text;
begin
  if v_uid is null then
    raise exception '로그인이 필요해요' using errcode = '42501';
  end if;
  select * into v_old from public.marketing_consents where user_id = v_uid for update;
  v_has_old := found;
  if not v_has_old and v_src = 'settings' then
    v_src := 'first';
  end if;
  v_full := v_src in ('first', 'reconfirm');
  if v_full and p_privacy is not true then
    raise exception '필수 항목에 동의해 주세요' using errcode = '22023';
  end if;

  v_push := coalesce(p_push, case when v_has_old then v_old.push end, false);
  v_sms := coalesce(p_sms, case when v_has_old then v_old.sms end, false);
  v_kakao := coalesce(p_kakao, case when v_has_old then v_old.kakao end, false);

  insert into public.marketing_consents as c
    (user_id, push, sms, kakao, push_at, sms_at, kakao_at, privacy_at, version, answered_at, updated_at)
  values (
    v_uid, v_push, v_sms, v_kakao,
    case when v_push then v_now end,
    case when v_sms then v_now end,
    case when v_kakao then v_now end,
    v_now, v_ver, v_now, v_now)
  on conflict (user_id) do update set
    push = excluded.push,
    sms = excluded.sms,
    kakao = excluded.kakao,
    push_at = case when not excluded.push then null when v_full or not c.push then v_now else c.push_at end,
    sms_at = case when not excluded.sms then null when v_full or not c.sms then v_now else c.sms_at end,
    kakao_at = case when not excluded.kakao then null when v_full or not c.kakao then v_now else c.kakao_at end,
    privacy_at = case when v_full or c.privacy_at is null then v_now else c.privacy_at end,
    version = excluded.version,
    answered_at = v_now,
    updated_at = v_now;

  if v_full then
    insert into public.marketing_consent_log (user_id, item, agreed, version, source)
    values (v_uid, 'privacy', true, v_ver, v_src),
           (v_uid, 'push', v_push, v_ver, v_src),
           (v_uid, 'sms', v_sms, v_ver, v_src),
           (v_uid, 'kakao', v_kakao, v_ver, v_src);
    v_changed := 4;
  else
    insert into public.marketing_consent_log (user_id, item, agreed, version, source)
    select v_uid, x.item, x.agreed, v_ver, v_src
      from (values ('push', v_push, v_old.push), ('sms', v_sms, v_old.sms), ('kakao', v_kakao, v_old.kakao)) as x(item, agreed, was)
     where x.agreed is distinct from x.was;
    get diagnostics v_changed = row_count;
  end if;

  if v_changed > 0 then
    v_when := to_char(v_now at time zone 'Asia/Seoul', 'YYYY"년" FMMM"월" FMDD"일" HH24:MI');
    insert into public.notifications (user_id, title, body, link)
    values (
      v_uid,
      '광고 수신 동의 처리 결과',
      '153복싱짐이 ' || v_when || '에 처리했어요.' || E'\n'
        || '· 앱 알림: ' || case when v_push then '받음' else '안 받음' end || E'\n'
        || '· 문자: ' || case when v_sms then '받음' else '안 받음' end || E'\n'
        || '· 카카오톡: ' || case when v_kakao then '받음' else '안 받음' end || E'\n'
        || '설정 > 광고 수신에서 언제든 바꿀 수 있어요.',
      '/settings?focus=ad-consent');
  end if;

  return public.get_my_marketing_consent();
end;
$$;
revoke all on function public.set_my_marketing_consent(boolean, boolean, boolean, boolean, text) from public, anon;
grant execute on function public.set_my_marketing_consent(boolean, boolean, boolean, boolean, text) to authenticated, service_role;

-- os_push_receive — 2026-11-05 정의(20261105113026) 위에 광고 거름 한 줄만 더함
CREATE OR REPLACE FUNCTION public.os_push_receive(p_rows jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_re constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_ack uuid[];
  v_inserted int := 0;
  v_dup int := 0;
  v_skipped int := 0;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    return jsonb_build_object('ack', '[]'::jsonb, 'inserted', 0, 'dup', 0, 'skipped', 0);
  end if;

  create temporary table if not exists _os_push_in (
    rid uuid primary key, mid uuid, uid uuid, kind text, title text, body text, link text
  ) on commit drop;
  truncate _os_push_in;

  insert into _os_push_in (rid, mid, uid, kind, title, body, link)
  select distinct on (lower(e->>'recipient_id'))
         (e->>'recipient_id')::uuid,
         case when coalesce(e->>'message_id', '') ~ v_re then (e->>'message_id')::uuid end,
         case when coalesce(e->>'user_id', '') ~ v_re then (e->>'user_id')::uuid end,
         case when e->>'kind' = 'ad' then 'ad' else 'info' end,
         left(coalesce(nullif(btrim(e->>'title'), ''), '153복싱짐 소식'), 120),
         left(coalesce(e->>'body', ''), 1500),
         -- 앱 안 경로만(os-push-pull logic.ts mapOsLink 가 만든 것) — push-send safePath 와 같은 모양 · 300자까지.
         --   PostgreSQL 정규식 반복은 255까지라 길이는 char_length 로 따로 본다(2026-11-03 고침 — 예전 '{0,298}' 은 줄마다 오류)
         case when char_length(coalesce(e->>'link', '')) between 2 and 300
                   and coalesce(e->>'link', '') ~ '^/[^/\\\s][^\\\s]*$' then e->>'link' end
    from jsonb_array_elements(p_rows) e
   where jsonb_typeof(e) = 'object' and coalesce(e->>'recipient_id', '') ~ v_re
   order by lower(e->>'recipient_id');

  select coalesce(array_agg(rid), '{}') into v_ack from _os_push_in;

  -- 앱에 없는 계정 → 넣지 않고 받은 것으로만
  update _os_push_in i set uid = null where i.uid is not null and not exists (select 1 from auth.users u where u.id = i.uid);

  -- 처음 보는 줄만(겹쳐 돈 다른 실행이 먼저 넣은 줄은 on conflict 가 기다렸다가 건너뛴다) → 그 줄만 알림함에.
  -- 알림은 문장 하나로 넣는다 → 트리거(문장마다)가 push-send 를 한 번만 부른다
  with fresh as (
    insert into public.os_push_inbox (recipient_id, message_id, user_id, kind)
    select rid, mid, uid, kind from _os_push_in
    on conflict (recipient_id) do nothing
    returning recipient_id, user_id
  ), mark as (
    update _os_push_in i set kind = 'fresh:' || i.kind from fresh f where f.recipient_id = i.rid returning i.rid
  )
  insert into public.notifications (user_id, title, body, link)
  select i.uid,
         -- 153OS 자리표 {마일리지} → 이 회원의 지금 잔액 '20,000점' (2026-11-05 만료 안내 · 자리표가 없으면 그대로)
         case when strpos(i.title, '{마일리지}') > 0
              then replace(i.title, '{마일리지}', to_char(public.mileage_balance(i.uid), 'FM999,999,990') || '점')
              else i.title end,
         case when strpos(i.body, '{마일리지}') > 0
              then replace(i.body, '{마일리지}', to_char(public.mileage_balance(i.uid), 'FM999,999,990') || '점')
              else i.body end,
         i.link
    from _os_push_in i join fresh f on f.recipient_id = i.rid
   where f.user_id is not null
     -- 광고 알림은 앱에서 「앱 알림으로 광고 안 받음」을 고른 회원에게 넣지 않는다 (2026-12-17 · marketing_consents · 문서 93)
     --   (이 문장 안에서 i.kind 는 아직 'ad' — 위 mark 의 'fresh:' 는 다음 문장부터 보인다)
     and not (i.kind = 'ad' and exists (select 1 from public.marketing_consents c where c.user_id = i.uid and c.push = false));
  get diagnostics v_inserted = row_count;

  select count(*) filter (where kind not like 'fresh:%'),
         count(*) filter (where kind like 'fresh:%' and uid is null)
           + count(*) filter (where kind = 'fresh:ad' and uid is not null
                                and exists (select 1 from public.marketing_consents c where c.user_id = _os_push_in.uid and c.push = false))
    into v_dup, v_skipped
    from _os_push_in;

  return jsonb_build_object('ack', to_jsonb(v_ack), 'inserted', v_inserted, 'dup', v_dup, 'skipped', v_skipped);
end;
$function$;

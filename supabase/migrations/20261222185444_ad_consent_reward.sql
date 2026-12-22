-- 📨 광고 수신 동의 감사 마일리지 (2026-12-22 대표님 「추천대로 가자」 · 문서 93)
--   광고 소식을 하나라도(앱 알림 · 문자 · 카카오톡) 받기로 하면 처음 한 번 153 마일리지 3,000.
--   억지 동의는 받지 않는다 — 개인정보 보호법 제22조 제5항(선택 동의를 안 했다고 서비스를 거부하지 않음) ·
--   정보통신망법 제50조: 선택 칸은 처음에 모두 꺼짐 · 「필수만 동의」 단추를 같은 크기로 · 거두어도 마일리지를 되가져가지 않는다.
--   한 사람 한 번 = grant_mileage idem_key 'ad-consent:<uid>' (거뒀다가 다시 동의해도 다시 주지 않음).
--   대상에서 빼는 계정: 지도진 · 운영진(user_roles) · 만 14세 미만(키즈 포함 — 광고 동의는 보호자 몫) · 합친 계정.
--   홈 권유 카드 접기: 1번째 7일 · 2번째 30일 · 3번째부터 다시 안 띄움 (전자상거래법 반복간섭 예외 — 7일 이상 보지 않기).
--   먼저 동의해 두신 회원에게도 같은 마일리지를 한 번 드린다(아래 맨 끝 · 같은 idem_key 라 두 번 들어가지 않음).

-- 1) 홈 권유 카드 접기 기록 — 화면은 함수로만 (정책 없음)
create table if not exists public.ad_consent_offer (
  user_id uuid primary key references auth.users(id) on delete cascade,
  dismiss_count int not null default 0,
  hidden_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.ad_consent_offer enable row level security;
revoke all on public.ad_consent_offer from anon, authenticated;

-- 2) 받을 수 있는 마일리지 — 못 받는 계정은 0
create or replace function public._ad_reward_amount(p_uid uuid)
returns integer
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
  select case
    when p_uid is null then 0
    when not exists (select 1 from public.profiles p where p.user_id = p_uid) then 0
    when exists (
      select 1 from public.profiles p
       where p.user_id = p_uid
         and (coalesce(p.is_staff, false)
              or p.merged_into is not null
              or coalesce(public._kids_age(p.birth_date) < 14, false))) then 0
    when exists (
      select 1 from public.user_roles r
       where r.user_id = p_uid and r.role in ('super_admin', 'admin', 'branch_manager', 'coach')) then 0
    else 3000
  end;
$function$;

-- 3) 화면에 넘길 혜택 상태 (받을 점수 · 받았는지 · 홈 카드 접힘)
create or replace function public._ad_reward_state(p_uid uuid)
returns jsonb
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
  select jsonb_build_object(
    'reward_amount', public._ad_reward_amount(p_uid),
    'reward_got', exists (select 1 from public.mileage_ledger l where l.idem_key = 'ad-consent:' || p_uid::text),
    'offer_hidden_until', (select o.hidden_until from public.ad_consent_offer o where o.user_id = p_uid),
    'offer_dismiss_count', coalesce((select o.dismiss_count from public.ad_consent_offer o where o.user_id = p_uid), 0));
$function$;

revoke all on function public._ad_reward_amount(uuid) from public, anon, authenticated;
revoke all on function public._ad_reward_state(uuid) from public, anon, authenticated;

-- 4) 내 동의 — 혜택 상태를 덧붙인다 (나머지는 그대로)
create or replace function public.get_my_marketing_consent()
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$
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
    jsonb_build_object('answered', false, 'push', false, 'sms', false, 'kakao', false, 'reconfirm', false))
    || public._ad_reward_state(auth.uid()) end
$function$;

-- 5) 동의 저장 — 하나라도 받기로 하면 처음 한 번 마일리지 · 처리 결과 알림에 한 줄 · 응답에 rewarded_now
create or replace function public.set_my_marketing_consent(p_privacy boolean, p_push boolean, p_sms boolean, p_kakao boolean, p_source text DEFAULT 'settings'::text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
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
  v_reward int := 0;
  v_rewarded boolean := false;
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

  -- 광고 소식을 하나라도 받기로 했으면 처음 한 번 감사 마일리지 (거두어도 되가져가지 않음)
  if v_push or v_sms or v_kakao then
    v_reward := public._ad_reward_amount(v_uid);
    if v_reward > 0 then
      v_rewarded := public.grant_mileage(v_uid, 'adjust', v_reward, '광고 소식 받기 동의 감사', 'ad-consent:' || v_uid::text);
    end if;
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
        || case when v_rewarded then '· 동의 감사 153 마일리지 ' || to_char(v_reward, 'FM999,999') || '점을 드렸어요.' || E'\n' else '' end
        || '설정 > 광고 수신에서 언제든 바꿀 수 있어요.',
      '/settings?focus=ad-consent');
  end if;

  return public.get_my_marketing_consent()
    || jsonb_build_object('rewarded_now', v_rewarded, 'rewarded_amount', case when v_rewarded then v_reward else 0 end);
end;
$function$;

-- 6) 홈 권유 카드 접기 — 1번째 7일 · 2번째 30일 · 3번째부터 다시 안 띄움
create or replace function public.dismiss_ad_consent_offer()
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception '로그인이 필요해요' using errcode = '42501';
  end if;
  insert into public.ad_consent_offer as o (user_id, dismiss_count, hidden_until, updated_at)
  values (v_uid, 1, now() + interval '7 days', now())
  on conflict (user_id) do update set
    dismiss_count = o.dismiss_count + 1,
    hidden_until = case
      when o.dismiss_count + 1 >= 3 then 'infinity'::timestamptz
      when o.dismiss_count + 1 = 2 then now() + interval '30 days'
      else now() + interval '7 days' end,
    updated_at = now();
  return public.get_my_marketing_consent();
end;
$function$;

revoke all on function public.dismiss_ad_consent_offer() from public, anon;
grant execute on function public.dismiss_ad_consent_offer() to authenticated;

-- 7) 먼저 동의해 두신 회원께도 한 번 (같은 idem_key — 두 번 들어가지 않음)
do $backfill$
declare
  r record;
  v_amt int;
  v_n int := 0;
begin
  for r in select c.user_id from public.marketing_consents c where c.push or c.sms or c.kakao loop
    v_amt := public._ad_reward_amount(r.user_id);
    if v_amt > 0 and public.grant_mileage(r.user_id, 'adjust', v_amt, '광고 소식 받기 동의 감사', 'ad-consent:' || r.user_id::text) then
      insert into public.notifications (user_id, title, body, link)
      values (
        r.user_id,
        '광고 소식 받기 감사 마일리지',
        '광고 소식 받기에 먼저 동의해 주셔서 감사해요. 153 마일리지 ' || to_char(v_amt, 'FM999,999') || '점을 드렸어요.' || E'\n'
          || '광고 수신은 설정 > 광고 수신에서 언제든 바꿀 수 있고, 바꿔도 마일리지는 그대로예요.',
        '/mypage');
      v_n := v_n + 1;
    end if;
  end loop;
  raise notice '광고 수신 동의 감사 마일리지 — 먼저 동의한 회원 %명', v_n;
end
$backfill$;

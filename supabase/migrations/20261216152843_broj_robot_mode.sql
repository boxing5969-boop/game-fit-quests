-- 브로제이 자동 입력 — 실행 방식 옵션 (2026-12-17 대표님 「클로드 크롬으로 진행하는게 초기버전 자동입력이였지? 이것도 옵션으로 넣어놓자~」)
--   program         프로그램만 — 클로드 사용량 0
--   program_claude  프로그램 → 막히면 클로드 크롬(기본) — 프로그램이 실패로 남긴 건만 대표님 PC 크롬의 클로드 로봇(.153broj\robot-prompt.md)이 바로 이어서 넣는다
--   claude          클로드 크롬만(처음 방식) — 문지기가 프로그램 대신 클로드 로봇을 깨운다 · 07:12 · 23:12 프로그램 회차는 쉰다
-- 바꾸기: 관리자 broj_robot_mode_set(p_mode) · 읽기: broj_robot_mode_get() (앱 「브로제이」 칸 스위치용) · 로봇: broj_robot_mode(p_key)

alter table public.broj_entry_settings
  add column if not exists robot_mode text not null default 'program_claude'
  check (robot_mode in ('program', 'program_claude', 'claude'));

-- 1) 문지기 — 깨울 때 실행 방식도 알려 준다(나머지는 20261216150914_broj_watch_retry 그대로)
create or replace function public.broj_watch_due(p_token text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_hash text;
  s public.broj_entry_settings%rowtype;
  v_key text;
  q jsonb;
  w jsonb;
  n jsonb;
  v_ids text[];
  v_new text[];
  v_retry text[];
  v_hour int;
begin
  select value into v_hash from public.internal_sync_config where key = 'broj_watch_token';
  if v_hash is null or p_token is null or length(p_token) < 32
     or encode(extensions.digest(p_token, 'sha256'), 'hex') <> v_hash then
    raise exception 'FORBIDDEN';
  end if;

  select * into s from public.broj_entry_settings where id = 1;
  if not found or not s.instant_enabled then
    return jsonb_build_object('due', false, 'why', 'off');
  end if;
  if not (s.enabled or s.refund_mode <> 'off' or s.hold_enabled) then
    return jsonb_build_object('due', false, 'why', 'off');
  end if;

  v_hour := extract(hour from (now() at time zone 'Asia/Seoul'))::int;
  if v_hour < 7 or v_hour >= 23 then
    return jsonb_build_object('due', false, 'why', 'night');
  end if;

  if exists (select 1 from public.broj_runs r where r.finished_at is null and r.started_at > now() - interval '25 minutes') then
    return jsonb_build_object('due', false, 'why', 'running');
  end if;

  select key into v_key from public.broj_photo_export_key where id = 1;
  q := public.broj_entry_pending(v_key);
  w := public.kwsa_broj_pending(v_key);
  n := public.naver_broj_pending(v_key);

  select coalesce(array_agg(distinct x order by x), '{}') into v_ids from (
    select 'o:' || (o->>'order_id') x
      from jsonb_array_elements(coalesce(q->'orders', '[]')) o
     where coalesce(jsonb_array_length(o->'desk'), 0) = 0
    union all
    select 'c:' || (c->>'order_id') from jsonb_array_elements(coalesce(q->'cancels', '[]')) c
    union all
    select 'r:' || (r->>'order_id') from jsonb_array_elements(coalesce(q->'refunds', '[]')) r
    union all
    select 'h:' || (h->>'request_id') from jsonb_array_elements(coalesce(q->'holds', '[]')) h
     where coalesce(jsonb_array_length(h->'desk'), 0) = 0
    union all
    select 'k:' || (k->>'phone') from jsonb_array_elements(coalesce(w->'rows', '[]')) k
     where coalesce(k->>'gender', '') <> ''
    union all
    select 'n:' || (r->>'id') from jsonb_array_elements(coalesce(n->'rows', '[]')) r
     where coalesce(jsonb_array_length(r->'desk'), 0) = 0
  ) t where x is not null;

  select coalesce(array_agg(x), '{}') into v_new from unnest(v_ids) x where not (x = any (s.watch_seen));

  if cardinality(v_new) = 0 then
    -- 12/17: 실패한 건 다시 — 마지막 실패에서 20분 지난 건(3번 미만 · 지금 할 일 목록에 있는 것)
    --        회차 사이 20분 · 하루 6회차까지 · 브로제이 로그인 풀림으로 멈춘 회차가 3시간 안에 있으면 쉰다
    select coalesce(array_agg(x), '{}') into v_retry from (
      select 'o:' || e.order_id::text x from public.broj_entries e
       where e.status = 'failed' and e.attempts < 3 and e.updated_at < now() - interval '20 minutes'
      union all
      select 'h:' || h.request_id::text from public.broj_hold_entries h
       where h.status = 'failed' and h.attempts < 3 and h.updated_at < now() - interval '20 minutes'
      union all
      select 'k:' || r.phone from public.promo_roster r
       where r.broj_status = 'failed' and r.broj_attempts < 3 and r.updated_at < now() - interval '20 minutes'
      union all
      select 'n:' || c.id::text from public.naver_pay_claims c
       where c.broj_status = 'failed' and c.broj_attempts < 3 and c.updated_at < now() - interval '20 minutes'
    ) t where x = any (v_ids);

    if cardinality(v_retry) > 0
       and not exists (select 1 from public.broj_runs r where r.started_at > now() - interval '20 minutes')
       and not exists (select 1 from public.broj_runs r
                        where r.started_at > now() - interval '3 hours' and r.note ~ '로그인.{0,6}풀')
       and (select count(*) from public.broj_runs r
             where r.requested_by = '문지기(실패 다시)'
               and r.started_at >= (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')) < 6 then
      update public.broj_entry_settings
         set watch_seen = v_ids, watch_at = now(),
             run_requested_at = now(), run_requested_by = '문지기(실패 다시)'
       where id = 1;
      return jsonb_build_object('due', true, 'new', 0, 'retry', cardinality(v_retry), 'pending', cardinality(v_ids),
                                'robot_mode', s.robot_mode);
    end if;

    if not (s.watch_seen <@ v_ids) then
      update public.broj_entry_settings
         set watch_seen = array(select x from unnest(s.watch_seen) x where x = any (v_ids))
       where id = 1;
    end if;
    return jsonb_build_object('due', false, 'why', 'nothing_new', 'pending', cardinality(v_ids));
  end if;

  update public.broj_entry_settings
     set watch_seen = v_ids, watch_at = now(),
         run_requested_at = now(), run_requested_by = '문지기(결제 직후)'
   where id = 1;
  return jsonb_build_object('due', true, 'new', cardinality(v_new), 'pending', cardinality(v_ids),
                            'robot_mode', s.robot_mode);
end;
$function$;

-- 2) 클로드 크롬 넘김 — 문지기가 프로그램을 돌린 뒤(또는 「클로드 크롬만」이면 프로그램 대신) 묻는다.
--    start = true 면 회차를 요청해 두고(run_requested_at) 문지기가 PC 클로드 로봇(claude-robot-start.ps1)을 띄운다.
create or replace function public.broj_claude_handoff(p_token text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_hash text;
  s public.broj_entry_settings%rowtype;
  v_n int;
begin
  select value into v_hash from public.internal_sync_config where key = 'broj_watch_token';
  if v_hash is null or p_token is null or length(p_token) < 32
     or encode(extensions.digest(p_token, 'sha256'), 'hex') <> v_hash then
    raise exception 'FORBIDDEN';
  end if;

  select * into s from public.broj_entry_settings where id = 1;
  if not found or s.robot_mode = 'program' then
    return jsonb_build_object('start', false, 'why', 'mode');
  end if;
  if exists (select 1 from public.broj_runs r where r.finished_at is null and r.started_at > now() - interval '25 minutes') then
    return jsonb_build_object('start', false, 'why', 'running');
  end if;

  if s.robot_mode = 'claude' then
    -- 문지기가 broj_watch_due 에서 이미 회차를 요청해 둔다 — 그 요청이 지난 회차에 쓰였으면 새로 요청
    if s.run_requested_at is null or (s.last_run_at is not null and s.run_requested_at < s.last_run_at) then
      update public.broj_entry_settings
         set run_requested_at = now(), run_requested_by = '문지기(클로드 크롬)'
       where id = 1;
    end if;
    return jsonb_build_object('start', true, 'why', 'claude');
  end if;

  -- program_claude: 프로그램이 방금(30분 안) 실패로 남긴 건(3번 미만)이 있을 때만 · 하루 4번까지
  select count(*) into v_n from (
    select 1 from public.broj_entries e
     where e.status = 'failed' and e.attempts < 3 and e.updated_at > now() - interval '30 minutes'
    union all
    select 1 from public.broj_hold_entries h
     where h.status = 'failed' and h.attempts < 3 and h.updated_at > now() - interval '30 minutes'
    union all
    select 1 from public.promo_roster r
     where r.broj_status = 'failed' and r.broj_attempts < 3 and r.updated_at > now() - interval '30 minutes'
    union all
    select 1 from public.naver_pay_claims c
     where c.broj_status = 'failed' and c.broj_attempts < 3 and c.updated_at > now() - interval '30 minutes'
  ) t;
  if v_n = 0 then
    return jsonb_build_object('start', false, 'why', 'nothing_failed');
  end if;
  if (select count(*) from public.broj_runs r
       where r.requested_by = '문지기(클로드 대타)'
         and r.started_at >= (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')) >= 4 then
    return jsonb_build_object('start', false, 'why', 'daily_cap');
  end if;
  update public.broj_entry_settings
     set run_requested_at = now(), run_requested_by = '문지기(클로드 대타)'
   where id = 1;
  return jsonb_build_object('start', true, 'why', 'fallback', 'failed', v_n);
end;
$function$;

-- 3) 로봇 프로그램이 읽는 실행 방식(열쇠)
create or replace function public.broj_robot_mode(p_key text)
 returns text
 language plpgsql
 stable
 security definer
 set search_path to 'public'
as $function$
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  return coalesce((select robot_mode from public.broj_entry_settings where id = 1), 'program');
end;
$function$;

-- 4) 앱 「브로제이」 칸 — 읽기(보는 사람) · 바꾸기(관리자)
create or replace function public.broj_robot_mode_get()
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
begin
  if not public._broj_viewer(v_uid) then
    raise exception 'FORBIDDEN';
  end if;
  return jsonb_build_object(
    'robot_mode', (select robot_mode from public.broj_entry_settings where id = 1),
    'admin', public._broj_admin(v_uid));
end;
$function$;

create or replace function public.broj_robot_mode_set(p_mode text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
begin
  if not public._broj_admin(v_uid) or p_mode is null or p_mode not in ('program', 'program_claude', 'claude') then
    raise exception 'FORBIDDEN';
  end if;
  update public.broj_entry_settings
     set robot_mode = p_mode, updated_by = public._broj_who(v_uid), updated_at = now()
   where id = 1;
  return jsonb_build_object('ok', true, 'robot_mode', p_mode);
end;
$function$;

revoke all on function public.broj_claude_handoff(text) from public;
revoke all on function public.broj_robot_mode(text) from public;
revoke all on function public.broj_robot_mode_get() from public;
revoke all on function public.broj_robot_mode_set(text) from public;
grant execute on function public.broj_claude_handoff(text) to anon, authenticated, service_role;
grant execute on function public.broj_robot_mode(text) to anon, authenticated, service_role;
grant execute on function public.broj_robot_mode_get() to authenticated, service_role;
grant execute on function public.broj_robot_mode_set(text) to authenticated, service_role;

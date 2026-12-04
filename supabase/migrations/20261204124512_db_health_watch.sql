-- 2026-12-04 대표님 「만들자」 — DB 건강 점검 · 이상하면 전체 관리자에게 앱 알림 (12/03 23:24 로그인 장애 후속)
-- 평소: 예약 작업 실패 0건/시간 · 연결 19/60 · DB 141MB. 장애 때: 실패 343~618건/시간.
-- 같은 종류 경고는 6시간에 한 번만. DB 가 통째로 멈춘 경우는 GitHub 「DB 살아 있나」(10분마다 · 실패하면 메일)가 맡는다.

create table if not exists public._db_health_alerts (
  kind    text primary key,
  last_at timestamptz not null default now(),
  detail  text
);
alter table public._db_health_alerts enable row level security;
revoke all on public._db_health_alerts from anon, authenticated;

create or replace function public.db_health_tick()
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_size bigint := pg_database_size(current_database());
  v_jrd bigint := (select greatest(c.reltuples, 0)::bigint from pg_class c where c.oid = 'cron.job_run_details'::regclass);
  v_fail int;
  v_long int;
  v_conns int;
  v_max int := current_setting('max_connections')::int;
  v_issues jsonb := '[]'::jsonb;
  r record;
  v_sent int := 0;
begin
  select count(*) into v_fail from cron.job_run_details
   where start_time > now() - interval '15 minutes' and status = 'failed';
  select count(*) into v_long from pg_stat_activity
   where backend_type = 'client backend' and state = 'active' and pid <> pg_backend_pid()
     and now() - query_start > interval '60 seconds';
  select count(*) into v_conns from pg_stat_activity;

  if v_fail >= 10 then
    v_issues := v_issues || jsonb_build_object('kind', 'cron_fail',
      'title', '⚠️ 마이복서153 DB 느려짐 — 예약 작업 실패가 늘었어요',
      'body', '최근 15분 실패 ' || v_fail || '건 (평소 0건) · 로그인이 막힐 수 있어요. 클로드에게 「DB 점검」이라고 말해 주세요');
  end if;
  if v_long >= 3 then
    v_issues := v_issues || jsonb_build_object('kind', 'long_query',
      'title', '⚠️ 마이복서153 DB — 1분 넘게 걸리는 작업 ' || v_long || '개',
      'body', '오래 걸리는 작업이 쌓이면 앱이 느려져요. 클로드에게 「DB 점검」이라고 말해 주세요');
  end if;
  if v_conns > v_max * 0.8 then
    v_issues := v_issues || jsonb_build_object('kind', 'connections',
      'title', '⚠️ 마이복서153 DB 연결이 거의 찼어요',
      'body', '연결 ' || v_conns || ' / ' || v_max || ' · 곧 접속이 막힐 수 있어요. 클로드에게 「DB 점검」이라고 말해 주세요');
  end if;
  if v_size > 400 * 1024 * 1024 then
    v_issues := v_issues || jsonb_build_object('kind', 'db_size',
      'title', 'ℹ️ 마이복서153 DB 가 커졌어요',
      'body', '지금 ' || pg_size_pretty(v_size) || ' (12/04 정리 직후 141MB) · 쌓이기만 하는 기록이 있는지 점검이 필요해요');
  end if;
  if v_jrd > 300000 then
    v_issues := v_issues || jsonb_build_object('kind', 'cron_log',
      'title', 'ℹ️ 예약 작업 실행 기록이 다시 쌓였어요',
      'body', '약 ' || v_jrd || '줄 · 매일 새벽 정리 작업이 멈췄는지 확인이 필요해요');
  end if;

  for r in select * from jsonb_to_recordset(v_issues) as x(kind text, title text, body text) loop
    if exists (select 1 from public._db_health_alerts a where a.kind = r.kind and a.last_at > now() - interval '6 hours') then
      continue;
    end if;
    insert into public.notifications (user_id, title, body, link)
    select ur.user_id, r.title, r.body, '/admin' from public.user_roles ur where ur.role = 'super_admin';
    insert into public._db_health_alerts (kind, last_at, detail) values (r.kind, now(), r.body)
    on conflict (kind) do update set last_at = excluded.last_at, detail = excluded.detail;
    v_sent := v_sent + 1;
  end loop;

  return jsonb_build_object('size_mb', round(v_size / 1048576.0), 'cron_log_rows', v_jrd, 'cron_fail_15m', v_fail,
    'long_queries', v_long, 'conns', v_conns, 'max_conns', v_max, 'issues', jsonb_array_length(v_issues), 'sent', v_sent);
end;
$function$;
revoke execute on function public.db_health_tick() from public, anon, authenticated;

-- 바깥(GitHub)에서 「살아 있나」만 묻는 아주 가벼운 함수 — 숫자 하나도 안 돌려준다
create or replace function public.db_health_ping()
returns boolean
language sql
stable
set search_path to 'public'
as $function$ select true $function$;
grant execute on function public.db_health_ping() to anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'db-health-tick';
select cron.schedule('db-health-tick', '*/10 * * * *', $$select public.db_health_tick()$$);

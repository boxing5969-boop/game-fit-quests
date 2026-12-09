-- 20261209125058 DB 느려짐 대책 1단계 (대표님 2026-12-09 12:44 「적용하자~」 · 보고서 「마이복서153 최고 성능 최적화 보고서」 · 문서 85 · 작업판 myboxer:db:perf)
-- 원인(12/08 11:55 · 12/09 10:55): 회원관리 화면이 요청 120개(12/08 은 240개)를 0.05초 안에 한꺼번에 보내 DB 가 몇 초 꽉 찼고,
--   그 순간 같은 분 0초에 몰려 시작한 예약 작업 14개가 10초 안에 DB 연결을 못 열어 실패(job startup timeout) → db_health_tick 알림.
--   화면 쪽은 src/lib/supabasePaging.ts(조각 요청 앱 전체 동시 4개) · BranchManagerHome 회원 목록 5분 캐시로 같은 커밋에서 고침.
-- 1-2 db_health_tick: 실패 세기 줄만 바꿈(결과 같음) — DB 일 시간 1위(10.3%)였다.
-- 1-4 get_153_records: 회원이 열 때마다 refresh_153_records()(1회 1.4초)를 돌리던 줄을 뺌. 예약 작업 refresh-153-records 가 10분마다 채운다.
-- 1-3 예약 작업 시작 분 흩기: 주기는 그대로, 시작 분만 1~9분 옮김(같은 분에 동시 시작 28개 → 11개 안팎).
--   그대로 둔 것: 매분 6개 · 캘린더 알림(calendar-tick) · 확언 푸시(affirm-push 0,30분) · 코치 수집(coach-collect) · 정해진 시각 작업.
--   지금 시각 표가 위에 적은 옛 값일 때만 바꾼다(그사이 다른 창이 바꿨으면 건드리지 않음). 되돌리기 = 옛 값으로 alter_job.

CREATE OR REPLACE FUNCTION public.db_health_tick()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
  -- 2026-12-08: 기록 표 전체(8만+ 줄)를 훑던 것을 최근 runid 3,000줄(약 5시간)로 좁힘
  -- 2026-12-09: runid 범위 조건은 계획이 표 전체(10만 줄)를 훑어 0.87초 → 최근 3,000줄을 runid 내림차순으로 바로 집어 0.014초 (결과 같음 · 문서 85)
  select count(*) into v_fail
    from (select d.status, d.start_time from cron.job_run_details d order by d.runid desc limit 3000) x
   where x.start_time > now() - interval '15 minutes' and x.status = 'failed';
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

CREATE OR REPLACE FUNCTION public.get_153_records()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_out jsonb;
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  -- 2026-12-09: 열 때마다 refresh_153_records() 를 통째로 돌리던 줄을 뺐다 — 예약 작업 refresh-153-records(10분마다)가 만든 결과를 읽는다 (최초 기록 반영 최대 10분 · 문서 85)

  with elig as (
    select p.user_id
      from public.profiles p
     where public.is_branch_visible(p.branch_name)
       and not coalesce(p.is_staff, false)
       and not coalesce(p.is_test_account, false)
       and not exists (select 1 from public.user_roles r
                        where r.user_id = p.user_id and r.role in ('super_admin', 'admin', 'branch_manager'))
  ),
  first_event as (
    select m.event_title
      from public.member_medals m
     where m.medal in ('gold', 'silver')
     group by m.event_title
     order by min(coalesce(m.event_date, (m.created_at at time zone 'Asia/Seoul')::date)), min(m.created_at), m.event_title
     limit 1
  )
  select jsonb_build_object(
    'firsts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'key', r.record_key, 'user_id', r.user_id,
               'nickname', coalesce(nullif(btrim(p.nickname), ''), nullif(btrim(p.name), ''), '익명 복서'),
               'avatar_url', p.avatar_url, 'branch_name', p.branch_name,
               'achieved_at', r.achieved_at, 'value', r.value, 'is_me', r.user_id = v_uid)
             order by r.achieved_at)
        from public.records_153 r left join public.profiles p on p.user_id = r.user_id), '[]'::jsonb),
    'bests', coalesce((
      select jsonb_agg(jsonb_build_object(
               'code', c.code, 'category', c.category, 'title', c.title, 'metric', c.target_metric,
               'user_id', b.user_id,
               'nickname', case when b.user_id is null then null
                                else coalesce(nullif(btrim(p.nickname), ''), nullif(btrim(p.name), ''), '익명 복서') end,
               'value', b.v, 'achieved_at', b.at, 'is_me', b.user_id = v_uid)
             order by c.sort_order, c.code)
        from public.boxing_fun_challenges c
        left join lateral (
          select a.user_id,
                 least(a.submitted_value, greatest(coalesce((c.difficulty_targets ->> 'advanced')::numeric, 0) * 3, 1)) as v,
                 a.created_at as at
            from public.boxing_fun_challenge_attempts a join elig e on e.user_id = a.user_id
           where a.challenge_id = c.id
             and a.status <> 'rejected' and a.submitted_value > 0 and a.submitted_value < 'Infinity'::numeric
           order by 2 desc, a.created_at asc
           limit 1) b on true
        left join public.profiles p on p.user_id = b.user_id
       where c.active
         and c.category in ('squat', 'pushup', 'sandbag', 'jump_rope', 'burpee', 'jab', 'one_two', 'combo', 'guard')), '[]'::jsonb),
    'tournament', (
      select jsonb_build_object(
               'title', fe.event_title,
               'branch_name', min(m.branch_name),
               'event_date', min(m.event_date),
               'holders', jsonb_agg(jsonb_build_object(
                            'medal', m.medal,
                            'name', m.person_name,
                            'user_id', m.user_id,
                            'avatar_url', p.avatar_url,
                            'staff', coalesce(p.is_staff, false),
                            'is_me', coalesce(m.user_id = v_uid, false))
                          order by case m.medal when 'gold' then 1 else 2 end, m.person_name))
        from first_event fe
        join public.member_medals m on m.event_title = fe.event_title and m.medal in ('gold', 'silver')
        left join public.profiles p on p.user_id = m.user_id
       group by fe.event_title),
    'pb_top_window', public.test153_top_window(),
    'members', (select count(*) from elig)
  ) into v_out;

  return v_out;
end $function$;

-- 1-3 예약 작업 시작 분 흩기
select cron.alter_job(j.jobid, schedule := '1-59/2 * * * *') from cron.job j where j.jobname = 'guardian-tick' and j.schedule = '*/2 * * * *';
select cron.alter_job(j.jobid, schedule := '1-59/5 * * * *') from cron.job j where j.jobname = 'ops-clean-late' and j.schedule = '*/5 * * * *';
select cron.alter_job(j.jobid, schedule := '1-59/5 * * * *') from cron.job j where j.jobname = 'coach-dispatch' and j.schedule = '*/5 * * * *';
select cron.alter_job(j.jobid, schedule := '2-59/5 * * * *') from cron.job j where j.jobname = 'ops-duty-tick' and j.schedule = '*/5 * * * *';
select cron.alter_job(j.jobid, schedule := '2-59/5 * * * *') from cron.job j where j.jobname = 'ops-pt-book-tick' and j.schedule = '*/5 * * * *';
select cron.alter_job(j.jobid, schedule := '3-59/5 * * * *') from cron.job j where j.jobname = 'motivation-tick' and j.schedule = '*/5 * * * *';
select cron.alter_job(j.jobid, schedule := '3-59/5 * * * *') from cron.job j where j.jobname = 'sparvid-self-autoclose' and j.schedule = '*/5 * * * *';
select cron.alter_job(j.jobid, schedule := '4-59/5 * * * *') from cron.job j where j.jobname = 'raid-boss-tick' and j.schedule = '*/5 * * * *';
select cron.alter_job(j.jobid, schedule := '4-59/5 * * * *') from cron.job j where j.jobname = 'partner-call-tick' and j.schedule = '*/5 * * * *';
select cron.alter_job(j.jobid, schedule := '1-59/10 * * * *') from cron.job j where j.jobname = 'refresh-153-records' and j.schedule = '*/10 * * * *';
select cron.alter_job(j.jobid, schedule := '2-59/10 * * * *') from cron.job j where j.jobname = 'community-153-dispatch' and j.schedule = '*/10 * * * *';
select cron.alter_job(j.jobid, schedule := '4-59/10 * * * *') from cron.job j where j.jobname = 'promise-tick' and j.schedule = '*/10 * * * *';
select cron.alter_job(j.jobid, schedule := '7-59/10 * * * *') from cron.job j where j.jobname = 'db-health-tick' and j.schedule = '*/10 * * * *';
select cron.alter_job(j.jobid, schedule := '8-59/10 * * * *') from cron.job j where j.jobname = 'title-teach-dispatch' and j.schedule = '*/10 * * * *';
select cron.alter_job(j.jobid, schedule := '5-59/15 * * * *') from cron.job j where j.jobname = 'survey-auto-reply' and j.schedule = '*/15 * * * *';
select cron.alter_job(j.jobid, schedule := '13,43 * * * *') from cron.job j where j.jobname = 'payssam-sync-cancels' and j.schedule = '*/30 * * * *';
select cron.alter_job(j.jobid, schedule := '19,49 * * * *') from cron.job j where j.jobname = 'sync-new-members' and j.schedule = '*/30 * * * *';

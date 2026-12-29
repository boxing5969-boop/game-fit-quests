-- 서버를 키우지 않고 메모리 덜 쓰기 (2026-12-29 대표님 「무료로 최대한 최적화하자」 · 문서 85)
--   잰 것: 같은 조회가 처음 0.72초 · 바로 다시 0.003초 — 메모리(0.5GB)가 모자라 안 쓰던 자료가 밀려났다 돌아온다.
--   매분 예약 작업이 같은 초에 프로세스를 평균 4.7개 새로 띄우던 것 → 하나로.

-- 1) 매분 http 부르기 둘 — cron 명령 그대로 함수로
create or replace function public._tick_sync_broj()
returns bigint
language sql
security definer
set search_path to 'public', 'pg_temp'
as $function$
  select net.http_post(
    url := 'https://whnczhxyjmyywhlfbgsd.supabase.co/functions/v1/sync-broj-checkins',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-auto-key', (select value from public.internal_sync_config where key = 'auto_sync_key')
    ),
    body := jsonb_build_object('days', 2),
    timeout_milliseconds := 120000
  );
$function$;

create or replace function public._tick_os_push_pull()
returns bigint
language sql
security definer
set search_path to 'public', 'pg_temp'
as $function$
  select net.http_post(
    url := 'https://whnczhxyjmyywhlfbgsd.supabase.co/functions/v1/os-push-pull',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-auto-key', (select value from public.internal_sync_config where key = 'auto_sync_key')
    ),
    body := jsonb_build_object('source', 'cron'),
    timeout_milliseconds := 60000
  );
$function$;

revoke all on function public._tick_sync_broj() from public, anon, authenticated;
revoke all on function public._tick_os_push_pull() from public, anon, authenticated;

-- 2) 'min' = 매분 한 번 · 그 분에 할 묶음을 차례로 (1m · 홀수 분 2m · 3·8분 5m · 4분 10m — 예전 시각 그대로)
create or replace procedure public.cron_tick_bundle(in _bundle text)
language plpgsql
as $procedure$
declare
  v_items text[];
  v_item text;
  v_failed text[] := '{}';
  v_min int := extract(minute from now())::int;
  c_1m  constant text[] := array['notify_payment_orders', 'ops_plan_remind_tick', 'member_cal_remind_tick', 'member_check_remind_tick'];
  c_2m  constant text[] := array['guardian_tick', 'office_schedule_tick', '_ops_pt_entry_tick'];
  c_5m  constant text[] := array['_ops_clean_late_tick', 'coach_dispatch', 'ops_duty_tick', '_ops_pt_book_tick',
                                 'motivation_tick', '_sparvid_self_autoclose', 'raid_boss_tick', 'partner_call_tick'];
  c_10m constant text[] := array['refresh_153_records', 'community_dispatch_153', 'promise_tick', 'title_teach_dispatch'];
begin
  v_items := case _bundle
    when 'min' then array['_tick_sync_broj', '_tick_os_push_pull'] || c_1m
                    || case when v_min % 2 = 1 then c_2m else '{}'::text[] end
                    || case when v_min % 5 = 3 then c_5m else '{}'::text[] end
                    || case when v_min % 10 = 4 then c_10m else '{}'::text[] end
    when '1m'  then c_1m
    when '2m'  then c_2m
    when '5m'  then c_5m
    when '10m' then c_10m
    -- 시험용: 하나는 되고 하나는 없는 함수 → 끝에 실패 1개로 끝나야 정상
    when 'selftest' then array['get_my_branch', 'cron_bundle_selftest_missing']
  end;
  if v_items is null then
    raise exception 'cron_tick_bundle: 모르는 묶음 %', _bundle;
  end if;

  foreach v_item in array v_items loop
    begin
      execute format('select public.%I()', v_item);
    exception when others then
      v_failed := v_failed || format('%s: %s', v_item, left(sqlerrm, 200));
    end;
    commit;
  end loop;

  if cardinality(v_failed) > 0 then
    raise exception '예약 작업 묶음 % — %개 실패: %', _bundle, cardinality(v_failed), array_to_string(v_failed, ' | ');
  end if;
end;
$procedure$;

-- 3) 훈련 화면의 우리 영상 목록 — 6천 줄을 다 훑지 않고 우리 채널 줄만
create index if not exists boxing_programs_channel_idx on public.boxing_programs (channel) where (is_active = true);

-- 4) 끝난 런칭 이벤트 순위(TV)는 10분마다 다시 계산하지 않고 6시간에 한 번
--    이벤트를 다시 열면: delete from public._board_cache where k like 'leb:%';
create or replace function public.get_launch_event_board(p_branch text, p_limit integer default 5)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 5), 20));
  v_key text := 'leb:' || coalesce(p_branch, '') || ':' || v_limit;
  v_val jsonb;
begin
  select c.v into v_val from public._board_cache c
   where c.k = v_key
     and c.at > now() - case when c.v ->> 'status' = 'ended' then interval '6 hours' else interval '10 minutes' end;
  if v_val is not null then
    return v_val;
  end if;
  v_val := public._get_launch_event_board_raw(p_branch, v_limit);
  if exists (select 1 from public.branches b where b.name = p_branch or (b.code is not null and b.code = p_branch)) then
    insert into public._board_cache (k, v, at) values (v_key, v_val, now())
    on conflict (k) do update set v = excluded.v, at = excluded.at;
  end if;
  return v_val;
end;
$function$;

-- 5) 매분 작업 하나로 바꾸기 — 옛 작업은 지우지 않고 꺼 둔다
--    되돌리기: tick-minute 를 active := false, 아래 여섯을 active := true
do $$
declare r record;
begin
  perform cron.schedule('tick-minute', '* * * * *', $c$call public.cron_tick_bundle('min')$c$);
  for r in select jobid from cron.job
            where jobname in ('os-push-pull', 'sync-broj-checkins', 'tick-bundle-1m', 'tick-bundle-2m', 'tick-bundle-5m', 'tick-bundle-10m') loop
    perform cron.alter_job(r.jobid, active := false);
  end loop;
end $$;

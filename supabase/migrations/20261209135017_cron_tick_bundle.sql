-- DB 느려짐 대책 2단계 ④ — 자주 도는 예약 작업 묶기 (2026-12-09 대표님 「응 적용하자」 · 문서 85)
--
-- 왜: 이 DB 의 pg_cron 은 작업마다 새 연결을 연다(cron.use_background_workers = off). 연결을 열 때마다 프로세스 · 로그인 ·
--     빈 캐시(첫 쿼리 계획)를 새로 치른다 → 할 일이 거의 없는 1분 작업도 한 번에 0.15~0.2초. DB 가 바쁜 순간에는
--     연결을 10초 안에 못 열어 「job startup timeout」 실패가 줄줄이 났다(12/09 알림의 원인).
-- 무엇을: 같은 주기의 SQL 작업들을 한 연결에서 차례로 돌린다 — 19개 작업 → 묶음 4개.
--   1분  : 결제 알림 · 운영 일정 알림 · 회원 달력 알림 · 회원 체크 알림
--   2분  : 보호자 알림 · 회의실 예약 · PT 출석 확인
--   5분  : 지각 청소 · 코치 먼저 말 걸기 · 근무 · PT 예약 · 동기부여 · 영상 자동 끝내기 · 주간 보스 · 운동 모집
--   10분 : 153 레코드 새로 · 커뮤니티 153 알림 · 운동 약속 · 타이틀 가르치기
--   그대로 따로: 외부 호출(net.http_post) 작업 · DB 건강 점검(db-health-tick — 묶음이 실패해도 알림은 돌아야) ·
--   달력(calendar-tick) · 확언 알림(affirm-push · 정각/30분) · 하루 몇 번 도는 작업.
-- 묶음 안: 작업마다 따로(하나가 실패해도 그 작업만 되돌리고 다음 작업은 돈다) → 작업마다 COMMIT →
--   하나라도 실패했으면 끝에 오류를 내서 실행 기록(cron.job_run_details)에 실패로 남긴다(무엇이 왜 실패했는지 글 포함).
--   → DB 건강 점검의 「최근 15분 실패」에 그대로 잡힌다.
-- 시각: 1분 = 매분 · 2분 = 홀수 분 · 5분 = 3·8·13…분 · 10분 = 4·14·24…분. 작업들은 모두 「몇 분 안」 범위로 시각을 보므로
--   몇 분 당겨지거나 늦어져도 결과가 같다(12/09 함수 본문 확인).
-- 예전 작업 19개는 지우지 않고 꺼 둔다(active = false).
-- 되돌리기:
--   select cron.alter_job(jobid, active := false) from cron.job where jobname like 'tick-bundle-%';
--   select cron.alter_job(jobid, active := true) from cron.job where jobname in (<아래 19개>);

-- 프로시저: SET 절 · SECURITY DEFINER 를 붙이면 안의 COMMIT 이 막힌다 → 이름은 모두 public. 으로 적는다.
-- pg_cron 이 job 주인(postgres)으로 부른다. 앱(anon · authenticated)은 못 부른다.
create or replace procedure public.cron_tick_bundle(_bundle text)
language plpgsql
as $procedure$
declare
  v_items text[];
  v_item text;
  v_failed text[] := '{}';
begin
  v_items := case _bundle
    when '1m'  then array['notify_payment_orders', 'ops_plan_remind_tick', 'member_cal_remind_tick', 'member_check_remind_tick']
    when '2m'  then array['guardian_tick', 'office_schedule_tick', '_ops_pt_entry_tick']
    when '5m'  then array['_ops_clean_late_tick', 'coach_dispatch', 'ops_duty_tick', '_ops_pt_book_tick',
                          'motivation_tick', '_sparvid_self_autoclose', 'raid_boss_tick', 'partner_call_tick']
    when '10m' then array['refresh_153_records', 'community_dispatch_153', 'promise_tick', 'title_teach_dispatch']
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

comment on procedure public.cron_tick_bundle(text) is
  '자주 도는 예약 작업을 한 연결에서 차례로(문서 85 · 2026-12-09). 작업마다 COMMIT · 실패는 끝에 모아 오류로.';

revoke all on procedure public.cron_tick_bundle(text) from public, anon, authenticated;

select cron.schedule('tick-bundle-1m',  '* * * * *',       $$call public.cron_tick_bundle('1m')$$);
select cron.schedule('tick-bundle-2m',  '1-59/2 * * * *',  $$call public.cron_tick_bundle('2m')$$);
select cron.schedule('tick-bundle-5m',  '3-59/5 * * * *',  $$call public.cron_tick_bundle('5m')$$);
select cron.schedule('tick-bundle-10m', '4-59/10 * * * *', $$call public.cron_tick_bundle('10m')$$);

select cron.alter_job(j.jobid, active := false)
  from cron.job j
 where j.active
   and j.jobname in (
     'payment-alerts', 'ops-plan-remind', 'member-calendar-remind', 'member-check-remind',
     'guardian-tick', 'office-schedule-tick', 'ops-pt-entry-tick',
     'ops-clean-late', 'coach-dispatch', 'ops-duty-tick', 'ops-pt-book-tick',
     'motivation-tick', 'sparvid-self-autoclose', 'raid-boss-tick', 'partner-call-tick',
     'refresh-153-records', 'community-153-dispatch', 'promise-tick', 'title-teach-dispatch');

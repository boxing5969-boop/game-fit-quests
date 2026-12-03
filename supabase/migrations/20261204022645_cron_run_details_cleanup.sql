-- 2026-12-04 대표님 「1번진행」: 예약 작업 실행 기록(cron.job_run_details)이 DB의 2/3(220MB · 49만 줄)를 차지해
-- Disk IO Budget 소진 → 12/03 23:24~12/04 02:10 로그인·카카오 로그인 장애(재시작으로 복구).
-- 매일 04:17 KST(19:17 UTC)에 7일 넘은 기록을 지운다. 회원 데이터는 건드리지 않음.
-- (운영 적용 당시 한 번: 7일 넘은 39만 줄 삭제 + VACUUM FULL → 표 220MB→24MB, DB 337MB→141MB)
select cron.unschedule(jobid) from cron.job where jobname = 'cron-run-details-cleanup';
select cron.schedule(
  'cron-run-details-cleanup',
  '17 19 * * *',
  $$delete from cron.job_run_details where start_time < now() - interval '7 days'$$
);

-- 153 × 복스로우 코치 지원 10 — 품절 감시 크론 (2026-12-17 · 작업판 myboxer:boxraw · 문서 92)
--   매시 21 · 51분(비어 있는 분 · 문서 85 「새 예약 작업」) — Edge boxraw-shop {a:"watch", bg:true} → 바로 202,
--   감시 · 알림은 Edge 가 뒤에서(결과 boxraw_meta 'watch' · 실패 'watch_error'). 알림은 08~21시(KST)만 나간다(boxraw_notices_claim).
do $$
begin
  if exists (select 1 from cron.job where jobname = 'boxraw-shop-watch') then
    perform cron.unschedule('boxraw-shop-watch');
  end if;
end $$;

select cron.schedule('boxraw-shop-watch', '21,51 * * * *', $cmd$
  select net.http_post(
    url := 'https://whnczhxyjmyywhlfbgsd.supabase.co/functions/v1/boxraw-shop',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-auto-key', (select value from public.internal_sync_config where key = 'auto_sync_key')),
    body := jsonb_build_object('a', 'watch', 'bg', true, 'source', 'cron'),
    timeout_milliseconds := 10000);
$cmd$);

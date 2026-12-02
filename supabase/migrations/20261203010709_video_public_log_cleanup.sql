-- 앱 밖 링크 기록 1년 보관 (2026-12-03 · 개인정보처리방침 12/9 판 「열고 · 끄고 · 막은 기록은 다툼에 대비해 1년 보관한 뒤 지웁니다」)
-- 매일 04:23 KST = 19:23 UTC · 같은 이름이 있으면 먼저 지우고 다시 건다
do $$
begin
  perform cron.unschedule('video-public-log-1y');
exception when others then
  null;
end $$;
select cron.schedule('video-public-log-1y', '23 19 * * *',
  $$delete from public.member_video_public_log where created_at < now() - interval '1 year'$$);

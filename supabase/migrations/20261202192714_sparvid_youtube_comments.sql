-- 스파링 영상 유튜브 보관 — 댓글 자동 숨기기 크론 (2026-12-02 19시 반 대표님 「추천대로」)
--   자동으로 올린 영상에는 채널 「댓글 꺼짐」 기본값이 안 걸린다(연결 시험 comments=on) · Data API 로는 영상 댓글을 끌 수 없다
--   → 1시간마다 Edge sparvid-youtube {action:"comments"} 가 채널 영상의 공개 댓글(채널 주인 댓글 빼고)을 검토 보류로 바꾼다.
--   보관 영상(유튜브 번호가 있고 처리 중 · 보관 중)이 없거나 연결이 안 돼 있으면 부르지 않는다(구글 호출 0).
--   docs/features/64-스파링-영상.md 「유튜브 자동 보관 › 전용 채널로 옮김」

create or replace function public._sparvid_yt_comments_kick()
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not exists (select 1 from public.sparvid_yt_link l where l.id = 1 and l.status = 'ok') then
    return false;
  end if;
  if not exists (select 1 from public.sparvid_yt_jobs j
                  where j.yt_id is not null and j.state in ('processing', 'done')) then
    return false;
  end if;
  perform net.http_post(
    url := 'https://whnczhxyjmyywhlfbgsd.supabase.co/functions/v1/sparvid-youtube',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-auto-key', (select value from public.internal_sync_config where key = 'auto_sync_key')),
    body := jsonb_build_object('action', 'comments', 'source', 'cron'),
    timeout_milliseconds := 120000);
  return true;
end $$;

revoke all on function public._sparvid_yt_comments_kick() from public, anon, authenticated;
grant execute on function public._sparvid_yt_comments_kick() to service_role;

-- 매시 33분(올리기 크론 6 · 16 · 26 · 36 · 46 · 56분과 겹치지 않게)
do $$
begin
  if exists (select 1 from cron.job where jobname = 'sparvid-youtube-comments') then
    perform cron.unschedule('sparvid-youtube-comments');
  end if;
  perform cron.schedule('sparvid-youtube-comments', '33 * * * *', 'select public._sparvid_yt_comments_kick();');
end $$;

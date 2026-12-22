-- 출입문 사진 링크 — 자동 보내기 (문서 97 · 2026-12-22 대표님 고름 「단추 + 자동」)
--   앱으로 수강권을 결제하고 2시간이 지나도 출입문 사진이 없으면 링크 문자를 한 번(낮 8~21시).
--
-- 1) 자동 대상 손질: 30일 안에 문자가 실제로 나갔거나(보냄 · 보내는 중 · 실패) 사진을 올린 링크가 있으면 뺀다.
--    153OS 에 아직 회원이 없어 못 보낸 링크(문자 기록 없음)는 다음 회차에 다시 본다 — 결제 3일 안까지.
create or replace function public.face_link_auto_targets()
returns table(user_id uuid)
language sql
stable
security definer
set search_path to 'public'
as $function$
  select distinct o.user_id
    from public.payment_orders o
    join public.profiles p on p.user_id = o.user_id and p.merged_into is null
   where o.status = 'paid'
     and o.paid_at between now() - interval '3 days' and now() - interval '2 hours'
     and coalesce(o.duration_days, 0) > 0
     and o.branch_name = (select s.branch_name from public.broj_entry_settings s where s.id = 1)
     and not coalesce(p.is_staff, false)
     and not coalesce(p.is_test_account, false)
     and public._broj_photo_campaign(o.user_id) = 'door'
     and not exists (select 1 from public.broj_face_photos f where f.user_id = o.user_id)
     and not exists (select 1 from public.face_photo_links l
                      where l.user_id = o.user_id
                        and l.created_at > now() - interval '30 days'
                        and (l.sms_status in ('queued', 'sent', 'failed') or l.uploaded_at is not null))
$function$;

revoke all on function public.face_link_auto_targets() from public, anon, authenticated;
grant execute on function public.face_link_auto_targets() to service_role;

-- 2) 크론 — KST 08:07 ~ 20:37 30분마다(UTC 23시 · 0~11시) · */5 자리를 피함
do $do$
begin
  if exists (select 1 from cron.job where jobname = 'face-photo-link-auto') then
    perform cron.unschedule('face-photo-link-auto');
  end if;
  perform cron.schedule('face-photo-link-auto', '7,37 0-11,23 * * *', $cmd$
  select net.http_post(
    url := 'https://whnczhxyjmyywhlfbgsd.supabase.co/functions/v1/face-photo-link',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-auto-key', (select value from public.internal_sync_config where key = 'auto_sync_key')),
    body := '{"action":"auto"}'::jsonb,
    timeout_milliseconds := 20000
  );
  $cmd$);
end;
$do$;

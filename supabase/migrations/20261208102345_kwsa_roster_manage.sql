-- 생활건강체육진흥회 신청자 관리 (2026-12-08 대표님 「운영리포트에 생활체육진흥회사람들 신청했을때 링크 보내는 메뉴 만들어서
-- 관리하자 앞으로 추가 신청자들이 계속있을것같아 총 20명 까지」 → 계획 「이대로 진행」 · 대표님 · 관리자 · 선릉 지점장).
-- 회원관리 「진흥회」 창 · Edge Function kwsa-roster · 문서 docs/features/80.
--   1) 행사마다 명단 정원(promo_campaigns.max_roster) — 진흥회 20명. 넘치면 넣기 트리거가 ROSTER_FULL 로 막는다.
--   2) 명단 줄에 가입 링크 문자 기록(153OS scheduled_messages id · 예약 시각 · 보낸 시각 · 실패 이유 · 자동 보내기).
--   3) 12/7 21:00 안내 문자(링크 포함)를 받은 첫 5명은 '보냄'으로.
--   4) 30분 크론 kwsa-roster-auto — 브로제이 → 153OS → 앱 계정이 연결된 사람에게 링크 문자(낮 8~21시만 · 함수가 판단).
-- 명단은 지금처럼 RLS 켜고 anon/authenticated 권한 없음 — Edge Function(서비스 역할)으로만 읽고 쓴다.

alter table public.promo_campaigns
  add column if not exists max_roster integer check (max_roster is null or max_roster > 0);
update public.promo_campaigns set max_roster = 20 where key = 'kwsa_2026';

alter table public.promo_roster
  add column if not exists added_by uuid,
  add column if not exists auto_send boolean not null default true,
  add column if not exists link_status text check (link_status is null or link_status in ('queued', 'sent', 'failed', 'cancelled')),
  add column if not exists link_msg_id uuid,
  add column if not exists link_sched_at timestamptz,
  add column if not exists link_sent_at timestamptz,
  add column if not exists link_error text,
  add column if not exists link_send_count integer not null default 0,
  add column if not exists link_sending_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

-- 정원 — 같은 행사에 동시에 넣어도 넘치지 않게 행사마다 잠그고 센다
create or replace function public._promo_roster_cap()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_max integer;
  v_n integer;
begin
  select max_roster into v_max from public.promo_campaigns where key = new.campaign_key;
  if v_max is null then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('promo_roster_cap:' || new.campaign_key));
  select count(*) into v_n from public.promo_roster where campaign_key = new.campaign_key;
  if v_n >= v_max then
    raise exception 'ROSTER_FULL:%', v_max using errcode = 'P0001';
  end if;
  return new;
end;
$fn$;
revoke all on function public._promo_roster_cap() from public, anon, authenticated;

drop trigger if exists promo_roster_cap on public.promo_roster;
create trigger promo_roster_cap
  before insert on public.promo_roster
  for each row execute function public._promo_roster_cap();

-- 12/7 21:00 「선릉 진흥회 운동 시작 안내」(링크 포함 · 153OS 문자)를 받은 첫 명단
update public.promo_roster
   set link_status = 'sent',
       link_sched_at = timestamptz '2026-12-07 21:00:00+09',
       link_sent_at = timestamptz '2026-12-07 21:00:48+09',
       link_send_count = 1
 where campaign_key = 'kwsa_2026'
   and link_status is null
   and created_at < timestamptz '2026-12-08 00:00:00+09';

-- 30분마다 자동 보내기 · 문자 결과 맞추기(앱 계정 동기화 sync-new-members :00 · :30 뒤)
do $do$
begin
  if exists (select 1 from cron.job where jobname = 'kwsa-roster-auto') then
    perform cron.unschedule('kwsa-roster-auto');
  end if;
  perform cron.schedule('kwsa-roster-auto', '10,40 * * * *', $cmd$
  select net.http_post(
    url := 'https://whnczhxyjmyywhlfbgsd.supabase.co/functions/v1/kwsa-roster',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-auto-key', (select value from public.internal_sync_config where key = 'auto_sync_key')),
    body := '{"action":"auto"}'::jsonb
  );
  $cmd$);
end;
$do$;

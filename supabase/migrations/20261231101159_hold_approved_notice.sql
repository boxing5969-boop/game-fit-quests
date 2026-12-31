-- 홀딩 승인 알림 (2026-12-31 10:06 대표님 「응」 — 「홀딩이 승인되면 회원에게 … 알려 주는 기능을 만들까요?」)
--
-- 왜: 일반 홀딩은 승인까지 평균 18시간(13건 실측)인데 승인돼도 회원에게 아무 소식이 없어, 수강권 탭 「내 신청 내역」을 열어 봐야 알았다.
-- 무엇:
--   · _hold_approved_notify    승인되면 회원 알림함에 한 줄 — 쉬는 기간 · 새 만료일. 승인이 늦어 시작일이 밀렸으면 그 까닭도.
--                              휴대폰 알림은 알림함 저장이 부른다(notifications_push_after_insert). 밤 10시 ~ 아침 8시는 알림함에만.
--                              제목 · 본문에 부상 · 출장 같은 종류는 적지 않는다(잠금 화면에 보인다).
--   · hold_notice_morning()    밤에 승인한 것 중 아직 안 읽은 것을 아침 08:09 에 한 번 휴대폰으로(휴대폰 알림을 켠 회원만).
--                              push-send 는 30분 지난 알림을 보내지 않아 그 줄을 새로 넣는다 — 알림함에는 한 줄만 남는다.
--   · process_membership_request  운영 DB 지금 정의 위에 알림 부르기 · 늘린 만료일 받기 · 시작일이 밀렸는지 세 곳만. 알림이 안 돼도 승인은 된다.
-- 되돌리기: process_membership_request 를 20261231050143_hold_request_dates.sql 의 것으로 다시 만들고 select cron.unschedule('hold-notice-morning');

create or replace function public._hold_approved_notify(_user uuid, _start date, _end date, _days integer, _mem_end date, _late boolean)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_now timestamp := now() at time zone 'Asia/Seoul';
begin
  insert into public.notifications (user_id, title, body, link, pushed_at)
  values (
    _user,
    '⏸ ' || coalesce(to_char(_start, 'FMMM/FMDD') || case when _end > _start then '~' || to_char(_end, 'FMMM/FMDD') else '' end || ' ', '') || '홀딩이 승인됐어요',
    case when _late then '고르신 시작일이 지나서 승인한 날부터 ' || _days || '일이에요 · 만료일은 ' else _days || '일 쉬고 만료일은 ' end
      || to_char(_mem_end, case when to_char(_mem_end, 'YYYY') = to_char(v_now, 'YYYY') then '' else 'YYYY"년 "' end || 'FMMM"월 "FMDD"일"')
      || '(' || (array['일','월','화','수','목','금','토'])[extract(dow from _mem_end)::int + 1] || ')로 늘었어요',
    '/membership?mine=1',
    case when v_now::time >= time '22:00' or v_now::time < time '08:00' then now() end
  );
exception when others then
  null; -- 알림이 안 돼도 승인은 막지 않는다
end;
$function$;
revoke all on function public._hold_approved_notify(uuid, date, date, integer, date, boolean) from public, anon, authenticated;

create or replace function public.hold_notice_morning()
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_sent integer;
begin
  with late as (
    delete from public.notifications n
     where n.link = '/membership?mine=1'
       and n.title like '⏸ %홀딩이 승인됐어요'
       and n.read_at is null
       and n.created_at >= (v_today - 1 + time '22:00') at time zone 'Asia/Seoul'
       and n.created_at < (v_today + time '08:00') at time zone 'Asia/Seoul'
       and exists (select 1 from public.push_subscriptions s where s.user_id = n.user_id and s.active)
    returning n.user_id, n.title, n.body, n.link
  )
  insert into public.notifications (user_id, title, body, link)
  select late.user_id, late.title, late.body, late.link from late;
  get diagnostics v_sent = row_count;
  return v_sent;
end;
$function$;
revoke all on function public.hold_notice_morning() from public, anon, authenticated;

create or replace function public.process_membership_request(_request_id uuid, _approve boolean)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  r public.membership_requests;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_late boolean := false;
  v_end date;
begin
  select * into r from public.membership_requests where id = _request_id for update;
  if not found then raise exception 'request not found'; end if;
  if r.status <> 'pending' then raise exception 'already processed'; end if;
  if not (has_role(auth.uid(),'admin') or has_role(auth.uid(),'super_admin') or is_same_branch(r.user_id)) then
    raise exception 'no permission';
  end if;
  -- 고른 시작일이 승인하기 전에 지났으면 승인한 날부터 같은 일수(대표님 2026-12-16)
  if _approve and r.hold_start < v_today then
    v_late := true;
    r.hold_start := v_today;
    r.hold_end := v_today + r.hold_days - 1;
  end if;
  update public.membership_requests
     set status = case when _approve then 'approved' else 'rejected' end,
         processed_at = now(), processed_by = auth.uid(),
         hold_start = r.hold_start, hold_end = r.hold_end
   where id = _request_id;
  if _approve and r.type in ('hold','postpone') and coalesce(r.hold_days,0) > 0 then
    update public.profiles
       set membership_end = coalesce(membership_end, current_date) + r.hold_days
     where user_id = r.user_id
    returning membership_end into v_end;
    -- 회원에게 쉬는 기간 · 새 만료일 (2026-12-31)
    perform public._hold_approved_notify(r.user_id, r.hold_start, r.hold_end, r.hold_days, v_end, v_late);
  end if;
end;
$function$;

-- 매일 아침 08:09 (UTC 23:09) — 붐비지 않는 분(문서 85)
select cron.schedule('hold-notice-morning', '9 23 * * *', $$select public.hold_notice_morning()$$);

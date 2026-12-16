-- 홀딩 신청 기간 고르기 (2026-12-16 22:27 대표님 「홀딩 신청할때 기간을 입력할수있도록하자 몇일 부터 몇일까지 대신 오늘이전날짜는 안되고
--   오늘부터 가능하도록 하자. 만약 승원이처럼 화요일부터 해달라고하면 지나간 날짜는 홀딩이 어렵다고 안내하고 신청 자체가 안되게 하자」
--   → 고름: 승인이 늦어 시작일이 지났으면 「승인한 날부터」 같은 일수 · 시작일 범위는 「기존 홀딩 규정대로」
--   = 153OS 셀프 홀딩 app_request_hold 와 같게 오늘 이후 · 수강권 끝나는 날까지 · 일수 한도는 지금 그대로
--   (일반 = 화면의 횟수 · 일수 표 · 서류 7~30 = membership_requests_hold_days_chk) · 화면 lib/holdDates.ts · 문서 21).
--
-- ① membership_requests.hold_start · hold_end (한국 날짜 · 둘 다 포함). 이 마이그레이션 전 신청은 비어 있다 = 예전처럼 승인한 날부터.
-- ② 넣을 때 트리거 _membership_request_hold_dates (BEFORE INSERT): 홀딩만 — 기간이 없으면(옛 화면) 오늘부터(승인 때 밀리니 예전과 같은 결과) ·
--    지난 시작일 HOLD_PAST_START · 수강권 끝나는 날 뒤 시작 HOLD_AFTER_END · 끝 < 시작 · 일수 범위 HOLD_BAD_RANGE 로 막고(화면이 「HOLD_…: 」 뒤 글을 보여 줌)
--    hold_days = 끝 − 시작 + 1 로 다시 센다. 홀딩이 아닌 신청에 붙은 기간은 지운다.
-- ③ process_membership_request — 승인할 때 고른 시작일이 이미 지났으면 승인한 날부터 같은 일수로 hold_start · hold_end 를 밀어 저장(나머지 그대로).
-- ④ 브로제이 로봇 계획 _broj_hold_plan · 「브로제이」 칸 broj_control_get — 시작 · 끝 = 저장된 기간(없으면 예전처럼 승인한 날) ·
--    홀딩 사유 메모의 「앱 홀딩 승인 MM/DD」는 승인한 날(시작일이 아니라). 로봇 지시문 5-5 · 노트북 프로그램은 start 가 오늘이 아니면 달력에서 고른다(이미 그렇게 함).
-- ⑤ 관장 알림 membership_request_alert_trg — 「홀딩 7일(12/17~12/23)」.
-- ⑥ 관리자 「앱 현황」 app_activity_board — 신청 줄에 start · end.
-- ④ ⑤ 는 DB 지금 정의 위에 바꿀 줄만 바꾼다(덧대기 — 줄을 못 찾으면 멈춘다).

-- ① 칸 ─────────────────────────────────────────────────────────────
alter table public.membership_requests
  add column if not exists hold_start date,
  add column if not exists hold_end date;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.membership_requests'::regclass and conname = 'membership_requests_hold_dates_chk') then
    alter table public.membership_requests add constraint membership_requests_hold_dates_chk
      check (hold_start is null
             or (hold_end is not null and hold_end >= hold_start and hold_days = (hold_end - hold_start) + 1));
  end if;
end $$;

comment on column public.membership_requests.hold_start is
  '홀딩 시작일(한국 날짜) — 회원이 고른 날 · 승인이 늦으면 승인한 날로 밀림 · 비어 있으면 옛 신청(승인한 날부터) · 2026-12-16';
comment on column public.membership_requests.hold_end is
  '홀딩 마지막 날(포함) — hold_days = hold_end − hold_start + 1';

-- ② 넣을 때 ─────────────────────────────────────────────────────────
create or replace function public._membership_request_hold_dates()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_mend date;
begin
  if new.type is distinct from 'hold' then
    -- 양도 · 환불 · 수험표 · 연기에 붙어 온 기간은 지운다
    new.hold_start := null;
    new.hold_end := null;
    return new;
  end if;
  if new.hold_start is null then
    -- 옛 화면(일수만) — 오늘부터로 적는다. 승인이 늦으면 승인 때 승인한 날로 밀리니 예전(승인한 날부터)과 같은 결과
    if coalesce(new.hold_days, 0) < 1 then
      return new;
    end if;
    new.hold_start := v_today;
    new.hold_end := v_today + new.hold_days - 1;
  end if;
  if new.hold_start < v_today then
    raise exception 'HOLD_PAST_START: 지나간 날짜는 홀딩할 수 없어요 · 오늘(%)부터 고를 수 있어요', to_char(v_today, 'FMMM/FMDD');
  end if;
  if new.hold_end is null then
    if coalesce(new.hold_days, 0) < 1 then
      raise exception 'HOLD_BAD_RANGE: 끝나는 날을 골라 주세요';
    end if;
    new.hold_end := new.hold_start + new.hold_days - 1;
  end if;
  if new.hold_end < new.hold_start then
    raise exception 'HOLD_BAD_RANGE: 끝나는 날이 시작일보다 빨라요';
  end if;
  select p.membership_end into v_mend
    from public.profiles p
   where p.user_id = new.user_id
   order by (p.merged_into is null) desc
   limit 1;
  if v_mend is not null and new.hold_start > v_mend then
    if v_mend < v_today then
      raise exception 'HOLD_AFTER_END: 수강권이 끝나 홀딩을 신청할 수 없어요';
    end if;
    raise exception 'HOLD_AFTER_END: 홀딩은 수강권이 끝나는 날(%)까지 시작해야 해요', to_char(v_mend, 'FMMM/FMDD');
  end if;
  new.hold_days := (new.hold_end - new.hold_start) + 1;
  if coalesce(new.hold_kind, 'regular') in ('medical', 'business_trip') then
    if new.hold_days < 7 or new.hold_days > 30 then
      raise exception 'HOLD_BAD_RANGE: 서류 홀딩은 한 번에 7~30일이에요(지금 %일)', new.hold_days;
    end if;
  elsif new.hold_days > 30 then
    raise exception 'HOLD_BAD_RANGE: 홀딩은 한 번에 30일까지예요(지금 %일)', new.hold_days;
  end if;
  return new;
end;
$fn$;

drop trigger if exists membership_request_hold_dates on public.membership_requests;
create trigger membership_request_hold_dates
  before insert on public.membership_requests
  for each row execute function public._membership_request_hold_dates();

-- ③ 승인할 때 ───────────────────────────────────────────────────────
create or replace function public.process_membership_request(_request_id uuid, _approve boolean)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  r public.membership_requests;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_shift boolean;
begin
  select * into r from public.membership_requests where id = _request_id for update;
  if not found then raise exception 'request not found'; end if;
  if r.status <> 'pending' then raise exception 'already processed'; end if;
  if not (has_role(auth.uid(),'admin') or has_role(auth.uid(),'super_admin') or is_same_branch(r.user_id)) then
    raise exception 'no permission';
  end if;
  -- 2026-12-16 대표님 「승인한 날부터」: 회원이 고른 시작일이 승인할 때 이미 지났으면 승인한 날부터 같은 일수
  v_shift := _approve and r.type in ('hold', 'postpone') and r.hold_start is not null and r.hold_start < v_today
             and coalesce(r.hold_days, 0) > 0;
  update public.membership_requests
     set status = case when _approve then 'approved' else 'rejected' end,
         processed_at = now(), processed_by = auth.uid(),
         hold_start = case when v_shift then v_today else hold_start end,
         hold_end = case when v_shift then v_today + r.hold_days - 1 else hold_end end
   where id = _request_id;
  if _approve and r.type in ('hold','postpone') and coalesce(r.hold_days,0) > 0 then
    update public.profiles
       set membership_end = coalesce(membership_end, current_date) + r.hold_days
     where user_id = r.user_id;
  end if;
end;
$function$;

-- ④ 브로제이 로봇 계획 · 「브로제이」 칸 (덧대기) ─────────────────────
do $patch$
declare
  d text;
  n text;
begin
  d := pg_get_functiondef('public._broj_hold_plan'::regproc);
  n := replace(d, $o1$  -- 시작일 = 승인한 날(대표님 12/15 고름 · 12/04 데스크 홀딩과 같은 방식) · 끝 = 시작 + 일수 − 1
  v_start := (coalesce(r.processed_at, now()) at time zone 'Asia/Seoul')::date;
  v_end := v_start + greatest(coalesce(r.hold_days, 0), 1) - 1;$o1$, $n1$  -- 시작 · 끝 = 회원이 고른 기간(2026-12-16 · 승인이 늦으면 process_membership_request 가 승인한 날로 밀어 저장)
  --   — 옛 신청(기간 없음)은 예전처럼 승인한 날부터(대표님 12/15 고름 · 12/04 데스크 홀딩과 같은 방식) · 끝 = 시작 + 일수 − 1
  v_start := coalesce(r.hold_start, (coalesce(r.processed_at, now()) at time zone 'Asia/Seoul')::date);
  v_end := coalesce(r.hold_end, v_start + greatest(coalesce(r.hold_days, 0), 1) - 1);$n1$);
  if n = d then raise exception '_broj_hold_plan: 시작일 줄을 못 찾음'; end if;
  d := n;
  n := replace(d, $o2$              '마이복서153 앱 홀딩 승인 ' || to_char(v_start, 'MM/DD') || '(' || v_by || ')',$o2$, $n2$              '마이복서153 앱 홀딩 승인 ' || to_char(coalesce(r.processed_at, now()) at time zone 'Asia/Seoul', 'MM/DD') || '(' || v_by || ')',$n2$);
  if n = d then raise exception '_broj_hold_plan: 메모 줄을 못 찾음'; end if;
  execute n;

  d := pg_get_functiondef('public.broj_control_get'::regproc);
  n := replace(d, $o3$                 'start', (r.processed_at at time zone 'Asia/Seoul')::date,$o3$, $n3$                 'start', coalesce(r.hold_start, (r.processed_at at time zone 'Asia/Seoul')::date), 'end', r.hold_end,$n3$);
  if n = d then raise exception 'broj_control_get: start 줄을 못 찾음'; end if;
  execute n;

-- ⑤ 관장 알림 — 홀딩 일수 뒤에 기간 (세 줄 · 덧대기)
  d := pg_get_functiondef('public.membership_request_alert_trg'::regproc);
  n := replace(d, $o4$coalesce(new.hold_days::text || '일', '')$o4$, $n4$coalesce(new.hold_days::text || '일', '') || coalesce('(' || to_char(new.hold_start, 'FMMM/FMDD') || '~' || to_char(new.hold_end, 'FMMM/FMDD') || ')', '')$n4$);
  if n = d then raise exception 'membership_request_alert_trg: 일수 줄을 못 찾음'; end if;
  execute n;
end $patch$;

-- ⑥ 관리자 「앱 현황」 — 신청 줄에 start · end (20261216194119 정의 + 두 칸) ─────
create or replace function public.app_activity_board()
returns json
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
declare
  v_uid uuid := auth.uid();
  s public.broj_entry_settings%rowtype;
  v_orders json;
  v_requests json;
  v_kwsa json;
  v_naver json;
  v_people json;
begin
  if not public._broj_admin(v_uid) then
    raise exception 'FORBIDDEN';
  end if;
  select * into s from public.broj_entry_settings where id = 1;

  -- 앱 결제 — 최근 500 (결제 시각, 없으면 만든 시각)
  select coalesce(json_agg(t.x order by t.at desc), '[]'::json) into v_orders
    from (
      select coalesce(o.paid_at, o.created_at) as at,
             json_build_object(
               'id', o.id, 'user_id', o.user_id, 'branch', o.branch_name, 'product', o.product_name,
               'amount', o.amount, 'list_price', o.list_price, 'mileage', o.mileage_used,
               'status', o.status, 'paid_at', o.paid_at, 'created_at', o.created_at,
               'card', o.appr_card, 'appr', o.appr_num,
               'other_payer', (o.paid_by is not null and o.paid_by <> o.user_id),
               'backfill', o.id = any (coalesce(s.backfill_orders, '{}'::uuid[])),
               'applied', not exists (select 1 from public.payment_order_items i
                                       where i.order_id = o.id and i.applied_at is null and i.reverted_at is null),
               'items', coalesce((
                 select json_agg(json_build_object(
                          'kind', i.kind, 'product', i.product_name, 'months', i.months, 'amount', i.amount,
                          'start', i.start_date, 'end', i.end_date, 'reverted', i.reverted_at is not null)
                        order by case i.kind when 'membership' then 0 when 'sportswear' then 1 when 'locker' then 2 else 3 end)
                   from public.payment_order_items i where i.order_id = o.id), '[]'::json),
               'entry', case when e.order_id is null then null else json_build_object(
                 'status', e.status, 'note', e.note, 'attempts', e.attempts, 'entered_at', e.entered_at,
                 'entered_by', e.entered_by, 'customer', e.broj_customer, 'cancel_noticed_at', e.cancel_noticed_at,
                 'refund_status', e.refund_status, 'refund_note', e.refund_note, 'refund_attempts', e.refund_attempts,
                 'refund_approved_by', e.refund_approved_by, 'refund_done_at', e.refund_done_at) end) as x
        from public.payment_orders o
        left join public.broj_entries e on e.order_id = o.id
       where coalesce(o.bill_id, '') not like 'TEST-%'
       order by coalesce(o.paid_at, o.created_at) desc
       limit 500) t;

  -- 수강권 신청(홀딩 · 연기 · 양도 · 환불 · 수험표) — 최근 500 · 사유는 안 보낸다
  select coalesce(json_agg(t.x order by t.at desc), '[]'::json) into v_requests
    from (
      select r.created_at as at,
             json_build_object(
               'id', r.id, 'user_id', r.user_id, 'branch', r.branch_name, 'type', r.type, 'kind', r.hold_kind,
               'days', r.hold_days, 'start', r.hold_start, 'end', r.hold_end, 'status', r.status, 'created_at', r.created_at, 'processed_at', r.processed_at,
               'processed_by', (select coalesce(nullif(btrim(pp.name), ''), pp.nickname)
                                  from public.profiles pp where pp.user_id = r.processed_by
                                 order by (pp.merged_into is null) desc limit 1),
               'request_name', r.member_name,
               'est_refund', r.est_refund, 'payment_total', r.payment_total, 'transferee', r.transferee_name,
               -- 로봇이 브로제이에 넣는 홀딩인지 — broj_entry_pending.holds 와 같은 조건(홀딩 · 연기 · 일수 · 켜짐 · 선릉 · 홀딩 자동 시작 뒤 승인)
               'auto', (r.type in ('hold', 'postpone') and coalesce(r.hold_days, 0) > 0 and coalesce(s.hold_enabled, false)
                        and r.branch_name = s.branch_name and r.processed_at is not null and r.processed_at >= s.hold_since),
               'entry', case when h.request_id is null then null else json_build_object(
                 'status', h.status, 'note', h.note, 'attempts', h.attempts, 'entered_at', h.entered_at,
                 'entered_by', h.entered_by, 'customer', h.broj_customer, 'app_rental', h.app_rental_extended) end) as x
        from public.membership_requests r
        left join public.broj_hold_entries h on h.request_id = r.id
       order by r.created_at desc
       limit 500) t;

  -- 진흥회 명단 — 앱 회원과는 번호로 잇는다(그 회원의 지금 상태 · 회원 상세)
  with roster as (
    select pr.campaign_key, pr.name, pr.start_date, pr.created_at, pr.link_status, pr.link_sent_at,
           pr.broj_status, pr.broj_note, pr.broj_entered_at, pr.broj_attempts,
           regexp_replace(coalesce(pr.phone, ''), '\D', '', 'g') as ph
      from public.promo_roster pr
     where pr.campaign_key like 'kwsa%'
  ), matched as (
    select distinct on (d.ph) d.ph, d.user_id
      from (select regexp_replace(coalesce(p.phone_number, ''), '\D', '', 'g') as ph, p.user_id, p.merged_into
              from public.profiles p) d
     where d.ph in (select roster.ph from roster where length(roster.ph) >= 10)
     order by d.ph, (d.merged_into is null) desc
  )
  select coalesce(json_agg(json_build_object(
           'campaign', r.campaign_key, 'name', r.name, 'tail', right(r.ph, 4), 'user_id', m.user_id,
           'start_date', r.start_date, 'created_at', r.created_at,
           'link_status', r.link_status, 'link_sent_at', r.link_sent_at,
           'broj_status', r.broj_status, 'broj_note', r.broj_note, 'broj_entered_at', r.broj_entered_at,
           'broj_attempts', r.broj_attempts)
         order by r.created_at desc), '[]'::json) into v_kwsa
    from roster r
    left join matched m on m.ph = r.ph;

  -- 네이버 예약 결제 손님 확인 — 최근 200
  select coalesce(json_agg(json_build_object(
           'id', n.id, 'user_id', n.user_id, 'branch', n.branch_name, 'booker', n.booker_name,
           'tail', right(regexp_replace(coalesce(n.booker_phone, ''), '\D', '', 'g'), 4),
           'product', n.product_name, 'days', n.duration_days, 'amount', n.amount, 'paid_on', n.paid_on,
           'status', n.status, 'created_at', n.created_at, 'resolved_at', n.resolved_at,
           'membership_start', n.membership_start, 'membership_end', n.membership_end,
           'broj_status', n.broj_status, 'broj_note', n.broj_note, 'broj_entered_at', n.broj_entered_at)
         order by n.created_at desc), '[]'::json) into v_naver
    from (select * from public.naver_pay_claims order by created_at desc limit 200) n;

  -- 돌려주는 줄에 나온 회원의 지금 상태
  with ids as (
    select (x->>'user_id')::uuid as user_id from json_array_elements(v_orders) x where x->>'user_id' is not null
    union
    select (x->>'user_id')::uuid from json_array_elements(v_requests) x where x->>'user_id' is not null
    union
    select (x->>'user_id')::uuid from json_array_elements(v_naver) x where x->>'user_id' is not null
    union
    select (x->>'user_id')::uuid from json_array_elements(v_kwsa) x where x->>'user_id' is not null
  )
  select coalesce(json_object_agg(i.user_id, json_build_object(
           'name', p.name, 'nickname', p.nickname,
           'tail', right(regexp_replace(coalesce(p.phone_number, ''), '\D', '', 'g'), 4),
           'branch', p.branch_name,
           'membership_end', p.membership_end, 'locker_end', p.locker_end, 'sportswear_end', p.sportswear_end)), '{}'::json)
    into v_people
    from ids i
    join lateral (select pp.name, pp.nickname, pp.phone_number, pp.branch_name, pp.membership_end, pp.locker_end, pp.sportswear_end
                    from public.profiles pp where pp.user_id = i.user_id
                   order by (pp.merged_into is null) desc limit 1) p on true;

  return json_build_object(
    'now', now(),
    'settings', json_build_object(
      'branch', s.branch_name, 'enabled', s.enabled, 'go_live_at', s.go_live_at,
      'hold_enabled', s.hold_enabled, 'hold_since', s.hold_since, 'refund_mode', s.refund_mode),
    'orders', v_orders,
    'requests', v_requests,
    'kwsa', v_kwsa,
    'naver', v_naver,
    'people', v_people);
end;
$fn$;

revoke all on function public.app_activity_board() from public, anon;
grant execute on function public.app_activity_board() to authenticated;

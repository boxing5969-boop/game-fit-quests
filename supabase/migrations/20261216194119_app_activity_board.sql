-- 앱 결제·신청 현황판 (2026-12-16 대표님 「앱통해서 홀딩이나 결제를 하고 브로제이까지 완료된 사람들 정보와 데이터를 내가 직관적으로
--   확인할수있도록 대시보드 만들어줘 그리고 그 대시보드에서 승인도 할수있게 해줘 현재까지 앱통해 결제한사람 홀딩한 사람 환불 신청한사람
--   현재상태등등 모두 볼수있게해줘」 → 고름: 관리자 「앱 결제」 칸을 「앱 현황」으로 · 대표님 · 관리자만 · 1단계는 앱 기록으로 · 문서 75)
--
-- 새 함수 하나만 더한다(기존 표 · 함수는 그대로). 화면(components/admin/AppActivityBoard.tsx)이 한 번만 부른다 — 문서 85 「새 화면은 서버 함수 하나로」.
--   orders   앱 결제(결제 대기 · 취소 포함, 모의 주문 TEST- 빼고) 최근 500 + 항목 + 브로제이 입력(broj_entries)
--   requests 홀딩 · 연기 · 양도 · 환불 · 수험표 신청 최근 500 + 브로제이 홀딩(broj_hold_entries) — 회원이 쓴 사유(진단 내용 등)는 보내지 않는다
--   kwsa     생활건강체육진흥회 명단(campaign_key kwsa… · 브로제이 3개월 등록 · 가입 링크 문자) — 전화는 뒤 4자리만
--   naver    네이버 예약 결제 손님 확인(브로제이 입력) 최근 200 — 전화는 뒤 4자리만
--   people   돌려주는 줄에 나온 회원만 — 지금 상태(이름 · 앱 이름 · 전화 뒤 4자리 · 수강권 · 락카 · 운동복 끝나는 날)
--   settings 브로제이 자동 입력 지점 · 시작 시각(이 전 결제 · 홀딩은 데스크가 넣음) · 홀딩 자동 시작 · 환불 방식
-- 처리 단추는 원래 함수 그대로: 승인 · 반려 process_membership_request · 브로제이 줄 broj_entry_action · broj_entry_resolve · broj_hold_action.
-- 관리자(admin · super_admin)만 — 아니면 FORBIDDEN.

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
               'days', r.hold_days, 'status', r.status, 'created_at', r.created_at, 'processed_at', r.processed_at,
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

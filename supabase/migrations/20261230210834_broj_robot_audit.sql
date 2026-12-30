-- 브로제이 자동 입력 로봇 — 2026-12-30 전수 검수 · 최적화 (대표님 「최고성능의 브로제이 로봇 검수 최적화 업데이트하자」)
-- 문서: docs/features/82-브로제이-자동-입력.md 「12/30 전수 검수 · 최적화」 · 로봇 코드는 가지 claude/broj-local-robot
-- 12/30 운영에 나눠 적용한 것을 한 파일로 모은 것(다시 돌려도 같다)

-- ══ 계획 _broj_order_plan — 수강권 하나짜리 결제는 앱이 정한 시작일 · 상품 기간으로(수험생 3+1개월이 한 달 짧던 것) ══
CREATE OR REPLACE FUNCTION public._broj_order_plan(p_order uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  o public.payment_orders%rowtype;
  it record;
  ml jsonb;
  v_lines jsonb := '[]'::jsonb;
  v_desk text[] := '{}';
  v_checks text[] := '{}';
  v_name text; v_phone text; v_birth text; v_gender text;
  v_payer_name text; v_payer_phone text;
  v_paid_day date;
  v_key text;
  v_map jsonb;
  v_price bigint;
  v_amount bigint;
  v_disc bigint;
  v_start date;
  v_end date;
  v_sum bigint := 0;
  v_prod record;
  v_pra record;
  v_roster_start date;
  v_total_price bigint;
  v_disc_left bigint;
  v_has_items boolean;
  v_note text;
begin
  select * into o from public.payment_orders where id = p_order;
  if not found then
    return null;
  end if;
  v_paid_day := (coalesce(o.paid_at, o.created_at) at time zone 'Asia/Seoul')::date;

  select p.name, regexp_replace(coalesce(p.phone_number, ''), '[^0-9]', '', 'g'), public._broj_birth(p.birth_date),
         case p.gender when '남' then '남성' when '여' then '여성' end
    into v_name, v_phone, v_birth, v_gender
    from public.profiles p where p.user_id = o.user_id
   order by (p.merged_into is null) desc limit 1;
  if coalesce(v_phone, '') !~ '^01\d{8,9}$' then
    v_desk := array_append(v_desk, '회원 전화번호가 없거나 이상함');
  end if;
  if o.paid_by is not null and o.paid_by <> o.user_id then
    select p.name, regexp_replace(coalesce(p.phone_number, ''), '[^0-9]', '', 'g')
      into v_payer_name, v_payer_phone
      from public.profiles p where p.user_id = o.paid_by
     order by (p.merged_into is null) desc limit 1;
    v_desk := array_append(v_desk, '보호자 결제 — 데스크가 회원 · 번호를 확인해 넣어 주세요');
  end if;

  select exists (select 1 from public.payment_order_items i where i.order_id = o.id) into v_has_items;

  if v_has_items then
    -- 장바구니 주문: 줄마다 짝 하나 (수강권 → 락카 → 운동복)
    for it in
      select i.* from public.payment_order_items i
       where i.order_id = o.id and i.reverted_at is null
       order by case i.kind when 'membership' then 0 when 'locker' then 1 else 2 end, i.created_at
    loop
      if it.kind = 'membership' then
        v_key := 'membership:' || it.product_name;
        select m.lines into v_map from public.broj_product_map m where m.app_key = v_key;
      else
        select m.lines into v_map from public.broj_product_map m where m.app_key = it.kind || ':' || it.months;
        if v_map is null then
          select m.lines into v_map from public.broj_product_map m where m.app_key = it.kind || ':*';
        end if;
      end if;
      if v_map is null or jsonb_array_length(v_map) <> 1 then
        v_desk := array_append(v_desk, ('짝 없는 상품: ' || coalesce(it.product_name, it.kind)));
        continue;
      end if;
      ml := v_map -> 0;
      v_price := coalesce((ml ->> 'price')::bigint, (ml ->> 'per_month')::bigint * greatest(coalesce(it.months, 1), 1));
      v_amount := coalesce(it.amount, 0);
      v_disc := v_price - v_amount;
      if v_disc < 0 then
        v_checks := array_append(v_checks, ('앱 금액이 브로제이 정가보다 큼: ' || coalesce(it.product_name, it.kind)));
        v_price := v_amount;
        v_disc := 0;
      end if;
      v_note := concat_ws(' · ',
        case when coalesce(it.list_amount, v_amount) < v_price then '앱 할인 ' || to_char(v_price - coalesce(it.list_amount, v_amount), 'FM999,999,999') end,
        case when coalesce(it.mileage_used, 0) > 0 then '마일리지 ' || to_char(it.mileage_used, 'FM999,999,999') end);
      if it.start_date is null or it.end_date is null then
        v_desk := array_append(v_desk, ('기간이 아직 없음(결제 반영 전): ' || coalesce(it.product_name, it.kind)));
      end if;
      if ml ? 'check' then
        v_checks := array_append(v_checks, (ml ->> 'check'));
      end if;
      v_lines := v_lines || jsonb_build_object(
        'app', it.product_name, 'app_kind', it.kind, 'app_months', it.months,
        'product', ml ->> 'product', 'type', ml ->> 'type',
        'start', it.start_date, 'end', it.end_date,
        'price', v_price, 'discount', v_disc, 'amount', v_amount,
        'discount_note', nullif(v_note, ''),
        'custom', coalesce((ml ->> 'custom')::boolean, false),
        'locker_number', case when it.kind = 'locker' then '비워 둠(데스크 배정)' end);
      v_sum := v_sum + v_amount;
    end loop;
  else
    -- 예전 단품 주문(진흥회 MOU · 예전 수강권): 상품 하나 → 짝 여러 줄 · 할인은 앞줄부터 나눔
    select p.id, p.name, p.category, p.duration_days into v_prod from public.membership_products p where p.id = o.product_id;
    v_map := null;
    if v_prod.id is not null then
      select m.lines into v_map from public.broj_product_map m where m.app_key = 'product:' || v_prod.id::text;
      if v_map is null and v_prod.category = 'membership' then
        select m.lines into v_map from public.broj_product_map m where m.app_key = 'membership:' || v_prod.name;
      end if;
    end if;
    if v_map is null then
      v_desk := array_append(v_desk, ('짝 없는 상품: ' || coalesce(o.product_name, v_prod.name, '?')));
    else
      select r.* into v_pra from public.promo_rental_applied r where r.order_id = o.id;
      select ro.start_date into v_roster_start
        from public.promo_roster ro
       where ro.phone = v_phone and ro.campaign_key = 'kwsa_2026'
       limit 1;
      -- 12/20 PT: price_from = 'order' 줄은 앱 결제 정가(list_price)를 브로제이 줄 정가로 쓴다(브로제이 상품 정가와 달라 이 주문만 바꿔 넣음 · set_price)
      select coalesce(sum(case when x ->> 'price_from' = 'order'
                               then coalesce(o.list_price::bigint, o.amount::bigint, (x ->> 'price')::bigint, 0)
                               else coalesce((x ->> 'price')::bigint, 0) end), 0)
        into v_total_price from jsonb_array_elements(v_map) x;
      v_disc_left := greatest(v_total_price - coalesce(o.amount, 0), 0);
      if v_total_price < coalesce(o.amount, 0) then
        v_checks := array_append(v_checks, '앱 금액이 브로제이 정가 합보다 큼');
      end if;
      for ml in select x from jsonb_array_elements(v_map) x
      loop
        v_price := case when ml ->> 'price_from' = 'order'
                        then coalesce(o.list_price::bigint, o.amount::bigint, (ml ->> 'price')::bigint, 0)
                        else coalesce((ml ->> 'price')::bigint, 0) end;
        v_disc := least(v_disc_left, v_price);
        v_disc_left := v_disc_left - v_disc;
        v_amount := v_price - v_disc;
        v_start := null;
        v_end := null;
        if ml ->> 'dates' = 'rental:sportswear' or ml ->> 'dates' = 'rental:locker' then
          v_end := case when ml ->> 'dates' = 'rental:sportswear' then v_pra.sportswear_end else v_pra.locker_end end;
          if v_end is not null then
            v_start := (v_end + 1 - make_interval(months => coalesce((ml ->> 'months')::int, 3)))::date;
          else
            v_start := greatest(v_paid_day, coalesce(v_roster_start, v_paid_day));
            v_end := (v_start + make_interval(months => coalesce((ml ->> 'months')::int, 3)))::date - 1;
          end if;
        elsif ml ->> 'dates' = 'paid' then
          -- 12/20 PT(예약권): 결제한 날부터 브로제이 상품 기간(개월) — 앱에는 PT 기간이 없다
          v_start := v_paid_day;
          v_end := (v_start + make_interval(months => coalesce((ml ->> 'months')::int, 1)))::date - 1;
        elsif ml ->> 'dates' = 'item' then
          -- 2026-12-30: 시작일은 앱이 153OS 이용권에 맞춰 둔 날(raw._os_start_date — 재등록은 앞 수강권이 끝난 다음 날),
          --   개월은 앱 상품 기간(÷30일) — 수험생 3+1개월(120일)을 짝 표의 브로제이 상품 개월(3)로 넣으면 한 달이 빠진다
          v_start := case when o.raw ->> '_os_start_date' ~ '^\d{4}-\d{2}-\d{2}$' then (o.raw ->> '_os_start_date')::date end;
          if v_start is null then
            v_start := v_paid_day;
            v_checks := array_append(v_checks, '예전 주문 — 기간은 결제한 날부터로 계산(앱 기록에 시작일 없음)');
          end if;
          v_end := (v_start + make_interval(months => coalesce(nullif(round(v_prod.duration_days / 30.0)::int, 0), (ml ->> 'months')::int, 1)))::date - 1;
        end if;
        if ml ? 'check' then
          v_checks := array_append(v_checks, (ml ->> 'check'));
        end if;
        v_lines := v_lines || jsonb_build_object(
          'app', coalesce(o.product_name, v_prod.name), 'app_kind', 'product', 'app_months', null,
          'product', ml ->> 'product', 'type', ml ->> 'type',
          'start', v_start, 'end', v_end,
          'price', v_price, 'discount', v_disc, 'amount', v_amount,
          'discount_note', case when v_disc > 0 then
              concat_ws(' · ',
                case when coalesce(o.mileage_used, 0) > 0 then '마일리지 ' || to_char(o.mileage_used, 'FM999,999,999') end,
                '앱 할인가') end,
          'custom', false,
          'set_price', coalesce((ml ->> 'set_price')::boolean, false),
          'locker_number', case when ml ->> 'type' = '락커' then '비워 둠(데스크 배정)' end);
        v_sum := v_sum + v_amount;
      end loop;
    end if;
  end if;

  if jsonb_array_length(v_lines) > 0 and v_sum <> coalesce(o.amount, 0) and coalesce(array_length(v_desk, 1), 0) = 0 then
    v_desk := array_append(v_desk, ('금액 계산이 안 맞음(앱 ' || to_char(coalesce(o.amount, 0), 'FM999,999,999') || '원 · 계획 ' || to_char(v_sum, 'FM999,999,999') || '원)'));
  end if;

  return jsonb_build_object(
    'order_id', o.id,
    'order_status', o.status,
    'paid_at', to_char(coalesce(o.paid_at, o.created_at) at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'),
    'paid_day', v_paid_day,
    'member', jsonb_build_object('user_id', o.user_id, 'name', v_name, 'phone', v_phone, 'birth', v_birth, 'gender', v_gender),
    'payer', case when v_payer_name is not null or v_payer_phone is not null
                  then jsonb_build_object('name', v_payer_name, 'phone', v_payer_phone) end,
    'pay', jsonb_build_object('total', coalesce(o.amount, 0), 'method', '카드', 'card', o.appr_card, 'appr_num', o.appr_num,
                              'mileage', coalesce(o.mileage_used, 0), 'list', o.list_price),
    'memo', '마이복서153 앱 결제 ' || to_char(coalesce(o.paid_at, o.created_at) at time zone 'Asia/Seoul', 'MM/DD HH24:MI')
            || case when coalesce(o.appr_num, '') <> '' then ' · 승인번호 ' || o.appr_num else '' end,
    'lines', v_lines,
    'lines_total', v_sum,
    'desk', to_jsonb(v_desk),
    'checks', to_jsonb(v_checks)
  );
end;
$function$;

-- ══ 할 일 broj_entry_pending ══
CREATE OR REPLACE FUNCTION public.broj_entry_pending(p_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s public.broj_entry_settings%rowtype;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  select * into s from public.broj_entry_settings where id = 1;
  if not found then
    return jsonb_build_object('enabled', false, 'orders', '[]'::jsonb, 'cancels', '[]'::jsonb, 'refunds', '[]'::jsonb,
                              'photo_enabled', false, 'hold_enabled', false, 'holds', '[]'::jsonb,
                              'transfer_enabled', false, 'transfers', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'enabled', s.enabled,
    'photo_enabled', s.photo_enabled,
    'refund_mode', s.refund_mode,
    'hold_enabled', s.hold_enabled,
    'transfer_enabled', s.transfer_enabled,
    'branch', s.branch_name,
    'orders', case when not s.enabled then '[]'::jsonb else coalesce((
      select jsonb_agg(pl.j
                       || jsonb_build_object('attempts', coalesce(e.attempts, 0), 'last_note', e.note,
                                             'backfill', o.id = any (s.backfill_orders))
                       || case when c.txt is null then '{}'::jsonb
                               else jsonb_build_object('desk', coalesce(pl.j -> 'desk', '[]'::jsonb) || to_jsonb(c.txt)) end
                       order by o.paid_at)
        from public.payment_orders o
        left join public.broj_entries e on e.order_id = o.id
        cross join lateral (select public._broj_order_plan(o.id) as j) pl
        -- 12/30: 앞 결제를 취소했는데 브로제이 환불 기록이 아직이면 그 이용권이 살아 있는 것으로 보여, 새 결제를 「이미 있음」으로 빠뜨리거나
        --        운동복 · 락커를 그 뒤로 밀어 넣는다 → 환불 기록부터(관리자가 이 글을 보고 「다시 시도」를 누르면 그대로 넣는다)
        left join lateral (
          select '앞 결제(' || to_char(x.paid_at at time zone 'Asia/Seoul', 'MM/DD') || ' ' || to_char(x.amount, 'FM999,999,999')
                 || '원) 취소분이 브로제이에 남아 있을 수 있음 — 환불 기록부터 하고 「다시 시도」를 눌러 주세요' as txt
            from public.payment_orders x
            join public.broj_entries ex on ex.order_id = x.id
           where x.user_id = o.user_id and x.branch_name = o.branch_name and x.id <> o.id
             and x.status in ('canceled', 'refunded') and ex.status in ('done', 'skipped') and coalesce(ex.refund_status, '') <> 'done'
             and x.paid_at > o.paid_at - interval '60 days'
             and not (coalesce(e.note, '') like '%취소분이 브로제이에%' and e.note like '%다시 시도(%')
           order by x.paid_at desc limit 1) c on true
       where o.status = 'paid'
         and o.branch_name = s.branch_name
         and coalesce(o.bill_id, '') not like 'TEST-%'
         and (o.paid_at >= s.go_live_at or o.id = any (s.backfill_orders))
         and (e.order_id is null or (e.status = 'failed' and e.attempts < 3))
         and not exists (select 1 from public.payment_order_items i
                          where i.order_id = o.id and i.applied_at is null and i.reverted_at is null)
         -- 12/30: 항목 없는 수강권 결제는 앱이 시작일(raw._os_start)을 적을 때까지 기다린다 — 최대 10분
         and not (o.raw -> '_os_start' is null and coalesce(o.paid_at, o.created_at) > now() - interval '10 minutes'
                  and not exists (select 1 from public.payment_order_items i where i.order_id = o.id)
                  and exists (select 1 from public.membership_products mp where mp.id = o.product_id and mp.category = 'membership'))
    ), '[]'::jsonb) end,
    -- 브로제이에 넣은 뒤 앱에서 취소된 결제 — 처음 본 것(알림 · 환불 대기로 넘김)
    -- 12/30: 데스크가 먼저 넣어 「이미 있음」 · 「건너뛰기」로 넘긴 결제도(예전엔 취소돼도 아무 안내가 없었다)
    'cancels', coalesce((
      select jsonb_agg(jsonb_build_object(
               'order_id', o.id, 'order_status', o.status,
               'paid_at', to_char(o.paid_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'),
               'amount', o.amount, 'product', o.product_name,
               'customer', e.broj_customer, 'entered_at', e.entered_at)
             order by o.paid_at)
        from public.payment_orders o
        join public.broj_entries e on e.order_id = o.id
       where e.status in ('done', 'skipped')
         and o.status in ('canceled', 'refunded') and e.cancel_noticed_at is null
    ), '[]'::jsonb),
    -- 브로제이 환불 기록 할 일 — 관리자가 「환불 진행」을 눌렀거나 자동 · 꺼져 있으면 없음
    'refunds', case when s.refund_mode = 'off' then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
               'order_id', o.id, 'order_status', o.status,
               'paid_at', to_char(o.paid_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'),
               'amount', o.amount, 'product', o.product_name, 'appr_num', o.appr_num,
               'customer', e.broj_customer, 'detail', e.detail, 'entered_note', e.note,
               'phone', (select regexp_replace(coalesce(pp.phone_number, ''), '\D', '', 'g') from public.profiles pp
                          where pp.user_id = o.user_id order by (pp.merged_into is null) desc limit 1),
               'attempts', e.refund_attempts, 'approved_by', e.refund_approved_by)
             order by o.paid_at)
        from public.payment_orders o
        join public.broj_entries e on e.order_id = o.id
       where e.status = 'done' and o.status in ('canceled', 'refunded')
         and e.refund_status = 'approved' and e.refund_attempts < 3
    ), '[]'::jsonb) end,
    -- 앱에서 승인한 홀딩 → 브로제이 홀딩(2026-12-15) — hold_since 뒤 승인만 · 실패 3번까지 다시
    'holds', case when not s.hold_enabled then '[]'::jsonb else coalesce((
      select jsonb_agg(public._broj_hold_plan(r.id)
                       || jsonb_build_object('attempts', coalesce(h.attempts, 0), 'last_note', h.note)
                       order by r.processed_at)
        from public.membership_requests r
        left join public.broj_hold_entries h on h.request_id = r.id
       where r.status = 'approved'
         and r.type in ('hold', 'postpone')
         and coalesce(r.hold_days, 0) > 0
         and r.branch_name = s.branch_name
         and r.processed_at >= s.hold_since
         and (h.request_id is null or (h.status = 'failed' and h.attempts < 3))
    ), '[]'::jsonb) end,
    -- 앱에서 승인한 양도 → 브로제이 양도(2026-12-17) — transfer_since 뒤 승인만 · 실패 3번까지 다시
    'transfers', case when not s.transfer_enabled then '[]'::jsonb else coalesce((
      select jsonb_agg(public._broj_transfer_plan(r.id)
                       || jsonb_build_object('attempts', coalesce(t.attempts, 0), 'last_note', t.note)
                       order by r.processed_at)
        from public.membership_requests r
        left join public.broj_transfer_entries t on t.request_id = r.id
       where r.status = 'approved'
         and r.type = 'transfer'
         and r.branch_name = s.branch_name
         and r.processed_at >= s.transfer_since
         and (t.request_id is null or (t.status = 'failed' and t.attempts < 3))
    ), '[]'::jsonb) end
  );
end;
$function$;

-- ══ 기록 broj_entry_mark ══
CREATE OR REPLACE FUNCTION public.broj_entry_mark(p_key text, p_order uuid, p_status text, p_note text, p_customer text DEFAULT NULL::text, p_detail jsonb DEFAULT NULL::jsonb, p_by text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_n integer;
  v_mode text;
  v_was text;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  if p_status = 'cancel_noticed' then
    select refund_mode into v_mode from public.broj_entry_settings where id = 1;
    -- 12/30: 「이미 있음」으로 넘긴 결제는 데스크가 넣은 것 — 환불도 데스크 몫이라 환불 대기로 넘기지 않고 알리기만 한다
    select e.status into v_was from public.broj_entries e where e.order_id = p_order;
    if v_was = 'skipped' then
      v_mode := 'off';
    end if;
    update public.broj_entries
       set cancel_noticed_at = now(),
           refund_status = case v_mode when 'auto' then 'approved' when 'confirm' then 'wait' else refund_status end,
           refund_approved_by = case when v_mode = 'auto' then '자동' else refund_approved_by end,
           refund_approved_at = case when v_mode = 'auto' then now() else refund_approved_at end,
           note = left(concat_ws(' · ', note, '앱 결제 취소: ' || coalesce(p_note, '')), 1000),
           updated_at = now()
     where order_id = p_order and status in ('done', 'skipped') and cancel_noticed_at is null;
    get diagnostics v_n = row_count;
    return jsonb_build_object('ok', v_n = 1, 'refund_mode', v_mode);
  end if;
  if p_status in ('refund_done', 'refund_desk', 'refund_failed') then
    update public.broj_entries
       set refund_status = case p_status when 'refund_done' then 'done' when 'refund_desk' then 'desk' else 'failed' end,
           refund_attempts = refund_attempts + case when p_status = 'refund_failed' then 1 else 0 end,
           refund_done_at = case when p_status = 'refund_done' then now() else refund_done_at end,
           refund_note = left(concat_ws(' · ', refund_note, coalesce(p_note, '')), 1000),
           -- 3번 실패하면 데스크로
           updated_at = now()
     where order_id = p_order and status = 'done' and refund_status in ('approved', 'failed');
    get diagnostics v_n = row_count;
    update public.broj_entries set refund_status = 'desk'
     where order_id = p_order and refund_status = 'failed' and refund_attempts >= 3;
    return jsonb_build_object('ok', v_n = 1);
  end if;
  if p_status not in ('done', 'skipped', 'desk', 'failed') then
    raise exception 'BAD_STATUS';
  end if;
  if not exists (select 1 from public.payment_orders o where o.id = p_order) then
    raise exception 'NO_ORDER';
  end if;
  insert into public.broj_entries as e
    (order_id, status, note, broj_customer, detail, attempts, entered_by, entered_at, updated_at)
  values
    (p_order, p_status, left(coalesce(p_note, ''), 1000), left(p_customer, 80), coalesce(p_detail, '{}'::jsonb),
     case when p_status = 'failed' then 1 else 0 end, left(coalesce(p_by, '클로드·예약'), 60),
     case when p_status in ('done', 'skipped') then now() end, now())
  on conflict (order_id) do update set
    -- 12/30: 세 번째 실패는 데스크로(홀딩과 같게) — 예전엔 할 일에서 빠지고 데스크 목록에도 안 떠 아무도 모르게 남았다
    status = case when excluded.status = 'failed' and e.attempts >= 2 then 'desk' else excluded.status end,
    note = case when excluded.status = 'failed' and e.attempts >= 2 then left('3번 실패: ' || excluded.note, 1000) else excluded.note end,
    broj_customer = coalesce(excluded.broj_customer, e.broj_customer),
    detail = case when p_detail is null then e.detail else excluded.detail end,
    attempts = e.attempts + case when excluded.status = 'failed' then 1 else 0 end,
    entered_by = excluded.entered_by,
    entered_at = coalesce(excluded.entered_at, e.entered_at),
    updated_at = now()
  where e.status not in ('done', 'skipped');
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', v_n = 1);
end;
$function$;

-- ══ 진흥회 · 네이버 기록 ══
CREATE OR REPLACE FUNCTION public.kwsa_broj_mark(p_key text, p_phone text, p_status text, p_note text DEFAULT NULL::text, p_customer text DEFAULT NULL::text, p_by text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_n integer;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  if p_status is null or p_status not in ('done', 'skipped', 'desk', 'failed') then
    raise exception 'BAD_STATUS';
  end if;
  update public.promo_roster
     -- 12/30: 세 번째 실패는 데스크로(홀딩과 같게) — 예전엔 할 일에서 빠지고 데스크 목록에도 안 떠 아무도 모르게 남았다
     set broj_status = case when p_status = 'failed' and broj_attempts >= 2 then 'desk' else p_status end,
         broj_note = left(nullif(btrim(case when p_status = 'failed' and broj_attempts >= 2 then '3번 실패: ' else '' end || coalesce(p_note, '')), ''), 1000),
         broj_customer = coalesce(left(nullif(btrim(coalesce(p_customer, '')), ''), 80), broj_customer),
         broj_attempts = broj_attempts + case when p_status = 'failed' then 1 else 0 end,
         broj_entered_at = case when p_status in ('done', 'skipped') then now() else broj_entered_at end,
         broj_entered_by = left(coalesce(nullif(btrim(coalesce(p_by, '')), ''), '클로드·예약'), 60),
         updated_at = now()
   where campaign_key = 'kwsa_2026'
     and phone = regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')
     and coalesce(broj_status, '') not in ('done', 'skipped');
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', v_n = 1);
end;
$function$;

CREATE OR REPLACE FUNCTION public.naver_broj_mark(p_key text, p_id uuid, p_status text, p_note text DEFAULT NULL::text, p_customer text DEFAULT NULL::text, p_by text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_n integer;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  if p_status is null or p_status not in ('done', 'skipped', 'desk', 'failed') then
    raise exception 'BAD_STATUS';
  end if;
  update public.naver_pay_claims
     -- 12/30: 세 번째 실패는 데스크로(홀딩과 같게) — 예전엔 할 일에서 빠지고 데스크 목록에도 안 떠 아무도 모르게 남았다
     set broj_status = case when p_status = 'failed' and broj_attempts >= 2 then 'desk' else p_status end,
         broj_note = left(nullif(btrim(case when p_status = 'failed' and broj_attempts >= 2 then '3번 실패: ' else '' end || coalesce(p_note, '')), ''), 1000),
         broj_customer = coalesce(left(nullif(btrim(coalesce(p_customer, '')), ''), 80), broj_customer),
         broj_attempts = broj_attempts + case when p_status = 'failed' then 1 else 0 end,
         broj_entered_at = case when p_status in ('done', 'skipped') then now() else broj_entered_at end,
         broj_entered_by = left(coalesce(nullif(btrim(coalesce(p_by, '')), ''), '클로드·예약'), 60),
         updated_at = now()
   where id = p_id
     and status = 'matched'
     and coalesce(broj_status, '') not in ('done', 'skipped');
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', v_n = 1);
end;
$function$;

-- ══ 홀딩 기록 broj_hold_mark ══
CREATE OR REPLACE FUNCTION public.broj_hold_mark(p_key text, p_request uuid, p_status text, p_note text, p_customer text DEFAULT NULL::text, p_detail jsonb DEFAULT NULL::jsonb, p_by text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.membership_requests%rowtype;
  v_n integer;
  v_items jsonb;
  v_ends jsonb;
  v_lend date;
  v_send date;
  v_ext jsonb;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  if p_status not in ('done', 'skipped', 'desk', 'failed') then
    raise exception 'BAD_STATUS';
  end if;
  select * into r from public.membership_requests where id = p_request;
  if not found or r.type not in ('hold', 'postpone') then
    raise exception 'NO_REQUEST';
  end if;
  insert into public.broj_hold_entries as e
    (request_id, status, note, broj_customer, detail, attempts, entered_by, entered_at, updated_at)
  values
    (p_request, p_status, left(coalesce(p_note, ''), 1000), left(p_customer, 80), coalesce(p_detail, '{}'::jsonb),
     case when p_status = 'failed' then 1 else 0 end, left(coalesce(p_by, '클로드·예약'), 60),
     case when p_status in ('done', 'skipped') then now() end, now())
  on conflict (request_id) do update set
    status = excluded.status,
    note = excluded.note,
    broj_customer = coalesce(excluded.broj_customer, e.broj_customer),
    detail = case when p_detail is null then e.detail else excluded.detail end,
    attempts = e.attempts + case when excluded.status = 'failed' then 1 else 0 end,
    entered_by = excluded.entered_by,
    entered_at = coalesce(excluded.entered_at, e.entered_at),
    updated_at = now()
  where e.status not in ('done', 'skipped');
  get diagnostics v_n = row_count;
  -- 3번 실패하면 데스크로
  update public.broj_hold_entries set status = 'desk'
   where request_id = p_request and status = 'failed' and attempts >= 3;

  -- 브로제이에서 락커 · 운동복도 같이 홀딩했으면 앱 기간도 같은 일수만큼(한 번만 · 앱에 기간이 있을 때만)
  if v_n = 1 and p_status = 'done' and coalesce(r.hold_days, 0) > 0 then
    v_items := coalesce(p_detail -> 'items', '[]'::jsonb);
    if jsonb_typeof(v_items) = 'array' and (v_items ? 'locker' or v_items ? 'sportswear') then
      -- 12/30: 홀딩 창이 보여 준 새 끝(detail.ends)이 있으면 그 날짜로 — 앱에 적힌 날에 일수만 더하면 앱 날짜가 틀렸을 때 같이 틀린다
      --        (실제 두 건이 7일 · 46일 짧았다) · 날짜 맞추기가 먼저 돌았어도 두 번 더해지지 않는다 ·
      --        앱이 더 길면(주5회 5개월의 운동복 서비스는 브로제이 대여권에 없다) 줄이지 않고 예전처럼 일수만 더한다
      v_ends := case when jsonb_typeof(p_detail -> 'ends') = 'object' then p_detail -> 'ends' else '{}'::jsonb end;
      v_lend := case when v_ends ->> 'locker' ~ '^\d{4}-\d{2}-\d{2}$' then (v_ends ->> 'locker')::date end;
      v_send := case when v_ends ->> 'sportswear' ~ '^\d{4}-\d{2}-\d{2}$' then (v_ends ->> 'sportswear')::date end;
      update public.profiles p
         set locker_end = case when v_items ? 'locker' and p.locker_end is not null
                               then case when v_lend >= p.locker_end then v_lend else p.locker_end + r.hold_days end else p.locker_end end,
             sportswear_end = case when v_items ? 'sportswear' and p.sportswear_end is not null
                                   then case when v_send >= p.sportswear_end then v_send else p.sportswear_end + r.hold_days end else p.sportswear_end end
       where p.user_id = r.user_id and p.merged_into is null
         and ((v_items ? 'locker' and p.locker_end is not null)
              or (v_items ? 'sportswear' and p.sportswear_end is not null))
       returning jsonb_build_object('locker_end', p.locker_end, 'sportswear_end', p.sportswear_end) into v_ext;
      update public.broj_hold_entries
         set app_rental_extended = coalesce(v_ext, '{}'::jsonb)
                                   || jsonb_build_object('days', r.hold_days, 'items', v_items, 'at', now())
       where request_id = p_request;
    end if;
  end if;
  return jsonb_build_object('ok', v_n = 1, 'app_rental', v_ext);
end;
$function$;

-- 브로제이 로봇 손질 — 2026-12-30 대표님 「최고성능의 브로제이 로봇 검수 최적화 업데이트하자」
-- 문서: docs/features/82-브로제이-자동-입력.md 「12/30 전수 검수」
--  1) 문지기 broj_watch_due — 데스크 몫도 바로 깨움(예전엔 정시까지 기록도 알림도 없었다) · 본 지 20분이 지났는데 기록이 하나도 없는 건 다시 ·
--     살아 있다는 표시(watch_beat_at · 5분마다)
--  3) 회차 broj_run_begin — 07:00 문지기 회차 뒤 07:12 정시가 몇 초 모자라 쉬던 것 · 이 회차 뒤에 넘김이 있는지 알려 줌(알림 글이 사실과 맞게)
--  4) 할 일 broj_entry_pending — 항목 없는 수강권 결제는 앱이 시작일을 적을 때까지(최대 10분) 기다림
--  5) 감시 broj_watchdog_tick — 1시간 넘게 밀리면 알림 · 아침 7시에 데스크 몫 다시 알림(22~07시 알림은 휴대폰이 안 울린다)
--  6) 선릉역점 락카 · 운동복 끝나는 날 맞추기 broj_rental_due · broj_rental_sync — 기본은 「보기만」(rental_mode = 'report')
--  7) 앱 용품 「12온스 글러브」 · 「붕대」 브로제이 상품 짝
--  · 자체 점검: `update broj_entry_settings set selftest_at = now()` 를 적으면 문지기가 1분 안에 저장 없는 점검 회차를 부른다(일요일 밤엔 저절로)

-- ── 설정 칸 ──────────────────────────────────────────────────────
alter table public.broj_entry_settings
  add column if not exists rental_mode text not null default 'report',
  add column if not exists rental_synced_at timestamptz,
  add column if not exists watch_beat_at timestamptz,
  add column if not exists watchdog_at timestamptz,
  add column if not exists watchdog_day date,
  add column if not exists retry_day date,
  add column if not exists retry_n integer not null default 0,
  add column if not exists selftest_at timestamptz,      -- 자체 점검을 해 달라고 적어 둔 때(문지기가 바로 깨운다)
  add column if not exists selftest_ran_at timestamptz;  -- 마지막 자체 점검
do $$ begin
  alter table public.broj_entry_settings add constraint broj_entry_settings_rental_mode_ck check (rental_mode in ('off', 'report', 'apply'));
exception when duplicate_object then null; end $$;

-- ── 할 일 번호 모음(문지기 · 넘김 · 감시가 같이 씀) ────────────────
create or replace function public._broj_pending_ids()
 returns text[]
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  v_key text;
  q jsonb;
  w jsonb;
  n jsonb;
  v_ids text[];
begin
  select key into v_key from public.broj_photo_export_key where id = 1;
  q := public.broj_entry_pending(v_key);
  w := public.kwsa_broj_pending(v_key);
  n := public.naver_broj_pending(v_key);
  -- o 앱 결제 · c 취소 알림 · r 환불 기록 · h 홀딩 · t 양도 · k 진흥회 · n 네이버. 데스크 몫(desk)도 넣는다 — 기록 · 알림은 로봇이 한다
  select coalesce(array_agg(distinct x order by x), '{}') into v_ids from (
    select 'o:' || (o->>'order_id') x from jsonb_array_elements(coalesce(q->'orders', '[]')) o
    union all
    select 'c:' || (c->>'order_id') from jsonb_array_elements(coalesce(q->'cancels', '[]')) c
    union all
    select 'r:' || (r->>'order_id') from jsonb_array_elements(coalesce(q->'refunds', '[]')) r
    union all
    select 'h:' || (h->>'request_id') from jsonb_array_elements(coalesce(q->'holds', '[]')) h
    union all
    select 't:' || (t->>'request_id') from jsonb_array_elements(coalesce(q->'transfers', '[]')) t
    union all
    select 'k:' || (k->>'phone') from jsonb_array_elements(coalesce(w->'rows', '[]')) k
    union all
    select 'n:' || (r->>'id') from jsonb_array_elements(coalesce(n->'rows', '[]')) r
  ) t where x is not null;
  return v_ids;
end;
$function$;
revoke all on function public._broj_pending_ids() from public, anon, authenticated;

-- ── 1) 문지기 ────────────────────────────────────────────────────
create or replace function public.broj_watch_due(p_token text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_hash text;
  s public.broj_entry_settings%rowtype;
  v_ids text[];
  v_new text[];
  v_retry text[];
  v_failed text[];
  v_stuck text[] := '{}';
  v_hour int;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  select value into v_hash from public.internal_sync_config where key = 'broj_watch_token';
  if v_hash is null or p_token is null or length(p_token) < 32
     or encode(extensions.digest(p_token, 'sha256'), 'hex') <> v_hash then
    raise exception 'FORBIDDEN';
  end if;

  select * into s from public.broj_entry_settings where id = 1;
  if not found or not s.instant_enabled then
    return jsonb_build_object('due', false, 'why', 'off');
  end if;
  if not (s.enabled or s.refund_mode <> 'off' or s.hold_enabled or s.transfer_enabled) then
    return jsonb_build_object('due', false, 'why', 'off');
  end if;

  -- 12/30: 노트북 문지기가 살아 있다는 표시 — 5분에 한 번만 적는다(broj_watchdog_tick 이 본다)
  if s.watch_beat_at is null or s.watch_beat_at < now() - interval '5 minutes' then
    update public.broj_entry_settings set watch_beat_at = now() where id = 1;
  end if;

  v_hour := extract(hour from (now() at time zone 'Asia/Seoul'))::int;
  if v_hour < 7 or v_hour >= 23 then
    return jsonb_build_object('due', false, 'why', 'night');
  end if;

  if exists (select 1 from public.broj_runs r where r.finished_at is null and r.started_at > now() - interval '25 minutes') then
    return jsonb_build_object('due', false, 'why', 'running');
  end if;

  v_ids := public._broj_pending_ids();
  select coalesce(array_agg(x), '{}') into v_new from unnest(v_ids) x where not (x = any (s.watch_seen));

  -- 자체 점검(저장 없이 화면을 끝까지 따라가 보기)을 적어 두었으면 할 일이 없어도 한 회차 — 못 돌았으면 20분 뒤 다시(하루 안)
  if s.selftest_at > now() - interval '1 day' and s.robot_mode <> 'claude'
     and (s.run_requested_at is null or s.run_requested_at < s.selftest_at or s.run_requested_at < now() - interval '20 minutes') then
    update public.broj_entry_settings
       set watch_seen = v_ids, watch_at = now(), run_requested_at = now(), run_requested_by = '문지기(자체 점검)'
     where id = 1;
    return jsonb_build_object('due', true, 'new', cardinality(v_new), 'pending', cardinality(v_ids), 'selftest', true, 'robot_mode', s.robot_mode);
  end if;

  if cardinality(v_new) = 0 then
    -- 12/17: 실패한 건 다시 — 마지막 실패에서 20분 지난 건(3번 미만 · 지금 할 일 목록에 있는 것)
    --        회차 사이 20분 · 하루 6회차까지 · 브로제이 로그인 풀림으로 멈춘 회차가 3시간 안에 있으면 쉰다
    select coalesce(array_agg(x) filter (where at < now() - interval '20 minutes'), '{}'), coalesce(array_agg(x), '{}')
      into v_retry, v_failed from (
      select 'o:' || e.order_id::text x, e.updated_at at from public.broj_entries e
       where e.status = 'failed' and e.attempts < 3
      union all
      select 'h:' || h.request_id::text, h.updated_at from public.broj_hold_entries h
       where h.status = 'failed' and h.attempts < 3
      union all
      select 't:' || t.request_id::text, t.updated_at from public.broj_transfer_entries t
       where t.status = 'failed' and t.attempts < 3
      union all
      select 'k:' || r.phone, r.updated_at from public.promo_roster r
       where r.broj_status = 'failed' and r.broj_attempts < 3
      union all
      select 'n:' || c.id::text, c.updated_at from public.naver_pay_claims c
       where c.broj_status = 'failed' and c.broj_attempts < 3
    ) t where x = any (v_ids);

    -- 12/30: 불렀는데 20분이 지나도록 기록(넣음 · 데스크 · 실패)이 하나도 없는 것 — 도중에 꺼짐 · 답이 끊김 · 로그인 풀림.
    --        예전엔 「본 것」으로만 남아 정시(23:12)까지 기다렸다(12/14 16:29 결제가 413분). 환불 기록(r:)은 로봇이 넣지 않아 뺀다
    if s.watch_at is null or s.watch_at < now() - interval '20 minutes' then
      select coalesce(array_agg(x), '{}') into v_stuck
        from unnest(v_ids) x where not (x = any (v_failed)) and x not like 'r:%';
    end if;

    if cardinality(v_retry) + cardinality(v_stuck) > 0
       and not exists (select 1 from public.broj_runs r where r.started_at > now() - interval '20 minutes')
       and not exists (select 1 from public.broj_runs r
                        where r.started_at > now() - interval '3 hours' and r.note ~ '로그인.{0,6}풀')
       -- 하루 상한은 부른 횟수로 센다 — 회차 줄(broj_runs)로 세면 코드가 깨져 회차를 못 여는 날 20분마다 끝없이 부른다
       and (case when s.retry_day = v_today then s.retry_n else 0 end) < (case when cardinality(v_stuck) > 0 then 12 else 6 end) then
      update public.broj_entry_settings
         set watch_seen = v_ids, watch_at = now(), run_requested_at = now(),
             retry_day = v_today, retry_n = case when s.retry_day = v_today then s.retry_n else 0 end + 1,
             run_requested_by = case when cardinality(v_retry) > 0 then '문지기(실패 다시)' else '문지기(멈춘 것 다시)' end
       where id = 1;
      return jsonb_build_object('due', true, 'new', 0, 'retry', cardinality(v_retry) + cardinality(v_stuck),
                                'stuck', cardinality(v_stuck), 'pending', cardinality(v_ids), 'robot_mode', s.robot_mode);
    end if;

    if not (s.watch_seen <@ v_ids) then
      update public.broj_entry_settings
         set watch_seen = array(select x from unnest(s.watch_seen) x where x = any (v_ids))
       where id = 1;
    end if;
    return jsonb_build_object('due', false, 'why', 'nothing_new', 'pending', cardinality(v_ids));
  end if;

  update public.broj_entry_settings
     set watch_seen = v_ids, watch_at = now(),
         run_requested_at = now(), run_requested_by = '문지기(결제 직후)'
   where id = 1;
  return jsonb_build_object('due', true, 'new', cardinality(v_new), 'pending', cardinality(v_ids),
                            'robot_mode', s.robot_mode);
end;
$function$;

-- ── 3) 회차 시작 ─────────────────────────────────────────────────
create or replace function public.broj_run_begin(p_key text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  s public.broj_entry_settings%rowtype;
  v_manual boolean;
  v_due boolean;
  v_id uuid;
  v_test boolean;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  select * into s from public.broj_entry_settings where id = 1 for update;
  if not (s.enabled or s.photo_enabled or s.refund_mode <> 'off' or s.hold_enabled or s.transfer_enabled) then
    return jsonb_build_object('go', false, 'why', 'off');
  end if;
  if exists (select 1 from public.broj_runs r where r.finished_at is null and r.started_at > now() - interval '25 minutes') then
    return jsonb_build_object('go', false, 'why', 'running');
  end if;
  v_manual := s.run_requested_at is not null and (s.last_run_at is null or s.run_requested_at >= s.last_run_at);
  -- 예약 작업이 15분마다 깨어나 몇 분 늦게 올 수 있어 여유 · 12/30: 3 → 5분(07:00 문지기 회차 뒤 07:12 정시가 몇 초 모자라 쉬었다)
  v_due := s.last_run_at is null or now() - s.last_run_at >= make_interval(mins => greatest(s.interval_min - 5, 1));
  if not (v_manual or v_due) then
    return jsonb_build_object('go', false, 'why', 'not_due', 'next_at', s.last_run_at + make_interval(mins => s.interval_min));
  end if;
  insert into public.broj_runs (kind, requested_by)
  values (case when v_manual then 'manual' else 'auto' end, case when v_manual then s.run_requested_by end)
  returning id into v_id;
  -- 12/30: 자체 점검 — 적어 두었거나(selftest_at) 일요일 밤 정시 회차(한 주에 한 번 · 브로제이 화면이 바뀐 것을 결제가 오기 전에 안다)
  v_test := coalesce(s.selftest_at > now() - interval '1 day', false)
         or (not v_manual and extract(isodow from now() at time zone 'Asia/Seoul') = 7 and extract(hour from now() at time zone 'Asia/Seoul') >= 22
             and coalesce(s.selftest_ran_at, '-infinity') < now() - interval '6 days');
  update public.broj_entry_settings
     set last_run_at = now(), run_requested_at = null, selftest_at = null, selftest_ran_at = case when v_test then now() else selftest_ran_at end
   where id = 1;
  return jsonb_build_object('go', true, 'run_id', v_id, 'manual', v_manual, 'selftest', v_test,
                            'orders_on', s.enabled, 'photos_on', s.photo_enabled, 'refund_mode', s.refund_mode,
                            'holds_on', s.hold_enabled, 'transfers_on', s.transfer_enabled,
                            -- 12/30: 이 회차에서 막히면 문지기가 바로 클로드 크롬을 띄우나(문지기가 부른 회차 · 하루 4번까지) — 알림 글이 사실과 맞게
                            'handoff', v_manual and s.robot_mode = 'program_claude' and coalesce(s.run_requested_by, '') like '문지기%'
                              and (select count(*) from public.broj_runs r
                                    where r.requested_by = '문지기(클로드 대타)'
                                      and r.started_at >= (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')) < 4);
end;
$function$;

-- ── 5) 감시 ──────────────────────────────────────────────────────
create or replace function public.broj_watchdog_tick(p_dry boolean default false)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  s public.broj_entry_settings%rowtype;
  v_local timestamp := now() at time zone 'Asia/Seoul';
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_seven timestamptz := ((now() at time zone 'Asia/Seoul')::date + time '07:00') at time zone 'Asia/Seoul';
  v_key text;
  v_wait int := 0;
  v_note text;
  v_late text;
  v_desk int := 0;
  v_list text;
  v_morning text;
  v_lock int := 0;
  v_lock_text text;
begin
  select * into s from public.broj_entry_settings where id = 1;
  if not found or not s.enabled then
    return jsonb_build_object('ok', true, 'why', 'off');
  end if;
  select key into v_key from public.broj_photo_export_key where id = 1;

  -- ① 1시간 넘게 브로제이에 못 들어간 할 일 — 3시간에 한 번까지(밤에 온 것은 아침 7시부터 센다)
  select count(*) into v_wait
    from unnest(public._broj_pending_ids()) x
   cross join lateral (
     select case left(x, 2)
       -- 「다시 시도」 · 「지난 결제 넣기」를 방금 누른 것은 그때부터 센다(결제한 때부터 세면 누르자마자 헛알림)
       when 'o:' then (select greatest(coalesce(o.paid_at, o.created_at), e.updated_at, case when o.id = any (s.backfill_orders) then s.updated_at end)
                         from public.payment_orders o left join public.broj_entries e on e.order_id = o.id where o.id = substr(x, 3)::uuid)
       when 'h:' then (select greatest(m.processed_at, e.updated_at)
                         from public.membership_requests m left join public.broj_hold_entries e on e.request_id = m.id where m.id = substr(x, 3)::uuid)
       when 't:' then (select greatest(m.processed_at, e.updated_at)
                         from public.membership_requests m left join public.broj_transfer_entries e on e.request_id = m.id where m.id = substr(x, 3)::uuid)
       when 'n:' then (select greatest(c.resolved_at, c.updated_at) from public.naver_pay_claims c where c.id = substr(x, 3)::uuid)
       when 'k:' then (select greatest(r.created_at, r.updated_at) from public.promo_roster r where r.campaign_key = 'kwsa_2026' and r.phone = substr(x, 3))
     end as at) w
   where w.at is not null and greatest(w.at, v_seven) < now() - interval '60 minutes';
  if v_wait > 0 and (s.watchdog_at is null or s.watchdog_at < now() - interval '3 hours') then
    select r.note into v_note from public.broj_runs r where r.finished_at is not null order by r.started_at desc limit 1;
    v_late := '브로제이에 1시간 넘게 못 넣은 것 ' || v_wait || '건 — ' || case
      when s.watch_beat_at is null or s.watch_beat_at < now() - interval '30 minutes' then
        '로봇 노트북이 꺼져 있거나 인터넷이 끊긴 것 같아요'
        || coalesce('(마지막 신호 ' || to_char(s.watch_beat_at at time zone 'Asia/Seoul', 'MM/DD HH24:MI') || ')', '')
      when v_note ~ '로그인.{0,6}풀' then '로봇의 브로제이 로그인이 풀려 있어요. 노트북에서 「로그인 준비」를 한 번 해 주세요'
      else '로봇이 넣다가 계속 막혀요' end
      || ' · 급하면 데스크에서 먼저 넣고, 로봇이 또 넣지 않게 「브로제이」 칸에서 「건너뛰기」를 눌러 주세요';
  end if;

  -- ② 아침 7시대 한 번 — 데스크가 넣어야 하는데 아직 표시가 없는 것(3일 안). 22~07시 알림은 휴대폰이 울리지 않아 묻혔다
  if v_local::time >= time '07:00' and v_local::time < time '08:00' and s.watchdog_day is distinct from v_today then
    select count(*), string_agg(t.txt, ' · ' order by t.at desc) filter (where t.no <= 5) into v_desk, v_list from (
      select u.txt, u.at, row_number() over (order by u.at desc) no from (
        select left(coalesce(nullif(btrim(p.name), ''), '회원'), 1) || '○○ 결제 ' || to_char(coalesce(o.amount, 0), 'FM999,999,999') || '원' txt, e.updated_at at
          from public.broj_entries e
          join public.payment_orders o on o.id = e.order_id and o.status = 'paid'
          left join lateral (select pp.name from public.profiles pp where pp.user_id = o.user_id order by (pp.merged_into is null) desc limit 1) p on true
         where e.status = 'desk' or (e.status = 'failed' and e.attempts >= 3)
        union all
        select left(coalesce(nullif(btrim(p.name), ''), '회원'), 1) || '○○ 홀딩 ' || m.hold_days || '일', h.updated_at
          from public.broj_hold_entries h
          join public.membership_requests m on m.id = h.request_id and m.status = 'approved'
          left join lateral (select pp.name from public.profiles pp where pp.user_id = m.user_id order by (pp.merged_into is null) desc limit 1) p on true
         where h.status = 'desk' or (h.status = 'failed' and h.attempts >= 3)
        union all
        select left(coalesce(nullif(btrim(p.name), ''), '회원'), 1) || '○○ 양도', t2.updated_at
          from public.broj_transfer_entries t2
          join public.membership_requests m on m.id = t2.request_id and m.status = 'approved'
          left join lateral (select pp.name from public.profiles pp where pp.user_id = m.user_id order by (pp.merged_into is null) desc limit 1) p on true
         where t2.status = 'desk' or (t2.status = 'failed' and t2.attempts >= 3)
        union all
        select left(coalesce(nullif(btrim(r.name), ''), '회원'), 1) || '○○ 진흥회', r.updated_at
          from public.promo_roster r
         where r.campaign_key = 'kwsa_2026' and (r.broj_status = 'desk' or (r.broj_status = 'failed' and r.broj_attempts >= 3))
        union all
        select left(coalesce(nullif(btrim(c.booker_name), ''), '회원'), 1) || '○○ 네이버 ' || to_char(coalesce(c.amount, 0), 'FM999,999,999') || '원', c.updated_at
          from public.naver_pay_claims c
         where c.status = 'matched' and (c.broj_status = 'desk' or (c.broj_status = 'failed' and c.broj_attempts >= 3))
      ) u where u.at > now() - interval '3 days'
    ) t;
    if v_desk > 0 then
      v_morning := '데스크에서 브로제이에 넣어 주셔야 할 것 ' || v_desk || '건: ' || v_list
        || case when v_desk > 5 then ' …' else '' end || ' · 넣은 뒤 「브로제이」 칸에서 「건너뛰기」나 「데스크가 넣었어요」를 누르면 알림이 멈춰요';
    end if;

    -- ③ 락카를 샀는데 브로제이에 번호가 아직 없는 분(어젯밤 견주기에서) — 시작하고 사흘은 날마다, 그 뒤로는 월요일마다
    select count(*), string_agg(t.txt, ' · ' order by t.since desc) filter (where t.no <= 5) into v_lock, v_list from (
      select left(coalesce(nullif(btrim(p.name), ''), '회원'), 1) || '○○(' || to_char(u.since, 'FMMM/FMDD') || '부터)' txt, u.since,
             row_number() over (order by u.since desc) no
        from (select d.user_id, split_part(d.new_value, '~', 1)::date as since from public.broj_rental_diffs d
               where d.held = 'unassigned'
                 and d.sync_id = (select r.id from public.broj_rental_syncs r where r.ok and r.ran_at > now() - interval '36 hours' order by r.ran_at desc limit 1)) u
        left join lateral (select pp.name from public.profiles pp where pp.user_id = u.user_id order by (pp.merged_into is null) desc limit 1) p on true
       where u.since <= v_today and (u.since > v_today - 4 or extract(isodow from v_local) = 1)
    ) t;
    if v_lock > 0 then
      v_lock_text := '락카를 사셨는데 브로제이에 번호가 아직 없는 분 ' || v_lock || '명: ' || v_list
        || case when v_lock > 5 then ' …' else '' end || ' · 데스크에서 락커 번호를 정해 주세요(브로제이 고객 창 「상품내역」에 「미배정 락커」로 보여요)';
    end if;
  end if;

  if not p_dry then
    if v_late is not null then
      perform public.broj_robot_notify(v_key, '🥊 브로제이 자동 입력', v_late);
      update public.broj_entry_settings set watchdog_at = now() where id = 1;
    end if;
    if v_morning is not null then
      perform public.broj_robot_notify(v_key, '🥊 브로제이 자동 입력', v_morning);
    end if;
    if v_lock_text is not null then
      perform public.broj_robot_notify(v_key, '🔐 락카 번호', v_lock_text);
    end if;
    if v_morning is not null or v_lock_text is not null then
      update public.broj_entry_settings set watchdog_day = v_today where id = 1;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'wait', v_wait, 'late', v_late, 'desk', v_desk, 'morning', v_morning, 'locker', v_lock, 'locker_text', v_lock_text, 'dry', p_dry);
end;
$function$;
revoke all on function public.broj_watchdog_tick(boolean) from public, anon, authenticated;

-- ── 6) 선릉역점 락카 · 운동복 끝나는 날 ───────────────────────────
create table if not exists public.broj_rental_syncs (
  id uuid primary key default gen_random_uuid(),
  ran_at timestamptz not null default now(),
  ok boolean not null default true,
  mode text not null,
  by_who text,
  rows_n integer not null default 0,
  matched integer not null default 0,
  meta jsonb not null default '{}'::jsonb,
  result jsonb not null default '{}'::jsonb
);
create table if not exists public.broj_rental_diffs (
  sync_id uuid not null references public.broj_rental_syncs (id) on delete cascade,
  user_id uuid not null,
  field text not null check (field in ('locker_end', 'sportswear_end', 'locker_label')),
  old_value text,
  new_value text,
  -- 왜 안 고쳤나: shorter(앱이 더 길다 — 증정 · 확인 필요) · ended(브로제이에선 끝났거나 환불됐는데 앱엔 남아 있다) ·
  --   busy(아직 안 들어간 결제 · 홀딩이 있다) · refunded(앱에서 돌려준 것이 브로제이엔 남아 있다) ·
  --   unassigned(앱에서 산 락카인데 브로제이에 번호가 아직 없다 · new_value = 산 기간 「시작~끝」)
  held text,
  applied boolean not null default false,
  primary key (sync_id, user_id, field)
);
comment on column public.broj_rental_diffs.held is '왜 안 고쳤나: shorter 앱이 더 김 · ended 브로제이에선 끝남 · busy 아직 안 들어간 결제 · 홀딩 · refunded 앱에서 돌려준 것이 남음 · unassigned 앱에서 산 락카인데 번호가 아직 없음(new_value = 산 기간)';
alter table public.broj_rental_syncs enable row level security;
alter table public.broj_rental_diffs enable row level security;
revoke all on public.broj_rental_syncs, public.broj_rental_diffs from anon, authenticated;

create or replace function public.broj_rental_due(p_key text, p_force boolean default false)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  s public.broj_entry_settings%rowtype;
  v_local timestamp := now() at time zone 'Asia/Seoul';
  v_cut timestamptz;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  select * into s from public.broj_entry_settings where id = 1;
  if not found or s.rental_mode = 'off' then
    return jsonb_build_object('due', false, 'mode', 'off');
  end if;
  -- 하루 한 번 — 가장 가까운 밤 22시 뒤 첫 회차(보통 23:12 · 못 돌았으면 다음 날 아침)
  v_cut := (date_trunc('day', v_local) + interval '22 hours' - case when v_local::time < time '22:00' then interval '1 day' else interval '0' end) at time zone 'Asia/Seoul';
  return jsonb_build_object('due', coalesce(p_force, false) or s.rental_synced_at is null or s.rental_synced_at < v_cut, 'mode', s.rental_mode);
end;
$function$;

/*
 * 번호마다 한 줄(로봇 tap.rentalRows) → 앱 락카 · 운동복 끝나는 날 · 락카 번호와 견준다.
 *   고치는 것(rental_mode = 'apply' 일 때만): 브로제이에서 이용 중인데 앱이 비었거나 더 짧은 것 · 락카 번호.
 *   고치지 않고 적어만 두는 것(held): 앱이 더 긴 것 · 브로제이에선 끝난 것(증정 운동복은 브로제이에 없을 수 있다) · 아직 안 들어간 결제 · 홀딩이 있는 회원 ·
 *     앱에서 취소 · 부분 환불했는데 브로제이엔 남아 있는 것(12/17 운동복 2건 — 그대로 맞추면 5개월이 되살아난다) ·
 *     앱에서 산 락카인데 브로제이에 번호가 아직 없는 것(「미배정 락커」는 락커 목록 · 고객 목록에 안 나오고 고객 창 상품내역에만 있다 — 12/30 화면 확인).
 */
create or replace function public.broj_rental_sync(p_key text, p_rows jsonb, p_meta jsonb default '{}'::jsonb, p_by text default null)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  s public.broj_entry_settings%rowtype;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_n integer;
  v_prev integer;
  v_id uuid;
  v_match integer := 0;
  v_ready integer := 0;
  v_applied integer := 0;
  v_res jsonb;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'BAD_ROWS';
  end if;
  v_n := jsonb_array_length(p_rows);
  select * into s from public.broj_entry_settings where id = 1 for update;
  if not found or s.rental_mode = 'off' then
    return jsonb_build_object('ok', false, 'why', 'off');
  end if;
  update public.broj_entry_settings set rental_synced_at = now() where id = 1;

  -- 목록이 갑자기 줄었으면(화면이 덜 뜸 · 브로제이가 바뀜) 아무것도 고치지 않는다
  select r.rows_n into v_prev from public.broj_rental_syncs r where r.ok order by r.ran_at desc limit 1;
  if v_n < 10 or (v_prev is not null and v_n < v_prev * 0.6) then
    insert into public.broj_rental_syncs (ok, mode, by_who, rows_n, meta, result)
    values (false, s.rental_mode, left(p_by, 60), v_n, coalesce(p_meta, '{}'::jsonb), jsonb_build_object('why', 'too_few', 'prev', v_prev));
    return jsonb_build_object('ok', false, 'why', 'too_few', 'rows', v_n, 'prev', v_prev);
  end if;

  insert into public.broj_rental_syncs (mode, by_who, rows_n, meta)
  values (s.rental_mode, left(p_by, 60), v_n, coalesce(p_meta, '{}'::jsonb))
  returning id into v_id;

  with r as (
    select distinct on (z.phone) z.* from (
      select regexp_replace(coalesce(x ->> 'phone', ''), '\D', '', 'g') as phone,
             nullif(x ->> 'locker_live', '')::date as ll, nullif(x ->> 'locker_past', '')::date as lp,
             left(nullif(btrim(coalesce(x ->> 'locker_no', '')), ''), 40) as ln,
             nullif(x ->> 'wear_live', '')::date as wl, nullif(x ->> 'wear_past', '')::date as wp,
             coalesce((x ->> 'locker_void')::boolean, false) as lv, coalesce((x ->> 'wear_void')::boolean, false) as wv
        from jsonb_array_elements(p_rows) x) z
     where z.phone ~ '^01\d{8,9}$'
     order by z.phone
  ), p as (
    select pr.user_id, regexp_replace(coalesce(pr.phone_number, ''), '\D', '', 'g') as phone,
           pr.locker_end, pr.sportswear_end, pr.locker_label,
           count(*) over (partition by regexp_replace(coalesce(pr.phone_number, ''), '\D', '', 'g')) as same
      from public.profiles pr
     where pr.branch_name = s.branch_name and pr.merged_into is null and coalesce(pr.is_test_account, false) = false
  ), g as (
    select o.user_id, i.kind from public.payment_order_items i join public.payment_orders o on o.id = i.order_id
      left join public.broj_entries e on e.order_id = o.id
     where i.kind in ('locker', 'sportswear') and i.reverted_at is not null and i.end_date >= v_today and coalesce(e.refund_status, '') <> 'done'
    union
    select a.user_id, k.kind from public.promo_rental_applied a left join public.broj_entries e on e.order_id = a.order_id
     cross join lateral (values ('locker', a.locker_end), ('sportswear', a.sportswear_end)) k(kind, end_date)
     where a.reverted_at is not null and k.end_date >= v_today and coalesce(e.refund_status, '') <> 'done'
  ), x as (
    -- 앱에서 산 락카(돌려준 것 빼고 · 아직 안 끝난 것)
    select o.user_id, min(z.s) as s, max(z.e) as e from (
      select i.order_id, i.start_date as s, i.end_date as e from public.payment_order_items i
       where i.kind = 'locker' and i.applied_at is not null and i.reverted_at is null and i.end_date >= v_today
      union all
      select a.order_id, (a.applied_at at time zone 'Asia/Seoul')::date, a.locker_end from public.promo_rental_applied a
       where a.reverted_at is null and a.locker_end >= v_today
    ) z join public.payment_orders o on o.id = z.order_id and o.status = 'paid' and o.branch_name = s.branch_name
     group by o.user_id
  ), m as (
    select p.user_id, p.locker_end, p.sportswear_end, p.locker_label, r.ll, r.lp, r.ln, r.wl, r.wp, r.lv, r.wv, x.s as xs, x.e as xe, r.phone is not null as hit,
           -- 앱에서 돌려준(취소 · 부분 환불) 락카 · 운동복인데 브로제이 환불 기록이 아직인 것
           exists (select 1 from g where g.user_id = p.user_id and g.kind = 'locker') as lr,
           exists (select 1 from g where g.user_id = p.user_id and g.kind = 'sportswear') as wr,
           -- 브로제이에 아직 안 들어간 결제(취소했는데 브로제이 환불 전도) · 승인된 홀딩 — 이번엔 건드리지 않는다
           (exists (select 1 from public.payment_orders o left join public.broj_entries e on e.order_id = o.id
                     where o.user_id = p.user_id and o.branch_name = s.branch_name
                       and ((o.status = 'paid' and o.paid_at >= s.go_live_at and coalesce(o.bill_id, '') not like 'TEST-%'
                             and coalesce(e.status, '') not in ('done', 'skipped'))
                            or (o.status in ('canceled', 'refunded') and e.cancel_noticed_at is null and e.status in ('done', 'skipped'))))
            or exists (select 1 from public.membership_requests q left join public.broj_hold_entries h on h.request_id = q.id
                        where q.user_id = p.user_id and q.status = 'approved' and q.type in ('hold', 'postpone')
                          and q.processed_at >= s.hold_since and coalesce(h.status, '') not in ('done', 'skipped'))) as busy
      from p left join r on r.phone = p.phone left join x on x.user_id = p.user_id
     where p.same = 1 and (r.phone is not null or x.user_id is not null)
  ), d as (
    select m.user_id, 'locker_end'::text as field, m.locker_end::text as old_value,
           case when m.ll is null and m.xe is not null then m.xs::text || '~' || m.xe::text else coalesce(m.ll, m.lp)::text end as new_value,
           case when m.busy then 'busy' when m.ll is null and m.xe is not null then 'unassigned' when m.ll is null then 'ended'
                when m.locker_end > m.ll then 'shorter' when m.lr then 'refunded' end as held
      from m
     where (m.ll is not null and m.locker_end is distinct from m.ll)
        or (m.ll is null and (m.lp is not null or m.lv or m.xe is not null) and m.locker_end >= v_today)
    union all
    select m.user_id, 'sportswear_end', m.sportswear_end::text, coalesce(m.wl, m.wp)::text,
           case when m.busy then 'busy' when m.wl is null then 'ended' when m.sportswear_end > m.wl then 'shorter' when m.wr then 'refunded' end
      from m
     where (m.wl is not null and m.sportswear_end is distinct from m.wl)
        or (m.wl is null and (m.wp is not null or m.wv) and m.sportswear_end >= v_today)
    union all
    select m.user_id, 'locker_label', m.locker_label, m.ln, case when m.busy then 'busy' when m.lr then 'refunded' end
      from m where m.ll is not null and m.ln is not null and m.locker_label is distinct from m.ln
  ), ins as (
    insert into public.broj_rental_diffs (sync_id, user_id, field, old_value, new_value, held)
    select v_id, d.user_id, d.field, d.old_value, d.new_value, d.held from d
    returning 1
  )
  select (select count(*) from m where m.hit) into v_match;

  if s.rental_mode = 'apply' then
    update public.profiles p set locker_end = d.new_value::date
      from public.broj_rental_diffs d
     where d.sync_id = v_id and d.field = 'locker_end' and d.held is null and p.user_id = d.user_id and p.merged_into is null;
    update public.profiles p set sportswear_end = d.new_value::date
      from public.broj_rental_diffs d
     where d.sync_id = v_id and d.field = 'sportswear_end' and d.held is null and p.user_id = d.user_id and p.merged_into is null;
    update public.profiles p set locker_label = d.new_value, locker_updated_at = now(), locker_updated_by = null
      from public.broj_rental_diffs d
     where d.sync_id = v_id and d.field = 'locker_label' and d.held is null and p.user_id = d.user_id and p.merged_into is null;
    update public.broj_rental_diffs set applied = true where sync_id = v_id and held is null;
    get diagnostics v_applied = row_count;
  end if;

  select count(*) filter (where held is null),
         jsonb_build_object(
           'ready', jsonb_build_object('locker_end', count(*) filter (where held is null and field = 'locker_end'),
                                       'sportswear_end', count(*) filter (where held is null and field = 'sportswear_end'),
                                       'locker_label', count(*) filter (where held is null and field = 'locker_label')),
           'shorter', count(*) filter (where held = 'shorter'), 'ended', count(*) filter (where held = 'ended'),
           'busy', count(*) filter (where held = 'busy'), 'refunded', count(*) filter (where held = 'refunded'),
           'unassigned', count(*) filter (where held = 'unassigned'), 'applied', v_applied)
    into v_ready, v_res
    from public.broj_rental_diffs where sync_id = v_id;
  update public.broj_rental_syncs set matched = v_match, result = v_res where id = v_id;
  delete from public.broj_rental_syncs where ran_at < now() - interval '60 days';
  return jsonb_build_object('ok', true, 'mode', s.rental_mode, 'rows', v_n, 'matched', v_match, 'diffs', v_ready, 'applied', v_applied) || (v_res - 'applied');
end;
$function$;
revoke all on function public.broj_rental_due(text, boolean) from public;
revoke all on function public.broj_rental_sync(text, jsonb, jsonb, text) from public;
grant execute on function public.broj_rental_due(text, boolean) to anon, authenticated, service_role;
grant execute on function public.broj_rental_sync(text, jsonb, jsonb, text) to anon, authenticated, service_role;

-- ── 7) 앱 용품 짝 — 브로제이 상품 이름은 진흥회 세트에서 이미 쓰는 것 ─────
insert into public.broj_product_map (app_key, lines, note) values
  ('product:605ba0ef-8bde-4f4d-b9d0-8f3af09c3201', '[{"type":"일반상품","price":50000,"product":"복싱 12온스 글러브"}]'::jsonb, '앱 용품 12온스 글러브'),
  ('product:491732c9-ba08-427e-b83e-b8b37c54dffe', '[{"type":"일반상품","price":10000,"product":"복싱 붕대"}]'::jsonb, '앱 용품 붕대')
on conflict (app_key) do nothing;

-- ── 8) 감시 시계 — 한국 07:08~22:38 · 30분마다(다른 예약 작업이 없는 분 · 문서 85) ─────
select cron.schedule('broj-watchdog', '8,38 22,23,0-13 * * *', $$select public.broj_watchdog_tick()$$);

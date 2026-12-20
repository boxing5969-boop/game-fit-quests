-- 2026-12-20 앱 PT 결제 → 브로제이 자동 입력(문서 82 「PT 자동 입력」 · 대표님 「Pt도 … 자동으로 등록될수있도록 브로제이에」)
-- ① _broj_order_plan 단품 주문 줄: dates 'paid'(결제한 날부터 N개월) · price_from 'order'(앱 결제 정가 → 브로제이 줄 정가) · set_price(로봇이 옵션 창 정가 칸을 바꿈)
--    다른 상품 줄은 그대로(set_price 는 false 로만 더해짐). 함수 본문은 12/20 운영 DB 정의 위에 고쳤다.
-- ② broj_product_map: 앱 「개인 PT 10회 · 20회」 → 브로제이 예약권 「퍼스널 트레이닝 10회권 · 20회권」(종목 1:1 개인 pt · 2 · 4개월)
--    브로제이 정가 690,000 · 990,000 ≠ 앱 700,000 · 1,000,000 → 이 주문만 정가를 앱 결제 정가로(브로제이 「상품의 정가가 변경되었습니다 — 현재 주문 건에만」).
--    담당강사는 「제한없음」 그대로 — 데스크가 정한다(완료 글 「확인:」에 적힘).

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
    select p.id, p.name, p.category into v_prod from public.membership_products p where p.id = o.product_id;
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
          v_start := v_paid_day;
          v_end := (v_start + make_interval(months => coalesce((ml ->> 'months')::int, 1)))::date - 1;
          v_checks := array_append(v_checks, '예전 주문 — 기간은 결제한 날부터로 계산(앱 기록에 시작일 없음)');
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


insert into public.broj_product_map (app_key, lines, note) values
  ('product:b789bdba-3e02-4c7f-a26d-bae253156bfe',
   '[{"type":"예약권","product":"퍼스널 트레이닝 10회권","price":700000,"price_from":"order","set_price":true,"months":2,"dates":"paid","check":"PT 담당강사는 「제한없음」 그대로 — 데스크가 정해 주세요"}]'::jsonb,
   '앱 개인 PT 10회 → 브로제이 예약권 퍼스널 트레이닝 10회권(2개월) · 브로제이 정가 690,000 → 앱 결제 정가로 이 주문만 바꿈'),
  ('product:8b6d1cf4-f1ab-4efa-a342-5b73143b2d7a',
   '[{"type":"예약권","product":"퍼스널 트레이닝 20회권","price":1000000,"price_from":"order","set_price":true,"months":4,"dates":"paid","check":"PT 담당강사는 「제한없음」 그대로 — 데스크가 정해 주세요"}]'::jsonb,
   '앱 개인 PT 20회 → 브로제이 예약권 퍼스널 트레이닝 20회권(4개월) · 브로제이 정가 990,000 → 앱 결제 정가로 이 주문만 바꿈')
on conflict (app_key) do update set lines = excluded.lines, note = excluded.note, updated_at = now();

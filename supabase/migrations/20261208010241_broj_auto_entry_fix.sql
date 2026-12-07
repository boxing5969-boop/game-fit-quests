-- 브로제이 자동 입력 고침 (2026-12-08) — 장바구니 계획에서 글 한 줄을 목록(text[])에 붙일 때
--   따옴표 글만 붙이면 Postgres 가 그 글을 목록으로 읽어 「malformed array literal」로 멈췄다 → array_append 로 바꿈.
--   _broj_order_plan 하나만 다시 만든다(나머지 그대로).

create or replace function public._broj_order_plan(p_order uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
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
      select coalesce(sum(coalesce((x ->> 'price')::bigint, 0)), 0) into v_total_price from jsonb_array_elements(v_map) x;
      v_disc_left := greatest(v_total_price - coalesce(o.amount, 0), 0);
      if v_total_price < coalesce(o.amount, 0) then
        v_checks := array_append(v_checks, '앱 금액이 브로제이 정가 합보다 큼');
      end if;
      for ml in select x from jsonb_array_elements(v_map) x
      loop
        v_price := coalesce((ml ->> 'price')::bigint, 0);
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
$fn$;
revoke all on function public._broj_order_plan(uuid) from public, anon, authenticated;

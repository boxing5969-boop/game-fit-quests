-- 브로제이 자동 입력 (2026-12-08 대표님 00:06 「회원님들 … 마이복서 153 가입하고 얼굴 등록 하고 수강권 결제 락카 운동복 결제 하면
--   개월수에 따라 니가 브로제이에 직접 입력해주는 프로그램 만들수있어?」 · 계획 승인 00:58 「이대로 진행」)
--
-- 결정: 금액 그대로 · 카드 / 07~23시 매시간 / 대표님 PC 크롬 / 락카 번호는 데스크(브로제이엔 기간만) /
--       브로제이에서 못 찾은 지난 앱 결제 3건도 넣기 / 주5회 5개월 = 운동복 5개월 서비스(브로제이 상품 이름과 같게).
--
-- 흐름: 선릉역점 앱 결제(payment_orders · payment_order_items)를 읽어 「브로제이 장바구니 계획」을 만들고
--       (상품 짝 = broj_product_map), 클로드 예약 작업이 열쇠 함수로 꺼내 대표님 크롬 브로제이 현장판매에 넣은 뒤
--       broj_entry_mark 로 결과를 적는다(broj_entries). 관리자 「앱 결제」 칸이 줄마다 상태를 보여 준다.
-- 결제 표는 읽기만 한다 — 결제 줄을 고치는 문장은 없다.
--   · 운동복 서비스는 수강권 줄이 반영(applied_at)된 뒤 도는 트리거가 profiles.sportswear_end 만 늘린다
--     (진흥회 MOU 트리거 payment_orders_roster_rental 과 같은 방식 · 취소되면 그 트리거가 늘린 날만 되돌림).
-- 출입문(브로제이) 얼굴 사진 동의 칸: 진흥회 명단만 → 선릉역점 만 18세 이상 회원 모두.
-- 열쇠는 출입문 사진 꺼내기 열쇠(broj_photo_export_key)를 같이 쓴다 — 이 파일에 값이 없다.

-- 1) 설정 (한 줄) ───────────────────────────────────────────────────────
create table if not exists public.broj_entry_settings (
  id integer primary key default 1 check (id = 1),
  enabled boolean not null default true,
  branch_name text not null default '153복싱짐 선릉역점',
  go_live_at timestamptz not null default now(),
  backfill_orders uuid[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.broj_entry_settings enable row level security;
revoke all on public.broj_entry_settings from anon, authenticated;
comment on table public.broj_entry_settings is '브로제이 자동 입력 설정 — 켜기 · 지점 · 이 시각 뒤 결제만 · 지난 결제 넣기 목록 (2026-12-08)';

insert into public.broj_entry_settings (id, go_live_at, backfill_orders)
values (1, now(), array[
  '39a920a8-0137-401d-882d-e07488f13a7b',  -- 11/09 주3회 기간권 1개월 162,000 (브로제이에서 못 찾음)
  'a0d73eca-b1dc-4e5a-8b4b-d14b34eed751',  -- 11/18 운동복 2개월 18,000
  '16f01c52-c956-405f-be26-4ca1cd442953'   -- 12/07 MOU 풀세트 100,000
]::uuid[])
on conflict (id) do nothing;

-- 2) 상품 짝 (앱 → 브로제이 현장판매 상품 · 이름은 브로제이 화면 글자 그대로) ─────────────
--   app_key: membership:<앱 수강권 이름> · locker:<개월> · sportswear:<개월> · locker:* · sportswear:*(그 밖 개월) · product:<앱 상품 id>(예전 단품 주문)
--   lines: [{product, type(멤버십 · 락커 · 대여권 · 일반상품), price | per_month, months, dates(item · rental:sportswear · rental:locker · 없음), check}]
create table if not exists public.broj_product_map (
  app_key text primary key,
  lines jsonb not null check (jsonb_typeof(lines) = 'array'),
  note text,
  updated_at timestamptz not null default now()
);
alter table public.broj_product_map enable row level security;
revoke all on public.broj_product_map from anon, authenticated;
comment on table public.broj_product_map is '브로제이 자동 입력 — 앱 상품 → 브로제이 현장판매 상품 짝 (2026-12-08 브로제이 상품 19개 기준)';

insert into public.broj_product_map (app_key, lines, note) values
  ('membership:주3회 기간권 1개월',
   '[{"product":"153복싱짐 1개월 주3회 기간권","type":"멤버십","price":180000,"months":1,"dates":"item"}]', null),
  ('membership:주3회 기간권 3개월',
   '[{"product":"153복싱짐 주3회 기간권 3개월","type":"멤버십","price":480000,"months":3,"dates":"item"}]', null),
  ('membership:주3회 기간권 5개월',
   '[{"product":"153복싱짐 주3회 기간권 5개월","type":"멤버십","price":690000,"months":5,"dates":"item"}]', null),
  ('membership:주5회 기간권 1개월',
   '[{"product":"153복싱짐 프리미엄 무제한 1개월 수강권","type":"멤버십","price":220000,"months":1,"dates":"item"}]', '주5회 = 브로제이 프리미엄 무제한(대표님이 넣어 오신 방식)'),
  ('membership:주5회 기간권 3개월',
   '[{"product":"153복싱짐 프리미엄 무제한 3개월 수강권","type":"멤버십","price":540000,"months":3,"dates":"item"}]', null),
  ('membership:주5회 기간권 5개월',
   '[{"product":"153복싱짐 프리미엄 무제한 5개월 수강권+운동복5개월 서비스","type":"멤버십","price":790000,"months":5,"dates":"item"}]', '운동복 5개월 서비스는 앱이 트리거로 넣는다(rental_gift_rules)'),
  ('membership:153 복싱짐 프리미엄 1년 무제한 회원권',
   '[{"product":"153 복싱짐 프리미엄 1년 무제한 회원권","type":"멤버십","price":1580000,"months":12,"dates":"item"}]', null),
  ('membership:수험생 주5회 1개월 (10% 할인)',
   '[{"product":"153복싱짐 프리미엄 무제한 1개월 수강권","type":"멤버십","price":220000,"months":1,"dates":"item"}]', '할인 22,000'),
  ('membership:수험생 주3회 1개월 (10% 할인)',
   '[{"product":"153복싱짐 1개월 주3회 기간권","type":"멤버십","price":180000,"months":1,"dates":"item"}]', '할인 18,000'),
  ('membership:수험생 주5회 3개월+1개월 (글러브·붕대 증정)',
   '[{"product":"153복싱짐 프리미엄 무제한 3개월 수강권","type":"멤버십","price":540000,"months":3,"dates":"item","check":"수험생 3+1개월 — 끝나는 날을 앱과 같게(4개월) · 글러브·붕대 증정"}]', null),
  ('membership:수험생 주3회 3개월+1개월 (글러브·붕대 증정)',
   '[{"product":"153복싱짐 주3회 기간권 3개월","type":"멤버십","price":480000,"months":3,"dates":"item","check":"수험생 3+1개월 — 끝나는 날을 앱과 같게(4개월) · 이용횟수 36회 → 48회 확인 · 글러브·붕대 증정"}]', null),
  ('locker:1', '[{"product":"개인락커 1개월","type":"락커","price":10000,"months":1,"dates":"item"}]', '락카 번호는 데스크'),
  ('locker:3', '[{"product":"개인락커 3개월","type":"락커","price":30000,"months":3,"dates":"item"}]', '락카 번호는 데스크'),
  ('locker:5', '[{"product":"개인락커 5개월","type":"락커","price":50000,"months":5,"dates":"item"}]', '락카 번호는 데스크'),
  ('locker:*', '[{"product":"개인락커 1개월","type":"락커","per_month":10000,"months":1,"dates":"item","custom":true}]', '그 밖 개월 — 1개월 상품에 끝나는 날 · 정가를 바꿔 넣음'),
  ('sportswear:1', '[{"product":"운동복 1개월","type":"대여권","price":10000,"months":1,"dates":"item"}]', null),
  ('sportswear:3', '[{"product":"운동복 3개월","type":"대여권","price":30000,"months":3,"dates":"item"}]', null),
  ('sportswear:*', '[{"product":"운동복 1개월","type":"대여권","per_month":10000,"months":1,"dates":"item","custom":true}]', '그 밖 개월 — 1개월 상품에 끝나는 날 · 정가를 바꿔 넣음'),
  ('product:15310000-0000-4000-a000-000000000001',
   '[{"product":"복싱 12온스 글러브","type":"일반상품","price":50000},{"product":"복싱 붕대","type":"일반상품","price":10000}]', '진흥회 MOU 글러브·붕대 세트 50,000'),
  ('product:15310000-0000-4000-a000-000000000002',
   '[{"product":"운동복 3개월","type":"대여권","price":30000,"months":3,"dates":"rental:sportswear"}]', '진흥회 MOU 운동복 3개월'),
  ('product:15310000-0000-4000-a000-000000000003',
   '[{"product":"개인락커 3개월","type":"락커","price":30000,"months":3,"dates":"rental:locker"}]', '진흥회 MOU 개인 락카 3개월'),
  ('product:15310000-0000-4000-a000-000000000004',
   '[{"product":"운동복 3개월","type":"대여권","price":30000,"months":3,"dates":"rental:sportswear"},{"product":"개인락커 3개월","type":"락커","price":30000,"months":3,"dates":"rental:locker"}]', '진흥회 MOU 운동복+락카 3개월'),
  ('product:15310000-0000-4000-a000-000000000005',
   '[{"product":"복싱 12온스 글러브","type":"일반상품","price":50000},{"product":"복싱 붕대","type":"일반상품","price":10000},{"product":"운동복 3개월","type":"대여권","price":30000,"months":3,"dates":"rental:sportswear"},{"product":"개인락커 3개월","type":"락커","price":30000,"months":3,"dates":"rental:locker"}]', '진흥회 MOU 풀세트 100,000(정가 120,000)')
on conflict (app_key) do nothing;

-- 3) 입력 기록 (주문마다 한 줄) ────────────────────────────────────────────
--   done = 브로제이에 넣음 · skipped = 이미 있어서 건너뜀 · desk = 데스크 확인 · failed = 다음 회차에 다시(3번까지)
create table if not exists public.broj_entries (
  order_id uuid primary key references public.payment_orders(id) on delete cascade,
  status text not null check (status in ('done', 'skipped', 'desk', 'failed')),
  note text,
  broj_customer text,
  detail jsonb not null default '{}'::jsonb,
  attempts integer not null default 0,
  entered_by text,
  entered_at timestamptz,
  cancel_noticed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.broj_entries enable row level security;
revoke all on public.broj_entries from anon, authenticated;
grant select on public.broj_entries to authenticated;
drop policy if exists "admin broj entries select" on public.broj_entries;
create policy "admin broj entries select" on public.broj_entries
  for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'::app_role) or public.has_role((select auth.uid()), 'super_admin'::app_role));
comment on table public.broj_entries is '브로제이 자동 입력 결과 — 앱 결제 주문마다 한 줄 · 함수로만 씀 · 관리자 읽기 (2026-12-08)';

-- 4) 한 주문 → 브로제이 장바구니 계획 ─────────────────────────────────────
create or replace function public._broj_birth(p text)
returns text
language plpgsql
immutable
set search_path to 'public'
as $fn$
begin
  if p ~ '^\d{4}-\d{2}-\d{2}$' then return p; end if;
  if p ~ '^\d{8}$' then return substr(p, 1, 4) || '-' || substr(p, 5, 2) || '-' || substr(p, 7, 2); end if;
  return null;
end;
$fn$;
revoke all on function public._broj_birth(text) from public, anon, authenticated;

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
    v_desk := v_desk || '회원 전화번호가 없거나 이상함';
  end if;
  if o.paid_by is not null and o.paid_by <> o.user_id then
    select p.name, regexp_replace(coalesce(p.phone_number, ''), '[^0-9]', '', 'g')
      into v_payer_name, v_payer_phone
      from public.profiles p where p.user_id = o.paid_by
     order by (p.merged_into is null) desc limit 1;
    v_desk := v_desk || '보호자 결제 — 데스크가 회원 · 번호를 확인해 넣어 주세요';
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
        v_desk := v_desk || ('짝 없는 상품: ' || coalesce(it.product_name, it.kind));
        continue;
      end if;
      ml := v_map -> 0;
      v_price := coalesce((ml ->> 'price')::bigint, (ml ->> 'per_month')::bigint * greatest(coalesce(it.months, 1), 1));
      v_amount := coalesce(it.amount, 0);
      v_disc := v_price - v_amount;
      if v_disc < 0 then
        v_checks := v_checks || ('앱 금액이 브로제이 정가보다 큼: ' || coalesce(it.product_name, it.kind));
        v_price := v_amount;
        v_disc := 0;
      end if;
      v_note := concat_ws(' · ',
        case when coalesce(it.list_amount, v_amount) < v_price then '앱 할인 ' || to_char(v_price - coalesce(it.list_amount, v_amount), 'FM999,999,999') end,
        case when coalesce(it.mileage_used, 0) > 0 then '마일리지 ' || to_char(it.mileage_used, 'FM999,999,999') end);
      if it.start_date is null or it.end_date is null then
        v_desk := v_desk || ('기간이 아직 없음(결제 반영 전): ' || coalesce(it.product_name, it.kind));
      end if;
      if ml ? 'check' then
        v_checks := v_checks || (ml ->> 'check');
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
      v_desk := v_desk || ('짝 없는 상품: ' || coalesce(o.product_name, v_prod.name, '?'));
    else
      select r.* into v_pra from public.promo_rental_applied r where r.order_id = o.id;
      select ro.start_date into v_roster_start
        from public.promo_roster ro
       where ro.phone = v_phone and ro.campaign_key = 'kwsa_2026'
       limit 1;
      select coalesce(sum(coalesce((x ->> 'price')::bigint, 0)), 0) into v_total_price from jsonb_array_elements(v_map) x;
      v_disc_left := greatest(v_total_price - coalesce(o.amount, 0), 0);
      if v_total_price < coalesce(o.amount, 0) then
        v_checks := v_checks || '앱 금액이 브로제이 정가 합보다 큼';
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
          v_checks := v_checks || '예전 주문 — 기간은 결제한 날부터로 계산(앱 기록에 시작일 없음)';
        end if;
        if ml ? 'check' then
          v_checks := v_checks || (ml ->> 'check');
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
    v_desk := v_desk || ('금액 계산이 안 맞음(앱 ' || to_char(coalesce(o.amount, 0), 'FM999,999,999') || '원 · 계획 ' || to_char(v_sum, 'FM999,999,999') || '원)');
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

-- 5) 열쇠 함수 — 꺼내기 · 결과 적기 (클로드 예약 작업) ──────────────────────────
create or replace function public.broj_entry_pending(p_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
declare
  s public.broj_entry_settings%rowtype;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  select * into s from public.broj_entry_settings where id = 1;
  if not found or not s.enabled then
    return jsonb_build_object('enabled', false, 'orders', '[]'::jsonb, 'cancels', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'enabled', true,
    'branch', s.branch_name,
    'orders', coalesce((
      select jsonb_agg(public._broj_order_plan(o.id)
                       || jsonb_build_object('attempts', coalesce(e.attempts, 0), 'last_note', e.note,
                                             'backfill', o.id = any (s.backfill_orders))
                       order by o.paid_at)
        from public.payment_orders o
        left join public.broj_entries e on e.order_id = o.id
       where o.status = 'paid'
         and o.branch_name = s.branch_name
         and coalesce(o.bill_id, '') not like 'TEST-%'
         and (o.paid_at >= s.go_live_at or o.id = any (s.backfill_orders))
         and (e.order_id is null or (e.status = 'failed' and e.attempts < 3))
         -- 결제 반영이 끝난 주문만(기간이 정해진 뒤)
         and not exists (select 1 from public.payment_order_items i
                          where i.order_id = o.id and i.applied_at is null and i.reverted_at is null)
    ), '[]'::jsonb),
    'cancels', coalesce((
      select jsonb_agg(jsonb_build_object(
               'order_id', o.id, 'order_status', o.status,
               'paid_at', to_char(o.paid_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'),
               'amount', o.amount, 'product', o.product_name,
               'customer', e.broj_customer, 'entered_at', e.entered_at)
             order by o.paid_at)
        from public.payment_orders o
        join public.broj_entries e on e.order_id = o.id
       where e.status = 'done' and o.status in ('canceled', 'refunded') and e.cancel_noticed_at is null
    ), '[]'::jsonb)
  );
end;
$fn$;
revoke all on function public.broj_entry_pending(text) from public;
grant execute on function public.broj_entry_pending(text) to anon, authenticated;

create or replace function public.broj_entry_mark(
  p_key text, p_order uuid, p_status text, p_note text,
  p_customer text default null, p_detail jsonb default null, p_by text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $fn$
declare
  v_n integer;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  if p_status = 'cancel_noticed' then
    update public.broj_entries
       set cancel_noticed_at = now(),
           note = left(concat_ws(' · ', note, '앱 결제 취소 → 브로제이 환불은 데스크: ' || coalesce(p_note, '')), 1000),
           updated_at = now()
     where order_id = p_order and status = 'done' and cancel_noticed_at is null;
    get diagnostics v_n = row_count;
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
    status = excluded.status,
    note = excluded.note,
    broj_customer = coalesce(excluded.broj_customer, e.broj_customer),
    detail = case when p_detail is null then e.detail else excluded.detail end,
    attempts = e.attempts + case when excluded.status = 'failed' then 1 else 0 end,
    entered_by = excluded.entered_by,
    entered_at = coalesce(excluded.entered_at, e.entered_at),
    updated_at = now()
  -- 한 번 넣은(또는 건너뛴) 주문은 다시 바꾸지 않는다 — 두 번 넣기 막기
  where e.status not in ('done', 'skipped');
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', v_n = 1);
end;
$fn$;
revoke all on function public.broj_entry_mark(text, uuid, text, text, text, jsonb, text) from public;
grant execute on function public.broj_entry_mark(text, uuid, text, text, text, jsonb, text) to anon, authenticated;

-- 데스크가 직접 넣었을 때 — 관리자 「앱 결제」 칸 「넣었어요」 (데스크 확인 · 실패 줄만)
create or replace function public.broj_entry_resolve(p_order uuid, p_note text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $fn$
declare
  v_uid uuid := auth.uid();
  v_who text;
  v_n integer;
begin
  if v_uid is null or not (public.has_role(v_uid, 'admin'::app_role) or public.has_role(v_uid, 'super_admin'::app_role)) then
    raise exception 'FORBIDDEN';
  end if;
  select coalesce(nullif(btrim(p.name), ''), p.nickname, '관리자') into v_who
    from public.profiles p where p.user_id = v_uid order by (p.merged_into is null) desc limit 1;
  update public.broj_entries
     set status = 'done',
         note = left(concat_ws(' · ', note, '데스크가 넣음(' || coalesce(v_who, '관리자') || ')', nullif(btrim(coalesce(p_note, '')), '')), 1000),
         entered_by = left('데스크:' || coalesce(v_who, '관리자'), 60),
         entered_at = now(),
         updated_at = now()
   where order_id = p_order and status in ('desk', 'failed');
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', v_n = 1);
end;
$fn$;
revoke all on function public.broj_entry_resolve(uuid, text) from public, anon;
grant execute on function public.broj_entry_resolve(uuid, text) to authenticated;

-- 6) 수강권에 딸린 운동복 · 락카 서비스 (주5회 5개월 = 운동복 5개월) ─────────────────────
create table if not exists public.rental_gift_rules (
  product_id uuid primary key references public.membership_products(id) on delete cascade,
  kind text not null check (kind in ('sportswear', 'locker')),
  months integer not null check (months between 1 and 12),
  note text,
  created_at timestamptz not null default now()
);
alter table public.rental_gift_rules enable row level security;
revoke all on public.rental_gift_rules from anon, authenticated;
comment on table public.rental_gift_rules is '수강권에 딸린 운동복 · 락카 서비스 — 그 수강권 줄이 반영되면 기간을 늘린다 (2026-12-08)';

insert into public.rental_gift_rules (product_id, kind, months, note)
select p.id, 'sportswear', 5, '대표님 12/08 「운동복 5개월도 넣기」 — 브로제이 상품 「프리미엄 무제한 5개월 수강권+운동복5개월 서비스」와 같게'
  from public.membership_products p
 where p.id = 'a0b5bd74-a7a6-4584-b5da-3d0f2de0d729'
on conflict (product_id) do nothing;

create table if not exists public.rental_gift_applied (
  item_id uuid primary key references public.payment_order_items(id) on delete cascade,
  order_id uuid not null,
  user_id uuid not null,
  kind text not null,
  months integer not null,
  prev_end date,
  start_date date,
  end_date date,
  applied_at timestamptz not null default now(),
  reverted_at timestamptz,
  revert_note text
);
alter table public.rental_gift_applied enable row level security;
revoke all on public.rental_gift_applied from anon, authenticated;

create or replace function public._rental_gift_apply(p_item uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $fn$
declare
  it public.payment_order_items%rowtype;
  r public.rental_gift_rules%rowtype;
  v_user uuid;
  v_cur date;
  v_start date;
  v_end date;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  select * into it from public.payment_order_items where id = p_item;
  if not found or it.kind <> 'membership' or it.applied_at is null or it.reverted_at is not null or it.product_id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_applicable');
  end if;
  select * into r from public.rental_gift_rules where product_id = it.product_id;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_rule');
  end if;
  if exists (select 1 from public.rental_gift_applied g where g.item_id = it.id) then
    return jsonb_build_object('ok', false, 'reason', 'already');
  end if;
  select o.user_id into v_user from public.payment_orders o where o.id = it.order_id;
  perform 1 from public.profiles where user_id = v_user for update;
  select case r.kind when 'locker' then p.locker_end else p.sportswear_end end into v_cur
    from public.profiles p where p.user_id = v_user
   order by (p.merged_into is null) desc limit 1;
  -- 수강권 시작일에 맞춘다(지금 운동복이 남아 있으면 그 뒤로 이어서) — 끝나는 날 = 시작 + N개월 − 1일
  select pp.start_on, pp.end_on into v_start, v_end
    from public._pass_period(v_cur, least(v_today, coalesce(it.start_date, v_today)), it.start_date, r.months, r.months * 30) pp;
  if r.kind = 'locker' then
    update public.profiles set locker_end = v_end where user_id = v_user;
  else
    update public.profiles set sportswear_end = v_end where user_id = v_user;
  end if;
  insert into public.rental_gift_applied (item_id, order_id, user_id, kind, months, prev_end, start_date, end_date)
  values (it.id, it.order_id, v_user, r.kind, r.months, v_cur, v_start, v_end);
  return jsonb_build_object('ok', true, 'kind', r.kind, 'start', v_start, 'end', v_end);
end;
$fn$;
revoke all on function public._rental_gift_apply(uuid) from public, anon, authenticated;

create or replace function public.payment_order_items_gift_trg()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  g public.rental_gift_applied%rowtype;
  v_n integer := 0;
begin
  if new.kind <> 'membership' then
    return new;
  end if;
  if old.applied_at is null and new.applied_at is not null and new.reverted_at is null then
    perform public._rental_gift_apply(new.id);
  elsif old.reverted_at is null and new.reverted_at is not null then
    -- 결제 취소 — 이 서비스가 늘린 날만 되돌린다(그사이 데스크가 날짜를 고쳤으면 그대로 둔다)
    select * into g from public.rental_gift_applied where item_id = new.id and reverted_at is null;
    if found then
      if g.kind = 'locker' then
        update public.profiles set locker_end = g.prev_end where user_id = g.user_id and locker_end = g.end_date;
      else
        update public.profiles set sportswear_end = g.prev_end where user_id = g.user_id and sportswear_end = g.end_date;
      end if;
      get diagnostics v_n = row_count;
      update public.rental_gift_applied
         set reverted_at = now(),
             revert_note = case when v_n > 0 then '되돌림' else '그사이 날짜가 바뀌어 그대로 둠' end
       where item_id = new.id;
    end if;
  end if;
  return new;
end;
$fn$;
revoke all on function public.payment_order_items_gift_trg() from public, anon, authenticated;

drop trigger if exists payment_order_items_gift on public.payment_order_items;
create trigger payment_order_items_gift
  after update of applied_at, reverted_at on public.payment_order_items
  for each row execute function public.payment_order_items_gift_trg();

-- 이미 산 회원(수강권이 아직 남은 줄)에게도 한 번
select public._rental_gift_apply(i.id)
  from public.payment_order_items i
  join public.rental_gift_rules r on r.product_id = i.product_id
 where i.kind = 'membership' and i.applied_at is not null and i.reverted_at is null
   and i.end_date >= (now() at time zone 'Asia/Seoul')::date
   and not exists (select 1 from public.rental_gift_applied g where g.item_id = i.id);

-- 7) 출입문(브로제이) 얼굴 사진 — 선릉역점 만 18세 이상 회원 모두 ─────────────────────
--   진흥회 명단 회원은 예전처럼 campaign_key = kwsa_2026 · 그 밖 회원은 campaign_key 없음('door')
alter table public.broj_face_photos alter column campaign_key drop not null;
comment on table public.broj_face_photos is '출입문(브로제이) 얼굴 사진 — 선릉역점 회원(진흥회 2026-12-07 → 전체 2026-12-08) · 잠깐 보관 · 브로제이에 올리면 사진은 지운다 · 함수로만';

create or replace function public._broj_photo_campaign(_uid uuid)
returns text
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
declare
  v_branch text;
  v_reason text;
begin
  select p.branch_name into v_branch from public.profiles p where p.user_id = _uid
   order by (p.merged_into is null) desc limit 1;
  v_reason := public._promo_block_reason(_uid, 'kwsa_2026', v_branch);
  if v_reason is null or v_reason = 'used' then
    return 'kwsa_2026';
  end if;
  -- 2026-12-08: 선릉역점 회원이면 누구나(만 18세 이상 · 나이를 모르면 받음 — 화면이 미성년 계정을 먼저 거른다)
  if v_branch = (select s.branch_name from public.broj_entry_settings s where s.id = 1)
     and coalesce(public._sparvid_age(_uid), 99) >= 18 then
    return 'door';
  end if;
  return null;
end;
$fn$;
revoke all on function public._broj_photo_campaign(uuid) from public, anon, authenticated;

create or replace function public.broj_photo_submit(p_photo_b64 text, p_consent_version text)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $fn$
declare
  v_uid uuid := auth.uid();
  v_key text;
  v_bytes bytea;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_row public.broj_face_photos%rowtype;
begin
  if v_uid is null then
    raise exception 'LOGIN_REQUIRED';
  end if;
  v_key := public._broj_photo_campaign(v_uid);
  if v_key is null then
    raise exception 'NOT_ELIGIBLE';
  end if;
  if p_consent_version is distinct from 'broj-photo-2026-12-07' then
    raise exception 'CONSENT_VERSION';
  end if;
  if p_photo_b64 is null or length(p_photo_b64) > 900000 then
    raise exception 'PHOTO_SIZE';
  end if;
  begin
    v_bytes := decode(p_photo_b64, 'base64');
  exception when others then
    raise exception 'PHOTO_FORMAT';
  end;
  if octet_length(v_bytes) < 8000 or octet_length(v_bytes) > 650000 then
    raise exception 'PHOTO_SIZE';
  end if;
  -- JPEG 만(앱 카메라 한 장 · FF D8 FF)
  if substring(v_bytes from 1 for 3) <> '\xffd8ff'::bytea then
    raise exception 'PHOTO_FORMAT';
  end if;
  select * into v_row from public.broj_face_photos b where b.user_id = v_uid for update;
  if found and v_row.day = v_today and v_row.day_count >= 10 then
    raise exception 'TOO_MANY';
  end if;
  insert into public.broj_face_photos as b
    (user_id, campaign_key, photo, photo_bytes, consent_version, consented_at, sent_at, day, day_count,
     uploaded_at, uploaded_by, withdraw_requested_at, updated_at)
  values
    (v_uid, nullif(v_key, 'door'), v_bytes, octet_length(v_bytes), p_consent_version, now(), now(), v_today, 1,
     null, null, null, now())
  on conflict (user_id) do update set
    campaign_key = excluded.campaign_key,
    photo = excluded.photo,
    photo_bytes = excluded.photo_bytes,
    consent_version = excluded.consent_version,
    consented_at = now(),
    sent_at = now(),
    day = v_today,
    day_count = case when b.day = v_today then b.day_count + 1 else 1 end,
    uploaded_at = null,
    uploaded_by = null,
    withdraw_requested_at = null,
    updated_at = now();
  return jsonb_build_object('ok', true, 'sent_at', now());
end;
$fn$;
revoke all on function public.broj_photo_submit(text, text) from public, anon;
grant execute on function public.broj_photo_submit(text, text) to authenticated;

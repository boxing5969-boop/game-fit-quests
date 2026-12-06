-- 153 마켓 2단계 — 비회원 쇼핑 · 상품 공유 · 택배 (2026-12-07 대표님 「마이복서 153 153마켓은 회원가입없이 쇼핑가능하게 하자 그리고 153마켓
--   다른 사람에게 공유가능하게해줘 상품마다 홍보를통해 전국민에게판매하자」)
--   같은 날 대표님이 고른 것: 비회원 일반가 따로(인터넷 최저가 −5% · 회원은 지금처럼 −15%) · 택배 + 지점 수령(택배비 3,000원 · 10만 원 이상 무료)
--   · 결제선생 카톡 결제 링크(운영진 확인 뒤 · 결제 영역 승인) · 만들고 확인 뒤 켜기(골든챔스 · 세무사 확인 전엔 스위치 꺼짐).
--
-- 새 설정 1(app_settings 'market_public' · 처음엔 꺼짐) · 새 칸 1(market_products.guest_ship) · 새 표 4 · 새 함수만.
-- 기존 표 · 함수(market_home · market_order_place · market_admin_* · 결제 payssam)는 손대지 않는다. 줄을 지우는 문장은 없다.
--
--   · 공개 화면(market_public_home — 로그인 없이): 켠 판매 지점(market_public.branch)의 상품을 일반가로. 회원가는 함께 알려 준다.
--       스위치가 꺼져 있으면 {on:false} — 대표님 · 관리자는 미리 본다(preview · 주문은 못 함).
--   · 비회원 주문(market_guest_orders): 휴대폰 인증 뒤 Edge Function market-guest 가 서버 키로 _market_guest_order_create 를 부른다.
--       applied 주문 접수 → billed 결제 링크 보냄(카톡) → paid 결제 완료(결제선생 콜백 또는 운영진 확인) → ordered 발주
--       → arrived 지점 도착 → shipped 택배 보냄(송장) / delivered 받음 · canceled 취소.
--   · 공유 · 열어 봄(market_share_events): 상품마다 홍보가 얼마나 퍼졌는지(공유 · 링크로 열어 봄 · 비회원 주문) — 운영진 주문함 「비회원」 칸.
--   · 휴대폰 인증번호(market_guest_sms) · 조회 횟수(market_guest_hits)는 Edge Function 만 쓴다.
--
-- 켜기: 운영진 주문함 「비회원」 칸의 스위치(market_admin_public_save) — 골든챔스 확인 · 판매자 정보 · 통신판매업 신고번호(또는 면제 확인)가 다 있어야 켜진다.
-- 끄기: update public.app_settings set value = jsonb_set(value, '{on}', 'false'::jsonb) where key = 'market_public';

insert into public.app_settings (key, value, updated_at)
values (
  'market_public',
  jsonb_build_object(
    'note', '153 마켓 2단계 비회원 판매 (2026-12-07). on = 로그인 없이 보고 주문(처음엔 꺼짐) · branch = 판매 지점(상품 범위 · 판매자 정보 · 주문함 · 결제) · guest_off_pct = 일반가 = 인터넷 최저가(없으면 공식몰 판매가)에서 낮추는 %(100원 올림 · 회원가 아래로는 안 내림) · ship_fee 택배비 · free_ship_over 이 금액 이상 무료 · pickup = 지점에서 받기 가능한 곳 · max_open_per_phone 번호 하나의 결제 전 주문 수 · supplier_ok 골든챔스 확인 · mail_order_exempt 통신판매업 신고 면제 확인(세무사).',
    'on', false,
    'branch', '153복싱짐 선릉역점',
    'guest_off_pct', 5,
    'ship_fee', 3000,
    'free_ship_over', 100000,
    'pickup', jsonb_build_array('153복싱짐 선릉역점'),
    'max_open_per_phone', 3,
    'supplier_ok', false,
    'mail_order_exempt', false
  ),
  now()
)
on conflict (key) do nothing;

-- 택배로 보낼 수 있는 상품인가 — 큰 기구(샌드백 등)는 지점에서만 받는다
alter table public.market_products add column if not exists guest_ship boolean not null default true;
update public.market_products set guest_ship = false where guest_ship and lead_note like '큰 기구%';

-- ───────────────────────── 표 ─────────────────────────

create table if not exists public.market_guest_orders (
  id             uuid primary key default gen_random_uuid(),
  order_no       text not null unique check (order_no ~ '^G[0-9]{6}-[0-9A-F]{4}$'),
  branch_name    text not null,
  buyer_name     text not null check (char_length(buyer_name) between 1 and 40),
  buyer_phone    text not null check (buyer_phone ~ '^01[016789][0-9]{7,8}$'),
  items          jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 10),
  goods_amount   integer not null check (goods_amount >= 0),
  ship_fee       integer not null default 0 check (ship_fee >= 0),
  amount         integer not null check (amount >= 0),
  method         text not null check (method in ('ship', 'pickup')),
  pickup_branch  text,
  ship_zip       text check (ship_zip is null or ship_zip ~ '^[0-9]{5}$'),
  ship_addr1     text check (ship_addr1 is null or char_length(ship_addr1) between 5 and 120),
  ship_addr2     text check (ship_addr2 is null or char_length(ship_addr2) <= 80),
  ship_memo      text check (ship_memo is null or char_length(ship_memo) <= 60),
  note           text check (note is null or char_length(note) <= 100),
  ref_code       text check (ref_code is null or ref_code ~ '^[A-Z0-9]{6,12}$'),
  ref_user       uuid,
  agree          jsonb not null default '{}'::jsonb,
  status         text not null default 'applied'
                 check (status in ('applied', 'billed', 'paid', 'ordered', 'arrived', 'shipped', 'delivered', 'canceled')),
  bill_id        text unique check (bill_id is null or bill_id ~ '^[A-Za-z0-9]{6,20}$'),
  pay_url        text check (pay_url is null or (pay_url ~ '^https://' and char_length(pay_url) <= 300)),
  pay_member     text check (pay_member is null or char_length(pay_member) <= 60),
  bill_count     integer not null default 0,
  billed_at      timestamptz,
  billed_by      uuid,
  paid_at        timestamptz,
  paid_amount    integer,
  paid_by        uuid,
  ordered_at     timestamptz,
  ordered_by     uuid,
  arrived_at     timestamptz,
  arrived_by     uuid,
  shipped_at     timestamptz,
  shipped_by     uuid,
  ship_company   text check (ship_company is null or char_length(ship_company) between 1 and 20),
  ship_track     text check (ship_track is null or ship_track ~ '^[0-9A-Za-z-]{6,30}$'),
  delivered_at   timestamptz,
  delivered_by   uuid,
  canceled_at    timestamptz,
  canceled_by    uuid,
  cancel_reason  text check (cancel_reason is null or char_length(cancel_reason) <= 100),
  staff_memo     text check (staff_memo is null or char_length(staff_memo) <= 200),
  created_at     timestamptz not null default clock_timestamp(),
  updated_at     timestamptz not null default now(),
  constraint market_guest_ship_addr check (method <> 'ship' or ship_addr1 is not null),
  constraint market_guest_pickup_at check (method <> 'pickup' or pickup_branch is not null)
);

create index if not exists market_guest_orders_phone_idx on public.market_guest_orders (buyer_phone, created_at desc);
create index if not exists market_guest_orders_branch_idx on public.market_guest_orders (branch_name, created_at desc);

-- 휴대폰 인증번호 — 번호 · 번호는 HMAC 만(평문 없음). Edge Function market-guest 가 서버 키로만 쓴다.
create table if not exists public.market_guest_sms (
  id          uuid primary key default gen_random_uuid(),
  phone_hash  text not null,
  code_hash   text not null,
  ip_hash     text,
  attempts    integer not null default 0,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);

create index if not exists market_guest_sms_phone_idx on public.market_guest_sms (phone_hash, created_at desc);
create index if not exists market_guest_sms_ip_idx on public.market_guest_sms (ip_hash, created_at desc);

-- 비회원 주문 조회 · 취소 시도 — 접속지마다 너무 많이 틀리면 잠깐 막는다(주문 번호 무작위 대입 막기)
create table if not exists public.market_guest_hits (
  id          bigserial primary key,
  kind        text not null check (kind in ('lookup', 'cancel', 'order')),
  ip_hash     text,
  phone_hash  text,
  ok          boolean not null default false,
  created_at  timestamptz not null default now()
);

create index if not exists market_guest_hits_ip_idx on public.market_guest_hits (ip_hash, created_at desc);

-- 상품마다 홍보 — 공유(share) · 공유 링크로 열어 봄(open). product_id 가 비면 마켓 전체.
create table if not exists public.market_share_events (
  id          bigserial primary key,
  product_id  uuid references public.market_products (id) on delete set null,
  kind        text not null check (kind in ('share', 'open')),
  ref_user    uuid,
  by_user     uuid,
  day         date not null default ((now() at time zone 'Asia/Seoul')::date),
  created_at  timestamptz not null default now()
);

create index if not exists market_share_events_product_idx on public.market_share_events (product_id, day);
create index if not exists market_share_events_day_idx on public.market_share_events (day);

alter table public.market_guest_orders enable row level security;
alter table public.market_guest_sms enable row level security;
alter table public.market_guest_hits enable row level security;
alter table public.market_share_events enable row level security;
revoke all on public.market_guest_orders from anon, authenticated;
revoke all on public.market_guest_sms from anon, authenticated;
revoke all on public.market_guest_hits from anon, authenticated;
revoke all on public.market_share_events from anon, authenticated;
revoke all on sequence public.market_guest_hits_id_seq from anon, authenticated;
revoke all on sequence public.market_share_events_id_seq from anon, authenticated;

-- ───────────────────────── 안쪽 함수 ─────────────────────────

create or replace function public._market_pub_conf()
returns jsonb
language sql
stable security definer
set search_path to 'public'
as $$
  select coalesce((select s.value from public.app_settings s where s.key = 'market_public'), '{}'::jsonb)
$$;

-- 일반가 = 인터넷 최저가(없으면 공식몰 판매가)에서 off% 낮춰 100원 올림 · 회원가 아래로는 내리지 않는다(도매가 바닥은 회원가가 지킨다)
create or replace function public._market_guest_price(p public.market_products, _off numeric)
returns integer
language sql
immutable
set search_path to 'public'
as $$
  select greatest(
           p.price,
           case
             when coalesce(p.compare_price, p.list_price) is null then p.price
             else (ceil(coalesce(p.compare_price, p.list_price) * (100 - least(greatest(coalesce(_off, 5), 0), 15)) / 10000.0) * 100)::int
           end
         )
$$;

create or replace function public._market_pub_product_json(p public.market_products, _off numeric)
returns jsonb
language sql
stable
set search_path to 'public'
as $$
  select public._market_product_json(p, false, false)
      || jsonb_build_object(
           'price', public._market_guest_price(p, _off),
           'member_price', p.price,
           'ship_ok', p.guest_ship
         )
      || case when not p.guest_ship then jsonb_build_object('lead_note', '큰 기구라 지점에서만 받을 수 있어요') else '{}'::jsonb end
$$;

-- 판매자 정보 · 켜기 조건 — 골든챔스 확인 · 판매자 정보 다섯 칸 · 통신판매업 신고번호(또는 면제 확인)
create or replace function public._market_pub_ready(_conf jsonb)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  v_seller jsonb := public._market_conf() -> 'sellers' -> (_conf ->> 'branch');
  v_seller_ok boolean;
  v_mail_ok boolean;
  v_supplier_ok boolean := coalesce((_conf ->> 'supplier_ok')::boolean, false);
begin
  v_seller_ok := v_seller is not null
             and coalesce(btrim(v_seller ->> 'name'), '') <> ''
             and coalesce(btrim(v_seller ->> 'owner'), '') <> ''
             and coalesce(btrim(v_seller ->> 'biz_no'), '') <> ''
             and coalesce(btrim(v_seller ->> 'address'), '') <> ''
             and coalesce(btrim(v_seller ->> 'tel'), '') <> '';
  v_mail_ok := coalesce(btrim(v_seller ->> 'mail_order_no'), '') <> ''
            or coalesce((_conf ->> 'mail_order_exempt')::boolean, false);
  return jsonb_build_object(
    'supplier_ok', v_supplier_ok,
    'seller_ok', v_seller_ok,
    'mail_order_ok', v_mail_ok,
    'mail_order_no', nullif(btrim(coalesce(v_seller ->> 'mail_order_no', '')), ''),
    'ready', v_supplier_ok and v_seller_ok and v_mail_ok
  );
end $$;

create or replace function public._market_mask_phone(_p text)
returns text
language sql
immutable
as $$
  select case when _p is null or char_length(_p) < 10 then '***' else left(_p, 3) || '-****-' || right(_p, 4) end
$$;

create or replace function public._market_guest_json(o public.market_guest_orders, _staff boolean)
returns jsonb
language sql
stable
set search_path to 'public'
as $$
  select jsonb_build_object(
           'id', o.id, 'order_no', o.order_no, 'items', o.items,
           'goods_amount', o.goods_amount, 'ship_fee', o.ship_fee, 'amount', o.amount,
           'method', o.method, 'pickup_branch', o.pickup_branch,
           'ship_addr', nullif(concat_ws(' ', o.ship_addr1, o.ship_addr2), ''),
           'status', o.status, 'note', o.note,
           'pay_url', case when o.status = 'billed' then o.pay_url end,
           'created_at', o.created_at, 'billed_at', o.billed_at, 'paid_at', o.paid_at,
           'ordered_at', o.ordered_at, 'arrived_at', o.arrived_at, 'shipped_at', o.shipped_at,
           'ship_company', o.ship_company, 'ship_track', o.ship_track,
           'delivered_at', o.delivered_at, 'canceled_at', o.canceled_at, 'cancel_reason', o.cancel_reason,
           'buyer_name', o.buyer_name,
           'buyer_phone', case when _staff then o.buyer_phone else public._market_mask_phone(o.buyer_phone) end
         )
      || case when _staff then jsonb_build_object(
           'branch', o.branch_name, 'ship_zip', o.ship_zip, 'ship_addr1', o.ship_addr1, 'ship_addr2', o.ship_addr2,
           'ship_memo', o.ship_memo, 'staff_memo', o.staff_memo, 'bill_count', o.bill_count, 'has_bill', o.bill_id is not null,
           'paid_amount', o.paid_amount, 'paid_via', case when o.paid_at is null then null when o.paid_by is null then 'link' else 'staff' end,
           'ref_name', (select coalesce(nullif(btrim(p.nickname), ''), nullif(btrim(p.name), '')) from public.profiles p where p.user_id = o.ref_user limit 1)
         ) else '{}'::jsonb end
$$;

-- 비회원 주문 넣기 — Edge Function market-guest 가 휴대폰 인증을 확인한 뒤에만 부른다(서버 키).
--   p: {name, phone, items:[{product_id, option, qty}], method 'ship'|'pickup', pickup, zip, addr1, addr2, ship_memo, note, ref, agree:{privacy, terms, v}}
create or replace function public._market_guest_order_create(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_conf    jsonb := public._market_pub_conf();
  v_branch  text := v_conf ->> 'branch';
  v_off     numeric := coalesce(nullif(v_conf ->> 'guest_off_pct', '')::numeric, 5);
  v_fee     int := coalesce(nullif(v_conf ->> 'ship_fee', '')::int, 3000);
  v_free    int := coalesce(nullif(v_conf ->> 'free_ship_over', '')::int, 100000);
  v_maxopen int := coalesce(nullif(v_conf ->> 'max_open_per_phone', '')::int, 3);
  v_name    text := nullif(btrim(regexp_replace(coalesce(p ->> 'name', ''), '\s+', ' ', 'g')), '');
  v_phone   text := regexp_replace(coalesce(p ->> 'phone', ''), '[^0-9]', '', 'g');
  v_method  text := coalesce(p ->> 'method', '');
  v_pickup  text := nullif(btrim(coalesce(p ->> 'pickup', '')), '');
  v_zip     text := nullif(regexp_replace(coalesce(p ->> 'zip', ''), '[^0-9]', '', 'g'), '');
  v_addr1   text := nullif(btrim(regexp_replace(coalesce(p ->> 'addr1', ''), '\s+', ' ', 'g')), '');
  v_addr2   text := nullif(btrim(regexp_replace(coalesce(p ->> 'addr2', ''), '\s+', ' ', 'g')), '');
  v_smemo   text := nullif(btrim(regexp_replace(coalesce(p ->> 'ship_memo', ''), '\s+', ' ', 'g')), '');
  v_note    text := nullif(btrim(regexp_replace(coalesce(p ->> 'note', ''), '\s+', ' ', 'g')), '');
  v_ref     text := nullif(upper(btrim(coalesce(p ->> 'ref', ''))), '');
  v_refu    uuid;
  v_it      jsonb;
  v_pid     uuid;
  v_opt     text;
  v_qty     int;
  v_p       public.market_products;
  v_unit    int;
  v_items   jsonb := '[]'::jsonb;
  v_keys    text[] := '{}';
  v_goods   int := 0;
  v_shipfee int := 0;
  v_o       public.market_guest_orders;
  v_open    int;
  v_no      text;
  v_try     int := 0;
  v_staff   uuid;
  v_title   text;
begin
  if not coalesce((v_conf ->> 'on')::boolean, false) or v_branch is null then
    return jsonb_build_object('ok', false, 'code', 'OFF', 'message', '153 마켓 비회원 주문은 아직 준비 중이에요');
  end if;
  if v_name is null or char_length(v_name) > 30 then
    return jsonb_build_object('ok', false, 'code', 'NAME', 'message', '주문하시는 분 이름을 30자 안으로 넣어 주세요');
  end if;
  if v_phone !~ '^01[016789][0-9]{7,8}$' then
    return jsonb_build_object('ok', false, 'code', 'PHONE', 'message', '휴대폰 번호를 다시 확인해 주세요');
  end if;
  if not (coalesce((p -> 'agree' ->> 'privacy')::boolean, false) and coalesce((p -> 'agree' ->> 'terms')::boolean, false)) then
    return jsonb_build_object('ok', false, 'code', 'AGREE', 'message', '개인정보 수집 · 이용과 구매 조건에 동의해 주세요');
  end if;
  if jsonb_typeof(p -> 'items') is distinct from 'array' or jsonb_array_length(p -> 'items') < 1 then
    return jsonb_build_object('ok', false, 'code', 'EMPTY', 'message', '장바구니가 비어 있어요');
  end if;
  if jsonb_array_length(p -> 'items') > 10 then
    return jsonb_build_object('ok', false, 'code', 'MANY', 'message', '한 번에 10가지까지 주문할 수 있어요');
  end if;
  if v_method not in ('ship', 'pickup') then
    return jsonb_build_object('ok', false, 'code', 'METHOD', 'message', '받는 방법을 골라 주세요');
  end if;
  if v_method = 'pickup' then
    if v_pickup is null or not exists (
      select 1 from jsonb_array_elements_text(coalesce(v_conf -> 'pickup', '[]'::jsonb)) b where b = v_pickup
    ) then
      return jsonb_build_object('ok', false, 'code', 'PICKUP', 'message', '받으실 지점을 골라 주세요');
    end if;
    v_zip := null; v_addr1 := null; v_addr2 := null; v_smemo := null;
  else
    v_pickup := null;
    if v_addr1 is null or char_length(v_addr1) < 5 or char_length(v_addr1) > 120 then
      return jsonb_build_object('ok', false, 'code', 'ADDR', 'message', '받으실 주소를 넣어 주세요');
    end if;
    if v_zip is not null and v_zip !~ '^[0-9]{5}$' then
      return jsonb_build_object('ok', false, 'code', 'ZIP', 'message', '우편번호는 숫자 5자리예요');
    end if;
    if v_addr2 is not null and char_length(v_addr2) > 80 then
      return jsonb_build_object('ok', false, 'code', 'ADDR2', 'message', '상세 주소는 80자까지 쓸 수 있어요');
    end if;
    if v_smemo is not null and char_length(v_smemo) > 60 then
      return jsonb_build_object('ok', false, 'code', 'SHIPMEMO', 'message', '배송 메모는 60자까지 쓸 수 있어요');
    end if;
  end if;
  if v_note is not null and char_length(v_note) > 100 then
    return jsonb_build_object('ok', false, 'code', 'NOTE', 'message', '전할 말은 100자까지 쓸 수 있어요');
  end if;

  -- 같은 번호의 주문은 한 줄로 (두 번 눌림 · 한도 셈)
  perform pg_advisory_xact_lock(hashtext('market-guest:' || v_phone));

  for v_it in select * from jsonb_array_elements(p -> 'items') loop
    begin
      v_pid := (v_it ->> 'product_id')::uuid;
    exception when others then
      v_pid := null;
    end;
    v_opt := nullif(btrim(coalesce(v_it ->> 'option', '')), '');
    v_qty := case when (v_it ->> 'qty') ~ '^[0-9]{1,3}$' then (v_it ->> 'qty')::int else 0 end;
    select * into v_p from public.market_products mp where mp.id = v_pid;
    if v_p.id is null or not v_p.is_active or not (v_p.branches is null or v_branch = any (v_p.branches)) then
      return jsonb_build_object('ok', false, 'code', 'NO_PRODUCT', 'message', '지금은 주문할 수 없는 상품이 있어요. 장바구니를 다시 확인해 주세요');
    end if;
    if v_p.sold_out then
      return jsonb_build_object('ok', false, 'code', 'SOLD_OUT', 'message', v_p.name || ' — 지금은 품절이에요');
    end if;
    if jsonb_array_length(v_p.options) > 0 then
      if v_opt is null or not exists (select 1 from jsonb_array_elements_text(v_p.options) x where x = v_opt) then
        return jsonb_build_object('ok', false, 'code', 'OPTION',
                                  'message', v_p.name || ' — ' || coalesce(v_p.option_label, '옵션') || '을(를) 골라 주세요');
      end if;
    else
      v_opt := null;
    end if;
    if v_qty < 1 or v_qty > v_p.max_qty then
      return jsonb_build_object('ok', false, 'code', 'QTY',
                                'message', v_p.name || ' — 한 번에 ' || v_p.max_qty || '개까지 주문할 수 있어요');
    end if;
    if v_method = 'ship' and not v_p.guest_ship then
      return jsonb_build_object('ok', false, 'code', 'SHIP_NO',
                                'message', v_p.name || ' — 큰 기구라 지점에서만 받을 수 있어요');
    end if;
    if (v_p.id::text || '|' || coalesce(v_opt, '')) = any (v_keys) then
      return jsonb_build_object('ok', false, 'code', 'DUP', 'message', '같은 상품 · 같은 옵션은 한 줄로 담아 주세요');
    end if;
    v_keys := v_keys || (v_p.id::text || '|' || coalesce(v_opt, ''));
    v_unit := public._market_guest_price(v_p, v_off);
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'product_id', v_p.id, 'name', left(concat_ws(' ', v_p.brand, v_p.name), 120), 'option', v_opt,
      'qty', v_qty, 'unit_price', v_unit, 'amount', v_unit * v_qty, 'member_price', v_p.price, 'image', v_p.image_path
    ));
    v_goods := v_goods + v_unit * v_qty;
  end loop;

  v_shipfee := case when v_method = 'ship' and v_goods < v_free then v_fee else 0 end;

  -- 두 번 눌림: 2분 안 같은 번호 · 같은 담기 · 같은 받는 방법의 결제 전 주문은 그 주문을 돌려준다
  select * into v_o
    from public.market_guest_orders g
   where g.buyer_phone = v_phone and g.status = 'applied' and g.items = v_items and g.method = v_method
     and g.created_at > now() - interval '2 minutes'
   order by g.created_at desc
   limit 1;
  if v_o.id is not null then
    return jsonb_build_object('ok', true, 'again', true, 'order', public._market_guest_json(v_o, false));
  end if;

  select count(*) into v_open
    from public.market_guest_orders g
   where g.buyer_phone = v_phone and g.status in ('applied', 'billed');
  if v_open >= v_maxopen then
    return jsonb_build_object('ok', false, 'code', 'LIMIT',
                              'message', '결제 전 주문이 ' || v_maxopen || '건 있어요. 결제하거나 취소한 뒤에 다시 주문해 주세요');
  end if;

  if v_ref is not null and v_ref ~ '^[A-Z0-9]{6,12}$' then
    select c.user_id into v_refu from public.member_invite_codes c where c.code = v_ref;
  else
    v_ref := null;
  end if;

  loop
    v_try := v_try + 1;
    v_no := 'G' || to_char(now() at time zone 'Asia/Seoul', 'YYMMDD') || '-'
            || upper(substr(md5(gen_random_uuid()::text), 1, 4));
    begin
      insert into public.market_guest_orders
        (order_no, branch_name, buyer_name, buyer_phone, items, goods_amount, ship_fee, amount, method, pickup_branch,
         ship_zip, ship_addr1, ship_addr2, ship_memo, note, ref_code, ref_user, agree)
      values
        (v_no, v_branch, left(v_name, 40), v_phone, v_items, v_goods, v_shipfee, v_goods + v_shipfee, v_method, v_pickup,
         v_zip, v_addr1, v_addr2, v_smemo, v_note, case when v_refu is not null then v_ref end, v_refu,
         jsonb_build_object('privacy', true, 'terms', true, 'v', left(coalesce(p -> 'agree' ->> 'v', ''), 10), 'at', now()))
      returning * into v_o;
      exit;
    exception when unique_violation then
      if v_try >= 5 then raise; end if;
    end;
  end loop;

  v_title := (v_items -> 0 ->> 'name') || case when jsonb_array_length(v_items) > 1 then ' 외 ' || (jsonb_array_length(v_items) - 1) || '개' else '' end;
  for v_staff in select public._market_staff_ids(v_branch) loop
    perform public._market_notify(
      v_staff,
      '마켓 비회원 주문 · ' || v_name,
      v_title || ' · ' || to_char(v_o.amount, 'FM999,999,999') || '원 · '
        || case when v_method = 'ship' then '택배' else '지점에서 받기' end || ' — 확인하고 결제 링크를 보내 주세요',
      '/manager?tab=market&mk=guest'
    );
  end loop;

  return jsonb_build_object('ok', true, 'order', public._market_guest_json(v_o, false));
end $$;

-- 주문 번호 + 휴대폰 번호로 내 주문 보기
create or replace function public._market_guest_order_view(p_no text, p_phone text)
returns jsonb
language sql
stable security definer
set search_path to 'public'
as $$
  select coalesce(
    (select jsonb_build_object('ok', true, 'order', public._market_guest_json(g, false))
       from public.market_guest_orders g
      where g.order_no = upper(btrim(coalesce(p_no, '')))
        and g.buyer_phone = regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g')
      limit 1),
    jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', '주문을 찾지 못했어요. 주문 번호와 휴대폰 번호를 다시 확인해 주세요')
  )
$$;

-- 인증한 번호의 주문 모두(최근 180일 · 진행 중은 모두)
create or replace function public._market_guest_orders_of(p_phone text)
returns jsonb
language sql
stable security definer
set search_path to 'public'
as $$
  select jsonb_build_object('ok', true, 'orders', coalesce(jsonb_agg(public._market_guest_json(g, false) order by g.created_at desc), '[]'::jsonb))
    from (
      select *
        from public.market_guest_orders mg
       where mg.buyer_phone = regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g')
         and (mg.status not in ('delivered', 'canceled') or mg.created_at > now() - interval '180 days')
       order by mg.created_at desc
       limit 30
    ) g
$$;

-- 비회원이 스스로 취소 — 결제 전(주문 접수 · 결제 링크 보냄)만. 결제 링크가 있었으면 Edge Function 이 결제선생 청구서를 파기한다.
create or replace function public._market_guest_order_cancel(p_no text, p_phone text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_o      public.market_guest_orders;
  v_bill   text;
  v_was    text;
  v_staff  uuid;
begin
  select * into v_o
    from public.market_guest_orders g
   where g.order_no = upper(btrim(coalesce(p_no, '')))
     and g.buyer_phone = regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g')
   for update;
  if v_o.id is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', '주문을 찾지 못했어요');
  end if;
  if v_o.status = 'canceled' then
    return jsonb_build_object('ok', true, 'again', true, 'order', public._market_guest_json(v_o, false));
  end if;
  if v_o.status not in ('applied', 'billed') then
    return jsonb_build_object('ok', false, 'code', 'PAID', 'message', '결제한 주문은 판매자에게 연락해 취소해 주세요');
  end if;
  v_was := v_o.status;
  v_bill := v_o.bill_id;
  update public.market_guest_orders
     set status = 'canceled', canceled_at = now(), canceled_by = null, cancel_reason = '주문하신 분이 취소', updated_at = now()
   where id = v_o.id
  returning * into v_o;
  for v_staff in select public._market_staff_ids(v_o.branch_name) loop
    perform public._market_notify(v_staff, '마켓 비회원 주문 취소 · ' || v_o.buyer_name,
      v_o.order_no || ' — 주문하신 분이 결제 전에 취소했어요', '/manager?tab=market&mk=guest');
  end loop;
  return jsonb_build_object('ok', true, 'order', public._market_guest_json(v_o, false),
                            'bill', case when v_was = 'billed' then v_bill end,
                            'phone', v_o.buyer_phone, 'amount', v_o.amount, 'pay_member', v_o.pay_member);
end $$;

-- 결제 링크를 보낸 뒤 기록 (Edge Function · 서버 키)
create or replace function public._market_guest_bill_done(p_id uuid, p_bill_id text, p_url text, p_member text, p_by uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_o public.market_guest_orders;
begin
  update public.market_guest_orders
     set status = case when status in ('applied', 'billed') then 'billed' else status end,
         bill_id = coalesce(nullif(p_bill_id, ''), bill_id),
         pay_url = coalesce(case when p_url ~ '^https://' and char_length(p_url) <= 300 then p_url end, pay_url),
         pay_member = coalesce(nullif(left(p_member, 60), ''), pay_member),
         bill_count = bill_count + 1,
         billed_at = now(), billed_by = p_by, updated_at = now()
   where id = p_id and status in ('applied', 'billed')
  returning * into v_o;
  if v_o.id is null then
    return jsonb_build_object('ok', false, 'code', 'STATE', 'message', '결제 링크를 보낼 수 없는 주문이에요');
  end if;
  return jsonb_build_object('ok', true, 'order', public._market_guest_json(v_o, true));
end $$;

-- 결제선생 콜백 — F 결제 완료 · C 결제 취소 (Edge Function 이 발신지 · 열쇠 또는 청구서 다시 조회로 확인한 뒤)
create or replace function public._market_guest_pay_result(p_bill_id text, p_state text, p_price integer)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_o     public.market_guest_orders;
  v_state text := upper(coalesce(p_state, ''));
  v_staff uuid;
  v_title text;
begin
  select * into v_o from public.market_guest_orders g where g.bill_id = p_bill_id for update;
  if v_o.id is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  v_title := (v_o.items -> 0 ->> 'name') || case when jsonb_array_length(v_o.items) > 1 then ' 외 ' || (jsonb_array_length(v_o.items) - 1) || '개' else '' end;

  if v_state = 'F' then
    if v_o.status in ('applied', 'billed') then
      if p_price is not null and p_price <> v_o.amount then
        for v_staff in select public._market_staff_ids(v_o.branch_name) loop
          perform public._market_notify(v_staff, '마켓 비회원 결제 금액 확인 · ' || v_o.order_no,
            '결제 ' || to_char(p_price, 'FM999,999,999') || '원 · 주문 ' || to_char(v_o.amount, 'FM999,999,999') || '원 — 결제선생에서 확인해 주세요',
            '/manager?tab=market&mk=guest');
        end loop;
        return jsonb_build_object('ok', false, 'code', 'PRICE');
      end if;
      update public.market_guest_orders
         set status = 'paid', paid_at = now(), paid_amount = coalesce(p_price, v_o.amount), paid_by = null, updated_at = now()
       where id = v_o.id
      returning * into v_o;
      for v_staff in select public._market_staff_ids(v_o.branch_name) loop
        perform public._market_notify(v_staff, '마켓 비회원 결제 완료 · ' || v_o.buyer_name,
          v_title || ' · ' || to_char(v_o.amount, 'FM999,999,999') || '원 — 발주해 주세요', '/manager?tab=market&mk=guest');
      end loop;
      return jsonb_build_object('ok', true, 'status', 'paid');
    end if;
    if v_o.status = 'canceled' then
      for v_staff in select public._market_staff_ids(v_o.branch_name) loop
        perform public._market_notify(v_staff, '취소된 비회원 주문에 결제가 들어왔어요 · ' || v_o.order_no,
          '결제선생에서 결제를 취소해 주세요 (' || v_o.buyer_name || ')', '/manager?tab=market&mk=guest');
      end loop;
      return jsonb_build_object('ok', true, 'ignored', 'canceled');
    end if;
    return jsonb_build_object('ok', true, 'again', true, 'status', v_o.status);
  end if;

  if v_state in ('C', 'PC', 'CANCEL', 'CANCELED', 'CANCELLED') then
    if v_o.status = 'canceled' then
      return jsonb_build_object('ok', true, 'again', true);
    end if;
    update public.market_guest_orders
       set status = 'canceled', canceled_at = now(), canceled_by = null,
           cancel_reason = left(coalesce(cancel_reason || ' · ', '') || '결제 취소(결제선생)', 100), updated_at = now()
     where id = v_o.id
    returning * into v_o;
    for v_staff in select public._market_staff_ids(v_o.branch_name) loop
      perform public._market_notify(v_staff, '마켓 비회원 결제 취소 · ' || v_o.buyer_name,
        v_o.order_no || ' — 결제가 취소됐어요', '/manager?tab=market&mk=guest');
    end loop;
    return jsonb_build_object('ok', true, 'status', 'canceled');
  end if;

  return jsonb_build_object('ok', true, 'ignored', v_state);
end $$;

-- ───────────────────────── 공개 (로그인 없이) ─────────────────────────

-- 공개 마켓 — 일반가 · 회원가 · 판매자 정보 · 택배비. p_view = 공유 링크로 연 상품(번호 앞 8자 이상) · p_ref = 공유한 회원 초대 코드(열어 봄 한 번 셈)
create or replace function public.market_public_home(p_view text default null, p_ref text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_conf     jsonb := public._market_pub_conf();
  v_on       boolean := coalesce((v_conf ->> 'on')::boolean, false);
  v_uid      uuid := auth.uid();
  v_boss     boolean := false;
  v_branch   text := v_conf ->> 'branch';
  v_off      numeric := coalesce(nullif(v_conf ->> 'guest_off_pct', '')::numeric, 5);
  v_pilot    jsonb := public._market_conf();
  v_products jsonb;
  v_ref      text := nullif(upper(btrim(coalesce(p_ref, ''))), '');
  v_refu     uuid;
  v_view     uuid;
  v_today    date := (now() at time zone 'Asia/Seoul')::date;
begin
  if v_uid is not null then
    v_boss := public._market_is_boss(v_uid);
  end if;
  if v_branch is null or (not v_on and not v_boss) then
    return jsonb_build_object('on', false);
  end if;

  select coalesce(jsonb_agg(public._market_pub_product_json(p, v_off) order by p.sort_order, p.name), '[]'::jsonb)
    into v_products
    from public.market_products p
   where p.is_active
     and (p.branches is null or v_branch = any (p.branches));

  if jsonb_array_length(v_products) = 0 and not v_boss then
    return jsonb_build_object('on', false);
  end if;

  -- 공유 링크(/m/<상품 번호 앞 8자>)로 연 상품 — 앞자리로 찾는다
  if p_view is not null and lower(p_view) ~ '^[0-9a-f]{8}[0-9a-f-]{0,28}$' then
    select mp.id into v_view
      from public.market_products mp
     where mp.is_active and (mp.branches is null or v_branch = any (mp.branches))
       and mp.id::text like lower(p_view) || '%'
     order by mp.id
     limit 1;
  end if;

  -- 공유 링크로 열어 봄 — 켜져 있을 때만 · 상품 하나(또는 마켓 전체)에 하루 2,000번까지 셈
  if v_on and (v_view is not null or v_ref is not null) then
    if v_ref is not null and v_ref ~ '^[A-Z0-9]{6,12}$' then
      select c.user_id into v_refu from public.member_invite_codes c where c.code = v_ref;
    end if;
    if (select count(*) from public.market_share_events e
         where e.kind = 'open' and e.day = v_today and e.product_id is not distinct from v_view) < 2000 then
      insert into public.market_share_events (product_id, kind, ref_user, by_user)
      values (v_view, 'open', v_refu, v_uid);
    end if;
  end if;

  return jsonb_build_object(
    'on', true,
    'preview', not v_on,
    'branch', v_branch,
    'today', to_char(v_today, 'YYYY-MM-DD'),
    'stale_days', coalesce(nullif(v_pilot ->> 'stale_days', '')::int, 14),
    'off_pct', v_off,
    'ship_fee', coalesce(nullif(v_conf ->> 'ship_fee', '')::int, 3000),
    'free_ship_over', coalesce(nullif(v_conf ->> 'free_ship_over', '')::int, 100000),
    'pickup', coalesce(v_conf -> 'pickup', '[]'::jsonb),
    'seller', v_pilot -> 'sellers' -> v_branch,
    'view', v_view,
    'products', v_products
  );
end $$;

-- 공유 단추를 눌렀다 — 상품마다 홍보가 얼마나 퍼졌는지 셈(누구나 · 하루 전체 5,000번까지)
create or replace function public.market_share_log(p_product uuid default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if p_product is not null and not exists (select 1 from public.market_products mp where mp.id = p_product and mp.is_active) then
    return jsonb_build_object('ok', false);
  end if;
  if (select count(*) from public.market_share_events e where e.kind = 'share' and e.day = v_today) >= 5000 then
    return jsonb_build_object('ok', false);
  end if;
  insert into public.market_share_events (product_id, kind, by_user, ref_user)
  values (p_product, 'share', auth.uid(), auth.uid());
  return jsonb_build_object('ok', true);
end $$;

-- ───────────────────────── 운영진 ─────────────────────────

-- 비회원 주문함 — 그 지점 운영진(_goods_staff_scope) · 대표님 · 관리자는 모두. 스위치 · 켜기 조건 · 상품마다 공유 숫자(30일).
create or replace function public.market_admin_guest_board(p_branch text default null)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  v_uid    uuid := auth.uid();
  v_scope  text := public._goods_staff_scope();
  v_boss   boolean := public._market_is_boss(v_uid);
  v_conf   jsonb := public._market_pub_conf();
  v_branch text;
  v_orders jsonb;
  v_stats  jsonb;
  v_today  date := (now() at time zone 'Asia/Seoul')::date;
begin
  if v_scope = '*' then
    v_branch := nullif(btrim(coalesce(p_branch, '')), '');
  else
    v_branch := v_scope;
  end if;

  select coalesce(jsonb_agg(public._market_guest_json(g, true) order by g.created_at desc), '[]'::jsonb)
    into v_orders
    from (
      select *
        from public.market_guest_orders mg
       where (v_branch is null or mg.branch_name = v_branch)
         and (mg.status not in ('delivered', 'canceled') or mg.created_at > now() - interval '90 days')
       order by mg.created_at desc
       limit 300
    ) g;

  select coalesce(jsonb_agg(jsonb_build_object(
           'product_id', s.pid, 'share', s.share_n, 'open', s.open_n, 'orders', s.order_n
         ) order by (s.share_n + s.open_n + s.order_n) desc), '[]'::jsonb)
    into v_stats
    from (
      select coalesce(a.pid, b.pid) as pid,
             coalesce(a.share_n, 0) as share_n, coalesce(a.open_n, 0) as open_n, coalesce(b.order_n, 0) as order_n
        from (
          select e.product_id as pid,
                 count(*) filter (where e.kind = 'share')::int as share_n,
                 count(*) filter (where e.kind = 'open')::int as open_n
            from public.market_share_events e
           where e.day > v_today - 30
           group by e.product_id
        ) a
        full join (
          select (it ->> 'product_id')::uuid as pid, count(*)::int as order_n
            from public.market_guest_orders g, jsonb_array_elements(g.items) it
           where g.created_at > now() - interval '30 days' and g.status <> 'canceled'
             and (v_branch is null or g.branch_name = v_branch)
           group by 1
        ) b on b.pid = a.pid
    ) s;

  return jsonb_build_object(
    'available', true,
    'boss', v_boss,
    'scope', case when v_scope = '*' then 'all' else 'branch' end,
    'branch', v_branch,
    'conf', jsonb_build_object(
      'on', coalesce((v_conf ->> 'on')::boolean, false),
      'branch', v_conf ->> 'branch',
      'off_pct', coalesce(nullif(v_conf ->> 'guest_off_pct', '')::numeric, 5),
      'ship_fee', coalesce(nullif(v_conf ->> 'ship_fee', '')::int, 3000),
      'free_ship_over', coalesce(nullif(v_conf ->> 'free_ship_over', '')::int, 100000),
      'pickup', coalesce(v_conf -> 'pickup', '[]'::jsonb),
      'supplier_ok', coalesce((v_conf ->> 'supplier_ok')::boolean, false),
      'mail_order_exempt', coalesce((v_conf ->> 'mail_order_exempt')::boolean, false)
    ) || public._market_pub_ready(v_conf),
    'today', to_char(v_today, 'YYYY-MM-DD'),
    'orders', v_orders,
    'stats', v_stats
  );
end $$;

-- 결제 링크 보내기 전 — 그 지점 운영진만 · 결제 전 주문만. Edge Function market-guest(bill) 가 로그인한 운영진 열쇠로 부른다.
create or replace function public.market_admin_guest_bill_prep(p_id uuid)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  v_scope text := public._goods_staff_scope();
  v_o     public.market_guest_orders;
begin
  select * into v_o from public.market_guest_orders g where g.id = p_id;
  if v_o.id is null or (v_scope <> '*' and v_o.branch_name <> v_scope) then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', '주문을 찾지 못했어요');
  end if;
  if v_o.status not in ('applied', 'billed') then
    return jsonb_build_object('ok', false, 'code', 'STATE', 'message', '결제 전 주문만 결제 링크를 보낼 수 있어요');
  end if;
  return jsonb_build_object(
    'ok', true, 'id', v_o.id, 'order_no', v_o.order_no, 'phone', v_o.buyer_phone, 'name', v_o.buyer_name,
    'amount', v_o.amount, 'status', v_o.status, 'bill_id', v_o.bill_id, 'pay_member', v_o.pay_member,
    'title', left((v_o.items -> 0 ->> 'name') || case when jsonb_array_length(v_o.items) > 1 then ' 외 ' || (jsonb_array_length(v_o.items) - 1) || '개' else '' end, 60)
  );
end $$;

-- 비회원 주문 단계 · 메모 · 송장 — 앞으로 한 칸 · 한 칸 되돌리기 · 취소(사유) · 메모만
create or replace function public.market_admin_guest_set(
  p_id      uuid,
  p_status  text default null,
  p_memo    text default null,
  p_reason  text default null,
  p_company text default null,
  p_track   text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid     uuid := auth.uid();
  v_scope   text := public._goods_staff_scope();
  v_o       public.market_guest_orders;
  v_to      text := nullif(btrim(coalesce(p_status, '')), '');
  v_memo    text := nullif(btrim(regexp_replace(coalesce(p_memo, ''), '\s+', ' ', 'g')), '');
  v_reason  text := nullif(btrim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g')), '');
  v_company text := nullif(btrim(coalesce(p_company, '')), '');
  v_track   text := nullif(regexp_replace(coalesce(p_track, ''), '\s+', '', 'g'), '');
  v_ok      boolean := false;
  v_back    text;
begin
  select * into v_o from public.market_guest_orders g where g.id = p_id for update;
  if v_o.id is null or (v_scope <> '*' and v_o.branch_name <> v_scope) then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', '주문을 찾지 못했어요');
  end if;
  if v_memo is not null and char_length(v_memo) > 200 then
    return jsonb_build_object('ok', false, 'code', 'MEMO', 'message', '메모는 200자까지 쓸 수 있어요');
  end if;

  -- 메모만
  if v_to is null then
    update public.market_guest_orders set staff_memo = v_memo, updated_at = now() where id = v_o.id returning * into v_o;
    return jsonb_build_object('ok', true, 'order', public._market_guest_json(v_o, true));
  end if;

  if v_to = v_o.status then
    return jsonb_build_object('ok', true, 'again', true, 'order', public._market_guest_json(v_o, true));
  end if;

  -- 한 칸 되돌리기 자리
  v_back := case v_o.status
              when 'paid' then case when v_o.paid_by is not null then case when v_o.bill_id is not null then 'billed' else 'applied' end end
              when 'ordered' then 'paid'
              when 'arrived' then 'ordered'
              when 'shipped' then case when v_o.arrived_at is not null then 'arrived' else 'ordered' end
              when 'delivered' then case when v_o.method = 'ship' then 'shipped' else 'arrived' end
            end;

  if v_to = 'canceled' then
    if v_o.status = 'delivered' then
      return jsonb_build_object('ok', false, 'code', 'STATE', 'message', '받은 주문은 취소 대신 반품으로 처리해 주세요');
    end if;
    if v_reason is null or char_length(v_reason) > 100 then
      return jsonb_build_object('ok', false, 'code', 'REASON', 'message', '취소 사유를 100자 안으로 적어 주세요');
    end if;
    update public.market_guest_orders
       set status = 'canceled', canceled_at = now(), canceled_by = v_uid, cancel_reason = v_reason,
           staff_memo = coalesce(v_memo, staff_memo), updated_at = now()
     where id = v_o.id
    returning * into v_o;
    return jsonb_build_object('ok', true, 'order', public._market_guest_json(v_o, true));
  end if;

  v_ok := (v_o.status in ('applied', 'billed') and v_to = 'paid')
       or (v_o.status = 'paid' and v_to = 'ordered')
       or (v_o.status = 'ordered' and v_to = 'arrived')
       or (v_o.status = 'ordered' and v_to = 'shipped' and v_o.method = 'ship')
       or (v_o.status = 'arrived' and v_to = 'shipped' and v_o.method = 'ship')
       or (v_o.status = 'arrived' and v_to = 'delivered' and v_o.method = 'pickup')
       or (v_o.status = 'shipped' and v_to = 'delivered')
       or (v_back is not null and v_to = v_back);
  if not v_ok then
    return jsonb_build_object('ok', false, 'code', 'STATE', 'message', '지금 단계에서는 바꿀 수 없어요');
  end if;

  if v_to = 'shipped' and v_o.status <> 'delivered' then
    if v_track is null or v_track !~ '^[0-9A-Za-z-]{6,30}$' then
      return jsonb_build_object('ok', false, 'code', 'TRACK', 'message', '송장 번호를 넣어 주세요');
    end if;
    if v_company is null or char_length(v_company) > 20 then
      return jsonb_build_object('ok', false, 'code', 'COMPANY', 'message', '택배 회사를 골라 주세요');
    end if;
  end if;

  update public.market_guest_orders
     set status = v_to,
         paid_at = case when v_to = 'paid' and v_o.status in ('applied', 'billed') then now()
                        when v_o.status = 'paid' and v_to in ('applied', 'billed') then null else paid_at end,
         paid_by = case when v_to = 'paid' and v_o.status in ('applied', 'billed') then v_uid
                        when v_o.status = 'paid' and v_to in ('applied', 'billed') then null else paid_by end,
         paid_amount = case when v_to = 'paid' and v_o.status in ('applied', 'billed') then amount
                            when v_o.status = 'paid' and v_to in ('applied', 'billed') then null else paid_amount end,
         ordered_at = case when v_to = 'ordered' and v_o.status = 'paid' then now()
                           when v_o.status = 'ordered' and v_to = 'paid' then null else ordered_at end,
         ordered_by = case when v_to = 'ordered' and v_o.status = 'paid' then v_uid
                           when v_o.status = 'ordered' and v_to = 'paid' then null else ordered_by end,
         arrived_at = case when v_to = 'arrived' and v_o.status = 'ordered' then now()
                           when v_o.status = 'arrived' and v_to = 'ordered' then null else arrived_at end,
         arrived_by = case when v_to = 'arrived' and v_o.status = 'ordered' then v_uid
                           when v_o.status = 'arrived' and v_to = 'ordered' then null else arrived_by end,
         shipped_at = case when v_to = 'shipped' and v_o.status in ('ordered', 'arrived') then now()
                           when v_o.status = 'shipped' and v_to in ('ordered', 'arrived') then null else shipped_at end,
         shipped_by = case when v_to = 'shipped' and v_o.status in ('ordered', 'arrived') then v_uid
                           when v_o.status = 'shipped' and v_to in ('ordered', 'arrived') then null else shipped_by end,
         ship_company = case when v_to = 'shipped' and v_o.status in ('ordered', 'arrived') then v_company
                             when v_o.status = 'shipped' and v_to in ('ordered', 'arrived') then null else ship_company end,
         ship_track = case when v_to = 'shipped' and v_o.status in ('ordered', 'arrived') then v_track
                           when v_o.status = 'shipped' and v_to in ('ordered', 'arrived') then null else ship_track end,
         delivered_at = case when v_to = 'delivered' then now() when v_o.status = 'delivered' then null else delivered_at end,
         delivered_by = case when v_to = 'delivered' then v_uid when v_o.status = 'delivered' then null else delivered_by end,
         staff_memo = coalesce(v_memo, staff_memo),
         updated_at = now()
   where id = v_o.id
  returning * into v_o;

  return jsonb_build_object('ok', true, 'order', public._market_guest_json(v_o, true));
end $$;

-- 비회원 판매 스위치 · 일반가 · 택배비 — 대표님 · 관리자만. 켜기는 _market_pub_ready 가 다 맞을 때만.
create or replace function public.market_admin_public_save(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid   uuid := auth.uid();
  v_conf  jsonb := public._market_pub_conf();
  v_next  jsonb;
  v_ready jsonb;
  v_n     numeric;
begin
  if not public._market_is_boss(v_uid) then
    raise exception '대표님 · 관리자만 바꿀 수 있어요' using errcode = '42501';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    return jsonb_build_object('ok', false, 'code', 'INPUT', 'message', '바꿀 값이 없어요');
  end if;
  v_next := v_conf;

  if p ? 'guest_off_pct' then
    v_n := case when (p ->> 'guest_off_pct') ~ '^[0-9]{1,2}(\.[0-9])?$' then (p ->> 'guest_off_pct')::numeric end;
    if v_n is null or v_n < 0 or v_n > 15 then
      return jsonb_build_object('ok', false, 'code', 'OFF', 'message', '일반가 할인은 0~15% 사이로 정해 주세요');
    end if;
    v_next := jsonb_set(v_next, '{guest_off_pct}', to_jsonb(v_n));
  end if;
  if p ? 'ship_fee' then
    if (p ->> 'ship_fee') !~ '^[0-9]{1,5}$' or (p ->> 'ship_fee')::int > 20000 then
      return jsonb_build_object('ok', false, 'code', 'FEE', 'message', '택배비는 0~20,000원 사이로 정해 주세요');
    end if;
    v_next := jsonb_set(v_next, '{ship_fee}', to_jsonb((p ->> 'ship_fee')::int));
  end if;
  if p ? 'free_ship_over' then
    if (p ->> 'free_ship_over') !~ '^[0-9]{1,7}$' or (p ->> 'free_ship_over')::int > 2000000 then
      return jsonb_build_object('ok', false, 'code', 'FREE', 'message', '무료 배송 기준은 0~2,000,000원 사이로 정해 주세요');
    end if;
    v_next := jsonb_set(v_next, '{free_ship_over}', to_jsonb((p ->> 'free_ship_over')::int));
  end if;
  if p ? 'supplier_ok' then
    v_next := jsonb_set(v_next, '{supplier_ok}', to_jsonb(coalesce((p ->> 'supplier_ok')::boolean, false)));
  end if;
  if p ? 'mail_order_exempt' then
    v_next := jsonb_set(v_next, '{mail_order_exempt}', to_jsonb(coalesce((p ->> 'mail_order_exempt')::boolean, false)));
  end if;
  if p ? 'on' then
    if coalesce((p ->> 'on')::boolean, false) then
      v_ready := public._market_pub_ready(v_next);
      if not coalesce((v_ready ->> 'ready')::boolean, false) then
        return jsonb_build_object('ok', false, 'code', 'NOT_READY', 'ready', v_ready,
          'message', case
                       when not (v_ready ->> 'supplier_ok')::boolean then '골든챔스 확인을 먼저 표시해 주세요'
                       when not (v_ready ->> 'seller_ok')::boolean then '판매자 정보(상호 · 대표자 · 사업자등록번호 · 주소 · 전화)가 비어 있어요'
                       else '통신판매업 신고번호를 넣거나 신고 면제 확인을 표시해 주세요'
                     end);
      end if;
      v_next := jsonb_set(v_next, '{on}', 'true'::jsonb);
    else
      v_next := jsonb_set(v_next, '{on}', 'false'::jsonb);
    end if;
  end if;
  -- 켜진 채로 조건을 끄면(확인 취소) 스위치도 끈다
  if coalesce((v_next ->> 'on')::boolean, false) and not coalesce((public._market_pub_ready(v_next) ->> 'ready')::boolean, false) then
    v_next := jsonb_set(v_next, '{on}', 'false'::jsonb);
  end if;

  update public.app_settings set value = v_next, updated_at = now() where key = 'market_public';
  return jsonb_build_object('ok', true, 'conf', v_next, 'ready', public._market_pub_ready(v_next));
end $$;

-- ───────────────────────── 권한 ─────────────────────────

revoke all on function public._market_pub_conf() from public, anon, authenticated;
revoke all on function public._market_guest_price(public.market_products, numeric) from public, anon, authenticated;
revoke all on function public._market_pub_product_json(public.market_products, numeric) from public, anon, authenticated;
revoke all on function public._market_pub_ready(jsonb) from public, anon, authenticated;
revoke all on function public._market_mask_phone(text) from public, anon, authenticated;
revoke all on function public._market_guest_json(public.market_guest_orders, boolean) from public, anon, authenticated;
revoke all on function public._market_guest_order_create(jsonb) from public, anon, authenticated;
revoke all on function public._market_guest_order_view(text, text) from public, anon, authenticated;
revoke all on function public._market_guest_orders_of(text) from public, anon, authenticated;
revoke all on function public._market_guest_order_cancel(text, text) from public, anon, authenticated;
revoke all on function public._market_guest_bill_done(uuid, text, text, text, uuid) from public, anon, authenticated;
revoke all on function public._market_guest_pay_result(text, text, integer) from public, anon, authenticated;

grant execute on function public._market_guest_order_create(jsonb) to service_role;
grant execute on function public._market_guest_order_view(text, text) to service_role;
grant execute on function public._market_guest_orders_of(text) to service_role;
grant execute on function public._market_guest_order_cancel(text, text) to service_role;
grant execute on function public._market_guest_bill_done(uuid, text, text, text, uuid) to service_role;
grant execute on function public._market_guest_pay_result(text, text, integer) to service_role;

revoke all on function public.market_public_home(text, text) from public;
revoke all on function public.market_share_log(uuid) from public;
revoke all on function public.market_admin_guest_board(text) from public, anon;
revoke all on function public.market_admin_guest_bill_prep(uuid) from public, anon;
revoke all on function public.market_admin_guest_set(uuid, text, text, text, text, text) from public, anon;
revoke all on function public.market_admin_public_save(jsonb) from public, anon;

grant execute on function public.market_public_home(text, text) to anon, authenticated;
grant execute on function public.market_share_log(uuid) to anon, authenticated;
grant execute on function public.market_admin_guest_board(text) to authenticated;
grant execute on function public.market_admin_guest_bill_prep(uuid) to authenticated;
grant execute on function public.market_admin_guest_set(uuid, text, text, text, text, text) to authenticated;
grant execute on function public.market_admin_public_save(jsonb) to authenticated;

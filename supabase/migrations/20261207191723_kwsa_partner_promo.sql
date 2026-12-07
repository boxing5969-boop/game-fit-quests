-- 생활건강체육진흥회 × 153복싱짐(선릉역점) — 진흥회 3개월 회원 전용 MOU 용품 (2026-12-07 대표님)
--
-- 진흥회 회원은 수강료(3개월 · 50% 할인)를 이미 내고 온다. 브로제이에 3개월(12/23~3/22)을 먼저 넣으면 동기화로 앱 계정이 생기고,
-- 전용 링크(/signup?partner=kwsa)로 「기존 회원」 가입 → 결제 · 승인 없이 끝난다. 앱에서는 용품만 MOU 기념가로 판다.
--   · 글러브+붕대 세트 정가 60,000 → 50,000(약 17%) · 운동복 3개월 30,000 · 개인 락카 3개월 30,000 · 운동복+락카 60,000
--   · 풀세트 정가 합계 120,000(6만 + 3만 + 3만) → 100,000(2만 원 · 약 17%)
-- MOU 가격은 진흥회가 보낸 명단(promo_roster)에 번호가 있는 회원만 — 진흥회 문자 「제가 보내드리는 명단에 있는 분들만 받으셔야 합니다」.
--   명단(이름 · 번호)은 공개 저장소에 두지 않는다 — 이 파일은 표만 만들고, 명단은 운영 DB 에 SQL 로 넣는다(docs/features/80).
--
-- 바꾸는 것
--   1) promo_campaigns 'kwsa_2026'(증빙 종류 roster · 선릉역점 · 2027-03-22 까지) — 수험생 화면(pickExamCampaign)은 proof_type 'exam' 만 본다.
--   2) promo_roster 새 표(RLS · 표 권한 없음 — 함수로만)
--   3) membership_products MOU 상품 5개(promo 'kwsa_2026' → 일반 가격표 · 가입 화면에는 안 보임 · 고정 id)
--   4) _promo_block_reason — proof_type 'roster' 갈래만 더함(수험생 'exam' 판정은 그대로 · DB 지금 정의 위에)
--   5) 운동복 · 락카가 든 MOU 상품을 결제하면 명단의 운동 시작일부터 3개월로 sportswear_end · locker_end 를 적는 새 트리거
--      (예전 주문 길(product_id 하나)은 apply_payment_order 를 타지 않아서) · 결제 취소면 이 주문이 늘린 날만 되돌린다.
-- 결제 함수(payssam-create-bill · callback · apply_payment_order)는 그대로다.

-- 1) 행사 ─────────────────────────────────────────────────────────────
insert into public.promo_campaigns (key, title, proof_type, branch_name, starts_at, ends_at, is_active)
values ('kwsa_2026', '생활건강체육진흥회 MOU', 'roster', '153복싱짐 선릉역점',
        '2026-12-07 00:00:00+09', '2027-03-22 23:59:59+09', true)
on conflict (key) do nothing;

-- 2) 진흥회 명단 ─────────────────────────────────────────────────────────
create table if not exists public.promo_roster (
  campaign_key text not null references public.promo_campaigns(key) on delete cascade,
  phone text not null check (phone ~ '^01[016789][0-9]{7,8}$'),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  start_date date not null,
  note text,
  created_at timestamptz not null default now(),
  primary key (campaign_key, phone)
);
alter table public.promo_roster enable row level security;
revoke all on public.promo_roster from anon, authenticated;
comment on table public.promo_roster is '행사 명단(생활건강체육진흥회 등) — 이 번호만 행사 가격 · 함수로만 읽는다 (2026-12-07)';

-- 3) MOU 상품 ──────────────────────────────────────────────────────────
insert into public.membership_products
  (id, branch_name, name, price, normal_price, duration_days, sort_order, is_active, category, pass_type, promo, gift_value)
values
  ('15310000-0000-4000-a000-000000000001', '153복싱짐 선릉역점', 'MOU 글러브·붕대 세트', 50000, 60000, 0, 60, true, 'goods', null, 'kwsa_2026', 0),
  ('15310000-0000-4000-a000-000000000002', '153복싱짐 선릉역점', 'MOU 운동복 3개월', 30000, 30000, 0, 61, true, 'goods', null, 'kwsa_2026', 0),
  ('15310000-0000-4000-a000-000000000003', '153복싱짐 선릉역점', 'MOU 개인 락카 3개월', 30000, 30000, 0, 62, true, 'goods', null, 'kwsa_2026', 0),
  ('15310000-0000-4000-a000-000000000004', '153복싱짐 선릉역점', 'MOU 운동복+락카 3개월', 60000, 60000, 0, 63, true, 'goods', null, 'kwsa_2026', 0),
  ('15310000-0000-4000-a000-000000000005', '153복싱짐 선릉역점', 'MOU 풀세트 (글러브·붕대·운동복·락카)', 100000, 120000, 0, 64, true, 'goods', null, 'kwsa_2026', 0)
on conflict (id) do nothing;

-- 4) 행사 판정 — roster 갈래 ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._promo_block_reason(_uid uuid, _key text, _branch text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c public.promo_campaigns;
  v_status text;
begin
  select * into c from public.promo_campaigns where key = _key;
  if not found or not c.is_active or now() < c.starts_at or now() > c.ends_at then
    return 'closed';
  end if;
  if c.branch_name is not null and coalesce(btrim(_branch), '') <> c.branch_name then
    return 'branch';
  end if;
  if exists (
    select 1
      from public.payment_orders o
      join public.membership_products p on p.id = o.product_id
     where o.user_id = _uid
       and o.status = 'paid'
       and p.promo = _key
  ) then
    return 'used';
  end if;
  -- 명단 행사(생활건강체육진흥회 · 2026-12-07) — 진흥회가 보낸 명단에 이 회원 번호가 있어야 한다
  if c.proof_type = 'roster' then
    if exists (
      select 1
        from public.promo_roster r
        join public.profiles p on p.user_id = _uid
       where r.campaign_key = _key
         and r.phone = regexp_replace(coalesce(p.phone_number, ''), '[^0-9]', '', 'g')
    ) then
      return null;
    end if;
    return 'proof';
  end if;
  -- 이번 행사 기간에 낸 수험표 — 반려 아닌 것이 먼저, 그다음 최근 것
  select r.status into v_status
    from public.membership_requests r
   where r.user_id = _uid
     and r.type = c.proof_type
     and r.created_at >= c.starts_at
   order by (r.status = 'rejected'), r.created_at desc
   limit 1;
  if v_status is null then
    return 'proof';
  end if;
  if v_status = 'rejected' then
    return 'rejected';
  end if;
  return null;
end;
$function$;

-- 5) MOU 운동복 · 락카 기간 ─────────────────────────────────────────────
create table if not exists public.promo_rental_applied (
  order_id uuid primary key references public.payment_orders(id) on delete cascade,
  user_id uuid not null,
  product_id uuid not null,
  sportswear_prev date,
  sportswear_end date,
  locker_prev date,
  locker_end date,
  applied_at timestamptz not null default now(),
  reverted_at timestamptz
);
alter table public.promo_rental_applied enable row level security;
revoke all on public.promo_rental_applied from anon, authenticated;

-- MOU 상품 → 운동복 · 락카 (상품 id 는 위에서 넣은 고정 번호 · 화면 src/lib/kwsaPromo.ts 와 같다)
create or replace function public._kwsa_rental_kinds(p_product uuid)
returns text[]
language sql
immutable
set search_path to 'public'
as $$
  select case p_product
    when '15310000-0000-4000-a000-000000000002'::uuid then array['sportswear']
    when '15310000-0000-4000-a000-000000000003'::uuid then array['locker']
    when '15310000-0000-4000-a000-000000000004'::uuid then array['sportswear', 'locker']
    when '15310000-0000-4000-a000-000000000005'::uuid then array['sportswear', 'locker']
    else array[]::text[]
  end;
$$;

create or replace function public.payment_orders_roster_rental_trg()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_kinds text[];
  v_promo text;
  v_start date;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_sw date;
  v_lk date;
  v_sw_new date;
  v_lk_new date;
  v_row public.promo_rental_applied%rowtype;
begin
  if new.product_id is null or new.status is not distinct from old.status then
    return new;
  end if;
  v_kinds := public._kwsa_rental_kinds(new.product_id);
  if coalesce(array_length(v_kinds, 1), 0) = 0 then
    return new;
  end if;

  if new.status = 'paid' then
    if exists (select 1 from public.promo_rental_applied where order_id = new.id) then
      return new;
    end if;
    select p.promo into v_promo from public.membership_products p where p.id = new.product_id;
    -- 명단의 운동 시작일(없으면 남은 기간 뒤 · 오늘부터 이어서)
    select r.start_date into v_start
      from public.promo_roster r
      join public.profiles pr on pr.user_id = new.user_id
     where r.campaign_key = v_promo
       and r.phone = regexp_replace(coalesce(pr.phone_number, ''), '[^0-9]', '', 'g');
    select sportswear_end, locker_end into v_sw, v_lk
      from public.profiles where user_id = new.user_id for update;
    if 'sportswear' = any (v_kinds) then
      select pp.end_on into v_sw_new from public._pass_period(v_sw, v_today, v_start, 3, 90) pp;
      update public.profiles set sportswear_end = v_sw_new where user_id = new.user_id;
    end if;
    if 'locker' = any (v_kinds) then
      select pp.end_on into v_lk_new from public._pass_period(v_lk, v_today, v_start, 3, 90) pp;
      update public.profiles set locker_end = v_lk_new where user_id = new.user_id;
    end if;
    insert into public.promo_rental_applied (order_id, user_id, product_id, sportswear_prev, sportswear_end, locker_prev, locker_end)
    values (new.id, new.user_id, new.product_id,
            case when v_sw_new is not null then v_sw end, v_sw_new,
            case when v_lk_new is not null then v_lk end, v_lk_new);
  elsif old.status = 'paid' then
    -- 결제 취소 · 환불 — 이 주문이 늘린 날만 되돌린다(그사이 데스크가 날짜를 고쳤으면 그대로 둔다)
    select * into v_row from public.promo_rental_applied where order_id = new.id and reverted_at is null;
    if not found then
      return new;
    end if;
    update public.profiles set sportswear_end = v_row.sportswear_prev
     where user_id = new.user_id and v_row.sportswear_end is not null and sportswear_end = v_row.sportswear_end;
    update public.profiles set locker_end = v_row.locker_prev
     where user_id = new.user_id and v_row.locker_end is not null and locker_end = v_row.locker_end;
    update public.promo_rental_applied set reverted_at = now() where order_id = new.id;
  end if;
  return new;
end;
$$;

revoke all on function public._kwsa_rental_kinds(uuid) from public, anon, authenticated;
revoke all on function public.payment_orders_roster_rental_trg() from public, anon, authenticated;

drop trigger if exists payment_orders_roster_rental on public.payment_orders;
create trigger payment_orders_roster_rental
  after update of status on public.payment_orders
  for each row execute function public.payment_orders_roster_rental_trg();

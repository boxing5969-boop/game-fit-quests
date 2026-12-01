-- 수험생 할인 (2026-11-30 대표님 「수험생들 수험표 업로드후 1개월은 10% 할인 3개월은 +1개월 할인 + 글러브 붕대 무료증정
--   월 몇만원 대 총 얼마 할인 등을 자세히 표현해주고 마이복서 153에서 수험생들 결제할수있도록 만들어줘」 · 작업판 myboxer:membership)
-- 행사 내용 = 선릉역점 결정(2026-11-23): 12월 31일 결제분까지 · 1개월권 10% 할인 · 3개월 등록하면 1개월 더 + 글러브 · 붕대 무료
--
-- 흐름
--   ① 회원(가입 중인 새 회원 포함)이 수험표 사진을 올린다 = 수강권 신청의 새 종류 membership_requests.type 'exam'
--      (사진은 비공개 버킷 hold-docs 의 본인 폴더 — 부상 · 출장 서류와 같은 버킷 · 같은 정책 · 확인하면 지운다)
--   ② 올리자마자 수험생 상품(membership_products.promo)을 결제할 수 있다 — 결제 함수(payssam-create-bill)는 그대로,
--      값 · 기간은 상품 행 그대로(3개월+1개월 = 3개월 값 · 120일 → apply_payment_order/_pass_period 가 시작 + 4개월 − 1일)
--   ③ 관장님 · 지점장님은 관리자 홈 「수강권 신청」 칸에서 사진을 보고 확인 · 반려(process_membership_request 그대로 — 'exam' 은 상태만 바뀐다)
--   ④ 처음 오는 날 데스크가 수험표 원본을 보고 글러브 · 붕대를 준다(결제 알림에 상품 이름 「… (글러브·붕대 증정)」이 그대로 간다)
-- 서버 지킴: payment_orders 에 수험생 상품 주문이 들어올 때만 트리거가 다시 본다 — 할인 기간 · 지점 · 수험표(반려 아님) ·
--   한 사람 한 번(결제 끝난 수험생 주문이 이미 있으면). 수험생 상품이 아닌 주문은 아무것도 하지 않고 지나간다.
--   막히면 결제 함수가 「주문 생성에 실패했습니다」로 끝난다(화면은 막힐 일을 미리 보여 주지 않는다 — my_promo_status).
-- 지우는 문장 없이(제약 바꾸기만) · 처음 한 번 넣는 파일.

-- 1) 할인 행사 — 기간 · 지점 · 증빙 종류. 기간을 늘리려면 이 행의 ends_at 만 바꾼다
create table if not exists public.promo_campaigns (
  key text primary key,
  title text not null,
  proof_type text not null,             -- 증빙 = membership_requests.type ('exam' = 수험표)
  branch_name text,                     -- null 이면 모든 지점
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint promo_campaigns_window_chk check (ends_at > starts_at)
);
alter table public.promo_campaigns enable row level security;
create policy promo_campaigns_read on public.promo_campaigns for select to anon, authenticated using (true);
grant select on public.promo_campaigns to anon, authenticated;

insert into public.promo_campaigns (key, title, proof_type, branch_name, starts_at, ends_at)
values ('exam_2026', '수험생 할인', 'exam', '153복싱짐 선릉역점', '2026-11-23 00:00:00+09', '2026-12-31 23:59:59+09')
on conflict (key) do nothing;

-- 2) 상품 — 어느 행사 상품인지(일반 가격표 · 가입 화면에서는 빠진다) · 증정품 값(환불할 때 뺀다)
alter table public.membership_products
  add column if not exists promo text references public.promo_campaigns(key),
  add column if not exists gift_value integer not null default 0;

-- 정상가(normal_price) = 같은 횟수 1개월권 × 개월 — 일반 3개월권(660,000 = 220,000 × 3)과 같은 셈.
--   화면의 「1개월권으로 4달이면」 · 환불 재산정(이용한 날은 1개월권 값으로)이 이 값을 쓴다.
insert into public.membership_products
  (id, branch_name, name, category, pass_type, price, normal_price, duration_days, sort_order, is_active, promo, gift_value)
values
  ('7e5a0001-2026-4c0e-9a11-000000000001', '153복싱짐 선릉역점', '수험생 주5회 3개월+1개월 (글러브·붕대 증정)', 'membership', '주5회', 540000, 880000, 120, 50, true, 'exam_2026', 60000),
  ('7e5a0001-2026-4c0e-9a11-000000000002', '153복싱짐 선릉역점', '수험생 주5회 1개월 (10% 할인)', 'membership', '주5회', 198000, 220000, 30, 51, true, 'exam_2026', 0),
  ('7e5a0001-2026-4c0e-9a11-000000000003', '153복싱짐 선릉역점', '수험생 주3회 3개월+1개월 (글러브·붕대 증정)', 'membership', '주3회', 480000, 720000, 120, 52, true, 'exam_2026', 60000),
  ('7e5a0001-2026-4c0e-9a11-000000000004', '153복싱짐 선릉역점', '수험생 주3회 1개월 (10% 할인)', 'membership', '주3회', 162000, 180000, 30, 53, true, 'exam_2026', 0)
on conflict (id) do nothing;

-- 3) 수험표 = 수강권 신청의 새 종류 'exam' — 사진 필수 · 확인 중인 수험표는 한 사람 한 장
alter table public.membership_requests drop constraint if exists membership_requests_type_check;
alter table public.membership_requests add constraint membership_requests_type_check
  check (type = any (array['hold', 'refund', 'postpone', 'transfer', 'exam']));
alter table public.membership_requests drop constraint if exists membership_requests_exam_doc_chk;
alter table public.membership_requests add constraint membership_requests_exam_doc_chk
  check (type <> 'exam' or doc_path is not null);
create unique index if not exists membership_requests_one_pending_exam
  on public.membership_requests (user_id)
  where type = 'exam' and status = 'pending';

-- 회원이 만들 수 있는 종류에 수험표를 더한다(나머지 조건은 2026-10-13 판 그대로)
alter policy "own requests insert" on public.membership_requests
  with check (
    (select auth.uid()) = user_id
    and status = 'pending'
    and processed_at is null
    and processed_by is null
    and type in ('hold', 'transfer', 'refund', 'exam')
  );

-- 4) 할인을 받을 수 있나 — 안 되면 까닭, 되면 null. 회원 화면(my_promo_status)과 결제 지킴(트리거)이 같이 쓴다
--    closed = 기간 밖 · 꺼짐 / branch = 다른 지점 / used = 이미 결제함 / proof = 수험표 없음 / rejected = 반려됨(다시 올리면 됨)
create or replace function public._promo_block_reason(_uid uuid, _key text, _branch text)
returns text
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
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

revoke all on function public._promo_block_reason(uuid, text, text) from public, anon, authenticated;

-- 5) 회원 화면 — 내 할인 상태 (본인만 · 로그인해야)
create or replace function public.my_promo_status(_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  c public.promo_campaigns;
  v_branch text;
  v_status text;
  v_at timestamptz;
begin
  if v_uid is null then
    return null;
  end if;
  select * into c from public.promo_campaigns where key = _key;
  if not found then
    return null;
  end if;
  select p.branch_name into v_branch from public.profiles p where p.user_id = v_uid;
  select r.status, r.created_at into v_status, v_at
    from public.membership_requests r
   where r.user_id = v_uid
     and r.type = c.proof_type
     and r.created_at >= c.starts_at
   order by (r.status = 'rejected'), r.created_at desc
   limit 1;
  return jsonb_build_object(
    'key', c.key,
    'blocked', public._promo_block_reason(v_uid, c.key, v_branch),
    'claim_status', v_status,
    'claim_at', v_at
  );
end;
$function$;

revoke all on function public.my_promo_status(text) from public, anon;
grant execute on function public.my_promo_status(text) to authenticated;

-- 6) 결제 지킴 — 수험생 상품 주문일 때만 본다
create or replace function public.payment_orders_promo_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_promo text;
  v_why text;
begin
  if new.product_id is null then
    return new;
  end if;
  select p.promo into v_promo from public.membership_products p where p.id = new.product_id;
  if v_promo is null then
    return new;
  end if;
  v_why := public._promo_block_reason(new.user_id, v_promo, new.branch_name);
  if v_why is not null then
    raise exception 'PROMO_BLOCKED:%', v_why using errcode = 'P0001';
  end if;
  return new;
end;
$function$;

revoke all on function public.payment_orders_promo_guard() from public, anon, authenticated;

create or replace trigger payment_orders_promo_guard
  before insert on public.payment_orders
  for each row execute function public.payment_orders_promo_guard();

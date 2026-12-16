-- 153 × 복스로우(BOXRAW) 코치 제품 지원 — 코치 주문 링크(로그인 없이) · 대표 현황판
--   2026-12-16 19:55 대표님 「이대로는 내가 너무 에너지가 낭비 될것같은데 우리가 링크 만들고 우리 링크통해서 장바구니 담아 업로드를 하고
--   지점과 코치이름을 남기게 하거나 … 자동화해보자」 → 21:52 「마이복서 153에 만들자 대신 로그인 하지 않고도 사용할수있도록 만들어줘」
--   작업판 myboxer:boxraw · 문서 docs/features/92-복스로우-코치-지원.md
--
-- 새 표 4 · 새 함수 12 · 예약 작업 1 (기존 표 · 함수는 손대지 않는다).
--   boxraw_products  복스로우 한국 사이트(kr.boxraw.com) 상품 — 색상 하나가 한 줄 · 사이즈별 재고(q) · 판매가(할인가) · 정가.
--                    Edge Function boxraw-shop 만 쓴다(사이트맵 동기화 · 상품을 열 때 재고 다시 보기).
--   boxraw_rounds    지원 회차 — 1인 금액 · 전체 한도 · 금액 기준(sale 할인가 / base 정가) · 받는 지점 · 열림.
--                    값만 바꾸면 페이지를 다시 올리지 않아도 된다.
--   boxraw_requests  코치 신청 — 회차 · 지점 · 이름 · 확인 번호(휴대폰 뒤 4자리) · 고른 상품(상품마다 new → carted 담김 / soldout 품절) ·
--                    합계(품절 뺀 할인가 · 정가) · 상태 submitted → carted(다 담김) → ordered(주문 끝) / canceled.
--                    coaches = 이 줄이 몇 분 몫인지(기본 1 · 여러 분을 한 장바구니로 받은 줄은 0 = 차액 계산 안 함).
--   boxraw_meta      서버 함수 기록(마지막 동기화 시각 등).
--
-- 표는 anon · authenticated 모두 막고 함수로만 읽고 쓴다.
--   boxraw_info(회차)                          anon · 회원  페이지가 회차 정보(1인 금액 · 기준 · 지점 · 열림)를 읽는다
--   boxraw_catalog()                           anon · 회원  상품 목록 — 재고 수는 빼고 품절 · 얼마 안 남음(2개 이하)만
--   boxraw_submit(회차, 지점, 이름, 번호, 상품)    anon · 회원  신청. 같은 회차 · 지점 · 이름이면 번호가 맞을 때 고쳐 저장
--                                                         (이미 담긴 같은 상품 · 사이즈는 담김 그대로) · 값은 서버가 DB 가격으로 다시 센다
--   boxraw_mine(회차, 지점, 이름, 번호)          anon · 회원  내가 낸 신청 다시 불러오기(다른 휴대폰)
--   boxraw_admin_list(회차)                    대표님 · 관리자 = 전 지점, 지점장 = 자기 지점 (코치는 못 봄)
--   boxraw_admin_update(id, …)                 같은 범위 — 상태 · 상품별 담김/품절 · 이름 · 몇 분 몫 · 메모
--   boxraw_admin_round(회차, 바꿀 값)            대표님 · 관리자 — 1인 금액 · 전체 한도 · 금액 기준 · 열기/닫기 · 마감 · 안내 글

create table if not exists public.boxraw_products (
  code        text primary key check (code ~ '^[0-9a-z]{3,12}v[0-9a-z]{1,8}$'),
  base        text not null,
  name        text not null,
  color       text not null default '',
  gender      text not null default '',
  category    text not null default '',
  section     text not null default '',
  price       integer not null check (price >= 0),
  base_price  integer not null check (base_price >= 0),
  image       text check (image is null or image ~ '^[0-9a-f-]{20,60}$'),
  sizes       jsonb not null default '[]'::jsonb,   -- [{"s":"XS","q":12,"ok":true}, …] 사이즈 순서대로
  active      boolean not null default true,
  checked_at  timestamptz not null default now(),
  created_at  timestamptz not null default now()
);
create index if not exists boxraw_products_base on public.boxraw_products (base);
create index if not exists boxraw_products_checked on public.boxraw_products (checked_at);

create table if not exists public.boxraw_rounds (
  slug        text primary key check (slug ~ '^[a-z0-9-]{3,40}$'),
  title       text not null check (char_length(title) between 1 and 60),
  per_coach   integer not null default 200000 check (per_coach between 0 and 10000000),
  total_cap   integer not null default 2500000 check (total_cap between 0 and 100000000),
  price_basis text not null default 'sale' check (price_basis in ('sale', 'base')),
  branches    text[] not null,
  is_open     boolean not null default true,
  closes_at   timestamptz,
  note        text check (note is null or char_length(note) <= 300),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.boxraw_requests (
  id          uuid primary key default gen_random_uuid(),
  round       text not null references public.boxraw_rounds(slug) on delete restrict,
  branch      text not null,
  coach_name  text not null check (char_length(coach_name) between 1 and 40),
  name_key    text not null,
  pin         text check (pin is null or pin ~ '^[0-9]{4}$'),
  coaches     smallint not null default 1 check (coaches between 0 and 30),
  items       jsonb not null default '[]'::jsonb,   -- [{"code","name","color","size","price","base_price","image","state"}]
  total       integer not null default 0,           -- 품절 뺀 할인가 합계
  base_total  integer not null default 0,           -- 품절 뺀 정가 합계
  status      text not null default 'submitted' check (status in ('submitted', 'carted', 'ordered', 'canceled')),
  staff_memo  text check (staff_memo is null or char_length(staff_memo) <= 300),
  source      text not null default 'link' check (source in ('link', 'admin')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists boxraw_requests_one_live
  on public.boxraw_requests (round, branch, name_key) where status <> 'canceled';
create index if not exists boxraw_requests_round
  on public.boxraw_requests (round, branch, created_at);

create table if not exists public.boxraw_meta (
  key        text primary key,
  value      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.boxraw_products enable row level security;
alter table public.boxraw_rounds   enable row level security;
alter table public.boxraw_requests enable row level security;
alter table public.boxraw_meta     enable row level security;
revoke all on table public.boxraw_products from anon, authenticated;
revoke all on table public.boxraw_rounds   from anon, authenticated;
revoke all on table public.boxraw_requests from anon, authenticated;
revoke all on table public.boxraw_meta     from anon, authenticated;
grant all on table public.boxraw_products, public.boxraw_rounds, public.boxraw_requests, public.boxraw_meta to service_role;

-- ── 도우미 ────────────────────────────────────────────────

-- 이름 비교 — 띄어쓰기 · 대소문자 무시
create or replace function public._boxraw_name_key(p text)
returns text
language sql
immutable
set search_path to 'public', 'pg_temp'
as $function$
  select lower(regexp_replace(coalesce(p, ''), '\s+', '', 'g'));
$function$;

-- 회차 — 이름이 없으면 열린 회차 중 가장 최근
create or replace function public._boxraw_round(p_round text)
returns public.boxraw_rounds
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
  select r.*
    from public.boxraw_rounds r
   where (p_round is not null and r.slug = p_round)
      or (p_round is null and r.slug = (select x.slug from public.boxraw_rounds x order by x.is_open desc, x.created_at desc limit 1))
   limit 1;
$function$;

create or replace function public._boxraw_round_json(r public.boxraw_rounds)
returns jsonb
language sql
stable
set search_path to 'public', 'pg_temp'
as $function$
  select jsonb_build_object(
    'slug', r.slug, 'title', r.title, 'per_coach', r.per_coach, 'total_cap', r.total_cap,
    'price_basis', r.price_basis, 'branches', to_jsonb(r.branches),
    'is_open', r.is_open and (r.closes_at is null or r.closes_at > now()),
    'closes_at', r.closes_at, 'note', r.note);
$function$;

create or replace function public._boxraw_req_json(q public.boxraw_requests, r public.boxraw_rounds, p_staff boolean)
returns jsonb
language plpgsql
stable
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_basis  integer := case when r.price_basis = 'base' then q.base_total else q.total end;
  v_budget integer := r.per_coach * greatest(q.coaches, 0);
  o        jsonb;
begin
  o := jsonb_build_object(
    'id', q.id, 'branch', q.branch, 'name', q.coach_name, 'items', q.items,
    'total', q.total, 'base_total', q.base_total, 'basis_total', v_basis,
    'coaches', q.coaches, 'budget', v_budget,
    'over', case when q.coaches = 0 then null else greatest(v_basis - v_budget, 0) end,
    'status', q.status, 'updated_at', q.updated_at);
  if p_staff then
    o := o || jsonb_build_object('memo', q.staff_memo, 'source', q.source, 'created_at', q.created_at, 'has_pin', q.pin is not null);
  end if;
  return o;
end $function$;

-- 현황판 범위 — 대표님 · 관리자 = '*', 지점장 = 자기 지점 이름. 코치 · 회원은 막는다.
create or replace function public._boxraw_staff_scope()
returns text
language plpgsql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_uid    uuid := auth.uid();
  v_branch text;
begin
  if v_uid is null then
    raise exception '로그인이 필요해요' using errcode = '42501';
  end if;
  if public.has_role(v_uid, 'super_admin') or public.has_role(v_uid, 'admin') then
    return '*';
  end if;
  if public.has_role(v_uid, 'branch_manager') then
    select p.branch_name into v_branch
      from public.profiles p
     where p.user_id = v_uid and p.branch_name is not null
     limit 1;
    if v_branch is not null then
      return v_branch;
    end if;
  end if;
  raise exception '대표님 · 관리자 · 지점장만 볼 수 있어요' using errcode = '42501';
end $function$;

-- ── 코치 (로그인 없이) ────────────────────────────────────

create or replace function public.boxraw_info(p_round text default null)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  r      public.boxraw_rounds := public._boxraw_round(p_round);
  v_n    integer;
  v_sync timestamptz;
begin
  if r.slug is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  select count(*) into v_n
    from public.boxraw_requests q
   where q.round = r.slug and q.status <> 'canceled' and q.source = 'link';
  select max(p.checked_at) into v_sync from public.boxraw_products p where p.active;
  return jsonb_build_object('ok', true, 'round', public._boxraw_round_json(r), 'coaches', v_n, 'synced_at', v_sync);
end $function$;

create or replace function public.boxraw_catalog()
returns jsonb
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
  select coalesce(jsonb_agg(jsonb_build_object(
           'c', p.code, 'b', p.base, 'n', p.name, 'co', p.color, 'g', p.gender, 'cat', p.category,
           'p', p.price, 'bp', p.base_price, 'i', p.image,
           's', (select coalesce(jsonb_agg(jsonb_build_object(
                          's', t.x->>'s',
                          'ok', coalesce((t.x->>'ok')::boolean, false),
                          'low', coalesce((t.x->>'ok')::boolean, false) and coalesce((t.x->>'q')::integer, 99) <= 2)
                        order by t.ord), '[]'::jsonb)
                   from jsonb_array_elements(p.sizes) with ordinality as t(x, ord)))
         order by p.code), '[]'::jsonb)
    from public.boxraw_products p
   where p.active;
$function$;

create or replace function public.boxraw_submit(
  p_round  text,
  p_branch text,
  p_name   text,
  p_pin    text,
  p_items  jsonb
)
returns jsonb
language plpgsql
volatile security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  r        public.boxraw_rounds := public._boxraw_round(p_round);
  v_branch text := btrim(coalesce(p_branch, ''));
  v_name   text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_pin    text := btrim(coalesce(p_pin, ''));
  v_key    text;
  v_row    public.boxraw_requests;
  v_has    boolean := false;
  v_carted jsonb := '[]'::jsonb;
  v_items  jsonb := '[]'::jsonb;
  v_total  integer := 0;
  v_base   integer := 0;
  v_idx    integer;
  v_size   text;
  v_state  text;
  it       jsonb;
  pr       public.boxraw_products;
begin
  if p_round is null or r.slug is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  if not r.is_open or (r.closes_at is not null and r.closes_at <= now()) then
    return jsonb_build_object('ok', false, 'code', 'CLOSED');
  end if;
  if not (v_branch = any (r.branches)) then
    return jsonb_build_object('ok', false, 'code', 'BAD_BRANCH');
  end if;
  if char_length(v_name) not between 2 and 20 then
    return jsonb_build_object('ok', false, 'code', 'BAD_NAME');
  end if;
  if v_pin !~ '^[0-9]{4}$' then
    return jsonb_build_object('ok', false, 'code', 'BAD_PIN');
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    return jsonb_build_object('ok', false, 'code', 'NO_ITEMS');
  end if;
  if jsonb_array_length(p_items) > 15 then
    return jsonb_build_object('ok', false, 'code', 'TOO_MANY');
  end if;

  v_key := public._boxraw_name_key(v_name);
  select * into v_row
    from public.boxraw_requests q
   where q.round = r.slug and q.branch = v_branch and q.name_key = v_key and q.status <> 'canceled'
   for update;
  v_has := found;
  if v_has then
    if v_row.pin is null or v_row.pin <> v_pin then
      return jsonb_build_object('ok', false, 'code', 'PIN_MISMATCH');
    end if;
    if v_row.status = 'ordered' then
      return jsonb_build_object('ok', false, 'code', 'ORDERED');
    end if;
    select coalesce(jsonb_agg(x), '[]'::jsonb) into v_carted
      from jsonb_array_elements(v_row.items) x
     where x->>'state' = 'carted';
  elsif (select count(*) from public.boxraw_requests q where q.round = r.slug and q.status <> 'canceled') >= 300 then
    return jsonb_build_object('ok', false, 'code', 'FULL');
  end if;

  for it in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(it) <> 'object' then
      return jsonb_build_object('ok', false, 'code', 'BAD_ITEM');
    end if;
    select * into pr from public.boxraw_products p where p.code = it->>'code' and p.active;
    if not found then
      return jsonb_build_object('ok', false, 'code', 'BAD_ITEM', 'item', it->>'code');
    end if;
    v_size := btrim(coalesce(it->>'size', ''));
    if not exists (select 1 from jsonb_array_elements(pr.sizes) x where x->>'s' = v_size) then
      return jsonb_build_object('ok', false, 'code', 'BAD_SIZE', 'item', pr.code, 'size', v_size);
    end if;
    -- 이미 장바구니에 담긴 같은 상품 · 사이즈는 담김 그대로 (한 개씩 짝지어 이어받는다)
    v_state := 'new';
    v_idx := null;
    select (t.ord - 1)::integer into v_idx
      from jsonb_array_elements(v_carted) with ordinality as t(x, ord)
     where t.x->>'code' = pr.code and t.x->>'size' = v_size
     limit 1;
    if v_idx is not null then
      v_state := 'carted';
      v_carted := v_carted - v_idx;
    end if;
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'code', pr.code, 'name', pr.name, 'color', pr.color, 'size', v_size,
      'price', pr.price, 'base_price', pr.base_price, 'image', pr.image, 'state', v_state));
    v_total := v_total + pr.price;
    v_base  := v_base + pr.base_price;
  end loop;

  if v_has then
    update public.boxraw_requests set
      coach_name = v_name,
      items      = v_items,
      total      = v_total,
      base_total = v_base,
      status     = case when exists (select 1 from jsonb_array_elements(v_items) x where x->>'state' <> 'carted')
                        then 'submitted' else 'carted' end,
      updated_at = now()
    where id = v_row.id
    returning * into v_row;
  else
    begin
      insert into public.boxraw_requests (round, branch, coach_name, name_key, pin, items, total, base_total)
      values (r.slug, v_branch, v_name, v_key, v_pin, v_items, v_total, v_base)
      returning * into v_row;
    exception when unique_violation then
      return jsonb_build_object('ok', false, 'code', 'RETRY');
    end;
  end if;

  return jsonb_build_object('ok', true, 'request', public._boxraw_req_json(v_row, r, false));
end $function$;

create or replace function public.boxraw_mine(p_round text, p_branch text, p_name text, p_pin text)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  r     public.boxraw_rounds := public._boxraw_round(p_round);
  v_row public.boxraw_requests;
begin
  if p_round is null or r.slug is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  select * into v_row
    from public.boxraw_requests q
   where q.round = r.slug
     and q.branch = btrim(coalesce(p_branch, ''))
     and q.name_key = public._boxraw_name_key(p_name)
     and q.status <> 'canceled';
  if not found or v_row.pin is null or v_row.pin <> btrim(coalesce(p_pin, '')) then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  return jsonb_build_object('ok', true, 'request', public._boxraw_req_json(v_row, r, false));
end $function$;

-- ── 현황판 (대표님 · 관리자 · 지점장) ─────────────────────

create or replace function public.boxraw_admin_list(p_round text default null)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_scope text := public._boxraw_staff_scope();
  r       public.boxraw_rounds := public._boxraw_round(p_round);
  v_reqs  jsonb;
  v_br    jsonb;
  v_tot   jsonb;
begin
  if r.slug is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;

  select coalesce(jsonb_agg(public._boxraw_req_json(q, r, true) order by q.branch, q.created_at), '[]'::jsonb)
    into v_reqs
    from public.boxraw_requests q
   where q.round = r.slug and q.status <> 'canceled' and (v_scope = '*' or q.branch = v_scope);

  select coalesce(jsonb_agg(s.b order by s.b->>'branch'), '[]'::jsonb)
    into v_br
    from (select jsonb_build_object(
                   'branch', q.branch,
                   'requests', count(*),
                   'coaches', sum(q.coaches),
                   'total', sum(q.total),
                   'base_total', sum(q.base_total),
                   'basis_total', sum(case when r.price_basis = 'base' then q.base_total else q.total end),
                   'over', sum(case when q.coaches = 0 then 0
                                    else greatest((case when r.price_basis = 'base' then q.base_total else q.total end) - r.per_coach * q.coaches, 0) end),
                   'items', sum(jsonb_array_length(q.items)),
                   'carted', sum((select count(*) from jsonb_array_elements(q.items) x where x->>'state' = 'carted')),
                   'soldout', sum((select count(*) from jsonb_array_elements(q.items) x where x->>'state' = 'soldout'))) as b
            from public.boxraw_requests q
           where q.round = r.slug and q.status <> 'canceled' and (v_scope = '*' or q.branch = v_scope)
           group by q.branch) s;

  select jsonb_build_object(
           'total', coalesce(sum(q.total), 0),
           'base_total', coalesce(sum(q.base_total), 0),
           'basis_total', coalesce(sum(case when r.price_basis = 'base' then q.base_total else q.total end), 0),
           'items', coalesce(sum(jsonb_array_length(q.items)), 0),
           'carted', coalesce(sum((select count(*) from jsonb_array_elements(q.items) x where x->>'state' = 'carted')), 0),
           'soldout', coalesce(sum((select count(*) from jsonb_array_elements(q.items) x where x->>'state' = 'soldout')), 0))
    into v_tot
    from public.boxraw_requests q
   where q.round = r.slug and q.status <> 'canceled' and (v_scope = '*' or q.branch = v_scope);

  return jsonb_build_object(
    'ok', true,
    'scope', jsonb_build_object('all', v_scope = '*', 'branch', case when v_scope = '*' then null else v_scope end),
    'round', public._boxraw_round_json(r),
    'totals', v_tot,
    'branches', v_br,
    'requests', v_reqs);
end $function$;

create or replace function public.boxraw_admin_update(
  p_id      uuid,
  p_status  text    default null,
  p_states  jsonb   default null,
  p_name    text    default null,
  p_coaches integer default null,
  p_memo    text    default null
)
returns jsonb
language plpgsql
volatile security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_scope  text := public._boxraw_staff_scope();
  v_row    public.boxraw_requests;
  r        public.boxraw_rounds;
  v_items  jsonb;
  st       jsonb;
  v_i      integer;
  v_s      text;
  v_tot    integer;
  v_base   integer;
  v_name   text;
  v_status text;
begin
  select * into v_row from public.boxraw_requests where id = p_id for update;
  if not found or (v_scope <> '*' and v_row.branch <> v_scope) then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  select * into r from public.boxraw_rounds where slug = v_row.round;

  v_items := v_row.items;
  if p_states is not null then
    if jsonb_typeof(p_states) <> 'array' then
      return jsonb_build_object('ok', false, 'code', 'BAD_STATES');
    end if;
    for st in select value from jsonb_array_elements(p_states) loop
      v_i := case when (st->>'i') ~ '^[0-9]{1,3}$' then (st->>'i')::integer end;
      v_s := st->>'state';
      if v_i is null or v_i >= jsonb_array_length(v_items) or v_s is null or v_s not in ('new', 'carted', 'soldout') then
        return jsonb_build_object('ok', false, 'code', 'BAD_STATES');
      end if;
      v_items := jsonb_set(v_items, array[v_i::text, 'state'], to_jsonb(v_s));
    end loop;
  end if;
  select coalesce(sum((x->>'price')::integer), 0), coalesce(sum((x->>'base_price')::integer), 0)
    into v_tot, v_base
    from jsonb_array_elements(v_items) x
   where coalesce(x->>'state', 'new') <> 'soldout';

  if p_coaches is not null and (p_coaches < 0 or p_coaches > 30) then
    return jsonb_build_object('ok', false, 'code', 'BAD_COACHES');
  end if;
  v_name := nullif(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), '');
  if v_name is not null and char_length(v_name) > 40 then
    return jsonb_build_object('ok', false, 'code', 'BAD_NAME');
  end if;

  if p_status is not null then
    if p_status not in ('submitted', 'carted', 'ordered', 'canceled') then
      return jsonb_build_object('ok', false, 'code', 'BAD_STATUS');
    end if;
    v_status := p_status;
  elsif v_row.status in ('ordered', 'canceled') then
    v_status := v_row.status;
  elsif exists (select 1 from jsonb_array_elements(v_items) x where coalesce(x->>'state', 'new') = 'new') then
    v_status := 'submitted';
  elsif exists (select 1 from jsonb_array_elements(v_items) x where x->>'state' = 'carted') then
    v_status := 'carted';
  else
    v_status := 'submitted';
  end if;

  begin
    update public.boxraw_requests set
      items      = v_items,
      total      = v_tot,
      base_total = v_base,
      status     = v_status,
      coach_name = coalesce(v_name, coach_name),
      name_key   = case when v_name is null then name_key else public._boxraw_name_key(v_name) end,
      coaches    = coalesce(p_coaches::smallint, coaches),
      staff_memo = case when p_memo is null then staff_memo else nullif(left(btrim(p_memo), 300), '') end,
      updated_at = now()
    where id = v_row.id
    returning * into v_row;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'DUPLICATE_NAME');
  end;

  return jsonb_build_object('ok', true, 'request', public._boxraw_req_json(v_row, r, true));
end $function$;

create or replace function public.boxraw_admin_round(p_round text, p_patch jsonb)
returns jsonb
language plpgsql
volatile security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_scope text := public._boxraw_staff_scope();
  r       public.boxraw_rounds;
begin
  if v_scope <> '*' then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    return jsonb_build_object('ok', false, 'code', 'BAD_VALUE');
  end if;
  begin
    update public.boxraw_rounds set
      per_coach   = coalesce((p_patch->>'per_coach')::integer, per_coach),
      total_cap   = coalesce((p_patch->>'total_cap')::integer, total_cap),
      price_basis = coalesce(nullif(p_patch->>'price_basis', ''), price_basis),
      is_open     = coalesce((p_patch->>'is_open')::boolean, is_open),
      closes_at   = case when p_patch ? 'closes_at' then nullif(p_patch->>'closes_at', '')::timestamptz else closes_at end,
      title       = coalesce(nullif(btrim(p_patch->>'title'), ''), title),
      note        = case when p_patch ? 'note' then nullif(left(btrim(p_patch->>'note'), 300), '') else note end,
      updated_at  = now()
    where slug = p_round
    returning * into r;
  exception when others then
    return jsonb_build_object('ok', false, 'code', 'BAD_VALUE');
  end;
  if r.slug is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  return jsonb_build_object('ok', true, 'round', public._boxraw_round_json(r));
end $function$;

-- ── 권한 ──────────────────────────────────────────────────
revoke all on function public._boxraw_name_key(text) from public, anon, authenticated;
revoke all on function public._boxraw_round(text) from public, anon, authenticated;
revoke all on function public._boxraw_round_json(public.boxraw_rounds) from public, anon, authenticated;
revoke all on function public._boxraw_req_json(public.boxraw_requests, public.boxraw_rounds, boolean) from public, anon, authenticated;
revoke all on function public._boxraw_staff_scope() from public, anon, authenticated;
revoke all on function public.boxraw_info(text) from public;
revoke all on function public.boxraw_catalog() from public;
revoke all on function public.boxraw_submit(text, text, text, text, jsonb) from public;
revoke all on function public.boxraw_mine(text, text, text, text) from public;
revoke all on function public.boxraw_admin_list(text) from public, anon;
revoke all on function public.boxraw_admin_update(uuid, text, jsonb, text, integer, text) from public, anon;
revoke all on function public.boxraw_admin_round(text, jsonb) from public, anon;
grant execute on function public.boxraw_info(text) to anon, authenticated;
grant execute on function public.boxraw_catalog() to anon, authenticated;
grant execute on function public.boxraw_submit(text, text, text, text, jsonb) to anon, authenticated;
grant execute on function public.boxraw_mine(text, text, text, text) to anon, authenticated;
grant execute on function public.boxraw_admin_list(text) to authenticated;
grant execute on function public.boxraw_admin_update(uuid, text, jsonb, text, integer, text) to authenticated;
grant execute on function public.boxraw_admin_round(text, jsonb) to authenticated;

-- ── 첫 회차 (2026-12 · 역삼점 · 선릉역점 · 1인 20만 원 · 전체 250만 원 · 할인가 기준 — 코치 공지와 같음) ──
insert into public.boxraw_rounds (slug, title, per_coach, total_cap, price_basis, branches, is_open)
values ('2026-12', '2026년 12월 코치 지원', 200000, 2500000, 'sale', array['153복싱짐 역삼점', '153복싱짐 선릉역점'], true)
on conflict (slug) do nothing;

-- ── 상품 · 재고 새로 받기 — 매일 05:43 KST (20:43 UTC) Edge Function boxraw-shop 동기화(30개씩 스스로 이어 부름) ──
select cron.schedule('boxraw-shop-sync', '43 20 * * *', $cron$
  select net.http_post(
    url := 'https://whnczhxyjmyywhlfbgsd.supabase.co/functions/v1/boxraw-shop',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-auto-key', (select value from public.internal_sync_config where key = 'auto_sync_key')),
    body := jsonb_build_object('a', 'sync', 'source', 'cron'),
    timeout_milliseconds := 60000);
$cron$);

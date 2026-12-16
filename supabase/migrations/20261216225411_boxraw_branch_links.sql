-- 153 × 복스로우 코치 지원 3 — 지점마다 따로 보기 (2026-12-16 · 작업판 myboxer:boxraw · 문서 92)
--   22:52 대표님 「역삼점 코치님들에겐 역삼점 정보만 볼수있게 해주고 선릉점 코치님들에겐 선릉점 데이터만 볼수있게 해주자」
--
-- 지점마다 전용 링크 키(boxraw_branch_links) — 코치 링크 = myboxer153.com/boxraw?b=<키>.
--   키 = 지점 머리 두 글자 + 임의 8자(예: ys-1a2b3c4d · sl-…). 키가 있어야 그 지점 것만 보고 · 보내고 · 불러오고 · 이어받는다.
--   주소의 키를 다른 글자로 바꿔도 다른 지점 것은 보이지 않는다(서버가 키로 지점을 정한다 · 화면이 고르지 않는다).
--   키가 없으면 제품 구경만(미리 넣어 둔 목록 · 보내기 · 불러오기 없음).
-- 코치 함수는 지점 이름 대신 키를 받는다 — 매개변수 이름이 바뀌어 지우고 다시 만든다(같은 날 만든 함수 · 다른 곳에서 부르지 않음):
--   boxraw_info(회차, 키)          ready(번호 없는 줄) · 보낸 수를 키의 지점만 · branch · link(none / ok / bad)
--   boxraw_submit(회차, 키, …)     지점 = 키의 지점 (키가 틀리면 BAD_LINK)
--   boxraw_mine(회차, 키, …)       키의 지점 안에서만
--   boxraw_claim(회차, 키, id, …)   그 줄이 키의 지점일 때만
-- 현황판: boxraw_admin_list 에 links(볼 수 있는 지점의 링크 키) · boxraw_admin_link_reset(지점) = 키 새로 만들기(옛 링크는 바로 막힘).
-- 그 밖의 함수 · 표는 그대로. 바꾸는 함수는 20261216221559 판 그대로(DB md5 = 저장소 확인) 위에 고쳤다.

create table if not exists public.boxraw_branch_links (
  branch     text primary key,
  link_key   text not null unique check (link_key ~ '^[a-z]{2}-[a-z0-9]{8,16}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.boxraw_branch_links enable row level security;
revoke all on table public.boxraw_branch_links from anon, authenticated;
grant all on table public.boxraw_branch_links to service_role;

-- 지점 머리 두 글자(링크를 볼 때 어느 지점 것인지 알아보게)
create or replace function public._boxraw_link_prefix(p_branch text)
returns text
language sql
immutable
set search_path to 'public', 'pg_temp'
as $function$
  select case
           when p_branch like '%역삼%' then 'ys'
           when p_branch like '%선릉%' then 'sl'
           when p_branch like '%잠실%' then 'js'
           when p_branch like '%칠금%' then 'cg'
           else 'bx'
         end;
$function$;

create or replace function public._boxraw_new_link_key(p_branch text)
returns text
language sql
volatile
set search_path to 'public', 'pg_temp'
as $function$
  select public._boxraw_link_prefix(p_branch) || '-' || substr(md5(gen_random_uuid()::text || clock_timestamp()::text), 1, 8);
$function$;

-- 키 → 지점 (없거나 틀리면 null)
create or replace function public._boxraw_key_branch(p_key text)
returns text
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
  select l.branch from public.boxraw_branch_links l where l.link_key = lower(btrim(coalesce(p_key, ''))) limit 1;
$function$;

insert into public.boxraw_branch_links (branch, link_key)
select b, public._boxraw_new_link_key(b)
  from unnest(array['153복싱짐 역삼점', '153복싱짐 선릉역점']) as b
on conflict (branch) do nothing;

-- ── 코치 (로그인 없이 · 지점 키) ──────────────────────────
drop function if exists public.boxraw_info(text);
create or replace function public.boxraw_info(p_round text default null, p_key text default null)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  r        public.boxraw_rounds := public._boxraw_round(p_round);
  v_branch text := public._boxraw_key_branch(p_key);
  v_link   text;
  v_n      integer := 0;
  v_sync   timestamptz;
  v_ready  jsonb := '[]'::jsonb;
begin
  if r.slug is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  if v_branch is not null and not (v_branch = any (r.branches)) then
    v_branch := null;
  end if;
  v_link := case when v_branch is not null then 'ok' when nullif(btrim(coalesce(p_key, '')), '') is null then 'none' else 'bad' end;
  select max(p.checked_at) into v_sync from public.boxraw_products p where p.active;
  if v_branch is not null then
    select count(*) into v_n
      from public.boxraw_requests q
     where q.round = r.slug and q.branch = v_branch and q.status <> 'canceled' and q.source = 'link';
    -- 번호 없는 줄(대표님이 미리 넣어 둔 목록) — 이 지점 · 열린 회차만
    if r.is_open and (r.closes_at is null or r.closes_at > now()) then
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', q.id, 'branch', q.branch, 'name', q.coach_name, 'coaches', q.coaches,
               'items', (select coalesce(jsonb_agg(jsonb_build_object(
                                  'code', x->>'code', 'name', x->>'name', 'color', x->>'color', 'size', x->>'size',
                                  'price', case when (x->>'price') ~ '^[0-9]{1,9}$' then (x->>'price')::integer else 0 end,
                                  'image', x->>'image', 'state', x->>'state') order by t.ord), '[]'::jsonb)
                           from jsonb_array_elements(q.items) with ordinality as t(x, ord)))
               order by q.created_at), '[]'::jsonb)
        into v_ready
        from public.boxraw_requests q
       where q.round = r.slug and q.branch = v_branch and q.pin is null and q.status in ('submitted', 'carted');
    end if;
  end if;
  return jsonb_build_object('ok', true, 'round', public._boxraw_round_json(r), 'branch', v_branch, 'link', v_link,
                            'coaches', v_n, 'synced_at', v_sync, 'ready', v_ready);
end $function$;

drop function if exists public.boxraw_submit(text, text, text, text, jsonb);
create or replace function public.boxraw_submit(
  p_round  text,
  p_key    text,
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
  v_branch text := public._boxraw_key_branch(p_key);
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
  v_sz     jsonb;
  v_price  integer;
  v_bprice integer;
  it       jsonb;
  pr       public.boxraw_products;
begin
  if p_round is null or r.slug is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  if not r.is_open or (r.closes_at is not null and r.closes_at <= now()) then
    return jsonb_build_object('ok', false, 'code', 'CLOSED');
  end if;
  if v_branch is null or not (v_branch = any (r.branches)) then
    return jsonb_build_object('ok', false, 'code', 'BAD_LINK');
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
    -- 대표님이 번호 없이 넣어 둔 줄 — 먼저 이어받기(boxraw_claim)
    if v_row.pin is null then
      return jsonb_build_object('ok', false, 'code', 'CLAIMABLE', 'id', v_row.id);
    end if;
    if v_row.pin <> v_pin then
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
    v_sz := null;
    select x into v_sz from jsonb_array_elements(pr.sizes) x where x->>'s' = v_size limit 1;
    if v_sz is null then
      return jsonb_build_object('ok', false, 'code', 'BAD_SIZE', 'item', pr.code, 'size', v_size);
    end if;
    -- 고른 사이즈의 값(없으면 색상 줄 값)
    v_price  := case when (v_sz->>'p') ~ '^[0-9]{1,9}$' then (v_sz->>'p')::integer else pr.price end;
    v_bprice := greatest(case when (v_sz->>'bp') ~ '^[0-9]{1,9}$' then (v_sz->>'bp')::integer else pr.base_price end, v_price);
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
      'price', v_price, 'base_price', v_bprice, 'image', pr.image, 'state', v_state));
    v_total := v_total + v_price;
    v_base  := v_base + v_bprice;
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

drop function if exists public.boxraw_mine(text, text, text, text);
create or replace function public.boxraw_mine(p_round text, p_key text, p_name text, p_pin text)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  r        public.boxraw_rounds := public._boxraw_round(p_round);
  v_branch text := public._boxraw_key_branch(p_key);
  v_row    public.boxraw_requests;
begin
  if p_round is null or r.slug is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  if v_branch is null then
    return jsonb_build_object('ok', false, 'code', 'BAD_LINK');
  end if;
  select * into v_row
    from public.boxraw_requests q
   where q.round = r.slug
     and q.branch = v_branch
     and q.name_key = public._boxraw_name_key(p_name)
     and q.status <> 'canceled';
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  -- 대표님이 번호 없이 넣어 둔 줄 — 이어받기(boxraw_claim)를 알려 준다
  if v_row.pin is null then
    return jsonb_build_object('ok', false, 'code', 'CLAIMABLE', 'id', v_row.id);
  end if;
  if v_row.pin <> btrim(coalesce(p_pin, '')) then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  return jsonb_build_object('ok', true, 'request', public._boxraw_req_json(v_row, r, false));
end $function$;

-- 번호 없는 줄을 내 것으로 — 키의 지점 줄만 · 이름 · 번호를 붙인다(같은 지점에 그 이름이 이미 있으면 NAME_TAKEN)
drop function if exists public.boxraw_claim(text, uuid, text, text);
create or replace function public.boxraw_claim(p_round text, p_key text, p_id uuid, p_name text, p_pin text)
returns jsonb
language plpgsql
volatile security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  r        public.boxraw_rounds := public._boxraw_round(p_round);
  v_branch text := public._boxraw_key_branch(p_key);
  v_name   text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_pin    text := btrim(coalesce(p_pin, ''));
  v_row    public.boxraw_requests;
begin
  if p_round is null or r.slug is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  if not r.is_open or (r.closes_at is not null and r.closes_at <= now()) then
    return jsonb_build_object('ok', false, 'code', 'CLOSED');
  end if;
  if v_branch is null then
    return jsonb_build_object('ok', false, 'code', 'BAD_LINK');
  end if;
  if char_length(v_name) not between 2 and 20 then
    return jsonb_build_object('ok', false, 'code', 'BAD_NAME');
  end if;
  if v_pin !~ '^[0-9]{4}$' then
    return jsonb_build_object('ok', false, 'code', 'BAD_PIN');
  end if;
  select * into v_row from public.boxraw_requests q
   where q.id = p_id and q.round = r.slug and q.branch = v_branch
   for update;
  if not found or v_row.status = 'canceled' then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  if v_row.pin is not null then
    return jsonb_build_object('ok', false, 'code', 'TAKEN');
  end if;
  if v_row.status = 'ordered' then
    return jsonb_build_object('ok', false, 'code', 'ORDERED');
  end if;
  begin
    update public.boxraw_requests set
      coach_name = v_name,
      name_key   = public._boxraw_name_key(v_name),
      pin        = v_pin,
      updated_at = now()
    where id = v_row.id
    returning * into v_row;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'NAME_TAKEN');
  end;
  return jsonb_build_object('ok', true, 'request', public._boxraw_req_json(v_row, r, false));
end $function$;

-- ── 현황판 ────────────────────────────────────────────────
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
  v_links jsonb;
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

  -- 지점 전용 링크 키 — 볼 수 있는 지점만 · 이 회차 지점만
  select coalesce(jsonb_agg(jsonb_build_object('branch', l.branch, 'key', l.link_key) order by l.branch), '[]'::jsonb)
    into v_links
    from public.boxraw_branch_links l
   where l.branch = any (r.branches) and (v_scope = '*' or l.branch = v_scope);

  return jsonb_build_object(
    'ok', true,
    'scope', jsonb_build_object('all', v_scope = '*', 'branch', case when v_scope = '*' then null else v_scope end),
    'round', public._boxraw_round_json(r),
    'totals', v_tot,
    'branches', v_br,
    'requests', v_reqs,
    'links', v_links);
end $function$;

-- 지점 링크 키 새로 만들기 — 대표님 · 관리자(모든 지점) · 지점장(자기 지점). 옛 링크는 바로 막힌다(코치 휴대폰에 남은 키도).
create or replace function public.boxraw_admin_link_reset(p_branch text)
returns jsonb
language plpgsql
volatile security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_scope  text := public._boxraw_staff_scope();
  v_branch text := btrim(coalesce(p_branch, ''));
  v_key    text;
begin
  if v_branch = '' or (v_scope <> '*' and v_branch <> v_scope) then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  if not exists (select 1 from public.boxraw_rounds x where v_branch = any (x.branches)) then
    return jsonb_build_object('ok', false, 'code', 'BAD_BRANCH');
  end if;
  v_key := public._boxraw_new_link_key(v_branch);
  insert into public.boxraw_branch_links (branch, link_key) values (v_branch, v_key)
  on conflict (branch) do update set link_key = excluded.link_key, updated_at = now();
  return jsonb_build_object('ok', true, 'branch', v_branch, 'key', v_key);
end $function$;

-- ── 권한 ──────────────────────────────────────────────────
revoke all on function public._boxraw_link_prefix(text) from public, anon, authenticated;
revoke all on function public._boxraw_new_link_key(text) from public, anon, authenticated;
revoke all on function public._boxraw_key_branch(text) from public, anon, authenticated;
revoke all on function public.boxraw_info(text, text) from public;
revoke all on function public.boxraw_submit(text, text, text, text, jsonb) from public;
revoke all on function public.boxraw_mine(text, text, text, text) from public;
revoke all on function public.boxraw_claim(text, text, uuid, text, text) from public;
revoke all on function public.boxraw_admin_link_reset(text) from public, anon;
grant execute on function public.boxraw_info(text, text) to anon, authenticated;
grant execute on function public.boxraw_submit(text, text, text, text, jsonb) to anon, authenticated;
grant execute on function public.boxraw_mine(text, text, text, text) to anon, authenticated;
grant execute on function public.boxraw_claim(text, text, uuid, text, text) to anon, authenticated;
grant execute on function public.boxraw_admin_link_reset(text) to authenticated;

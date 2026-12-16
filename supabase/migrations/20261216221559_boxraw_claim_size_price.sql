-- 153 × 복스로우 코치 지원 2 — 사이즈마다 값 · 대표님이 넣어 둔 목록 이어받기 (2026-12-16 · 작업판 myboxer:boxraw · 문서 92)
--
-- 1) 값이 사이즈마다 다를 수 있다 — 12/16 투네로 트랙 재킷: XS~2XL 185,000원 · 3XL 169,000원(장바구니도 185,000원).
--    Edge Function boxraw-shop 이 boxraw_products.sizes 에 사이즈마다 p(판매가) · bp(정가)를 넣는다(색상 줄 price 는 카드에 보일 대표 값).
--    boxraw_catalog = 색상 줄과 값이 다른 사이즈에만 p · bp 를 붙인다 · boxraw_submit = 고른 사이즈의 값으로 센다.
-- 2) 대표님이 사진으로 받은 장바구니(역삼점 사진 2장 · 선릉역점 사진 7장)를 번호 없이 미리 넣어 두면 코치가 링크에서 이어받는다.
--    boxraw_info.ready   = 열린 회차의 번호 없는 줄(지점 · 이름 · 상품) — 링크 페이지가 「미리 넣어 둔 목록」으로 보인다.
--    boxraw_claim        = 그 줄에 코치 이름 · 번호(휴대폰 뒤 4자리)를 붙여 내 것으로(그 뒤로는 보통 신청과 같다).
--    boxraw_mine · boxraw_submit 은 같은 이름의 번호 없는 줄을 만나면 CLAIMABLE(id) 로 알려 준다(페이지가 boxraw_claim 을 부른다).
-- 3) boxraw_admin_reset_pin(id) — 코치가 번호를 잘못 넣었을 때 대표님 · 관리자 · 지점장이 번호를 지운다(다시 이어받기).
--
-- 바꾸는 함수 4개(boxraw_info · boxraw_catalog · boxraw_submit · boxraw_mine)는 20261216220055 판 그대로(DB md5 = 저장소 확인) 위에 고쳤다.
-- 표는 손대지 않는다.

create or replace function public.boxraw_info(p_round text default null)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  r       public.boxraw_rounds := public._boxraw_round(p_round);
  v_n     integer;
  v_sync  timestamptz;
  v_ready jsonb := '[]'::jsonb;
begin
  if r.slug is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  select count(*) into v_n
    from public.boxraw_requests q
   where q.round = r.slug and q.status <> 'canceled' and q.source = 'link';
  select max(p.checked_at) into v_sync from public.boxraw_products p where p.active;
  -- 번호 없는 줄(대표님이 미리 넣어 둔 목록) — 열린 회차에서만
  if r.is_open and (r.closes_at is null or r.closes_at > now()) then
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', q.id, 'branch', q.branch, 'name', q.coach_name, 'coaches', q.coaches,
             'items', (select coalesce(jsonb_agg(jsonb_build_object(
                                'code', x->>'code', 'name', x->>'name', 'color', x->>'color', 'size', x->>'size',
                                'price', case when (x->>'price') ~ '^[0-9]{1,9}$' then (x->>'price')::integer else 0 end,
                                'image', x->>'image', 'state', x->>'state') order by t.ord), '[]'::jsonb)
                         from jsonb_array_elements(q.items) with ordinality as t(x, ord)))
             order by q.branch, q.created_at), '[]'::jsonb)
      into v_ready
      from public.boxraw_requests q
     where q.round = r.slug and q.pin is null and q.status in ('submitted', 'carted');
  end if;
  return jsonb_build_object('ok', true, 'round', public._boxraw_round_json(r), 'coaches', v_n, 'synced_at', v_sync, 'ready', v_ready);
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
           's', (select coalesce(jsonb_agg(
                          jsonb_build_object(
                            's', t.x->>'s',
                            'ok', coalesce((t.x->>'ok')::boolean, false),
                            'low', coalesce((t.x->>'ok')::boolean, false) and coalesce((t.x->>'q')::integer, 99) <= 2)
                          || case when (t.x->>'p') ~ '^[0-9]{1,9}$' and (t.x->>'p')::integer <> p.price
                                  then jsonb_build_object('p', (t.x->>'p')::integer) else '{}'::jsonb end
                          || case when (t.x->>'bp') ~ '^[0-9]{1,9}$' and (t.x->>'bp')::integer <> p.base_price
                                  then jsonb_build_object('bp', (t.x->>'bp')::integer) else '{}'::jsonb end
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

-- 번호 없는 줄을 내 것으로 — 이름 · 번호를 붙인다(같은 지점에 그 이름이 이미 있으면 NAME_TAKEN)
create or replace function public.boxraw_claim(p_round text, p_id uuid, p_name text, p_pin text)
returns jsonb
language plpgsql
volatile security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  r      public.boxraw_rounds := public._boxraw_round(p_round);
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_pin  text := btrim(coalesce(p_pin, ''));
  v_row  public.boxraw_requests;
begin
  if p_round is null or r.slug is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  if not r.is_open or (r.closes_at is not null and r.closes_at <= now()) then
    return jsonb_build_object('ok', false, 'code', 'CLOSED');
  end if;
  if char_length(v_name) not between 2 and 20 then
    return jsonb_build_object('ok', false, 'code', 'BAD_NAME');
  end if;
  if v_pin !~ '^[0-9]{4}$' then
    return jsonb_build_object('ok', false, 'code', 'BAD_PIN');
  end if;
  select * into v_row from public.boxraw_requests q where q.id = p_id and q.round = r.slug for update;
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

-- 번호 지우기 — 대표님 · 관리자(전 지점) · 지점장(자기 지점). 지운 줄은 링크 페이지 「미리 넣어 둔 목록」에 다시 보인다.
create or replace function public.boxraw_admin_reset_pin(p_id uuid)
returns jsonb
language plpgsql
volatile security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_scope text := public._boxraw_staff_scope();
  v_row   public.boxraw_requests;
  r       public.boxraw_rounds;
begin
  update public.boxraw_requests set pin = null, updated_at = now()
   where id = p_id and status <> 'canceled' and (v_scope = '*' or branch = v_scope)
  returning * into v_row;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  select * into r from public.boxraw_rounds where slug = v_row.round;
  return jsonb_build_object('ok', true, 'request', public._boxraw_req_json(v_row, r, true));
end $function$;

revoke all on function public.boxraw_claim(text, uuid, text, text) from public;
revoke all on function public.boxraw_admin_reset_pin(uuid) from public, anon;
grant execute on function public.boxraw_claim(text, uuid, text, text) to anon, authenticated;
grant execute on function public.boxraw_admin_reset_pin(uuid) to authenticated;

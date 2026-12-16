-- 153 × 복스로우 코치 지원 6 — 목록 하나에 40개까지 (2026-12-16 · 작업판 myboxer:boxraw · 문서 92)
--   관장님 지점 묶음(역삼점 85만 원 · 지금 13개)은 15개 한도로는 「+ 옷 더 담기」가 2개밖에 안 된다 → 모든 목록 40개까지.
--   1인 목록은 지원 금액 막대가 넘은 금액을 바로 보여 주니 따로 막지 않는다.
-- boxraw_submit 은 DB 지금 정의(md5 1aeff82c… = 20261216225411 저장소)에서 15 → 40 한 곳만 바꿨다.

create or replace function public.boxraw_submit(p_round text, p_key text, p_name text, p_pin text, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
  if jsonb_array_length(p_items) > 40 then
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

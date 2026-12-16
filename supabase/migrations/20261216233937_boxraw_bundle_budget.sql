-- 153 × 복스로우 코치 지원 5 — 관장님 묶음 지원 금액 · 차액 이체 계좌 · 남은 수량 숫자 (2026-12-16 · 작업판 myboxer:boxraw · 문서 92)
--   23:31 대표님 「역삼점 사진 묶음 … 이걸 관장님들이 관리할수있게해주고 장바구니 기능처럼 품절된건 빼고 추가버튼 눌러서 새로 구매할것
--   구매할수있게 해주자 자동으로 금액도 계산해주고 역삼점 같은 경우는 85만원 맞춰야하는데 85만원 넘으면 넘는금액만 … 이체 하라고 안내하자」
--   · 「그리고 혹시 수량이 얼마나남았는지 숫자로 알수있나?」
--
-- boxraw_requests.budget   목록 하나의 지원 금액(원) — 있으면 1인 금액 × 몇 명 대신 이 값(관장님이 지점 몫을 한 목록으로 관리 · 역삼점 85만 원).
--                          없으면 그대로(1인 × 몇 명 · 몇 명 0 = 묶음 계산 없음).
-- boxraw_rounds.pay_account 차액 이체 계좌(대표님이 현황판 「회차 설정」에서 넣는 글) — 코치 페이지는 맞는 지점 링크로 열었을 때만 받는다.
-- _boxraw_req_json        budget = coalesce(목록 지원 금액, 1인 × 몇 명) · over 는 지원 금액이 있으면 계산 · fixed_budget 하나 더.
-- boxraw_info             ready 줄에 budget · fixed_budget · total · 맞는 링크면 pay_account.
-- boxraw_admin_list       지점별 over 를 목록 지원 금액으로 · round 에 pay_account.
-- boxraw_admin_round      patch 에 pay_account.
-- boxraw_admin_set_budget 현황판 「지원 금액」 — 대표님 · 관리자는 모든 지점, 지점장은 자기 지점 목록만 · null = 1인 × 몇 명으로 되돌림.
-- boxraw_catalog          사이즈마다 q(남은 수량 · 살 수 있을 때만) — 복스로우 사이트 수량 그대로(매일 새벽 동기화 · 제품 창을 열면 다시 확인).
-- 바꾸기 전 DB 정의 md5 = 저장소(12/16 23:39 확인: _boxraw_req_json 4c473509 · boxraw_info 65725a0e · boxraw_admin_list 719222bd ·
--   boxraw_admin_round 26c1ea40 · boxraw_catalog 2ee2f954).

alter table public.boxraw_requests add column if not exists budget integer
  check (budget is null or budget between 0 and 100000000);
alter table public.boxraw_rounds add column if not exists pay_account text
  check (pay_account is null or char_length(pay_account) between 1 and 80);

create or replace function public._boxraw_req_json(q public.boxraw_requests, r public.boxraw_rounds, p_staff boolean)
returns jsonb
language plpgsql
stable
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_basis  integer := case when r.price_basis = 'base' then q.base_total else q.total end;
  v_budget integer := coalesce(q.budget, r.per_coach * greatest(q.coaches, 0));
  o        jsonb;
begin
  o := jsonb_build_object(
    'id', q.id, 'branch', q.branch, 'name', q.coach_name, 'items', q.items,
    'total', q.total, 'base_total', q.base_total, 'basis_total', v_basis,
    'coaches', q.coaches, 'budget', v_budget, 'fixed_budget', q.budget,
    'over', case when q.budget is null and q.coaches = 0 then null else greatest(v_basis - v_budget, 0) end,
    'status', q.status, 'updated_at', q.updated_at);
  if p_staff then
    o := o || jsonb_build_object('memo', q.staff_memo, 'source', q.source, 'created_at', q.created_at, 'has_pin', q.pin is not null);
  end if;
  return o;
end $function$;

create or replace function public.boxraw_info(p_round text default null, p_key text default null)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  r        public.boxraw_rounds := public._boxraw_round(p_round);
  v_keyb   text := public._boxraw_key_branch(p_key);
  v_branch text := v_keyb;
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
  -- ok = 이 회차 지점 링크 · out = 맞는 지점 링크인데 이번 회차에 그 지점이 없음(다음 회차에 같은 링크로) · none = 링크 없음 · bad = 없는(바뀐) 링크
  v_link := case when v_branch is not null then 'ok'
                 when v_keyb is not null then 'out'
                 when nullif(btrim(coalesce(p_key, '')), '') is null then 'none'
                 else 'bad' end;
  select max(p.checked_at) into v_sync from public.boxraw_products p where p.active;
  if v_branch is not null then
    select count(*) into v_n
      from public.boxraw_requests q
     where q.round = r.slug and q.branch = v_branch and q.status <> 'canceled' and q.source = 'link';
    -- 번호 없는 줄(대표님이 미리 넣어 둔 목록 · 관장님 묶음) — 이 지점 · 열린 회차만
    if r.is_open and (r.closes_at is null or r.closes_at > now()) then
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', q.id, 'branch', q.branch, 'name', q.coach_name, 'coaches', q.coaches,
               'budget', coalesce(q.budget, r.per_coach * greatest(q.coaches, 0)), 'fixed_budget', q.budget,
               'total', case when r.price_basis = 'base' then q.base_total else q.total end,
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
                            'link_branch', case when v_link = 'out' then v_keyb end,
                            'pay_account', case when v_branch is not null then r.pay_account end,
                            'coaches', v_n, 'synced_at', v_sync, 'ready', v_ready);
end $function$;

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
                   'over', sum(case when q.budget is null and q.coaches = 0 then 0
                                    else greatest((case when r.price_basis = 'base' then q.base_total else q.total end)
                                                  - coalesce(q.budget, r.per_coach * q.coaches), 0) end),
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
    'round', public._boxraw_round_json(r) || jsonb_build_object('pay_account', r.pay_account),
    'totals', v_tot,
    'branches', v_br,
    'requests', v_reqs,
    'links', v_links);
end $function$;

create or replace function public.boxraw_admin_round(p_round text, p_patch jsonb)
returns jsonb
language plpgsql
security definer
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
      pay_account = case when p_patch ? 'pay_account' then nullif(regexp_replace(btrim(p_patch->>'pay_account'), '\s+', ' ', 'g'), '') else pay_account end,
      updated_at  = now()
    where slug = p_round
    returning * into r;
  exception when others then
    return jsonb_build_object('ok', false, 'code', 'BAD_VALUE');
  end;
  if r.slug is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  return jsonb_build_object('ok', true, 'round', public._boxraw_round_json(r) || jsonb_build_object('pay_account', r.pay_account));
end $function$;

create or replace function public.boxraw_admin_set_budget(p_id uuid, p_budget integer default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_scope text := public._boxraw_staff_scope();
  q       public.boxraw_requests;
  r       public.boxraw_rounds;
begin
  if p_budget is not null and (p_budget < 0 or p_budget > 100000000) then
    return jsonb_build_object('ok', false, 'code', 'BAD_VALUE');
  end if;
  select * into q from public.boxraw_requests x where x.id = p_id;
  if q.id is null or q.status = 'canceled' or not (v_scope = '*' or q.branch = v_scope) then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  update public.boxraw_requests set budget = p_budget, updated_at = now() where id = p_id returning * into q;
  r := public._boxraw_round(q.round);
  return jsonb_build_object('ok', true, 'request', public._boxraw_req_json(q, r, true));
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
                          || case when coalesce((t.x->>'ok')::boolean, false) and (t.x->>'q') ~ '^[0-9]{1,6}$'
                                  then jsonb_build_object('q', (t.x->>'q')::integer) else '{}'::jsonb end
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

revoke all on function public.boxraw_admin_set_budget(uuid, integer) from public, anon;
grant execute on function public.boxraw_admin_set_budget(uuid, integer) to authenticated;

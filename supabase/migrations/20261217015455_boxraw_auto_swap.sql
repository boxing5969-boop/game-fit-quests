-- 153 × 복스로우 코치 지원 9 — 코치님이 스스로 끝내는 주문 (2026-12-17 · 작업판 myboxer:boxraw · 문서 92)
--   01:23 대표님 「이제 내가 이렇게 고생하지 않고 자동으로 코치님들이 고르고 품절되면 다시 변경하고 또 모든 코치님이 완료해야
--          지원신청이 가능하다고 안내해서 … 원하는 디자인이 품절되면 비슷한 금액 비슷한 디자인 대체 상품으로 변경 동의하는지 동의 체크 받고
--          동의를 안한 사람에겐 품절될경우 문자와 앱내에서 안내를 보내 빠르게 완료 할수있도록 하자」
--   01:49 「동의한사람은 니가 추천한대로 자동으로 바꾸고 만약 동의를 안한코치는 후보를 보내 코치가 눌러 확정하게하자」
--
-- 칸
--   boxraw_requests.phone · swap_ok · swap_ok_at   코치님 휴대폰(품절 안내용 · 뒤 4자리 = 번호) · 대체 동의
--   boxraw_rounds.expect                          {"지점": 목록 수} — 다 채워지고 품절 0 이면 「주문 준비 끝」
--   boxraw_products.pop_rank · pop_at             복스로우 카탈로그 인기순 자리(작을수록 인기) — 대체 후보 고르기
--   boxraw_notices                                알림 큐(코치님 앱 알림 · 문자 · 대표님 준비 끝) — service_role 만
-- 품절 감시(Edge boxraw-shop {a:"watch"} · 30분)
--   boxraw_watch_codes()      담긴 옷 + 후보 코드 → Edge 가 사이트에서 재고를 새로 받는다
--   boxraw_watch_run(false)   바꾸지 않고 미리 보기 — 후보 6개까지의 코드(Edge 가 그 재고도 새로 받는다) ·
--                             인기순이 20시간 넘게 묵은 섹션(Edge 가 /catalog/<섹션> 인기순을 받아 boxraw_pop_set)
--   boxraw_watch_run(true)    동의 = 1순위 후보로 바꾸고 「바꿔 뒀어요」 · 미동의 = 품절 + 후보 3개 + 「골라 주세요」
--                             품절로 남은 줄은 후보를 새로 고친다 · 감시가 품절로 둔 옷이 다시 들어오면 원래대로(restocked_at) ·
--                             전원 완료 + 품절 0 → 대표님께 「주문 준비 끝」(앱 바로)
--   후보: 같은 옷 다른 색 먼저 → 같은 종류(섹션) · 같은 성별 · 같은 사이즈 재고 있음 · 차액이 새로 생기거나 늘지 않는 값 안 ·
--         값 차이 + 0.5 × 인기순 + 0.1 × 다른 색 이 작은 순 (12/17 리니얼 롱슬리브 → 스파링 클럽 롱슬리브 워시드 토푸 고른 방식)
--   대표님이 현황판에서 「품절」로 바꿨는데 사이트 재고가 있는 줄은 건드리지 않는다(잘못 누른 것일 수 있어서 · 12/16 23:59 사진 ②)
-- 코치님(로그인 없음 · 이름 + 휴대폰 뒤 4자리)
--   boxraw_contact   휴대폰 번호 · 대체 동의 저장(번호 뒤 4자리 = 그 목록 번호)
--   boxraw_pick      품절 옷을 후보 중 하나로 바꾸기(후보 목록 안 · 지금 재고 있음만)
--   boxraw_info      progress {expect, lists, done, soldout, ordered, ready} — 코치 링크 위 「7명 중 5명 완료」 · 모두 주문 끝이면 「주문까지 끝났어요」
-- 알림 보내기(Edge) — boxraw_notices_claim(): 08~21시(KST)만 · 앱 알림은 여기서 바로(번호가 같은 마이복서153 계정) ·
--   문자는 Edge 가 153OS scheduled_messages(그 지점 회원 기록이 있는 번호만) · boxraw_notice_done 으로 결과 기록 ·
--   번호가 없는 목록(사진 목록 · 관장님 묶음)은 보내지 않고 'no_phone' 으로만 남긴다(현황판에 보임)

-- ───────────────────────── 칸 · 표 ─────────────────────────
alter table public.boxraw_requests
  add column if not exists phone text,
  add column if not exists swap_ok boolean not null default false,
  add column if not exists swap_ok_at timestamptz;
alter table public.boxraw_requests drop constraint if exists boxraw_requests_phone_check;
alter table public.boxraw_requests add constraint boxraw_requests_phone_check
  check (phone is null or phone ~ '^01[0-9]{8,9}$');

alter table public.boxraw_rounds add column if not exists expect jsonb not null default '{}'::jsonb;
alter table public.boxraw_rounds drop constraint if exists boxraw_rounds_expect_check;
alter table public.boxraw_rounds add constraint boxraw_rounds_expect_check check (jsonb_typeof(expect) = 'object');

alter table public.boxraw_products
  add column if not exists pop_rank integer,
  add column if not exists pop_at timestamptz;
create index if not exists boxraw_products_section on public.boxraw_products (section) where active;

create table if not exists public.boxraw_notices (
  id          uuid primary key default gen_random_uuid(),
  round       text not null references public.boxraw_rounds(slug) on delete cascade,
  request_id  uuid references public.boxraw_requests(id) on delete cascade,
  branch      text not null,
  kind        text not null check (kind in ('pick', 'swapped', 'ready')),
  dedupe      text not null unique,
  title       text not null,
  body        text not null,
  sms         text,
  phone       text,
  due_at      timestamptz not null default now(),
  claimed_at  timestamptz,
  sent_at     timestamptz,
  app_count   integer not null default 0,
  sms_msg_id  uuid,
  result      text,
  created_at  timestamptz not null default now()
);
create index if not exists boxraw_notices_due on public.boxraw_notices (due_at) where sent_at is null;
create index if not exists boxraw_notices_req on public.boxraw_notices (request_id, created_at desc);
alter table public.boxraw_notices enable row level security;
revoke all on public.boxraw_notices from public, anon, authenticated;
grant all on public.boxraw_notices to service_role;

-- ───────────────────────── 작은 도우미 ─────────────────────────
create or replace function public._boxraw_norm_phone(p text)
returns text
language sql
immutable
set search_path to 'public', 'pg_temp'
as $function$
  select case when d ~ '^01[0-9]{8,9}$' then d end
    from (select case when x ~ '^82(1[0-9]{8,9})$' then '0' || substr(x, 3) else x end as d
            from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as x) a) b;
$function$;

create or replace function public._boxraw_mask_phone(p text)
returns text
language sql
immutable
set search_path to 'public', 'pg_temp'
as $function$
  select case when p ~ '^01[0-9]{8,9}$' then left(p, 3) || '-****-' || right(p, 4) end;
$function$;

-- 끝낸 목록: 보냈고(새로 · 담김 · 주문 끝) 품절로 남은 옷이 없다
create or replace function public._boxraw_done(q public.boxraw_requests)
returns boolean
language sql
stable
set search_path to 'public', 'pg_temp'
as $function$
  select q.status in ('submitted', 'carted', 'ordered')
     and not exists (select 1 from jsonb_array_elements(q.items) x where x->>'state' = 'soldout');
$function$;

create or replace function public._boxraw_progress(r public.boxraw_rounds, p_branch text)
returns jsonb
language plpgsql
stable
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_expect integer := case when (r.expect->>p_branch) ~ '^[0-9]{1,2}$' then (r.expect->>p_branch)::integer end;
  v_lists  integer;
  v_done   integer;
  v_sold   integer;
  v_ord    integer;
begin
  select count(*), count(*) filter (where public._boxraw_done(q)),
         count(*) filter (where exists (select 1 from jsonb_array_elements(q.items) x where x->>'state' = 'soldout')),
         count(*) filter (where q.status = 'ordered')
    into v_lists, v_done, v_sold, v_ord
    from public.boxraw_requests q
   where q.round = r.slug and q.branch = p_branch and q.status <> 'canceled';
  return jsonb_build_object(
    'expect', v_expect, 'lists', v_lists, 'done', v_done, 'soldout', v_sold, 'ordered', v_ord,
    'ready', v_expect is not null and v_expect > 0 and v_done >= v_expect and v_done = v_lists);
end $function$;

-- 대체 후보 — p_item 품절 옷 · p_room 값 상한(null = 없음) · p_basis sale/base · p_exclude 'code|size' 목록에 이미 있는 것
create or replace function public._boxraw_candidates(p_item jsonb, p_room integer, p_basis text, p_exclude text[], p_limit integer)
returns jsonb
language sql
stable
set search_path to 'public', 'pg_temp'
as $function$
  with me as (
    select coalesce(p.base, '') as base, coalesce(p.section, '') as section, coalesce(p.gender, '') as gender,
           coalesce(nullif(p.color, ''), p_item->>'color', '') as color
      from (select 1) d
      left join public.boxraw_products p on p.code = p_item->>'code'
  ), old as (
    select greatest(coalesce(case when (p_item->>(case when p_basis = 'base' then 'base_price' else 'price' end)) ~ '^[0-9]{1,9}$'
                                  then (p_item->>(case when p_basis = 'base' then 'base_price' else 'price' end))::integer end, 0), 1) as v
  ), sec as (
    select p.section, max(p.pop_rank) as mx
      from public.boxraw_products p
     where p.active and p.pop_rank is not null
     group by p.section
  ), pool as (
    select p.code, p.name, p.color, p.image, p.base, p.section, p.pop_rank,
           case when (z.s->>'p') ~ '^[0-9]{1,9}$' then (z.s->>'p')::integer else p.price end as v_price,
           case when (z.s->>'bp') ~ '^[0-9]{1,9}$' then (z.s->>'bp')::integer else p.base_price end as v_bp
      from public.boxraw_products p
      cross join me
      join lateral (select s from jsonb_array_elements(p.sizes) s
                     where s->>'s' = p_item->>'size' and coalesce((s->>'ok')::boolean, false)
                     limit 1) z(s) on true
     where p.active
       and p.code <> coalesce(p_item->>'code', '')
       and ((me.base <> '' and p.base = me.base) or (me.section <> '' and p.section = me.section))
       and (me.gender = '' or p.gender = me.gender or p.gender = '')
       and not ((p.code || '|' || coalesce(p_item->>'size', '')) = any (coalesce(p_exclude, '{}'::text[])))
  ), scored as (
    select c.*, greatest(c.v_bp, c.v_price) as v_base,
           (me.base <> '' and c.base = me.base) as same_design,
           abs((case when p_basis = 'base' then greatest(c.v_bp, c.v_price) else c.v_price end) - old.v)::numeric / old.v as price_gap,
           coalesce((c.pop_rank - 1)::numeric / greatest(sec.mx, 1), 0.6) as pop_gap,
           case when me.color <> '' and c.color = me.color then 0 else 1 end as color_gap
      from pool c
      cross join me
      cross join old
      left join sec on sec.section = c.section
     where p_room is null
        or (case when p_basis = 'base' then greatest(c.v_bp, c.v_price) else c.v_price end) <= p_room
  ), ranked as (
    select s.*, row_number() over (order by (not s.same_design), s.price_gap + 0.5 * s.pop_gap + 0.1 * s.color_gap, s.code) as ord
      from scored s
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'code', x.code, 'name', x.name, 'color', x.color, 'size', p_item->>'size',
           'price', x.v_price, 'base_price', x.v_base, 'image', x.image, 'same', x.same_design) order by x.ord), '[]'::jsonb)
    from ranked x
   where x.ord <= greatest(coalesce(p_limit, 3), 1);
$function$;

-- ───────────────────────── 기존 함수 넓히기 (DB 지금 정의 위에) ─────────────────────────
-- _boxraw_req_json (627d6ced) + swap_ok · phone(가림) · done · 현황판: notices(최근 5개)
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
    'paid', case when q.pay_proof ? 'path' then jsonb_build_object(
              'at', q.pay_proof->'at', 'amount', q.pay_proof->'amount', 'confirmed', q.pay_proof ? 'confirmed_at') end,
    'status', q.status, 'updated_at', q.updated_at,
    'swap_ok', q.swap_ok, 'phone', public._boxraw_mask_phone(q.phone), 'done', public._boxraw_done(q));
  if p_staff then
    o := o || jsonb_build_object('memo', q.staff_memo, 'source', q.source, 'created_at', q.created_at, 'has_pin', q.pin is not null,
      'notices', coalesce((select jsonb_agg(jsonb_build_object('kind', n.kind, 'at', n.created_at, 'sent_at', n.sent_at,
                                                                'result', n.result, 'app', n.app_count) order by n.created_at desc)
                             from (select * from public.boxraw_notices n where n.request_id = q.id order by n.created_at desc limit 5) n), '[]'::jsonb));
  end if;
  return o;
end $function$;

-- _boxraw_round_json (ab08a6c9) + expect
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
    'closes_at', r.closes_at, 'note', r.note, 'expect', r.expect);
$function$;

-- boxraw_info (433ee0cb) + progress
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
  v_named  integer := 0;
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
    -- 번호 없는 줄 — 관장님 지점 묶음만 노란 칸에(상품 목록 없이) · 1인 목록은 수만
    if r.is_open and (r.closes_at is null or r.closes_at > now()) then
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', q.id, 'branch', q.branch, 'name', q.coach_name, 'coaches', q.coaches,
               'budget', coalesce(q.budget, r.per_coach * greatest(q.coaches, 0)), 'fixed_budget', q.budget,
               'total', case when r.price_basis = 'base' then q.base_total else q.total end,
               'count', jsonb_array_length(q.items),
               'soldout', (select count(*) from jsonb_array_elements(q.items) x where x->>'state' = 'soldout'))
               order by q.created_at), '[]'::jsonb)
        into v_ready
        from public.boxraw_requests q
       where q.round = r.slug and q.branch = v_branch and q.pin is null and q.status in ('submitted', 'carted')
         and (q.budget is not null or q.coaches = 0);
      select count(*) into v_named
        from public.boxraw_requests q
       where q.round = r.slug and q.branch = v_branch and q.pin is null and q.status in ('submitted', 'carted')
         and not (q.budget is not null or q.coaches = 0);
    end if;
  end if;
  return jsonb_build_object('ok', true, 'round', public._boxraw_round_json(r), 'branch', v_branch, 'link', v_link,
                            'link_branch', case when v_link = 'out' then v_keyb end,
                            'pay_account', case when v_branch is not null then r.pay_account end,
                            'coaches', v_n, 'synced_at', v_sync, 'ready', v_ready, 'ready_named', v_named,
                            'progress', case when v_branch is not null then public._boxraw_progress(r, v_branch) end);
end $function$;

-- boxraw_admin_round (83ff8531) + expect {"지점": 0~30}
create or replace function public.boxraw_admin_round(p_round text, p_patch jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_scope  text := public._boxraw_staff_scope();
  r        public.boxraw_rounds;
  v_expect jsonb;
  e        record;
begin
  if v_scope <> '*' then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    return jsonb_build_object('ok', false, 'code', 'BAD_VALUE');
  end if;
  if p_patch ? 'expect' then
    if jsonb_typeof(p_patch->'expect') <> 'object' then
      return jsonb_build_object('ok', false, 'code', 'BAD_VALUE');
    end if;
    v_expect := '{}'::jsonb;
    for e in select key, value from jsonb_each(p_patch->'expect') loop
      if e.value is null or jsonb_typeof(e.value) = 'null' or btrim(e.value #>> '{}') = '' then
        continue;
      end if;
      if (e.value #>> '{}') !~ '^[0-9]{1,2}$' or (e.value #>> '{}')::integer > 30 then
        return jsonb_build_object('ok', false, 'code', 'BAD_VALUE');
      end if;
      if (e.value #>> '{}')::integer > 0 then
        v_expect := v_expect || jsonb_build_object(e.key, (e.value #>> '{}')::integer);
      end if;
    end loop;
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
      expect      = coalesce(v_expect, expect),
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

-- boxraw_admin_list (cf807c83) + progress {지점: …} · ready(모든 지점)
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
  v_prog  jsonb;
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

  select coalesce(jsonb_object_agg(b, public._boxraw_progress(r, b)), '{}'::jsonb)
    into v_prog
    from unnest(r.branches) b
   where v_scope = '*' or b = v_scope;

  return jsonb_build_object(
    'ok', true,
    'scope', jsonb_build_object('all', v_scope = '*', 'branch', case when v_scope = '*' then null else v_scope end),
    'round', public._boxraw_round_json(r) || jsonb_build_object('pay_account', r.pay_account),
    'totals', v_tot,
    'branches', v_br,
    'requests', v_reqs,
    'links', v_links,
    'progress', v_prog,
    'ready', not exists (select 1 from jsonb_each(v_prog) p where not coalesce((p.value->>'ready')::boolean, false))
             and v_prog <> '{}'::jsonb);
end $function$;

-- ───────────────────────── 코치님 ─────────────────────────
-- 휴대폰 번호 · 대체 동의 — 자기 목록만(지점 링크 · 이름 · 뒤 4자리) · 번호 뒤 4자리 = 그 목록 번호
create or replace function public.boxraw_contact(p_round text, p_key text, p_name text, p_pin text, p_phone text, p_swap_ok boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  r        public.boxraw_rounds := public._boxraw_round(p_round);
  v_branch text := public._boxraw_key_branch(p_key);
  v_phone  text := public._boxraw_norm_phone(p_phone);
  v_row    public.boxraw_requests;
begin
  if p_round is null or r.slug is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  if v_branch is null then
    return jsonb_build_object('ok', false, 'code', 'BAD_LINK');
  end if;
  if nullif(btrim(coalesce(p_phone, '')), '') is not null and v_phone is null then
    return jsonb_build_object('ok', false, 'code', 'BAD_PHONE');
  end if;
  select * into v_row
    from public.boxraw_requests q
   where q.round = r.slug and q.branch = v_branch
     and q.name_key = public._boxraw_name_key(p_name) and q.status <> 'canceled'
   for update;
  if not found or v_row.pin is null or v_row.pin <> btrim(coalesce(p_pin, '')) then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  if v_phone is not null and right(v_phone, 4) <> v_row.pin then
    return jsonb_build_object('ok', false, 'code', 'PHONE_PIN');
  end if;
  update public.boxraw_requests set
    phone      = coalesce(v_phone, phone),
    swap_ok    = coalesce(p_swap_ok, swap_ok),
    swap_ok_at = case when p_swap_ok is not null and p_swap_ok is distinct from swap_ok then now() else swap_ok_at end,
    updated_at = now()
  where id = v_row.id
  returning * into v_row;
  return jsonb_build_object('ok', true, 'request', public._boxraw_req_json(v_row, r, false));
end $function$;

-- 품절 옷을 후보 중 하나로 — 그 옷(code · size)이 품절이고, 고른 것이 그 옷의 후보 안이고, 지금 재고가 있을 때만
create or replace function public.boxraw_pick(p_round text, p_key text, p_name text, p_pin text,
                                              p_old_code text, p_old_size text, p_code text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  r        public.boxraw_rounds := public._boxraw_round(p_round);
  v_branch text := public._boxraw_key_branch(p_key);
  v_row    public.boxraw_requests;
  v_items  jsonb;
  v_idx    integer;
  x        jsonb;
  c        jsonb;
  pr       public.boxraw_products;
  v_sz     jsonb;
  v_price  integer;
  v_bprice integer;
  v_tot    integer;
  v_base   integer;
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
  select * into v_row
    from public.boxraw_requests q
   where q.round = r.slug and q.branch = v_branch
     and q.name_key = public._boxraw_name_key(p_name) and q.status <> 'canceled'
   for update;
  if not found or v_row.pin is null or v_row.pin <> btrim(coalesce(p_pin, '')) then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  if v_row.status = 'ordered' then
    return jsonb_build_object('ok', false, 'code', 'ORDERED');
  end if;
  v_items := v_row.items;
  select (t.o - 1)::integer, t.x into v_idx, x
    from jsonb_array_elements(v_items) with ordinality t(x, o)
   where t.x->>'state' = 'soldout' and t.x->>'code' = p_old_code and t.x->>'size' = p_old_size
     and exists (select 1 from jsonb_array_elements(coalesce(t.x->'cands', '[]'::jsonb)) cc where cc->>'code' = p_code)
   order by t.o
   limit 1;
  if v_idx is null then
    return jsonb_build_object('ok', false, 'code', 'NO_CHOICE');
  end if;
  select cc into c from jsonb_array_elements(x->'cands') cc where cc->>'code' = p_code limit 1;
  select * into pr from public.boxraw_products p where p.code = p_code and p.active;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'GONE');
  end if;
  select s into v_sz from jsonb_array_elements(pr.sizes) s
   where s->>'s' = x->>'size' and coalesce((s->>'ok')::boolean, false) limit 1;
  if v_sz is null then
    return jsonb_build_object('ok', false, 'code', 'GONE');
  end if;
  v_price  := case when (v_sz->>'p') ~ '^[0-9]{1,9}$' then (v_sz->>'p')::integer else pr.price end;
  v_bprice := greatest(case when (v_sz->>'bp') ~ '^[0-9]{1,9}$' then (v_sz->>'bp')::integer else pr.base_price end, v_price);
  v_items := jsonb_set(v_items, array[v_idx::text], jsonb_build_object(
    'code', pr.code, 'name', pr.name, 'color', pr.color, 'size', x->>'size',
    'price', v_price, 'base_price', v_bprice, 'image', pr.image, 'state', 'new',
    'picked_from', jsonb_build_object('code', x->>'code', 'name', x->>'name', 'color', x->>'color', 'size', x->>'size', 'price', x->'price'),
    'picked_at', now()));
  select coalesce(sum((y->>'price')::integer) filter (where coalesce(y->>'state', 'new') <> 'soldout'), 0),
         coalesce(sum((y->>'base_price')::integer) filter (where coalesce(y->>'state', 'new') <> 'soldout'), 0)
    into v_tot, v_base
    from jsonb_array_elements(v_items) y;
  update public.boxraw_requests set
    items = v_items, total = v_tot, base_total = v_base, status = 'submitted', updated_at = now()
  where id = v_row.id
  returning * into v_row;
  return jsonb_build_object('ok', true, 'request', public._boxraw_req_json(v_row, r, false));
end $function$;

-- ───────────────────────── 품절 감시 · 알림 (service_role 만) ─────────────────────────
-- 열린 회차 · 보낸(담긴) 목록의 옷 + 품절 줄의 후보 → Edge 가 사이트에서 재고를 새로 받는다
create or replace function public.boxraw_watch_codes()
returns jsonb
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
  select coalesce(jsonb_agg(distinct c order by c), '[]'::jsonb)
    from (
      select x->>'code' as c
        from public.boxraw_rounds r
        join public.boxraw_requests q on q.round = r.slug and q.status in ('submitted', 'carted')
        cross join jsonb_array_elements(q.items) x
       where r.is_open and (r.closes_at is null or r.closes_at > now())
      union
      select cc->>'code'
        from public.boxraw_rounds r
        join public.boxraw_requests q on q.round = r.slug and q.status in ('submitted', 'carted')
        cross join jsonb_array_elements(q.items) x
        cross join jsonb_array_elements(coalesce(x->'cands', '[]'::jsonb)) cc
       where r.is_open and (r.closes_at is null or r.closes_at > now()) and x->>'state' = 'soldout'
    ) s
   where c ~ '^[0-9a-z]{3,12}v[0-9a-z]{1,8}$';
$function$;

-- 인기순 자리 — Edge 가 /catalog/<section> 첫 화면(인기순) 순서를 넘긴다
create or replace function public.boxraw_pop_set(p_section text, p_codes text[])
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_n integer;
begin
  if coalesce(btrim(p_section), '') = '' or p_codes is null or cardinality(p_codes) = 0 then
    return 0;
  end if;
  update public.boxraw_products p set pop_rank = t.o::integer, pop_at = now()
    from unnest(p_codes) with ordinality t(code, o)
   where p.code = t.code;
  get diagnostics v_n = row_count;
  -- 이번에 안 나온 같은 섹션 상품은 순위를 지운다(맨 뒤로)
  update public.boxraw_products p set pop_rank = null, pop_at = now()
   where p.section = p_section and p.pop_rank is not null and not (p.code = any (p_codes));
  return v_n;
end $function$;

create or replace function public.boxraw_watch_run(p_apply boolean default false)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  r          public.boxraw_rounds;
  q          public.boxraw_requests;
  v_items    jsonb;
  v_new      jsonb;
  x          jsonb;
  v_i        integer;
  v_out      boolean;
  v_state    text;
  v_budget   integer;
  v_bkey     text;
  v_others   integer;
  v_room     integer;
  v_excl     text[];
  v_cands    jsonb;
  v_check    text[] := '{}'::text[];
  v_secs     text[] := '{}'::text[];
  v_sec      text;
  v_changed  boolean;
  v_swapped  integer := 0;
  v_marked   integer := 0;
  v_fresh    integer := 0;
  v_back     integer := 0;
  v_tot      integer;
  v_base     integer;
  v_greet    text;
  v_link     text;
  v_item_txt text;
  v_all      boolean;
  v_nid      uuid;
  v_ready    text[] := '{}'::text[];
  v_sum      integer;
  v_app      integer;
begin
  for r in select * from public.boxraw_rounds where is_open and (closes_at is null or closes_at > now()) order by slug loop
    v_bkey := case when r.price_basis = 'base' then 'base_price' else 'price' end;
    for q in select * from public.boxraw_requests
              where round = r.slug and status in ('submitted', 'carted')
              order by created_at
              for update loop
      v_items := q.items;
      v_changed := false;
      v_budget := case when q.budget is not null then q.budget when q.coaches > 0 then r.per_coach * q.coaches end;
      v_link := 'https://myboxer153.com/boxraw?b=' || coalesce((select l.link_key from public.boxraw_branch_links l where l.branch = q.branch limit 1), '');
      v_greet := case when q.coach_name ~ '^사진' or q.coach_name ~ '묶음' then '' else q.coach_name || ' ' end || '코치님';
      for v_i in 0 .. jsonb_array_length(v_items) - 1 loop
        x := v_items -> v_i;
        v_state := coalesce(x->>'state', 'new');
        if v_state not in ('new', 'carted', 'soldout') then
          continue;
        end if;
        select not exists (select 1 from public.boxraw_products p cross join jsonb_array_elements(p.sizes) s
                            where p.code = x->>'code' and p.active and s->>'s' = x->>'size' and coalesce((s->>'ok')::boolean, false))
          into v_out;
        if v_state in ('new', 'carted') and not v_out then
          continue;
        end if;
        if v_state = 'soldout' and not v_out then
          -- 사이트에 다시 들어옴: 감시가 품절로 둔 옷(후보 있음)만 원래대로 · 대표님이 누른 품절(후보 없음)은 잘못 누른 것일 수 있어 그대로
          if p_apply and x ? 'cands' then
            v_items := jsonb_set(v_items, array[v_i::text],
                                 (x - 'cands' - 'soldout_at') || jsonb_build_object('state', 'new', 'restocked_at', now()));
            v_changed := true;
            v_back := v_back + 1;
          end if;
          continue;
        end if;

        -- 여기부터 사이트 재고 없음 — 차액이 새로 생기거나 늘지 않는 값 안에서 후보
        select coalesce(sum(case when (t.y->>v_bkey) ~ '^[0-9]{1,9}$' then (t.y->>v_bkey)::integer else 0 end), 0)
          into v_others
          from jsonb_array_elements(v_items) with ordinality t(y, o)
         where t.o - 1 <> v_i and coalesce(t.y->>'state', 'new') <> 'soldout';
        v_room := case when v_budget is null then null
                       else greatest(v_budget - v_others, case when (x->>v_bkey) ~ '^[0-9]{1,9}$' then (x->>v_bkey)::integer else 0 end) end;
        select coalesce(array_agg((t.y->>'code') || '|' || (t.y->>'size')), '{}'::text[])
          into v_excl
          from jsonb_array_elements(v_items) with ordinality t(y, o)
         where t.o - 1 <> v_i;

        if not p_apply then
          -- 미리 보기: 후보 6개까지의 코드(Edge 가 재고를 새로 받는다) · 인기순이 20시간 넘게 묵은 섹션
          v_cands := public._boxraw_candidates(x, v_room, r.price_basis, v_excl, 6);
          select v_check || coalesce(array_agg(cc->>'code'), '{}'::text[]) into v_check from jsonb_array_elements(v_cands) cc;
          select p.section into v_sec from public.boxraw_products p where p.code = x->>'code';
          if coalesce(v_sec, '') <> '' and not (v_sec = any (v_secs))
             and not exists (select 1 from public.boxraw_products p2
                              where p2.section = v_sec and p2.active and p2.pop_at > now() - interval '20 hours') then
            v_secs := v_secs || v_sec;
          end if;
          continue;
        end if;

        v_cands := public._boxraw_candidates(x, v_room, r.price_basis, v_excl, 3);
        v_item_txt := (x->>'name') || ' ' || coalesce(x->>'color', '') || ' · ' || (x->>'size');
        if q.swap_ok and jsonb_array_length(v_cands) > 0 then
          v_new := ((v_cands -> 0) - 'same') || jsonb_build_object(
            'state', 'new',
            'swapped_from', jsonb_build_object('code', x->>'code', 'name', x->>'name', 'color', x->>'color', 'size', x->>'size', 'price', x->'price'),
            'swapped_at', now());
          v_items := jsonb_set(v_items, array[v_i::text], v_new);
          v_changed := true;
          v_swapped := v_swapped + 1;
          insert into public.boxraw_notices (round, request_id, branch, kind, dedupe, title, body, sms, phone)
          values (r.slug, q.id, q.branch, 'swapped',
                  'swapped:' || q.id || ':' || (x->>'code') || ':' || (x->>'size') || ':' || (v_new->>'code'),
                  '👕 품절된 복스로우 옷을 바꿔 뒀어요',
                  v_item_txt || ' 품절 → ' || (v_new->>'name') || ' ' || coalesce(v_new->>'color', '') ||
                    '. 다른 옷을 원하면 운영본부 복스로우 칸에서 「옷 고르기」로 바꿔 주세요.',
                  '[153×복스로우] ' || v_greet || ', 고르신 옷이 품절돼서 비슷한 옷으로 바꿔 뒀어요.' || E'\n' ||
                    v_item_txt || E'\n→ ' || (v_new->>'name') || ' ' || coalesce(v_new->>'color', '') || E'\n' ||
                    '다른 옷을 원하시면 링크에서 바꿔 주세요.' || E'\n' || v_link,
                  q.phone)
          on conflict (dedupe) do nothing;
        else
          v_new := (x - 'cands') || jsonb_build_object('state', 'soldout', 'cands', v_cands)
                   || case when x ? 'soldout_at' then '{}'::jsonb else jsonb_build_object('soldout_at', now()) end;
          if v_new is distinct from x then
            v_items := jsonb_set(v_items, array[v_i::text], v_new);
            v_changed := true;
          end if;
          if v_state <> 'soldout' or not (x ? 'cands') then
            v_marked := v_marked + 1;
            insert into public.boxraw_notices (round, request_id, branch, kind, dedupe, title, body, sms, phone)
            values (r.slug, q.id, q.branch, 'pick',
                    'pick:' || q.id || ':' || (x->>'code') || ':' || (x->>'size'),
                    '👕 고르신 복스로우 옷이 품절됐어요',
                    v_item_txt || ' 품절. ' ||
                      case when jsonb_array_length(v_cands) > 0
                           then '비슷한 옷 후보 ' || jsonb_array_length(v_cands) || '개 중 하나를 누르면 바로 바뀌어요.'
                           else '다른 옷을 골라 주세요.' end ||
                      ' 모두 끝나야 주문이 들어가요. 운영본부 복스로우 칸에서 「옷 고르기」를 눌러 주세요.',
                    '[153×복스로우] ' || v_greet || ', 고르신 옷이 품절됐어요.' || E'\n' || v_item_txt || E'\n' ||
                      case when jsonb_array_length(v_cands) > 0 then '링크에서 비슷한 옷 후보 중 하나를 눌러 주세요.'
                           else '링크에서 다른 옷을 골라 주세요.' end ||
                      ' 모두 끝나야 주문이 들어가요.' || E'\n' || v_link,
                    q.phone)
            on conflict (dedupe) do nothing;
          else
            v_fresh := v_fresh + 1;
          end if;
        end if;
      end loop;

      if v_changed then
        select coalesce(sum((y->>'price')::integer) filter (where coalesce(y->>'state', 'new') <> 'soldout'), 0),
               coalesce(sum((y->>'base_price')::integer) filter (where coalesce(y->>'state', 'new') <> 'soldout'), 0)
          into v_tot, v_base
          from jsonb_array_elements(v_items) y;
        update public.boxraw_requests set
          items      = v_items,
          total      = v_tot,
          base_total = v_base,
          status     = case when exists (select 1 from jsonb_array_elements(v_items) y where coalesce(y->>'state', 'new') = 'new') then 'submitted'
                            when exists (select 1 from jsonb_array_elements(v_items) y where y->>'state' = 'carted') then 'carted'
                            else 'submitted' end,
          updated_at = now()
        where id = q.id;
      end if;
    end loop;

    -- 모든 지점이 정한 목록 수를 채우고 품절 0 → 대표님께 한 번(앱 바로 · 밤에도)
    if p_apply and r.expect <> '{}'::jsonb then
      select bool_and(coalesce((public._boxraw_progress(r, b)->>'ready')::boolean, false)) into v_all
        from unnest(r.branches) b;
      if coalesce(v_all, false) then
        select coalesce(sum(case when r.price_basis = 'base' then q2.base_total else q2.total end), 0) into v_sum
          from public.boxraw_requests q2 where q2.round = r.slug and q2.status <> 'canceled';
        v_nid := null;
        insert into public.boxraw_notices (round, branch, kind, dedupe, title, body)
        values (r.slug, '*', 'ready', 'ready:' || r.slug, '✅ 복스로우 주문 준비 끝',
                r.title || ' · 코치님 모두 완료 · 품절 0 · 합계 ' || to_char(v_sum, 'FM999,999,999') ||
                  '원. 이제 장바구니에 담아 주문하면 돼요. 현황판의 「담을 상품 복사」를 클로드에게 보내 주세요.')
        on conflict (dedupe) do nothing
        returning id into v_nid;
        if v_nid is not null then
          insert into public.notifications (user_id, title, body, link)
          select a.user_id, n.title, n.body, '/office'
            from (select distinct ur.user_id from public.user_roles ur where ur.role = 'super_admin') a
            cross join public.boxraw_notices n
           where n.id = v_nid;
          get diagnostics v_app = row_count;
          update public.boxraw_notices set sent_at = now(), claimed_at = now(), app_count = v_app, result = 'app' where id = v_nid;
          v_ready := v_ready || r.slug;
        end if;
      end if;
    end if;
  end loop;

  if not p_apply then
    return jsonb_build_object('ok', true,
      'check', coalesce((select jsonb_agg(distinct c) from unnest(v_check) c where c is not null), '[]'::jsonb),
      'sections', to_jsonb(v_secs));
  end if;
  return jsonb_build_object('ok', true, 'swapped', v_swapped, 'marked', v_marked, 'refreshed', v_fresh, 'restocked', v_back,
                            'ready', to_jsonb(v_ready));
end $function$;

-- 보낼 알림 잡기 — 08~21시(KST)만 · 10분 넘게 못 끝낸 것은 다시 · 앱 알림은 여기서 바로(번호가 같은 마이복서153 계정)
create or replace function public.boxraw_notices_claim(p_limit integer default 30, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  -- p_now 는 시험용(시각을 정해 조용한 시간 확인) — 보통은 비운다
  v_hour integer := extract(hour from (coalesce(p_now, now()) at time zone 'Asia/Seoul'))::integer;
  n      public.boxraw_notices;
  v_app  integer;
  v_out  jsonb := '[]'::jsonb;
begin
  if v_hour < 8 or v_hour >= 21 then
    return jsonb_build_object('ok', true, 'quiet', true, 'items', v_out);
  end if;
  for n in select * from public.boxraw_notices
            where sent_at is null and due_at <= now()
              and (claimed_at is null or claimed_at < now() - interval '10 minutes')
            order by due_at
            limit greatest(1, least(coalesce(p_limit, 30), 100))
            for update skip locked loop
    if n.phone is null then
      -- 번호가 없는 목록(사진 목록 · 관장님 묶음 등) — 보낼 곳이 없다. 현황판에 「번호 없음」으로만 남긴다
      update public.boxraw_notices set claimed_at = now(), sent_at = now(), app_count = 0, result = 'no_phone' where id = n.id;
      continue;
    end if;
    v_app := n.app_count;
    if n.claimed_at is null then
      insert into public.notifications (user_id, title, body, link)
      select distinct p.user_id, n.title, n.body, '/office'
        from public.profiles p
       where public._boxraw_norm_phone(p.phone_number) = n.phone
         and coalesce(p.is_test_account, false) = false
         and p.merged_into is null;
      get diagnostics v_app = row_count;
    end if;
    update public.boxraw_notices set claimed_at = now(), app_count = v_app where id = n.id;
    v_out := v_out || jsonb_build_array(jsonb_build_object('id', n.id, 'kind', n.kind, 'branch', n.branch,
                                                            'phone', n.phone, 'sms', n.sms, 'app', v_app));
  end loop;
  return jsonb_build_object('ok', true, 'quiet', false, 'items', v_out);
end $function$;

create or replace function public.boxraw_notice_done(p_id uuid, p_sms_msg_id uuid, p_result text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  update public.boxraw_notices set
    sent_at    = now(),
    sms_msg_id = p_sms_msg_id,
    result     = left(coalesce(p_result, ''), 120)
  where id = p_id and sent_at is null;
  return jsonb_build_object('ok', found);
end $function$;

-- ───────────────────────── 권한 ─────────────────────────
revoke all on function public._boxraw_norm_phone(text) from public, anon, authenticated;
revoke all on function public._boxraw_mask_phone(text) from public, anon, authenticated;
revoke all on function public._boxraw_done(public.boxraw_requests) from public, anon, authenticated;
revoke all on function public._boxraw_progress(public.boxraw_rounds, text) from public, anon, authenticated;
revoke all on function public._boxraw_candidates(jsonb, integer, text, text[], integer) from public, anon, authenticated;

revoke all on function public.boxraw_contact(text, text, text, text, text, boolean) from public;
grant execute on function public.boxraw_contact(text, text, text, text, text, boolean) to anon, authenticated, service_role;
revoke all on function public.boxraw_pick(text, text, text, text, text, text, text) from public;
grant execute on function public.boxraw_pick(text, text, text, text, text, text, text) to anon, authenticated, service_role;

revoke all on function public.boxraw_watch_codes() from public, anon, authenticated;
revoke all on function public.boxraw_pop_set(text, text[]) from public, anon, authenticated;
revoke all on function public.boxraw_watch_run(boolean) from public, anon, authenticated;
revoke all on function public.boxraw_notices_claim(integer, timestamptz) from public, anon, authenticated;
revoke all on function public.boxraw_notice_done(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.boxraw_watch_codes() to service_role;
grant execute on function public.boxraw_pop_set(text, text[]) to service_role;
grant execute on function public.boxraw_watch_run(boolean) to service_role;
grant execute on function public.boxraw_notices_claim(integer, timestamptz) to service_role;
grant execute on function public.boxraw_notice_done(uuid, uuid, text) to service_role;

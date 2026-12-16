-- 153 × 복스로우 코치 지원 4 — 마이복서153 「153운영본부」 칸 · 새 회차 열기 (2026-12-16 · 작업판 myboxer:office · 문서 92)
--   23:08 대표님 「앞으로 복스로우 코치님들 협찬할때마다 이링크로 할수있도록 마이복서 153에 코치진들만 보이는 메뉴 하나 만들자. 운영본부 탭에」
--
-- boxraw_staff_entry()            앱 153운영본부 칸이 부른다 — 코치진(_strategy_staff)만.
--                                 지금 회차(_boxraw_round) · 받는 중인지 · 내 지점 · 열 수 있는 지점 전용 링크(코치진 = 내 지점이 회차에 있을 때 그 지점만,
--                                 대표님 · 관리자 = 회차 지점 모두) · 현황판을 볼 수 있는지(대표님 · 관리자 · 회차 지점의 지점장 = _boxraw_staff_scope 와 같은 기준).
-- boxraw_admin_round_new(…)       현황판 「새 회차 열기」 — 대표님 · 관리자만. 회차 이름(slug)은 그달(YYYY-MM · 겹치면 -2 …) · 열린 회차는 닫는다 ·
--                                 받는 지점에 링크 키가 없으면 만든다(있는 키는 그대로 — 코치 링크는 회차가 바뀌어도 같다).
-- boxraw_admin_rounds()           현황판 「회차」 고르기 — 대표님 · 관리자는 모든 회차, 지점장은 자기 지점이 든 회차만(_boxraw_staff_scope 와 같은 기준).
-- boxraw_info(p_round, p_key)     link 'out' 하나 더 — 맞는 지점 링크인데 이번 회차에 그 지점이 없을 때(전에는 'bad' = 「링크가 바뀌었어요」로 잘못 보였다) ·
--                                 'link_branch' 에 그 지점 이름. 나머지는 20261216225411 그대로(DB 정의 md5 ca4d6599… = 저장소 확인 뒤 고침).
-- 표는 그대로.

create or replace function public.boxraw_staff_entry()
returns jsonb
language plpgsql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_uid    uuid := auth.uid();
  r        public.boxraw_rounds;
  v_hq     boolean;
  v_mgr    boolean;
  v_branch text;
  v_links  jsonb;
begin
  if v_uid is null or not public._strategy_staff(v_uid) then
    return jsonb_build_object('ok', false, 'code', 'NOT_STAFF');
  end if;
  v_hq  := public._strategy_hq(v_uid);
  v_mgr := public.has_role(v_uid, 'branch_manager');
  select p.branch_name into v_branch from public.profiles p where p.user_id = v_uid limit 1;
  r := public._boxraw_round(null);
  if r.slug is null then
    return jsonb_build_object('ok', true, 'round', null, 'open', false, 'branch', v_branch, 'hq', v_hq,
                              'board', v_hq, 'links', '[]'::jsonb);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('branch', l.branch, 'key', l.link_key) order by l.branch), '[]'::jsonb)
    into v_links
    from public.boxraw_branch_links l
   where l.branch = any (r.branches) and (v_hq or l.branch = v_branch);
  return jsonb_build_object(
    'ok', true,
    'round', public._boxraw_round_json(r),
    'open', r.is_open and (r.closes_at is null or r.closes_at > now()),
    'branch', v_branch,
    'hq', v_hq,
    'board', v_hq or (v_mgr and v_branch is not null and v_branch = any (r.branches)),
    'links', v_links);
end $function$;

create or replace function public.boxraw_admin_round_new(
  p_title       text,
  p_per_coach   integer,
  p_total_cap   integer,
  p_branches    text[],
  p_price_basis text default 'sale'
)
returns jsonb
language plpgsql
volatile security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_scope    text := public._boxraw_staff_scope();
  v_title    text := btrim(coalesce(p_title, ''));
  v_branches text[];
  v_base     text := to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM');
  v_slug     text;
  v_n        integer := 1;
  b          text;
  r          public.boxraw_rounds;
begin
  if v_scope <> '*' then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  select coalesce(array_agg(distinct btrim(x)), '{}') into v_branches
    from unnest(coalesce(p_branches, '{}'::text[])) as x
   where btrim(x) <> '';
  if char_length(v_title) not between 1 and 60
     or p_per_coach is null or p_per_coach not between 0 and 10000000
     or p_total_cap is null or p_total_cap not between 0 and 100000000
     or coalesce(p_price_basis, '') not in ('sale', 'base')
     or cardinality(v_branches) not between 1 and 10 then
    return jsonb_build_object('ok', false, 'code', 'BAD_VALUE');
  end if;
  foreach b in array v_branches loop
    if b !~ '^153복싱짐 [가-힣A-Za-z0-9 ]{1,20}$' then
      return jsonb_build_object('ok', false, 'code', 'BAD_BRANCH', 'branch', b);
    end if;
  end loop;

  v_slug := v_base;
  while exists (select 1 from public.boxraw_rounds x where x.slug = v_slug) loop
    v_n := v_n + 1;
    v_slug := v_base || '-' || v_n;
  end loop;

  update public.boxraw_rounds set is_open = false, updated_at = now() where is_open;
  insert into public.boxraw_rounds (slug, title, per_coach, total_cap, price_basis, branches, is_open)
  values (v_slug, v_title, p_per_coach, p_total_cap, p_price_basis, v_branches, true)
  returning * into r;

  foreach b in array v_branches loop
    insert into public.boxraw_branch_links (branch, link_key)
    values (b, public._boxraw_new_link_key(b))
    on conflict (branch) do nothing;
  end loop;

  return jsonb_build_object('ok', true, 'round', public._boxraw_round_json(r));
end $function$;

create or replace function public.boxraw_admin_rounds()
returns jsonb
language plpgsql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_scope text := public._boxraw_staff_scope();
begin
  return jsonb_build_object('ok', true, 'rounds', coalesce((
    select jsonb_agg(jsonb_build_object('slug', r.slug, 'title', r.title, 'is_open', r.is_open, 'created_at', r.created_at)
                     order by r.is_open desc, r.created_at desc)
      from public.boxraw_rounds r
     where v_scope = '*' or v_scope = any (r.branches)), '[]'::jsonb));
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
                            'link_branch', case when v_link = 'out' then v_keyb end,
                            'coaches', v_n, 'synced_at', v_sync, 'ready', v_ready);
end $function$;

revoke all on function public.boxraw_staff_entry() from public, anon;
revoke all on function public.boxraw_admin_round_new(text, integer, integer, text[], text) from public, anon;
revoke all on function public.boxraw_admin_rounds() from public, anon;
grant execute on function public.boxraw_staff_entry() to authenticated;
grant execute on function public.boxraw_admin_round_new(text, integer, integer, text[], text) to authenticated;
grant execute on function public.boxraw_admin_rounds() to authenticated;

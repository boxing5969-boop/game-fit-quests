-- 153 대표선수단 1단계 (2026-12-10 13:53 대표님 「1단계 진행하자」 · Claude Docs 「153 대표선수단 기획 보고서」 · 문서 86)
--
--   대표선수 = 대회 신청(event_entries)이 'paid'(운영진 입금 확인)이고 앱 계정(user_id)과 이어진 사람.
--   새 표 2 · 새 함수만 · 설정 한 줄. 기존 표 · 함수의 동작은 바꾸지 않는다(미리보기 단계 규칙) —
--   있던 칸 event_entries.user_id 에 값을 채우고, 카드 꾸미기 소유 표(card_deco_owned)에 칭호 한 줄을 넣을 뿐이다.
--
--   team153_me(event)                     회원    내 신청 · 대표선수 여부 · 팀 숫자 · 준비물 체크 · 명단 숨김.
--                                                 처음 열 때 휴대폰 번호 + 생년월일이 같은 신청을 내 계정에 잇고,
--                                                 입금 확인된 대표선수면 카드 칭호 title_team153(「153 대표선수」)을 넣는다.
--   team153_roster(event)                 회원    입금 확인 · 앱 연결된 대표선수 — 닉네임 · 사진 · 부문만(번호 · 몸무게 · 지점 없음 · 숨긴 사람 빼고)
--   team153_check_set(event, item, state, note)
--                                         회원    준비물 체크(have 있어요 · market 153에 맡기기(체육관 도매가 그대로) · buy 따로 사기 ·
--                                                 skip 복싱화 대신 운동화 · 비우면 지움) + 사이즈 메모 40자 — 신청한 회원만
--                                                 (14:08 대표님: 낭심 · 가슴 보호대는 체육관 공용 · 새로 준비할 건 유니폼 · 153은 용품으로 남기지 않음)
--   team153_pref_set(event, hide)         회원    대표선수단 명단 · TV 에서 내 이름 숨기기
--   team153_admin_list(event)             운영진  신청마다 앱 연결 상태 · 같은 번호 앱 계정 후보(범위 = 굿즈 · 대회와 같은 _goods_staff_scope)
--   team153_admin_link(entry, user)       운영진  잇기 · 끊기(같은 휴대폰 번호 계정만) — 입금 확인된 신청이면 칭호 · 알림
--   team153_admin_autolink(event)         운영진  같은 번호 앱 계정이 하나뿐인 신청을 한 번에 잇고, 입금 확인된 대표선수에게 칭호를 넣는다
--   board_team153(branch, ids, key)       TV      오늘 이 지점에 온 사람 가운데 대표선수(board_card_deco 와 같은 기준 · TV 열쇠) + 대회 날
--
--   스위치: app_settings 'team153' = {"on": true, "event": "nokonowin", "show_until": "2027-01-31"}
--           on 이 false 이거나 show_until 이 지나면 회원 화면 · 홈 카드 · TV 띠가 모두 꺼진다(DB 값만 바꾸면 됨).

insert into public.app_settings (key, value, updated_at)
values ('team153', '{"on": true, "event": "nokonowin", "show_until": "2027-01-31"}'::jsonb, now())
on conflict (key) do nothing;

-- ── 준비물 체크 · 명단 숨김 ─────────────────────────────────────────────────────────────
create table if not exists public.team153_checks (
  user_id    uuid not null references auth.users(id) on delete cascade,
  event      text not null references public.event_entry_events(slug) on delete cascade,
  item       text not null check (item ~ '^[a-z0-9_]{2,24}$'),
  state      text not null check (state in ('have', 'market', 'buy', 'skip')),
  note       text check (note is null or char_length(note) <= 40),
  updated_at timestamptz not null default now(),
  primary key (user_id, event, item)
);
alter table public.team153_checks enable row level security;
revoke all on public.team153_checks from anon, authenticated;

create table if not exists public.team153_prefs (
  user_id     uuid not null references auth.users(id) on delete cascade,
  event       text not null references public.event_entry_events(slug) on delete cascade,
  hide_public boolean not null default false,
  updated_at  timestamptz not null default now(),
  primary key (user_id, event)
);
alter table public.team153_prefs enable row level security;
revoke all on public.team153_prefs from anon, authenticated;

-- ── 안쪽 도움 함수 ───────────────────────────────────────────────────────────────────────
-- profiles.birth_date 는 글자(YYYY-MM-DD 1,539 · YYYYMMDD 13 · 빈칸 2,065 — 12/10 운영 DB) → 날짜. 못 읽으면 null
create or replace function public._team153_birth(p text)
returns date
language plpgsql
stable
set search_path to 'public', 'pg_temp'
as $$
begin
  if p ~ '^\d{4}-\d{2}-\d{2}$' then
    return p::date;
  end if;
  if p ~ '^\d{8}$' then
    return to_date(p, 'YYYYMMDD');
  end if;
  return null;
exception when others then
  return null;
end $$;

create or replace function public._team153_cfg()
returns jsonb
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select coalesce((select s.value from public.app_settings s where s.key = 'team153'), '{}'::jsonb)
$$;

-- 켜져 있고 보여 줄 날이 안 지났나(한국 날짜)
create or replace function public._team153_live(p_cfg jsonb)
returns boolean
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  select coalesce(p_cfg ->> 'on', 'false') = 'true'
     and case when coalesce(p_cfg ->> 'show_until', '') ~ '^\d{4}-\d{2}-\d{2}$'
              then (now() at time zone 'Asia/Seoul')::date <= (p_cfg ->> 'show_until')::date
              else true end
$$;

create or replace function public._team153_slug(p_event text, p_cfg jsonb)
returns text
language sql
immutable
as $$
  select coalesce(nullif(btrim(coalesce(p_event, '')), ''), nullif(p_cfg ->> 'event', ''), 'nokonowin')
$$;

-- 칭호 「153 대표선수」 넣기 — 처음 넣을 때만 알림(밤 10시 ~ 아침 7시는 휴대폰 알림 없이 알림함에만 · 리뷰 미션과 같은 방식)
create or replace function public._team153_grant(p_uid uuid)
returns boolean
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_n int := 0;
  v_h int := extract(hour from now() at time zone 'Asia/Seoul')::int;
begin
  if p_uid is null then
    return false;
  end if;
  insert into public.card_deco_owned (user_id, item_id, source)
  values (p_uid, 'title_team153', 'team153')
  on conflict (user_id, item_id) do nothing;
  get diagnostics v_n = row_count;
  if v_n > 0 then
    begin
      insert into public.notifications (user_id, title, body, link, pushed_at)
      values (p_uid, '153 대표선수가 됐어요',
              '입금이 확인돼 카드 칭호 「153 대표선수」를 받았어요. 대표선수단에서 대회 준비를 시작해요',
              '/team', case when v_h >= 22 or v_h < 7 then now() end);
    exception when others then
      null;
    end;
  end if;
  return v_n > 0;
end $$;

-- ── 회원 ────────────────────────────────────────────────────────────────────────────────
create or replace function public.team153_me(p_event text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid     uuid := auth.uid();
  v_cfg     jsonb := public._team153_cfg();
  v_slug    text;
  v_ev      public.event_entry_events%rowtype;
  v_phone   text;
  v_bdate   text;
  v_staff   boolean := false;
  v_birth   date;
  v_e       public.event_entries%rowtype;
  v_found   boolean := false;
  v_linked  boolean := false;
  v_grant   boolean := false;
  v_paid    int := 0;
  v_applied int := 0;
  v_lpaid   int := 0;
  v_checks  jsonb := '{}'::jsonb;
  v_hide    boolean := false;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'LOGIN');
  end if;
  v_slug := public._team153_slug(p_event, v_cfg);
  select * into v_ev from public.event_entry_events ev where ev.slug = v_slug;
  if not found or not public._team153_live(v_cfg) then
    return jsonb_build_object('ok', true, 'on', false);
  end if;

  select regexp_replace(coalesce(p.phone_number, ''), '\D', '', 'g'), p.birth_date, coalesce(p.is_staff, false)
    into v_phone, v_bdate, v_staff
    from public.profiles p
   where p.user_id = v_uid and p.merged_into is null
   limit 1;
  v_staff := coalesce(v_staff, false)
          or public.has_role(v_uid, 'super_admin') or public.has_role(v_uid, 'admin')
          or public.has_role(v_uid, 'branch_manager') or public.has_role(v_uid, 'coach');

  select * into v_e
    from public.event_entries e
   where e.event = v_slug and e.user_id = v_uid and e.status <> 'canceled'
   order by (e.status = 'paid') desc, e.created_at desc
   limit 1;
  v_found := found;

  -- 링크로 신청한 회원 — 휴대폰 번호와 생년월일이 둘 다 같은 신청 하나를 내 계정에 잇는다(번호만 같으면 운영진이 잇는다)
  if not v_found then
    v_birth := public._team153_birth(v_bdate);
    if coalesce(v_phone, '') ~ '^01[016789][0-9]{7,8}$' and v_birth is not null then
      select * into v_e
        from public.event_entries e
       where e.event = v_slug and e.user_id is null and e.status <> 'canceled'
         and e.phone = v_phone and e.birth_date = v_birth
       order by (e.status = 'paid') desc, e.created_at desc
       limit 1;
      v_found := found;
      if v_found then
        update public.event_entries set user_id = v_uid, updated_at = now() where id = v_e.id and user_id is null;
        v_linked := found;
        v_e.user_id := v_uid;
      end if;
    end if;
  end if;

  if v_found and v_e.status = 'paid' then
    v_grant := public._team153_grant(v_uid);
  end if;

  select count(*) filter (where e.status = 'paid'),
         count(*) filter (where e.status = 'applied'),
         count(*) filter (where e.status = 'paid' and e.user_id is not null)
    into v_paid, v_applied, v_lpaid
    from public.event_entries e
   where e.event = v_slug and e.status <> 'canceled';

  if v_found then
    select coalesce(jsonb_object_agg(c.item, jsonb_build_object('s', c.state, 'n', c.note)), '{}'::jsonb) into v_checks
      from public.team153_checks c
     where c.user_id = v_uid and c.event = v_slug;
  end if;
  select coalesce(f.hide_public, false) into v_hide from public.team153_prefs f where f.user_id = v_uid and f.event = v_slug;

  return jsonb_build_object(
    'ok', true,
    'on', true,
    'show_until', case when coalesce(v_cfg ->> 'show_until', '') ~ '^\d{4}-\d{2}-\d{2}$' then v_cfg ->> 'show_until' end,
    'event', jsonb_build_object(
      'slug', v_ev.slug, 'title', v_ev.title, 'date', v_ev.event_date, 'venue', v_ev.venue,
      'closes_at', v_ev.closes_at,
      'open', v_ev.is_open and now() >= v_ev.opens_at and now() < v_ev.closes_at),
    'entry', case when v_found then jsonb_build_object(
      'no', v_e.entry_no, 'status', v_e.status, 'division', v_e.division, 'wish_class', v_e.wish_class,
      'weight_kg', v_e.weight_kg, 'gender', v_e.gender, 'paid_at', v_e.paid_at, 'linked_now', v_linked) end,
    'team', jsonb_build_object('paid', v_paid, 'applied', v_applied, 'linked', v_lpaid),
    'checks', v_checks,
    'hide', coalesce(v_hide, false),
    'title_now', v_grant,
    'staff', v_staff);
end $$;

create or replace function public.team153_roster(p_event text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid      uuid := auth.uid();
  v_cfg      jsonb := public._team153_cfg();
  v_slug     text := public._team153_slug(p_event, v_cfg);
  v_ok       boolean := false;
  v_staff    boolean := false;
  v_list     jsonb;
  v_unlinked int := 0;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'LOGIN');
  end if;
  if not public._team153_live(v_cfg) then
    return jsonb_build_object('ok', true, 'on', false, 'reps', '[]'::jsonb, 'unlinked', 0);
  end if;
  v_staff := public.has_role(v_uid, 'super_admin') or public.has_role(v_uid, 'admin')
          or exists (select 1 from public.profiles p where p.user_id = v_uid and coalesce(p.is_staff, false));
  v_ok := v_staff or exists (select 1 from public.profiles p
                               where p.user_id = v_uid and p.merged_into is null and coalesce(p.is_approved, false));
  if not v_ok then
    return jsonb_build_object('ok', false, 'error', 'FORBIDDEN');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'user_id', x.user_id, 'name', x.name, 'avatar_url', x.avatar_url, 'division', x.division,
           'me', x.user_id = v_uid, 'hidden', x.hidden)
         order by x.paid_at nulls last, x.name), '[]'::jsonb)
    into v_list
    from (
      select distinct on (e.user_id)
             e.user_id,
             coalesce(nullif(btrim(p.nickname), ''), nullif(btrim(p.name), ''), '복서') as name,
             p.avatar_url,
             e.division,
             e.paid_at,
             coalesce(f.hide_public, false) as hidden
        from public.event_entries e
        join public.profiles p on p.user_id = e.user_id and p.merged_into is null
        left join public.team153_prefs f on f.user_id = e.user_id and f.event = e.event
       where e.event = v_slug and e.status = 'paid' and e.user_id is not null
       order by e.user_id, e.paid_at desc nulls last
    ) x
   where not x.hidden or x.user_id = v_uid or v_staff;

  select count(*) into v_unlinked
    from public.event_entries e
   where e.event = v_slug and e.status = 'paid' and e.user_id is null;

  return jsonb_build_object('ok', true, 'on', true, 'reps', v_list, 'unlinked', v_unlinked);
end $$;

create or replace function public.team153_check_set(p_event text, p_item text, p_state text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid    uuid := auth.uid();
  v_cfg    jsonb := public._team153_cfg();
  v_slug   text := public._team153_slug(p_event, v_cfg);
  v_item   text := lower(btrim(coalesce(p_item, '')));
  v_state  text := nullif(lower(btrim(coalesce(p_state, ''))), '');
  -- 사이즈 메모: 보이지 않는 글자를 빼고 40자까지(빈칸이면 없음)
  v_note   text := nullif(left(btrim(regexp_replace(coalesce(p_note, ''), '[[:cntrl:]]', ' ', 'g')), 40), '');
  v_checks jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'LOGIN');
  end if;
  if not public._team153_live(v_cfg) then
    return jsonb_build_object('ok', false, 'error', 'OFF');
  end if;
  if v_item not in ('mouthguard', 'groin', 'headgear', 'handwrap', 'shoes', 'chest', 'idcard', 'uniform') then
    return jsonb_build_object('ok', false, 'error', 'BAD_ITEM');
  end if;
  if v_state is not null and v_state not in ('have', 'market', 'buy', 'skip') then
    return jsonb_build_object('ok', false, 'error', 'BAD_STATE');
  end if;
  if not exists (select 1 from public.event_entries e
                  where e.event = v_slug and e.user_id = v_uid and e.status <> 'canceled') then
    return jsonb_build_object('ok', false, 'error', 'NO_ENTRY');
  end if;

  if v_state is null then
    delete from public.team153_checks where user_id = v_uid and event = v_slug and item = v_item;
  else
    insert into public.team153_checks (user_id, event, item, state, note, updated_at)
    values (v_uid, v_slug, v_item, v_state, v_note, now())
    on conflict (user_id, event, item) do update set state = excluded.state, note = excluded.note, updated_at = now();
  end if;

  select coalesce(jsonb_object_agg(c.item, jsonb_build_object('s', c.state, 'n', c.note)), '{}'::jsonb) into v_checks
    from public.team153_checks c
   where c.user_id = v_uid and c.event = v_slug;
  return jsonb_build_object('ok', true, 'checks', v_checks);
end $$;

create or replace function public.team153_pref_set(p_event text, p_hide boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid  uuid := auth.uid();
  v_cfg  jsonb := public._team153_cfg();
  v_slug text := public._team153_slug(p_event, v_cfg);
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'LOGIN');
  end if;
  if not exists (select 1 from public.event_entry_events ev where ev.slug = v_slug) then
    return jsonb_build_object('ok', false, 'error', 'NOT_FOUND');
  end if;
  insert into public.team153_prefs (user_id, event, hide_public, updated_at)
  values (v_uid, v_slug, coalesce(p_hide, false), now())
  on conflict (user_id, event) do update set hide_public = excluded.hide_public, updated_at = now();
  return jsonb_build_object('ok', true, 'hide', coalesce(p_hide, false));
end $$;

-- ── 운영진 ──────────────────────────────────────────────────────────────────────────────
create or replace function public.team153_admin_list(p_event text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_scope text := public._goods_staff_scope();
  v_cfg   jsonb := public._team153_cfg();
  v_slug  text := public._team153_slug(p_event, v_cfg);
  v_rows  jsonb;
begin
  with ent as (
    select e.*
      from public.event_entries e
     where e.event = v_slug and e.status <> 'canceled'
       and (v_scope = '*' or e.branch_name = v_scope)
  ), cand as (
    select ent.id,
           count(p.user_id)::int as n,
           (array_agg(p.user_id order by p.created_at) filter (where p.user_id is not null))[1] as cand_id,
           (array_agg(coalesce(nullif(btrim(p.nickname), ''), p.name) order by p.created_at)
              filter (where p.user_id is not null))[1] as cand_name,
           (array_agg(p.branch_name order by p.created_at) filter (where p.user_id is not null))[1] as cand_branch,
           coalesce(bool_or(public._team153_birth(p.birth_date) = ent.birth_date), false) as birth_ok
      from ent
      left join public.profiles p
        on regexp_replace(coalesce(p.phone_number, ''), '\D', '', 'g') = ent.phone
       and p.merged_into is null
       and not coalesce(p.is_test_account, false)
     group by ent.id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', ent.id,
           'no', ent.entry_no,
           'name', ent.name,
           'phone', left(ent.phone, 3) || '-****-' || right(ent.phone, 4),
           'branch', ent.branch_name,
           'status', ent.status,
           'division', ent.division,
           'wish_class', ent.wish_class,
           'months', ent.boxing_months,
           'user_id', ent.user_id,
           'user_name', (select coalesce(nullif(btrim(p.nickname), ''), p.name)
                           from public.profiles p where p.user_id = ent.user_id limit 1),
           'cand_count', cand.n,
           'cand_id', case when cand.n = 1 then cand.cand_id end,
           'cand_name', case when cand.n = 1 then cand.cand_name end,
           'cand_branch', case when cand.n = 1 then cand.cand_branch end,
           'birth_ok', cand.birth_ok,
           -- 준비물 체크(153에 맡긴 것 · 사이즈 메모 — 운영진이 모아서 체육관 도매가로 주문)
           'checks', (select coalesce(jsonb_object_agg(c.item, jsonb_build_object('s', c.state, 'n', c.note)), '{}'::jsonb)
                        from public.team153_checks c
                       where ent.user_id is not null and c.user_id = ent.user_id and c.event = ent.event))
         order by (ent.status = 'paid') desc, ent.created_at), '[]'::jsonb)
    into v_rows
    from ent
    join cand on cand.id = ent.id;

  return jsonb_build_object('ok', true, 'scope', v_scope, 'entries', v_rows);
end $$;

create or replace function public.team153_admin_link(p_entry uuid, p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_scope text := public._goods_staff_scope();
  v_e     public.event_entries%rowtype;
  v_grant boolean := false;
begin
  select * into v_e from public.event_entries e where e.id = p_entry;
  if not found or v_e.status = 'canceled' then
    return jsonb_build_object('ok', false, 'error', 'NOT_FOUND');
  end if;
  if v_scope <> '*' and v_e.branch_name <> v_scope then
    return jsonb_build_object('ok', false, 'error', 'FORBIDDEN');
  end if;
  if p_user is null then
    update public.event_entries set user_id = null, updated_at = now() where id = p_entry;
    return jsonb_build_object('ok', true, 'linked', false);
  end if;
  if not exists (select 1 from public.profiles p
                  where p.user_id = p_user and p.merged_into is null
                    and regexp_replace(coalesce(p.phone_number, ''), '\D', '', 'g') = v_e.phone) then
    return jsonb_build_object('ok', false, 'error', 'PHONE_MISMATCH');
  end if;
  update public.event_entries set user_id = p_user, updated_at = now() where id = p_entry;
  if v_e.status = 'paid' then
    v_grant := public._team153_grant(p_user);
  end if;
  return jsonb_build_object('ok', true, 'linked', true, 'title_now', v_grant);
end $$;

create or replace function public.team153_admin_autolink(p_event text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_scope   text := public._goods_staff_scope();
  v_cfg     jsonb := public._team153_cfg();
  v_slug    text := public._team153_slug(p_event, v_cfg);
  v_linked  int := 0;
  v_titles  int := 0;
  r         record;
begin
  for r in
    select e.id, (array_agg(p.user_id))[1] as uid
      from public.event_entries e
      join public.profiles p
        on regexp_replace(coalesce(p.phone_number, ''), '\D', '', 'g') = e.phone
       and p.merged_into is null
       and not coalesce(p.is_test_account, false)
     where e.event = v_slug and e.status <> 'canceled' and e.user_id is null
       and (v_scope = '*' or e.branch_name = v_scope)
     group by e.id
    having count(*) = 1
  loop
    update public.event_entries set user_id = r.uid, updated_at = now() where id = r.id and user_id is null;
    if found then
      v_linked := v_linked + 1;
    end if;
  end loop;

  for r in
    select distinct e.user_id as uid
      from public.event_entries e
     where e.event = v_slug and e.status = 'paid' and e.user_id is not null
       and (v_scope = '*' or e.branch_name = v_scope)
  loop
    if public._team153_grant(r.uid) then
      v_titles := v_titles + 1;
    end if;
  end loop;

  return jsonb_build_object('ok', true, 'linked', v_linked, 'titles', v_titles);
end $$;

-- ── TV ──────────────────────────────────────────────────────────────────────────────────
create or replace function public.board_team153(p_branch text, p_user_ids uuid[], p_key text default null)
returns table (user_id uuid, event_date date)
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
#variable_conflict use_column
declare
  v_name  text := public._board_branch_ok(p_branch, p_key);
  v_cfg   jsonb := public._team153_cfg();
  v_slug  text := public._team153_slug(null, v_cfg);
  v_start timestamptz := ((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
begin
  if v_name is null or not public._team153_live(v_cfg) then
    return;
  end if;
  return query
    select distinct e.user_id, ev.event_date
      from public.event_entries e
      join public.event_entry_events ev on ev.slug = e.event
     where e.event = v_slug
       and e.status = 'paid'
       and e.user_id = any ((coalesce(p_user_ids, '{}'::uuid[]))[1:300])
       and not exists (select 1 from public.team153_prefs f
                        where f.user_id = e.user_id and f.event = e.event and f.hide_public)
       and (exists (select 1 from public.attendance_logs a
                     where a.user_id = e.user_id and a.branch_name = v_name and a.checked_in_at >= v_start)
            or exists (select 1 from public.activity_sessions s
                        where s.user_id = e.user_id and s.branch_name = v_name
                          and s.status = 'active' and s.ended_at is null));
end $$;

-- ── 권한 ────────────────────────────────────────────────────────────────────────────────
revoke all on function public._team153_birth(text) from public, anon, authenticated;
revoke all on function public._team153_cfg() from public, anon, authenticated;
revoke all on function public._team153_live(jsonb) from public, anon, authenticated;
revoke all on function public._team153_slug(text, jsonb) from public, anon, authenticated;
revoke all on function public._team153_grant(uuid) from public, anon, authenticated;

revoke all on function public.team153_me(text) from public, anon;
revoke all on function public.team153_roster(text) from public, anon;
revoke all on function public.team153_check_set(text, text, text, text) from public, anon;
revoke all on function public.team153_pref_set(text, boolean) from public, anon;
revoke all on function public.team153_admin_list(text) from public, anon;
revoke all on function public.team153_admin_link(uuid, uuid) from public, anon;
revoke all on function public.team153_admin_autolink(text) from public, anon;
revoke all on function public.board_team153(text, uuid[], text) from public;

grant execute on function public.team153_me(text) to authenticated;
grant execute on function public.team153_roster(text) to authenticated;
grant execute on function public.team153_check_set(text, text, text, text) to authenticated;
grant execute on function public.team153_pref_set(text, boolean) to authenticated;
grant execute on function public.team153_admin_list(text) to authenticated;
grant execute on function public.team153_admin_link(uuid, uuid) to authenticated;
grant execute on function public.team153_admin_autolink(text) to authenticated;
grant execute on function public.board_team153(text, uuid[], text) to anon, authenticated;

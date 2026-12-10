-- 153 대표선수단 2차 1단계 — 성장 여정(나의 목표 셋 · 출발선 마음 체크) · 코치님 기술
-- (2026-12-10 16:36 대표님 「1단계진행하자」 · Claude Docs 「153 대표선수 성장 설계서」 · 문서 86)
--
--   「결과가 아니라 마음과 복싱 실력의 성장」 — 대회 전 출발선을 남겨 두고 대회 뒤 같은 칸과 나란히 본다(3단계).
--   새 표 2 · 새 함수만. 기존 표 · 함수의 동작은 바꾸지 않는다(미리보기 단계 규칙).
--
--   team153_journey_me(event)                       회원    나의 목표 셋 · 출발선 마음 체크(신청한 회원만 쓴다)
--   team153_goals_set(event, goals[])               회원    과정 목표 0~3개 · 하나 30자 · 보이지 않는 글자 빼기 · 같은 목표 한 번
--   team153_baseline_set(event, conf, worry)        회원    출발선 마음 체크 — 자신감 · 걱정 1~5. 처음 쓴 때는 남기고, 대회 날 전까지 고칠 수 있다
--   team153_techs(event)                            회원    코치님 기술 — 켜진 것(대표님 확인) + 내가 쓴 것. 대표님 · 관리자는 전부
--   team153_tech_save(event, id, title, why, drill, check)
--                                                   운영진  코치님 기술 쓰기 · 고치기(내 것만 · 대표님 · 관리자는 모두). 한 사람 다섯 개까지.
--                                                           코치님이 쓰거나 고치면 「확인 대기」 → 대표님 · 관리자에게 알림. 대표님 · 관리자가 쓰면 바로 켜진다
--   team153_tech_set(id, status)                    대표님 · 관리자  켜기(live) · 숨기기(hidden) · 확인 대기로(draft) — 켜지면 쓴 코치님께 알림
--   team153_tech_delete(id)                         운영진  켜지지 않은 내 기술 지우기(대표님 · 관리자는 모두)
--
--   알림은 _team153_grant 와 같은 방식(밤 10시 ~ 아침 7시는 휴대폰 알림 없이 알림함에만).

-- ── 성장 여정 ──────────────────────────────────────────────────────────────────────────
create table if not exists public.team153_journey (
  user_id      uuid not null references auth.users(id) on delete cascade,
  event        text not null references public.event_entry_events(slug) on delete cascade,
  goals        text[] not null default '{}' check (cardinality(goals) <= 3),
  base_conf    smallint check (base_conf between 1 and 5),
  base_worry   smallint check (base_worry between 1 and 5),
  base_at      timestamptz,
  base_updated timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (user_id, event)
);
alter table public.team153_journey enable row level security;
revoke all on public.team153_journey from anon, authenticated;

-- ── 코치님 기술 ────────────────────────────────────────────────────────────────────────
create table if not exists public.team153_coach_techs (
  id          uuid primary key default gen_random_uuid(),
  event       text not null references public.event_entry_events(slug) on delete cascade,
  author      uuid not null references auth.users(id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 30),
  why         text not null check (char_length(why) between 1 and 120),
  drill       text not null check (char_length(drill) between 1 and 160),
  check_text  text check (check_text is null or char_length(check_text) <= 120),
  status      text not null default 'draft' check (status in ('draft', 'live', 'hidden')),
  approved_by uuid,
  approved_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists team153_coach_techs_event on public.team153_coach_techs (event, status, created_at);
alter table public.team153_coach_techs enable row level security;
revoke all on public.team153_coach_techs from anon, authenticated;

-- ── 안쪽 도움 함수 ───────────────────────────────────────────────────────────────────────
-- 글 다듬기: 보이지 않는 글자를 띄어쓰기로 · 앞뒤 빈칸 빼기 · n 자까지(빈칸이면 null)
create or replace function public._team153_clean(p text, n int)
returns text
language sql
immutable
set search_path to 'public', 'pg_temp'
as $$
  select nullif(left(btrim(regexp_replace(coalesce(p, ''), '[[:cntrl:]]', ' ', 'g')), n), '')
$$;

create or replace function public._team153_is_admin(p_uid uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select p_uid is not null and (public.has_role(p_uid, 'super_admin') or public.has_role(p_uid, 'admin'))
$$;

-- 코치진: 대표님 · 관리자 · 운영진 표시(is_staff) · 지점장 · 코치
create or replace function public._team153_is_staff(p_uid uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select p_uid is not null and (
         public._team153_is_admin(p_uid)
      or public.has_role(p_uid, 'branch_manager')
      or public.has_role(p_uid, 'coach')
      or exists (select 1 from public.profiles p where p.user_id = p_uid and coalesce(p.is_staff, false)))
$$;

-- 알림 한 줄(밤 10시 ~ 아침 7시는 휴대폰 알림 없이 알림함에만) — 실패해도 본 일은 막지 않는다
create or replace function public._team153_notify(p_uid uuid, p_title text, p_body text, p_link text)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_h int := extract(hour from now() at time zone 'Asia/Seoul')::int;
begin
  if p_uid is null then
    return;
  end if;
  insert into public.notifications (user_id, title, body, link, pushed_at)
  values (p_uid, p_title, p_body, p_link, case when v_h >= 22 or v_h < 7 then now() end);
exception when others then
  null;
end $$;

-- 코치님 기술 한 줄 → 화면용
create or replace function public._team153_tech_json(t public.team153_coach_techs, p_uid uuid)
returns jsonb
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select jsonb_build_object(
    'id', t.id, 'title', t.title, 'why', t.why, 'drill', t.drill, 'check', t.check_text,
    'status', t.status, 'mine', t.author = p_uid, 'updated_at', t.updated_at,
    'author_name', coalesce((select coalesce(nullif(btrim(p.nickname), ''), nullif(btrim(p.name), ''))
                               from public.profiles p where p.user_id = t.author and p.merged_into is null
                              order by p.created_at limit 1), '코치님'),
    'author_avatar', (select p.avatar_url from public.profiles p
                       where p.user_id = t.author and p.merged_into is null order by p.created_at limit 1))
$$;

-- ── 회원: 성장 여정 ─────────────────────────────────────────────────────────────────────
create or replace function public.team153_journey_me(p_event text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid   uuid := auth.uid();
  v_cfg   jsonb := public._team153_cfg();
  v_slug  text := public._team153_slug(p_event, v_cfg);
  v_entry boolean := false;
  v_date  date;
  v_j     public.team153_journey;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'LOGIN');
  end if;
  if not public._team153_live(v_cfg) then
    return jsonb_build_object('ok', true, 'on', false);
  end if;
  select ev.event_date into v_date from public.event_entry_events ev where ev.slug = v_slug;
  v_entry := exists (select 1 from public.event_entries e
                      where e.event = v_slug and e.user_id = v_uid and e.status <> 'canceled');
  select * into v_j from public.team153_journey j where j.user_id = v_uid and j.event = v_slug;
  return jsonb_build_object(
    'ok', true, 'on', true, 'can_edit', v_entry,
    'open', v_date is null or (now() at time zone 'Asia/Seoul')::date < v_date,
    'goals', to_jsonb(coalesce(v_j.goals, '{}'::text[])),
    'baseline', case when v_j.base_conf is null then null
                     else jsonb_build_object('conf', v_j.base_conf, 'worry', v_j.base_worry,
                                             'at', v_j.base_at, 'updated', v_j.base_updated) end);
end $$;

create or replace function public.team153_goals_set(p_event text, p_goals text[])
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid   uuid := auth.uid();
  v_cfg   jsonb := public._team153_cfg();
  v_slug  text := public._team153_slug(p_event, v_cfg);
  v_goals text[];
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'LOGIN');
  end if;
  if not public._team153_live(v_cfg) then
    return jsonb_build_object('ok', false, 'error', 'OFF');
  end if;
  if not exists (select 1 from public.event_entries e
                  where e.event = v_slug and e.user_id = v_uid and e.status <> 'canceled') then
    return jsonb_build_object('ok', false, 'error', 'NO_ENTRY');
  end if;
  -- 다듬고 · 빈칸 빼고 · 같은 목표는 한 번(처음 적은 순서대로)
  select coalesce(array_agg(g order by o), '{}'::text[]) into v_goals
    from (
      select distinct on (g) g, o
        from (select public._team153_clean(x, 30) as g, o
                from unnest(coalesce(p_goals, '{}'::text[])) with ordinality as u(x, o)) s
       where g is not null
       order by g, o
    ) d;
  if cardinality(v_goals) > 3 then
    return jsonb_build_object('ok', false, 'error', 'BAD_GOALS');
  end if;
  insert into public.team153_journey (user_id, event, goals, updated_at)
  values (v_uid, v_slug, v_goals, now())
  on conflict (user_id, event) do update set goals = excluded.goals, updated_at = now();
  return jsonb_build_object('ok', true, 'goals', to_jsonb(v_goals));
end $$;

create or replace function public.team153_baseline_set(p_event text, p_conf int, p_worry int)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid  uuid := auth.uid();
  v_cfg  jsonb := public._team153_cfg();
  v_slug text := public._team153_slug(p_event, v_cfg);
  v_date date;
  v_j    public.team153_journey;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'LOGIN');
  end if;
  if not public._team153_live(v_cfg) then
    return jsonb_build_object('ok', false, 'error', 'OFF');
  end if;
  if p_conf is null or p_worry is null or p_conf not between 1 and 5 or p_worry not between 1 and 5 then
    return jsonb_build_object('ok', false, 'error', 'BAD_VALUE');
  end if;
  if not exists (select 1 from public.event_entries e
                  where e.event = v_slug and e.user_id = v_uid and e.status <> 'canceled') then
    return jsonb_build_object('ok', false, 'error', 'NO_ENTRY');
  end if;
  -- 출발선은 대회 날 전까지만(대회 뒤 마음 체크는 3단계 돌아보기에서 따로)
  select ev.event_date into v_date from public.event_entry_events ev where ev.slug = v_slug;
  if v_date is not null and (now() at time zone 'Asia/Seoul')::date >= v_date then
    return jsonb_build_object('ok', false, 'error', 'CLOSED');
  end if;
  insert into public.team153_journey (user_id, event, base_conf, base_worry, base_at, base_updated, updated_at)
  values (v_uid, v_slug, p_conf, p_worry, now(), now(), now())
  on conflict (user_id, event) do update
     set base_conf = excluded.base_conf, base_worry = excluded.base_worry,
         base_at = coalesce(public.team153_journey.base_at, excluded.base_at),
         base_updated = now(), updated_at = now()
  returning * into v_j;
  return jsonb_build_object('ok', true, 'baseline',
    jsonb_build_object('conf', v_j.base_conf, 'worry', v_j.base_worry, 'at', v_j.base_at, 'updated', v_j.base_updated));
end $$;

-- ── 회원 · 운영진: 코치님 기술 ──────────────────────────────────────────────────────────
create or replace function public.team153_techs(p_event text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid   uuid := auth.uid();
  v_cfg   jsonb := public._team153_cfg();
  v_slug  text := public._team153_slug(p_event, v_cfg);
  v_admin boolean;
  v_staff boolean;
  v_list  jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'LOGIN');
  end if;
  if not public._team153_live(v_cfg) then
    return jsonb_build_object('ok', true, 'on', false, 'techs', '[]'::jsonb);
  end if;
  v_admin := public._team153_is_admin(v_uid);
  v_staff := public._team153_is_staff(v_uid);
  -- 명단(team153_roster)과 같은 기준 — 코치진이거나 승인된 회원
  if not v_staff and not exists (select 1 from public.profiles p
                                  where p.user_id = v_uid and p.merged_into is null and coalesce(p.is_approved, false)) then
    return jsonb_build_object('ok', false, 'error', 'FORBIDDEN');
  end if;

  select coalesce(jsonb_agg(public._team153_tech_json(t, v_uid)
                            order by (t.status = 'live') desc, t.approved_at nulls last, t.created_at), '[]'::jsonb)
    into v_list
    from public.team153_coach_techs t
   where t.event = v_slug
     and (t.status = 'live' or t.author = v_uid or v_admin);

  return jsonb_build_object('ok', true, 'on', true, 'can_write', v_staff, 'can_approve', v_admin, 'techs', v_list);
end $$;

create or replace function public.team153_tech_save(
  p_event text,
  p_id    uuid,
  p_title text,
  p_why   text,
  p_drill text,
  p_check text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid   uuid := auth.uid();
  v_cfg   jsonb := public._team153_cfg();
  v_slug  text := public._team153_slug(p_event, v_cfg);
  v_admin boolean;
  v_title text := public._team153_clean(p_title, 30);
  v_why   text := public._team153_clean(p_why, 120);
  v_drill text := public._team153_clean(p_drill, 160);
  v_check text := public._team153_clean(p_check, 120);
  v_row   public.team153_coach_techs;
  v_name  text;
  r       record;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'LOGIN');
  end if;
  if not public._team153_is_staff(v_uid) then
    return jsonb_build_object('ok', false, 'error', 'FORBIDDEN');
  end if;
  if not public._team153_live(v_cfg) then
    return jsonb_build_object('ok', false, 'error', 'OFF');
  end if;
  if v_title is null or v_why is null or v_drill is null then
    return jsonb_build_object('ok', false, 'error', 'EMPTY');
  end if;
  v_admin := public._team153_is_admin(v_uid);

  if p_id is null then
    if (select count(*) from public.team153_coach_techs t where t.event = v_slug and t.author = v_uid) >= 5 then
      return jsonb_build_object('ok', false, 'error', 'LIMIT');
    end if;
    insert into public.team153_coach_techs (event, author, title, why, drill, check_text, status, approved_by, approved_at)
    values (v_slug, v_uid, v_title, v_why, v_drill, v_check,
            case when v_admin then 'live' else 'draft' end,
            case when v_admin then v_uid end, case when v_admin then now() end)
    returning * into v_row;
  else
    update public.team153_coach_techs t
       set title = v_title, why = v_why, drill = v_drill, check_text = v_check,
           status = case when v_admin then t.status else 'draft' end,
           approved_by = case when v_admin then t.approved_by end,
           approved_at = case when v_admin then t.approved_at end,
           updated_at = now()
     where t.id = p_id and t.event = v_slug and (t.author = v_uid or v_admin)
    returning * into v_row;
    if v_row.id is null then
      return jsonb_build_object('ok', false, 'error', 'NOT_FOUND');
    end if;
  end if;

  -- 코치님이 쓰거나 고치면 대표님 · 관리자에게 확인 요청(본인 빼고)
  if not v_admin then
    v_name := coalesce((select coalesce(nullif(btrim(p.nickname), ''), nullif(btrim(p.name), ''))
                          from public.profiles p where p.user_id = v_uid and p.merged_into is null
                         order by p.created_at limit 1), '코치님');
    for r in
      select distinct ur.user_id as uid
        from public.user_roles ur
       where ur.role::text in ('super_admin', 'admin') and ur.user_id <> v_uid
    loop
      perform public._team153_notify(r.uid, '코치님 기술 확인 요청',
        v_name || ' 코치님이 「' || v_title || '」을 올렸어요. 대표선수단 운영 탭에서 켜면 대표선수 모두에게 보여요',
        '/team?tab=staff');
    end loop;
  end if;

  return jsonb_build_object('ok', true, 'tech', public._team153_tech_json(v_row, v_uid));
end $$;

create or replace function public.team153_tech_set(p_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid    uuid := auth.uid();
  v_status text := lower(btrim(coalesce(p_status, '')));
  v_before text;
  v_row    public.team153_coach_techs;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'LOGIN');
  end if;
  if not public._team153_is_admin(v_uid) then
    return jsonb_build_object('ok', false, 'error', 'FORBIDDEN');
  end if;
  if v_status not in ('draft', 'live', 'hidden') then
    return jsonb_build_object('ok', false, 'error', 'BAD_STATUS');
  end if;
  select t.status into v_before from public.team153_coach_techs t where t.id = p_id for update;
  if v_before is null then
    return jsonb_build_object('ok', false, 'error', 'NOT_FOUND');
  end if;
  update public.team153_coach_techs t
     set status = v_status,
         approved_by = case when v_status = 'live' then v_uid else t.approved_by end,
         approved_at = case when v_status = 'live' then now() else t.approved_at end,
         updated_at = now()
   where t.id = p_id
  returning * into v_row;
  -- 처음 켜지면 쓴 코치님께(본인이 켠 건 빼고)
  if v_status = 'live' and v_before <> 'live' and v_row.author <> v_uid then
    perform public._team153_notify(v_row.author, '코치님 기술이 올라갔어요',
      '「' || v_row.title || '」을 대표선수 모두가 대표선수단 기술 탭에서 봐요', '/team?tab=skills');
  end if;
  return jsonb_build_object('ok', true, 'tech', public._team153_tech_json(v_row, v_uid));
end $$;

create or replace function public.team153_tech_delete(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid   uuid := auth.uid();
  v_admin boolean;
  v_n     int := 0;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'LOGIN');
  end if;
  v_admin := public._team153_is_admin(v_uid);
  delete from public.team153_coach_techs t
   where t.id = p_id and (v_admin or (t.author = v_uid and t.status <> 'live'));
  get diagnostics v_n = row_count;
  if v_n = 0 then
    return jsonb_build_object('ok', false, 'error', 'NOT_FOUND');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ── 권한 ────────────────────────────────────────────────────────────────────────────────
revoke all on function public._team153_clean(text, int) from public, anon, authenticated;
revoke all on function public._team153_is_admin(uuid) from public, anon, authenticated;
revoke all on function public._team153_is_staff(uuid) from public, anon, authenticated;
revoke all on function public._team153_notify(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public._team153_tech_json(public.team153_coach_techs, uuid) from public, anon, authenticated;

revoke all on function public.team153_journey_me(text) from public, anon;
revoke all on function public.team153_goals_set(text, text[]) from public, anon;
revoke all on function public.team153_baseline_set(text, int, int) from public, anon;
revoke all on function public.team153_techs(text) from public, anon;
revoke all on function public.team153_tech_save(text, uuid, text, text, text, text) from public, anon;
revoke all on function public.team153_tech_set(uuid, text) from public, anon;
revoke all on function public.team153_tech_delete(uuid) from public, anon;

grant execute on function public.team153_journey_me(text) to authenticated;
grant execute on function public.team153_goals_set(text, text[]) to authenticated;
grant execute on function public.team153_baseline_set(text, int, int) to authenticated;
grant execute on function public.team153_techs(text) to authenticated;
grant execute on function public.team153_tech_save(text, uuid, text, text, text, text) to authenticated;
grant execute on function public.team153_tech_set(uuid, text) to authenticated;
grant execute on function public.team153_tech_delete(uuid) to authenticated;

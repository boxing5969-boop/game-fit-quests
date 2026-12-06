-- 캐릭터 업그레이드 1단계 (2026-12-06 19:01 대표님 「추천대로 진행」 · 보고서 「마이복서153 캐릭터 기능 업그레이드」)
--   새 표 · 새 함수만 — 기존 함수 · 표는 손대지 않는다. 문서: docs/features/78-캐릭터-1단계.md
--
--   ① 코치 칭찬 선물 — coach_gifts · _coach_gift_keys() · _coach_gift_label() · _coach_gift_branch()
--        · coach_gift_today(p_branch) · coach_gift_send(p_member, p_item_key, p_note, p_branch)
--      지도진(_customize_free: 코치 · 지점장 · 관리자) 1명 하루 5번 · 회원 1명은 하루 1번(누구에게서든) · 오늘 그 지점에 온 회원만.
--      선물 = 살 수 없는 칭호 6개(서버 가격표 get_customization_price 에 없음) → user_owned_customizations('title') + 알림 1개.
--      키 목록은 앱 src/lib/coachGift.ts COACH_GIFT_KEYS · characterCustomizationData COACH_GIFT_TITLES 와 같아야 한다.
--   ② 스튜디오 열람 기록 — character_studio_views · log_character_studio_view(): 회원마다 하루 한 줄(열람 수)
--   ③ TV 아이 회원 — board_kids(p_branch, p_user_ids, p_key): 오늘 그 지점에 온 사람 가운데
--      미성년(_guardian_minor) 이거나 보호자가 연결된 회원 → TV 입장 화면이 사진 대신 캐릭터(board_people 과 같은 열쇠 · 같은 '오늘' 조건)
--
-- 되돌리기:
--   drop function if exists public.coach_gift_send(uuid, text, text, text), public.coach_gift_today(text),
--     public._coach_gift_branch(uuid, text), public._coach_gift_label(text), public._coach_gift_keys(),
--     public.log_character_studio_view(), public.board_kids(text, uuid[], text);
--   drop table if exists public.coach_gifts, public.character_studio_views;
--   (선물로 들어간 칭호를 지우려면: delete from user_owned_customizations where category = 'title' and item_key like 'gift\_%';)

-- ① 코치 칭찬 선물 ─────────────────────────────────────────────────────────────
create table if not exists public.coach_gifts (
  id          uuid primary key default gen_random_uuid(),
  coach_id    uuid not null references auth.users(id) on delete cascade,
  member_id   uuid not null references auth.users(id) on delete cascade,
  category    text not null default 'title',
  item_key    text not null,
  note        text,
  branch_name text,
  kst_date    date not null default ((now() at time zone 'Asia/Seoul')::date),
  created_at  timestamptz not null default now()
);
create index if not exists coach_gifts_coach_day on public.coach_gifts (coach_id, kst_date);
create index if not exists coach_gifts_member_day on public.coach_gifts (member_id, kst_date);
alter table public.coach_gifts enable row level security;
drop policy if exists coach_gifts_read_own on public.coach_gifts;
create policy coach_gifts_read_own on public.coach_gifts for select to authenticated
  using (member_id = auth.uid() or coach_id = auth.uid());
revoke all on public.coach_gifts from anon;
revoke insert, update, delete on public.coach_gifts from authenticated;
grant select on public.coach_gifts to authenticated;

create or replace function public._coach_gift_keys()
returns text[]
language sql
immutable
set search_path = public
as $$
  select array['gift_mvp', 'gift_coach_pick', 'gift_steady', 'gift_form', 'gift_grit', 'gift_rocket']::text[]
$$;

create or replace function public._coach_gift_label(p_key text)
returns text
language sql
immutable
set search_path = public
as $$
  select case p_key
    when 'gift_mvp'        then '오늘의 MVP'
    when 'gift_coach_pick' then '코치 픽'
    when 'gift_steady'     then '꾸준함 챔피언'
    when 'gift_form'       then '자세 마스터'
    when 'gift_grit'       then '투지 만점'
    when 'gift_rocket'     then '성장 로켓'
  end
$$;

-- 지점: 전체관리자 · 관리자는 고른 지점(p_branch), 그 밖 지도진은 자기 지점(profiles.branch_name)
create or replace function public._coach_gift_branch(p_uid uuid, p_branch text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when exists (select 1 from public.user_roles r where r.user_id = p_uid and r.role in ('admin', 'super_admin'))
         and nullif(btrim(p_branch), '') is not null then btrim(p_branch)
    else (select nullif(btrim(p.branch_name), '') from public.profiles p where p.user_id = p_uid)
  end
$$;

-- 선물 창: 오늘 남은 선물 수 + 오늘 이 지점에 온 회원(코치 · 운영진 · 보호자 계정 뺌, 최근 입장 순 80명)
create or replace function public.coach_gift_today(p_branch text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_today  date := (now() at time zone 'Asia/Seoul')::date;
  v_start  timestamptz := ((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
  v_branch text;
  v_used   int;
begin
  if v_uid is null or not public._customize_free(v_uid) then
    return jsonb_build_object('ok', false, 'error', 'not_staff');
  end if;
  v_branch := public._coach_gift_branch(v_uid, p_branch);
  if v_branch is null then
    return jsonb_build_object('ok', false, 'error', 'no_branch');
  end if;
  select count(*) into v_used from public.coach_gifts where coach_id = v_uid and kst_date = v_today;
  return jsonb_build_object(
    'ok', true,
    'branch', v_branch,
    'limit', 5,
    'left', greatest(0, 5 - v_used),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id', x.user_id, 'name', x.name, 'avatar_url', x.avatar_url,
               'gifted', x.gifted, 'owned', x.owned, 'at', x.at) order by x.at desc)
        from (
          select p.user_id,
                 coalesce(nullif(btrim(p.nickname), ''), nullif(btrim(p.name), ''), '회원') as name,
                 nullif(btrim(p.avatar_url), '') as avatar_url,
                 exists (select 1 from public.coach_gifts g
                          where g.member_id = p.user_id and g.kst_date = v_today) as gifted,
                 coalesce((select jsonb_agg(o.item_key)
                             from public.user_owned_customizations o
                            where o.user_id = p.user_id and o.category = 'title'
                              and o.item_key = any(public._coach_gift_keys())), '[]'::jsonb) as owned,
                 max(a.checked_in_at) as at
            from public.attendance_logs a
            join public.profiles p on p.user_id = a.user_id
           where a.branch_name = v_branch
             and a.checked_in_at >= v_start
             and a.user_id <> v_uid
             and coalesce(p.account_kind, '') <> 'guardian'
             and not public._customize_free(a.user_id)
           group by p.user_id, p.nickname, p.name, p.avatar_url
           order by max(a.checked_in_at) desc
           limit 80
        ) x
    ), '[]'::jsonb)
  );
end
$$;

-- 선물 보내기: 칭호 넣기 + 선물 기록 + 회원 알림 (밤 22시~아침 8시는 휴대폰 푸시 없이 알림함만)
create or replace function public.coach_gift_send(p_member uuid, p_item_key text, p_note text default null, p_branch text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_today  date := (now() at time zone 'Asia/Seoul')::date;
  v_start  timestamptz := ((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
  v_hour   int := extract(hour from now() at time zone 'Asia/Seoul')::int;
  v_label  text := public._coach_gift_label(p_item_key);
  v_note   text := nullif(left(btrim(regexp_replace(coalesce(p_note, ''), '\s+', ' ', 'g')), 40), '');
  v_branch text;
  v_used   int;
  v_coach  text;
begin
  if v_uid is null or not public._customize_free(v_uid) then
    return jsonb_build_object('ok', false, 'error', 'not_staff');
  end if;
  if v_label is null then
    return jsonb_build_object('ok', false, 'error', 'unknown_item');
  end if;
  if p_member is null or p_member = v_uid then
    return jsonb_build_object('ok', false, 'error', 'not_here_today');
  end if;
  if public._customize_free(p_member) then
    return jsonb_build_object('ok', false, 'error', 'staff_member');
  end if;
  v_branch := public._coach_gift_branch(v_uid, p_branch);
  if v_branch is null then
    return jsonb_build_object('ok', false, 'error', 'no_branch');
  end if;
  if not exists (select 1 from public.attendance_logs a
                  where a.user_id = p_member and a.branch_name = v_branch and a.checked_in_at >= v_start) then
    return jsonb_build_object('ok', false, 'error', 'not_here_today');
  end if;

  -- 한꺼번에 눌러도 한도를 넘지 않게 — 코치 · 회원 줄 잠금(이 거래가 끝나면 풀린다)
  perform pg_advisory_xact_lock(hashtextextended('coach_gift:c:' || v_uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('coach_gift:m:' || p_member::text, 0));

  select count(*) into v_used from public.coach_gifts where coach_id = v_uid and kst_date = v_today;
  if v_used >= 5 then
    return jsonb_build_object('ok', false, 'error', 'coach_limit', 'left', 0);
  end if;
  if exists (select 1 from public.coach_gifts where member_id = p_member and kst_date = v_today) then
    return jsonb_build_object('ok', false, 'error', 'member_today', 'left', 5 - v_used);
  end if;
  if exists (select 1 from public.user_owned_customizations
              where user_id = p_member and category = 'title' and item_key = p_item_key) then
    return jsonb_build_object('ok', false, 'error', 'already_owned', 'left', 5 - v_used);
  end if;

  insert into public.user_owned_customizations (user_id, category, item_key)
  values (p_member, 'title', p_item_key);
  insert into public.coach_gifts (coach_id, member_id, category, item_key, note, branch_name, kst_date)
  values (v_uid, p_member, 'title', p_item_key, v_note, v_branch, v_today);

  select coalesce(nullif(btrim(coalesce(p.nickname, p.name)), '') || ' ', '')
         || coalesce(nullif(btrim(p.staff_title), ''), '코치') || '님'
    into v_coach
    from public.profiles p
   where p.user_id = v_uid;

  insert into public.notifications (user_id, title, body, link, pushed_at)
  values (p_member,
          left('🎁 ' || coalesce(v_coach, '코치님') || '이 칭호를 선물했어요', 120),
          left('「' || v_label || '」 칭호가 생겼어요' || coalesce(' · ' || v_note, '')
               || ' · 캐릭터 스튜디오 꾸미기에서 달아 보세요', 300),
          '/character-studio?tab=customize&cat=title',
          case when v_hour >= 22 or v_hour < 8 then now() end);

  return jsonb_build_object('ok', true, 'left', greatest(0, 4 - v_used), 'label', v_label);
end
$$;

revoke all on function public._coach_gift_keys() from public, anon, authenticated;
revoke all on function public._coach_gift_label(text) from public, anon, authenticated;
revoke all on function public._coach_gift_branch(uuid, text) from public, anon, authenticated;
revoke all on function public.coach_gift_today(text) from public, anon;
grant execute on function public.coach_gift_today(text) to authenticated;
revoke all on function public.coach_gift_send(uuid, text, text, text) from public, anon;
grant execute on function public.coach_gift_send(uuid, text, text, text) to authenticated;

-- ② 스튜디오 열람 기록 ──────────────────────────────────────────────────────────
create table if not exists public.character_studio_views (
  user_id  uuid not null references auth.users(id) on delete cascade,
  kst_date date not null,
  views    integer not null default 1,
  first_at timestamptz not null default now(),
  last_at  timestamptz not null default now(),
  primary key (user_id, kst_date)
);
alter table public.character_studio_views enable row level security;
revoke all on public.character_studio_views from anon, authenticated;

create or replace function public.log_character_studio_view()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return;
  end if;
  insert into public.character_studio_views (user_id, kst_date)
  values (auth.uid(), (now() at time zone 'Asia/Seoul')::date)
  on conflict (user_id, kst_date)
  do update set views = public.character_studio_views.views + 1, last_at = now();
end
$$;
revoke all on function public.log_character_studio_view() from public, anon;
grant execute on function public.log_character_studio_view() to authenticated;

-- ③ TV 아이 회원 ────────────────────────────────────────────────────────────────
create or replace function public.board_kids(p_branch text, p_user_ids uuid[], p_key text default null)
returns table(user_id uuid)
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
#variable_conflict use_column
declare
  v_name  text := public._board_branch_ok(p_branch, p_key);
  v_start timestamptz := ((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
begin
  if v_name is null then
    return;
  end if;
  return query
    select p.user_id
      from public.profiles p
     where p.user_id = any((coalesce(p_user_ids, '{}'::uuid[]))[1:300])
       and (exists (select 1 from public.attendance_logs a
                     where a.user_id = p.user_id and a.branch_name = v_name and a.checked_in_at >= v_start)
            or exists (select 1 from public.activity_sessions s
                        where s.user_id = p.user_id and s.branch_name = v_name
                          and s.status = 'active' and s.ended_at is null))
       and (coalesce(public._guardian_minor(p.user_id), false)
            or exists (select 1 from public.guardian_links g where g.member_id = p.user_id and g.status = 'active'));
end
$function$;
revoke all on function public.board_kids(text, uuid[], text) from public;
grant execute on function public.board_kids(text, uuid[], text) to anon, authenticated;

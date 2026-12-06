-- ============================================================================
-- 마이복서153 캐릭터 업그레이드 2단계 — 시즌 · 함께 (2026-12-06 대표님 「다음단계도가자」)
--   보고서: Claude Docs 「마이복서153 캐릭터 기능 업그레이드 보고서」 2단계 칸 · 문서 docs/features/79-캐릭터-2단계.md
--
--   ① 153 시즌 패스(무료) — 시즌 1 「윈터 링」 2026-12-07(월) ~ 2027-01-31(일) 8주 · 10칸.
--      점수 = 시즌 동안 체육관에 온 날(하루 1점) + 한 주에 3번 이상 온 주마다 1점 더. 칸 보상은 그 시즌에만 받는 아이템.
--      받기는 시즌이 끝나고 7일까지. 날짜 · 칸은 표(character_seasons · character_season_tiers)라 한 줄로 바꾼다.
--   ② 시즌 상점 — 시즌 동안만 챔피언 머니로 사는 한정 아이템(character_season_shop · season_shop_buy).
--      지갑은 이 서버 함수로만 바뀐다(purchase_customization 과 같은 길 · 같은 사유 'customization_purchase').
--   ③ 주간 보스 — 이미 있는 지점 목표(boxing_gym_raids)에 종류 'attendance' 를 더한다. 월요일마다 지점마다 보스 하나,
--      체력 = 지난 4주 평균 회원 출석(사람 × 날)의 85%(10 단위). 회원이 체육관에 온 날마다 한 방(하루 한 번 · 코치님 · 운영진 제외).
--      다 깎으면 그 주에 온 회원 모두 그 보스의 칭호(8종 · 8주마다 돈다). 5분마다 raid_boss_tick 이 출석에서 채운다
--      (출석 표에 트리거를 달지 않는다 — 출입 · 출석 핵심 길은 건드리지 않음).
--   ④ 기념 칭호 — 생일 · 첫 출석 100일 · 첫 스파링. 1시간마다 anniv_tick. 이미 지난 100일 · 스파링은 조용히(알림 없이) 넣는다.
--   ⑤ 입장음 — 꾸미기 새 칸 'sound'(가격표 새 줄 6개) · 지점 TV 소리 켜기(branch_display_settings.sound_enabled 는 원래 있던 칸).
--
--   새 표 · 새 함수 · 가격표 새 줄 · 지점 목표 종류 제약에 'attendance' 하나 더 · 크론 2개. 기존 함수 본문은 바꾸지 않는다.
-- ============================================================================

-- ─── ① 시즌 ─────────────────────────────────────────────────────────────────
create table if not exists public.character_seasons (
  id text primary key,
  name text not null,
  theme text,
  starts_on date not null,
  ends_on date not null,
  created_at timestamptz not null default now(),
  constraint character_seasons_dates_chk check (ends_on >= starts_on)
);

create table if not exists public.character_season_tiers (
  season_id text not null references public.character_seasons(id) on delete cascade,
  tier int not null check (tier between 1 and 30),
  need int not null check (need >= 1),
  category text not null,
  item_key text not null,
  primary key (season_id, tier)
);

create table if not exists public.character_season_claims (
  season_id text not null references public.character_seasons(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  tier int not null,
  claimed_at timestamptz not null default now(),
  primary key (season_id, user_id, tier)
);

create table if not exists public.character_season_shop (
  season_id text not null references public.character_seasons(id) on delete cascade,
  category text not null,
  item_key text not null,
  price int not null check (price > 0),
  primary key (season_id, category, item_key)
);

alter table public.character_seasons enable row level security;
alter table public.character_season_tiers enable row level security;
alter table public.character_season_claims enable row level security;
alter table public.character_season_shop enable row level security;
revoke all on public.character_seasons, public.character_season_tiers,
              public.character_season_claims, public.character_season_shop from anon, authenticated;

-- 시즌 1 「윈터 링」 — 키는 앱 src/lib/season153.ts · characterCustomizationData.ts 와 같아야 한다 (시험 season153.test.ts)
insert into public.character_seasons (id, name, theme, starts_on, ends_on)
values ('s1', '153 시즌 1', '윈터 링', date '2026-12-07', date '2027-01-31')
on conflict (id) do nothing;

insert into public.character_season_tiers (season_id, tier, need, category, item_key) values
  ('s1',  1,  1, 'title',  's1_rookie'),
  ('s1',  2,  3, 'effect', 's1_snowpunch'),
  ('s1',  3,  5, 'frame',  's1_frost'),
  ('s1',  4,  8, 'title',  's1_firstsweat'),
  ('s1',  5, 11, 'effect', 's1_snowfirework'),
  ('s1',  6, 14, 'frame',  's1_ribbon'),
  ('s1',  7, 18, 'title',  's1_steady'),
  ('s1',  8, 22, 'effect', 's1_icespark'),
  ('s1',  9, 26, 'frame',  's1_champion'),
  ('s1', 10, 30, 'title',  's1_finisher')
on conflict (season_id, tier) do nothing;

insert into public.character_season_shop (season_id, category, item_key, price) values
  ('s1', 'title',  's1_shop_xmas',     2000),
  ('s1', 'title',  's1_shop_winter',   3000),
  ('s1', 'frame',  's1_shop_xmasring', 4000),
  ('s1', 'effect', 's1_shop_blizzard', 6000)
on conflict (season_id, category, item_key) do nothing;

-- 시즌 점수 — 시즌 동안 체육관에 온 날 + 3번 이상 온 주
create or replace function public._season_points(p_uid uuid, p_season text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with s as (
    select starts_on, ends_on from public.character_seasons where id = p_season
  ),
  d as (
    select distinct (a.checked_in_at at time zone 'Asia/Seoul')::date as day
      from public.attendance_logs a, s
     where a.user_id = p_uid
       and coalesce(a.is_duplicate, false) = false
       and a.checked_in_at >= (s.starts_on::timestamp at time zone 'Asia/Seoul')
       and a.checked_in_at < ((s.ends_on + 1)::timestamp at time zone 'Asia/Seoul')
       and a.checked_in_at <= now()
  ),
  w as (
    select date_trunc('week', day::timestamp)::date as wk, count(*)::int as n from d group by 1
  )
  select jsonb_build_object(
    'days', (select count(*) from d)::int,
    'bonus', (select count(*) from w where n >= 3)::int,
    'points', ((select count(*) from d) + (select count(*) from w where n >= 3))::int,
    'this_week', coalesce((select n from w where wk = date_trunc('week', (now() at time zone 'Asia/Seoul'))::date), 0)
  );
$$;

-- ─── ④ 기념 칭호 표 (state 가 읽으므로 먼저) ───────────────────────────────────
create table if not exists public.character_anniv_grants (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('birthday', 'day100', 'first_spar')),
  item_key text not null,
  granted_at timestamptz not null default now(),
  seen_at timestamptz,
  backfill boolean not null default false,
  primary key (user_id, kind)
);
alter table public.character_anniv_grants enable row level security;
revoke all on public.character_anniv_grants from anon, authenticated;

-- ─── ③ 주간 보스 — 지점 목표에 종류 'attendance' ───────────────────────────────
alter table public.boxing_gym_raids drop constraint if exists boxing_gym_raids_type_chk;
alter table public.boxing_gym_raids add constraint boxing_gym_raids_type_chk
  check (raid_type in ('quiz_correct', 'challenge_clear', 'cheer_sent', 'journal_write',
                       'quest_xp', 'respect_points', 'attendance'));
create unique index if not exists boxing_gym_raids_boss_week_uq
  on public.boxing_gym_raids (branch_name, start_date) where raid_type = 'attendance';

-- 보스 8종 — 2026-12-07 주가 0번, 8주마다 돈다. 칭호 키는 앱 characterCustomizationData.ts 와 같아야 한다 (시험 season153.test.ts)
create or replace function public._raid_boss_catalog()
returns table(idx int, boss_key text, boss_name text, boss_emoji text, title_key text, title_label text)
language sql
immutable
set search_path = public, pg_temp
as $$
  values (0, 'iron_bag',      '아이언 샌드백',   '🥊', 'raid_bag',    '샌드백 브레이커'),
         (1, 'speed_ball',    '스피드볼 폭풍',   '⚡', 'raid_speed',  '스피드볼 헌터'),
         (2, 'steel_mitt',    '강철 미트',       '🛡️', 'raid_mitt',   '미트 크래셔'),
         (3, 'rope_twister',  '줄넘기 회오리',   '🌪️', 'raid_rope',   '줄넘기 토네이도'),
         (4, 'tire_golem',    '타이어 골렘',     '🛞', 'raid_tire',   '타이어 헌터'),
         (5, 'burpee_dragon', '버피 드래곤',     '🐉', 'raid_burpee', '버피 슬레이어'),
         (6, 'round_bell',    '3분 종소리 마왕', '🔔', 'raid_round',  '라운드 정복자'),
         (7, 'shadow_boxer',  '그림자 복서',     '👤', 'raid_shadow', '그림자 KO')
$$;

-- p_now 는 시험용(비우면 지금). 크론은 인자 없이 부른다.
create or replace function public.raid_boss_tick(p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_today date := (coalesce(p_now, now()) at time zone 'Asia/Seoul')::date;
  v_wk date := date_trunc('week', (coalesce(p_now, now()) at time zone 'Asia/Seoul'))::date;
  v_hour int := extract(hour from (coalesce(p_now, now()) at time zone 'Asia/Seoul'))::int;
  v_branch text;
  v_avg numeric;
  v_hp int;
  v_boss record;
  v_raid public.boxing_gym_raids%rowtype;
  v_member record;
  v_n int;
  v_newclaim int;
  v_newtitle int;
  v_created int := 0;
  v_added int := 0;
  v_rewarded int := 0;
begin
  -- 1) 이번 주 보스 — 지난주 출석(사람 × 날)이 40 넘은 지점마다 하나 (시즌 1 첫 주 2026-12-07 부터)
  for v_branch in
    select a.branch_name
      from public.attendance_logs a
     where a.checked_in_at >= ((v_wk - 7)::timestamp at time zone 'Asia/Seoul')
       and a.checked_in_at < (v_wk::timestamp at time zone 'Asia/Seoul')
       and coalesce(a.is_duplicate, false) = false
       and a.branch_name is not null
       and exists (select 1 from public.branches b where b.name = a.branch_name)
       and v_today >= date '2026-12-07'
     group by a.branch_name
    having count(distinct (a.user_id::text || ':' || ((a.checked_in_at at time zone 'Asia/Seoul')::date)::text)) >= 40
  loop
    continue when exists (select 1 from public.boxing_gym_raids r
                           where r.branch_name = v_branch and r.raid_type = 'attendance' and r.start_date = v_wk);
    select avg(n) into v_avg
      from (select y.wk, count(*) as n
              from (select a.user_id, date_trunc('week', (a.checked_in_at at time zone 'Asia/Seoul'))::date as wk,
                           (a.checked_in_at at time zone 'Asia/Seoul')::date as d
                      from public.attendance_logs a
                     where a.branch_name = v_branch
                       and coalesce(a.is_duplicate, false) = false
                       and a.checked_in_at >= ((v_wk - 28)::timestamp at time zone 'Asia/Seoul')
                       and a.checked_in_at < (v_wk::timestamp at time zone 'Asia/Seoul')
                       and public._dm_kind(a.user_id) = 'member'
                     group by 1, 2, 3) y
             group by y.wk) z;
    v_hp := greatest(20, (round(coalesce(v_avg, 40) * 0.85 / 10.0) * 10)::int);
    select * into v_boss from public._raid_boss_catalog() c
     where c.idx = ((((v_wk - date '2026-12-07') / 7) % 8) + 8) % 8;
    insert into public.boxing_gym_raids
      (branch_name, title, description, raid_type, target_value, current_value, start_date, end_date, status,
       reward_quest_xp, reward_gems, reward_respect, metadata)
    values
      (v_branch, '이번 주 보스 · ' || v_boss.boss_name,
       '체육관에 온 날마다 보스에게 한 방이에요(한 사람 하루 한 번). 우리 지점이 함께 체력 ' || v_hp
         || '을 다 깎으면 이번 주에 온 회원 모두 「' || v_boss.title_label || '」 칭호를 받아요.',
       'attendance', v_hp, 0, v_wk, v_wk + 6, 'active', 0, 0, 0,
       jsonb_build_object('kind', 'weekly_boss', 'boss', v_boss.boss_key, 'boss_name', v_boss.boss_name,
                          'boss_emoji', v_boss.boss_emoji, 'reward_title', v_boss.title_key,
                          'reward_title_label', v_boss.title_label, 'created_via', 'raid_boss_tick'))
    on conflict do nothing;
    get diagnostics v_n = row_count;
    v_created := v_created + v_n;
  end loop;

  -- 2) 한 방 채우기 — 이번 주 · 지난주 보스(자정 넘어 늦게 들어온 출석까지)
  for v_raid in
    select * from public.boxing_gym_raids r
     where r.raid_type = 'attendance' and r.start_date >= v_wk - 7 and r.status in ('active', 'completed')
  loop
    with ins as (
      insert into public.boxing_gym_raid_contributions
        (raid_id, user_id, contribution_value, contribution_type, source_type, source_id, contributed_at, metadata)
      select v_raid.id, x.user_id, 1, 'attendance', 'attendance_day',
             md5(x.user_id::text || ':' || x.d::text)::uuid, x.first_at, jsonb_build_object('day', x.d)
        from (select a.user_id, (a.checked_in_at at time zone 'Asia/Seoul')::date as d, min(a.checked_in_at) as first_at
                from public.attendance_logs a
               where a.branch_name = v_raid.branch_name
                 and coalesce(a.is_duplicate, false) = false
                 and a.checked_in_at >= (v_raid.start_date::timestamp at time zone 'Asia/Seoul')
                 and a.checked_in_at < ((v_raid.end_date + 1)::timestamp at time zone 'Asia/Seoul')
                 and a.checked_in_at <= v_now
               group by 1, 2) x
       where public._dm_kind(x.user_id) = 'member'
      on conflict (raid_id, user_id, source_type, source_id) do nothing
      returning 1
    )
    select count(*) into v_n from ins;
    v_added := v_added + v_n;
    if v_n > 0 then
      update public.boxing_gym_raids r
         set current_value = (select count(*) from public.boxing_gym_raid_contributions c where c.raid_id = r.id)
       where r.id = v_raid.id;
    end if;
  end loop;

  -- 다 깎인 보스는 completed, 기한 지난 목표는 ended (원래 있던 함수 그대로)
  perform public.boxing_gym_raid_lazy_expire();
  update public.boxing_gym_raids r
     set metadata = r.metadata || jsonb_build_object('defeated_at', v_now)
   where r.raid_type = 'attendance' and r.status = 'completed' and not (r.metadata ? 'defeated_at');

  -- 3) 보상 — 쓰러진 보스(이번 주 · 지난주)에 한 방이라도 넣은 회원 모두 칭호 · 처음 받는 회원에게만 알림
  for v_raid in
    select * from public.boxing_gym_raids r
     where r.raid_type = 'attendance' and r.status = 'completed' and r.start_date >= v_wk - 7
  loop
    for v_member in
      select c.user_id, count(*)::int as hits
        from public.boxing_gym_raid_contributions c
       where c.raid_id = v_raid.id
       group by c.user_id
      having not exists (select 1 from public.boxing_gym_raid_reward_claims cl
                          where cl.raid_id = v_raid.id and cl.user_id = c.user_id)
          or not exists (select 1 from public.user_owned_customizations o
                          where o.user_id = c.user_id and o.category = 'title'
                            and o.item_key = v_raid.metadata->>'reward_title')
    loop
      insert into public.boxing_gym_raid_reward_claims
        (raid_id, user_id, contribution_count, quest_xp_granted, gems_granted, respect_granted, metadata)
      values (v_raid.id, v_member.user_id, v_member.hits, 0, 0, 0,
              jsonb_build_object('title', v_raid.metadata->>'reward_title', 'auto', true))
      on conflict (raid_id, user_id) do nothing;
      get diagnostics v_newclaim = row_count;
      insert into public.user_owned_customizations (user_id, category, item_key)
      values (v_member.user_id, 'title', v_raid.metadata->>'reward_title')
      on conflict do nothing;
      get diagnostics v_newtitle = row_count;
      if v_newclaim > 0 then
        insert into public.notifications (user_id, title, body, link, pushed_at)
        values (v_member.user_id,
                left('🥊 우리 지점이 이번 주 「' || coalesce(v_raid.metadata->>'boss_name', '보스') || '」 보스를 쓰러뜨렸어요', 120),
                left(case when v_newtitle > 0
                          then '「' || coalesce(v_raid.metadata->>'reward_title_label', '보스') || '」 칭호가 생겼어요 · 캐릭터 스튜디오 꾸미기에서 달아 보세요'
                          else '이번에도 함께 이겼어요 · 「' || coalesce(v_raid.metadata->>'reward_title_label', '보스') || '」 칭호는 이미 갖고 있어요'
                     end, 300),
                '/character-studio?tab=customize&cat=title',
                case when v_hour >= 22 or v_hour < 8 then v_now end);
        v_rewarded := v_rewarded + 1;
      end if;
    end loop;
  end loop;

  -- 4) 끝난 지 이틀 지난 보스는 목록에서 내린다(결과는 metadata.won) — 홈 · 시트에 지난 보스가 쌓이지 않게
  update public.boxing_gym_raids r
     set status = 'ended',
         metadata = r.metadata || jsonb_build_object('won', r.status = 'completed', 'closed_at', v_now)
   where r.raid_type = 'attendance' and r.status in ('active', 'completed') and r.end_date < v_today - 1;

  return jsonb_build_object('ok', true, 'created', v_created, 'added', v_added, 'rewarded', v_rewarded);
end
$$;

-- TV 전용 읽기 — 지점 목표 · 이번 주 보스 (다른 board_* 와 같은 TV 열쇠). 예전 TV 띠는 표를 바로 읽어 TV(로그인 없음)에선 안 보였다.
create or replace function public.board_gym_raids(p_branch text, p_key text default null)
returns table(id uuid, title text, raid_type text, current_value numeric, target_value numeric,
              status text, end_date date, metadata jsonb)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_name text := public._board_branch_ok(p_branch, p_key);
  v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if v_name is null then
    return;
  end if;
  return query
    select r.id, r.title, r.raid_type, r.current_value, r.target_value, r.status, r.end_date,
           case when r.raid_type = 'attendance'
                then jsonb_build_object('boss', r.metadata->>'boss', 'boss_name', r.metadata->>'boss_name',
                                        'boss_emoji', r.metadata->>'boss_emoji',
                                        'reward_title_label', r.metadata->>'reward_title_label')
                else '{}'::jsonb end
      from public.boxing_gym_raids r
     where r.branch_name = v_name
       and r.status in ('active', 'completed')
       and (r.raid_type <> 'attendance' or v_today between r.start_date and r.end_date)
     order by (r.raid_type = 'attendance') desc, r.end_date asc
     limit 3;
end
$$;

-- ─── ①② 시즌 패스 상태 · 받기 · 시즌 상점 ─────────────────────────────────────
create or replace function public.season_pass_state()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_s public.character_seasons%rowtype;
  v_pts jsonb := '{}'::jsonb;
  v_free boolean;
  v_branch text;
  v_boss jsonb;
  v_new jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;
  v_free := public._customize_free(v_uid)
            or exists (select 1 from public.user_roles r where r.user_id = v_uid and r.role in ('admin', 'super_admin'));

  -- 지금 시즌 → 없으면 7일 안에 시작할 시즌 → 없으면 끝난 지 7일 안 시즌(받기만)
  select * into v_s from public.character_seasons s
   where v_today between s.starts_on and s.ends_on order by s.starts_on desc limit 1;
  if v_s.id is null then
    select * into v_s from public.character_seasons s
     where s.starts_on > v_today and s.starts_on <= v_today + 7 order by s.starts_on limit 1;
  end if;
  if v_s.id is null then
    select * into v_s from public.character_seasons s
     where s.ends_on < v_today and s.ends_on >= v_today - 7 order by s.ends_on desc limit 1;
  end if;
  if v_s.id is not null then
    v_pts := public._season_points(v_uid, v_s.id);
  end if;

  select p.branch_name into v_branch from public.profiles p where p.user_id = v_uid;
  select jsonb_build_object(
           'id', r.id, 'boss', r.metadata->>'boss', 'boss_name', r.metadata->>'boss_name',
           'boss_emoji', r.metadata->>'boss_emoji', 'reward_title', r.metadata->>'reward_title',
           'reward_title_label', r.metadata->>'reward_title_label',
           'hp', r.target_value, 'hit', r.current_value, 'status', r.status, 'end_date', r.end_date,
           'my_hits', (select count(*) from public.boxing_gym_raid_contributions c
                        where c.raid_id = r.id and c.user_id = v_uid))
    into v_boss
    from public.boxing_gym_raids r
   where r.raid_type = 'attendance' and r.branch_name = v_branch
     and v_today between r.start_date and r.end_date
     and r.status in ('active', 'completed')
   order by r.start_date desc
   limit 1;

  select coalesce(jsonb_agg(jsonb_build_object('kind', g.kind, 'item_key', g.item_key) order by g.granted_at), '[]'::jsonb)
    into v_new
    from public.character_anniv_grants g
   where g.user_id = v_uid and g.seen_at is null;

  return jsonb_build_object(
    'ok', true,
    'today', v_today,
    'free', v_free,
    'season', case when v_s.id is null then null else jsonb_build_object(
      'id', v_s.id, 'name', v_s.name, 'theme', v_s.theme,
      'starts_on', v_s.starts_on, 'ends_on', v_s.ends_on,
      'phase', case when v_today < v_s.starts_on then 'soon' when v_today > v_s.ends_on then 'ended' else 'on' end,
      'days_left', greatest(0, v_s.ends_on - v_today),
      'points', coalesce((v_pts->>'points')::int, 0),
      'days', coalesce((v_pts->>'days')::int, 0),
      'bonus', coalesce((v_pts->>'bonus')::int, 0),
      'this_week', coalesce((v_pts->>'this_week')::int, 0),
      'tiers', (select coalesce(jsonb_agg(jsonb_build_object(
                   'tier', t.tier, 'need', t.need, 'category', t.category, 'item_key', t.item_key,
                   'claimed', exists (select 1 from public.character_season_claims c
                                       where c.season_id = t.season_id and c.user_id = v_uid and c.tier = t.tier))
                   order by t.tier), '[]'::jsonb)
                  from public.character_season_tiers t where t.season_id = v_s.id),
      'shop', (select coalesce(jsonb_agg(jsonb_build_object(
                   'category', sh.category, 'item_key', sh.item_key, 'price', sh.price,
                   'owned', exists (select 1 from public.user_owned_customizations o
                                     where o.user_id = v_uid and o.category = sh.category and o.item_key = sh.item_key))
                   order by sh.price), '[]'::jsonb)
                 from public.character_season_shop sh where sh.season_id = v_s.id)
    ) end,
    'boss', v_boss,
    'new_titles', v_new
  );
end
$$;

create or replace function public.season_pass_claim(p_tier int default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_s public.character_seasons%rowtype;
  v_points int;
  v_t record;
  v_claimed int[] := '{}';
  v_items jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;
  if not public._is_active_member(v_uid) then
    return jsonb_build_object('ok', false, 'error', 'not_member');
  end if;
  select * into v_s from public.character_seasons s
   where v_today between s.starts_on and s.ends_on + 7 order by s.starts_on desc limit 1;
  if v_s.id is null then
    return jsonb_build_object('ok', false, 'error', 'no_season');
  end if;

  perform pg_advisory_xact_lock(hashtextextended('season_claim:' || v_s.id || ':' || v_uid::text, 0));
  v_points := coalesce((public._season_points(v_uid, v_s.id)->>'points')::int, 0);

  for v_t in
    select t.* from public.character_season_tiers t
     where t.season_id = v_s.id
       and (p_tier is null or t.tier = p_tier)
       and t.need <= v_points
       and not exists (select 1 from public.character_season_claims c
                        where c.season_id = t.season_id and c.user_id = v_uid and c.tier = t.tier)
     order by t.tier
  loop
    insert into public.character_season_claims (season_id, user_id, tier) values (v_s.id, v_uid, v_t.tier);
    insert into public.user_owned_customizations (user_id, category, item_key)
    values (v_uid, v_t.category, v_t.item_key)
    on conflict do nothing;
    v_claimed := v_claimed || v_t.tier;
    v_items := v_items || jsonb_build_object('tier', v_t.tier, 'category', v_t.category, 'item_key', v_t.item_key);
  end loop;

  if cardinality(v_claimed) = 0 then
    if p_tier is not null and exists (select 1 from public.character_season_claims c
                                       where c.season_id = v_s.id and c.user_id = v_uid and c.tier = p_tier) then
      return jsonb_build_object('ok', false, 'error', 'already_claimed');
    end if;
    return jsonb_build_object('ok', false, 'error', 'not_enough', 'points', v_points);
  end if;
  return jsonb_build_object('ok', true, 'claimed', to_jsonb(v_claimed), 'items', v_items, 'points', v_points);
end
$$;

create or replace function public.season_shop_buy(p_category text, p_item_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_s public.character_seasons%rowtype;
  v_price int;
  v_free boolean;
  v_balance int;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;
  if not public._is_active_member(v_uid) then
    return jsonb_build_object('ok', false, 'error', 'not_member');
  end if;
  -- 같은 회원이 두 번 눌러 두 번 빠지지 않게 — 확인보다 먼저 잠근다
  perform pg_advisory_xact_lock(hashtextextended('season_shop:' || v_uid::text, 0));

  select * into v_s from public.character_seasons s
   where v_today between s.starts_on and s.ends_on order by s.starts_on desc limit 1;
  if v_s.id is null then
    return jsonb_build_object('ok', false, 'error', 'season_closed');
  end if;
  select sh.price into v_price from public.character_season_shop sh
   where sh.season_id = v_s.id and sh.category = p_category and sh.item_key = p_item_key;
  if v_price is null then
    return jsonb_build_object('ok', false, 'error', 'unknown_item');
  end if;
  if exists (select 1 from public.user_owned_customizations o
              where o.user_id = v_uid and o.category = p_category and o.item_key = p_item_key) then
    return jsonb_build_object('ok', true, 'already_owned', true);
  end if;

  v_free := public._customize_free(v_uid)
            or exists (select 1 from public.user_roles r where r.user_id = v_uid and r.role in ('admin', 'super_admin'));
  if not v_free then
    select w.gems_balance into v_balance from public.user_wallets w where w.user_id = v_uid for update;
    v_balance := coalesce(v_balance, 0);
    if v_balance < v_price then
      return jsonb_build_object('ok', false, 'error', 'insufficient_gems', 'current', v_balance, 'price', v_price);
    end if;
    update public.user_wallets
       set gems_balance = gems_balance - v_price,
           total_spent = total_spent + v_price
     where user_id = v_uid;
    insert into public.wallet_transactions (user_id, amount, reason, meta_json)
    values (v_uid, -v_price, 'customization_purchase',
            jsonb_build_object('category', p_category, 'item_key', p_item_key, 'server_price', v_price, 'season', v_s.id));
  end if;

  insert into public.user_owned_customizations (user_id, category, item_key)
  values (v_uid, p_category, p_item_key)
  on conflict do nothing;

  return jsonb_build_object('ok', true, 'price', v_price, 'free', v_free,
                            'remaining', case when v_free then null else v_balance - v_price end);
end
$$;

-- ─── ④ 기념 칭호 ─────────────────────────────────────────────────────────────
create or replace function public.anniv_tick(p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_today date := (coalesce(p_now, now()) at time zone 'Asia/Seoul')::date;
  v_hour int := extract(hour from (coalesce(p_now, now()) at time zone 'Asia/Seoul'))::int;
  v_quiet boolean := v_hour >= 22 or v_hour < 8;
  r record;
  v_back boolean;
  v_n int;
  v_day100 int := 0;
  v_birth int := 0;
  v_spar int := 0;
begin
  -- 첫 출석 100일 — 최근 60일 안에 온 회원. 이미 며칠 지난 회원은 조용히(알림 · 홈 축하 없이)
  for r in
    select u.user_id,
           (select min((a.checked_in_at at time zone 'Asia/Seoul')::date)
              from public.attendance_logs a
             where a.user_id = u.user_id and coalesce(a.is_duplicate, false) = false and a.checked_in_at <= v_now) as first_day
      from (select distinct a.user_id
              from public.attendance_logs a
             where a.checked_in_at >= v_now - interval '60 days' and a.checked_in_at <= v_now
               and coalesce(a.is_duplicate, false) = false and a.user_id is not null) u
     where not exists (select 1 from public.character_anniv_grants g where g.user_id = u.user_id and g.kind = 'day100')
  loop
    continue when r.first_day is null or r.first_day > v_today - 99;
    continue when public._dm_kind(r.user_id) is distinct from 'member';
    v_back := (v_today - r.first_day + 1) > 103;
    insert into public.character_anniv_grants (user_id, kind, item_key, seen_at, backfill)
    values (r.user_id, 'day100', 'anniv_day100', case when v_back then v_now end, v_back)
    on conflict do nothing;
    get diagnostics v_n = row_count;
    continue when v_n = 0;
    insert into public.user_owned_customizations (user_id, category, item_key)
    values (r.user_id, 'title', 'anniv_day100') on conflict do nothing;
    if not v_back then
      insert into public.notifications (user_id, title, body, link, pushed_at)
      values (r.user_id, '💯 153과 함께한 지 100일이에요',
              '「153 100일」 칭호가 생겼어요 · 캐릭터 스튜디오 꾸미기에서 달아 보세요',
              '/character-studio?tab=customize&cat=title', case when v_quiet then v_now end);
    end if;
    v_day100 := v_day100 + 1;
  end loop;

  -- 생일 — 아침 8시 뒤 첫 번째 돌기에서 (최근 120일 안에 온 회원)
  if v_hour >= 8 then
    for r in
      select p.user_id
        from public.profiles p
       where coalesce(p.birth_date, '') <> ''
         and public._is_birthday_today(p.birth_date)
         and not exists (select 1 from public.character_anniv_grants g where g.user_id = p.user_id and g.kind = 'birthday')
         and exists (select 1 from public.attendance_logs a
                      where a.user_id = p.user_id and a.checked_in_at >= v_now - interval '120 days')
    loop
      continue when public._dm_kind(r.user_id) is distinct from 'member';
      insert into public.character_anniv_grants (user_id, kind, item_key)
      values (r.user_id, 'birthday', 'anniv_birthday') on conflict do nothing;
      get diagnostics v_n = row_count;
      continue when v_n = 0;
      insert into public.user_owned_customizations (user_id, category, item_key)
      values (r.user_id, 'title', 'anniv_birthday') on conflict do nothing;
      insert into public.notifications (user_id, title, body, link, pushed_at)
      values (r.user_id, '🎂 생일 축하해요!',
              '「생일 주인공」 칭호를 선물로 드려요 · 캐릭터 스튜디오 꾸미기에서 달아 보세요',
              '/character-studio?tab=customize&cat=title', case when v_quiet then v_now end);
      v_birth := v_birth + 1;
    end loop;
  end if;

  -- 첫 스파링 — 끝난 스파링(sparring_matches done)에 나온 회원. 사흘 넘게 지난 첫 스파링은 조용히
  for r in
    select u.user_id, min(u.at) as first_at
      from (select m.user_a as user_id, coalesce(m.ended_at, m.started_at, m.created_at) as at
              from public.sparring_matches m where m.status = 'done' and m.user_a is not null
            union all
            select m.user_b, coalesce(m.ended_at, m.started_at, m.created_at)
              from public.sparring_matches m where m.status = 'done' and m.user_b is not null) u
     where not exists (select 1 from public.character_anniv_grants g where g.user_id = u.user_id and g.kind = 'first_spar')
     group by u.user_id
  loop
    continue when public._dm_kind(r.user_id) is distinct from 'member';
    v_back := r.first_at < v_now - interval '3 days';
    insert into public.character_anniv_grants (user_id, kind, item_key, seen_at, backfill)
    values (r.user_id, 'first_spar', 'anniv_first_spar', case when v_back then v_now end, v_back)
    on conflict do nothing;
    get diagnostics v_n = row_count;
    continue when v_n = 0;
    insert into public.user_owned_customizations (user_id, category, item_key)
    values (r.user_id, 'title', 'anniv_first_spar') on conflict do nothing;
    if not v_back then
      insert into public.notifications (user_id, title, body, link, pushed_at)
      values (r.user_id, '🤜 첫 스파링을 해냈어요',
              '「첫 스파링」 칭호가 생겼어요 · 캐릭터 스튜디오 꾸미기에서 달아 보세요',
              '/character-studio?tab=customize&cat=title', case when v_quiet then v_now end);
    end if;
    v_spar := v_spar + 1;
  end loop;

  return jsonb_build_object('ok', true, 'day100', v_day100, 'birthday', v_birth, 'first_spar', v_spar);
end
$$;

create or replace function public.anniv_mark_seen()
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_n int;
begin
  if auth.uid() is null then
    return 0;
  end if;
  update public.character_anniv_grants set seen_at = now()
   where user_id = auth.uid() and seen_at is null;
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

-- ─── ⑤ 입장음 — 꾸미기 'sound' 칸 가격표 · 지점 TV 소리 ────────────────────────
insert into public.customization_prices (category, item_key, price) values
  ('sound', 'sound_bell',    0),
  ('sound', 'sound_combo',   1500),
  ('sound', 'sound_crowd',   3000),
  ('sound', 'sound_drum',    3000),
  ('sound', 'sound_horn',    4000),
  ('sound', 'sound_fanfare', 6000)
on conflict (category, item_key) do nothing;

create or replace function public.board_sound(p_branch text, p_key text default null)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text := public._board_branch_ok(p_branch, p_key);
begin
  if v_name is null then
    return false;
  end if;
  return coalesce((select s.sound_enabled from public.branch_display_settings s where s.branch_name = v_name), false);
end
$$;

-- 지점 TV 입장음 켜고 끄기 — 전체관리자 · 관리자 · 그 지점 지점장 · 코치님
create or replace function public.set_board_sound(p_branch text, p_on boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;
  select b.name into v_name from public.branches b
   where b.name = p_branch or (b.code is not null and b.code = p_branch) limit 1;
  if v_name is null then
    return jsonb_build_object('ok', false, 'error', 'unknown_branch');
  end if;
  if not (public.has_role(v_uid, 'super_admin') or public.has_role(v_uid, 'admin')
          or exists (select 1 from public.profiles p
                      where p.user_id = v_uid and p.branch_name = v_name
                        and (coalesce(p.is_staff, false) or public.has_role(v_uid, 'branch_manager')
                             or public.has_role(v_uid, 'coach')))) then
    return jsonb_build_object('ok', false, 'error', 'no_permission');
  end if;
  insert into public.branch_display_settings (branch_name, sound_enabled, updated_at)
  values (v_name, coalesce(p_on, false), now())
  on conflict (branch_name) do update set sound_enabled = excluded.sound_enabled, updated_at = now();
  return jsonb_build_object('ok', true, 'branch', v_name, 'on', coalesce(p_on, false));
end
$$;

-- ─── 권한 ───────────────────────────────────────────────────────────────────
revoke all on function public._season_points(uuid, text) from public, anon, authenticated;
revoke all on function public._raid_boss_catalog() from public, anon, authenticated;
revoke all on function public.raid_boss_tick(timestamptz) from public, anon, authenticated;
revoke all on function public.anniv_tick(timestamptz) from public, anon, authenticated;
revoke all on function public.season_pass_state() from public, anon;
grant execute on function public.season_pass_state() to authenticated;
revoke all on function public.season_pass_claim(int) from public, anon;
grant execute on function public.season_pass_claim(int) to authenticated;
revoke all on function public.season_shop_buy(text, text) from public, anon;
grant execute on function public.season_shop_buy(text, text) to authenticated;
revoke all on function public.anniv_mark_seen() from public, anon;
grant execute on function public.anniv_mark_seen() to authenticated;
revoke all on function public.set_board_sound(text, boolean) from public, anon;
grant execute on function public.set_board_sound(text, boolean) to authenticated;
revoke all on function public.board_gym_raids(text, text) from public;
grant execute on function public.board_gym_raids(text, text) to anon, authenticated;
revoke all on function public.board_sound(text, text) from public;
grant execute on function public.board_sound(text, text) to anon, authenticated;

-- ─── 크론 ───────────────────────────────────────────────────────────────────
select cron.schedule('raid-boss-tick', '*/5 * * * *', $$select public.raid_boss_tick()$$);
select cron.schedule('anniv-tick', '7 * * * *', $$select public.anniv_tick()$$);

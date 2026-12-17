-- 코치 성장 2단계 — 코치 경험치 · 레벨 (대표님 미리보기 · 선릉역점)
-- 2026-12-17 대표님 「마이복서 153에 코치님들의 동기부여를 위한 목표 설정기능을 만들고 코치님들의 레벨업과 등급도 설정해서 만들어보자 …
--   그날 그날 출석률이 가장 중요해 … 최대한 오래 머물게 해도 경험치가 증가하게 하자」
-- 설계 보고서: https://claude.ai/artifact/NmpAt8yRCScJoEyuj6atDa (「코치 성장 시스템 — 경험치 · 레벨 · 등급 · 목표 · 보상 설계」) · 문서 94
--
-- 무엇을 (이번 판 = 경험치 · 레벨. 등급 평가 · 월 목표 · 체험/상담 기록 · 회원 감사는 다음 판)
--   · coach_xp_days   — 코치님이 근무한 날마다 「내 시간」에 온 회원 수(평소 · 주간 비교용 — 경험치를 안 주는 지난날도 채운다)
--   · coach_xp_events — 경험치 한 줄(그날 · 코치님 · 종류 · 회원 · 점수). 매일 06:44 어제 것을 센다(같은 날을 다시 돌려도 같다)
--   · coach_xp_runs   — 실행 기록(120일)
--   · 종류(점수는 app_settings 'coach_xp'.xp 에서 바꾼다):
--       attend 내 시간 출석(내 평소 = 앞 28일 근무한 날 평균만큼 오면 50 · 많을수록 더 · 최대 150 · 0명이면 없음)
--       first 내 시간에 처음 온 회원 20 · first_back 그 회원이 7일 안에 처음 다시 옴 40
--       comeback 8일 넘게 안 오다 내 시간에 옴 30(같은 회원은 30일에 한 번)
--       starter 첫 4주 8번(motivation_awards 'starter' — 회원 축하와 같은 날) 100
--       stay3 · stay6 · stay12 계속 다님(첫 수강권 결제 또는 첫 출석부터 90 · 180 · 365일 뒤 30일 안 · 수강권 유효 · 최근 28일 4일 이상 옴) 100 · 200 · 400
--       renew 재등록(leader_member_flags — 153OS 수강권 결제 · PT · 락커 · 운동복 · 일일권 빼고) 150 · renew_first 첫 재등록 200
--       mission 오늘 미션 완료(그날 그 회원 기록) 10 · mission_back 그 회원이 7일 안에 처음 다시 옴 20 · manual 매뉴얼 1장 서명 20
--       week_up 지난주 내 시간 하루 평균이 앞 4주 평균보다 많음 100 · week_best 8주 중 최고 200 (일요일 계산 · 월요일 아침에 보임)
--   · 정착 · 계속 다님 · 재등록은 그 회원의 「내 시간 회원」 코치님이 받는다 — 최근 28일 방문 중 그 코치님 시간 비율이 가장 높고
--     절반 이상(1단계 home_share) · 같은 비율이면 모두. 처음 온 회원 · 복귀 · 출석은 그날 그 시간 코치님(시간이 겹치면 모두).
--   · 「내 시간」 = 1단계(coach_daily)와 같은 기준 — _coach_daily_rules(출근 기록이 있는 근무 시간 · 시작 grace_min 전부터)
--     · _coach_daily_members(지도진 · 체험용 · 합쳐진 계정 빼고) · 하루 첫 출석 시각.
--   · 레벨 = 쌓인 경험치(내려가지 않음). 레벨 n → n+1 에 100 × n (레벨 5 = 1,000 · 10 = 4,500 · 20 = 19,000)
--   · 등급 배수 _coach_xp_mult = 이번 판은 모두 1.0(잽). 2027-01-01 첫 평가 뒤 이 함수만 바꾼다.
--   · 보기 coach_xp_me — 대표님(본사)은 코치님 모두 · 코치님은 open_date(2027-01-01)부터 나만. 그 전에는 대표님만.
--     예약 작업이 만든 결과만 읽는다(화면이 다시 계산하지 않음 — 문서 85).
--
-- 기존 것: coach_daily_* 표 · 함수 · 1단계 리포트 · 알림은 그대로(읽기만). 새 표 3 · 새 함수만 · 지우는 문장 없음(그날 경험치 다시 셀 때 그날 줄만).
-- 끄기: app_settings 'coach_xp'.branches 를 빈 배열로 → 예약 작업이 아무것도 안 하고 화면이 안 보인다.
-- 지난날 채우기(적용 뒤 한 번 — 문서 94):
--   select count(*) from generate_series(date '2026-10-01', date '2026-11-30', interval '1 day') g(d),
--          lateral (select public.coach_xp_build('153복싱짐 선릉역점', g.d::date, false)) x;   -- 평소 · 주간 비교용 숫자만
--   do $$ declare d date; begin for d in select generate_series(date '2026-12-01', <어제>, interval '1 day')::date loop
--          perform public.coach_xp_build('153복싱짐 선릉역점', d); end loop; end $$;               -- 차례대로(앞날 줄을 본다)

-- 1) 설정 (한 번만 — 다시 적용해도 지금 값을 덮지 않는다)
insert into public.app_settings (key, value)
values (
  'coach_xp',
  jsonb_build_object(
    'note', '코치 경험치 · 레벨 (2026-12-17 · 설계 https://claude.ai/artifact/NmpAt8yRCScJoEyuj6atDa · 문서 94). branches = 켠 지점(빈 배열 = 끔) · start_date = 경험치를 세기 시작한 날 · open_date = 코치님 화면에 보이는 날(그 전에는 대표님만) · xp = 종류마다 점수 · comeback_gap = 며칠 넘게 안 오다 오면 복귀 · comeback_cool = 같은 회원 복귀는 며칠에 한 번 · back_days = 처음 온 회원 · 미션 회원이 다시 오면 더 주는 날수 · stay_min_visits = 계속 다님으로 보는 최근 28일 방문 일수 · lag_days = 재등록 · 정착 기록이 늦게 들어와도 받는 날수.',
    'branches', jsonb_build_array('153복싱짐 선릉역점'),
    'start_date', '2026-12-01',
    'open_date', '2027-01-01',
    'comeback_gap', 8,
    'comeback_cool', 30,
    'back_days', 7,
    'stay_min_visits', 4,
    'lag_days', 3,
    'xp', jsonb_build_object(
      'attend', 50, 'attend_max', 150, 'first', 20, 'first_back', 40, 'comeback', 30, 'starter', 100,
      'stay3', 100, 'stay6', 200, 'stay12', 400, 'renew', 150, 'renew_first', 200,
      'mission', 10, 'mission_back', 20, 'manual', 20, 'week_up', 100, 'week_best', 200)
  )
)
on conflict (key) do nothing;

-- 2) 표
create table if not exists public.coach_xp_days (
  day date not null,
  coach_user_id uuid not null,
  branch_name text not null,
  visitors integer not null default 0,
  built_at timestamptz not null default now(),
  primary key (day, coach_user_id)
);
create index if not exists coach_xp_days_coach_day on public.coach_xp_days (coach_user_id, day);
create index if not exists coach_xp_days_branch_day on public.coach_xp_days (branch_name, day);

create table if not exists public.coach_xp_events (
  id bigint generated always as identity primary key,
  day date not null,
  branch_name text not null,
  coach_user_id uuid not null,
  kind text not null,
  member_user_id uuid,
  ref text not null default '',
  base_xp integer not null,
  mult numeric(4, 2) not null default 1.00,
  xp integer not null,
  info jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists coach_xp_events_coach_day on public.coach_xp_events (coach_user_id, day);
create index if not exists coach_xp_events_branch_day on public.coach_xp_events (branch_name, day);
create index if not exists coach_xp_events_member_kind on public.coach_xp_events (member_user_id, kind) where member_user_id is not null;

create table if not exists public.coach_xp_runs (
  id bigint generated always as identity primary key,
  ran_at timestamptz not null default now(),
  day date not null,
  result jsonb not null default '{}'::jsonb
);

alter table public.coach_xp_days enable row level security;
alter table public.coach_xp_events enable row level security;
alter table public.coach_xp_runs enable row level security;
revoke all on public.coach_xp_days from anon, authenticated;
revoke all on public.coach_xp_events from anon, authenticated;
revoke all on public.coach_xp_runs from anon, authenticated;

comment on table public.coach_xp_days is '코치 경험치 — 근무한 날마다 내 시간에 온 회원 수(평소 · 주간 비교). coach_xp_build 가 채운다. 2026-12-17';
comment on table public.coach_xp_events is '코치 경험치 한 줄(그날 · 코치님 · 종류 · 회원 · 점수). coach_xp_build 가 매일 어제 것을 다시 센다. 2026-12-17';

-- 3) 도우미
create or replace function public._coach_xp_conf()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select s.value from public.app_settings s where s.key = 'coach_xp'), '{}'::jsonb)
$$;

create or replace function public._coach_xp_on(_branch text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select _branch is not null
     and _branch in (select jsonb_array_elements_text(coalesce(public._coach_xp_conf() -> 'branches', '[]'::jsonb)))
$$;

-- 레벨 = 쌓인 경험치로(레벨 n → n+1 에 100 × n · 레벨 L 까지 50 × L × (L − 1)) · 1부터
create or replace function public._coach_xp_level(_total bigint)
returns integer
language plpgsql
immutable
as $$
declare
  t bigint := greatest(0, coalesce(_total, 0));
  l integer := greatest(1, floor((1 + sqrt(1 + 8 * t::numeric / 100)) / 2)::integer);
begin
  while 50::bigint * (l + 1) * l <= t loop
    l := l + 1;
  end loop;
  while l > 1 and 50::bigint * l * (l - 1) > t loop
    l := l - 1;
  end loop;
  return l;
end
$$;

-- 등급 배수 — 이번 판은 모두 1.0(잽). 2027-01-01 첫 평가 뒤 이 함수만 바꾼다
create or replace function public._coach_xp_mult(_coach uuid, _day date)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select 1.00::numeric
$$;

-- 그날 코치님마다 「내 시간」에 온 회원 — 1단계 리포트와 같은 셈(하루 첫 출석 시각 · 출근 기록이 있는 근무 시간 · 시작 grace_min 전부터)
create or replace function public._coach_xp_mine(_branch text, _day date)
returns table(coach uuid, user_id uuid)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_grace interval := make_interval(mins => greatest(0, least(120, coalesce((public._coach_daily_conf() ->> 'grace_min')::integer, 30))));
begin
  return query
  with w as (
    select r.coach as c, r.start_time, r.end_time from public._coach_daily_rules(_branch, _day) r where r.on_duty
  ), v as (
    select distinct on (a.user_id) a.user_id as u, (a.checked_in_at at time zone 'Asia/Seoul')::time as t
      from public.attendance_logs a
      join public._coach_daily_members(_branch) m on m.user_id = a.user_id
     where not coalesce(a.is_duplicate, false)
       and a.checked_in_at >= _day::timestamp at time zone 'Asia/Seoul'
       and a.checked_in_at < (_day + 1)::timestamp at time zone 'Asia/Seoul'
     order by a.user_id, a.checked_in_at
  )
  select distinct w.c, v.u
    from v join w on v.t >= w.start_time - v_grace and v.t < w.end_time;
end
$$;

-- 회원마다 「내 시간 회원」인 코치님 — 그날까지 window_days 일 방문 중 그 코치님 시간 비율이 가장 높고 home_share 이상(같은 비율이면 모두)
create or replace function public._coach_xp_home(_branch text, _day date, _users uuid[])
returns table(user_id uuid, coach uuid, share numeric)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  c jsonb := public._coach_daily_conf();
  v_grace interval := make_interval(mins => greatest(0, least(120, coalesce((c ->> 'grace_min')::integer, 30))));
  v_share numeric := greatest(0.1, least(1, coalesce((c ->> 'home_share')::numeric, 0.5)));
  v_win integer := greatest(7, least(90, coalesce((c ->> 'window_days')::integer, 28)));
begin
  if _users is null or cardinality(_users) = 0 then
    return;
  end if;
  return query
  with v as (
    select distinct on (a.user_id, (a.checked_in_at at time zone 'Asia/Seoul')::date)
           a.user_id as u, (a.checked_in_at at time zone 'Asia/Seoul')::date as d, (a.checked_in_at at time zone 'Asia/Seoul')::time as t
      from public.attendance_logs a
     where a.user_id = any (_users) and not coalesce(a.is_duplicate, false)
       and a.checked_in_at >= (_day - v_win + 1)::timestamp at time zone 'Asia/Seoul'
       and a.checked_in_at < (_day + 1)::timestamp at time zone 'Asia/Seoul'
     order by a.user_id, (a.checked_in_at at time zone 'Asia/Seoul')::date, a.checked_in_at
  ), w as (
    select dd.d, r.coach as c, r.start_time, r.end_time
      from (select distinct v.d from v) dd
      cross join lateral public._coach_daily_rules(_branch, dd.d) r
     where r.on_duty
  ), cov as (
    select distinct v.u, v.d, w.c
      from v join w on w.d = v.d and v.t >= w.start_time - v_grace and v.t < w.end_time
  ), tot as (
    select v.u, count(*)::numeric as n from v group by v.u
  ), sh as (
    select cov.u, cov.c, count(*) / max(tot.n) as s
      from cov join tot on tot.u = cov.u
     group by cov.u, cov.c
  ), mx as (
    select sh.u, max(sh.s) as smax from sh group by sh.u
  )
  select sh.u, sh.c, round(sh.s, 3)
    from sh join mx on mx.u = sh.u and sh.s = mx.smax
   where sh.s >= v_share;
end
$$;

-- 4) 하루 계산 — p_award = false 면 coach_xp_days(평소 · 주간 비교용 숫자)만 채운다
create or replace function public.coach_xp_build(p_branch text, p_day date, p_award boolean default true)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  c jsonb := public._coach_xp_conf();
  x jsonb := coalesce(public._coach_xp_conf() -> 'xp', '{}'::jsonb);
  v_start date := coalesce(nullif(c ->> 'start_date', '')::date, date '2999-01-01');
  v_gap integer := greatest(2, coalesce((c ->> 'comeback_gap')::integer, 8));
  v_cool integer := greatest(1, coalesce((c ->> 'comeback_cool')::integer, 30));
  v_back integer := greatest(1, coalesce((c ->> 'back_days')::integer, 7));
  v_stayv integer := greatest(1, coalesce((c ->> 'stay_min_visits')::integer, 4));
  v_lag integer := greatest(0, least(14, coalesce((c ->> 'lag_days')::integer, 3)));
  v_attend integer := greatest(0, coalesce((x ->> 'attend')::integer, 50));
  v_attend_max integer := greatest(0, coalesce((x ->> 'attend_max')::integer, 150));
  v_d0 timestamptz := p_day::timestamp at time zone 'Asia/Seoul';
  v_d1 timestamptz := (p_day + 1)::timestamp at time zone 'Asia/Seoul';
  v_days integer := 0;
  v_n integer := 0;
  v_events integer := 0;
begin
  if p_branch is null or p_day is null then
    raise exception 'coach_xp_build: 지점과 날짜가 필요해요';
  end if;

  -- ① 그날 근무한 코치님마다 내 시간에 온 회원 수
  delete from public.coach_xp_days where branch_name = p_branch and day = p_day;
  insert into public.coach_xp_days (day, coach_user_id, branch_name, visitors)
  select p_day, w.coach, p_branch, coalesce(n.cnt, 0)
    from (select distinct r.coach from public._coach_daily_rules(p_branch, p_day) r where r.on_duty) w
    left join (select mm.coach, count(*)::integer as cnt from public._coach_xp_mine(p_branch, p_day) mm group by mm.coach) n
      on n.coach = w.coach;
  get diagnostics v_days = row_count;

  if not coalesce(p_award, true) or p_day < v_start then
    return jsonb_build_object('ok', true, 'day', p_day, 'days', v_days, 'events', 0, 'award', false);
  end if;

  -- 같은 날을 다시 돌려도 같게 — 그날 줄만 지우고 다시 센다(다른 날 줄은 그대로 · 한 번만 주는 종류는 다른 날 줄을 본다)
  delete from public.coach_xp_events where branch_name = p_branch and day = p_day;

  -- ② 출석 — 내 평소(앞 28일 근무한 날 평균)만큼 오면 attend · 많을수록 더(최대 attend_max) · 0명이면 없음
  insert into public.coach_xp_events (day, branch_name, coach_user_id, kind, base_xp, mult, xp, info)
  select p_day, p_branch, d.coach_user_id, 'attend', b.base, mu.mult, round(b.base * mu.mult)::integer,
         jsonb_build_object('visitors', d.visitors, 'usual', round(u.avg_v, 1), 'usual_days', u.nd)
    from public.coach_xp_days d
    cross join lateral (
      select avg(h.visitors)::numeric as avg_v, count(*)::integer as nd
        from public.coach_xp_days h
       where h.coach_user_id = d.coach_user_id and h.branch_name = p_branch
         and h.day between p_day - 28 and p_day - 1
    ) u
    cross join lateral (
      select least(v_attend_max,
                   case when u.nd = 0 or u.avg_v is null then v_attend
                        else round(v_attend * (d.visitors + 2) / (u.avg_v + 2))::integer end) as base
    ) b
    cross join lateral (select public._coach_xp_mult(d.coach_user_id, p_day) as mult) mu
   where d.branch_name = p_branch and d.day = p_day and d.visitors > 0 and b.base > 0;
  get diagnostics v_n = row_count;
  v_events := v_events + v_n;

  -- ③ 회원마다 한 줄씩 생기는 종류
  with k as (
    select coalesce((x ->> 'first')::integer, 20) as first_xp,
           coalesce((x ->> 'first_back')::integer, 40) as first_back_xp,
           coalesce((x ->> 'comeback')::integer, 30) as comeback_xp,
           coalesce((x ->> 'starter')::integer, 100) as starter_xp,
           coalesce((x ->> 'stay3')::integer, 100) as stay3_xp,
           coalesce((x ->> 'stay6')::integer, 200) as stay6_xp,
           coalesce((x ->> 'stay12')::integer, 400) as stay12_xp,
           coalesce((x ->> 'renew')::integer, 150) as renew_xp,
           coalesce((x ->> 'renew_first')::integer, 200) as renew_first_xp,
           coalesce((x ->> 'mission')::integer, 10) as mission_xp,
           coalesce((x ->> 'mission_back')::integer, 20) as mission_back_xp,
           coalesce((x ->> 'manual')::integer, 20) as manual_xp
  ), mem as (
    select * from public._coach_daily_members(p_branch)
  ), mine as (
    select mm.coach, mm.user_id from public._coach_xp_mine(p_branch, p_day) mm
  ), vis as (
    -- 그날 온 회원(누구 시간이든)
    select distinct a.user_id
      from public.attendance_logs a join mem on mem.user_id = a.user_id
     where not coalesce(a.is_duplicate, false) and a.checked_in_at >= v_d0 and a.checked_in_at < v_d1
  ), hist as (
    -- 그날 전 마지막 출석일 · 첫 출석일 · 그날까지 28일 출석 일수
    select vis.user_id,
           (select max(a.checked_in_at) from public.attendance_logs a
             where a.user_id = vis.user_id and not coalesce(a.is_duplicate, false) and a.checked_in_at < v_d0) as last_at,
           (select min(a.checked_in_at) from public.attendance_logs a
             where a.user_id = vis.user_id and not coalesce(a.is_duplicate, false)) as first_at,
           (select count(distinct (a.checked_in_at at time zone 'Asia/Seoul')::date) from public.attendance_logs a
             where a.user_id = vis.user_id and not coalesce(a.is_duplicate, false)
               and a.checked_in_at >= (p_day - 27)::timestamp at time zone 'Asia/Seoul' and a.checked_in_at < v_d1)::integer as n28
      from vis
  ), hd as (
    select hist.user_id, (hist.last_at at time zone 'Asia/Seoul')::date as last_d,
           (hist.first_at at time zone 'Asia/Seoul')::date as first_d, hist.n28
      from hist
  ), st as (
    -- 첫 4주 8번(회원 축하와 같은 기록) — 늦게 들어와도 lag_days 안이면
    select ma.user_id, ma.reached_on
      from public.motivation_awards ma join mem on mem.user_id = ma.user_id
     where ma.kind = 'starter' and ma.reached_on between greatest(v_start, p_day - v_lag) and p_day
       and not exists (select 1 from public.coach_xp_events e
                        where e.member_user_id = ma.user_id and e.kind = 'starter' and e.branch_name = p_branch)
  ), tenure as (
    select hd.user_id, coalesce(f.first_paid_on, hd.first_d) as since
      from hd
      join mem on mem.user_id = hd.user_id and mem.membership_end >= p_day
      left join public.leader_member_flags f on f.user_id = hd.user_id and f.branch_name = p_branch
     where hd.n28 >= v_stayv
  ), stay as (
    select t.user_id, s.kind, s.xp, s.months, t.since
      from tenure t
      cross join k
      cross join lateral (values ('stay3'::text, 90, k.stay3_xp, 3), ('stay6'::text, 180, k.stay6_xp, 6), ('stay12'::text, 365, k.stay12_xp, 12))
        as s(kind, dd, xp, months)
     where p_day - t.since >= s.dd and p_day - t.since < s.dd + 30
       and not exists (select 1 from public.coach_xp_events e
                        where e.member_user_id = t.user_id and e.kind = s.kind and e.branch_name = p_branch)
  ), rn as (
    -- 재등록(수강권) — 153OS 결제가 늦게 들어와도 lag_days 안이면
    select f.user_id, f.paid_count, f.last_paid_on
      from public.leader_member_flags f join mem on mem.user_id = f.user_id
     where f.branch_name = p_branch and f.paid_count >= 2
       and f.last_paid_on between greatest(v_start, p_day - v_lag) and p_day
       and not exists (select 1 from public.coach_xp_events e
                        where e.member_user_id = f.user_id and e.kind in ('renew', 'renew_first')
                          and e.ref = f.last_paid_on::text and e.branch_name = p_branch)
  ), hm as (
    select h.user_id, h.coach, h.share
      from public._coach_xp_home(p_branch, p_day,
             array(select st.user_id from st union select stay.user_id from stay union select rn.user_id from rn)) h
  ), fx as (
    -- 처음 온 회원(그날 전 출석 없음) — 그 시간 코치님
    select mine.coach, mine.user_id from mine join hd on hd.user_id = mine.user_id where hd.last_d is null
  ), fb as (
    -- 처음 온 뒤 처음 다시 온 날이 back_days 안 — 처음 맞이한 코치님
    select e.coach_user_id as coach, hd.user_id, hd.first_d
      from hd
      join public.coach_xp_events e on e.member_user_id = hd.user_id and e.kind = 'first' and e.branch_name = p_branch
     where hd.first_d is not null and hd.last_d = hd.first_d
       and p_day - hd.first_d between 1 and v_back
       and not exists (select 1 from public.coach_xp_events b
                        where b.member_user_id = hd.user_id and b.kind = 'first_back' and b.branch_name = p_branch)
  ), cb as (
    -- 쉬던 회원 복귀 — 그 시간 코치님 · 같은 회원은 comeback_cool 일에 한 번
    select mine.coach, mine.user_id, (p_day - hd.last_d) as gap
      from mine join hd on hd.user_id = mine.user_id
     where hd.last_d is not null and p_day - hd.last_d >= v_gap
       and not exists (select 1 from public.coach_xp_events e
                        where e.member_user_id = mine.user_id and e.kind = 'comeback' and e.branch_name = p_branch
                          and e.day > p_day - v_cool and e.day < p_day)
  ), ms as (
    -- 오늘 미션 완료(매뉴얼 미션은 서명 경험치로) — 그날 그 회원에게 남긴 기록
    select dm.id, dm.coach_user_id as coach, dm.member_user_id, dm.kind
      from public.coach_daily_missions dm
     where dm.branch_name = p_branch and dm.day = p_day and dm.kind <> 'manual' and dm.member_user_id is not null
       and (dm.done_at is not null or exists (
             select 1 from public.leader_contacts l
              where l.member_user_id = dm.member_user_id and l.staff_user_id = dm.coach_user_id
                and l.removed_at is null and l.created_at >= v_d0 and l.created_at < v_d1))
  ), mb as (
    -- 미션 회원이 back_days 안에 처음 다시 옴
    select dm.id, dm.coach_user_id as coach, dm.member_user_id, dm.day as mission_day
      from public.coach_daily_missions dm
      join vis on vis.user_id = dm.member_user_id
     where dm.branch_name = p_branch and dm.kind <> 'manual'
       and dm.day between p_day - v_back and p_day - 1
       and exists (select 1 from public.coach_xp_events e
                    where e.kind = 'mission' and e.ref = dm.id::text and e.branch_name = p_branch)
       and not exists (select 1 from public.coach_xp_events e
                        where e.kind = 'mission_back' and e.ref = dm.id::text and e.branch_name = p_branch)
       and not exists (select 1 from public.attendance_logs a
                        where a.user_id = dm.member_user_id and not coalesce(a.is_duplicate, false)
                          and a.checked_in_at >= (dm.day + 1)::timestamp at time zone 'Asia/Seoul' and a.checked_in_at < v_d0)
  ), mn as (
    -- 매뉴얼 1장 서명(판이 바뀌어 다시 서명하면 다시)
    select r.user_id as coach, r.book, r.chapter, r.version
      from public.coach_manual_reads r
     where r.signed_at >= v_d0 and r.signed_at < v_d1
       and exists (select 1 from public._strategy_branch_staff(p_branch) s where s.user_id = r.user_id)
       and not coalesce(public._strategy_hq(r.user_id), false)
       and not exists (select 1 from public.coach_xp_events e
                        where e.coach_user_id = r.user_id and e.kind = 'manual' and e.day <> p_day
                          and e.ref = r.book || ':' || r.chapter || ':' || coalesce(r.version, 1)::text)
  ), ev as (
    select fx.coach, 'first'::text as kind, fx.user_id as member, ''::text as ref, k.first_xp as base, '{}'::jsonb as info
      from fx cross join k
    union all
    select fb.coach, 'first_back', fb.user_id, '', k.first_back_xp, jsonb_build_object('first_day', fb.first_d)
      from fb cross join k
    union all
    select cb.coach, 'comeback', cb.user_id, '', k.comeback_xp, jsonb_build_object('gap', cb.gap)
      from cb cross join k
    union all
    select hm.coach, 'starter', st.user_id, st.reached_on::text, k.starter_xp,
           jsonb_build_object('reached_on', st.reached_on, 'share', hm.share)
      from st join hm on hm.user_id = st.user_id cross join k
    union all
    select hm.coach, stay.kind, stay.user_id, '', stay.xp,
           jsonb_build_object('months', stay.months, 'since', stay.since, 'share', hm.share)
      from stay join hm on hm.user_id = stay.user_id
    union all
    select hm.coach, case when rn.paid_count = 2 then 'renew_first' else 'renew' end, rn.user_id, rn.last_paid_on::text,
           case when rn.paid_count = 2 then k.renew_first_xp else k.renew_xp end,
           jsonb_build_object('paid_on', rn.last_paid_on, 'count', rn.paid_count, 'share', hm.share)
      from rn join hm on hm.user_id = rn.user_id cross join k
    union all
    select ms.coach, 'mission', ms.member_user_id, ms.id::text, k.mission_xp, jsonb_build_object('mission', ms.kind)
      from ms cross join k
    union all
    select mb.coach, 'mission_back', mb.member_user_id, mb.id::text, k.mission_back_xp, jsonb_build_object('mission_day', mb.mission_day)
      from mb cross join k
    union all
    select mn.coach, 'manual', null::uuid, mn.book || ':' || mn.chapter || ':' || coalesce(mn.version, 1)::text, k.manual_xp,
           jsonb_build_object('book', mn.book, 'chapter', mn.chapter)
      from mn cross join k
  )
  insert into public.coach_xp_events (day, branch_name, coach_user_id, kind, member_user_id, ref, base_xp, mult, xp, info)
  select p_day, p_branch, ev.coach, ev.kind, ev.member, ev.ref, ev.base, mu.mult, round(ev.base * mu.mult)::integer, ev.info
    from ev cross join lateral (select public._coach_xp_mult(ev.coach, p_day) as mult) mu
   where ev.base > 0 and ev.coach is not null;
  get diagnostics v_n = row_count;
  v_events := v_events + v_n;

  -- ④ 주간 — 일요일에 이번 주(월~일) 내 시간 하루 평균을 앞 4주 평균 · 앞 7주 최고와 비교(그 주 근무 2일 이상만 셈)
  if extract(dow from p_day)::integer = 0 then
    with wk as (
      select d.coach_user_id as coach, (p_day - d.day) / 7 as w, avg(d.visitors)::numeric as av
        from public.coach_xp_days d
       where d.branch_name = p_branch and d.day between p_day - 55 and p_day
       group by d.coach_user_id, (p_day - d.day) / 7
      having count(*) >= 2
    ), cmp as (
      select w0.coach, w0.av as this_av,
             (select avg(z.av) from wk z where z.coach = w0.coach and z.w between 1 and 4) as prev4,
             (select count(*) from wk z where z.coach = w0.coach and z.w between 1 and 4) as n4,
             (select max(z.av) from wk z where z.coach = w0.coach and z.w between 1 and 7) as best,
             (select count(*) from wk z where z.coach = w0.coach and z.w between 1 and 7) as n7
        from wk w0
       where w0.w = 0
    ), pick as (
      select cmp.*,
             case when cmp.n7 >= 4 and cmp.this_av > cmp.best then 'week_best' else 'week_up' end as kind
        from cmp
       where cmp.n4 >= 2 and cmp.this_av > cmp.prev4
    )
    insert into public.coach_xp_events (day, branch_name, coach_user_id, kind, ref, base_xp, mult, xp, info)
    select p_day, p_branch, pick.coach, pick.kind, (p_day - 6)::text, b.base, mu.mult, round(b.base * mu.mult)::integer,
           jsonb_build_object('avg', round(pick.this_av, 1), 'prev4', round(pick.prev4, 1), 'best', round(pick.best, 1))
      from pick
      cross join lateral (select case when pick.kind = 'week_best' then coalesce((x ->> 'week_best')::integer, 200)
                                      else coalesce((x ->> 'week_up')::integer, 100) end as base) b
      cross join lateral (select public._coach_xp_mult(pick.coach, p_day) as mult) mu
     where b.base > 0;
    get diagnostics v_n = row_count;
    v_events := v_events + v_n;
  end if;

  return jsonb_build_object('ok', true, 'day', p_day, 'days', v_days, 'events', v_events, 'award', true);
end
$$;

-- 5) 매일 — 켠 지점마다 어제(KST)
create or replace function public.coach_xp_run(p_day date default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_day date := coalesce(p_day, (now() at time zone 'Asia/Seoul')::date - 1);
  b text;
  v_out jsonb := '[]'::jsonb;
  v_res jsonb;
begin
  for b in select jsonb_array_elements_text(coalesce(public._coach_xp_conf() -> 'branches', '[]'::jsonb)) loop
    begin
      v_out := v_out || jsonb_build_array(jsonb_build_object('branch', b, 'build', public.coach_xp_build(b, v_day)));
    exception when others then
      v_out := v_out || jsonb_build_array(jsonb_build_object('branch', b, 'error', left(sqlerrm, 300)));
    end;
  end loop;
  v_res := jsonb_build_object('day', v_day, 'branches', v_out);
  insert into public.coach_xp_runs (day, result) values (v_day, v_res);
  delete from public.coach_xp_runs where ran_at < now() - interval '120 days';
  return v_res;
end
$$;

-- 6) 코치님 한 분 카드(레벨 · 이번 달 · 어제 받은 줄 · 14일 · 종류별)
create or replace function public._coach_xp_card(_branch text, _coach uuid, _today date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_total bigint;
  v_level integer;
  v_m0 date := date_trunc('month', _today)::date;
  v_out jsonb;
begin
  select coalesce(sum(e.xp), 0) into v_total from public.coach_xp_events e where e.coach_user_id = _coach;
  v_level := public._coach_xp_level(v_total);

  select jsonb_build_object(
    'coach', _coach,
    'name', coalesce(
      (select nullif(trim(s.name), '') from public.ops_staff s
        where s.user_id = _coach and s.branch_name = _branch order by s.active desc limit 1),
      (select nullif(trim(p.name), '') from public.profiles p where p.user_id = _coach),
      '코치'),
    'total', v_total,
    'level', v_level,
    'level_from', 50 * v_level * (v_level - 1),
    'level_to', 50 * (v_level + 1) * v_level,
    'month_xp', (select coalesce(sum(e.xp), 0) from public.coach_xp_events e where e.coach_user_id = _coach and e.day >= v_m0),
    'week_xp', (select coalesce(sum(e.xp), 0) from public.coach_xp_events e
                 where e.coach_user_id = _coach and e.day between _today - 7 and _today - 1),
    'yesterday', jsonb_build_object(
      'day', _today - 1,
      'xp', (select coalesce(sum(e.xp), 0) from public.coach_xp_events e where e.coach_user_id = _coach and e.day = _today - 1),
      'worked', exists (select 1 from public.coach_xp_days d where d.coach_user_id = _coach and d.day = _today - 1),
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'kind', e.kind, 'xp', e.xp, 'info', e.info, 'member', e.member_user_id,
                 'name', case when e.member_user_id is not null
                              then coalesce(nullif(trim(mp.nickname), ''), nullif(trim(mp.name), ''), '회원') end)
                 order by e.xp desc, e.kind, e.id)
          from public.coach_xp_events e
          left join public.profiles mp on mp.user_id = e.member_user_id
         where e.coach_user_id = _coach and e.day = _today - 1), '[]'::jsonb)),
    'days', (select jsonb_agg(jsonb_build_object('day', _today - 14 + i, 'xp',
                     (select coalesce(sum(e.xp), 0) from public.coach_xp_events e
                       where e.coach_user_id = _coach and e.day = _today - 14 + i)) order by i)
               from generate_series(0, 13) i),
    'kinds', coalesce((
      select jsonb_agg(jsonb_build_object('kind', z.kind, 'xp', z.xp, 'n', z.n) order by z.xp desc, z.kind)
        from (select e.kind, sum(e.xp)::integer as xp, count(*)::integer as n
                from public.coach_xp_events e
               where e.coach_user_id = _coach and e.day >= v_m0
               group by e.kind) z), '[]'::jsonb),
    'grade', jsonb_build_object('key', 'jab', 'name', '잽', 'mult', 1.0)
  ) into v_out;
  return v_out;
end
$$;

-- 7) 보기 — 대표님(본사) = 코치님 모두 · 코치님 = open_date 부터 나만(그 전에는 대표님만)
create or replace function public.coach_xp_me(p_branch text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  c jsonb := public._coach_xp_conf();
  v_hq boolean;
  v_branch text;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_open date := coalesce(nullif(c ->> 'open_date', '')::date, date '2999-01-01');
  v_start date := coalesce(nullif(c ->> 'start_date', '')::date, date '2999-01-01');
  v_preview boolean;
  v_card jsonb := null;
  v_team jsonb := null;
  v_run jsonb := null;
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  v_hq := coalesce(public._strategy_hq(v_me), false);
  if v_hq then
    v_branch := coalesce(
      nullif(trim(p_branch), ''),
      (select p.branch_name from public.profiles p where p.user_id = v_me and public._coach_xp_on(p.branch_name)),
      (select z from jsonb_array_elements_text(coalesce(c -> 'branches', '[]'::jsonb)) z limit 1));
  else
    select p.branch_name into v_branch from public.profiles p where p.user_id = v_me;
    if v_branch is null or not exists (select 1 from public._strategy_branch_staff(v_branch) s where s.user_id = v_me) then
      return jsonb_build_object('on', false);
    end if;
  end if;
  if not public._coach_xp_on(v_branch) then
    return jsonb_build_object('on', false);
  end if;
  v_preview := v_today < v_open;
  if v_preview and not v_hq then
    return jsonb_build_object('on', false, 'preview', true, 'open_date', v_open);
  end if;

  if v_hq then
    -- 근무 시간표가 있는 코치님 + 최근 28일 근무 · 경험치가 있는 코치님(본사 빼고)
    select coalesce(jsonb_agg(z.card order by (z.card ->> 'total')::bigint desc, z.card ->> 'name'), '[]'::jsonb)
      into v_team
      from (
        select public._coach_xp_card(v_branch, s.coach, v_today) as card
          from (
            select distinct st.user_id as coach
              from public.ops_staff st
              join public.ops_shift_rules r on r.staff_id = st.id and (r.valid_to is null or r.valid_to >= v_today)
             where st.branch_name = v_branch and st.active and st.user_id is not null
               and exists (select 1 from public._strategy_branch_staff(v_branch) b where b.user_id = st.user_id)
            union
            select d.coach_user_id from public.coach_xp_days d where d.branch_name = v_branch and d.day >= v_today - 28
            union
            select e.coach_user_id from public.coach_xp_events e where e.branch_name = v_branch
          ) s
         where not coalesce(public._strategy_hq(s.coach), false)
      ) z;
    select jsonb_build_object('ran_at', r.ran_at, 'day', r.day,
                              'error', (select bool_or(b ? 'error') from jsonb_array_elements(r.result -> 'branches') b))
      into v_run
      from public.coach_xp_runs r
     order by r.ran_at desc
     limit 1;
  else
    v_card := public._coach_xp_card(v_branch, v_me, v_today);
  end if;

  return jsonb_build_object(
    'on', true,
    'role', case when v_hq then 'admin' else 'coach' end,
    'branch', v_branch,
    'today', v_today,
    'preview', v_preview,
    'open_date', v_open,
    'start_date', v_start,
    'built', exists (select 1 from public.coach_xp_runs r where r.day = v_today - 1),
    'me', v_card,
    'team', v_team,
    'rules', coalesce(c -> 'xp', '{}'::jsonb),
    'last_run', v_run);
end
$$;

comment on function public.coach_xp_build(text, date, boolean) is '코치 경험치 — 그날 내 시간 숫자(coach_xp_days) · 경험치 줄(coach_xp_events)을 다시 센다. p_award=false 면 숫자만. 2026-12-17';
comment on function public.coach_xp_me(text) is '코치 경험치 · 레벨 보기 — 본사 = 코치님 모두 · 코치님 = open_date 부터 나만. 2026-12-17';

revoke all on function public._coach_xp_conf() from public, anon, authenticated;
revoke all on function public._coach_xp_on(text) from public, anon, authenticated;
revoke all on function public._coach_xp_level(bigint) from public, anon, authenticated;
revoke all on function public._coach_xp_mult(uuid, date) from public, anon, authenticated;
revoke all on function public._coach_xp_mine(text, date) from public, anon, authenticated;
revoke all on function public._coach_xp_home(text, date, uuid[]) from public, anon, authenticated;
revoke all on function public.coach_xp_build(text, date, boolean) from public, anon, authenticated;
revoke all on function public.coach_xp_run(date) from public, anon, authenticated;
revoke all on function public._coach_xp_card(text, uuid, date) from public, anon, authenticated;
revoke all on function public.coach_xp_me(text) from public, anon;
grant execute on function public.coach_xp_me(text) to authenticated;

-- 8) 매일 06:44 KST(1단계 리포트 06:40 뒤 · 비어 있는 분)
do $do$
begin
  if exists (select 1 from cron.job where jobname = 'coach-xp') then
    perform cron.unschedule('coach-xp');
  end if;
  perform cron.schedule('coach-xp', '44 21 * * *', 'select public.coach_xp_run();');
end
$do$;

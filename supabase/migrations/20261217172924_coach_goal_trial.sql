-- 코치 목표 설정 · 체험 · 상담 10초 기록 (2026-12-17 · 20261217144153_coach_xp_grade.sql 뒤 · 문서 94)
--
-- 대표님 12/17 「진행. 아직 앱에 적용은 하지말자」 → 12/19 「레벨은 그대로 1/1 공개하고 목표도 1/1에 같이 넣자」 — 12/19 운영 DB 적용 · 코치님은 2027-01-01 부터.
--   적용 전 확인: coach_xp_build · _coach_xp_grade_calc 운영 본문 md5 = 20261217142827_coach_xp_fair.sql · 20261217144153_coach_xp_grade.sql 판(12/17 · 12/19 같음)
--   · 운영 DB 되돌림 시험 — 12/12~18 경험치를 옛 · 새 함수로 다시 세어 94건 · 3,726 같음 · 등급 6명 같음 · 목표 계산 오류 없음.
--
-- ① 체험 · 상담 10초 기록 coach_trials — 코치님 앱에서 체험/상담 · 이름 · 번호 뒤 4자리 · 날짜(오늘부터 7일 전까지).
--   손님 전화번호 전체는 두지 않는다(뒤 4자리만). 그 지점 첫 결제(leader_member_flags.first_paid_on)가 체험 · 상담 날부터 14일 안인 회원 중
--   앱 전화번호 뒤 4자리가 같은 사람(뒤 4자리를 안 적었으면 띄어쓰기 뺀 이름이 같은 사람)을 「등록」으로 본다(_coach_trial_match · 이름도 같으면 먼저).
--   등록한 날 뒤에 적은 기록은 인정하지 않는다(등록을 보고 나중에 적는 일을 막으려고).
--   경험치 trial_join 150 — 등록이 보인 날(lag_days 안) 한 번 · 같은 손님을 여러 코치님이 적었으면 나눈다(같은 코치님 기록 여럿이면 한 번).
--   등급 다섯째 비율 「체험 · 상담 뒤 등록」 — 지점 기록(등록했거나 14일 + lag_days 가 지난 것)이 12주에 trial.grade_min(20)건이 되면 넣는다.
--     그 전에는 무게 0 — 지금 등급 점수는 하나도 바뀌지 않는다. 넣으면 grade.weight.trial 0.15(다른 넷 1.0 과 합쳐 나눔) · 기준 grade.base.trial 0.4(4/1 다시 맞춤).
-- ② 목표 coach_goals — 달마다 1~3개: 재등록 · 신규 정착 · 체험 · 상담 뒤 등록 ○명(내 시간에 온 적 있는 회원 · 같은 시간 코치님도 각자 셈)
--   · 출석 평소 대비 ○% · 매뉴얼 ○장.
--   추천 = 지난 4주(경험치를 세기 시작한 날부터)를 한 달(30일)로 늘린 값 × 1.1(반올림 · 지난 값보다 적지 않게 · 1 이상 · 지난 값이 없으면 체험 2 · 매뉴얼 4)
--   · 출석은 105%(평소 대비 10%는 너무 커서).
--   「어떻게」 한 줄(코치님은 꼭 · 4~60자) · 다음 달 목표는 25일부터 · 그달 7일까지 고친다(그 뒤로는 대표님만) · 코치님이 숫자 · 어떻게를 고치면 대표님 확인을 다시.
--   대표님 확인 = 응원 한 줄 · 숫자 고치기(코치님이 처음 고른 숫자는 coach_target 에 남김).
--   그달 마지막 날 몫에서 판정(result · achieved): 하나 이루면 goal 100 · 고른 목표를 모두 이룬 달이 석 달 이어지면 goal_streak 200 더(넷째 달부터도 이어지면 또).
-- ③ 팀 목표 coach_team_goals — 지점 「이번 달 재등록 ○명」(대표님이 정함 · 추천 = 지난달 × 1.1) · 이루면 그달 근무한 코치님 모두 team_goal 200.
--   재등록 수 = leader_member_flags 에서 결제 2번째 이상이고 마지막 결제일이 그달인 회원(_coach_team_renew).
-- 경험치는 모두 그날 등급 배수를 곱한다(_coach_xp_mult). 계산은 coach_xp_build 끝의 한 줄(_coach_goal_build) — 그날을 다시 세도 같은 값.
-- 보기 · 고치기는 함수로만: coach_goal_me · coach_goal_save · coach_goal_confirm · coach_team_goal_save · coach_trial_add · coach_trial_remove.

-- 1) 설정 — 이미 있는 값은 그대로 두고 없는 것만 더한다
update public.app_settings
   set value = value
     || jsonb_build_object('xp',
          jsonb_build_object('trial_join', 150, 'goal', 100, 'goal_streak', 200, 'team_goal', 200)
          || coalesce(value -> 'xp', '{}'::jsonb))
     || jsonb_build_object('goal',
          jsonb_build_object(
            'start', '2027-01-01',
            'max', 3,
            'up', 1.1,
            'attend', 105,
            'set_from', 25,
            'lock_day', 7,
            'streak', 3,
            'defaults', jsonb_build_object('trial', 2, 'manual', 4),
            'note', '목표 — start 달부터 · 달마다 1~max 개(재등록 · 정착 · 체험 · 상담 뒤 등록 ○명 = 내 시간에 온 적 있는 회원 · 출석 평소 대비 ○% · 매뉴얼 ○장) · 추천 = 지난 4주를 한 달로 × up(반올림 · 지난 값 이상 · 1 이상 · 없으면 defaults) · 출석 추천 attend % · 다음 달 것은 set_from 일부터 · 그달 lock_day 일까지 고침(그 뒤 대표님만) · 그달 마지막 날 판정: 하나 이루면 xp.goal · streak 달 연속 모두 이루면 xp.goal_streak 더 · 팀 목표(지점 재등록) 이루면 그달 근무한 코치님 모두 xp.team_goal')
          || coalesce(value -> 'goal', '{}'::jsonb))
     || jsonb_build_object('trial',
          jsonb_build_object(
            'days', 14,
            'back_days', 7,
            'per_day', 30,
            'grade_min', 20,
            'note', '체험 · 상담 10초 기록 — 이름 · 번호 뒤 4자리(전화번호 전체는 두지 않음) · 날짜는 오늘부터 back_days 일 전까지 · 하루 per_day 명까지 · days 일 안 그 지점 첫 결제 + 뒤 4자리(없으면 이름)가 같은 회원 = 등록(등록한 날 뒤에 적은 기록은 빼고) → xp.trial_join(적은 코치님끼리 나눔) · 지점 기록(등록 · days + lag_days 지남)이 12주에 grade_min 건이 되면 등급 다섯째 비율(grade.base.trial · grade.weight.trial)')
          || coalesce(value -> 'trial', '{}'::jsonb))
 where key = 'coach_xp';

update public.app_settings
   set value = jsonb_set(
                 jsonb_set(value, '{grade,base}', jsonb_build_object('trial', 0.4) || coalesce(value #> '{grade,base}', '{}'::jsonb)),
                 '{grade,weight}', jsonb_build_object('trial', 0.15) || coalesce(value #> '{grade,weight}', '{}'::jsonb))
 where key = 'coach_xp' and value ? 'grade';

-- 2) 표 — 모두 함수로만 읽고 쓴다(RLS 켜고 권한 없음)
create table if not exists public.coach_trials (
  id uuid primary key default gen_random_uuid(),
  branch_name text not null,
  coach_user_id uuid not null,
  kind text not null check (kind in ('trial', 'consult')),
  name text not null check (char_length(name) between 1 and 20),
  last4 text check (last4 is null or last4 ~ '^[0-9]{4}$'),
  visited_on date not null,
  note text check (note is null or char_length(note) <= 60),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid
);
create index if not exists coach_trials_branch_day on public.coach_trials (branch_name, visited_on) where removed_at is null;
create index if not exists coach_trials_coach_day on public.coach_trials (coach_user_id, visited_on);
alter table public.coach_trials enable row level security;
revoke all on public.coach_trials from anon, authenticated;
comment on table public.coach_trials is
  '체험 · 상담 10초 기록 — 코치님 · 데스크가 앱에서 적는다(coach_trial_add). 이름 · 번호 뒤 4자리만(전화번호 전체는 두지 않음). 14일 안 그 지점 첫 결제 + 뒤 4자리(없으면 이름)가 같은 회원 = 등록(_coach_trial_match) → 코치 경험치 trial_join · 등급 다섯째 비율. 문서 94';

create table if not exists public.coach_goals (
  id uuid primary key default gen_random_uuid(),
  month date not null check (month = date_trunc('month', month)::date),
  branch_name text not null,
  coach_user_id uuid not null,
  kind text not null check (kind in ('renew', 'starter', 'trial', 'attend', 'manual')),
  target numeric(6, 1) not null check (target > 0),
  coach_target numeric(6, 1),
  suggested numeric(6, 1),
  base numeric(8, 1),
  how text not null default '' check (char_length(how) <= 60),
  cheer text check (cheer is null or char_length(cheer) <= 60),
  confirmed_at timestamptz,
  confirmed_by uuid,
  result numeric(8, 1),
  achieved boolean,
  judged_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (coach_user_id, month, kind)
);
create index if not exists coach_goals_branch_month on public.coach_goals (branch_name, month);
alter table public.coach_goals enable row level security;
revoke all on public.coach_goals from anon, authenticated;
comment on table public.coach_goals is
  '코치 목표 — 달마다 1~3개(coach_goal_save). target = 지금 목표(대표님이 고치면 바뀜) · coach_target = 코치님이 고른 숫자 · suggested · base = 고를 때 추천 · 지난 4주 한 달 값 · how = 「어떻게」 한 줄 · cheer = 대표님 응원 한 줄 · 그달 마지막 날 몫에서 result · achieved(_coach_goal_build). 문서 94';

create table if not exists public.coach_team_goals (
  month date not null check (month = date_trunc('month', month)::date),
  branch_name text not null,
  kind text not null default 'renew' check (kind in ('renew')),
  target integer not null check (target between 1 and 500),
  note text check (note is null or char_length(note) <= 60),
  result integer,
  achieved boolean,
  judged_at timestamptz,
  set_by uuid,
  updated_at timestamptz not null default now(),
  primary key (month, branch_name)
);
alter table public.coach_team_goals enable row level security;
revoke all on public.coach_team_goals from anon, authenticated;
comment on table public.coach_team_goals is
  '지점 팀 목표 — 「이번 달 재등록 ○명」(대표님 coach_team_goal_save) · 그달 마지막 날 몫에서 result · achieved → 그달 근무한 코치님 모두 경험치 team_goal. 문서 94';

-- 3) 안쪽 도우미

-- 코치님 이름 — 운영본부 이름 먼저
create or replace function public._coach_goal_name(_branch text, _coach uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select nullif(trim(s.name), '') from public.ops_staff s
      where s.user_id = _coach and s.branch_name = _branch order by s.active desc limit 1),
    (select nullif(trim(p.name), '') from public.profiles p where p.user_id = _coach),
    '코치')
$$;

-- 이 지점 코치님 — 근무표가 살아 있거나 최근 28일 근무(대표님 · 관리자 빼고)
create or replace function public._coach_goal_coaches(_branch text, _today date)
returns table (coach uuid)
language sql
stable
security definer
set search_path = public
as $$
  select s.coach
    from (
      select distinct st.user_id as coach
        from public.ops_staff st
        join public.ops_shift_rules r on r.staff_id = st.id and (r.valid_to is null or r.valid_to >= _today)
       where st.branch_name = _branch and st.active and st.user_id is not null
         and exists (select 1 from public._strategy_branch_staff(_branch) b where b.user_id = st.user_id)
      union
      select d.coach_user_id from public.coach_xp_days d where d.branch_name = _branch and d.day >= _today - 28
    ) s
   where not coalesce(public._strategy_hq(s.coach), false)
$$;

-- 목표 숫자 범위 — 출석 90~150% · 매뉴얼 1~40장 · 사람 1~60명(정수)
create or replace function public._coach_goal_target_ok(_kind text, _target numeric)
returns boolean
language sql
immutable
set search_path = public
as $$
  select _target is not null and _target = round(_target) and case _kind
    when 'attend' then _target between 90 and 150
    when 'manual' then _target between 1 and 40
    when 'renew' then _target between 1 and 60
    when 'starter' then _target between 1 and 60
    when 'trial' then _target between 1 and 60
    else false end
$$;

-- 체험 · 상담 → 등록 짝 — 기록마다 한 명(뒤 4자리 같은 사람 · 뒤 4자리가 없으면 이름 같은 사람 · 이름도 같으면 먼저 · 일찍 결제한 사람 먼저)
create or replace function public._coach_trial_match(_branch text, _upto date)
returns table (trial_id uuid, coach uuid, user_id uuid, paid_on date)
language sql
stable
security definer
set search_path = public
as $$
  with w as (
    select greatest(1, least(60, coalesce((public._coach_xp_conf() -> 'trial' ->> 'days')::integer, 14))) as d
  ), t as (
    select t.id, t.coach_user_id, t.visited_on, t.last4,
           regexp_replace(t.name, '\s', '', 'g') as nm,
           (t.created_at at time zone 'Asia/Seoul')::date as made_on
      from public.coach_trials t
     where t.branch_name = _branch and t.removed_at is null and t.visited_on <= _upto
  ), n as (
    -- 그 지점 첫 결제 회원 — 앱 전화번호 뒤 4자리 · 띄어쓰기 뺀 이름
    select f.user_id, f.first_paid_on as paid_on,
           right(regexp_replace(coalesce(p.phone_number, ''), '\D', '', 'g'), 4) as l4,
           regexp_replace(coalesce(p.name, ''), '\s', '', 'g') as nm
      from public.leader_member_flags f
      join public._coach_daily_members(_branch) mm on mm.user_id = f.user_id
      join public.profiles p on p.user_id = f.user_id
     where f.branch_name = _branch
       and f.first_paid_on between (select min(t.visited_on) from t) and _upto
  )
  select distinct on (t.id) t.id, t.coach_user_id, n.user_id, n.paid_on
    from t
    cross join w
    join n on n.paid_on between t.visited_on and t.visited_on + w.d
          and t.made_on <= n.paid_on
          and ((t.last4 is not null and n.l4 = t.last4)
               or (t.last4 is null and n.nm <> '' and n.nm = t.nm))
   order by t.id, (n.nm = t.nm) desc, n.paid_on, n.user_id
$$;

-- 목표 숫자 — 그 기간 내 시간 출석(평소 대비) · 정착 · 재등록 · 체험 · 상담 뒤 등록(회원 수) · 매뉴얼(장)
create or replace function public._coach_goal_values(_branch text, _coach uuid, _from date, _to date)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
           'from', _from, 'to', _to,
           'visitors', a.v, 'usual', round(a.e, 1),
           'attend', case when a.e > 0 then round(a.v / a.e, 3) end,
           'starter', ev.starter, 'renew', ev.renew, 'trial', ev.trial, 'manual', ev.manual)
    from (select coalesce(sum(d.visitors), 0)::numeric as v, coalesce(sum(d.expected), 0)::numeric as e
            from public.coach_xp_days d
           where d.coach_user_id = _coach and d.branch_name = _branch
             and d.day between _from and _to and d.expected is not null) a,
         (select count(distinct e.member_user_id) filter (where e.kind = 'starter') as starter,
                 count(distinct e.member_user_id) filter (where e.kind in ('renew', 'renew_first')) as renew,
                 count(distinct e.member_user_id) filter (where e.kind = 'trial_join') as trial,
                 count(*) filter (where e.kind = 'manual') as manual
            from public.coach_xp_events e
           where e.coach_user_id = _coach and e.branch_name = _branch and e.day between _from and _to) ev
$$;

-- 지점 재등록 수 — 결제 2번째 이상 · 마지막 결제일이 그 기간
create or replace function public._coach_team_renew(_branch text, _from date, _to date)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::integer
    from public.leader_member_flags f
    join public._coach_daily_members(_branch) mm on mm.user_id = f.user_id
   where f.branch_name = _branch and f.paid_count >= 2 and f.last_paid_on between _from and _to
$$;

-- 앞달부터 거꾸로 — 고른 목표를 모두 이룬 달이 몇 달 이어졌나(이번 달 빼고)
create or replace function public._coach_goal_streak(_coach uuid, _month date)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_m date := (date_trunc('month', _month) - interval '1 month')::date;
  v_n integer := 0;
  v_ok boolean;
begin
  for i in 1..24 loop
    select count(*) > 0 and bool_and(coalesce(gl.achieved, false)) into v_ok
      from public.coach_goals gl
     where gl.coach_user_id = _coach and gl.month = v_m;
    exit when not coalesce(v_ok, false);
    v_n := v_n + 1;
    v_m := (v_m - interval '1 month')::date;
  end loop;
  return v_n;
end
$$;

-- 목표 줄 — _now(그달 지금까지 숫자)가 있으면 지금 값 · 판정이 끝났으면 결과
create or replace function public._coach_goal_list(_branch text, _coach uuid, _month date, _now jsonb)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', gl.id, 'kind', gl.kind, 'target', gl.target, 'coach_target', gl.coach_target,
           'suggested', gl.suggested, 'base', gl.base, 'how', gl.how, 'cheer', gl.cheer,
           'confirmed', gl.confirmed_at is not null,
           'value', case when gl.judged_at is not null then gl.result
                         when _now is null then null
                         when gl.kind = 'attend' then case when (_now ->> 'attend') is null then null
                                                           else round((_now ->> 'attend')::numeric * 100, 1) end
                         else coalesce((_now ->> gl.kind)::numeric, 0) end,
           'achieved', gl.achieved,
           'judged', gl.judged_at is not null)
           order by array_position(array['renew', 'starter', 'trial', 'attend', 'manual'], gl.kind)), '[]'::jsonb)
    from public.coach_goals gl
   where gl.coach_user_id = _coach and gl.branch_name = _branch and gl.month = _month
$$;

-- 코치님 목표 칸 — 지난 4주 한 달 값 · 추천 · 이번 달(지금까지) · 다음 달 · 지난달(결과) · 이어진 달
create or replace function public._coach_goal_card(_branch text, _coach uuid, _today date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  c jsonb := public._coach_xp_conf();
  g jsonb := coalesce(public._coach_xp_conf() -> 'goal', '{}'::jsonb);
  v_start date := coalesce(nullif(c ->> 'start_date', '')::date, date '2999-01-01');
  v_up numeric := greatest(1, least(2, coalesce((g ->> 'up')::numeric, 1.1)));
  v_att numeric := greatest(90, least(150, coalesce((g ->> 'attend')::numeric, 105)));
  v_m0 date := date_trunc('month', _today)::date;
  v_m1 date := (date_trunc('month', _today) + interval '1 month')::date;
  v_mp date := (date_trunc('month', _today) - interval '1 month')::date;
  v_b0 date := greatest(_today - 28, v_start);
  v_b1 date := _today - 1;
  v_days integer;
  v_scale numeric;
  v_base jsonb;
  v_now jsonb;
  v_bm jsonb;
  v_sug jsonb;
begin
  v_days := greatest(0, v_b1 - v_b0 + 1);
  v_scale := case when v_days > 0 then 30.0 / v_days else 0 end;
  v_base := public._coach_goal_values(_branch, _coach, v_b0, v_b1);
  v_now := public._coach_goal_values(_branch, _coach, v_m0, _today - 1);
  -- 지난 4주를 한 달(30일)로 · 출석은 평소 대비 %
  select jsonb_object_agg(k.kind,
           case when k.kind = 'attend'
                then case when (v_base ->> 'attend') is null then null else round((v_base ->> 'attend')::numeric * 100) end
                else round(coalesce((v_base ->> k.kind)::numeric, 0) * v_scale, 1) end)
    into v_bm
    from unnest(array['renew', 'starter', 'trial', 'attend', 'manual']) k(kind);
  -- 추천 = 한 달 값 × up(반올림) · 지난 값보다 적지 않게 · 1 이상 · 지난 값이 없으면 처음 값 · 출석은 attend %
  select jsonb_object_agg(k.kind,
           case when k.kind = 'attend' then v_att
                when coalesce((v_bm ->> k.kind)::numeric, 0) <= 0
                  then greatest(1, coalesce((g -> 'defaults' ->> k.kind)::numeric, 1))
                else greatest(1, ceil((v_bm ->> k.kind)::numeric), round((v_bm ->> k.kind)::numeric * v_up)) end)
    into v_sug
    from unnest(array['renew', 'starter', 'trial', 'attend', 'manual']) k(kind);

  return jsonb_build_object(
    'coach', _coach,
    'name', public._coach_goal_name(_branch, _coach),
    'base', v_bm || jsonb_build_object('days', v_days, 'from', v_b0),
    'suggest', v_sug,
    'this', jsonb_build_object('month', v_m0, 'goals', public._coach_goal_list(_branch, _coach, v_m0, v_now), 'values', v_now),
    'next', jsonb_build_object('month', v_m1, 'goals', public._coach_goal_list(_branch, _coach, v_m1, null)),
    'last', jsonb_build_object('month', v_mp, 'goals', public._coach_goal_list(_branch, _coach, v_mp, null)),
    'streak', public._coach_goal_streak(_coach, v_m0));
end
$$;

-- 팀 목표 칸 — 이번 달(지금까지 재등록) · 다음 달 · 지난달 결과
--   추천: 이번 달 = 지난달 × up · 다음 달 = 지난달과 이번 달(지금까지) 중 큰 쪽 × up(다음 달 목표는 25일부터 정하므로 이번 달이 거의 다 찼다)
create or replace function public._coach_team_goal_json(_branch text, _today date)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with m as (
    select date_trunc('month', _today)::date as m0,
           (date_trunc('month', _today) + interval '1 month')::date as m1,
           (date_trunc('month', _today) - interval '1 month')::date as mp,
           greatest(1, coalesce((public._coach_xp_conf() -> 'goal' ->> 'up')::numeric, 1.1)) as up
  ), lv as (
    select public._coach_team_renew(_branch, m.mp, m.m0 - 1) as last_value,
           public._coach_team_renew(_branch, m.m0, _today) as this_value
      from m
  )
  select jsonb_build_object(
    'month', m.m0,
    'target', t0.target,
    'note', t0.note,
    'value', lv.this_value,
    'last_value', lv.last_value,
    'suggest', greatest(1, round(lv.last_value * m.up)),
    'suggest_next', greatest(1, round(greatest(lv.last_value, lv.this_value) * m.up)),
    'next', case when t1.month is not null then jsonb_build_object('month', t1.month, 'target', t1.target, 'note', t1.note) end,
    'last', case when tp.month is not null
                 then jsonb_build_object('month', tp.month, 'target', tp.target, 'value', tp.result, 'achieved', tp.achieved) end)
  from m
  cross join lv
  left join public.coach_team_goals t0 on t0.branch_name = _branch and t0.month = m.m0
  left join public.coach_team_goals t1 on t1.branch_name = _branch and t1.month = m.m1
  left join public.coach_team_goals tp on tp.branch_name = _branch and tp.month = m.mp
$$;

-- 체험 · 상담 기록 줄 — 최근 45일 · _who 가 있으면 그 코치님이 맡았거나 적은 것만
--   status: joined(등록) · waiting(기다리는 중 — left = 14일까지 남은 날 · 0 이면 등록 확인 중) · expired(14일 + lag_days 지남)
create or replace function public._coach_trial_rows(_branch text, _who uuid, _today date)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with w as (
    select greatest(1, least(60, coalesce((public._coach_xp_conf() -> 'trial' ->> 'days')::integer, 14))) as d,
           greatest(0, least(14, coalesce((public._coach_xp_conf() ->> 'lag_days')::integer, 3))) as lag
  ), m as (
    select * from public._coach_trial_match(_branch, _today)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', t.id, 'kind', t.kind, 'name', t.name, 'last4', t.last4, 'day', t.visited_on, 'note', t.note,
           'coach', t.coach_user_id, 'coach_name', public._coach_goal_name(_branch, t.coach_user_id),
           'mine', t.created_by = auth.uid(),
           'made', (t.created_at at time zone 'Asia/Seoul')::date,
           'status', case when coalesce(ev.member_user_id, m.user_id) is not null then 'joined'
                          when t.visited_on + w.d + w.lag < _today then 'expired'
                          else 'waiting' end,
           'paid_on', coalesce(ev.paid_on, m.paid_on),
           'member', coalesce(ev.member_user_id, m.user_id),
           'left', case when coalesce(ev.member_user_id, m.user_id) is null then greatest(0, t.visited_on + w.d - _today) end,
           'xp', ev.xp)
           order by t.visited_on desc, t.created_at desc), '[]'::jsonb)
    from public.coach_trials t
    cross join w
    left join m on m.trial_id = t.id
    -- 이미 받은 경험치(그 기록을 쓴 줄)가 있으면 그 회원 · 그 결제일로 보인다
    left join lateral (
      select e.member_user_id, nullif(e.info ->> 'paid_on', '')::date as paid_on, sum(e.xp) over () as xp
        from public.coach_xp_events e
       where e.kind = 'trial_join' and e.branch_name = _branch and e.coach_user_id = t.coach_user_id
         and coalesce(e.info -> 'trials', '[]'::jsonb) ? t.id::text
       order by e.day
       limit 1) ev on true
   where t.branch_name = _branch and t.removed_at is null and t.visited_on >= _today - 45
     and (_who is null or t.coach_user_id = _who or t.created_by = _who)
$$;

-- 경험치 더하기 — coach_xp_build 끝에서 부른다(그날 줄을 지우고 다시 세므로 다시 불러도 같은 값)
--   매일: 체험 · 상담 뒤 등록 · 그달 마지막 날: 목표 판정 → goal · goal_streak · team_goal
create or replace function public._coach_goal_build(_branch text, _day date)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  c jsonb := public._coach_xp_conf();
  x jsonb := coalesce(public._coach_xp_conf() -> 'xp', '{}'::jsonb);
  g jsonb := coalesce(public._coach_xp_conf() -> 'goal', '{}'::jsonb);
  v_start date := coalesce(nullif(c ->> 'start_date', '')::date, date '2999-01-01');
  v_lag integer := greatest(0, least(14, coalesce((c ->> 'lag_days')::integer, 3)));
  v_gstart date := date_trunc('month', coalesce(nullif(g ->> 'start', '')::date, date '2999-01-01'))::date;
  v_streak integer := greatest(2, coalesce((g ->> 'streak')::integer, 3));
  v_m0 date := date_trunc('month', _day)::date;
  v_n integer := 0;
  v_k integer;
  r record;
  v_val jsonb;
  v_v numeric;
begin
  if _branch is null or _day is null then
    return 0;
  end if;

  -- ① 체험 · 상담 뒤 등록 — 등록이 처음 보인 날(lag_days 안) · 그 손님을 적은 코치님끼리 나눔(같은 코치님 기록 여럿이면 한 번)
  --   회원 한 명 · 기록 하나는 한 번만(info.trials = 쓴 기록) — 뒤 4자리가 같은 사람이 먼저 등록해 짝이 바뀌어도 두 번 받지 않는다
  with tm as (
    select m.coach, m.user_id, m.paid_on, m.trial_id
      from public._coach_trial_match(_branch, _day) m
     where m.paid_on between greatest(v_start, _day - v_lag) and _day
       and not coalesce(public._strategy_hq(m.coach), false)
       and not exists (select 1 from public.coach_xp_events e
                        where e.kind = 'trial_join' and e.branch_name = _branch
                          and (e.member_user_id = m.user_id
                               or coalesce(e.info -> 'trials', '[]'::jsonb) ? m.trial_id::text))
  ), tc as (
    select tm.coach, tm.user_id, min(tm.paid_on) as paid_on,
           jsonb_agg(tm.trial_id::text order by tm.trial_id) as trials
      from tm
     group by tm.coach, tm.user_id
  ), tn as (
    select tc.coach, tc.user_id, tc.paid_on, tc.trials, count(*) over (partition by tc.user_id) as n from tc
  )
  insert into public.coach_xp_events (day, branch_name, coach_user_id, kind, member_user_id, ref, base_xp, mult, xp, info)
  select _day, _branch, tn.coach, 'trial_join', tn.user_id, tn.paid_on::text, b.base, mu.mult,
         round(b.base::numeric / tn.n * mu.mult)::integer,
         jsonb_build_object('paid_on', tn.paid_on, 'trials', tn.trials)
           || case when tn.n > 1 then jsonb_build_object('split', tn.n) else '{}'::jsonb end
    from tn
    cross join lateral (select coalesce((x ->> 'trial_join')::integer, 150) as base) b
    cross join lateral (select public._coach_xp_mult(tn.coach, _day) as mult) mu
   where b.base > 0 and round(b.base::numeric / tn.n * mu.mult) >= 1;
  get diagnostics v_k = row_count;
  v_n := v_n + v_k;

  -- ② 그달 마지막 날만 — 목표 · 석 달 연속 · 팀 목표
  if (_day + 1) <> (date_trunc('month', _day) + interval '1 month')::date or v_m0 < v_gstart then
    return v_n;
  end if;

  for r in select gl.id, gl.coach_user_id, gl.kind, gl.target
             from public.coach_goals gl
            where gl.branch_name = _branch and gl.month = v_m0 loop
    v_val := public._coach_goal_values(_branch, r.coach_user_id, v_m0, _day);
    v_v := case when r.kind = 'attend' then round(coalesce((v_val ->> 'attend')::numeric, 0) * 100, 1)
                else coalesce((v_val ->> r.kind)::numeric, 0) end;
    update public.coach_goals
       set result = v_v, achieved = (v_v >= r.target), judged_at = now()
     where id = r.id;
  end loop;

  insert into public.coach_xp_events (day, branch_name, coach_user_id, kind, ref, base_xp, mult, xp, info)
  select _day, _branch, gl.coach_user_id, 'goal', gl.id::text, b.base, mu.mult, round(b.base * mu.mult)::integer,
         jsonb_build_object('goal', gl.kind, 'target', gl.target, 'value', gl.result, 'month', v_m0)
    from public.coach_goals gl
    cross join lateral (select coalesce((x ->> 'goal')::integer, 100) as base) b
    cross join lateral (select public._coach_xp_mult(gl.coach_user_id, _day) as mult) mu
   where gl.branch_name = _branch and gl.month = v_m0 and gl.achieved
     and b.base > 0 and not coalesce(public._strategy_hq(gl.coach_user_id), false);
  get diagnostics v_k = row_count;
  v_n := v_n + v_k;

  -- 고른 목표를 모두 이룬 달이 streak 달 이어짐(이번 달 포함) — 넷째 달부터도 이어지면 또
  insert into public.coach_xp_events (day, branch_name, coach_user_id, kind, ref, base_xp, mult, xp, info)
  select _day, _branch, s.coach, 'goal_streak', v_m0::text, b.base, mu.mult, round(b.base * mu.mult)::integer,
         jsonb_build_object('months', s.months, 'month', v_m0)
    from (
      select gl.coach_user_id as coach, 1 + public._coach_goal_streak(gl.coach_user_id, v_m0) as months
        from public.coach_goals gl
       where gl.branch_name = _branch and gl.month = v_m0
       group by gl.coach_user_id
      having bool_and(coalesce(gl.achieved, false))
    ) s
    cross join lateral (select coalesce((x ->> 'goal_streak')::integer, 200) as base) b
    cross join lateral (select public._coach_xp_mult(s.coach, _day) as mult) mu
   where s.months >= v_streak and b.base > 0 and not coalesce(public._strategy_hq(s.coach), false);
  get diagnostics v_k = row_count;
  v_n := v_n + v_k;

  -- 팀 목표 — 지점 이번 달 재등록 · 이루면 그달 근무한 코치님 모두
  update public.coach_team_goals tg
     set result = s.v, achieved = (s.v >= tg.target), judged_at = now()
    from (select public._coach_team_renew(_branch, v_m0, _day) as v) s
   where tg.branch_name = _branch and tg.month = v_m0;
  insert into public.coach_xp_events (day, branch_name, coach_user_id, kind, ref, base_xp, mult, xp, info)
  select _day, _branch, wk.coach, 'team_goal', v_m0::text, b.base, mu.mult, round(b.base * mu.mult)::integer,
         jsonb_build_object('target', tg.target, 'value', tg.result, 'month', v_m0)
    from public.coach_team_goals tg
    join (select distinct d.coach_user_id as coach
            from public.coach_xp_days d
           where d.branch_name = _branch and d.day between v_m0 and _day) wk on true
    cross join lateral (select coalesce((x ->> 'team_goal')::integer, 200) as base) b
    cross join lateral (select public._coach_xp_mult(wk.coach, _day) as mult) mu
   where tg.branch_name = _branch and tg.month = v_m0 and tg.achieved
     and b.base > 0 and not coalesce(public._strategy_hq(wk.coach), false);
  get diagnostics v_k = row_count;
  v_n := v_n + v_k;

  return v_n;
end
$$;

-- 4) 보기 · 고치기

-- 보기 — 본사 = 코치님 모두(목표 · 추천) + 팀 목표 + 체험 · 상담 기록 모두 · 코치님 = open_date 부터 나만
create or replace function public.coach_goal_me(p_branch text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  c jsonb := public._coach_xp_conf();
  g jsonb := coalesce(public._coach_xp_conf() -> 'goal', '{}'::jsonb);
  tc jsonb := coalesce(public._coach_xp_conf() -> 'trial', '{}'::jsonb);
  x jsonb := coalesce(public._coach_xp_conf() -> 'xp', '{}'::jsonb);
  v_hq boolean;
  v_branch text;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_open date := coalesce(nullif(c ->> 'open_date', '')::date, date '2999-01-01');
  v_gstart date := date_trunc('month', coalesce(nullif(g ->> 'start', '')::date, date '2999-01-01'))::date;
  v_m0 date := date_trunc('month', (now() at time zone 'Asia/Seoul')::date)::date;
  v_m1 date := (date_trunc('month', (now() at time zone 'Asia/Seoul')::date) + interval '1 month')::date;
  v_dom integer := extract(day from (now() at time zone 'Asia/Seoul')::date)::integer;
  v_from integer := greatest(1, least(28, coalesce((g ->> 'set_from')::integer, 25)));
  v_lock integer := greatest(1, least(28, coalesce((g ->> 'lock_day')::integer, 7)));
  v_coaches jsonb;
  v_card jsonb := null;
  v_team jsonb := null;
  v_err text := null;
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
  if v_today < v_open and not v_hq then
    return jsonb_build_object('on', false, 'preview', true, 'open_date', v_open);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id', z.coach, 'name', z.name) order by z.name), '[]'::jsonb)
    into v_coaches
    from (select cc.coach, public._coach_goal_name(v_branch, cc.coach) as name
            from public._coach_goal_coaches(v_branch, v_today) cc) z;

  if v_hq then
    select coalesce(jsonb_agg(public._coach_goal_card(v_branch, (cc ->> 'id')::uuid, v_today) order by cc ->> 'name'), '[]'::jsonb)
      into v_team
      from jsonb_array_elements(v_coaches) cc;
    -- 마지막 계산에서 목표 · 체험 기록 부분만 오류가 났나(coach_xp_build 의 goal_error)
    select (select bb -> 'build' ->> 'goal_error'
              from jsonb_array_elements(case when jsonb_typeof(r.result -> 'branches') = 'array'
                                             then r.result -> 'branches' else '[]'::jsonb end) bb
             where bb ->> 'branch' = v_branch and coalesce(bb -> 'build' ? 'goal_error', false)
             limit 1)
      into v_err
      from public.coach_xp_runs r
     order by r.ran_at desc
     limit 1;
  else
    v_card := public._coach_goal_card(v_branch, v_me, v_today);
  end if;

  return jsonb_build_object(
    'on', true,
    'role', case when v_hq then 'admin' else 'coach' end,
    'branch', v_branch,
    'today', v_today,
    'preview', v_today < v_open,
    'open_date', v_open,
    'month', v_m0,
    'next_month', v_m1,
    'goal_start', v_gstart,
    'can_set', jsonb_build_object(
      'this', v_m0 >= v_gstart and (v_hq or v_dom <= v_lock),
      'next', v_m1 >= v_gstart and (v_hq or v_dom >= v_from)),
    'rules', jsonb_build_object(
      'max', greatest(1, least(5, coalesce((g ->> 'max')::integer, 3))),
      'set_from', v_from,
      'lock_day', v_lock,
      'streak', greatest(2, coalesce((g ->> 'streak')::integer, 3)),
      'up', coalesce((g ->> 'up')::numeric, 1.1),
      'attend', coalesce((g ->> 'attend')::numeric, 105),
      'goal_xp', coalesce((x ->> 'goal')::integer, 100),
      'streak_xp', coalesce((x ->> 'goal_streak')::integer, 200),
      'team_xp', coalesce((x ->> 'team_goal')::integer, 200),
      'trial_xp', coalesce((x ->> 'trial_join')::integer, 150),
      'trial_days', greatest(1, least(60, coalesce((tc ->> 'days')::integer, 14))),
      'trial_back', greatest(0, least(30, coalesce((tc ->> 'back_days')::integer, 7)))),
    'coaches', v_coaches,
    'me', v_card,
    'team', v_team,
    'team_goal', public._coach_team_goal_json(v_branch, v_today),
    'trials', public._coach_trial_rows(v_branch, case when v_hq then null else v_me end, v_today),
    'goal_error', v_err);
end
$$;

-- 목표 고르기 — 코치님: 이번 달(lock_day 일까지) · 다음 달(set_from 일부터) · 대표님: 이번 달 · 다음 달 언제든(대신 고르면 확인한 것으로)
--   p_goals = [{kind, target, how}] 1~max 개 · 빠진 종류는 지운다 · 코치님이 숫자 · 어떻게를 바꾸면 대표님 확인을 다시
create or replace function public.coach_goal_save(p_month date, p_goals jsonb, p_coach uuid default null, p_branch text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  g jsonb := coalesce(public._coach_xp_conf() -> 'goal', '{}'::jsonb);
  v_hq boolean;
  v_coach uuid;
  v_branch text;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_m0 date := date_trunc('month', (now() at time zone 'Asia/Seoul')::date)::date;
  v_m1 date := (date_trunc('month', (now() at time zone 'Asia/Seoul')::date) + interval '1 month')::date;
  v_month date := date_trunc('month', p_month)::date;
  v_dom integer := extract(day from (now() at time zone 'Asia/Seoul')::date)::integer;
  v_from integer := greatest(1, least(28, coalesce((g ->> 'set_from')::integer, 25)));
  v_lock integer := greatest(1, least(28, coalesce((g ->> 'lock_day')::integer, 7)));
  v_max integer := greatest(1, least(5, coalesce((g ->> 'max')::integer, 3)));
  v_gstart date := date_trunc('month', coalesce(nullif(g ->> 'start', '')::date, date '2999-01-01'))::date;
  v_card jsonb;
  v_kinds text[] := '{}';
  x jsonb;
  v_kind text;
  v_target numeric;
  v_how text;
  v_n integer := 0;
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  v_hq := coalesce(public._strategy_hq(v_me), false);
  v_coach := coalesce(p_coach, v_me);
  if v_coach <> v_me and not v_hq then
    raise exception '다른 코치님 목표는 대표님만 정할 수 있어요' using errcode = '42501';
  end if;
  if coalesce(public._strategy_hq(v_coach), false) then
    raise exception '목표는 코치님마다 골라요';
  end if;
  select p.branch_name into v_branch from public.profiles p where p.user_id = v_coach;
  if v_hq and nullif(trim(p_branch), '') is not null then
    v_branch := trim(p_branch);
  end if;
  if v_branch is null or not public._coach_xp_on(v_branch) then
    raise exception '이 지점은 아직 코치 레벨을 쓰지 않아요';
  end if;
  if not exists (select 1 from public._strategy_branch_staff(v_branch) s where s.user_id = v_coach) then
    raise exception '이 지점 코치님이 아니에요';
  end if;
  if v_month is null or v_month < v_gstart then
    raise exception '목표는 %부터 골라요', to_char(v_gstart, 'FMYYYY"년" FMMM"월"');
  end if;
  if v_month not in (v_m0, v_m1) then
    raise exception '이번 달이나 다음 달 목표만 고를 수 있어요';
  end if;
  if not v_hq and not ((v_month = v_m0 and v_dom <= v_lock) or (v_month = v_m1 and v_dom >= v_from)) then
    raise exception '목표는 그달 %일까지 고칠 수 있고, 다음 달 목표는 %일부터 골라요', v_lock, v_from;
  end if;
  if p_goals is null or jsonb_typeof(p_goals) <> 'array' or jsonb_array_length(p_goals) < 1 or jsonb_array_length(p_goals) > v_max then
    raise exception '목표는 1~%개 골라요', v_max;
  end if;

  v_card := public._coach_goal_card(v_branch, v_coach, v_today);
  for x in select e.value from jsonb_array_elements(p_goals) e loop
    v_kind := x ->> 'kind';
    if v_kind is null or v_kind not in ('renew', 'starter', 'trial', 'attend', 'manual') then
      raise exception '목표 종류를 다시 골라 주세요';
    end if;
    if v_kind = any (v_kinds) then
      raise exception '같은 목표는 하나만 골라요';
    end if;
    v_target := case when (x ->> 'target') ~ '^[0-9]+(\.[0-9]+)?$' then round((x ->> 'target')::numeric) end;
    if not public._coach_goal_target_ok(v_kind, v_target) then
      raise exception '% 숫자를 다시 적어 주세요',
        case v_kind when 'renew' then '재등록' when 'starter' then '정착' when 'trial' then '체험 · 상담'
                    when 'attend' then '출석' else '매뉴얼' end;
    end if;
    v_how := left(regexp_replace(trim(coalesce(x ->> 'how', '')), '\s+', ' ', 'g'), 60);
    if not v_hq and char_length(v_how) < 4 then
      raise exception '「어떻게」를 한 줄 적어 주세요 · 언제 무엇을 할지';
    end if;
    v_kinds := v_kinds || v_kind;

    insert into public.coach_goals as gl
      (month, branch_name, coach_user_id, kind, target, coach_target, suggested, base, how, confirmed_at, confirmed_by, created_by)
    values
      (v_month, v_branch, v_coach, v_kind, v_target,
       case when v_hq then null else v_target end,
       (v_card -> 'suggest' ->> v_kind)::numeric,
       (v_card -> 'base' ->> v_kind)::numeric,
       v_how,
       case when v_hq then now() end,
       case when v_hq then v_me end,
       v_me)
    on conflict (coach_user_id, month, kind) do update
       set target = excluded.target,
           coach_target = case when v_hq then gl.coach_target else excluded.target end,
           how = case when v_hq and excluded.how = '' then gl.how else excluded.how end,
           branch_name = excluded.branch_name,
           confirmed_at = case when v_hq then now()
                               when gl.target is distinct from excluded.target or gl.how is distinct from excluded.how then null
                               else gl.confirmed_at end,
           confirmed_by = case when v_hq then v_me
                               when gl.target is distinct from excluded.target or gl.how is distinct from excluded.how then null
                               else gl.confirmed_by end,
           updated_at = now();
    v_n := v_n + 1;
  end loop;

  delete from public.coach_goals gl
   where gl.coach_user_id = v_coach and gl.month = v_month and not (gl.kind = any (v_kinds));

  return jsonb_build_object('ok', true, 'month', v_month, 'goals', v_n);
end
$$;

-- 대표님 확인 — 응원 한 줄(p_cheer null 이면 그대로 · '' 이면 지움) · 숫자 고치기(p_target)
create or replace function public.coach_goal_confirm(p_goal uuid, p_target numeric default null, p_cheer text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  r public.coach_goals%rowtype;
  v_target numeric;
  v_cheer text := nullif(left(regexp_replace(trim(coalesce(p_cheer, '')), '\s+', ' ', 'g'), 60), '');
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if not coalesce(public._strategy_hq(v_me), false) then
    raise exception '대표님만 확인할 수 있어요' using errcode = '42501';
  end if;
  select * into r from public.coach_goals gl where gl.id = p_goal for update;
  if not found then
    raise exception '목표를 찾지 못했어요';
  end if;
  if r.month < date_trunc('month', (now() at time zone 'Asia/Seoul')::date)::date then
    raise exception '지난 달 목표는 바꿀 수 없어요';
  end if;
  v_target := coalesce(round(p_target), r.target);
  if not public._coach_goal_target_ok(r.kind, v_target) then
    raise exception '숫자를 다시 적어 주세요';
  end if;
  update public.coach_goals
     set target = v_target,
         cheer = case when p_cheer is null then r.cheer else v_cheer end,
         confirmed_at = now(),
         confirmed_by = v_me,
         updated_at = now()
   where id = p_goal;
  return jsonb_build_object('ok', true, 'id', p_goal, 'target', v_target);
end
$$;

-- 팀 목표 — 대표님만 · 이번 달 · 다음 달 · p_target null 이면 지움
create or replace function public.coach_team_goal_save(p_month date, p_target integer, p_note text default null, p_branch text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  c jsonb := public._coach_xp_conf();
  v_branch text;
  v_month date := date_trunc('month', p_month)::date;
  v_m0 date := date_trunc('month', (now() at time zone 'Asia/Seoul')::date)::date;
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if not coalesce(public._strategy_hq(v_me), false) then
    raise exception '팀 목표는 대표님이 정해요' using errcode = '42501';
  end if;
  v_branch := coalesce(
    nullif(trim(p_branch), ''),
    (select p.branch_name from public.profiles p where p.user_id = v_me and public._coach_xp_on(p.branch_name)),
    (select z from jsonb_array_elements_text(coalesce(c -> 'branches', '[]'::jsonb)) z limit 1));
  if v_branch is null or not public._coach_xp_on(v_branch) then
    raise exception '이 지점은 아직 코치 레벨을 쓰지 않아요';
  end if;
  if v_month is null or v_month < v_m0 or v_month > (v_m0 + interval '1 month')::date then
    raise exception '이번 달이나 다음 달만 정할 수 있어요';
  end if;
  -- 목표를 시작하기 전 달은 판정하지 않으니 정하지도 않는다
  if v_month < date_trunc('month', coalesce(nullif(c -> 'goal' ->> 'start', '')::date, date '2999-01-01'))::date then
    raise exception '팀 목표는 %부터 정해요',
      to_char(date_trunc('month', coalesce(nullif(c -> 'goal' ->> 'start', '')::date, date '2999-01-01')), 'FMYYYY"년" FMMM"월"');
  end if;
  if p_target is null then
    delete from public.coach_team_goals tg where tg.branch_name = v_branch and tg.month = v_month;
    return jsonb_build_object('ok', true, 'removed', true, 'month', v_month);
  end if;
  if p_target < 1 or p_target > 500 then
    raise exception '팀 목표 숫자를 다시 적어 주세요';
  end if;
  insert into public.coach_team_goals (month, branch_name, kind, target, note, set_by)
  values (v_month, v_branch, 'renew', p_target, nullif(left(trim(coalesce(p_note, '')), 60), ''), v_me)
  on conflict (month, branch_name) do update
     set target = excluded.target, note = excluded.note, set_by = excluded.set_by, updated_at = now();
  return jsonb_build_object('ok', true, 'month', v_month, 'target', p_target);
end
$$;

-- 체험 · 상담 10초 기록 — 그 지점 지도진 · 본사 · 맡은 코치님 고르기(없으면 나) · 같은 날 같은 손님을 두 번 누르면 한 번만
create or replace function public.coach_trial_add(
  p_kind text, p_name text, p_last4 text default null, p_day date default null,
  p_coach uuid default null, p_branch text default null, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  tc jsonb := coalesce(public._coach_xp_conf() -> 'trial', '{}'::jsonb);
  v_back integer := greatest(0, least(30, coalesce((tc ->> 'back_days')::integer, 7)));
  v_per integer := greatest(1, coalesce((tc ->> 'per_day')::integer, 30));
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_day date := coalesce(p_day, (now() at time zone 'Asia/Seoul')::date);
  v_hq boolean;
  v_branch text;
  v_coach uuid;
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  -- 번호를 통째로 적어도 뒤 4자리만 남긴다(전화번호 전체는 두지 않음)
  v_l4 text := right(nullif(regexp_replace(coalesce(p_last4, ''), '\D', '', 'g'), ''), 4);
  v_id uuid;
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('trial', 'consult') then
    raise exception '체험인지 상담인지 골라 주세요';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 20 then
    raise exception '이름은 1~20자로 적어 주세요';
  end if;
  if v_l4 is not null and v_l4 !~ '^[0-9]{4}$' then
    raise exception '번호는 뒤 4자리만 적어 주세요';
  end if;
  if v_day > v_today or v_day < v_today - v_back then
    raise exception '날짜는 오늘부터 %일 전까지 적을 수 있어요', v_back;
  end if;
  v_hq := coalesce(public._strategy_hq(v_me), false);
  if not v_hq and v_today < coalesce(nullif(public._coach_xp_conf() ->> 'open_date', '')::date, date '2999-01-01') then
    raise exception '아직 열리지 않았어요';
  end if;
  if v_hq and p_coach is null then
    raise exception '맡은 코치님을 골라 주세요';
  end if;
  v_coach := coalesce(p_coach, v_me);
  select p.branch_name into v_branch from public.profiles p where p.user_id = v_coach;
  if v_hq and nullif(trim(p_branch), '') is not null then
    v_branch := trim(p_branch);
  end if;
  if v_branch is null or not public._coach_xp_on(v_branch) then
    raise exception '이 지점은 아직 코치 레벨을 쓰지 않아요';
  end if;
  if not v_hq and not exists (select 1 from public._strategy_branch_staff(v_branch) s where s.user_id = v_me) then
    raise exception '이 지점 지도진만 적을 수 있어요' using errcode = '42501';
  end if;
  if not exists (select 1 from public._strategy_branch_staff(v_branch) s where s.user_id = v_coach) then
    raise exception '이 지점 코치님을 골라 주세요';
  end if;

  select t.id into v_id
    from public.coach_trials t
   where t.coach_user_id = v_coach and t.branch_name = v_branch and t.visited_on = v_day and t.removed_at is null
     and t.name = v_name and coalesce(t.last4, '') = coalesce(v_l4, '')
   limit 1;
  if v_id is not null then
    return jsonb_build_object('ok', true, 'id', v_id, 'same', true);
  end if;

  if (select count(*) from public.coach_trials t where t.created_by = v_me and t.created_at >= now() - interval '1 day') >= v_per then
    raise exception '하루에 %명까지 적을 수 있어요', v_per;
  end if;

  insert into public.coach_trials (branch_name, coach_user_id, kind, name, last4, visited_on, note, created_by)
  values (v_branch, v_coach, p_kind, v_name, v_l4, v_day, nullif(left(trim(coalesce(p_note, '')), 60), ''), v_me)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end
$$;

-- 기록 지우기 — 적은 사람 · 맡은 코치님은 7일 안 · 대표님은 언제든(이미 받은 경험치는 그대로)
create or replace function public.coach_trial_remove(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  r public.coach_trials%rowtype;
  v_hq boolean;
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  v_hq := coalesce(public._strategy_hq(v_me), false);
  select * into r from public.coach_trials t where t.id = p_id and t.removed_at is null for update;
  if not found then
    raise exception '이미 지운 기록이에요';
  end if;
  if not v_hq then
    if r.created_by <> v_me and r.coach_user_id <> v_me then
      raise exception '내가 적었거나 내가 맡은 기록만 지울 수 있어요' using errcode = '42501';
    end if;
    if r.created_at < now() - interval '7 days' then
      raise exception '7일 지난 기록은 대표님만 지울 수 있어요';
    end if;
  end if;
  update public.coach_trials set removed_at = now(), removed_by = v_me where id = p_id;
  return jsonb_build_object('ok', true, 'id', p_id);
end
$$;

-- 4-2) 하루 계산 — 20261217142827_coach_xp_fair.sql 판 그대로 + 끝에 ④(_coach_goal_build) 한 줄 · 오류는 goal_error 로만 알린다
create or replace function public.coach_xp_build(p_branch text, p_day date, p_award boolean default true)
returns jsonb
language plpgsql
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
  v_weeks integer := greatest(1, least(8, coalesce((c ->> 'usual_weeks')::integer, 4)));
  v_hour numeric := greatest(0, coalesce((x ->> 'attend_hour')::numeric, 25));
  v_hour_max numeric := greatest(0, coalesce((x ->> 'attend_hour_max')::numeric, 75));
  v_grace interval := make_interval(mins => greatest(0, least(120, coalesce((public._coach_daily_conf() ->> 'grace_min')::integer, 30))));
  v_d0 timestamptz := p_day::timestamp at time zone 'Asia/Seoul';
  v_d1 timestamptz := (p_day + 1)::timestamp at time zone 'Asia/Seoul';
  v_days integer := 0;
  v_n integer := 0;
  v_events integer := 0;
  v_goal_err text := null;
begin
  if p_branch is null or p_day is null then
    raise exception 'coach_xp_build: 지점과 날짜가 필요해요';
  end if;

  -- ① 그날 근무한 코치님 · 내 시간 회원 수 · 근무 시간 · 평소(같은 요일 · 같은 시간 앞 몇 주)
  delete from public.coach_xp_days where branch_name = p_branch and day = p_day;
  with w as (
    select distinct r.coach as c, r.start_time, r.end_time
      from public._coach_daily_rules(p_branch, p_day) r
     where r.on_duty
  ), hrs as (
    select w.c, round((sum(greatest(0, extract(epoch from (w.end_time - w.start_time)))) / 3600.0)::numeric, 2) as h
      from w group by w.c
  ), mem as (
    select m.user_id from public._coach_daily_members(p_branch) m
  ), past as (
    select (p_day - 7 * g)::date as d from generate_series(1, v_weeks) g
  ), fi as (
    select distinct on (a.user_id, past.d) past.d, a.user_id, (a.checked_in_at at time zone 'Asia/Seoul')::time as t
      from past
      join public.attendance_logs a
        on a.checked_in_at >= past.d::timestamp at time zone 'Asia/Seoul'
       and a.checked_in_at < (past.d + 1)::timestamp at time zone 'Asia/Seoul'
      join mem on mem.user_id = a.user_id
     where not coalesce(a.is_duplicate, false)
     order by a.user_id, past.d, a.checked_in_at
  ), od as (
    select distinct fi.d from fi
  ), cnt as (
    select w.c, fi.d, count(distinct fi.user_id) as n
      from w join fi on fi.t >= w.start_time - v_grace and fi.t < w.end_time
     group by w.c, fi.d
  ), ex as (
    select hrs.c, case when count(od.d) = 0 then null else round(avg(coalesce(cnt.n, 0))::numeric, 2) end as e
      from hrs
      left join od on true
      left join cnt on cnt.c = hrs.c and cnt.d = od.d
     group by hrs.c
  ), seen as (
    select mm.coach, count(*)::integer as n from public._coach_xp_mine(p_branch, p_day) mm group by mm.coach
  )
  insert into public.coach_xp_days (day, coach_user_id, branch_name, visitors, hours, expected)
  select p_day, hrs.c, p_branch, coalesce(seen.n, 0), hrs.h, ex.e
    from hrs
    left join seen on seen.coach = hrs.c
    left join ex on ex.c = hrs.c;
  get diagnostics v_days = row_count;

  if not coalesce(p_award, true) or p_day < v_start then
    return jsonb_build_object('ok', true, 'day', p_day, 'days', v_days, 'events', 0, 'award', false);
  end if;

  delete from public.coach_xp_events where branch_name = p_branch and day = p_day;

  -- ② 내 시간 출석 — 1시간에 attend_hour × (오늘 + 2) ÷ (평소 + 2) · 1시간에 attend_hour_max 까지 · 평소 기록 없으면 1시간에 attend_hour
  insert into public.coach_xp_events (day, branch_name, coach_user_id, kind, base_xp, mult, xp, info)
  select p_day, p_branch, d.coach_user_id, 'attend', b.base, mu.mult, round(b.base * mu.mult)::integer,
         jsonb_build_object('visitors', d.visitors, 'usual', d.expected, 'hours', d.hours)
    from public.coach_xp_days d
    cross join lateral (
      select least(round(v_hour_max * d.hours),
                   case when d.expected is null then round(v_hour * d.hours)
                        else round(v_hour * d.hours * (d.visitors + 2) / (d.expected + 2)) end)::integer as base
    ) b
    cross join lateral (select public._coach_xp_mult(d.coach_user_id, p_day) as mult) mu
   where d.branch_name = p_branch and d.day = p_day and d.visitors > 0 and coalesce(d.hours, 0) > 0 and b.base > 0;
  get diagnostics v_n = row_count;
  v_events := v_events + v_n;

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
    -- 같은 회원을 그 시간 코치님 여럿이 봤으면 n 명이 나눈다
    select mm.coach, mm.user_id, count(*) over (partition by mm.user_id) as n
      from public._coach_xp_mine(p_branch, p_day) mm
  ), vis as (
    select distinct a.user_id
      from public.attendance_logs a join mem on mem.user_id = a.user_id
     where not coalesce(a.is_duplicate, false) and a.checked_in_at >= v_d0 and a.checked_in_at < v_d1
  ), hist as (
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
    select f.user_id, f.paid_count, f.last_paid_on
      from public.leader_member_flags f join mem on mem.user_id = f.user_id
     where f.branch_name = p_branch and f.paid_count >= 2
       and f.last_paid_on between greatest(v_start, p_day - v_lag) and p_day
       and not exists (select 1 from public.coach_xp_events e
                        where e.member_user_id = f.user_id and e.kind in ('renew', 'renew_first')
                          and e.ref = f.last_paid_on::text and e.branch_name = p_branch)
  ), hm as (
    -- 정착 · 계속 다님 · 재등록 — 최근 28일 내 시간 몫만큼
    select h.user_id, h.coach, h.share
      from public._coach_xp_shares(p_branch, p_day,
             array(select st.user_id from st union select stay.user_id from stay union select rn.user_id from rn)) h
     where h.share > 0
  ), fx as (
    select mine.coach, mine.user_id, mine.n from mine join hd on hd.user_id = mine.user_id where hd.last_d is null
  ), fb as (
    -- 첫 방문을 나눠 받았으면 다시 온 몫도 같은 코치님들이 나눈다
    select e.coach_user_id as coach, hd.user_id, hd.first_d, count(*) over (partition by hd.user_id) as n
      from hd
      join public.coach_xp_events e on e.member_user_id = hd.user_id and e.kind = 'first' and e.branch_name = p_branch
     where hd.first_d is not null and hd.last_d = hd.first_d
       and p_day - hd.first_d between 1 and v_back
       and not exists (select 1 from public.coach_xp_events b
                        where b.member_user_id = hd.user_id and b.kind = 'first_back' and b.branch_name = p_branch)
  ), cb as (
    select mine.coach, mine.user_id, mine.n, (p_day - hd.last_d) as gap
      from mine join hd on hd.user_id = mine.user_id
     where hd.last_d is not null and p_day - hd.last_d >= v_gap
       and not exists (select 1 from public.coach_xp_events e
                        where e.member_user_id = mine.user_id and e.kind = 'comeback' and e.branch_name = p_branch
                          and e.day > p_day - v_cool and e.day < p_day)
  ), ms as (
    select dm.id, dm.coach_user_id as coach, dm.member_user_id, dm.kind
      from public.coach_daily_missions dm
     where dm.branch_name = p_branch and dm.day = p_day and dm.kind <> 'manual' and dm.member_user_id is not null
       and (dm.done_at is not null or exists (
             select 1 from public.leader_contacts l
              where l.member_user_id = dm.member_user_id and l.staff_user_id = dm.coach_user_id
                and l.removed_at is null and l.created_at >= v_d0 and l.created_at < v_d1))
  ), mb as (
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
    select r.user_id as coach, r.book, r.chapter, r.version
      from public.coach_manual_reads r
     where r.signed_at >= v_d0 and r.signed_at < v_d1
       and exists (select 1 from public._strategy_branch_staff(p_branch) s where s.user_id = r.user_id)
       and not coalesce(public._strategy_hq(r.user_id), false)
       and not exists (select 1 from public.coach_xp_events e
                        where e.coach_user_id = r.user_id and e.kind = 'manual' and e.day <> p_day
                          and e.ref = r.book || ':' || r.chapter || ':' || coalesce(r.version, 1)::text)
  ), ev as (
    select fx.coach, 'first'::text as kind, fx.user_id as member, ''::text as ref, k.first_xp as base,
           (1.0 / fx.n)::numeric as share,
           case when fx.n > 1 then jsonb_build_object('split', fx.n) else '{}'::jsonb end as info
      from fx cross join k
    union all
    select fb.coach, 'first_back', fb.user_id, '', k.first_back_xp, (1.0 / fb.n)::numeric,
           jsonb_build_object('first_day', fb.first_d) || case when fb.n > 1 then jsonb_build_object('split', fb.n) else '{}'::jsonb end
      from fb cross join k
    union all
    select cb.coach, 'comeback', cb.user_id, '', k.comeback_xp, (1.0 / cb.n)::numeric,
           jsonb_build_object('gap', cb.gap) || case when cb.n > 1 then jsonb_build_object('split', cb.n) else '{}'::jsonb end
      from cb cross join k
    union all
    select hm.coach, 'starter', st.user_id, st.reached_on::text, k.starter_xp, hm.share,
           jsonb_build_object('reached_on', st.reached_on, 'share', hm.share)
      from st join hm on hm.user_id = st.user_id cross join k
    union all
    select hm.coach, stay.kind, stay.user_id, '', stay.xp, hm.share,
           jsonb_build_object('months', stay.months, 'since', stay.since, 'share', hm.share)
      from stay join hm on hm.user_id = stay.user_id
    union all
    select hm.coach, case when rn.paid_count = 2 then 'renew_first' else 'renew' end, rn.user_id, rn.last_paid_on::text,
           case when rn.paid_count = 2 then k.renew_first_xp else k.renew_xp end, hm.share,
           jsonb_build_object('paid_on', rn.last_paid_on, 'count', rn.paid_count, 'share', hm.share)
      from rn join hm on hm.user_id = rn.user_id cross join k
    union all
    select ms.coach, 'mission', ms.member_user_id, ms.id::text, k.mission_xp, 1.0::numeric, jsonb_build_object('mission', ms.kind)
      from ms cross join k
    union all
    select mb.coach, 'mission_back', mb.member_user_id, mb.id::text, k.mission_back_xp, 1.0::numeric,
           jsonb_build_object('mission_day', mb.mission_day)
      from mb cross join k
    union all
    select mn.coach, 'manual', null::uuid, mn.book || ':' || mn.chapter || ':' || coalesce(mn.version, 1)::text, k.manual_xp, 1.0::numeric,
           jsonb_build_object('book', mn.book, 'chapter', mn.chapter)
      from mn cross join k
  )
  insert into public.coach_xp_events (day, branch_name, coach_user_id, kind, member_user_id, ref, base_xp, mult, xp, info)
  select p_day, p_branch, ev.coach, ev.kind, ev.member, ev.ref, ev.base, mu.mult, round(ev.base * ev.share * mu.mult)::integer, ev.info
    from ev cross join lateral (select public._coach_xp_mult(ev.coach, p_day) as mult) mu
   where ev.base > 0 and ev.coach is not null and round(ev.base * ev.share * mu.mult) >= 1;
  get diagnostics v_n = row_count;
  v_events := v_events + v_n;

  -- ③ 주간(일요일 몫) — 지난주(월~일) 내 시간 회원 ÷ 같은 요일 · 시간 평소. 근무 1일인 주도 센다.
  if extract(dow from p_day)::integer = 0 then
    with wk as (
      select d.coach_user_id as coach, (p_day - d.day) / 7 as w,
             (sum(d.visitors) + 2)::numeric / (sum(coalesce(d.expected, d.visitors)) + 2) as r,
             sum(d.visitors)::integer as v, round(sum(coalesce(d.expected, d.visitors)), 1) as e, count(*)::integer as nd
        from public.coach_xp_days d
       where d.branch_name = p_branch and d.day between p_day - 55 and p_day
       group by d.coach_user_id, (p_day - d.day) / 7
    ), cmp as (
      select w0.coach, w0.r as this_r, w0.v, w0.e, w0.nd,
             (select max(z.r) from wk z where z.coach = w0.coach and z.w between 1 and 7) as best,
             (select count(*) from wk z where z.coach = w0.coach and z.w between 1 and 7) as n7
        from wk w0
       where w0.w = 0
    ), pick as (
      select cmp.*,
             case when cmp.n7 >= 4 and cmp.this_r > cmp.best then 'week_best' else 'week_up' end as kind
        from cmp
       where cmp.this_r > 1
    )
    insert into public.coach_xp_events (day, branch_name, coach_user_id, kind, ref, base_xp, mult, xp, info)
    select p_day, p_branch, pick.coach, pick.kind, (p_day - 6)::text, b.base, mu.mult, round(b.base * mu.mult)::integer,
           jsonb_build_object('visitors', pick.v, 'usual', pick.e, 'days', pick.nd, 'ratio', round(pick.this_r, 2), 'best', round(pick.best, 2))
      from pick
      cross join lateral (select case when pick.kind = 'week_best' then coalesce((x ->> 'week_best')::integer, 200)
                                      else coalesce((x ->> 'week_up')::integer, 100) end as base) b
      cross join lateral (select public._coach_xp_mult(pick.coach, p_day) as mult) mu
     where b.base > 0;
    get diagnostics v_n = row_count;
    v_events := v_events + v_n;
  end if;

  -- ④ 체험 · 상담 뒤 등록 · 그달 마지막 날 목표 판정(20261217172924 · 문서 94) — 여기서 오류가 나도 위 경험치는 그대로 남긴다
  begin
    v_n := public._coach_goal_build(p_branch, p_day);
    v_events := v_events + v_n;
  exception when others then
    v_goal_err := left(sqlerrm, 300);
  end;

  return jsonb_build_object('ok', true, 'day', p_day, 'days', v_days, 'events', v_events, 'award', true)
         || case when v_goal_err is null then '{}'::jsonb else jsonb_build_object('goal_error', v_goal_err) end;
end
$$;

-- 4-3) 등급 계산 — 20261217144153_coach_xp_grade.sql 판 그대로 + 다섯째 비율 「체험 · 상담 뒤 등록」(지점 기록 trial.grade_min 건 전에는 무게 0)
create or replace function public._coach_xp_grade_calc(_branch text, _asof date)
returns table (coach uuid, members integer, score numeric, grade_key text, grade_name text, mult numeric, measuring boolean, metrics jsonb)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  g jsonb := coalesce(public._coach_xp_conf() -> 'grade', '{}'::jsonb);
  v_weeks integer := greatest(4, least(26, coalesce((g ->> 'weeks')::integer, 12)));
  v_d0 date := _asof - v_weeks * 7;
  v_d1 date := _asof - 1;
  v_k numeric := greatest(0, coalesce((g ->> 'shrink')::numeric, 10));
  v_ka numeric := greatest(0, coalesce((g ->> 'shrink_attend')::numeric, 50));
  v_min integer := greatest(0, coalesce((g ->> 'min_members')::integer, 60));
  v_settle integer := greatest(1, coalesce((g ->> 'settle_visits')::integer, 8));
  v_grace interval := make_interval(mins => greatest(0, least(120, coalesce((public._coach_daily_conf() ->> 'grace_min')::integer, 30))));
  b_attend numeric := greatest(0.01, coalesce((g -> 'base' ->> 'attend')::numeric, 1.0));
  b_renew numeric := greatest(0.01, coalesce((g -> 'base' ->> 'renew')::numeric, 0.45));
  b_settle numeric := greatest(0.01, coalesce((g -> 'base' ->> 'settle')::numeric, 0.48));
  b_back numeric := greatest(0.01, coalesce((g -> 'base' ->> 'first_back')::numeric, 0.84));
  w_attend numeric := greatest(0, coalesce((g -> 'weight' ->> 'attend')::numeric, 0.4));
  w_renew numeric := greatest(0, coalesce((g -> 'weight' ->> 'renew')::numeric, 0.3));
  w_settle numeric := greatest(0, coalesce((g -> 'weight' ->> 'settle')::numeric, 0.2));
  w_back numeric := greatest(0, coalesce((g -> 'weight' ->> 'first_back')::numeric, 0.1));
  b_trial numeric := greatest(0.01, coalesce((g -> 'base' ->> 'trial')::numeric, 0.4));
  w_trial numeric := greatest(0, coalesce((g -> 'weight' ->> 'trial')::numeric, 0.15));
  v_tdays integer := greatest(1, least(60, coalesce((public._coach_xp_conf() -> 'trial' ->> 'days')::integer, 14)));
  v_tlag integer := greatest(0, least(14, coalesce((public._coach_xp_conf() ->> 'lag_days')::integer, 3)));
  v_tmin integer := greatest(1, coalesce((public._coach_xp_conf() -> 'trial' ->> 'grade_min')::integer, 20));
  v_tclosed integer := 0;
  v_ton boolean := false;
  v_levels jsonb := coalesce(g -> 'levels', '[{"key":"jab","name":"잽","mult":1.0,"min":0}]'::jsonb);
begin
  if _branch is null or _asof is null then
    return;
  end if;
  -- ⑤ 체험 · 상담 뒤 등록(20261217172924) — 지점 기록 중 끝난 것(등록했거나 14일 + lag_days 지남)이 12주에 trial.grade_min 건이 되어야 넣는다
  --   그 전에는 무게 0 = 점수 · 등급이 하나도 바뀌지 않는다
  select count(*)::integer into v_tclosed
    from public.coach_trials t
    left join public._coach_trial_match(_branch, v_d1) tm on tm.trial_id = t.id
   where t.branch_name = _branch and t.removed_at is null and t.visited_on between v_d0 and v_d1
     and (tm.user_id is not null or t.visited_on + v_tdays + v_tlag < _asof);
  v_ton := v_tclosed >= v_tmin;
  if not v_ton then
    w_trial := 0;
  end if;
  return query
  with days as (
    -- 재등록 몫은 결정 전 56일 방문으로 보므로 56일 앞부터
    select gs::date as d from generate_series(v_d0 - 56, v_d1, interval '1 day') gs
  ), w as (
    select days.d, r.coach as c, r.start_time, r.end_time
      from days cross join lateral public._coach_daily_rules(_branch, days.d) r
     where r.on_duty
  ), mem as (
    select m.user_id, m.membership_end from public._coach_daily_members(_branch) m
  ), v as (
    -- 회원 하루 첫 출석
    select distinct on (a.user_id, (a.checked_in_at at time zone 'Asia/Seoul')::date)
           a.user_id as u, (a.checked_in_at at time zone 'Asia/Seoul')::date as d, (a.checked_in_at at time zone 'Asia/Seoul')::time as t
      from public.attendance_logs a join mem on mem.user_id = a.user_id
     where not coalesce(a.is_duplicate, false)
       and a.checked_in_at >= (v_d0 - 56)::timestamp at time zone 'Asia/Seoul'
       and a.checked_in_at < _asof::timestamp at time zone 'Asia/Seoul'
     order by a.user_id, (a.checked_in_at at time zone 'Asia/Seoul')::date, a.checked_in_at
  ), cov as (
    -- 그날 그 회원을 본 코치님 — 여럿이면 1 을 나눈다
    select z.u, z.d, z.c, 1.0 / count(*) over (partition by z.u, z.d) as wt
      from (select distinct v.u, v.d, w.c
              from v join w on w.d = v.d and v.t >= w.start_time - v_grace and v.t < w.end_time) z
  ), dec as (
    -- 재등록 결정: 재등록 1 · 끝나고 14일 넘게 재등록 없음 0
    select f.user_id as u, f.last_paid_on as dd, 1 as ok
      from public.leader_member_flags f join mem on mem.user_id = f.user_id
     where f.branch_name = _branch and f.paid_count >= 2 and f.last_paid_on between v_d0 and v_d1
    union all
    select mem.user_id, mem.membership_end, 0
      from mem
     where mem.membership_end between v_d0 and _asof - 15
  ), dsh as (
    select dec.u, dec.dd, dec.ok, cov.c, sum(cov.wt) / max(tv.n) as sh
      from dec
      join cov on cov.u = dec.u and cov.d between dec.dd - 56 and dec.dd
      cross join lateral (select count(*)::numeric as n from v where v.u = dec.u and v.d between dec.dd - 56 and dec.dd) tv
     group by dec.u, dec.dd, dec.ok, cov.c
  ), fv as (
    select a.user_id as u, (min(a.checked_in_at) at time zone 'Asia/Seoul')::date as fd
      from public.attendance_logs a join mem on mem.user_id = a.user_id
     where not coalesce(a.is_duplicate, false)
     group by a.user_id
  ), nw as (
    select fv.u, fv.fd from fv where fv.fd between v_d0 and v_d1
  ), st as (
    -- 정착: 첫날부터 28일에 settle_visits 번
    select nw.u, nw.fd, ((select count(*) from v where v.u = nw.u and v.d between nw.fd and nw.fd + 27) >= v_settle)::integer as ok
      from nw where nw.fd <= _asof - 29
  ), ssh as (
    select st.u, st.ok, cov.c, sum(cov.wt) / max(tv.n) as sh
      from st
      join cov on cov.u = st.u and cov.d between st.fd and st.fd + 27
      cross join lateral (select count(*)::numeric as n from v where v.u = st.u and v.d between st.fd and st.fd + 27) tv
     group by st.u, st.ok, cov.c
  ), fb as (
    -- 첫 방문 뒤 14일 안 다시
    select nw.u, nw.fd, (exists (select 1 from v where v.u = nw.u and v.d > nw.fd and v.d <= nw.fd + 14))::integer as ok
      from nw where nw.fd <= _asof - 15
  ), fsh as (
    select fb.u, fb.ok, cov.c, cov.wt as sh
      from fb join cov on cov.u = fb.u and cov.d = fb.fd
  ), tm as (
    select * from public._coach_trial_match(_branch, v_d1)
  ), tr as (
    -- 체험 · 상담 기록(맡은 코치님) — 등록했거나 14일 + lag_days 지난 것 · 같은 코치님이 같은 손님을 두 번 적었으면 한 번
    select t.coach_user_id as c,
           coalesce(tm.user_id::text, regexp_replace(t.name, '\s', '', 'g') || ':' || coalesce(t.last4, '')) as who,
           max((tm.user_id is not null)::integer) as ok
      from public.coach_trials t
      left join tm on tm.trial_id = t.id
     where t.branch_name = _branch and t.removed_at is null and t.visited_on between v_d0 and v_d1
       and (tm.user_id is not null or t.visited_on + v_tdays + v_tlag < _asof)
     group by 1, 2
  ), trc as (
    select tr.c, count(*)::numeric as t_n, sum(tr.ok)::numeric as t_s from tr group by tr.c
  ), att as (
    select d.coach_user_id as c, sum(d.visitors)::numeric as vis, sum(d.expected) as ex
      from public.coach_xp_days d
     where d.branch_name = _branch and d.day between v_d0 and v_d1 and d.expected is not null
     group by d.coach_user_id
  ), mc as (
    select cov.c, count(distinct cov.u)::integer as n from cov where cov.d between v_d0 and v_d1 group by cov.c
  ), co as (
    select mc.c from mc union select att.c from att
  ), m as (
    select co.c,
           coalesce(mc.n, 0) as n_mem,
           coalesce(att.vis, 0) as a_v, coalesce(att.ex, 0) as a_e,
           coalesce((select sum(dsh.sh) from dsh where dsh.c = co.c), 0) as r_n,
           coalesce((select sum(dsh.sh * dsh.ok) from dsh where dsh.c = co.c), 0) as r_s,
           coalesce((select sum(ssh.sh) from ssh where ssh.c = co.c), 0) as s_n,
           coalesce((select sum(ssh.sh * ssh.ok) from ssh where ssh.c = co.c), 0) as s_s,
           coalesce((select sum(fsh.sh) from fsh where fsh.c = co.c), 0) as f_n,
           coalesce((select sum(fsh.sh * fsh.ok) from fsh where fsh.c = co.c), 0) as f_s,
           coalesce(trc.t_n, 0) as t_n,
           coalesce(trc.t_s, 0) as t_s
      from co
      left join mc on mc.c = co.c
      left join att on att.c = co.c
      left join trc on trc.c = co.c
  ), q as (
    select m.*,
           (m.a_v + v_ka * b_attend) / (m.a_e + v_ka) as q_attend,
           (m.r_s + v_k * b_renew) / (m.r_n + v_k) as q_renew,
           (m.s_s + v_k * b_settle) / (m.s_n + v_k) as q_settle,
           (m.f_s + v_k * b_back) / (m.f_n + v_k) as q_back,
           (m.t_s + v_k * b_trial) / (m.t_n + v_k) as q_trial
      from m
  ), sc as (
    select q.*,
           (w_attend * q.q_attend / b_attend + w_renew * q.q_renew / b_renew
            + w_settle * q.q_settle / b_settle + w_back * q.q_back / b_back
            + w_trial * q.q_trial / b_trial)
             / nullif(w_attend + w_renew + w_settle + w_back + w_trial, 0) as s
      from q
  ), lv as (
    select sc.*, (sc.n_mem < v_min) as meas,
           (select l from jsonb_array_elements(v_levels) l
             where coalesce((l ->> 'min')::numeric, 0) <= case when sc.n_mem < v_min then 0 else coalesce(round(sc.s, 3), 0) end
             order by coalesce((l ->> 'min')::numeric, 0) desc
             limit 1) as lvl
      from sc
  )
  select lv.c, lv.n_mem, round(lv.s, 3),
         coalesce(lv.lvl ->> 'key', 'jab'), coalesce(lv.lvl ->> 'name', '잽'), coalesce((lv.lvl ->> 'mult')::numeric, 1.0),
         lv.meas,
         jsonb_build_object(
           'weeks', v_weeks, 'from', v_d0, 'to', v_d1,
           'attend', jsonb_build_object('rate', round(lv.q_attend, 3), 'raw', case when lv.a_e > 0 then round(lv.a_v / lv.a_e, 3) end,
                                        'visitors', round(lv.a_v), 'usual', round(lv.a_e, 1), 'base', b_attend, 'weight', w_attend),
           'renew', jsonb_build_object('rate', round(lv.q_renew, 3), 'raw', case when lv.r_n > 0 then round(lv.r_s / lv.r_n, 3) end,
                                       'n', round(lv.r_n, 1), 'base', b_renew, 'weight', w_renew),
           'settle', jsonb_build_object('rate', round(lv.q_settle, 3), 'raw', case when lv.s_n > 0 then round(lv.s_s / lv.s_n, 3) end,
                                        'n', round(lv.s_n, 1), 'base', b_settle, 'weight', w_settle),
           'first_back', jsonb_build_object('rate', round(lv.q_back, 3), 'raw', case when lv.f_n > 0 then round(lv.f_s / lv.f_n, 3) end,
                                            'n', round(lv.f_n, 1), 'base', b_back, 'weight', w_back),
           'trial', jsonb_build_object('rate', round(lv.q_trial, 3), 'raw', case when lv.t_n > 0 then round(lv.t_s / lv.t_n, 3) end,
                                       'n', lv.t_n, 'joined', lv.t_s, 'base', b_trial, 'weight', w_trial,
                                       'active', v_ton, 'closed', v_tclosed, 'min', v_tmin))
    from lv;
end
$$;

-- 5) 권한 — 안쪽 도우미는 아무도 못 부르고, 보기 · 고치기 함수만 로그인한 사람(함수 안에서 다시 확인)
revoke all on function public._coach_goal_name(text, uuid) from public, anon, authenticated;
revoke all on function public._coach_goal_coaches(text, date) from public, anon, authenticated;
revoke all on function public._coach_goal_target_ok(text, numeric) from public, anon, authenticated;
revoke all on function public._coach_trial_match(text, date) from public, anon, authenticated;
revoke all on function public._coach_goal_values(text, uuid, date, date) from public, anon, authenticated;
revoke all on function public._coach_team_renew(text, date, date) from public, anon, authenticated;
revoke all on function public._coach_goal_streak(uuid, date) from public, anon, authenticated;
revoke all on function public._coach_goal_list(text, uuid, date, jsonb) from public, anon, authenticated;
revoke all on function public._coach_goal_card(text, uuid, date) from public, anon, authenticated;
revoke all on function public._coach_team_goal_json(text, date) from public, anon, authenticated;
revoke all on function public._coach_trial_rows(text, uuid, date) from public, anon, authenticated;
revoke all on function public._coach_goal_build(text, date) from public, anon, authenticated;
revoke all on function public.coach_xp_build(text, date, boolean) from public, anon, authenticated;
revoke all on function public._coach_xp_grade_calc(text, date) from public, anon, authenticated;

revoke all on function public.coach_goal_me(text) from public, anon;
revoke all on function public.coach_goal_save(date, jsonb, uuid, text) from public, anon;
revoke all on function public.coach_goal_confirm(uuid, numeric, text) from public, anon;
revoke all on function public.coach_team_goal_save(date, integer, text, text) from public, anon;
revoke all on function public.coach_trial_add(text, text, text, date, uuid, text, text) from public, anon;
revoke all on function public.coach_trial_remove(uuid) from public, anon;
grant execute on function public.coach_goal_me(text) to authenticated;
grant execute on function public.coach_goal_save(date, jsonb, uuid, text) to authenticated;
grant execute on function public.coach_goal_confirm(uuid, numeric, text) to authenticated;
grant execute on function public.coach_team_goal_save(date, integer, text, text) to authenticated;
grant execute on function public.coach_trial_add(text, text, text, date, uuid, text, text) to authenticated;
grant execute on function public.coach_trial_remove(uuid) to authenticated;

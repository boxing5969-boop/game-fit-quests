-- 코치 등급 = 실력 — 최근 12주 비율 4가지 (2026-12-17 · 20261217142827_coach_xp_fair.sql 뒤 · 문서 94)
--
-- 대표님 12/17 「근무시간이 모두 다른데 신뢰할 수 있는 시스템인가?」 → 「추천대로 진행」:
--   레벨 = 쌓인 경력(오래 일할수록 높다) · 등급 = 실력 = 회원 한 명당 비율(근무 시간과 상관없이 비율로 · 다만 내 시간 회원이 12주에 60명이 되기 전에는 측정 중).
-- 비율 4가지(최근 12주 · 그 시간 코치님 여럿이면 나눔 · 「내 시간」 = 근무표 시작 30분 전 ~ 끝 · 출근 기록 있는 날):
--   ① 출석 attend      내 시간 회원 수 ÷ 평소(같은 요일 · 같은 시간 앞 4주 · coach_xp_days.expected) — 기준 1.0
--   ② 재등록 renew      재등록(leader_member_flags 결제 2번째 이상 · 결제일) 또는 끝나고 14일 넘게 재등록 없음(profiles.membership_end)
--                       — 결정 전 56일 방문 중 내 시간 몫만큼
--   ③ 정착 settle       12주 안 처음 온 회원(28일 지난) 중 첫 28일에 8번 — 그 28일 방문 중 내 시간 몫만큼
--   ④ 첫 방문 뒤 다시 first_back  12주 안 처음 온 회원(14일 지난) 중 14일 안에 다시 옴 — 첫 방문이 내 시간이면(여럿이면 나눔)
-- 숫자가 적으면 지점 기준 쪽으로: (내 성공 + 기준 × shrink) ÷ (내 수 + shrink) · shrink 10(출석은 회원 50명).
--   12/17 12주 숫자로 보니 코치님마다 재등록 결정 0~10명 · 새 회원 7~13명뿐이라 처음 말씀드린 ×5 는 너무 흔들린다 → ×10.
-- 점수 = 기준 대비 가중 평균(출석 0.4 · 재등록 0.3 · 정착 0.2 · 첫 방문 뒤 다시 0.1 · 소수 셋째 자리로 반올림한 값으로 등급) →
--   등급(levels: 잽 ×1.0 · 원투 ×1.1 · 콤비네이션 ×1.2 · 카운터 ×1.3 · 챔피언 ×1.5).
-- 내 시간 회원이 12주에 60명(min_members) 안 되면 「측정 중」 = 잽 ×1.0(내리지 않음).
-- 기준(base)은 12/17 지점 숫자(최근 12주 · 내 시간 몫으로 센 것)로 고정 — 팀 모두 좋아지면 모두 올라간다(서로 뺏는 상대 평가 아님). 4/1 석 달 돌아보기에서 다시 맞춘다.
-- 언제(매일 06:44 coach_xp_run 뒤):
--   · 다음 달 줄 = 미리보기 — 날마다 어제까지 12주로 다시 쓴다(코치님이 이번 달 노력이 다음 달 등급에 어떻게 보이는지 매일 본다 · 12월에는 「1월 등급 미리보기」).
--   · 이번 달 줄 = 확정 — grade.start(2027-01-01) 뒤 1일에 다시 쓰고 그달 내내 그대로 · 그달 경험치에 곱한다(_coach_xp_mult).
--   · 레벨은 내려가지 않고, 등급은 달마다 최근 12주로 다시 정한다(내려갈 수도 있다).

update public.app_settings
   set value = value || jsonb_build_object('grade', jsonb_build_object(
         'start', '2027-01-01',
         'weeks', 12,
         'min_members', 60,
         'shrink', 10,
         'shrink_attend', 50,
         'settle_visits', 8,
         'base', jsonb_build_object('attend', 1.0, 'renew', 0.45, 'settle', 0.48, 'first_back', 0.84),
         'weight', jsonb_build_object('attend', 0.4, 'renew', 0.3, 'settle', 0.2, 'first_back', 0.1),
         'levels', jsonb_build_array(
           jsonb_build_object('key', 'jab', 'name', '잽', 'mult', 1.0, 'min', 0),
           jsonb_build_object('key', 'onetwo', 'name', '원투', 'mult', 1.1, 'min', 1.03),
           jsonb_build_object('key', 'combo', 'name', '콤비네이션', 'mult', 1.2, 'min', 1.07),
           jsonb_build_object('key', 'counter', 'name', '카운터', 'mult', 1.3, 'min', 1.12),
           jsonb_build_object('key', 'champion', 'name', '챔피언', 'mult', 1.5, 'min', 1.18)),
         'note', '등급 = 최근 weeks 주 비율 4가지(base 대비 · weight 가중) · 숫자가 적으면 shrink 만큼 base 쪽으로 · 내 시간 회원 min_members 명 안 되면 측정 중(잽) · levels.min = 점수(소수 셋째 자리) · 다음 달 줄은 날마다 미리보기로 다시 · 이번 달 줄은 start 뒤 1일에 확정해 그달 경험치에 곱함'))
 where key = 'coach_xp';

create table if not exists public.coach_xp_grades (
  month date not null,
  branch_name text not null,
  coach_user_id uuid not null,
  grade text not null,
  name text not null,
  mult numeric(4,2) not null default 1.00,
  measuring boolean not null default false,
  members integer not null default 0,
  score numeric(6,3),
  metrics jsonb not null default '{}'::jsonb,
  asof date not null,
  built_at timestamptz not null default now(),
  primary key (month, branch_name, coach_user_id)
);
create index if not exists coach_xp_grades_coach_month on public.coach_xp_grades (coach_user_id, month);
alter table public.coach_xp_grades enable row level security;
revoke all on public.coach_xp_grades from anon, authenticated;
comment on table public.coach_xp_grades is
  '코치 등급(실력) — coach_xp_grade_run 이 최근 12주 비율 4가지로 정한다. month = 그달 등급: 그 전 달에는 날마다 미리보기로 다시 쓰고 grade.start 뒤 그달 1일에 확정. mult 는 그달 경험치에 곱한다(_coach_xp_mult). coach_xp_me 로만 읽는다. 문서 94';

-- 등급 계산 — _asof 전날까지 최근 weeks 주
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
  v_levels jsonb := coalesce(g -> 'levels', '[{"key":"jab","name":"잽","mult":1.0,"min":0}]'::jsonb);
begin
  if _branch is null or _asof is null then
    return;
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
           coalesce((select sum(fsh.sh * fsh.ok) from fsh where fsh.c = co.c), 0) as f_s
      from co
      left join mc on mc.c = co.c
      left join att on att.c = co.c
  ), q as (
    select m.*,
           (m.a_v + v_ka * b_attend) / (m.a_e + v_ka) as q_attend,
           (m.r_s + v_k * b_renew) / (m.r_n + v_k) as q_renew,
           (m.s_s + v_k * b_settle) / (m.s_n + v_k) as q_settle,
           (m.f_s + v_k * b_back) / (m.f_n + v_k) as q_back
      from m
  ), sc as (
    select q.*,
           (w_attend * q.q_attend / b_attend + w_renew * q.q_renew / b_renew
            + w_settle * q.q_settle / b_settle + w_back * q.q_back / b_back)
             / nullif(w_attend + w_renew + w_settle + w_back, 0) as s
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
                                            'n', round(lv.f_n, 1), 'base', b_back, 'weight', w_back))
    from lv;
end
$$;

-- 등급 정하기 — p_day 기준(그날 전날까지 12주) p_month(없으면 p_day 의 달) 줄을 다시 쓴다
drop function if exists public.coach_xp_grade_run(date);
create or replace function public.coach_xp_grade_run(p_day date default null, p_month date default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day date := coalesce(p_day, (now() at time zone 'Asia/Seoul')::date);
  v_month date := date_trunc('month', coalesce(p_month, v_day))::date;
  b text;
  v_n integer;
  v_out jsonb := '[]'::jsonb;
begin
  for b in select jsonb_array_elements_text(coalesce(public._coach_xp_conf() -> 'branches', '[]'::jsonb)) loop
    begin
      delete from public.coach_xp_grades where branch_name = b and month = v_month;
      insert into public.coach_xp_grades (month, branch_name, coach_user_id, grade, name, mult, measuring, members, score, metrics, asof)
      select v_month, b, gc.coach, gc.grade_key, gc.grade_name, gc.mult, gc.measuring, gc.members, gc.score, gc.metrics, v_day
        from public._coach_xp_grade_calc(b, v_day) gc
       where gc.coach is not null
         and not coalesce(public._strategy_hq(gc.coach), false);
      get diagnostics v_n = row_count;
      v_out := v_out || jsonb_build_array(jsonb_build_object('branch', b, 'coaches', v_n));
    exception when others then
      v_out := v_out || jsonb_build_array(jsonb_build_object('branch', b, 'error', left(sqlerrm, 300)));
    end;
  end loop;
  return jsonb_build_object('day', v_day, 'month', v_month, 'branches', v_out);
end
$$;

-- 등급 배수 — grade.start 부터 그달 등급(없으면 1.0)
create or replace function public._coach_xp_mult(_coach uuid, _day date)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select g.mult
      from public.coach_xp_grades g
     where g.coach_user_id = _coach
       and g.month = date_trunc('month', _day)::date
       and _day >= coalesce(nullif(public._coach_xp_conf() -> 'grade' ->> 'start', '')::date, date '2999-01-01')
     order by g.built_at desc
     limit 1), 1.00)
$$;

-- 매일 06:44 — 어제 경험치(어제 달의 확정 등급으로) 뒤 등급: 다음 달 미리보기는 날마다 · 이번 달 확정은 grade.start 뒤 1일(또는 이번 달 줄이 없을 때)
create or replace function public.coach_xp_run(p_day date default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day date := coalesce(p_day, (now() at time zone 'Asia/Seoul')::date - 1);
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_m0 date := date_trunc('month', (now() at time zone 'Asia/Seoul')::date)::date;
  v_gstart date := coalesce(nullif(public._coach_xp_conf() -> 'grade' ->> 'start', '')::date, date '2999-01-01');
  b text;
  v_out jsonb := '[]'::jsonb;
  v_grade jsonb := null;
  v_res jsonb;
begin
  for b in select jsonb_array_elements_text(coalesce(public._coach_xp_conf() -> 'branches', '[]'::jsonb)) loop
    begin
      v_out := v_out || jsonb_build_array(jsonb_build_object('branch', b, 'build', public.coach_xp_build(b, v_day)));
    exception when others then
      v_out := v_out || jsonb_build_array(jsonb_build_object('branch', b, 'error', left(sqlerrm, 300)));
    end;
  end loop;
  if p_day is null then
    begin
      -- 이번 달 확정: grade.start 뒤 1일(또는 이번 달 줄이 없을 때)
      if v_today >= v_gstart and (extract(day from v_today)::integer = 1
                                  or not exists (select 1 from public.coach_xp_grades g where g.month = v_m0)) then
        v_grade := jsonb_build_object('month', public.coach_xp_grade_run(v_today, v_m0));
      end if;
      -- 다음 달 미리보기: 날마다 어제까지 12주로 다시
      v_grade := coalesce(v_grade, '{}'::jsonb)
                 || jsonb_build_object('next', public.coach_xp_grade_run(v_today, (v_m0 + interval '1 month')::date));
    exception when others then
      v_grade := coalesce(v_grade, '{}'::jsonb) || jsonb_build_object('error', left(sqlerrm, 300));
    end;
  end if;
  v_res := jsonb_build_object('day', v_day, 'branches', v_out, 'grade', v_grade);
  insert into public.coach_xp_runs (day, result) values (v_day, v_res);
  delete from public.coach_xp_runs where ran_at < now() - interval '120 days';
  return v_res;
end
$$;

-- 등급 줄 → 화면 jsonb(다음 등급 포함)
create or replace function public._coach_xp_grade_json(g public.coach_xp_grades, _levels jsonb, _applies boolean)
returns jsonb
language sql
immutable
set search_path = public
as $$
  select jsonb_build_object(
           'key', g.grade, 'name', g.name, 'mult', g.mult, 'measuring', g.measuring, 'members', g.members,
           'score', g.score, 'metrics', g.metrics, 'asof', g.asof, 'month', g.month, 'applies', _applies,
           'next', (select jsonb_build_object('name', l ->> 'name', 'min', (l ->> 'min')::numeric, 'mult', (l ->> 'mult')::numeric)
                      from jsonb_array_elements(coalesce(_levels, '[]'::jsonb)) l
                     where coalesce((l ->> 'min')::numeric, 0) > coalesce((select (x ->> 'min')::numeric
                                                                            from jsonb_array_elements(coalesce(_levels, '[]'::jsonb)) x
                                                                           where x ->> 'key' = g.grade limit 1), 0)
                     order by (l ->> 'min')::numeric
                     limit 1))
$$;

-- 카드 — grade = 이번 달 확정 등급(없으면 잽 · applies = grade.start 뒤) · grade_live = 다음 달 미리보기(날마다 · 비율 4가지 · 다음 등급)
create or replace function public._coach_xp_card(_branch text, _coach uuid, _today date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  c jsonb := public._coach_xp_conf();
  v_step integer := greatest(10, coalesce((c ->> 'level_step')::integer, 200));
  v_start date := coalesce(nullif(c ->> 'start_date', '')::date, date '2999-01-01');
  v_gstart date := coalesce(nullif(c -> 'grade' ->> 'start', '')::date, date '2999-01-01');
  v_levels jsonb := coalesce(c -> 'grade' -> 'levels', '[]'::jsonb);
  v_r0 date := greatest(_today - 28, v_start);
  v_total bigint;
  v_level integer;
  v_m0 date := date_trunc('month', _today)::date;
  v_grade jsonb;
  v_live jsonb;
  v_out jsonb;
begin
  select coalesce(sum(e.xp), 0) into v_total from public.coach_xp_events e where e.coach_user_id = _coach;
  v_level := public._coach_xp_level(v_total, v_step);

  select public._coach_xp_grade_json(g, v_levels, _today >= v_gstart)
    into v_grade
    from public.coach_xp_grades g
   where g.coach_user_id = _coach and g.branch_name = _branch and g.month = v_m0
   order by g.built_at desc
   limit 1;
  select public._coach_xp_grade_json(g, v_levels, false)
    into v_live
    from public.coach_xp_grades g
   where g.coach_user_id = _coach and g.branch_name = _branch and g.month = (v_m0 + interval '1 month')::date
   order by g.built_at desc
   limit 1;

  select jsonb_build_object(
    'coach', _coach,
    'name', coalesce(
      (select nullif(trim(s.name), '') from public.ops_staff s
        where s.user_id = _coach and s.branch_name = _branch order by s.active desc limit 1),
      (select nullif(trim(p.name), '') from public.profiles p where p.user_id = _coach),
      '코치'),
    'total', v_total,
    'level', v_level,
    'level_from', (v_step::bigint * v_level * (v_level - 1)) / 2,
    'level_to', (v_step::bigint * (v_level + 1) * v_level) / 2,
    'month_xp', (select coalesce(sum(e.xp), 0) from public.coach_xp_events e where e.coach_user_id = _coach and e.day >= v_m0),
    'week_xp', (select coalesce(sum(e.xp), 0) from public.coach_xp_events e
                 where e.coach_user_id = _coach and e.day between _today - 7 and _today - 1),
    'recent', (
      select jsonb_build_object(
               'from', v_r0,
               'worked', count(*),
               'hours', coalesce(sum(d.hours), 0),
               'visitors', coalesce(sum(d.visitors), 0),
               'xp', (select coalesce(sum(e.xp), 0) from public.coach_xp_events e
                       where e.coach_user_id = _coach and e.day between v_r0 and _today - 1))
        from public.coach_xp_days d
       where d.coach_user_id = _coach and d.branch_name = _branch and d.day between v_r0 and _today - 1),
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
    'grade', coalesce(v_grade, jsonb_build_object('key', 'jab', 'name', '잽', 'mult', 1.0, 'measuring', false, 'applies', _today >= v_gstart)),
    'grade_live', v_live
  ) into v_out;
  return v_out;
end
$$;

-- 보기 — grade_rules(등급 표 · 기간 · 측정 중 기준 · 기준 · 무게 · 시작) 를 더하고, 마지막 계산 오류에 등급 오류도 넣는다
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
                              'error', coalesce((select bool_or(b ? 'error') from jsonb_array_elements(r.result -> 'branches') b), false)
                                       or coalesce(r.result -> 'grade' ? 'error', false)
                                       or exists (select 1
                                                    from jsonb_each(case when jsonb_typeof(r.result -> 'grade') = 'object'
                                                                         then r.result -> 'grade' else '{}'::jsonb end) k
                                                    cross join lateral jsonb_array_elements(
                                                      case when jsonb_typeof(k.value -> 'branches') = 'array'
                                                           then k.value -> 'branches' else '[]'::jsonb end) b
                                                   where b ? 'error'))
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
    'grade_rules', jsonb_build_object(
      'start', c -> 'grade' -> 'start',
      'weeks', c -> 'grade' -> 'weeks',
      'min_members', c -> 'grade' -> 'min_members',
      'settle_visits', c -> 'grade' -> 'settle_visits',
      'base', coalesce(c -> 'grade' -> 'base', '{}'::jsonb),
      'weight', coalesce(c -> 'grade' -> 'weight', '{}'::jsonb),
      'levels', coalesce(c -> 'grade' -> 'levels', '[]'::jsonb)),
    'last_run', v_run);
end
$$;

revoke all on function public._coach_xp_grade_calc(text, date) from public, anon, authenticated;
revoke all on function public.coach_xp_grade_run(date, date) from public, anon, authenticated;
revoke all on function public._coach_xp_grade_json(public.coach_xp_grades, jsonb, boolean) from public, anon, authenticated;
revoke all on function public._coach_xp_mult(uuid, date) from public, anon, authenticated;
revoke all on function public.coach_xp_run(date) from public, anon, authenticated;
revoke all on function public._coach_xp_card(text, uuid, date) from public, anon, authenticated;
revoke all on function public.coach_xp_me(text) from public, anon;
grant execute on function public.coach_xp_me(text) to authenticated;

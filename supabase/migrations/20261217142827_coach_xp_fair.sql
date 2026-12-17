-- 코치 경험치 공정하게 — 근무 시간이 다른 코치님 (2026-12-17 · 20261217102829_coach_xp_tune.sql 뒤 · 문서 94)
--
-- 대표님 12/17 「코치님별로 근무시간이 모두 다른데 신뢰할 수 있는 시스템인가? 어떤 코치님은 일주일에 하루 2시간 · 어떤 코치님은 6시간」 → 「추천대로 진행」.
-- 12/1~16 을 다시 보니 레벨이 거의 근무 시간 순이었다(시간당 47~98 로 두 배 차이). 고친 것:
--   ① 내 시간 출석 = 1시간 단위. 1시간에 attend_hour(25) × (오늘 + 2) ÷ (평소 + 2) · 1시간에 attend_hour_max(75)까지.
--      평소 = 같은 요일 · 같은 시간(앞 30분 포함) 앞 usual_weeks(4)주 평균 회원 수 — 문 연 날만 · 누가 근무했든(코치님 바뀐 시간에도 같은 기준).
--      전에는 하루 단위(평소만큼 오면 100)라 2시간 근무가 6시간 근무와 같았다.
--   ② 처음 온 회원 · 첫 방문 뒤 다시 · 쉬다 다시 옴 = 그 시간 코치님이 여럿이면 나눠 받는다(전에는 모두 다 받음).
--   ③ 정착 · 계속 다님 · 재등록 = 그 회원의 최근 28일 방문 중 내 시간 몫만큼(같은 날 여러 코치님이면 그날 몫도 나눔).
--      전에는 절반 넘게 온 시간의 코치님 한 분이 다 받아 짧게 일하는 코치님은 거의 0.
--   ④ 주간 = 근무 1일인 주도 넣고, 하루 평균이 아니라 같은 요일 · 시간 평소 대비(그 주 회원 수 ÷ 평소 합).
--      평소보다 많으면 week_up · 그 비율이 앞 7주(4주 이상 기록)보다 높으면 week_best.
--   ⑤ coach_xp_days 에 근무 시간(hours) · 평소(expected) 칸 → 카드에 최근 28일 근무 시간 · 경험치(대표님 화면 「시간당」).
-- 레벨은 쌓인 경력(같은 시간 같은 성과면 같은 경험치) — 코치님끼리 비교 · 보상은 등급(비율 · 다음 마이그레이션)으로.
-- 다시 채우기(적용 뒤 한 번): 10/1~11/30 숫자만(p_award false) → delete from coach_xp_events where day >= '2026-12-01' → 12/1 부터 차례로.

update public.app_settings
   set value = (value #- '{xp,attend}' #- '{xp,attend_max}')
            || jsonb_build_object(
                 'usual_weeks', 4,
                 'note', '코치 경험치 · 레벨 (2026-12-17 · 문서 94). branches = 켠 지점(빈 배열 = 끔) · start_date = 경험치를 세기 시작한 날 · open_date = 코치님 화면에 보이는 날(그 전에는 대표님만) · xp = 종류마다 점수(attend_hour = 내 시간 출석 1시간 몫 · attend_hour_max = 1시간 최대) · usual_weeks = 출석 평소로 볼 앞 주 수(같은 요일 · 같은 시간) · comeback_gap = 며칠 넘게 안 오다 오면 복귀 · comeback_cool = 같은 회원 복귀는 며칠에 한 번 · back_days = 처음 온 회원 · 미션 회원이 다시 오면 더 주는 날수 · stay_min_visits = 계속 다님으로 보는 최근 28일 방문 일수 · lag_days = 재등록 · 정착 기록이 늦게 들어와도 받는 날수.')
            || jsonb_build_object('xp', coalesce(value -> 'xp', '{}'::jsonb) - 'attend' - 'attend_max'
                                         || jsonb_build_object('attend_hour', 25, 'attend_hour_max', 75))
 where key = 'coach_xp';

alter table public.coach_xp_days add column if not exists hours numeric(5,2);
alter table public.coach_xp_days add column if not exists expected numeric(7,2);
comment on column public.coach_xp_days.hours is
  '그날 근무표 시간(시작~끝 합 · 하루 두 번 나뉜 근무도 합침 · 앞 30분 여유는 빼고)';
comment on column public.coach_xp_days.expected is
  '평소 — 같은 요일 · 같은 시간(앞 30분 포함) 앞 usual_weeks 주 평균 회원 수. 문 연 날만 · 누가 근무했든. 앞 기록이 없으면 null';

-- 회원마다 코치님 몫 — 최근 28일(coach_daily window_days) 방문일 중 내 시간에 온 날 ÷ 전체 방문일.
-- 같은 날 여러 코치님 시간이면 그날 1 을 나눈다. 아무 코치님 시간도 아닌 날은 누구 몫도 아니다(합이 1 보다 작을 수 있음).
create or replace function public._coach_xp_shares(_branch text, _day date, _users uuid[])
returns table (user_id uuid, coach uuid, share numeric)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  c jsonb := public._coach_daily_conf();
  v_grace interval := make_interval(mins => greatest(0, least(120, coalesce((c ->> 'grace_min')::integer, 30))));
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
    select distinct dd.d, r.coach as c, r.start_time, r.end_time
      from (select distinct v.d from v) dd
      cross join lateral public._coach_daily_rules(_branch, dd.d) r
     where r.on_duty
  ), cov as (
    select distinct v.u, v.d, w.c
      from v join w on w.d = v.d and v.t >= w.start_time - v_grace and v.t < w.end_time
  ), nc as (
    select cov.u, cov.d, count(*)::numeric as n from cov group by cov.u, cov.d
  ), tot as (
    select v.u, count(*)::numeric as n from v group by v.u
  )
  select cov.u, cov.c, round(sum(1 / nc.n) / max(tot.n), 3)
    from cov
    join nc on nc.u = cov.u and nc.d = cov.d
    join tot on tot.u = cov.u
   group by cov.u, cov.c;
end
$$;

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

  return jsonb_build_object('ok', true, 'day', p_day, 'days', v_days, 'events', v_events, 'award', true);
end
$$;

-- 카드 — recent(최근 28일 · 경험치를 세기 시작한 날부터): 근무 시간 · 근무일 · 내 시간 회원 · 경험치 → 대표님 화면 「시간당」
create or replace function public._coach_xp_card(_branch text, _coach uuid, _today date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_step integer := greatest(10, coalesce((public._coach_xp_conf() ->> 'level_step')::integer, 200));
  v_start date := coalesce(nullif(public._coach_xp_conf() ->> 'start_date', '')::date, date '2999-01-01');
  v_r0 date := greatest(_today - 28, v_start);
  v_total bigint;
  v_level integer;
  v_m0 date := date_trunc('month', _today)::date;
  v_out jsonb;
begin
  select coalesce(sum(e.xp), 0) into v_total from public.coach_xp_events e where e.coach_user_id = _coach;
  v_level := public._coach_xp_level(v_total, v_step);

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
    'grade', jsonb_build_object('key', 'jab', 'name', '잽', 'mult', 1.0)
  ) into v_out;
  return v_out;
end
$$;

drop function if exists public._coach_xp_home(text, date, uuid[]);

revoke all on function public._coach_xp_shares(text, date, uuid[]) from public, anon, authenticated;
revoke all on function public.coach_xp_build(text, date, boolean) from public, anon, authenticated;
revoke all on function public._coach_xp_card(text, uuid, date) from public, anon, authenticated;

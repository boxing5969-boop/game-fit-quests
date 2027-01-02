-- 153운영본부: 일반 출근 알림만. PT·청소·일정도 쓰는 _ops_duty_segments는 유지.
-- 주말·공휴일은 근무일에서 제외. 한국 날짜표 src/lib/krHolidays.ts 갱신 시 새 migration으로 동기화.
create or replace function public._ops_regular_duty_day(d date)
returns boolean language sql immutable strict set search_path = pg_catalog
as $$
  select extract(isodow from d) between 1 and 5 and d not in (
      date '2026-01-01', date '2026-02-16', date '2026-02-17', date '2026-02-18', date '2026-03-01',
      date '2026-03-02', date '2026-05-05', date '2026-05-24', date '2026-05-25', date '2026-06-03',
      date '2026-06-06', date '2026-07-17', date '2026-08-15', date '2026-08-17', date '2026-09-24',
      date '2026-09-25', date '2026-09-26', date '2026-10-03', date '2026-10-05', date '2026-10-09',
      date '2026-12-25',
      date '2027-01-01', date '2027-02-06', date '2027-02-07', date '2027-02-08', date '2027-02-09',
      date '2027-03-01', date '2027-05-01', date '2027-05-03', date '2027-05-05', date '2027-05-13',
      date '2027-06-06', date '2027-07-17', date '2027-07-19', date '2027-08-15', date '2027-08-16',
      date '2027-09-14', date '2027-09-15', date '2027-09-16', date '2027-10-03', date '2027-10-04',
      date '2027-10-09', date '2027-10-11', date '2027-12-25', date '2027-12-27',
      date '2028-01-01', date '2028-01-26', date '2028-01-27', date '2028-01-28', date '2028-03-01',
      date '2028-04-12', date '2028-05-01', date '2028-05-02', date '2028-05-05', date '2028-06-06',
      date '2028-07-17', date '2028-08-15', date '2028-10-02', date '2028-10-03', date '2028-10-04',
      date '2028-10-05', date '2028-10-09', date '2028-12-25'
  );
$$;
revoke all on function public._ops_regular_duty_day(date) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public._ops_duty_miss_streak(_staff uuid, _today date, _after integer)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  i integer;
  d date;
  v_first time;
  v_in time;
  v_now time := (now() at time zone 'Asia/Seoul')::time;
  k integer := 0;
begin
  for i in 0..13 loop
    d := _today - i;
    continue when not public._ops_regular_duty_day(d);
    select min(g.start_time) into v_first from public._ops_duty_segments(_staff, d) g;
    continue when v_first is null;
    continue when i = 0 and v_now < v_first + make_interval(mins => coalesce(_after, 60));
    v_in := public._ops_duty_first_in(_staff, d);
    exit when v_in is not null and v_in <= v_first + make_interval(mins => coalesce(_after, 60));
    k := k + 1;
  end loop;
  return k;
end $function$
;

CREATE OR REPLACE FUNCTION public.ops_duty_tick()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r record;
  n integer := 0;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_regular boolean := public._ops_regular_duty_day(v_today);
  v_tm time := (now() at time zone 'Asia/Seoul')::time;
  v_nm integer := extract(hour from (now() at time zone 'Asia/Seoul'))::int * 60 + extract(minute from (now() at time zone 'Asia/Seoul'))::int;
  v_first time;
  v_fm integer;
  v_rows integer;
  v_gap jsonb;
  v_streak integer;
  v_link text;
begin
  for r in
    select s.id, s.name, s.user_id, s.branch_name, st.coach_after_min, st.manager_after_min
      from public.ops_duty_settings st
      join public.ops_branches b on b.branch_name = st.branch_name and b.enabled
      join public.ops_staff s on s.branch_name = st.branch_name and s.active and s.checkin_required
                             and s.kind in ('parttime', 'employee', 'intern')
     where v_regular and st.nudge_on and st.started_on <= v_today
  loop
    select min(g.start_time) into v_first from public._ops_duty_segments(r.id, v_today) g;
    continue when v_first is null or v_first > v_tm;
    v_fm := extract(hour from v_first)::int * 60 + extract(minute from v_first)::int;
    continue when v_nm < v_fm + r.coach_after_min;
    continue when public._ops_duty_checked(r.id, v_today);
    continue when exists (select 1 from public.ops_day_entries e
                           where e.staff_id = r.id and e.work_date = v_today and e.kind in ('adjust', 'off') and e.status = 'approved');
    continue when exists (select 1 from public.ops_duty_reports x
                           where x.staff_id = r.id and x.work_date = v_today and x.status in ('open', 'approved'));
    if r.user_id is not null and v_nm < v_fm + 360 then
      insert into public.ops_duty_notices (kind, staff_id, work_date) values ('coach', r.id, v_today) on conflict do nothing;
      get diagnostics v_rows = row_count;
      if v_rows > 0 then
        insert into public.notifications (user_id, title, body, link)
        values (r.user_id, '⏰ 출근 기록이 아직 없어요',
                left(v_first::text, 5) || ' 근무예요 — 와 있다면 눌러서 「지금 와 있어요」를 보내 주세요(얼굴 인식이 안 됐을 수 있어요)',
                '/office?tab=work&duty=' || v_today::text);
        n := n + 1;
      end if;
    end if;
    if v_nm >= v_fm + r.manager_after_min and v_nm < v_fm + 480 then
      insert into public.ops_duty_notices (kind, staff_id, work_date) values ('manager', r.id, v_today) on conflict do nothing;
      get diagnostics v_rows = row_count;
      if v_rows > 0 then
        -- 2026-11-26: 누르면 그 코치의 그날 시트로
        perform public._ops_notify_managers_link(r.branch_name, '📍 출근 기록 없음 · ' || r.name,
          to_char(v_today, 'MM/DD') || ' ' || left(v_first::text, 5) || ' 근무 · ' || r.manager_after_min ||
          '분이 지나도 출근 기록 · 신고가 없어요',
          '/office?tab=work&b=' || public._ops_link_branch(r.branch_name) || '&staff=' || r.id::text || '&day=' || v_today::text);
        n := n + 1;
      end if;
    end if;
  end loop;

  -- 2026-12-10: 밤 9시 코치 다시 알림 · 다음 날 아침 10시 지점장 「신고 안 된 날」 · 밤 9시 「계속 비어요」
  --   하루 한 번씩(ops_duty_notices) — 창을 넉넉히(21~23시 · 10~12시) 둬서 예약이 한 번 빠져도 간다.
  --   이 묶음이 실패해도 위 알림은 그대로 간다.
  -- 오전에는 발송일이 아닌 어제의 근무 여부로 판단한다.
  if (v_nm >= 21 * 60 and v_nm < 23 * 60 and v_regular)
     or (v_nm >= 10 * 60 and v_nm < 12 * 60 and public._ops_regular_duty_day(v_today - 1)) then
    begin
      for r in
        select s.id, s.name, s.user_id, s.branch_name, st.coach_after_min, st.manager_after_min, st.started_on
          from public.ops_duty_settings st
          join public.ops_branches b on b.branch_name = st.branch_name and b.enabled
          join public.ops_staff s on s.branch_name = st.branch_name and s.active and s.checkin_required
                                 and s.kind in ('parttime', 'employee', 'intern')
         where st.nudge_on and st.started_on <= v_today
      loop
        v_link := '/office?tab=work&b=' || public._ops_link_branch(r.branch_name) || '&staff=' || r.id::text;

        -- 밤 9시 — 오늘 기록 · 신고가 비어 있으면 코치에게 한 번 더
        if v_nm >= 21 * 60 and r.user_id is not null
           and not exists (select 1 from public.ops_duty_notices x where x.kind = 'evening' and x.staff_id = r.id and x.work_date = v_today) then
          v_gap := public._ops_duty_gap(r.id, v_today, v_tm - make_interval(mins => coalesce(r.coach_after_min, 15)));
          if v_gap is not null then
            insert into public.ops_duty_notices (kind, staff_id, work_date) values ('evening', r.id, v_today) on conflict do nothing;
            get diagnostics v_rows = row_count;
            if v_rows > 0 then
              insert into public.notifications (user_id, title, body, link)
              values (r.user_id, '🌙 오늘 출근 기록이 비어 있어요',
                      case when v_gap->>'kind' = 'gap'
                           then (v_gap->>'from') || '~' || (v_gap->>'to') || ' 근무 출근 기록이 없어요(얼굴 출근 ' || (v_gap->>'in') || ')'
                           else (v_gap->>'first') || ' 근무 출근 기록이 없어요' end
                      || ' — 와 있었다면 눌러서 「와 있었어요」로 알려 주세요',
                      '/office?tab=work&duty=' || v_today::text);
              n := n + 1;
            end if;
          end if;
        end if;

        -- 아침 10시 — 어제가 비어 있고 신고도 없으면 지점장 · 대표님께
        if v_nm < 12 * 60 and v_today - 1 >= r.started_on
           and not exists (select 1 from public.ops_duty_notices x where x.kind = 'next' and x.staff_id = r.id and x.work_date = v_today - 1) then
          v_gap := public._ops_duty_gap(r.id, v_today - 1);
          if v_gap is not null then
            insert into public.ops_duty_notices (kind, staff_id, work_date) values ('next', r.id, v_today - 1) on conflict do nothing;
            get diagnostics v_rows = row_count;
            if v_rows > 0 then
              perform public._ops_notify_managers_link(r.branch_name, '📍 신고 안 된 날 · ' || r.name,
                to_char(v_today - 1, 'MM/DD') || ' ' ||
                case when v_gap->>'kind' = 'gap'
                     then '앞 근무 ' || (v_gap->>'from') || '~' || (v_gap->>'to') || ' 출근 기록이 없고(얼굴 출근 ' || (v_gap->>'in') || ')'
                     else (v_gap->>'first') || ' 근무 출근 기록이 없고' end
                || ' 코치님 신고도 없어요 — 눌러서 확인해 주세요',
                v_link || '&day=' || (v_today - 1)::text);
              n := n + 1;
            end if;
          end if;
        end if;

        -- 밤 9시 — 첫 근무 출근 기록이 2번 연속 늦거나 없으면(사람마다 3일에 한 번) 지점장 · 대표님 + 코치
        if v_nm >= 21 * 60
           and not exists (select 1 from public.ops_duty_notices x where x.kind = 'repeat' and x.staff_id = r.id and x.work_date > v_today - 3) then
          v_streak := public._ops_duty_miss_streak(r.id, v_today, r.manager_after_min);
          if v_streak >= 2 then
            insert into public.ops_duty_notices (kind, staff_id, work_date) values ('repeat', r.id, v_today) on conflict do nothing;
            get diagnostics v_rows = row_count;
            if v_rows > 0 then
              perform public._ops_notify_managers_link(r.branch_name, '🔁 출근 기록이 계속 비어요 · ' || r.name,
                '근무 ' || v_streak || '번 연속 첫 근무 출근 기록이 없거나 늦어요 — 얼굴 인식 문제라면 브로제이에서 얼굴을 다시 등록해 주세요',
                v_link);
              if r.user_id is not null then
                insert into public.notifications (user_id, title, body, link)
                values (r.user_id, '🔁 얼굴 출근이 ' || v_streak || '번 연속 안 찍혔어요',
                        '입구 얼굴 인식이 잘 안 되는 것 같아요 — 지점장님께 브로제이 얼굴 다시 등록을 부탁해 주세요',
                        '/office?tab=work');
              end if;
              n := n + 1;
            end if;
          end if;
        end if;
      end loop;
    exception when others then
      raise warning 'ops_duty_tick 밤 · 아침 알림: %', sqlerrm;
    end;
  end if;

  return n;
exception when others then
  raise warning 'ops_duty_tick: %', sqlerrm;
  return -1;
end $function$
;

do $checks$
begin
  if public._ops_regular_duty_day(date '2027-01-01')
     or public._ops_regular_duty_day(date '2027-01-02')
     or public._ops_regular_duty_day(date '2027-01-03')
     or public._ops_regular_duty_day(date '2027-02-09')
     or not public._ops_regular_duty_day(date '2027-01-04')
     or not public._ops_regular_duty_day(date '2027-01-09' - 1)
     or public._ops_regular_duty_day(date '2027-01-02' - 1) then
    raise exception 'ops duty work date mismatch';
  end if;
end $checks$;

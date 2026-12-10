-- 153운영본부 · 근무 — 얼굴 출근 누락을 막는 구조 (2026-12-10 대표님 「이런 오류가 생기지 않도록 구조 만들자」 → 「4가지 모두 · 시험 통과하면 올려」)
--
-- 계기: 12/8 유현동 코치(화 11:00~14:00 · 17:00~20:00) — 브로제이가 12/7부터 아침 얼굴 기록을 안 보냄(오후 · 저녁은 찍힘).
--   12/8은 저녁 18:54 기록 하나 → '지각'. 11:15 코치 · 12:00 지점장 알림은 갔지만,
--   18:54 기록이 생긴 뒤에는 「와 있었어요」 신고가 막혀(얼굴 출근이 찍힌 날) 아무도 못 고쳤다. '확인할 것'에도 안 떴다(지각 날).
--
-- ① ops_duty_report_send — 얼굴 기록이 있는 날도 첫 기록보다 이른 시각이면 「와 있었어요」를 받는다(같거나 늦으면 그대로 막힘).
-- ② ops_duty_tick — 기존 알림(15분 코치 · 60분 지점장)은 그대로 + 코치 알림 글에 「지금 와 있어요」 안내
--    + 밤 9시 코치 「오늘 출근 기록이 비어 있어요」(기록 없음 또는 앞 근무 빔 · 신고 · 고친 기록 없음)
--    + 다음 날 아침 10시 지점장 · 대표님 「신고 안 된 날」
--    + 밤 9시 「출근 기록이 계속 비어요」(첫 근무가 시작 + 지점장 알림 분 안에 안 찍힌 근무일이 2번 연속 · 사람마다 3일에 한 번) — 얼굴 다시 등록 안내
--    새 알림은 따로 묶어(begin … exception) 실패해도 기존 알림은 그대로 간다.
-- ③ 새 내부 함수 _ops_duty_first_in · _ops_duty_gap · _ops_duty_miss_streak (밖에서 못 부름)
-- 화면(src/lib/opsWork.ts gapSegs · src/lib/opsDuty.ts)과 같은 기준: 앞 근무 = 첫 얼굴 기록 시각 전에 끝난 구간(끝 ≤ 기록).

-- ── 알림 한 번씩 표 — 종류 셋 더함 ──
alter table public.ops_duty_notices drop constraint if exists ops_duty_notices_kind_check;
alter table public.ops_duty_notices add constraint ops_duty_notices_kind_check
  check (kind = any (array['coach', 'manager', 'evening', 'next', 'repeat']));

-- ── 그날 첫 얼굴 출근 시각(분까지, KST) — _ops_duty_checked 와 같은 짝 맞춤 ──
create or replace function public._ops_duty_first_in(_staff uuid, _date date)
returns time
language sql
stable security definer
set search_path to 'public'
as $function$
  select to_char(min(d.checked_in_at) at time zone 'Asia/Seoul', 'HH24:MI')::time
    from public.ops_staff s
    join public.staff_duty_logs d on d.branch_name = s.branch_name and d.attend_date = _date
                                 and ((s.user_id is not null and d.user_id = s.user_id) or d.staff_name = s.name)
   where s.id = _staff;
$function$;

-- ── 그날 출근이 비어 있나(신고 · 고친 기록 · 쉰 날이면 null) ──
--   kind none = 시작한 근무가 있는데 얼굴 기록 없음 / gap = 첫 기록 전에 끝난 앞 근무가 있음
--   _upto: 이 시각 뒤에 시작하는 구간은 안 본다(오늘 아직 시작 안 한 근무)
create or replace function public._ops_duty_gap(_staff uuid, _date date, _upto time default null)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  v_in time;
  v_first time;
  v_from time;
  v_to time;
begin
  if exists (select 1 from public.ops_day_entries e
              where e.staff_id = _staff and e.work_date = _date and e.kind in ('adjust', 'off') and e.status = 'approved') then
    return null;
  end if;
  if exists (select 1 from public.ops_duty_reports x
              where x.staff_id = _staff and x.work_date = _date and x.status in ('open', 'approved')) then
    return null;
  end if;
  select min(g.start_time) into v_first
    from public._ops_duty_segments(_staff, _date) g
   where _upto is null or g.start_time <= _upto;
  if v_first is null then return null; end if;
  v_in := public._ops_duty_first_in(_staff, _date);
  if v_in is null then
    return jsonb_build_object('kind', 'none', 'first', left(v_first::text, 5));
  end if;
  select min(g.start_time), max(g.end_time) into v_from, v_to
    from public._ops_duty_segments(_staff, _date) g
   where g.end_time <= v_in;
  if v_from is null then return null; end if;
  return jsonb_build_object('kind', 'gap', 'first', left(v_first::text, 5),
                            'from', left(v_from::text, 5), 'to', left(v_to::text, 5), 'in', left(v_in::text, 5));
end $function$;

-- ── 첫 근무 출근 기록이 늦거나 없는 근무일 연속 몇 번(오늘부터 거꾸로 14일 · 근무 없는 날은 건너뜀) ──
--   늦음 = 첫 기록이 첫 근무 시작 + _after 분보다 늦음(지점장 알림과 같은 기준). 오늘은 그 시각이 지난 뒤에만 센다.
create or replace function public._ops_duty_miss_streak(_staff uuid, _today date, _after integer)
returns integer
language plpgsql
stable security definer
set search_path to 'public'
as $function$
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
    select min(g.start_time) into v_first from public._ops_duty_segments(_staff, d) g;
    continue when v_first is null;
    continue when i = 0 and v_now < v_first + make_interval(mins => coalesce(_after, 60));
    v_in := public._ops_duty_first_in(_staff, d);
    exit when v_in is not null and v_in <= v_first + make_interval(mins => coalesce(_after, 60));
    k := k + 1;
  end loop;
  return k;
end $function$;

revoke all on function public._ops_duty_first_in(uuid, date) from public, anon, authenticated;
revoke all on function public._ops_duty_gap(uuid, date, time) from public, anon, authenticated;
revoke all on function public._ops_duty_miss_streak(uuid, date, integer) from public, anon, authenticated;

-- ── ① 신고 받기 — DB 지금 정의 위에서 얼굴 기록 검사만 바꿈 ──
create or replace function public.ops_duty_report_send(p jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_staff uuid := nullif(p->>'staff_id', '')::uuid;
  v_kind text := nullif(p->>'kind', '');
  v_date date := nullif(p->>'work_date', '')::date;
  v_at time := nullif(p->>'at_time', '')::time;
  v_min integer := nullif(p->>'minutes', '')::integer;
  v_note text := left(nullif(btrim(coalesce(p->>'note', '')), ''), 200);
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_now time := (now() at time zone 'Asia/Seoul')::time;
  v_s public.ops_staff;
  v_old uuid;
  v_id uuid;
  v_n integer;
  v_in time;
begin
  if v_uid is null then raise exception '로그인이 필요해요'; end if;
  select * into v_s from public.ops_staff where id = v_staff;
  if v_s.id is null or not v_s.active then raise exception '근무자를 찾을 수 없어요'; end if;
  if not public._ops_is_mine(v_uid, v_staff) then raise exception '내 근무만 신고할 수 있어요'; end if;
  if not exists (select 1 from public.ops_branches b where b.branch_name = v_s.branch_name and b.enabled) then
    raise exception '운영본부를 켠 지점이 아니에요';
  end if;
  if v_kind is null or v_kind not in ('here', 'early', 'off') then raise exception '무엇을 알릴지 골라 주세요'; end if;
  if v_date is null then raise exception '날짜를 골라 주세요'; end if;
  if v_date > v_today then raise exception '아직 오지 않은 날은 신고할 수 없어요'; end if;
  if v_date < v_today - 14 then raise exception '14일이 지난 날은 지점장님께 말씀해 주세요'; end if;
  if v_kind = 'off' then
    v_at := null;
    v_min := null;
  elsif v_at is null then
    raise exception '시각을 넣어 주세요';
  elsif v_date = v_today and v_at - v_now > interval '5 minutes' then
    raise exception '아직 오지 않은 시각이에요';
  end if;
  if v_min is not null and (v_min < 0 or v_min > 1440) then raise exception '인정 시간이 이상해요'; end if;
  -- 2026-12-10: 얼굴 기록이 있는 날도 그보다 이른 시각이면 받는다(나눠 일하는 날 앞 근무 기록이 빈 날)
  if v_kind = 'here' then
    v_in := public._ops_duty_first_in(v_staff, v_date);
    if v_in is not null and v_at >= v_in then
      raise exception '이날은 얼굴 출근이 %에 찍혀 있어요 — 그보다 이른 시각만 알릴 수 있어요', left(v_in::text, 5);
    end if;
  end if;

  select r.id into v_old from public.ops_duty_reports r
   where r.staff_id = v_staff and r.work_date = v_date and r.kind = v_kind and r.status = 'open';
  if v_old is not null then
    update public.ops_duty_reports set at_time = v_at, minutes = v_min, note = v_note where id = v_old;
    return jsonb_build_object('id', v_old, 'updated', true);
  end if;
  select count(*) into v_n from public.ops_duty_reports r where r.staff_id = v_staff and r.created_at > now() - interval '1 day';
  if v_n >= 10 then raise exception '하루에 10건까지 신고할 수 있어요'; end if;

  insert into public.ops_duty_reports (branch_name, staff_id, work_date, kind, at_time, minutes, note, created_by)
  values (v_s.branch_name, v_staff, v_date, v_kind, v_at, v_min, v_note, v_uid)
  returning id into v_id;

  -- 대표님 · 그 지점 관리자에게(보낸 분 빼고) — 2026-11-26: 누르면 「확인할 것」의 그 신고(승인 · 반려)로
  insert into public.notifications (user_id, title, body, link)
  select u.user_id, '📍 출근 신고 · ' || v_s.name,
         to_char(v_date, 'MM/DD') || ' ' || public._ops_duty_kind_text(v_kind, v_at) || ' — 확인해 주세요',
         '/office?tab=work&b=' || public._ops_link_branch(v_s.branch_name) || '&dutyreport=' || v_id::text || '&day=' || v_date::text
    from (select r.user_id from public.user_roles r where r.role::text in ('super_admin', 'admin')
          union
          select m.user_id from public.ops_managers m where m.branch_name is null or m.branch_name = v_s.branch_name) u
   where u.user_id <> v_uid;
  return jsonb_build_object('id', v_id, 'updated', false);
end $function$;

-- ── ② 5분 예약(묶음 5m) — DB 지금 정의 위에 새 알림 셋 ──
create or replace function public.ops_duty_tick()
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  r record;
  n integer := 0;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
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
     where st.nudge_on and st.started_on <= v_today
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
  if (v_nm >= 21 * 60 and v_nm < 23 * 60) or (v_nm >= 10 * 60 and v_nm < 12 * 60) then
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
end $function$;

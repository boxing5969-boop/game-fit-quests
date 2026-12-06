-- PT 자동 기록 — 하루 1회만 (2026-12-06 대표님 「자꾸 이렇게 꼬이지 않게 만들자」 → 계획 → 「다음가지」)
--
--   일어난 일: 코치가 브로제이에서 수업 2회를 한꺼번에(늦게) 차감하면, 자동 기록이 그 2회를 「입장한 마지막 하루 · 2회」로
--   몰아 넣었다(넣는 횟수 = 남은 차감 수). 다른 날 수업 기록은 짝지을 차감이 없어 「차감 대기」로 남고, 그 회원의 뒤 차감이
--   하루씩 밀려 다음 기록이 또 걸렸다.
--     · 11/23 · 11/24 수업 → 11/26 아침 2회 차감 → 11/24 「2회」 + 코치가 적은 11/23 = 「차감 대기」(같은 오류 신고 4번)
--     · 2:1 팀 12/1 · 12/2 수업 → 12/2 2회 차감 → 12/2 「2회」 → 12/4 수업 기록이 빠짐(적으면 12/5 가 밀림)
--   고침: 자동 기록은 언제나 1회 — 대표님 기준 「PT 를 하루에 2번 하는 경우는 없음」(2026-12-04).
--     · 한꺼번에 N회 차감이면 1회만 그날 넣고, 나머지는 화면 「사유 없는 차감」(어림 날짜 미리 채움)으로 코치가 수업한 날을 적는다.
--       코치가 다른 날을 먼저 적어 두었으면 그 기록이 ①② 로 짝지어져 남는 차감이 없다.
--     · 메모에 「한꺼번에 N회 차감 중 1회」를 붙인다(기록 줄에 보인다).
--     · 그 밖은 그대로: 한 차감은 한 번만(ops_pt_auto_log 기본 키 event_id) · 지운 자동 기록은 되살리지 않음 · 30일 넘은 차감 ·
--       담당 코치 없는 차감은 사람 몫 · 예약 ops-pt-auto-record(매시 50분) · 권한.
--     · 한 번 와서 2회 연속 수업(드묾)은 코치가 그 기록을 「연속 2회」로 고친다.
--   화면 짝짓기(src/lib/opsPtRecord.ts matchPtRecord)는 그대로 — 자동 기록 1회 + 늦게 적은 기록이 ② 늦은 차감으로 짝지어진다.
--
--   **20261116153257_ops_pt_auto_after_entry 의 _ops_pt_auto_record 위에 얹었다** — 적용 직전 운영 본문 md5
--   a82a877c99d479b8c6eab1ad46b57d81 = 그 파일 정의. 달라진 곳은 넣는 횟수(1) · 메모 한 줄 · ③ 주석뿐이다.
--   되돌리기: 20261116153257 파일의 함수 정의를 다시 적용.

create or replace function public._ops_pt_auto_record()
returns integer language plpgsql security definer set search_path = public as $$
declare
  st record;
  m record;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_from date;
  v_min date;
  n integer := 0;
  v_sd date[];
  v_st boolean[];
  v_ue uuid[];
  v_uw date[];
  v_ua timestamptz[];
  v_ul integer[];
  v_uc uuid[];
  v_ut text[];
  v_taken date[];
  v_ns integer;
  v_nu integer;
  i integer;
  j integer;
  v_guess date;
  v_sid uuid;
  v_name text;
  v_after boolean;
begin
  for st in select s.branch_name, s.started_on from public.ops_pt_settings s where s.record_on and s.auto_record loop
    v_from := greatest(v_today - 120, st.started_on - 14);   -- ops_pt_record 와 같은 창
    v_min := st.started_on - 14;
    for m in
      select distinct e.member_user_id as uid
        from public.ops_pt_events e
       where e.branch_name = st.branch_name and e.member_user_id is not null
         and e.status in ('auto', 'confirmed') and e.used > 0
         and e.work_date >= greatest(st.started_on, v_today - 30)
    loop
      -- 칸
      select coalesce(array_agg(x.d order by x.d, x.c), '{}'::date[]) into v_sd
        from (select s.session_date as d, s.created_at as c
                from public.ops_pt_sessions s
                cross join lateral generate_series(1, greatest(1, s.uses::int)) g
               where s.branch_name = st.branch_name and s.member_user_id = m.uid and s.status = 'open'
                 and s.kind in ('lesson', 'noshow', 'late_cancel') and s.session_date >= v_from) x;
      v_ns := coalesce(array_length(v_sd, 1), 0);
      v_st := array_fill(false, array[greatest(v_ns, 1)]);
      -- 차감
      select coalesce(array_agg(e.id order by e.work_date, e.detected_at), '{}'::uuid[]),
             coalesce(array_agg(e.work_date order by e.work_date, e.detected_at), '{}'::date[]),
             coalesce(array_agg(e.detected_at order by e.work_date, e.detected_at), '{}'::timestamptz[]),
             coalesce(array_agg(e.used order by e.work_date, e.detected_at), '{}'::integer[]),
             coalesce(array_agg(e.coach_staff_id order by e.work_date, e.detected_at), '{}'::uuid[]),
             coalesce(array_agg(e.ticket_name order by e.work_date, e.detected_at), '{}'::text[])
        into v_ue, v_uw, v_ua, v_ul, v_uc, v_ut
        from public.ops_pt_events e
       where e.branch_name = st.branch_name and e.member_user_id = m.uid
         and e.status in ('auto', 'confirmed') and e.used > 0
         and e.work_date >= greatest(v_from, st.started_on);
      v_nu := coalesce(array_length(v_ue, 1), 0);
      continue when v_nu = 0;

      -- ① 제때(이틀 안)
      for i in 1 .. v_nu loop
        j := 1;
        while v_ul[i] > 0 and j <= v_ns loop
          if not v_st[j] and v_sd[j] <= v_uw[i] and v_uw[i] - v_sd[j] <= 2 then
            v_st[j] := true;
            v_ul[i] := v_ul[i] - 1;
          end if;
          j := j + 1;
        end loop;
      end loop;
      -- ② 늦은 차감 — 더 오래된 기록
      for i in 1 .. v_nu loop
        j := 1;
        while v_ul[i] > 0 and j <= v_ns loop
          if not v_st[j] and v_sd[j] < v_uw[i] then
            v_st[j] := true;
            v_ul[i] := v_ul[i] - 1;
          end if;
          j := j + 1;
        end loop;
      end loop;

      -- ③ 남은 차감 — 입장한 날 어림(하루 1회만 넣는다 · 한꺼번에 2회 차감이면 나머지는 화면 「사유 없는 차감」으로 코치가 날짜를 적는다)
      select coalesce(array_agg(distinct s.session_date), '{}'::date[]) into v_taken
        from public.ops_pt_sessions s
       where s.branch_name = st.branch_name and s.member_user_id = m.uid and s.status = 'open';
      for i in 1 .. v_nu loop
        continue when v_ul[i] <= 0;
        select a.d into v_guess
          from (select (l.checked_in_at at time zone 'Asia/Seoul')::date as d, min(l.checked_in_at) as first_at
                  from public.attendance_logs l
                 where l.branch_name = st.branch_name and l.user_id = m.uid and not coalesce(l.is_duplicate, false)
                   and l.checked_in_at >= ((v_uw[i] - 2)::timestamp at time zone 'Asia/Seoul')
                   and l.checked_in_at < ((v_uw[i] + 1)::timestamp at time zone 'Asia/Seoul')
                 group by 1) a
         where a.first_at < v_ua[i] and a.d >= v_min and not (a.d = any(v_taken))
         order by a.d desc
         limit 1;
        v_after := false;
        if v_guess is null then
          -- ④ 차감이 먼저 잡힌 수업 — 그날, 차감이 잡힌 뒤 3시간 안의 첫 입장
          --    (코치가 수업 직전에 차감했고 입장보다 먼저 차감이 읽힌 경우 · 더 늦은 입장은 다른 날 수업일 수 있어 잇지 않는다)
          select a.d into v_guess
            from (select (l.checked_in_at at time zone 'Asia/Seoul')::date as d, min(l.checked_in_at) as first_at
                    from public.attendance_logs l
                   where l.branch_name = st.branch_name and l.user_id = m.uid and not coalesce(l.is_duplicate, false)
                     and l.checked_in_at >= (v_uw[i]::timestamp at time zone 'Asia/Seoul')
                     and l.checked_in_at < ((v_uw[i] + 1)::timestamp at time zone 'Asia/Seoul')
                   group by 1) a
           where a.first_at >= v_ua[i] and a.first_at < v_ua[i] + interval '3 hours'
             and a.d >= v_min and not (a.d = any(v_taken));
          v_after := v_guess is not null;
        end if;
        continue when v_guess is null;
        v_taken := v_taken || v_guess;                -- 넣지 않고 넘겨도 그 입장은 이 차감 몫(화면과 같게)
        continue when v_uw[i] < v_today - 30;         -- 오래된 차감은 사람 몫
        continue when v_uc[i] is null;                -- 담당 코치가 없으면 지점장 몫
        continue when exists (select 1 from public.ops_pt_auto_log g where g.event_id = v_ue[i]);   -- 한 번 넣은 차감은 다시 안 넣는다
        select coalesce(nullif(btrim(p.name), ''), '회원') into v_name from public.profiles p where p.user_id = m.uid;
        begin
          insert into public.ops_pt_sessions (branch_name, coach_staff_id, member_user_id, member_name, ticket_name,
                                              session_date, kind, uses, note, source)
          values (st.branch_name, v_uc[i], m.uid, left(coalesce(v_name, '회원'), 40), left(v_ut[i], 80),
                  v_guess, 'lesson', 1,                                   -- 하루 1회(2026-12-06)
                  case when v_after then '차감이 먼저 잡힌 수업 — 그 뒤 입장으로 자동 기록' else '자동 기록 — 브로제이 차감 + 그날 입장' end
                    || case when v_ul[i] > 1 then ' · 한꺼번에 ' || v_ul[i] || '회 차감 중 1회 — 나머지는 수업한 날을 코치님이 적어요' else '' end,
                  'auto')
          returning id into v_sid;
          insert into public.ops_pt_auto_log (event_id, session_id) values (v_ue[i], v_sid);
          n := n + 1;
        exception when unique_violation then
          null;   -- 그사이 그날 기록이 들어왔다
        end;
      end loop;
    end loop;
  end loop;
  return n;
exception when others then
  raise warning '_ops_pt_auto_record: %', sqlerrm;
  return -1;
end $$;

revoke all on function public._ops_pt_auto_record() from public, anon, authenticated;

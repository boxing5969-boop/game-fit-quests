-- 사이니지(라이브보드 TV)에 대표님 계정이 뜨지 않게 — 코치님 · 회원님만 (2026-11-30 21:09 대표님
--   「사이니지에 건강행복 대표 그리고 마이복서 153 아이디가 떠있는데 나는 사이니지에 안뜨게 해줘 코치진에도 안뜨게 해줘
--    코치님들과 회원님들만 인식되고 뜨게 해줘」 · 작업판 myboxer:tv)
--
-- 가리는 계정(_board_hidden) = 전체관리자 · 관리자(user_roles super_admin · admin) + 직함 '대표'(profiles.staff_title)
--   2026-11-30 기준 대표님 계정 3개: 153본사 '1531'(super_admin) · 선릉 '마이복서 153'(super_admin) · 선릉 '건강행복'(직함 대표)
--   지점장 · 코치 · 회원은 그대로 뜬다(지점장은 코치진 띠에 '지점장'으로).
-- 그날 본 원인: 코치진 띠 = public_staff_on_duty 뷰(직함 대표 · 관장 · 지점장은 출근하면 하루 종일) — '건강행복' 근무 기록이 있었다 /
--   회원 칸 = board_checkins_today — '마이복서 153' 얼굴 출석이 있었다(전체관리자라 코치로 걸러지지 않음)
-- 고친 곳(모두 TV 전용 — 앱의 다른 화면은 쓰지 않는다 · 2026-11-30 저장소 검색):
--   · public_staff_on_duty 뷰(코치진 띠) — TV(anon)가 직접 읽는 뷰라 함수 대신 같은 조건을 그대로 적었다(anon 은 _board_hidden 실행 불가)
--   · board_checkins_today · board_active_sessions(회원 칸) · board_people(사람 정보) · board_record_holders(오늘 153 레코드) · get_live_board_birthdays(생일)
--   · 순위 get_live_board_top3 · get_boss_conquerors 는 원래 전체관리자 · 관리자 · 코치를 빼고 있어 그대로
-- 출석 · 근무 기록(attendance_logs · staff_duty_logs)과 얼굴 인식은 그대로다 — TV 에 보이지만 않는다.
-- 153 PB TV 순위(get_test153_ranking_v2)는 2026-11-05 결정(코치님 · 운영진도 순위에)대로 그대로 — 대표님 답을 받고 따로.

create or replace function public._board_hidden(_uid uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  select _uid is not null and (
    exists (select 1 from public.user_roles r where r.user_id = _uid and r.role::text in ('super_admin', 'admin'))
    or exists (select 1 from public.profiles p where p.user_id = _uid and btrim(coalesce(p.staff_title, '')) = '대표')
  );
$function$;
revoke all on function public._board_hidden(uuid) from public, anon, authenticated;

create or replace view public.public_staff_on_duty as
 WITH k AS (
         SELECT (now() AT TIME ZONE 'Asia/Seoul'::text)::date AS d,
            (now() AT TIME ZONE 'Asia/Seoul'::text)::time without time zone AS tm,
            EXTRACT(dow FROM (now() AT TIME ZONE 'Asia/Seoul'::text))::integer AS wd
        ), today_latest AS (
         SELECT DISTINCT ON (d.branch_name, d.phone_digits) d.branch_name,
            d.phone_digits,
            d.staff_name,
            d.user_id,
            d.checked_in_at
           FROM staff_duty_logs d
          WHERE d.attend_date = (now() AT TIME ZONE 'Asia/Seoul'::text)::date
          ORDER BY d.branch_name, d.phone_digits, d.checked_in_at DESC
        )
 SELECT l.branch_name,
    COALESCE(NULLIF(btrim(p.name), ''::text), l.staff_name) AS name,
    COALESCE(NULLIF(btrim(p.staff_title), ''::text), '코치'::text) AS title,
    p.avatar_url,
    l.user_id,
    l.checked_in_at
   FROM today_latest l
     CROSS JOIN k
     LEFT JOIN profiles p ON p.user_id = l.user_id
  WHERE ((COALESCE(NULLIF(btrim(p.staff_title), ''::text), '코치'::text) = ANY (ARRAY['지점장'::text, '관장'::text, '대표'::text])) OR l.checked_in_at > (now() - '04:00:00'::interval) OR (EXISTS ( SELECT 1
           FROM ops_staff s
          WHERE s.branch_name = l.branch_name AND s.active AND (s.user_id IS NOT NULL AND s.user_id = l.user_id OR s.name = l.staff_name) AND ((EXISTS ( SELECT 1
                   FROM ops_day_entries c
                  WHERE c.cover_staff_id = s.id AND c.kind = 'cover'::text AND c.status = 'approved'::text AND c.work_date = k.d AND c.start_time <= k.tm AND k.tm < c.end_time)) OR (s.start_date IS NULL OR s.start_date <= k.d) AND (s.end_date IS NULL OR s.end_date >= k.d) AND NOT (EXISTS ( SELECT 1
                   FROM ops_day_entries o
                  WHERE o.staff_id = s.id AND o.work_date = k.d AND o.kind = 'off'::text AND o.status = 'approved'::text)) AND (EXISTS ( SELECT 1
                   FROM ops_shift_rules r
                  WHERE r.staff_id = s.id AND r.weekday = k.wd AND r.valid_from <= k.d AND (r.valid_to IS NULL OR r.valid_to >= k.d) AND r.start_time <= k.tm AND k.tm < r.end_time AND NOT (EXISTS ( SELECT 1
                           FROM ops_day_entries g
                          WHERE g.staff_id = s.id AND g.work_date = k.d AND g.kind = 'cover'::text AND g.status = 'approved'::text AND g.start_time IS NOT NULL AND g.end_time IS NOT NULL AND r.start_time < g.end_time AND g.start_time < r.end_time))))))))
    -- 2026-11-30: 대표님 계정(전체관리자 · 관리자 · 직함 대표)은 코치진 띠에 안 뜬다 — _board_hidden 과 같은 조건
    AND NOT (l.user_id IS NOT NULL AND (
          btrim(COALESCE(p.staff_title, ''::text)) = '대표'::text
          OR (EXISTS ( SELECT 1 FROM user_roles ur
                WHERE ur.user_id = l.user_id AND (ur.role)::text = ANY (ARRAY['super_admin'::text, 'admin'::text])))));

CREATE OR REPLACE FUNCTION public.board_active_sessions(p_branch text, p_key text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, user_id uuid, started_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
declare
  v_name text := public._board_branch_ok(p_branch, p_key);
begin
  if v_name is null then
    return;
  end if;
  return query
    select s.id, s.user_id, s.started_at
      from public.activity_sessions s
     where s.branch_name = v_name and s.status = 'active' and s.ended_at is null
       and not public._board_hidden(s.user_id);  -- 2026-11-30 대표님 계정은 TV 회원 칸에 안 뜬다
end $function$;

CREATE OR REPLACE FUNCTION public.board_checkins_today(p_branch text, p_key text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, user_id uuid, display_name_snapshot text, league_snapshot text, level_snapshot integer, checked_in_at timestamp with time zone, is_duplicate boolean, age_sec integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
declare
  v_name text := public._board_branch_ok(p_branch, p_key);
begin
  if v_name is null then
    return;
  end if;
  return query
    select a.id, a.user_id, a.display_name_snapshot, a.league_snapshot, a.level_snapshot, a.checked_in_at,
           coalesce(a.is_duplicate, false),
           greatest(0, extract(epoch from (now() - coalesce(a.created_at, a.checked_in_at))))::integer
      from public.attendance_logs a
     where a.branch_name = v_name
       and a.checked_in_at >= (((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul')
       and not public.attendance_is_exit_scan(a.user_id, a.checked_in_at, a.is_duplicate)
       and not public._board_hidden(a.user_id)  -- 2026-11-30 대표님 계정은 TV 회원 칸에 안 뜬다(출석 기록은 그대로)
     order by a.checked_in_at desc
     limit 500;
end $function$;

CREATE OR REPLACE FUNCTION public.board_people(p_branch text, p_user_ids uuid[], p_key text DEFAULT NULL::text)
 RETURNS TABLE(user_id uuid, nickname text, avatar_url text, is_staff boolean, current_rank text, current_level integer, parts_json jsonb, card_mode text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
declare
  v_name text := public._board_branch_ok(p_branch, p_key);
  v_start timestamptz := ((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
begin
  if v_name is null then
    return;
  end if;
  return query
    select p.user_id, p.nickname, p.avatar_url, coalesce(p.is_staff, false),
           mp.current_rank::text, mp.current_level, cp.parts_json, d.mode
      from public.profiles p
      left join public.member_progress mp on mp.user_id = p.user_id
      left join public.member_character_assignments ca on ca.user_id = p.user_id and ca.is_active
      left join public.character_presets cp on cp.id = ca.preset_id
      left join public.member_card_display d on d.user_id = p.user_id
     where p.user_id = any((coalesce(p_user_ids, '{}'::uuid[]))[1:300])
       and (exists (select 1 from public.attendance_logs a
                     where a.user_id = p.user_id and a.branch_name = v_name and a.checked_in_at >= v_start)
            or exists (select 1 from public.activity_sessions s
                        where s.user_id = p.user_id and s.branch_name = v_name
                          and s.status = 'active' and s.ended_at is null))
       and not public._board_hidden(p.user_id);  -- 2026-11-30 대표님 계정은 TV 에 안 뜬다
end $function$;

CREATE OR REPLACE FUNCTION public.board_record_holders(p_branch text, p_key text DEFAULT NULL::text)
 RETURNS TABLE(user_id uuid, name text, records text[], first_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
declare
  v_name text := public._board_branch_ok(p_branch, p_key);
  v_start timestamptz := ((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
begin
  if v_name is null then
    return;
  end if;
  return query
    with today_people as (
      select a.user_id, min(a.checked_in_at) as first_at,
             (array_agg(a.display_name_snapshot order by a.checked_in_at desc))[1] as snap_name
        from public.attendance_logs a
       where a.branch_name = v_name and a.checked_in_at >= v_start and a.user_id is not null
       group by a.user_id
      union all
      select s.user_id, min(s.started_at), null::text
        from public.activity_sessions s
       where s.branch_name = v_name and s.status = 'active' and s.ended_at is null
       group by s.user_id
    ), people as (
      select tp.user_id, min(tp.first_at) as first_at, max(tp.snap_name) as snap_name
        from today_people tp
       group by tp.user_id
    ), first_event as (
      select m.event_title
        from public.member_medals m
       where m.medal in ('gold', 'silver')
       group by m.event_title
       order by min(coalesce(m.event_date, (m.created_at at time zone 'Asia/Seoul')::date)), min(m.created_at), m.event_title
       limit 1
    ), labels as (
      -- 최초 대회 우승 · 준우승 (맨 앞)
      select m.user_id,
             case m.medal when 'gold' then '최초 대회 우승' else '최초 대회 준우승' end as label,
             case m.medal when 'gold' then -2 else -1 end as ord,
             m.created_at as at
        from first_event fe
        join public.member_medals m on m.event_title = fe.event_title and m.medal in ('gold', 'silver')
       where m.user_id is not null
      union all
      -- 153 레코드 '최초' 기록 (예전 그대로)
      select r.user_id,
             public.record_153_label(r.record_key),
             coalesce(array_position(array['first_member_sunreung','first_signup','first_app_payment','first_checkin',
                                           'first_100_checkins','first_journal','first_journal_photo','first_handwrap','first_lv10','first_lv11',
                                           'first_lv21','first_lv31','first_test153','first_test153_top_m',
                                           'first_test153_top_f','first_fitness'], r.record_key), 99),
             r.achieved_at
        from public.records_153 r
    )
    select pe.user_id,
           coalesce(nullif(btrim(p.nickname), ''), pe.snap_name) as name,
           array_agg(l.label order by l.ord, l.at) as records,
           pe.first_at
      from people pe
      join labels l on l.user_id = pe.user_id
      left join public.profiles p on p.user_id = pe.user_id
     where coalesce(p.is_staff, false) = false
       and not public._board_hidden(pe.user_id)  -- 2026-11-30 대표님 계정은 TV 에 안 뜬다
     group by pe.user_id, p.nickname, pe.snap_name, pe.first_at
     order by pe.first_at;
end
$function$;

CREATE OR REPLACE FUNCTION public.get_live_board_birthdays(_branch_name text)
 RETURNS TABLE(user_id uuid, congrats integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select b.user_id, public._birthday_congrats_today(b.user_id)
    from public.get_live_board_birthday_members(_branch_name) b
   where not public._board_hidden(b.user_id)  -- 2026-11-30 대표님 계정은 TV 생일 축하에 안 뜬다
$function$;

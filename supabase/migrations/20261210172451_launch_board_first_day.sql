-- DB 4단계 ③ (2026-12-10 대표님 「진행하자」) — 런칭 이벤트 보드 원본 계산: 「역대 출석왕 기록 시작일」을 색인으로.
--
-- 실측(선릉역점 · 데워진 연결): _get_launch_event_board_raw 한 번 138~147ms(10분 보관 · TV 가 10분에 한 번 기다림).
--   나눠 재기: 하트왕(_counted_nickname_likes · 하트 304개를 행마다 판정) 52ms · 역대 출석왕 25ms · 이벤트 출석 4ms · 앱 활동 5ms ·
--   이번 달 1ms · 순위 거르기(회원 판정) 약 20ms · 기록 시작일 min() 10.6ms.
-- 고친 것: 기록 시작일 min((checked_in_at at time zone 'Asia/Seoul')::date) → (min(checked_in_at) at time zone 'Asia/Seoul')::date.
--   날짜로 바꾸는 식이 시간 순서를 지키므로(늦은 시각의 날짜가 이른 시각의 날짜보다 앞서지 않음) 결과가 같고,
--   min(checked_in_at) 은 idx_attendance_checked_in_at 을 앞에서부터 읽다 멈춘다 — 10.6ms → 2.5ms(값 2026-02-02 그대로).
--   나머지 본문은 DB 지금 정의(pg_get_functiondef) 그대로.
-- 그대로 둔 것: 하트왕 · 역대 출석왕 계산은 이벤트가 끝났어도 회원 이름 · 회원 판정이 바뀌면 결과가 달라지는 값이라
--   더 오래 보관하면 화면 내용이 늦게 바뀐다(대표님 결정 없이 바꾸지 않음). 하루 DB 시간으로는 약 20초라 작다.
--
-- 되돌리기: 아래 본문에서 v_first_day 줄만
--   select min((a.checked_in_at at time zone 'Asia/Seoul')::date) into v_first_day
--     from public.attendance_logs a where a.method in ('broj', 'face');
-- 로 돌려 다시 실행.

CREATE OR REPLACE FUNCTION public._get_launch_event_board_raw(p_branch text, p_limit integer DEFAULT 5)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_win jsonb := public.get_launch_event_window();
  v_since timestamptz := (v_win ->> 'since')::timestamptz;
  v_until timestamptz := (v_win ->> 'until')::timestamptz;
  v_status text := v_win ->> 'status';
  v_limit integer := greatest(1, least(coalesce(p_limit, 5), 20));
  v_cat text;
  v_items jsonb := '[]'::jsonb;
  v_rows jsonb;
  v_total integer;
  v_month_since timestamptz := (date_trunc('month', now() at time zone 'Asia/Seoul')) at time zone 'Asia/Seoul';
  v_cur_month jsonb;
  v_cur_all jsonb;
  v_first_day date;
begin
  if coalesce(btrim(p_branch), '') = '' then
    raise exception 'branch required';
  end if;

  -- 런칭 이벤트 세 왕좌
  foreach v_cat in array array['attendance', 'app', 'nickname'] loop
    if v_status = 'upcoming' then
      v_rows := '[]'::jsonb; v_total := 0;
    else
      with ranked as (
        select s.user_id, s.score,
               coalesce(nullif(p.nickname, ''), nullif(p.name, ''), '익명 복서') as display_name,
               row_number() over (order by s.score desc, s.tie_at asc nulls last, s.user_id) as rnk
          from public._king_scores(v_cat, v_since, v_until) s
          join public.profiles p on p.user_id = s.user_id
         where s.score > 0
           and p.branch_name = p_branch
           and public._is_rankable_member(s.user_id)
      )
      select coalesce((select jsonb_agg(jsonb_build_object('rank', r.rnk, 'display_name', r.display_name, 'score', r.score) order by r.rnk)
                         from (select * from ranked order by rnk limit v_limit) r), '[]'::jsonb),
             (select count(*) from ranked)
        into v_rows, v_total;
    end if;
    v_items := v_items || jsonb_build_object('category', v_cat, 'board', v_rows, 'total', v_total);
  end loop;

  -- 현재 출석왕 (이번 달) Top 3
  with ranked as (
    select s.user_id, s.score,
           coalesce(nullif(p.nickname, ''), nullif(p.name, ''), '익명 복서') as display_name,
           row_number() over (order by s.score desc, s.tie_at asc nulls last, s.user_id) as rnk
      from public._king_scores('attendance', v_month_since, null) s
      join public.profiles p on p.user_id = s.user_id
     where s.score > 0 and p.branch_name = p_branch and public._is_rankable_member(s.user_id)
  )
  select coalesce((select jsonb_agg(jsonb_build_object('rank', r.rnk, 'display_name', r.display_name, 'score', r.score) order by r.rnk)
                     from (select * from ranked order by rnk limit 3) r), '[]'::jsonb)
    into v_cur_month;

  -- 역대 출석왕 (기록 시작부터) Top 3
  -- 2026-12-10 DB 4단계 ③: 날짜의 min → min 의 날짜(같은 값 · 색인으로 앞에서 멈춤, 10.6ms → 2.5ms)
  select (min(a.checked_in_at) at time zone 'Asia/Seoul')::date into v_first_day
    from public.attendance_logs a where a.method in ('broj', 'face');
  with ranked as (
    select s.user_id, s.score,
           coalesce(nullif(p.nickname, ''), nullif(p.name, ''), '익명 복서') as display_name,
           row_number() over (order by s.score desc, s.tie_at asc nulls last, s.user_id) as rnk
      from public._king_scores('attendance', null, null) s
      join public.profiles p on p.user_id = s.user_id
     where s.score > 0 and p.branch_name = p_branch and public._is_rankable_member(s.user_id)
  )
  select coalesce((select jsonb_agg(jsonb_build_object('rank', r.rnk, 'display_name', r.display_name, 'score', r.score) order by r.rnk)
                     from (select * from ranked order by rnk limit 3) r), '[]'::jsonb)
    into v_cur_all;

  return jsonb_build_object(
    'branch', p_branch, 'period', 'event', 'items', v_items,
    'current_attendance', jsonb_build_object(
      'month', jsonb_build_object('since', v_month_since, 'board', v_cur_month),
      'all_time', jsonb_build_object('since_date', v_first_day, 'board', v_cur_all)
    )
  ) || v_win;
end;
$function$;

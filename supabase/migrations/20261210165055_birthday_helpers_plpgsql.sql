-- DB 3단계 ② (2026-12-10 대표님 「추천대로」) — 생일 판정 함수 두 개를 SQL → plpgsql 로(같은 식 · 같은 결과).
--
-- 왜: PG 17 에서 FROM · CTE 가 있는 SQL 함수는 행마다 부를 때 실행 준비를 매번 새로 한다.
--   _is_birthday_today  한 번 약 0.6~0.9ms — 회원 3,617명 2.1~3.0초
--   _birth_mmdd         한 번 약 0.085ms   — 회원 3,617명 약 300ms
--   같은 식을 plpgsql 로 옮기면 _birth_mmdd 27ms · _is_birthday_today 약 40ms(회원 전체).
--   쓰는 곳: TV 생일 축하(get_live_board_birthdays → get_live_board_birthday_members) · 앱 오늘 생일(get_today_birthdays) ·
--   매시간 기념 칭호(anniv_tick — 생일 회원 찾기에서 회원 전체를 돈다, 한 번 0.8~1.3초) · 생일 축하 보내기 ·
--   내 달력(get_my_calendar) · 운영본부 생일(_ops_plan_birthdays).
-- 같은 결과 확인(바꾸기 전): 실제 생년월일 1,466가지(+ 일부러 만든 모양) × 날짜 11개(2027-02-28 평년 · 2028-02-28/29 윤년 ·
--   2100-02-28 · 12-10 등) = 16,126쌍 차이 0 · _birth_mmdd 결과 차이 0. 2월 29일생은 평년 2월 28일에만 생일(예전과 같음).
-- 이름 · 인자 · 반환형 · 실행 권한(postgres · service_role) · search_path 그대로 — CREATE OR REPLACE 라 권한이 유지된다.
--
-- 되돌리기(예전 SQL 판):
--   create or replace function public._birth_mmdd(_birth text) returns text language sql immutable set search_path to 'public' as $f$
--     select case when x.m between 1 and 12 and x.d between 1 and 31
--                 then lpad(x.m::text, 2, '0') || '-' || lpad(x.d::text, 2, '0') end
--       from (
--         select case when sep is not null then sep[2]::int
--                     when length(s) >= 8 then substr(s, 5, 2)::int
--                     when length(s) = 6 then substr(s, 3, 2)::int end as m,
--                case when sep is not null then sep[3]::int
--                     when length(s) >= 8 then substr(s, 7, 2)::int
--                     when length(s) = 6 then substr(s, 5, 2)::int end as d
--           from (select regexp_match(btrim(coalesce(_birth, '')), '^(\d{2,4})[-./ ](\d{1,2})[-./ ](\d{1,2})') as sep,
--                        regexp_replace(coalesce(_birth, ''), '\D', '', 'g') as s) raw
--       ) x
--   $f$;
--   create or replace function public._is_birthday_today(_birth text) returns boolean language sql stable set search_path to 'public' as $f$
--     with t as (
--       select (now() at time zone 'Asia/Seoul')::date as d, public._birth_mmdd(_birth) as mmdd
--     )
--     select coalesce(
--              t.mmdd = to_char(t.d, 'MM-DD')
--              or (t.mmdd = '02-29'
--                  and to_char(t.d, 'MM-DD') = '02-28'
--                  and extract(day from (date_trunc('year', t.d::timestamp) + interval '2 month' - interval '1 day')) = 28),
--              false)
--       from t
--   $f$;

CREATE OR REPLACE FUNCTION public._birth_mmdd(_birth text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
-- 2026-12-10 DB 3단계 ②: SQL → plpgsql(같은 식 · 같은 결과) — 회원 3,617명 300ms → 27ms.
declare
  sep text[] := regexp_match(btrim(coalesce(_birth, '')), '^(\d{2,4})[-./ ](\d{1,2})[-./ ](\d{1,2})');
  s text := regexp_replace(coalesce(_birth, ''), '\D', '', 'g');
  m int;
  d int;
begin
  m := case when sep is not null then sep[2]::int
            when length(s) >= 8 then substr(s, 5, 2)::int
            when length(s) = 6 then substr(s, 3, 2)::int end;
  d := case when sep is not null then sep[3]::int
            when length(s) >= 8 then substr(s, 7, 2)::int
            when length(s) = 6 then substr(s, 5, 2)::int end;
  return case when m between 1 and 12 and d between 1 and 31
              then lpad(m::text, 2, '0') || '-' || lpad(d::text, 2, '0') end;
end
$function$;

CREATE OR REPLACE FUNCTION public._is_birthday_today(_birth text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
-- 2026-12-10 DB 3단계 ②: SQL(CTE) → plpgsql(같은 식 · 같은 결과) — 회원 3,617명 2.1~3.0초 → 약 40ms.
declare
  v_d date := (now() at time zone 'Asia/Seoul')::date;
  v_mmdd text := public._birth_mmdd(_birth);
begin
  return coalesce(
           v_mmdd = to_char(v_d, 'MM-DD')
           or (v_mmdd = '02-29'
               and to_char(v_d, 'MM-DD') = '02-28'
               and extract(day from (date_trunc('year', v_d::timestamp) + interval '2 month' - interval '1 day')) = 28),
           false);
end
$function$;

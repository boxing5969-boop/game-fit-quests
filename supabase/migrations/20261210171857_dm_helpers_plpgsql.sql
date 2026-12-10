-- DB 4단계 ② (2026-12-10 대표님 「진행하자」) — 행마다 불리는 SQL 도우미 함수 셋을 같은 결과로 빠르게.
--
-- 왜: PG 17 에서 여러 EXISTS · FROM · LATERAL 이 든 SECURITY DEFINER SQL 함수는 부를 때마다 실행 준비를 새로 한다.
--   회원 3,617명 기준(바꾸기 전 실측):
--   · _dm_kind(회원 종류 hq · coach · member — DM · 커뮤니티 · 기념 칭호 등 50곳)   950ms → plpgsql 168ms
--   · _dm_person(DM 상대 정보 json)                                              5,361ms → plpgsql 1,671ms
--   · _community_is_staff(커뮤니티 코치 판정 — has_role 4번)                      1,093ms → EXISTS 한 번 54ms
-- 고친 것:
--   · _dm_kind  — 같은 순서의 IF 문(plpgsql). CASE 의 WHEN 순서 · 반환값 그대로.
--   · _dm_person — _dm_kind 를 먼저 한 번 구하고 같은 jsonb 를 SELECT INTO(plpgsql). 프로필이 없으면 예전처럼 null.
--   · _community_is_staff — has_role(p,'coach') OR … 'super_admin' 네 번을 user_roles EXISTS(role in 네 가지) 한 번으로(같은 뜻).
--   이름 · 인자 · 반환형 · SECURITY DEFINER · search_path · 실행 권한 그대로(CREATE OR REPLACE).
-- 같은 결과 확인(바꾸기 전): 회원 전체 + null + 없는 아이디로 세 함수 모두 옛 판 · 새 판 결과 차이 0.
--
-- 되돌리기(예전 SQL 판):
--   create or replace function public._dm_kind(p_user uuid) returns text language sql stable security definer set search_path to 'public', 'pg_temp' as $f$
--     select case
--       when p_user is null then null
--       when exists (select 1 from public.user_roles r
--                     where r.user_id = p_user and r.role in ('super_admin', 'admin')) then 'hq'
--       when exists (select 1 from public.profiles p where p.user_id = p_user and coalesce(p.is_staff, false))
--         or exists (select 1 from public.user_roles r
--                     where r.user_id = p_user and r.role in ('coach', 'branch_manager')) then 'coach'
--       when public._is_rankable_member(p_user) then 'member'
--       when exists (select 1 from public.profiles p
--                     where p.user_id = p_user and coalesce(p.is_test_account, false) and coalesce(p.is_approved, false)) then 'member'
--       else null
--     end;
--   $f$;
--   create or replace function public._dm_person(p_user uuid) returns jsonb language sql stable security definer set search_path to 'public', 'pg_temp' as $f$
--     select jsonb_build_object(
--       'user_id', p.user_id,
--       'display', public._dm_display(p.user_id),
--       'kind', k.kind,
--       'branch', p.branch_name,
--       'rank', case when k.kind = 'coach' then 'champion' else lower(coalesce(mp.current_rank::text, 'white')) end,
--       'level', coalesce(mp.current_level, 1),
--       'avatar_url', p.avatar_url
--     )
--     from public.profiles p
--     cross join lateral (select public._dm_kind(p.user_id) as kind) k
--     left join public.member_progress mp on mp.user_id = p.user_id
--     where p.user_id = p_user;
--   $f$;
--   create or replace function public._community_is_staff(p_uid uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
--     select coalesce((select is_staff from public.profiles where user_id = p_uid), false)
--         or public.has_role(p_uid, 'coach') or public.has_role(p_uid, 'branch_manager')
--         or public.has_role(p_uid, 'admin') or public.has_role(p_uid, 'super_admin');
--   $f$;

CREATE OR REPLACE FUNCTION public._dm_kind(p_user uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- 2026-12-10 DB 4단계 ②: SQL CASE → 같은 순서의 IF(plpgsql) — 회원 3,617명 950ms → 168ms
begin
  if p_user is null then return null; end if;
  if exists (select 1 from public.user_roles r
              where r.user_id = p_user and r.role in ('super_admin', 'admin')) then
    return 'hq';
  end if;
  if exists (select 1 from public.profiles p where p.user_id = p_user and coalesce(p.is_staff, false))
     or exists (select 1 from public.user_roles r
                 where r.user_id = p_user and r.role in ('coach', 'branch_manager')) then
    return 'coach';
  end if;
  if public._is_rankable_member(p_user) then return 'member'; end if;
  if exists (select 1 from public.profiles p
              where p.user_id = p_user and coalesce(p.is_test_account, false) and coalesce(p.is_approved, false)) then
    return 'member';
  end if;
  return null;
end
$function$;

CREATE OR REPLACE FUNCTION public._dm_person(p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- 2026-12-10 DB 4단계 ②: SQL → plpgsql(같은 jsonb) — 회원 3,617명 5,361ms → 1,671ms
declare
  v jsonb;
  v_kind text := public._dm_kind(p_user);
begin
  select jsonb_build_object(
           'user_id', p.user_id,
           'display', public._dm_display(p.user_id),
           'kind', v_kind,
           'branch', p.branch_name,
           'rank', case when v_kind = 'coach' then 'champion' else lower(coalesce(mp.current_rank::text, 'white')) end,
           'level', coalesce(mp.current_level, 1),
           'avatar_url', p.avatar_url)
    into v
    from public.profiles p
    left join public.member_progress mp on mp.user_id = p.user_id
   where p.user_id = p_user;
  return v;
end
$function$;

CREATE OR REPLACE FUNCTION public._community_is_staff(p_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- 2026-12-10 DB 4단계 ②: has_role 네 번 → user_roles EXISTS 한 번(같은 뜻) — 회원 3,617명 1,093ms → 54ms
  select coalesce((select is_staff from public.profiles where user_id = p_uid), false)
      or exists (select 1 from public.user_roles
                  where user_id = p_uid and role in ('coach', 'branch_manager', 'admin', 'super_admin'));
$function$;

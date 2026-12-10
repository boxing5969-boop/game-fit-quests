-- DB 4단계 ① (2026-12-10 대표님 「진행하자」) — 권한 규칙의 「같은 지점인가」 · 「담당 코치인가」 검사를 행마다가 아니라 쿼리당 한 번.
--
-- 왜: is_same_branch(user_id)(규칙 28개) · is_coach_of(( SELECT auth.uid()), user_id)(규칙 14개)가 표의 행마다 돌았다.
--   is_same_branch 는 부르는 사람이 지점장 · 전체관리자일 때만 참이 될 수 있는데도 일반 회원이 읽을 때 행마다 돌아
--   회원이 profiles 를 셀 때 118ms · attendance_logs 420ms 의 대부분을 썼다(3단계 뒤 실측).
-- 고친 것: 「같은 지점 회원 목록」 · 「내 담당 회원 목록」을 돌려주는 함수 두 개를 만들고, 규칙은 그 목록에 들어 있는지로 본다
--   (IN ( SELECT … ) = 쿼리 시작 때 한 번 만들어 해시로 비교). 뜻은 그대로다:
--   · is_same_branch(x)                          ≡ COALESCE((x) IN ( SELECT _rls_branch_member_ids()), false)
--   · is_coach_of(( SELECT auth.uid()), x)        ≡ COALESCE((x) IN ( SELECT _rls_coached_member_ids()), false)
--   _rls_branch_member_ids() = is_same_branch 본문의 p2.user_id 그대로(내 프로필과 지점이 같은 프로필 · 내가 지점장/전체관리자일 때만).
--   _rls_coached_member_ids() = coach_assignments 에서 coach_id = 나 인 member_id.
--   COALESCE(…, false) = x 가 null 이거나 목록에 null 이 섞여도 예전처럼 false.
--   규칙 42개는 모두 authenticated 전용이라 두 함수 실행 권한도 authenticated 에만(anon 없음). 정책을 지우지 않고 ALTER POLICY 로 식만.
--   옛 식은 public._rls_policy_backup 에 남긴다(3단계 ③에서 만든 표 · note 'DB 4단계 ①').
-- 같은 결과 확인: 바꾸기 전 42개 정책의 옛 식 · 새 식을 행마다 계산해 비교(전체관리자 · 지점장 · 코치 · 회원 · 비로그인 5명).
--
-- 되돌리기(이 단계만):
--   do $$ declare b record; s text; begin
--     for b in select * from public._rls_policy_backup where note = 'DB 4단계 ①' order by id loop
--       s := format('alter policy %I on %I.%I', b.policyname, b.schemaname, b.tablename);
--       if b.old_qual is not null then s := s || format(' using (%s)', b.old_qual); end if;
--       if b.old_with_check is not null then s := s || format(' with check (%s)', b.old_with_check); end if;
--       execute s;
--     end loop;
--   end $$;

create or replace function public._rls_branch_member_ids()
 returns setof uuid
 language sql
 stable
 security definer
 set search_path to 'public'
as $function$
  -- is_same_branch(x) 가 참인 x 전부 — 권한 규칙이 쿼리당 한 번 만들어 비교한다(DB 4단계 ① · 2026-12-10)
  select p2.user_id
    from public.profiles p1
    join public.profiles p2 on p1.branch_name = p2.branch_name
   where p1.user_id = auth.uid()
     and exists (select 1 from public.user_roles
                  where user_id = auth.uid() and role in ('branch_manager', 'super_admin'))
$function$;

create or replace function public._rls_coached_member_ids()
 returns setof uuid
 language sql
 stable
 security definer
 set search_path to 'public'
as $function$
  -- is_coach_of(auth.uid(), x) 가 참인 x 전부 — 권한 규칙이 쿼리당 한 번 만들어 비교한다(DB 4단계 ① · 2026-12-10)
  select member_id from public.coach_assignments where coach_id = auth.uid()
$function$;

revoke all on function public._rls_branch_member_ids() from public, anon;
revoke all on function public._rls_coached_member_ids() from public, anon;
grant execute on function public._rls_branch_member_ids() to authenticated, service_role;
grant execute on function public._rls_coached_member_ids() to authenticated, service_role;

do $$
declare
  pr record;
  nq text;
  nc text;
  stmt text;
  n int := 0;
begin
  perform set_config('lock_timeout', '2s', true);
  for pr in
    select schemaname, tablename, policyname, cmd, qual, with_check
      from pg_policies
     where schemaname = 'public'
       and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ 'is_same_branch\(|is_coach_of\(\( SELECT auth\.uid\(\) AS uid\), '
     order by tablename, policyname
  loop
    nq := regexp_replace(regexp_replace(pr.qual,
            'is_same_branch\(([a-z_][a-z0-9_]*(\.[a-z_][a-z0-9_]*)?)\)',
            'COALESCE((\1) IN ( SELECT _rls_branch_member_ids() AS _rls_branch_member_ids), false)', 'g'),
            'is_coach_of\(\( SELECT auth\.uid\(\) AS uid\), ([a-z_][a-z0-9_]*(\.[a-z_][a-z0-9_]*)?)\)',
            'COALESCE((\1) IN ( SELECT _rls_coached_member_ids() AS _rls_coached_member_ids), false)', 'g');
    nc := regexp_replace(regexp_replace(pr.with_check,
            'is_same_branch\(([a-z_][a-z0-9_]*(\.[a-z_][a-z0-9_]*)?)\)',
            'COALESCE((\1) IN ( SELECT _rls_branch_member_ids() AS _rls_branch_member_ids), false)', 'g'),
            'is_coach_of\(\( SELECT auth\.uid\(\) AS uid\), ([a-z_][a-z0-9_]*(\.[a-z_][a-z0-9_]*)?)\)',
            'COALESCE((\1) IN ( SELECT _rls_coached_member_ids() AS _rls_coached_member_ids), false)', 'g');
    continue when nq is not distinct from pr.qual and nc is not distinct from pr.with_check;

    insert into public._rls_policy_backup (note, schemaname, tablename, policyname, cmd, old_qual, old_with_check, new_qual, new_with_check)
    values ('DB 4단계 ①', pr.schemaname, pr.tablename, pr.policyname, pr.cmd, pr.qual, pr.with_check, nq, nc);

    stmt := format('alter policy %I on %I.%I', pr.policyname, pr.schemaname, pr.tablename);
    if pr.qual is not null then stmt := stmt || format(' using (%s)', nq); end if;
    if pr.with_check is not null then stmt := stmt || format(' with check (%s)', nc); end if;
    execute stmt;
    n := n + 1;
  end loop;
  raise notice '같은 지점 · 담당 코치 권한 규칙 %개를 바꿨어요', n;
end $$;

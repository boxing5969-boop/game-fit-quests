-- DB 3단계 ③ (2026-12-10 대표님 「추천대로」) — 권한 규칙(RLS)의 권한 검사를 행마다가 아니라 쿼리당 한 번만.
--
-- 왜: public 권한 규칙 167개가 has_role(( SELECT auth.uid()), '<역할>') · get_my_branch() 를 감싸지 않고 불러,
--   표의 행마다 다시 돌았다(같은 쿼리 안에서는 늘 같은 값인데도). 예: 회원 한 명이 member_progress 를 셀 때
--   본인 1행만 보이는데 420ms(같은 지점 규칙의 get_my_branch() 가 회원 3,600명마다), 지점장 회원관리 목록 574ms.
-- 고친 것: 그 호출을 ( SELECT … ) 로 감싸 쿼리 시작 때 한 번만 계산(InitPlan)하게 한다. 식의 뜻은 그대로다.
--   · has_role(auth.uid(), 'x')                → ( SELECT has_role(( SELECT auth.uid() AS uid), 'x') AS has_role)
--   · has_role(( SELECT auth.uid() AS uid), 'x') → ( SELECT has_role(( SELECT auth.uid() AS uid), 'x') AS has_role)
--   · get_my_branch()                          → ( SELECT get_my_branch() AS get_my_branch)
--   행에 따라 달라지는 검사(is_same_branch(user_id) · is_coach_of(…, user_id) 등)는 건드리지 않는다.
--   정책을 지우지 않고 ALTER POLICY 로 식만 바꾼다(역할 · 명령 · 이름 그대로). 이미 감싼 것은 다시 감싸지 않는다(다시 돌려도 같음).
-- 같은 결과 확인(바꾸기 전): 167개 정책의 USING · WITH CHECK 식을 옛 식 · 새 식으로 행마다 계산해 비교 —
--   전체관리자 · 지점장 · 코치 · 회원 · 비로그인 5명 × 1,020번 비교, 다른 행 0 · 오류 0.
-- 바꾸기 전 옛 식은 public._rls_policy_backup 에 남긴다(RLS 켬 · anon/authenticated 권한 없음).
--
-- 되돌리기:
--   do $$ declare b record; s text; begin
--     for b in select distinct on (schemaname, tablename, policyname) * from public._rls_policy_backup
--              order by schemaname, tablename, policyname, id loop
--       s := format('alter policy %I on %I.%I', b.policyname, b.schemaname, b.tablename);
--       if b.old_qual is not null then s := s || format(' using (%s)', b.old_qual); end if;
--       if b.old_with_check is not null then s := s || format(' with check (%s)', b.old_with_check); end if;
--       execute s;
--     end loop;
--   end $$;

create table if not exists public._rls_policy_backup (
  id bigserial primary key,
  changed_at timestamptz not null default now(),
  note text,
  schemaname text not null,
  tablename text not null,
  policyname text not null,
  cmd text,
  old_qual text,
  old_with_check text,
  new_qual text,
  new_with_check text
);
alter table public._rls_policy_backup enable row level security;
revoke all on table public._rls_policy_backup from anon, authenticated;
revoke all on sequence public._rls_policy_backup_id_seq from anon, authenticated;

do $$
declare
  pr record;
  nq text;
  nc text;
  stmt text;
  n int := 0;
begin
  -- 잠금을 오래 기다리지 않는다(긴 쿼리가 표를 잡고 있으면 2초 뒤 통째로 취소 — 반쯤 바뀐 상태는 없다)
  perform set_config('lock_timeout', '2s', true);
  for pr in
    select schemaname, tablename, policyname, cmd, qual, with_check
      from pg_policies
     where schemaname = 'public'
       and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ '(?<!SELECT )has_role\(|(?<!SELECT )get_my_branch\(\)'
     order by tablename, policyname
  loop
    nq := regexp_replace(regexp_replace(regexp_replace(pr.qual,
            'has_role\(auth\.uid\(\), ', 'has_role(( SELECT auth.uid() AS uid), ', 'g'),
            '(?<!SELECT )has_role\(\( SELECT auth\.uid\(\) AS uid\), (''[a-z_]+''::app_role)\)',
            '( SELECT has_role(( SELECT auth.uid() AS uid), \1) AS has_role)', 'g'),
            '(?<!SELECT )get_my_branch\(\)', '( SELECT get_my_branch() AS get_my_branch)', 'g');
    nc := regexp_replace(regexp_replace(regexp_replace(pr.with_check,
            'has_role\(auth\.uid\(\), ', 'has_role(( SELECT auth.uid() AS uid), ', 'g'),
            '(?<!SELECT )has_role\(\( SELECT auth\.uid\(\) AS uid\), (''[a-z_]+''::app_role)\)',
            '( SELECT has_role(( SELECT auth.uid() AS uid), \1) AS has_role)', 'g'),
            '(?<!SELECT )get_my_branch\(\)', '( SELECT get_my_branch() AS get_my_branch)', 'g');
    continue when nq is not distinct from pr.qual and nc is not distinct from pr.with_check;

    insert into public._rls_policy_backup (note, schemaname, tablename, policyname, cmd, old_qual, old_with_check, new_qual, new_with_check)
    values ('DB 3단계 ③ 2026-12-10', pr.schemaname, pr.tablename, pr.policyname, pr.cmd, pr.qual, pr.with_check, nq, nc);

    stmt := format('alter policy %I on %I.%I', pr.policyname, pr.schemaname, pr.tablename);
    if pr.qual is not null then stmt := stmt || format(' using (%s)', nq); end if;
    if pr.with_check is not null then stmt := stmt || format(' with check (%s)', nc); end if;
    execute stmt;
    n := n + 1;
  end loop;
  raise notice '권한 규칙 %개를 감쌌어요', n;
end $$;

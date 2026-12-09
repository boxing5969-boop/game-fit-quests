-- DB 느려짐 대책 2단계 ① — 회원관리 회원 목록을 서버 함수 하나로 (2026-12-09 대표님 「응 적용하자」 · 문서 85)
--
-- 전: 회원관리 화면(BranchManagerHome)이 profiles 를 1,000명씩 받고, 레벨(member_progress) · 대기 미션 · 대기 퀘스트 ·
--     역할(user_roles) · 가입 경로(get_signup_providers) 5가지를 150명씩 나눠 따로 불렀다 → 3,600명이면 요청 약 125개.
-- 후: admin_member_list_v2 한 번(요청 1개 · DB 왕복 1번). 전체관리자 3,600명 = 0.26초(12/09 실측).
--   첫 판 admin_member_list(jsonb)는 jsonb 로 만드는 데만 1.2초 → 이 판은 json 으로 만든다(이름을 바꾼 까닭: 돌려주는 형식을
--   바꾸려면 첫 판을 지워야 하는데 지우기는 확인 창이 필요해서).
--
-- 권한: SECURITY INVOKER — 부른 사람의 행 보안(RLS)이 예전 조회와 똑같이 걸린다.
--   전체관리자 = 전 지점 · 지점장 = 자기 지점 · 코치 = 맡은 회원 · 역할 칸은 관리자(admin)만 보임(예전과 같음).
--   가입 경로는 예전처럼 get_signup_providers(자체 권한 검사)를 부른다.
-- 돌려주는 것: 회원(지도진 · 합쳐진 옛 계정 빼고) 배열, 정렬 = created_at 내림차순 → user_id 오름차순(예전과 같음).
--   한 칸 = {"p": 회원 행 그대로, "g": 레벨 행 또는 null, "n": 대기 미션+퀘스트 수, "r": 역할(없으면 member), "v": 가입 경로(없으면 email)}
-- 되돌리기: 화면은 이 함수가 실패하면 예전 길로 받는다 → drop function public.admin_member_list_v2(text); 만 하면 예전 그대로.

create or replace function public.admin_member_list_v2(_branch_name text default null)
returns json
language sql
stable
security invoker
set search_path = public
set work_mem = '8MB'
as $function$
  with m as materialized (
    select p.*
      from public.profiles p
     where p.is_staff is not true
       and p.merged_into is null
       and (_branch_name is null or p.branch_name = _branch_name)
  ),
  pend as (
    select s.user_id, count(*)::int as n
      from (
        select ms.user_id from public.mission_submissions ms
         where ms.status = 'pending' and ms.user_id in (select m.user_id from m)
        union all
        select qs.user_id from public.quest_submissions qs
         where qs.status::text = 'pending' and qs.user_id in (select m.user_id from m)
      ) s
     group by s.user_id
  ),
  roles as (
    select ur.user_id, min(ur.role::text) as role
      from public.user_roles ur
     where ur.user_id in (select m.user_id from m)
     group by ur.user_id
  ),
  prov as (
    select gp.user_id, gp.signup_provider
      from public.get_signup_providers((select array_agg(m.user_id) from m)) gp
  )
  select coalesce(json_agg(
           json_build_object(
             'p', row_to_json(m),
             'g', case when mp.user_id is null then null else row_to_json(mp) end,
             'n', coalesce(pend.n, 0),
             'r', coalesce(roles.role, 'member'),
             'v', coalesce(prov.signup_provider, 'email'))
           order by m.created_at desc, m.user_id asc), '[]'::json)
    from m
    left join public.member_progress mp on mp.user_id = m.user_id
    left join pend on pend.user_id = m.user_id
    left join roles on roles.user_id = m.user_id
    left join prov on prov.user_id = m.user_id;
$function$;

comment on function public.admin_member_list_v2(text) is
  '회원관리 회원 목록 한 번에(문서 85 · 2026-12-09). SECURITY INVOKER — RLS 는 예전 조회와 같다. json 으로 만든다(첫 판 jsonb 보다 4배 빠름).';

revoke all on function public.admin_member_list_v2(text) from public, anon;
grant execute on function public.admin_member_list_v2(text) to authenticated;

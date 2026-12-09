-- DB 느려짐 대책 2단계 ① 1차 — 회원관리 회원 목록 서버 함수 첫 판 + 가입 경로 권한 검사 한 번만 (2026-12-09 대표님 「응 적용하자」 · 문서 85)
--
-- admin_member_list(jsonb) 는 첫 판이다. 재 보니 jsonb 로 만드는 데만 1초가 넘어(3,600명) 화면은 이 판을 쓰지 않고
-- json 으로 만드는 admin_member_list_v2(다음 마이그레이션 · 0.26초)를 쓴다.
-- 이 판을 지우려면 확인 창이 필요해서(drop) 일단 남겨 둔다 — 정리할 때: drop function public.admin_member_list(text);
--
-- get_signup_providers: 권한 검사(전체관리자 · 관리자)를 (select …) 로 감싸 한 번만 계산 — 뜻은 그대로(행마다 같은 값).
--   3,600명 기준 350ms → 23ms(12/09 실측). 승인함 · 회원 상세 · 회원관리 예전 길도 같이 빨라진다.
--   되돌리기: 20260410111557 의 본문(where 에 (select …) 없이)으로.

create or replace function public.admin_member_list(_branch_name text default null)
returns jsonb
language sql
stable
security invoker
set search_path = public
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
  prov as (
    select gp.user_id, gp.signup_provider
      from public.get_signup_providers((select array_agg(m.user_id) from m)) gp
  )
  select coalesce(jsonb_agg(
           to_jsonb(m) || jsonb_build_object(
             '_prog', (select to_jsonb(mp) from public.member_progress mp where mp.user_id = m.user_id limit 1),
             '_pending', coalesce(pend.n, 0),
             '_role', coalesce((select ur.role::text from public.user_roles ur
                                 where ur.user_id = m.user_id order by ur.role::text limit 1), 'member'),
             '_provider', coalesce(prov.signup_provider, 'email'))
           order by m.created_at desc, m.user_id asc), '[]'::jsonb)
    from m
    left join pend on pend.user_id = m.user_id
    left join prov on prov.user_id = m.user_id;
$function$;

comment on function public.admin_member_list(text) is
  '회원관리 회원 목록 한 번에(문서 85 · 2026-12-09). SECURITY INVOKER — RLS 는 예전 조회와 같다.';

revoke all on function public.admin_member_list(text) from public, anon;
grant execute on function public.admin_member_list(text) to authenticated;

create or replace function public.get_signup_providers(_user_ids uuid[])
returns table(user_id uuid, signup_provider text)
language sql
stable security definer
set search_path to 'public'
as $function$
  with requested_ids as (
    select distinct unnest(_user_ids) as user_id
  )
  select
    au.id as user_id,
    case coalesce(au.raw_app_meta_data->>'provider', 'email')
      when 'google' then 'google'
      when 'apple' then 'apple'
      when 'microsoft' then 'microsoft'
      else 'email'
    end as signup_provider
  from requested_ids r
  join auth.users au on au.id = r.user_id
  where (select public.has_role(auth.uid(), 'super_admin'))
     or (select public.has_role(auth.uid(), 'admin'))
     or public.is_same_branch(au.id);
$function$;

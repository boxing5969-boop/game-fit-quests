-- 회원관리 목록 = 고른 지점 · 보이는 10명만 (2026-12-22 대표님 「3200명을 … 모두 인식할필요없이 선릉은 선릉만 역삼은 역삼만」 · 문서 96)
--   전: admin_member_list_v2 — 전 지점 3,654명 6.0MB 를 받아 화면이 10명씩 잘라 보였다. 후: 거르기 · 검색 · 정렬 · 쪽 나누기를 서버가 한다.
--   권한: SECURITY INVOKER — 행 보안이 예전 조회와 같다(지점장은 자기 지점만). 새 함수만 더한다(기존 함수 그대로).

-- 신체 정보 표시(넣은 날) — 보이는 회원만. 권한 · 공개 기준은 get_body_info_entered 와 같다. 볼 수 없는 사람에게는 빈 값.
create or replace function public.member_body_badges(_ids uuid[])
returns jsonb
language plpgsql stable security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_me uuid := auth.uid();
  v_all boolean;
  v_branch text;
  v_since timestamptz;
begin
  if v_me is null or coalesce(cardinality(_ids), 0) = 0 or cardinality(_ids) > 100 then return '{}'::jsonb; end if;
  v_all := public.has_role(v_me, 'super_admin') or public.has_role(v_me, 'admin');
  if not v_all then
    if not public.has_role(v_me, 'branch_manager') then return '{}'::jsonb; end if;
    select p.branch_name into v_branch from public.profiles p where p.user_id = v_me;
  end if;
  select (s.value->>'since')::timestamptz into v_since from public.app_settings s where s.key = 'body_info_staff_since';
  return coalesce((
    select jsonb_object_agg(x.user_id, x.at)
      from (select l.user_id, max(l.updated_at) as at
              from public.member_body_logs l
              join public.profiles p on p.user_id = l.user_id
             where l.user_id = any(_ids)
               and l.updated_at >= coalesce(v_since, 'infinity'::timestamptz)
               and (l.height_cm is not null or l.weight_kg is not null)
               and (v_all or p.branch_name = v_branch)
               and not public._body_info_private(l.user_id)
             group by l.user_id) x), '{}'::jsonb);
end $function$;

create or replace function public.admin_member_page(
  _branch_name text default null,
  _search text default null,
  _filter text default 'all',
  _sort text default 'level_desc',
  _offset integer default 0,
  _limit integer default 10)
returns json
language plpgsql stable
set search_path to 'public'
as $function$
declare
  v_q text := nullif(lower(btrim(coalesce(_search, ''))), '');
  v_body uuid[];
  v_out json;
begin
  if _filter in ('body_info', 'body_missing') then
    select coalesce(array_agg((e->>'user_id')::uuid), '{}') into v_body
      from jsonb_array_elements(public.get_body_info_entered() -> (case when _filter = 'body_info' then 'rows' else 'missing' end)) e;
  end if;

  with m as materialized (
    select p.user_id, p.created_at, p.is_approved, p.name, p.nickname, p.phone_number
      from public.profiles p
     where p.is_staff is not true
       and p.merged_into is null
       and (_branch_name is null or p.branch_name = _branch_name)
  ),
  pend as materialized (
    select s.user_id, count(*)::int as n
      from (
        select ms.user_id from public.mission_submissions ms where ms.status = 'pending'
        union all
        select qs.user_id from public.quest_submissions qs where qs.status::text = 'pending'
      ) s
     group by s.user_id
  ),
  f as materialized (
    select m.user_id, m.created_at, coalesce(pend.n, 0) as n,
           case when mp.user_id is null then 0
                else (case mp.current_rank::text when 'blue' then 10 when 'red' then 20 when 'black' then 30 else 0 end) + mp.current_level end as lv
      from m
      left join public.member_progress mp on mp.user_id = m.user_id
      left join pend on pend.user_id = m.user_id
     where (v_q is null
            or strpos(lower(coalesce(m.name, '')), v_q) > 0
            or strpos(lower(coalesce(m.nickname, '')), v_q) > 0
            or strpos(coalesce(m.phone_number, ''), v_q) > 0)
       and case _filter
             when 'pending' then coalesce(pend.n, 0) > 0
             when 'unapproved' then m.is_approved is not true
             when 'boss_ready' then coalesce(mp.current_level = 10, false)
             when 'active' then coalesce(mp.streak_days > 0, false)
             when 'body_info' then m.user_id = any(v_body)
             when 'body_missing' then m.user_id = any(v_body)
             else true
           end
  ),
  pg as materialized (
    select f.*, row_number() over (
             order by case when _sort = 'pending_count' then f.n else f.lv end desc, f.created_at desc, f.user_id asc) as rn
      from f
     order by rn
    offset greatest(coalesce(_offset, 0), 0)
     limit least(greatest(coalesce(_limit, 10), 1), 5000)
  ),
  prov as (
    select gp.user_id, gp.signup_provider
      from public.get_signup_providers((select array_agg(pg.user_id) from pg)) gp
  )
  select json_build_object(
    'total', (select count(*) from f),
    'unapproved', (select count(*) from m where m.is_approved is not true),
    'body', case when coalesce(_limit, 10) <= 100 then public.member_body_badges((select array_agg(pg.user_id) from pg)) end,
    'rows', coalesce((
      select json_agg(json_build_object(
               'p', row_to_json(p),
               'g', case when mp.user_id is null then null else row_to_json(mp) end,
               'n', pg.n,
               'r', coalesce((select min(ur.role::text) from public.user_roles ur where ur.user_id = pg.user_id), 'member'),
               'v', coalesce(prov.signup_provider, 'email')) order by pg.rn)
        from pg
        join public.profiles p on p.user_id = pg.user_id
        left join public.member_progress mp on mp.user_id = pg.user_id
        left join prov on prov.user_id = pg.user_id), '[]'::json))
    into v_out;
  return v_out;
end $function$;

-- 지점 비교 — 지점마다 회원 번호를 다 받아 150명씩 나눠 묻던 것(요청 약 60개)을 한 번으로. 숫자 기준은 예전 화면 그대로.
create or replace function public.admin_branch_compare()
returns json
language sql stable
set search_path to 'public'
as $function$
  with m as materialized (
    select p.user_id, p.branch_name, p.is_approved
      from public.profiles p
      join public.branches b on b.name = p.branch_name and b.is_visible is not false
     where p.is_staff is not true
  ),
  prog as (
    select m.branch_name,
           count(*) filter (where mp.streak_days > 0) as active,
           round(avg((case mp.current_rank::text when 'blue' then 10 when 'red' then 20 when 'black' then 30 else 0 end) + mp.current_level), 1) as lv
      from m join public.member_progress mp on mp.user_id = m.user_id group by m.branch_name
  ),
  xp as (
    select m.branch_name, sum(x.amount) as amount
      from public.xp_logs x join m on m.user_id = x.user_id
     where x.created_at >= now() - interval '7 days' group by m.branch_name
  ),
  pend as (
    select m.branch_name, count(*) as n
      from public.mission_submissions s join m on m.user_id = s.user_id
     where s.status = 'pending' group by m.branch_name
  )
  select coalesce(json_agg(json_build_object(
           'branch_name', b.name,
           'total_members', (select count(*) from m where m.branch_name = b.name and m.is_approved),
           'active_members', coalesce(prog.active, 0),
           'weekly_xp', coalesce(xp.amount, 0),
           'avg_level', coalesce(prog.lv, 0),
           'pending_count', coalesce(pend.n, 0)) order by b.name), '[]'::json)
    from public.branches b
    left join prog on prog.branch_name = b.name
    left join xp on xp.branch_name = b.name
    left join pend on pend.branch_name = b.name
   where b.is_visible is not false;
$function$;

revoke all on function public.member_body_badges(uuid[]) from public, anon;
revoke all on function public.admin_member_page(text, text, text, text, integer, integer) from public, anon;
revoke all on function public.admin_branch_compare() from public, anon;
grant execute on function public.member_body_badges(uuid[]) to authenticated, service_role;
grant execute on function public.admin_member_page(text, text, text, text, integer, integer) to authenticated, service_role;
grant execute on function public.admin_branch_compare() to authenticated, service_role;

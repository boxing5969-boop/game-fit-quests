-- 코치님 모드 함수 2개를 저장소에 맞춤 (2026-12-04 · DB 어긋남 점검 빨간불 「저장소에 정의가 없는 DB 함수」 · 문서 없음 — 다른 창 일)
--   2026-11-27 다른 창이 DB 에만 만든 view_as_coach_choices · view_as_coach_call 을 DB 지금 정의(pg_get_functiondef) 그대로 옮겼다.
--   DB 변경 없음(운영에 다시 적용하지 않음 · 같은 정의 · 권한 · 설명도 지금 그대로). 고칠 때는 이 파일이 아니라 DB 지금 정의 위에.

CREATE OR REPLACE FUNCTION public.view_as_coach_choices()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null or not public._strategy_hq(v_me) then
    raise exception '코치님 모드는 대표님 계정만 쓸 수 있어요' using errcode = '42501';
  end if;
  return coalesce((
    with people as (
      select s.user_id, s.branch_name as branch
        from public.ops_staff s
        join public.ops_branches b on b.branch_name = s.branch_name and b.enabled
       where s.active and s.user_id is not null
      union
      select m.user_id, coalesce(m.branch_name, p.branch_name)
        from public.ops_managers m
        left join public.profiles p on p.user_id = m.user_id
       where m.user_id is not null
    ), one as (
      select distinct on (x.user_id) x.user_id, x.branch
        from people x
       order by x.user_id, x.branch
    ), rows as (
      select o.user_id,
             o.branch,
             coalesce(nullif(btrim(p.name), ''),
                      (select s.name from public.ops_staff s where s.user_id = o.user_id order by s.active desc, s.created_at desc limit 1),
                      '이름 없음') as name,
             (select m.title from public.ops_managers m where m.user_id = o.user_id order by m.created_at limit 1) as manager,
             nullif(btrim(p.staff_title), '') as staff_title,
             coalesce(p.is_staff, false) as is_staff,
             coalesce((select r.role::text from public.user_roles r where r.user_id = o.user_id limit 1), 'member') as role,
             exists (select 1 from public.ops_staff s where s.user_id = o.user_id and s.active and s.pt_freelancer) as pt
        from one o
        left join public.profiles p on p.user_id = o.user_id
       where not public._strategy_hq(o.user_id)
    )
    select jsonb_agg(jsonb_build_object(
             'user_id', r.user_id,
             'name', r.name,
             'branch', r.branch,
             'title', coalesce(r.staff_title, r.manager, '코치'),
             'role', r.role,
             'is_staff', r.is_staff,
             'manager', r.manager,
             'pt', r.pt)
           order by r.branch, r.manager is null, r.name)
      from rows r
  ), '[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.view_as_coach_call(p_user uuid, p_fn text, p_args jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_me uuid := auth.uid();
  -- 코치님 모드에서 그 사람 아이디로 불러도 되는 읽기 함수 (본사가 이미 볼 수 있는 운영 자료만)
  v_allowed constant text[] := array[
    'ops_me', 'ops_month', 'ops_candidates', 'ops_manager_list', 'ops_sales_scope', 'ops_costs',
    'ops_pt_month', 'ops_pt_record', 'ops_pt_close_list', 'ops_pt_statement_head', 'ops_pt_reports', 'ops_pt_asks',
    'ops_pt_book_board', 'ops_pt_member_check_list', 'pt_deduct_checks',
    'ops_contract_mine', 'ops_contract_list', 'ops_contract_branch', 'ops_contract_get',
    'ops_duty_reports', 'ops_clean_day', 'ops_clean_report', 'ops_task_board', 'ops_tasks_day', 'ops_meet_today',
    'leader_home', 'leader_owner_home', 'coach_daily_me', 'coach_manual_me', 'coach_manual_board', 'coach_manual_book',
    'growth_coach_state', 'crm_scope'];
  v_args jsonb := coalesce(p_args, '{}'::jsonb);
  v_old_sub text := current_setting('request.jwt.claim.sub', true);
  v_old_claims text := current_setting('request.jwt.claims', true);
  v_oid oid;
  v_proname name;
  v_names text[];
  v_types oid[];
  v_vol "char";
  v_ret oid;
  v_n integer;
  v_call text := '';
  v_name text;
  v_out jsonb;
  c public.ops_contracts;
  v_manage boolean;
  v_worker boolean;
begin
  if v_me is null or not public._strategy_hq(v_me) then
    raise exception '코치님 모드는 대표님 계정만 쓸 수 있어요' using errcode = '42501';
  end if;
  if p_user is null or public._strategy_hq(p_user) or not (
       exists (select 1 from public.ops_staff s
                 join public.ops_branches b on b.branch_name = s.branch_name and b.enabled
                where s.user_id = p_user and s.active)
       or exists (select 1 from public.ops_managers m where m.user_id = p_user)) then
    raise exception '앱 계정이 있는 근무자만 고를 수 있어요' using errcode = '42501';
  end if;
  if jsonb_typeof(v_args) <> 'object' then
    raise exception '인자가 이상해요' using errcode = '22023';
  end if;
  if p_fn is null or not (p_fn = any (v_allowed)) then
    if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = p_fn and p.provolatile = 'v') then
      raise exception '코치님 모드에서는 보기만 돼요. 저장이나 신청은 아래 띠를 눌러 대표 화면에서 해 주세요' using errcode = '42501';
    end if;
    raise exception '이 화면은 코치님 모드에서 볼 수 없어요' using errcode = '42501';
  end if;

  -- 여기서부터 이 거래는 끝날 때까지 읽기만 (쓰기 · 알림 · 기록 남기기 모두 막힘)
  perform set_config('transaction_read_only', 'on', true);

  -- 계약서 한 장 — 대표님 권한으로 읽고(본사는 '읽음'을 남기지 않는다) 그 사람 기준으로 열 수 있는지 · 버튼만 바꾼다
  if p_fn = 'ops_contract_get' then
    select * into c from public.ops_contracts where id = nullif(v_args ->> 'p_id', '')::uuid;
    if c.id is null then
      raise exception '계약서를 찾을 수 없어요';
    end if;
    v_manage := public._ops_can_see_pay(p_user, c.branch_name);
    v_worker := c.worker_user_id is not null and c.worker_user_id = p_user;
    if not v_manage and not v_worker then
      raise exception '이 계약서를 볼 수 없어요';
    end if;
    return public.ops_contract_get(c.id)
           || jsonb_build_object('can_manage', v_manage, 'is_worker', v_worker,
                                 'can_sign', c.status = 'sent' and (v_worker or v_manage));
  end if;

  select count(*) into v_n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = p_fn;
  if v_n <> 1 then
    raise exception '이 화면은 코치님 모드에서 볼 수 없어요' using errcode = '42501';
  end if;
  select p.oid, p.proname, p.proargnames, string_to_array(p.proargtypes::text, ' ')::oid[], p.provolatile, p.prorettype
    into v_oid, v_proname, v_names, v_types, v_vol, v_ret
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = p_fn;
  if v_ret <> 'jsonb'::regtype::oid or v_vol = 'v' then
    raise exception '이 화면은 코치님 모드에서 볼 수 없어요' using errcode = '42501';
  end if;

  -- 앱이 보낸 인자 이름 그대로(이름 붙여 부르기) — 앱이 안 보낸 인자는 함수 기본값
  for i in 1 .. coalesce(array_length(v_types, 1), 0) loop
    v_name := v_names[i];
    continue when v_name is null or not (v_args ? v_name);
    v_call := v_call || case when v_call = '' then '' else ', ' end
              || format('%I => %s', v_name,
                        case when v_types[i] = 'jsonb'::regtype::oid then format('($1 -> %L)', v_name)
                             else format('($1 ->> %L)::%s', v_name, format_type(v_types[i], null)) end);
  end loop;

  -- 그 사람 아이디로 — auth.uid() 가 이 값을 읽는다(이 거래 안에서만)
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user::text, 'role', 'authenticated')::text, true);
  begin
    execute format('select public.%I(%s)', v_proname, v_call) into v_out using v_args;
  exception when others then
    perform set_config('request.jwt.claim.sub', coalesce(v_old_sub, ''), true);
    perform set_config('request.jwt.claims', coalesce(v_old_claims, ''), true);
    raise;
  end;
  perform set_config('request.jwt.claim.sub', coalesce(v_old_sub, ''), true);
  perform set_config('request.jwt.claims', coalesce(v_old_claims, ''), true);
  return v_out;
end $function$;

comment on function public.view_as_coach_choices() is '코치님 모드 — 고를 수 있는 사람(앱 계정이 있는 활성 근무자 카드 + 운영본부 관리자, 본사 빼고). 본사만. 2026-11-27';
comment on function public.view_as_coach_call(uuid, text, jsonb) is '코치님 모드 — 정해 둔 읽기 함수만 그 사람 아이디로 불러 그대로 돌려준다(본사만 · 읽기 전용 거래 · 끝나면 원래 아이디). 2026-11-27';

revoke all on function public.view_as_coach_choices() from public, anon;
grant execute on function public.view_as_coach_choices() to authenticated, service_role;
revoke all on function public.view_as_coach_call(uuid, text, jsonb) from public, anon;
grant execute on function public.view_as_coach_call(uuid, text, jsonb) to authenticated, service_role;

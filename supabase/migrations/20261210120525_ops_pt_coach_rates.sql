-- 코치별 PT 단가 · PT 코치 2명 (2026-12-10 대표님 「현동이는 1회에 2만5천원 이야」 · 「코치님들은 단가를 서로 몰라야해」)
--
--   ① 수당표(ops_pt_rates)에 코치 칸 — 비우면 지점 기본, 채우면 그 코치만의 단가(같은 팀 크기 · 횟수면 코치 줄이 먼저)
--   ② 코치끼리 단가를 모르게 — 코치 본인에게는 「나에게 맞는 줄」만 보낸다(내 줄 + 내 줄이 없는 칸의 지점 기본).
--      다른 코치만의 단가 · 내 줄이 덮은 지점 기본은 보내지 않는다. 대표님 · 회계매니저 · 서버(세무 카톡)는 전체.
--   ③ PT 코치가 두 명 이상이어도 차감 · 기록이 담당 코치에게 붙게 — 「지점 PT 코치가 한 명이면 그 코치」 대신
--      그 회원의 PT 코치(_ops_pt_book_coach_of: 예약 → 최근 기록 → 지점 PT 코치가 한 명이면 그 코치).
--      PT 코치가 한 명인 지점은 지금과 똑같다.

-- ① 코치 칸 + 겹침 막기(같은 지점 · 팀 크기 · 횟수 · 시작일 · 코치)
alter table public.ops_pt_rates add column if not exists coach_staff_id uuid references public.ops_staff(id) on delete cascade;
comment on column public.ops_pt_rates.coach_staff_id is '비우면 지점 기본 단가 · 채우면 그 코치만의 단가(2026-12-10) — 코치에게는 _ops_pt_rates_json 이 그 코치 몫만 보낸다';
alter table public.ops_pt_rates drop constraint if exists ops_pt_rates_branch_name_team_size_sessions_valid_from_key;
create unique index if not exists ops_pt_rates_branch_kind_from_coach_key
  on public.ops_pt_rates (branch_name, team_size, sessions, valid_from, coach_staff_id) nulls not distinct;

-- ② 수당표 글(json) — _coach null = 지점 전체(대표님 · 회계매니저 · 서버) · 코치 id = 그 코치에게 맞는 줄만
create or replace function public._ops_pt_rates_json(_branch text, _coach uuid default null)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(jsonb_agg(jsonb_build_object('team_size', r.team_size, 'sessions', r.sessions, 'session_rate', r.session_rate,
                                               'valid_from', r.valid_from, 'coach_staff_id', r.coach_staff_id)
                            order by r.team_size, r.sessions, r.valid_from, r.coach_staff_id nulls first), '[]'::jsonb)
    from public.ops_pt_rates r
   where r.branch_name = _branch
     and (_coach is null
          or r.coach_staff_id = _coach
          or (r.coach_staff_id is null
              and not exists (select 1 from public.ops_pt_rates o
                               where o.branch_name = r.branch_name and o.coach_staff_id = _coach
                                 and o.team_size = r.team_size and o.sessions = r.sessions)));
$$;
revoke all on function public._ops_pt_rates_json(text, uuid) from public, anon, authenticated;

-- PT 화면 자료 — 수당표: 대표님 · 회계매니저 = 전체 · PT 코치 본인 = 그 코치 몫만(코치끼리 단가를 모르게)
create or replace function public.ops_pt_month(p_branch text, p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_from date := date_trunc('month', p_month)::date;
  v_to date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  v_manage boolean := public._ops_can_manage(v_uid, p_branch);
  v_pay boolean := public._ops_can_see_pay(v_uid, p_branch);
  v_mine uuid;
begin
  if v_uid is null then raise exception '로그인이 필요해요'; end if;
  if not v_manage then
    select s.id into v_mine from public.ops_staff s
     where s.branch_name = p_branch and s.user_id = v_uid and s.pt_freelancer and s.active limit 1;
    if v_mine is null then raise exception 'PT 자료를 볼 수 없어요'; end if;
  end if;

  return jsonb_build_object(
    'branch', p_branch,
    'month', to_char(v_from, 'YYYY-MM-DD'),
    'manage', v_manage,
    'pay', v_pay or v_mine is not null,
    'me_staff', v_mine,
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'name', coalesce(nullif(btrim(p.name), ''), '회원'),
                                          'ticket', p.pt_ticket, 'remaining', p.pt_remaining,
                                          'end_date', p.pt_end_date, 'checked_at', p.pt_checked_at)
             order by p.pt_remaining nulls last, p.name)
        from public.profiles p
       where p.branch_name = p_branch and p.pt_ticket is not null and coalesce(p.is_test_account, false) = false), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'member_user_id', e.member_user_id, 'member_name', e.member_name,
                                          'ticket_name', e.ticket_name, 'before', e.before_remaining, 'after', e.after_remaining,
                                          'used', e.used, 'kind', e.kind, 'status', e.status, 'coach_staff_id', e.coach_staff_id,
                                          'work_date', e.work_date, 'detected_at', e.detected_at, 'note', e.note)
             order by e.work_date desc, e.detected_at desc)
        from public.ops_pt_events e
       where e.branch_name = p_branch and e.work_date between v_from and v_to
         and (v_manage or e.coach_staff_id = v_mine)), '[]'::jsonb),
    'rates', case
               when v_pay then public._ops_pt_rates_json(p_branch, null)
               when v_mine is not null then public._ops_pt_rates_json(p_branch, v_mine)
               else '[]'::jsonb
             end);
end $function$;

-- 계약서 자료(대표님 · 회계매니저만) — 수당표 전체에 코치 칸(화면이 그 근무자 몫을 골라 채운다)
create or replace function public.ops_contract_list(p_staff_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_staff public.ops_staff;
begin
  if v_uid is null then raise exception '로그인이 필요해요'; end if;
  select * into v_staff from public.ops_staff where id = p_staff_id;
  if v_staff.id is null then raise exception '근무자를 찾을 수 없어요'; end if;
  if not public._ops_can_see_pay(v_uid, v_staff.branch_name) then
    raise exception '계약서는 대표님 · 회계매니저만 볼 수 있어요';
  end if;
  return jsonb_build_object(
    'branch', v_staff.branch_name,
    'hq', public._strategy_hq(v_uid),
    'employer', public._ops_employer_json(v_staff.branch_name),
    'contracts', coalesce((select jsonb_agg(public._ops_contract_brief(c) order by c.created_at desc)
                             from public.ops_contracts c where c.staff_id = p_staff_id), '[]'::jsonb),
    'last_labor', (select c.terms from public.ops_contracts c
                    where c.branch_name = v_staff.branch_name and c.kind = 'labor' order by c.created_at desc limit 1),
    'last_freelance', (select c.terms from public.ops_contracts c
                        where c.branch_name = v_staff.branch_name and c.kind = 'freelance' order by c.created_at desc limit 1),
    'pt_rates', public._ops_pt_rates_json(v_staff.branch_name, null));
end $function$;

-- 세무 카톡(서버 전용) PT 자료 — 수당표 전체에 코치 칸
create or replace function public._ops_pay_tax_pt(p_branch text, p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_from date := date_trunc('month', p_month)::date;
  v_to date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
begin
  return jsonb_build_object(
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'name', coalesce(nullif(btrim(p.name), ''), '회원'),
                                          'ticket', p.pt_ticket, 'remaining', p.pt_remaining,
                                          'end_date', p.pt_end_date, 'checked_at', p.pt_checked_at))
        from public.profiles p
       where p.branch_name = p_branch and p.pt_ticket is not null and coalesce(p.is_test_account, false) = false), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'member_user_id', e.member_user_id, 'member_name', e.member_name,
                                          'ticket_name', e.ticket_name, 'before', e.before_remaining, 'after', e.after_remaining,
                                          'used', e.used, 'kind', e.kind, 'status', e.status, 'coach_staff_id', e.coach_staff_id,
                                          'work_date', e.work_date, 'detected_at', e.detected_at, 'note', e.note)
             order by e.work_date desc, e.detected_at desc)
        from public.ops_pt_events e
       where e.branch_name = p_branch and e.work_date between v_from and v_to), '[]'::jsonb),
    'rates', public._ops_pt_rates_json(p_branch, null),
    'modes', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', m.member_user_id, 'team_size', m.team_size, 'from_date', m.from_date, 'note', m.note)
                     order by m.member_user_id, m.from_date)
        from public.ops_pt_member_modes m where m.branch_name = p_branch), '[]'::jsonb));
end $function$;
revoke all on function public._ops_pay_tax_pt(text, date) from public, anon, authenticated;
grant execute on function public._ops_pay_tax_pt(text, date) to service_role;

-- ③ PT 코치 두 명 이상 — 「지점 PT 코치가 한 명이면 그 코치」를 「그 회원의 PT 코치」로(덧대기 · DB 지금 정의 위에, 바꿀 자리가 정확히 한 곳일 때만)
do $do$
declare
  d text;
  n int;
  pat_capture constant text :=
    'if \(select count\(\*\) from public\.ops_staff s where s\.branch_name = v_branch and s\.active and s\.pt_freelancer\) = 1 then\s+select s\.id into v_coach from public\.ops_staff s where s\.branch_name = v_branch and s\.active and s\.pt_freelancer;\s+end if;';
  pat_default constant text :=
    'if v_coach is null and \(select count\(\*\) from public\.ops_staff c where c\.branch_name = v_branch and c\.pt_freelancer and c\.active\) = 1 then\s+select c\.id into v_coach from public\.ops_staff c where c\.branch_name = v_branch and c\.pt_freelancer and c\.active;\s+end if;';
  f text;
begin
  -- 브로제이 차감이 들어올 때(profiles 트리거) — 차감의 담당 코치
  d := pg_get_functiondef('public._ops_pt_capture()'::regprocedure);
  n := (select count(*) from regexp_matches(d, pat_capture, 'g'));
  if n <> 1 then raise exception '_ops_pt_capture: 바꿀 자리가 %곳이에요(1곳이어야 해요)', n; end if;
  execute regexp_replace(d, pat_capture,
    '-- 담당 코치 = 그 회원의 PT 코치(예약 → 최근 기록 → 지점 PT 코치가 한 명이면 그 코치) · PT 코치 2명(2026-12-10)
    v_coach := public._ops_pt_book_coach_of(v_branch, new.user_id);');

  -- 관리자가 코치를 고르지 않고 기록 · 예약 · 신고할 때의 기본 코치
  foreach f in array array['public.ops_pt_session_save(jsonb)', 'public.ops_pt_booking_save(jsonb)', 'public.ops_pt_report_send(jsonb)'] loop
    d := pg_get_functiondef(f::regprocedure);
    n := (select count(*) from regexp_matches(d, pat_default, 'g'));
    if n <> 1 then raise exception '%: 바꿀 자리가 %곳이에요(1곳이어야 해요)', f, n; end if;
    execute regexp_replace(d, pat_default,
      'if v_coach is null then v_coach := public._ops_pt_book_coach_of(v_branch, v_member); end if;   -- 그 회원의 PT 코치 → 지점 PT 코치가 한 명이면 그 코치(2026-12-10 PT 코치 2명)');
  end loop;
end
$do$;

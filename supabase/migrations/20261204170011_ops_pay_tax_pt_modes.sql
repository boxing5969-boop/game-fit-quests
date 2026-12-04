-- 세무 급여 카톡 PT 수당 — 2:1 PT 회원(ops_pt_member_modes)도 함께 (2026-12-04 · 빠뜨려 근무 탭 240만 원보다 크게 나감)
-- 서버 전용 — ops_pt_month 와 같은 모양(차감 기록 · PT 회원 · 수당표), 로그인 없이 Edge ops-pay-tax 만 부른다.
create or replace function public._ops_pay_tax_pt(p_branch text, p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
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
    'rates', coalesce((
      select jsonb_agg(jsonb_build_object('team_size', r.team_size, 'sessions', r.sessions, 'session_rate', r.session_rate,
                                          'valid_from', r.valid_from) order by r.team_size, r.sessions, r.valid_from)
        from public.ops_pt_rates r where r.branch_name = p_branch), '[]'::jsonb),
    'modes', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', m.member_user_id, 'team_size', m.team_size, 'from_date', m.from_date, 'note', m.note)
                     order by m.member_user_id, m.from_date)
        from public.ops_pt_member_modes m where m.branch_name = p_branch), '[]'::jsonb));
end $$;

revoke all on function public._ops_pay_tax_pt(text, date) from public, anon, authenticated;
grant execute on function public._ops_pay_tax_pt(text, date) to service_role;

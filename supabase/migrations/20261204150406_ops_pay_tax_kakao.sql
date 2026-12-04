-- 세무 담당자 급여 카톡 (2026-12-04 대표님 「마이복서 153 월급 내역을 카톡으로 세무 담당자에게도 자동으로 발송하자」)
-- 매일 09:27 KST 크론 → Edge ops-pay-tax:
--   1일(또는 그 뒤 첫 실행)에 지난달 「초안」 한 번, 근무자 전원 명세 확정이 끝나면 「확정」 한 번.
--   글은 앱 근무 탭과 같은 셈(src/lib/opsPayTax.ts 묶음) · 보내기는 153OS 워커 /api/external/payroll-kakao(지점별 세무 담당자 · 하루 5통 상한).
-- 기록은 ops_pay_remind_log kind 'tax_draft' · 'tax_final'(한 달 한 번씩).

-- 서버 전용 — 지점 · 달의 근무 자료(금액 포함) + 계약 조건 · 확정 + 아직 확정 안 된 사람 수
create or replace function public._ops_pay_tax_data(p_branch text, p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_from date := date_trunc('month', p_month)::date;
  v_to date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  v_ids uuid[];
  v_left int;
begin
  select coalesce(array_agg(id), '{}') into v_ids from public.ops_staff where branch_name = p_branch;

  select count(*) into v_left
    from public.ops_staff s
   where s.branch_name = p_branch and s.kind not in ('freelancer', 'volunteer') and s.pay_type <> 'none'
     and (s.start_date is null or s.start_date <= v_to)
     and (s.end_date is null or s.end_date >= v_from)
     and (s.active or s.end_date >= v_from)
     and not exists (select 1 from public.ops_pay_confirms c where c.staff_id = s.id and c.month = v_from);

  return jsonb_build_object(
    'branch', p_branch,
    'month', to_char(v_from, 'YYYY-MM-DD'),
    'today', to_char((now() at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD'),
    'left', v_left,
    'sent', coalesce((select jsonb_agg(l.kind) from public.ops_pay_remind_log l
                       where l.branch_name = p_branch and l.month = v_from and l.kind in ('tax_draft', 'tax_final')), '[]'::jsonb),
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id, 'user_id', s.user_id, 'name', s.name, 'kind', s.kind, 'pay_type', s.pay_type,
               'hourly_wage', s.hourly_wage, 'monthly_salary', s.monthly_salary,
               'pt_freelancer', s.pt_freelancer, 'checkin_required', s.checkin_required,
               'start_date', s.start_date, 'end_date', s.end_date, 'active', s.active)
             order by s.active desc, s.name)
        from public.ops_staff s where s.id = any(v_ids)), '[]'::jsonb),
    'rules', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'staff_id', r.staff_id, 'weekday', r.weekday,
               'start_time', to_char(r.start_time, 'HH24:MI'), 'end_time', to_char(r.end_time, 'HH24:MI'),
               'valid_from', r.valid_from, 'valid_to', r.valid_to)
             order by r.staff_id, r.weekday, r.start_time)
        from public.ops_shift_rules r
       where r.staff_id = any(v_ids) and r.valid_from <= v_to and (r.valid_to is null or r.valid_to >= v_from)), '[]'::jsonb),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'staff_id', e.staff_id, 'work_date', e.work_date, 'kind', e.kind, 'status', e.status,
               'minutes', e.minutes,
               'start_time', to_char(e.start_time, 'HH24:MI'), 'end_time', to_char(e.end_time, 'HH24:MI'),
               'cover_staff_id', e.cover_staff_id, 'reason', null)
             order by e.work_date, e.created_at)
        from public.ops_day_entries e
       where (e.staff_id = any(v_ids) or e.cover_staff_id = any(v_ids))
         and e.work_date between v_from and v_to and e.status <> 'canceled'), '[]'::jsonb),
    'checkins', coalesce((
      select jsonb_agg(jsonb_build_object('staff_id', x.staff_id, 'work_date', x.d,
                                          'at_hm', to_char(x.first_at at time zone 'Asia/Seoul', 'HH24:MI'))
             order by x.d)
        from (select s.id as staff_id, l.attend_date as d, min(l.checked_in_at) as first_at
                from public.ops_staff s
                join public.staff_duty_logs l
                  on l.branch_name = s.branch_name
                 and l.attend_date between v_from and v_to
                 and ((s.user_id is not null and l.user_id = s.user_id) or l.staff_name = s.name)
               where s.id = any(v_ids)
               group by s.id, l.attend_date) x), '[]'::jsonb),
    'terms', coalesce((select jsonb_agg(t) from (select public._ops_pay_terms(x, v_from) t from unnest(v_ids) x) z where t is not null), '[]'::jsonb),
    'confirms', coalesce((select jsonb_agg(public._ops_pay_confirm_json(c)) from public.ops_pay_confirms c
                           where c.staff_id = any(v_ids) and c.month = v_from), '[]'::jsonb));
end $$;

revoke all on function public._ops_pay_tax_data(text, date) from public, anon, authenticated;
grant execute on function public._ops_pay_tax_data(text, date) to service_role;

-- 매일 09:27 KST — 보낼 게 없으면 Edge 가 바로 끝낸다
do $$ begin perform cron.unschedule('ops-pay-tax'); exception when others then null; end $$;
select cron.schedule('ops-pay-tax', '27 0 * * *', $job$
  select net.http_post(
    url := 'https://whnczhxyjmyywhlfbgsd.supabase.co/functions/v1/ops-pay-tax',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-auto-key', (select value from public.internal_sync_config where key = 'auto_sync_key')),
    body := jsonb_build_object('source', 'cron'),
    timeout_milliseconds := 60000);
$job$);

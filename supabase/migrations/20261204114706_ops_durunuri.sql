-- 두루누리 체크 (2026-12-04 대표님 「두루누리 체크 버튼 만들어주고 체크하면 적용되고 체크하지 않으면 적용시키지 않고」)
--   근무자 카드 급여 명세의 「두루누리」 칸 — 체크한 달부터 36개월, 국민연금 · 고용보험(실업급여) 근로자 몫 · 사업주 몫의 80% 를 뺀다.
--   셈은 화면(src/lib/opsPayroll.ts durunuriActive · afterDurunuri) — 서버는 체크한 달만 둔다.
--   보기: 돈을 보는 분(_ops_can_see_pay = 대표님 · 회계매니저)은 지점 전체, 근무자는 본인 것만(내 급여 명세 공제가 맞게).
--   바꾸기: 대표님 · 회계매니저만. 새 표 · 새 함수만(기존 함수는 그대로).
-- 되돌리기: drop function public.ops_durunuri_set(uuid, boolean, date); drop function public.ops_durunuri_list(text); drop table public.ops_staff_durunuri;

create table if not exists public.ops_staff_durunuri (
  staff_id uuid primary key references public.ops_staff(id) on delete cascade,
  from_month date not null,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  constraint ops_staff_durunuri_first_day check (from_month = date_trunc('month', from_month)::date)
);
alter table public.ops_staff_durunuri enable row level security;
revoke all on public.ops_staff_durunuri from anon, authenticated;

create or replace function public.ops_durunuri_list(p_branch text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_pay boolean;
begin
  if v_uid is null then return '[]'::jsonb; end if;
  v_pay := public._ops_can_see_pay(v_uid, p_branch);
  return coalesce((
    select jsonb_agg(jsonb_build_object('staff_id', d.staff_id, 'from_month', d.from_month) order by d.from_month)
    from public.ops_staff_durunuri d
    join public.ops_staff s on s.id = d.staff_id
    where s.branch_name = p_branch and (v_pay or s.user_id = v_uid)
  ), '[]'::jsonb);
end
$function$;
revoke execute on function public.ops_durunuri_list(text) from public, anon;
grant execute on function public.ops_durunuri_list(text) to authenticated;

-- 체크(p_on true) = 그 달(p_from)부터 · 체크 해제(false) = 지움
create or replace function public.ops_durunuri_set(p_staff uuid, p_on boolean, p_from date default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_from date := date_trunc('month', coalesce(p_from, (now() at time zone 'Asia/Seoul')::date))::date;
  v_next date := (date_trunc('month', now() at time zone 'Asia/Seoul') + interval '1 month')::date;
  s public.ops_staff;
begin
  select * into s from public.ops_staff where id = p_staff;
  if s.id is null then raise exception '근무자를 찾지 못했어요'; end if;
  if not public._ops_can_see_pay(v_uid, s.branch_name) then raise exception '두루누리는 대표님 · 회계매니저만 바꿀 수 있어요'; end if;
  if not coalesce(p_on, false) then
    delete from public.ops_staff_durunuri where staff_id = p_staff;
    return jsonb_build_object('ok', true, 'on', false);
  end if;
  if v_from > v_next then raise exception '다음 달까지만 고를 수 있어요'; end if;
  insert into public.ops_staff_durunuri (staff_id, from_month, updated_by, updated_at)
  values (p_staff, v_from, v_uid, now())
  on conflict (staff_id) do update set from_month = excluded.from_month, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  return jsonb_build_object('ok', true, 'on', true, 'from_month', v_from);
end
$function$;
revoke execute on function public.ops_durunuri_set(uuid, boolean, date) from public, anon;
grant execute on function public.ops_durunuri_set(uuid, boolean, date) to authenticated;

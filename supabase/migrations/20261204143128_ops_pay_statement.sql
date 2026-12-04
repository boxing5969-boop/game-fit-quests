-- 2026-12-04 대표님 「주휴수당이랑 4대보험 공제 … 근로자도 정확히 알 수 있도록」 · 「추천대로 하자. 그리고 회계매니저에게 자동으로 카톡 보내자」
-- 급여 명세 2단계 — 계산은 화면(src/lib/opsPayroll.ts). 서버는
--   ① 계약서 조건(주휴일 · 4대보험 가입) ② 소득세 확정 금액 ③ 매달 1일 · 5일 확정 알림(회계매니저 — 없으면 대표님)
--   보기 권한: 돈을 보는 분(_ops_can_see_pay = 대표님 · 회계매니저)은 지점 전체, 근무자는 본인 것만.
--   카톡(알림톡)은 카카오 비즈채널 · 템플릿 심사가 있어야 해서 지금은 앱 알림(휴대폰 푸시)으로 보낸다.

create table if not exists public.ops_pay_confirms (
  staff_id     uuid not null references public.ops_staff(id) on delete cascade,
  month        date not null,
  branch_name  text not null,
  income_tax   integer not null check (income_tax between 0 and 100000000),
  local_tax    integer not null check (local_tax between 0 and 10000000),
  dependents   smallint not null default 1 check (dependents between 1 and 20),
  note         text,
  confirmed_by uuid,
  confirmed_at timestamptz not null default now(),
  primary key (staff_id, month)
);
alter table public.ops_pay_confirms enable row level security;
revoke all on public.ops_pay_confirms from anon, authenticated;

create table if not exists public.ops_pay_remind_log (
  branch_name text not null,
  month       date not null,
  kind        text not null,
  sent_at     timestamptz not null default now(),
  primary key (branch_name, month, kind)
);
alter table public.ops_pay_remind_log enable row level security;
revoke all on public.ops_pay_remind_log from anon, authenticated;

-- 그 달에 쓰는 근로계약서(서명 완료 · 근로) 조건
create or replace function public._ops_pay_terms(p_staff uuid, p_month date)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $function$
  select jsonb_build_object(
           'staff_id', c.staff_id, 'contract_id', c.id,
           'weekly_holiday', c.terms -> 'weeklyHoliday',
           'insurance', c.terms -> 'insurance')
    from public.ops_contracts c
   where c.staff_id = p_staff and c.kind = 'labor' and c.status = 'signed'
     and (c.start_date is null or c.start_date <= (p_month + interval '1 month - 1 day')::date)
     and (c.end_date is null or c.end_date >= p_month)
   order by c.worker_signed_at desc nulls last, c.created_at desc
   limit 1
$function$;
revoke execute on function public._ops_pay_terms(uuid, date) from public, anon, authenticated;

create or replace function public._ops_pay_confirm_json(c public.ops_pay_confirms)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $function$
  select jsonb_build_object(
    'staff_id', c.staff_id, 'month', c.month, 'income_tax', c.income_tax, 'local_tax', c.local_tax,
    'dependents', c.dependents, 'note', c.note, 'confirmed_at', c.confirmed_at,
    'confirmed_by_name', (select coalesce(nullif(p.name, ''), p.nickname) from public.profiles p where p.user_id = c.confirmed_by))
$function$;
revoke execute on function public._ops_pay_confirm_json(public.ops_pay_confirms) from public, anon, authenticated;

-- 명세에 필요한 것 — 계약서 조건 · 확정 금액
create or replace function public.ops_pay_sheet(p_branch text, p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_month date := date_trunc('month', p_month)::date;
  v_pay boolean := public._ops_can_see_pay(v_uid, p_branch);
  v_ids uuid[];
begin
  if v_uid is null then
    return jsonb_build_object('pay', false, 'terms', '[]'::jsonb, 'confirms', '[]'::jsonb);
  end if;
  if v_pay then
    select coalesce(array_agg(s.id), '{}') into v_ids from public.ops_staff s where s.branch_name = p_branch;
  else
    select coalesce(array_agg(s.id), '{}') into v_ids from public.ops_staff s where s.branch_name = p_branch and s.user_id = v_uid;
  end if;
  return jsonb_build_object(
    'pay', v_pay,
    'terms', coalesce((select jsonb_agg(t) from (select public._ops_pay_terms(x, v_month) t from unnest(v_ids) x) z where t is not null), '[]'::jsonb),
    'confirms', coalesce((select jsonb_agg(public._ops_pay_confirm_json(c)) from public.ops_pay_confirms c
                           where c.staff_id = any(v_ids) and c.month = v_month), '[]'::jsonb));
end
$function$;
revoke execute on function public.ops_pay_sheet(text, date) from public, anon;
grant execute on function public.ops_pay_sheet(text, date) to authenticated;

-- 소득세 확정(대표님 · 회계매니저) — p_income_tax 가 null 이면 확정 취소(다시 예상값)
create or replace function public.ops_pay_confirm(p_staff uuid, p_month date, p_income_tax integer, p_local_tax integer default null,
                                                  p_dependents integer default 1, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_month date := date_trunc('month', p_month)::date;
  s public.ops_staff;
  c public.ops_pay_confirms;
begin
  select * into s from public.ops_staff where id = p_staff;
  if s.id is null then raise exception '근무자를 찾지 못했어요'; end if;
  if not public._ops_can_see_pay(v_uid, s.branch_name) then raise exception '급여는 대표님 · 회계매니저만 확정할 수 있어요'; end if;
  if v_month > date_trunc('month', now() at time zone 'Asia/Seoul')::date then raise exception '아직 오지 않은 달이에요'; end if;
  if p_income_tax is null then
    delete from public.ops_pay_confirms where staff_id = p_staff and month = v_month;
    return jsonb_build_object('ok', true, 'removed', true);
  end if;
  insert into public.ops_pay_confirms (staff_id, month, branch_name, income_tax, local_tax, dependents, note, confirmed_by, confirmed_at)
  values (p_staff, v_month, s.branch_name, greatest(0, p_income_tax),
          greatest(0, coalesce(p_local_tax, (floor(greatest(0, p_income_tax) * 0.1 / 10) * 10)::int)),
          greatest(1, least(20, coalesce(p_dependents, 1))), nullif(btrim(coalesce(p_note, '')), ''), v_uid, now())
  on conflict (staff_id, month) do update set
    income_tax = excluded.income_tax, local_tax = excluded.local_tax, dependents = excluded.dependents,
    note = excluded.note, confirmed_by = excluded.confirmed_by, confirmed_at = excluded.confirmed_at
  returning * into c;
  -- 근무자 본인에게 — 내 명세가 확정됐어요
  if s.user_id is not null and s.user_id <> v_uid then
    insert into public.notifications (user_id, title, body, link)
    values (s.user_id, '🧾 ' || extract(month from v_month)::int || '월 급여 명세가 확정됐어요',
            '근무 탭 「이번 달」에서 세전 · 공제 · 실수령을 확인해 주세요',
            '/office?tab=work&b=' || s.branch_name || '&day=' || to_char(v_month, 'YYYY-MM-DD'));
  end if;
  return jsonb_build_object('ok', true, 'confirm', public._ops_pay_confirm_json(c));
end
$function$;
revoke execute on function public.ops_pay_confirm(uuid, date, integer, integer, integer, text) from public, anon;
grant execute on function public.ops_pay_confirm(uuid, date, integer, integer, integer, text) to authenticated;

-- 매달 1일 · 5일 09:17 KST — 지난달 급여 명세 확정 알림(회계매니저 · 없으면 대표님)
create or replace function public.ops_pay_remind_tick(p_at date default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_today date := coalesce(p_at, (now() at time zone 'Asia/Seoul')::date);
  v_month date := (date_trunc('month', v_today) - interval '1 month')::date;
  v_kind text;
  b record;
  v_left int;
  v_sent int := 0;
begin
  if extract(day from v_today) = 1 then v_kind := 'd1';
  elsif extract(day from v_today) = 5 then v_kind := 'd5';
  else return jsonb_build_object('skip', true); end if;

  for b in select ob.branch_name from public.ops_branches ob where ob.enabled loop
    -- 지난달에 일한 근로자(프리랜서 · 무급 도우미 · 급여 없음 빼고) 가운데 아직 확정 안 된 사람
    select count(*) into v_left
      from public.ops_staff s
     where s.branch_name = b.branch_name and s.kind not in ('freelancer', 'volunteer') and s.pay_type <> 'none'
       and (s.start_date is null or s.start_date <= (v_month + interval '1 month - 1 day')::date)
       and (s.end_date is null or s.end_date >= v_month)
       and (s.active or s.end_date >= v_month)
       and not exists (select 1 from public.ops_pay_confirms c where c.staff_id = s.id and c.month = v_month);
    continue when v_left = 0;
    continue when exists (select 1 from public.ops_pay_remind_log l where l.branch_name = b.branch_name and l.month = v_month and l.kind = v_kind);

    insert into public.notifications (user_id, title, body, link)
    select distinct r.uid,
           case v_kind when 'd1' then '💰 ' else '⏰ 다시 알림 · ' end || extract(month from v_month)::int || '월 급여 명세 확정해 주세요 — '
             || replace(b.branch_name, '153복싱짐 ', ''),
           '아직 확정 안 된 근무자 ' || v_left || '명 · 주휴수당 · 4대보험 · 소득세(예상)를 확인하고 「확정」을 눌러 주세요',
           '/office?tab=work&b=' || b.branch_name || '&day=' || to_char(v_month, 'YYYY-MM-DD')
      from (
        select m.user_id as uid from public.ops_managers m
         where m.title = '회계매니저' and (m.branch_name is null or m.branch_name = b.branch_name)
        union
        -- 회계매니저가 없으면 대표님(전체 관리자)
        select ur.user_id from public.user_roles ur
         where ur.role::text = 'super_admin'
           and not exists (select 1 from public.ops_managers m2
                            where m2.title = '회계매니저' and (m2.branch_name is null or m2.branch_name = b.branch_name))
      ) r
     where r.uid is not null;
    insert into public.ops_pay_remind_log (branch_name, month, kind) values (b.branch_name, v_month, v_kind)
    on conflict do nothing;
    v_sent := v_sent + 1;
  end loop;
  return jsonb_build_object('month', v_month, 'kind', v_kind, 'branches', v_sent);
end
$function$;
revoke execute on function public.ops_pay_remind_tick(date) from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'ops-pay-remind';
select cron.schedule('ops-pay-remind', '17 0 1,5 * *', $$select public.ops_pay_remind_tick()$$);

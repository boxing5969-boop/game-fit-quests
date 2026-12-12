-- 다시 시작 21일 건강습관 수강권 (2026-12-12 대표님 「마이복서 153 안효철님처럼 등록후 1번에서 3번정도 밖에 못나왔는데 종료가 된분들은
--   습관을 만드는 21일 건강습관 수강권을 무료로 선물해서 다시 체육관을 다닐수있도록 하자」 → 20:21 「앱에 붙여줘」 · 문서 88).
--
-- 흐름: 대상 찾기(winback_candidates) → 데스크가 고르고 「선물 보내기」(Edge winback offer → winback_offer + 153OS 예약 문자)
--       → 회원이 수강권 탭에서 첫 운동 날을 골라 「받기」(winback_claim) → 데스크가 브로제이에 21일 0원 수강권을 넣고 「넣었어요」
--       → 21일 트레이닝 기록(출석한 날 · 목표 10일) → 단계 알림(winback_tick · winback_sms_due — 크론은 대표님 확인 뒤에 켠다).
-- 대상 셈: 앱에는 수강권 시작일이 없다(브로제이 지점 153OS memberships 도 비어 있음) → 「끝나기 전 lookback_days 동안 출석한 날」로 센다.
--   안효철 회원은 11/6 · 11/9 · 11/11 · 11/13 = 4일 → 기본 1~4일.
-- 숫자는 모두 winback_settings 에서 바꾼다. 자동 선물 · 단계 알림 스위치는 처음엔 꺼짐.
-- 표는 함수로만 쓴다.

-- 1) 설정 ───────────────────────────────────────────────────────────────────
create table if not exists public.winback_settings (
  id integer primary key default 1 check (id = 1),
  auto_offer boolean not null default false,          -- 새 대상에게 자동으로 선물 문자(크론)
  steps_on boolean not null default false,            -- 받은 분 · 안 받은 분 단계 알림(다시 알림 · 첫 출석 · 7 · 14일째 · 끝 3일 전)
  branches text[] not null default array['153복싱짐 선릉역점'],
  min_visits integer not null default 1 check (min_visits between 0 and 30),
  max_visits integer not null default 4 check (max_visits between 0 and 30),
  lookback_days integer not null default 90 check (lookback_days between 7 and 365),
  ended_min_days integer not null default 3 check (ended_min_days between 0 and 60),
  ended_max_days integer not null default 60 check (ended_max_days between 1 and 180),
  claim_days integer not null default 14 check (claim_days between 1 and 60),
  pass_days integer not null default 21 check (pass_days between 7 and 60),
  goal_visits integer not null default 10 check (goal_visits between 1 and 60),
  remind_after_days integer not null default 5 check (remind_after_days between 1 and 30),
  renew_benefit text check (renew_benefit is null or char_length(renew_benefit) <= 60),
  optout_line text not null default '무료수신거부 080-870-1666' check (char_length(optout_line) <= 60),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into public.winback_settings (id) values (1) on conflict (id) do nothing;
alter table public.winback_settings enable row level security;
revoke all on public.winback_settings from anon, authenticated;
comment on table public.winback_settings is '다시 시작 21일 건강습관 수강권 설정 — 대상 · 기간 · 목표 · 재등록 혜택 · 자동 스위치 (2026-12-12 · 문서 88)';

-- 2) 선물 ───────────────────────────────────────────────────────────────────
create table if not exists public.winback_gifts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,   -- 1인 1회
  branch_name text not null,
  pass_end date not null,
  visits_before integer not null,
  status text not null default 'offered' check (status in ('offered', 'claimed', 'expired', 'cancelled')),
  offered_at timestamptz not null default now(),
  offered_by uuid,
  claim_until date not null,
  claimed_at timestamptz,
  start_on date,
  end_on date,
  broj_done_at timestamptz,
  broj_done_by uuid,
  sent jsonb not null default '{}'::jsonb,            -- 단계 → {at, how, msg_id?, note?}
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists winback_gifts_status on public.winback_gifts (status, branch_name);
alter table public.winback_gifts enable row level security;
revoke all on public.winback_gifts from anon, authenticated;
comment on table public.winback_gifts is '다시 시작 21일 건강습관 수강권 선물 — 1인 1회 · 함수로만 (2026-12-12 · 문서 88)';

-- 3) 도우미 ─────────────────────────────────────────────────────────────────
create or replace function public._winback_today()
returns date language sql stable set search_path to 'public'
as $fn$ select (now() at time zone 'Asia/Seoul')::date $fn$;

-- 그 기간에 출석한 날(같은 날 여러 번은 하루)
create or replace function public._winback_visit_days(_uid uuid, _from date, _to date)
returns date[]
language sql
stable
security definer
set search_path to 'public'
as $fn$
  select coalesce(array_agg(d order by d), '{}'::date[])
    from (
      select distinct (a.checked_in_at at time zone 'Asia/Seoul')::date as d
        from public.attendance_logs a
       where a.user_id = _uid
         and not coalesce(a.is_duplicate, false)
         and (a.checked_in_at at time zone 'Asia/Seoul')::date between _from and _to
    ) x;
$fn$;
revoke all on function public._winback_visit_days(uuid, date, date) from public, anon, authenticated;

-- 볼 수 있는 지점 — 대표님 · 관리자는 설정의 모든 지점, 지점장은 내 지점(설정에 있을 때)
create or replace function public._winback_staff_branches(_uid uuid)
returns text[]
language sql
stable
security definer
set search_path to 'public'
as $fn$
  select case
    when _uid is null then '{}'::text[]
    when public.has_role(_uid, 'super_admin'::app_role) or public.has_role(_uid, 'admin'::app_role)
      then (select s.branches from public.winback_settings s where s.id = 1)
    when public.has_role(_uid, 'branch_manager'::app_role)
      then coalesce((select array[p.branch_name] from public.profiles p, public.winback_settings s
                      where p.user_id = _uid and p.merged_into is null and s.id = 1 and p.branch_name = any(s.branches)), '{}'::text[])
    else '{}'::text[]
  end;
$fn$;
revoke all on function public._winback_staff_branches(uuid) from public, anon, authenticated;

create or replace function public._winback_settings_json()
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $fn$
  select to_jsonb(s) - 'updated_by' from public.winback_settings s where s.id = 1;
$fn$;
revoke all on function public._winback_settings_json() from public, anon, authenticated;

-- 지금 대상인 회원 — _branches 안 · 선물 받은 적 없음
create or replace function public._winback_candidates(_branches text[])
returns table (user_id uuid, name text, nickname text, branch_name text, pass_end date, visits integer, last_visit date, phone_tail text)
language sql
stable
security definer
set search_path to 'public'
as $fn$
  with s as (select * from public.winback_settings where id = 1),
       t as (select public._winback_today() as d)
  select p.user_id, p.name, p.nickname, p.branch_name, p.membership_end,
         cardinality(v.days), v.days[cardinality(v.days)], right(regexp_replace(coalesce(p.phone_number, ''), '[^0-9]', '', 'g'), 4)
    from public.profiles p
    cross join s
    cross join t
    cross join lateral (select public._winback_visit_days(p.user_id, p.membership_end - s.lookback_days, p.membership_end) as days) v
   where p.branch_name = any(_branches)
     and p.is_approved = true
     and p.merged_into is null
     and coalesce(p.is_test_account, false) = false
     and p.membership_end is not null
     and p.membership_end between t.d - s.ended_max_days and t.d - s.ended_min_days
     and length(regexp_replace(coalesce(p.phone_number, ''), '[^0-9]', '', 'g')) >= 10
     and not exists (select 1 from public.user_roles r where r.user_id = p.user_id and r.role <> 'member'::app_role)
     and not exists (select 1 from public.winback_gifts g where g.user_id = p.user_id)
     and cardinality(v.days) between s.min_visits and s.max_visits;
$fn$;
revoke all on function public._winback_candidates(text[]) from public, anon, authenticated;

-- 4) 데스크 — 대상 · 목록 · 설정 ─────────────────────────────────────────────
create or replace function public.winback_candidates()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
declare
  v_br text[] := public._winback_staff_branches(auth.uid());
begin
  if cardinality(v_br) = 0 then
    raise exception 'FORBIDDEN';
  end if;
  return coalesce((select jsonb_agg(to_jsonb(c) order by c.pass_end desc, c.name) from public._winback_candidates(v_br) c), '[]'::jsonb);
end;
$fn$;
revoke all on function public.winback_candidates() from public, anon;
grant execute on function public.winback_candidates() to authenticated;

create or replace function public._winback_gift_json(g public.winback_gifts)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $fn$
  select jsonb_build_object(
    'id', g.id, 'user_id', g.user_id, 'branch_name', g.branch_name, 'pass_end', g.pass_end, 'visits_before', g.visits_before,
    'status', g.status, 'offered_at', g.offered_at, 'claim_until', g.claim_until, 'claimed_at', g.claimed_at,
    'start_on', g.start_on, 'end_on', g.end_on, 'broj_done_at', g.broj_done_at, 'sent', g.sent,
    'visit_days', case when g.start_on is null then '[]'::jsonb
                       else to_jsonb(public._winback_visit_days(g.user_id, g.start_on, least(g.end_on, public._winback_today()))) end
  );
$fn$;
revoke all on function public._winback_gift_json(public.winback_gifts) from public, anon, authenticated;

create or replace function public.winback_admin()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
declare
  v_br text[] := public._winback_staff_branches(auth.uid());
begin
  if cardinality(v_br) = 0 then
    raise exception 'FORBIDDEN';
  end if;
  return jsonb_build_object(
    'settings', public._winback_settings_json(),
    'can_edit', public.has_role(auth.uid(), 'super_admin'::app_role) or public.has_role(auth.uid(), 'admin'::app_role),
    'gifts', coalesce((
      select jsonb_agg(public._winback_gift_json(g) || jsonb_build_object(
               'name', p.name, 'nickname', p.nickname, 'membership_end', p.membership_end)
             order by g.offered_at desc)
        from public.winback_gifts g
        left join public.profiles p on p.user_id = g.user_id
       where g.branch_name = any(v_br)
         and (g.status in ('offered', 'claimed') or g.updated_at > now() - interval '60 days')
    ), '[]'::jsonb)
  );
end;
$fn$;
revoke all on function public.winback_admin() from public, anon;
grant execute on function public.winback_admin() to authenticated;

-- 설정 바꾸기 — 대표님 · 관리자만. 보낸 칸만 바꾼다.
create or replace function public.winback_settings_save(p jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $fn$
begin
  if not (public.has_role(auth.uid(), 'super_admin'::app_role) or public.has_role(auth.uid(), 'admin'::app_role)) then
    raise exception 'FORBIDDEN';
  end if;
  update public.winback_settings s set
    auto_offer        = coalesce((p->>'auto_offer')::boolean, s.auto_offer),
    steps_on          = coalesce((p->>'steps_on')::boolean, s.steps_on),
    branches          = coalesce((select array_agg(x) from jsonb_array_elements_text(p->'branches') x), s.branches),
    min_visits        = coalesce((p->>'min_visits')::integer, s.min_visits),
    max_visits        = coalesce((p->>'max_visits')::integer, s.max_visits),
    lookback_days     = coalesce((p->>'lookback_days')::integer, s.lookback_days),
    ended_min_days    = coalesce((p->>'ended_min_days')::integer, s.ended_min_days),
    ended_max_days    = coalesce((p->>'ended_max_days')::integer, s.ended_max_days),
    claim_days        = coalesce((p->>'claim_days')::integer, s.claim_days),
    pass_days         = coalesce((p->>'pass_days')::integer, s.pass_days),
    goal_visits       = coalesce((p->>'goal_visits')::integer, s.goal_visits),
    remind_after_days = coalesce((p->>'remind_after_days')::integer, s.remind_after_days),
    renew_benefit     = case when p ? 'renew_benefit' then nullif(btrim(p->>'renew_benefit'), '') else s.renew_benefit end,
    optout_line       = coalesce(nullif(btrim(p->>'optout_line'), ''), s.optout_line),
    updated_at = now(),
    updated_by = auth.uid()
   where s.id = 1;
  if (select min_visits > max_visits or ended_min_days > ended_max_days from public.winback_settings where id = 1) then
    raise exception 'BAD_RANGE';
  end if;
  return public._winback_settings_json();
end;
$fn$;
revoke all on function public.winback_settings_save(jsonb) from public, anon;
grant execute on function public.winback_settings_save(jsonb) to authenticated;

-- 5) 선물 주기 — 데스크(Edge winback offer 가 회원 JWT 로 부르고, 문자는 Edge 가 153OS 에 예약) ─────────
create or replace function public._winback_offer(_by uuid, _branches text[], _user_ids uuid[])
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $fn$
declare
  v_s public.winback_settings;
  v_out jsonb := '[]'::jsonb;
  c record;
  g public.winback_gifts;
begin
  select * into v_s from public.winback_settings where id = 1;
  for c in
    select * from public._winback_candidates(_branches) x
     where _user_ids is null or x.user_id = any(_user_ids)
     limit 200
  loop
    insert into public.winback_gifts (user_id, branch_name, pass_end, visits_before, offered_by, claim_until)
    values (c.user_id, c.branch_name, c.pass_end, c.visits, _by, public._winback_today() + v_s.claim_days)
    on conflict (user_id) do nothing
    returning * into g;
    if g.id is not null then
      insert into public.notifications (user_id, title, body, link)
      values (c.user_id, '🎁 21일 건강습관 수강권 선물이 왔어요',
              to_char(g.claim_until, 'FMMM"월" FMDD"일"') || '까지 수강권 탭에서 첫 운동 날을 골라 받아 주세요', '/membership?gift=1');
      v_out := v_out || jsonb_build_object('id', g.id, 'user_id', g.user_id, 'name', c.name, 'branch_name', g.branch_name, 'claim_until', g.claim_until);
    end if;
    g := null;
  end loop;
  return v_out;
end;
$fn$;
revoke all on function public._winback_offer(uuid, text[], uuid[]) from public, anon, authenticated;

create or replace function public.winback_offer(p_user_ids uuid[])
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $fn$
declare
  v_br text[] := public._winback_staff_branches(auth.uid());
begin
  if cardinality(v_br) = 0 then
    raise exception 'FORBIDDEN';
  end if;
  if p_user_ids is null or cardinality(p_user_ids) = 0 then
    raise exception 'NO_ONE';
  end if;
  return public._winback_offer(auth.uid(), v_br, p_user_ids);
end;
$fn$;
revoke all on function public.winback_offer(uuid[]) from public, anon;
grant execute on function public.winback_offer(uuid[]) to authenticated;

create or replace function public.winback_cancel(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path to 'public'
as $fn$
begin
  update public.winback_gifts set status = 'cancelled', updated_at = now()
   where id = p_id and status = 'offered' and branch_name = any(public._winback_staff_branches(auth.uid()));
  if not found then
    raise exception 'NOT_OFFERED';
  end if;
end;
$fn$;
revoke all on function public.winback_cancel(uuid) from public, anon;
grant execute on function public.winback_cancel(uuid) to authenticated;

create or replace function public.winback_broj_done(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path to 'public'
as $fn$
begin
  update public.winback_gifts set broj_done_at = now(), broj_done_by = auth.uid(), updated_at = now()
   where id = p_id and status = 'claimed' and branch_name = any(public._winback_staff_branches(auth.uid()));
  if not found then
    raise exception 'NOT_CLAIMED';
  end if;
end;
$fn$;
revoke all on function public.winback_broj_done(uuid) from public, anon;
grant execute on function public.winback_broj_done(uuid) to authenticated;

-- 6) 회원 — 내 선물 · 받기 ───────────────────────────────────────────────────
create or replace function public.my_winback_gift()
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $fn$
  select public._winback_gift_json(g) - 'sent' - 'user_id' - 'visits_before' - 'pass_end'
         || jsonb_build_object(
              'today', public._winback_today(),
              'pass_days', s.pass_days, 'goal_visits', s.goal_visits, 'renew_benefit', s.renew_benefit)
    from public.winback_gifts g, public.winback_settings s
   where g.user_id = auth.uid() and s.id = 1
     and g.status in ('offered', 'claimed')
     and (g.status = 'claimed' or g.claim_until >= public._winback_today())
     and (g.end_on is null or g.end_on >= public._winback_today() - 14);
$fn$;
revoke all on function public.my_winback_gift() from public, anon;
grant execute on function public.my_winback_gift() to authenticated;

create or replace function public.winback_claim(p_start date)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $fn$
declare
  v_today date := public._winback_today();
  v_s public.winback_settings;
  g public.winback_gifts;
begin
  if auth.uid() is null then
    raise exception 'LOGIN_REQUIRED';
  end if;
  select * into v_s from public.winback_settings where id = 1;
  select * into g from public.winback_gifts where user_id = auth.uid() for update;
  if g.id is null or g.status <> 'offered' then
    raise exception 'NO_GIFT';
  end if;
  if g.claim_until < v_today then
    raise exception 'EXPIRED';
  end if;
  if p_start is null or p_start < v_today or p_start > g.claim_until then
    raise exception 'BAD_DATE';
  end if;
  update public.winback_gifts
     set status = 'claimed', claimed_at = now(), start_on = p_start, end_on = p_start + v_s.pass_days - 1, updated_at = now()
   where id = g.id
  returning * into g;
  -- 데스크(대표님 · 관리자 · 그 지점 지점장)에게 — 브로제이에 넣어야 출입문이 열린다
  insert into public.notifications (user_id, title, body, link)
  select distinct r.user_id, '🎁 21일 습관 수강권을 받았어요',
         coalesce((select p.name from public.profiles p where p.user_id = g.user_id), '회원') || '님 · '
           || to_char(g.start_on, 'FMMM"월" FMDD"일"') || '부터 ' || v_s.pass_days || '일 · 브로제이에 0원 수강권으로 넣어 주세요',
         '/manager'
    from public.user_roles r
   where r.role in ('super_admin'::app_role, 'admin'::app_role)
      or (r.role = 'branch_manager'::app_role
          and exists (select 1 from public.profiles p where p.user_id = r.user_id and p.branch_name = g.branch_name));
  return public._winback_gift_json(g) - 'sent' - 'user_id';
end;
$fn$;
revoke all on function public.winback_claim(date) from public, anon;
grant execute on function public.winback_claim(date) to authenticated;

-- 7) 크론(서버 키만) ───────────────────────────────────────────────────────
-- 받을 기한이 지난 선물 → expired. steps_on 이면 앱 알림 단계(첫 출석 · 7일째 · 14일째)를 남긴다. 문자 단계는 winback_sms_due 가 고른다.
create or replace function public.winback_tick()
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $fn$
declare
  v_today date := public._winback_today();
  v_s public.winback_settings;
  v_exp integer;
  v_n integer := 0;
  g record;
  v_days date[];
  v_step text;
  v_title text;
  v_body text;
  v_v integer;
begin
  select * into v_s from public.winback_settings where id = 1;
  update public.winback_gifts set status = 'expired', updated_at = now()
   where status = 'offered' and claim_until < v_today;
  get diagnostics v_exp = row_count;
  if not v_s.steps_on then
    return jsonb_build_object('expired', v_exp, 'notified', 0);
  end if;
  for g in
    select * from public.winback_gifts
     where status = 'claimed' and start_on <= v_today and end_on >= v_today
  loop
    v_days := public._winback_visit_days(g.user_id, g.start_on, v_today);
    v_v := cardinality(v_days);
    v_step := null;
    if v_v >= 1 and not (g.sent ? 'welcome') then
      v_step := 'welcome';
      v_title := '다시 오신 것 환영해요';
      v_body := '오늘이 21일 습관 트레이닝 1일차예요. ' || v_s.pass_days || '일 동안 ' || v_s.goal_visits
                || '일 나오는 게 목표예요. 처음 2주는 무리하지 말고 몸을 맞춰 가요.';
    elsif (v_today - g.start_on + 1) in (7, 14) and not (g.sent ? ('d' || (v_today - g.start_on + 1)::text)) then
      v_step := 'd' || (v_today - g.start_on + 1)::text;
      v_title := '21일 습관 ' || (v_today - g.start_on + 1) || '일째';
      v_body := case when v_v >= v_s.goal_visits
                     then '지금까지 ' || v_v || '일 나오셨어요. 목표 ' || v_s.goal_visits || '일을 채우셨어요. 남은 날도 이어서 나와 보세요.'
                     else '지금까지 ' || v_v || '일 나오셨어요. 목표 ' || v_s.goal_visits || '일까지 ' || (v_s.goal_visits - v_v)
                          || '일 남았어요. 이번 주 오실 요일을 정해 두면 훨씬 쉬워요.' end;
    end if;
    if v_step is not null then
      insert into public.notifications (user_id, title, body, link) values (g.user_id, v_title, v_body, '/membership?gift=1');
      update public.winback_gifts
         set sent = sent || jsonb_build_object(v_step, jsonb_build_object('at', now(), 'how', 'app')), updated_at = now()
       where id = g.id;
      v_n := v_n + 1;
    end if;
  end loop;
  return jsonb_build_object('expired', v_exp, 'notified', v_n);
end;
$fn$;
revoke all on function public.winback_tick() from public, anon, authenticated;
grant execute on function public.winback_tick() to service_role;

-- 문자 보낼 차례(steps_on 일 때만): remind = 안 받고 remind_after_days 지남 · end3 = 끝나기 3일 전(받은 분)
create or replace function public.winback_sms_due()
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $fn$
  with s as (select * from public.winback_settings where id = 1), t as (select public._winback_today() as d)
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select g.id, g.user_id, g.branch_name, 'remind' as step, g.claim_until, g.end_on, null::integer as visits, p.name
      from public.winback_gifts g join public.profiles p on p.user_id = g.user_id, s, t
     where s.steps_on and g.status = 'offered' and g.claim_until >= t.d
       and (g.offered_at at time zone 'Asia/Seoul')::date + s.remind_after_days <= t.d
       and not (g.sent ? 'remind')
    union all
    select g.id, g.user_id, g.branch_name, 'end3', g.claim_until, g.end_on,
           cardinality(public._winback_visit_days(g.user_id, g.start_on, t.d)), p.name
      from public.winback_gifts g join public.profiles p on p.user_id = g.user_id, s, t
     where s.steps_on and g.status = 'claimed' and g.end_on - t.d = 3
       and not (g.sent ? 'end3')
  ) x;
$fn$;
revoke all on function public.winback_sms_due() from public, anon, authenticated;
grant execute on function public.winback_sms_due() to service_role;

-- 보낸 기록 — Edge 가 문자를 예약한 뒤(또는 동의가 없어 앱 알림만 남긴 뒤)
create or replace function public.winback_mark_sent(p_id uuid, p_step text, p_how text, p_msg_id text, p_note text)
returns void
language sql
volatile
security definer
set search_path to 'public'
as $fn$
  update public.winback_gifts
     set sent = sent || jsonb_build_object(p_step, jsonb_strip_nulls(jsonb_build_object('at', now(), 'how', p_how, 'msg_id', p_msg_id, 'note', p_note))),
         updated_at = now()
   where id = p_id;
$fn$;
revoke all on function public.winback_mark_sent(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.winback_mark_sent(uuid, text, text, text, text) to service_role;

-- 자동 선물(auto_offer 일 때만 · 크론) — 설정의 모든 지점 대상에게
create or replace function public.winback_auto_offer()
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $fn$
declare
  v_s public.winback_settings;
begin
  select * into v_s from public.winback_settings where id = 1;
  if not v_s.auto_offer then
    return '[]'::jsonb;
  end if;
  return public._winback_offer(null, v_s.branches, null);
end;
$fn$;
revoke all on function public.winback_auto_offer() from public, anon, authenticated;
grant execute on function public.winback_auto_offer() to service_role;

-- 크론 등록은 대표님 확인 뒤(자동 발송을 켜는 일) — 문서 88 「크론 켜기」 SQL 을 그때 돌린다.

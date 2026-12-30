-- 153 웰니스 월드: 「지금 체육관」 · 「오늘 몇 시에 갈게요」 · 「다시 오는 문」 (2026-12-30 대표님 「기존에 하던 작업 모두 완료하고」)
--   회원 화면(world_gym · world_plan): 숫자만 준다. 누가 와 있는지 · 누가 온다고 했는지 이름은 회원에게 주지 않는다.
--   지도진 화면(ops_world_today): 오늘 온다고 한 회원 · 7일 넘게 쉰 회원(수강권이 남은 회원만). 회원이 월드에서 적은 건강 · 마음 기록은 여기 없다.
create table if not exists public.world_plans (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null default ((now() at time zone 'Asia/Seoul')::date),
  hour smallint not null check (hour between 6 and 23),
  branch_name text not null,
  at timestamptz not null default now(),
  primary key (user_id, day)
);
create index if not exists world_plans_day_branch on public.world_plans (day, branch_name);
alter table public.world_plans enable row level security;
revoke all on public.world_plans from anon, authenticated;
comment on table public.world_plans is '웰니스 월드 「오늘 몇 시에 갈게요」 — 회원마다 하루 하나. 함수로만(world_gym · world_plan · ops_world_today). 90일 지난 줄은 world_plan 이 지운다.';

-- 볼 지점: 내 지점이 체육관이 아니면(본사 등) 문을 연 첫 지점
create or replace function world.gym_of(u uuid)
returns text language sql stable security definer set search_path to '' as $$
  select coalesce(
    (select p.branch_name from public.profiles p where p.user_id = u
       and exists (select 1 from public.attendance_logs a where a.branch_name = p.branch_name and a.checked_in_at > now() - interval '14 days')),
    (select c.branches[1] from public.world_config c))
$$;

create or replace function public.world_gym()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  v_me uuid := auth.uid();
  v_b text;
  v_now timestamp := now() at time zone 'Asia/Seoul';
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_from timestamptz := ((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
  v_dow int := extract(dow from now() at time zone 'Asia/Seoul')::int;
  v_last date;
  v_promise boolean;
begin
  if not world.can_enter() then raise exception '회원님만 볼 수 있어요' using errcode = '42501'; end if;
  v_b := world.gym_of(v_me);
  select max((a.checked_in_at at time zone 'Asia/Seoul')::date) into v_last
    from public.attendance_logs a where a.user_id = v_me and not coalesce(a.is_duplicate, false);
  select exists (select 1 from public.member_promises m where m.user_id = v_me and m.stopped_at is null)
     and not exists (select 1 from public.member_promise_notices n where n.user_id = v_me and n.kind = 'return' and n.day >= date_trunc('month', v_today)::date)
    into v_promise;
  return jsonb_build_object(
    'branch', btrim(replace(v_b, '153복싱짐', '')),
    'at', to_char(v_now, 'HH24:MI'),
    'hour', extract(hour from v_now)::int,
    -- 들어온 지 80분이 안 됐고 나갔다는 기록이 없는 회원
    'now', (select count(distinct a.user_id) from public.attendance_logs a
             where a.branch_name = v_b and not coalesce(a.is_duplicate, false)
               and a.checked_in_at > now() - interval '80 minutes' and (a.ended_at is null or a.ended_at > now())),
    'today', (select count(distinct a.user_id) from public.attendance_logs a
               where a.branch_name = v_b and not coalesce(a.is_duplicate, false) and a.checked_in_at >= v_from),
    -- 지난 8주 같은 요일에 시간마다 들어온 회원(평균)
    'usual', (select coalesce(jsonb_object_agg(q.h, q.n), '{}'::jsonb) from (
        with l as (
          select (a.checked_in_at at time zone 'Asia/Seoul') k, a.user_id from public.attendance_logs a
           where a.branch_name = v_b and not coalesce(a.is_duplicate, false)
             and a.checked_in_at >= v_from - interval '56 days' and a.checked_in_at < v_from
             and extract(dow from a.checked_in_at at time zone 'Asia/Seoul')::int = v_dow)
        select extract(hour from k)::int h,
               round(count(distinct (user_id, k::date))::numeric / greatest(1, (select count(distinct k::date) from l)), 1) n
          from l group by 1 having extract(hour from k)::int between 6 and 23) q),
    'coming', (select coalesce(jsonb_object_agg(q.hour, q.n), '{}'::jsonb) from (
        select p.hour, count(*) n from public.world_plans p where p.day = v_today and p.branch_name = v_b group by 1) q),
    'mine', (select p.hour from public.world_plans p where p.user_id = v_me and p.day = v_today),
    'came', coalesce(v_last = v_today, false),
    'gap', case when v_last is null then null else v_today - v_last end,
    'bonus', case when v_promise then greatest(0, coalesce((public._promise_conf() ->> 'return_bonus')::int, 0)) else 0 end
  );
end $$;

create or replace function public.world_plan(p_hour int default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_me uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_h int := extract(hour from now() at time zone 'Asia/Seoul')::int;
begin
  if not world.can_enter() then raise exception '회원님만 할 수 있어요' using errcode = '42501'; end if;
  delete from public.world_plans where day < v_today - 90;
  if p_hour is null then
    delete from public.world_plans where user_id = v_me and day = v_today;
  else
    if p_hour < greatest(6, v_h) or p_hour > 23 then raise exception '지금보다 뒤 시간을 골라 주세요' using errcode = '22023'; end if;
    insert into public.world_plans (user_id, day, hour, branch_name) values (v_me, v_today, p_hour, world.gym_of(v_me))
    on conflict (user_id, day) do update set hour = excluded.hour, branch_name = excluded.branch_name, at = now();
  end if;
  return public.world_gym();
end $$;

-- 지도진: 오늘 온다고 한 회원 + 7일 넘게 쉰 회원(수강권 남음 · 60일 안)
create or replace function public.ops_world_today(p_branch text default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  v_me uuid := auth.uid();
  v_all boolean;
  v_b text;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if v_me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  v_all := public.has_role(v_me, 'super_admin') or public.has_role(v_me, 'admin');
  v_b := coalesce(nullif(btrim(p_branch), ''), (select p.branch_name from public.profiles p where p.user_id = v_me));
  if not v_all and (v_b is null or not exists (select 1 from public._strategy_branch_staff(v_b) s where s.user_id = v_me)) then
    raise exception '지점 지도진만 볼 수 있어요' using errcode = '42501';
  end if;
  return (
    with m as (
      select p.user_id, p.name, p.nickname, p.membership_end
        from public.profiles p
       where p.branch_name = v_b and not coalesce(p.is_staff, false) and not coalesce(p.is_test_account, false) and p.merged_into is null
         and not exists (select 1 from public.user_roles r where r.user_id = p.user_id and r.role::text in ('coach', 'branch_manager', 'admin', 'super_admin'))
    ), last as (
      select a.user_id, max((a.checked_in_at at time zone 'Asia/Seoul')::date) d
        from public.attendance_logs a join m on m.user_id = a.user_id
       where not coalesce(a.is_duplicate, false) group by 1
    )
    select jsonb_build_object(
      'branch', v_b, 'today', v_today,
      'coming', (select coalesce(jsonb_agg(jsonb_build_object('user_id', m.user_id, 'name', coalesce(nullif(btrim(m.nickname), ''), m.name), 'hour', p.hour, 'came', coalesce(l.d = v_today, false)) order by p.hour, p.at), '[]'::jsonb)
                   from public.world_plans p join m on m.user_id = p.user_id left join last l on l.user_id = p.user_id
                  where p.day = v_today and p.branch_name = v_b),
      'resting', (select coalesce(jsonb_agg(jsonb_build_object('user_id', q.user_id, 'name', q.name, 'real_name', q.real_name, 'days', q.days, 'left', q.left_days) order by q.days, q.name), '[]'::jsonb) from (
                   select m.user_id, coalesce(nullif(btrim(m.nickname), ''), m.name) as name, m.name as real_name, v_today - l.d as days, m.membership_end - v_today as left_days
                     from m join last l on l.user_id = m.user_id
                    where v_today - l.d between 7 and 60 and m.membership_end >= v_today
                    order by 4, 2 limit 60) q)
    ));
end $$;

revoke all on function public.world_gym() from public, anon;
revoke all on function public.world_plan(int) from public, anon;
revoke all on function public.ops_world_today(text) from public, anon;
grant execute on function public.world_gym(), public.world_plan(int), public.ops_world_today(text) to authenticated, service_role;
revoke all on function world.gym_of(uuid) from public, anon, authenticated;

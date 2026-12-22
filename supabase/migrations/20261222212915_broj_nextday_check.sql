-- 브로제이 '다음날 입장' 보정 (2026-12-22 대표 지시)
-- 규칙: 하루(07~23시) 안에서는 몇 번 와도 1회 차감, 날짜가 바뀌면 다시 차감.
-- 브로제이 재입장시간을 960분(16시간)으로 바꿔 같은 날 재입장은 차감되지 않게 했고,
-- 그 대신 전날 밤 → 다음 날 16시간 안 입장은 브로제이가 차감을 빠뜨린다.
-- 이 함수가 매일 11시(KST)에 어제 하루를 보고 그런 회원을 찾아 기록·알림한다.
-- 1단계(mode='report'): 차감 없이 대표 앱 알림으로 대상만 보고.
-- 2단계(mode='charge'): 로컬 브로제이 프로그램이 status='pending' 을 읽어 횟수권만 1회 차감(별도 작업).

alter table public.broj_entry_settings
  add column if not exists nextday_mode text not null default 'report'
    check (nextday_mode in ('off', 'report', 'charge'));

create table if not exists public.broj_nextday_checks (
  day date not null,
  user_id uuid not null,
  prev_at timestamptz not null,
  entry_at timestamptz not null,
  status text not null default 'reported'
    check (status in ('reported', 'pending', 'charged', 'skipped', 'failed')),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (day, user_id)
);
alter table public.broj_nextday_checks enable row level security;
revoke all on public.broj_nextday_checks from anon, authenticated;

create or replace function public.broj_nextday_tick(p_day date default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_day date := coalesce(p_day, (now() at time zone 'Asia/Seoul')::date - 1);
  v_mode text;
  v_branch text;
  v_n int := 0;
  v_list text;
  v_title text;
  v_body text;
begin
  select nextday_mode, branch_name into v_mode, v_branch
    from public.broj_entry_settings order by id limit 1;
  if coalesce(v_mode, 'off') = 'off' then
    return jsonb_build_object('ok', true, 'skipped', 'off');
  end if;

  with day_first as (
    -- 그날 첫 입장(같은 날 재입장은 원래 차감 안 되므로 첫 입장만 본다)
    select distinct on (a.user_id) a.user_id, a.checked_in_at
      from public.attendance_logs a
     where a.method = 'broj'
       and a.branch_name = v_branch
       and (a.checked_in_at at time zone 'Asia/Seoul')::date = v_day
     order by a.user_id, a.checked_in_at
  ), cand as (
    select f.user_id, f.checked_in_at as entry_at,
           (select max(b.checked_in_at) from public.attendance_logs b
             where b.user_id = f.user_id and b.method = 'broj'
               and b.checked_in_at < f.checked_in_at) as prev_at
      from day_first f
  )
  insert into public.broj_nextday_checks (day, user_id, prev_at, entry_at, status)
  select v_day, c.user_id, c.prev_at, c.entry_at,
         case when v_mode = 'charge' then 'pending' else 'reported' end
    from cand c
   where c.prev_at is not null
     and (c.prev_at at time zone 'Asia/Seoul')::date = v_day - 1
     and c.entry_at - c.prev_at < interval '960 minutes'
  on conflict (day, user_id) do nothing;
  get diagnostics v_n = row_count;

  if v_n = 0 then
    return jsonb_build_object('ok', true, 'day', v_day, 'found', 0);
  end if;

  select string_agg(
           coalesce(nullif(btrim(
             (select a.display_name_snapshot from public.attendance_logs a
               where a.user_id = k.user_id and a.checked_in_at = k.entry_at limit 1)), ''),
             nullif(btrim(p.name), ''), '이름없음') || '(' ||
           to_char(k.prev_at at time zone 'Asia/Seoul', 'HH24:MI') || '→' ||
           to_char(k.entry_at at time zone 'Asia/Seoul', 'HH24:MI') || ')',
           ', ' order by k.entry_at)
    into v_list
    from public.broj_nextday_checks k
    left join public.profiles p on p.user_id = k.user_id
   where k.day = v_day and k.created_at > now() - interval '5 minutes';

  v_title := case when v_mode = 'charge' then '다음날 입장 차감 대기' else '다음날 입장 확인(보고만)' end;
  v_body := to_char(v_day, 'MM/DD') || ' 전날 밤에 오고 다음 날 16시간 안에 다시 온 회원 ' || v_n
            || '명 — 브로제이가 차감하지 않았어요. 횟수권이면 1회 차감 대상: ' || coalesce(v_list, '');

  insert into public.notifications (user_id, title, body, link)
  select ur.user_id, v_title, left(v_body, 300), '/admin?tab=broj'
    from public.user_roles ur
   where ur.role = 'super_admin';

  return jsonb_build_object('ok', true, 'day', v_day, 'found', v_n, 'mode', v_mode);
end;
$function$;

revoke all on function public.broj_nextday_tick(date) from public, anon, authenticated;

-- 매일 11:03 KST (02:03 UTC)
select cron.unschedule(jobid) from cron.job where jobname = 'broj-nextday-tick';
select cron.schedule('broj-nextday-tick', '3 2 * * *', $$select public.broj_nextday_tick()$$);

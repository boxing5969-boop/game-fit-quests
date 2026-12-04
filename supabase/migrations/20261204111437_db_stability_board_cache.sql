-- 2026-12-04 대표님 「진행하자」 — DB 디스크 IO 안정화 (12/03 23:24 로그인 장애 후속)
-- 재시작 뒤 8.8시간 실측: 지점 TV 런칭 랭킹 두 함수(get_launch_event_board 754회 · 평균 423ms,
-- board_launch_awards 748회 · 314ms)가 매분 크론 8개를 합친 것보다 DB 시간을 더 썼다.
-- 랭킹은 몇 분 단위로만 바뀌니 결과를 지점별로 잠깐 보관해 다시 쓴다(원래 계산은 _raw 로 그대로).

-- ① 결과 보관함 (화면에서 직접 못 읽음 — 함수만 씀)
create table if not exists public._board_cache (
  k  text primary key,
  v  jsonb not null,
  at timestamptz not null default now()
);
alter table public._board_cache enable row level security;
revoke all on public._board_cache from anon, authenticated;

-- ② 원래 함수는 _raw 로 이름만 바꿔 그대로 둔다
alter function public.get_launch_event_board(text, integer) rename to _get_launch_event_board_raw;
revoke execute on function public._get_launch_event_board_raw(text, integer) from public, anon, authenticated;
alter function public.board_launch_awards(text, text) rename to _board_launch_awards_raw;
revoke execute on function public._board_launch_awards_raw(text, text) from public, anon, authenticated;

-- ③ 같은 이름 · 같은 인자의 새 함수 — 10분(수상 결과는 30분) 안이면 보관한 값을 돌려준다
create or replace function public.get_launch_event_board(p_branch text, p_limit integer default 5)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 5), 20));
  v_key text := 'leb:' || coalesce(p_branch, '') || ':' || v_limit;
  v_val jsonb;
begin
  select c.v into v_val from public._board_cache c
   where c.k = v_key and c.at > now() - interval '10 minutes';
  if v_val is not null then
    return v_val;
  end if;
  v_val := public._get_launch_event_board_raw(p_branch, v_limit);
  -- 있는 지점만 보관(아무 글자나 넣어 보관함을 불리지 못하게)
  if exists (select 1 from public.branches b where b.name = p_branch or (b.code is not null and b.code = p_branch)) then
    insert into public._board_cache (k, v, at) values (v_key, v_val, now())
    on conflict (k) do update set v = excluded.v, at = excluded.at;
  end if;
  return v_val;
end;
$function$;
grant execute on function public.get_launch_event_board(text, integer) to anon, authenticated;

create or replace function public.board_launch_awards(p_branch text, p_key text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_name text := public._board_branch_ok(p_branch, p_key);
  v_key text;
  v_val jsonb;
begin
  if v_name is null then
    return null;
  end if;
  v_key := 'bla:' || v_name;
  select c.v into v_val from public._board_cache c
   where c.k = v_key and c.at > now() - interval '30 minutes';
  if v_val is not null then
    return v_val;
  end if;
  v_val := public._board_launch_awards_raw(p_branch, p_key);
  if v_val is not null then
    insert into public._board_cache (k, v, at) values (v_key, v_val, now())
    on conflict (k) do update set v = excluded.v, at = excluded.at;
  end if;
  return v_val;
end;
$function$;
grant execute on function public.board_launch_awards(text, text) to anon, authenticated;

-- ④ 알림 창이 넓은(20~40분) 매분 크론 3개는 2분마다로 — 결제 알림 · 달력/계획 알림 · 출입 동기화는 1분 그대로
select cron.alter_job(jobid, schedule := '*/2 * * * *') from cron.job
 where jobname in ('guardian-tick', 'ops-pt-entry-tick', 'office-schedule-tick');

-- ⑤ 보호자 알림(guardian_tick)이 created_at 으로 최근 출석을 찾는다
create index if not exists idx_attendance_created_at on public.attendance_logs (created_at);

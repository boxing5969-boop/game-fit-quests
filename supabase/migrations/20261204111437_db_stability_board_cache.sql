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


-- ⑥ 저장소 기록용: _raw 두 함수의 지금 정의(위 rename 결과와 같음 — 다시 돌려도 그대로)
create or replace function public._get_launch_event_board_raw(p_branch text, p_limit integer default 5)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_win jsonb := public.get_launch_event_window();
  v_since timestamptz := (v_win ->> 'since')::timestamptz;
  v_until timestamptz := (v_win ->> 'until')::timestamptz;
  v_status text := v_win ->> 'status';
  v_limit integer := greatest(1, least(coalesce(p_limit, 5), 20));
  v_cat text;
  v_items jsonb := '[]'::jsonb;
  v_rows jsonb;
  v_total integer;
  v_month_since timestamptz := (date_trunc('month', now() at time zone 'Asia/Seoul')) at time zone 'Asia/Seoul';
  v_cur_month jsonb;
  v_cur_all jsonb;
  v_first_day date;
begin
  if coalesce(btrim(p_branch), '') = '' then
    raise exception 'branch required';
  end if;

  -- 런칭 이벤트 세 왕좌
  foreach v_cat in array array['attendance', 'app', 'nickname'] loop
    if v_status = 'upcoming' then
      v_rows := '[]'::jsonb; v_total := 0;
    else
      with ranked as (
        select s.user_id, s.score,
               coalesce(nullif(p.nickname, ''), nullif(p.name, ''), '익명 복서') as display_name,
               row_number() over (order by s.score desc, s.tie_at asc nulls last, s.user_id) as rnk
          from public._king_scores(v_cat, v_since, v_until) s
          join public.profiles p on p.user_id = s.user_id
         where s.score > 0
           and p.branch_name = p_branch
           and public._is_rankable_member(s.user_id)
      )
      select coalesce((select jsonb_agg(jsonb_build_object('rank', r.rnk, 'display_name', r.display_name, 'score', r.score) order by r.rnk)
                         from (select * from ranked order by rnk limit v_limit) r), '[]'::jsonb),
             (select count(*) from ranked)
        into v_rows, v_total;
    end if;
    v_items := v_items || jsonb_build_object('category', v_cat, 'board', v_rows, 'total', v_total);
  end loop;

  -- 현재 출석왕 (이번 달) Top 3
  with ranked as (
    select s.user_id, s.score,
           coalesce(nullif(p.nickname, ''), nullif(p.name, ''), '익명 복서') as display_name,
           row_number() over (order by s.score desc, s.tie_at asc nulls last, s.user_id) as rnk
      from public._king_scores('attendance', v_month_since, null) s
      join public.profiles p on p.user_id = s.user_id
     where s.score > 0 and p.branch_name = p_branch and public._is_rankable_member(s.user_id)
  )
  select coalesce((select jsonb_agg(jsonb_build_object('rank', r.rnk, 'display_name', r.display_name, 'score', r.score) order by r.rnk)
                     from (select * from ranked order by rnk limit 3) r), '[]'::jsonb)
    into v_cur_month;

  -- 역대 출석왕 (기록 시작부터) Top 3
  select min((a.checked_in_at at time zone 'Asia/Seoul')::date) into v_first_day
    from public.attendance_logs a where a.method in ('broj', 'face');
  with ranked as (
    select s.user_id, s.score,
           coalesce(nullif(p.nickname, ''), nullif(p.name, ''), '익명 복서') as display_name,
           row_number() over (order by s.score desc, s.tie_at asc nulls last, s.user_id) as rnk
      from public._king_scores('attendance', null, null) s
      join public.profiles p on p.user_id = s.user_id
     where s.score > 0 and p.branch_name = p_branch and public._is_rankable_member(s.user_id)
  )
  select coalesce((select jsonb_agg(jsonb_build_object('rank', r.rnk, 'display_name', r.display_name, 'score', r.score) order by r.rnk)
                     from (select * from ranked order by rnk limit 3) r), '[]'::jsonb)
    into v_cur_all;

  return jsonb_build_object(
    'branch', p_branch, 'period', 'event', 'items', v_items,
    'current_attendance', jsonb_build_object(
      'month', jsonb_build_object('since', v_month_since, 'board', v_cur_month),
      'all_time', jsonb_build_object('since_date', v_first_day, 'board', v_cur_all)
    )
  ) || v_win;
end;
$function$;

create or replace function public._board_launch_awards_raw(p_branch text, p_key text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_name text := public._board_branch_ok(p_branch, p_key);
  v_win jsonb := public.get_launch_event_window();
  v_since timestamptz := (v_win ->> 'since')::timestamptz;
  v_until timestamptz := (v_win ->> 'until')::timestamptz;
  v_status text := v_win ->> 'status';
  v_hide uuid[] := '{}'::uuid[];
  v_cat text;
  v_rows jsonb;
  v_items jsonb := '[]'::jsonb;
  v_stats jsonb;
  v_rules jsonb;
  v_head jsonb;
begin
  if v_name is null then
    return null;
  end if;

  v_head := jsonb_build_object(
    'branch', v_name, 'status', v_status,
    'start_date', v_win -> 'start_date', 'end_date', v_win -> 'end_date');

  if v_status is distinct from 'ended' or v_since is null or v_until is null then
    return v_head || jsonb_build_object('items', '[]'::jsonb);
  end if;

  -- 이름을 빼 달라고 한 수상자 (JSON 배열 — 틀린 값이면 아무도 빼지 않는다)
  begin
    select coalesce(array_agg(x::uuid), '{}'::uuid[]) into v_hide
      from jsonb_array_elements_text(coalesce(
        (select c.value::jsonb from public.internal_sync_config c where c.key = 'launch_awards_hide'),
        '[]'::jsonb)) x;
  exception when others then
    v_hide := '{}'::uuid[];
  end;

  foreach v_cat in array array['attendance', 'app', 'nickname'] loop
    with ranked as (
      select s.user_id, s.score,
             coalesce(nullif(p.nickname, ''), nullif(p.name, ''), '익명 복서') as display_name,
             p.avatar_url,
             row_number() over (order by s.score desc, s.tie_at asc nulls last, s.user_id) as rnk
        from public._king_scores(v_cat, v_since, v_until) s
        join public.profiles p on p.user_id = s.user_id
       where s.score > 0
         and p.branch_name = v_name
         and public._is_rankable_member(s.user_id)
    )
    select coalesce(jsonb_agg(
             jsonb_build_object(
               'rank', r.rnk,
               'name', case when r.hidden then null else r.display_name end,
               'hidden', r.hidden,
               'score', r.score,
               -- 지금 리그 · 레벨(리그마다 1~10 — 화면이 누적 Lv 로 바꾼다)
               'league', case when r.hidden then null else mp.current_rank::text end,
               'level', case when r.hidden then null else mp.current_level end,
               -- 프로필 사진(공개 저장소 avatars — board_people 과 같은 값) · 없거나 이름을 뺀 분은 null ·
               -- '카드에 보일 것'을 캐릭터로 고르고 캐릭터가 있는 분도 null (라이브보드 카드와 같은 규칙)
               'photo', case
                          when r.hidden then null
                          when r.avatar_url is null or r.avatar_url !~ '^https://' then null
                          when d.mode = 'character' and exists (
                                 select 1
                                   from public.member_character_assignments ca
                                   join public.character_presets cp on cp.id = ca.preset_id
                                  where ca.user_id = r.user_id and ca.is_active and cp.parts_json is not null) then null
                          else r.avatar_url end
             ) || case when r.rnk = 1 then jsonb_build_object(
               'paid_points', (
                 select max(l.amount)
                   from public.mileage_ledger l
                  where l.user_id = r.user_id
                    and l.amount > 0
                    and l.created_at >= v_since
                    and (l.idem_key like 'launch-top1-' || v_cat || '-%'
                         or (v_cat = 'app' and l.idem_key like 'app-top1-%')))
             ) else '{}'::jsonb end
             order by r.rnk), '[]'::jsonb)
      into v_rows
      from (select k.*, k.user_id = any(v_hide) as hidden from ranked k where k.rnk <= 3) r
      left join public.member_progress mp on mp.user_id = r.user_id
      left join public.member_card_display d on d.user_id = r.user_id;
    v_items := v_items || jsonb_build_object('category', v_cat, 'rows', v_rows);
  end loop;

  with mem as (
    select p.user_id
      from public.profiles p
     where p.branch_name = v_name
       and public._is_rankable_member(p.user_id)
  )
  select jsonb_build_object(
    'members_trained', (
      select count(distinct a.user_id)
        from public.attendance_logs a
       where a.user_id in (select m.user_id from mem m)
         and a.method in ('broj', 'face')
         and a.checked_in_at >= v_since and a.checked_in_at < v_until),
    'level_ups', (
      select count(*)
        from public.mileage_ledger l
       where l.user_id in (select m.user_id from mem m)
         and l.kind = 'level_up'
         and l.created_at >= v_since and l.created_at < v_until),
    'earned_points', (
      select coalesce(sum(l.amount), 0)
        from public.mileage_ledger l
       where l.user_id in (select m.user_id from mem m)
         and l.kind in ('attendance', 'level_up', 'milestone', 'record', 'title_match', 'pt')
         and l.amount > 0
         and l.created_at >= v_since and l.created_at < v_until),
    'members_with_points', (
      select count(*)
        from (select l.user_id
                from public.mileage_ledger l
               where l.user_id in (select m.user_id from mem m)
               group by l.user_id
              having sum(l.amount) > 0) z)
  ) into v_stats;

  select s.value::jsonb into v_rules from public.app_settings s where s.key = 'mileage_rules';
  v_rules := coalesce(v_rules, '{}'::jsonb);

  return v_head || jsonb_build_object(
    'items', v_items,
    'stats', v_stats,
    'rules', jsonb_build_object(
      'enabled', coalesce(v_rules ->> 'enabled', 'false') = 'true',
      'attendance', case when (v_rules ->> 'attendance') ~ '^\d{1,7}$' then (v_rules ->> 'attendance')::int end,
      'level_up', case when (v_rules ->> 'level_up') ~ '^\d{1,7}$' then (v_rules ->> 'level_up')::int end,
      'title_match', case when (v_rules ->> 'title_match') ~ '^\d{1,7}$' then (v_rules ->> 'title_match')::int end,
      'record', case when (v_rules ->> 'record') ~ '^\d{1,7}$' then (v_rules ->> 'record')::int end));
end;
$function$;
revoke execute on function public._get_launch_event_board_raw(text, integer) from public, anon, authenticated;
revoke execute on function public._board_launch_awards_raw(text, text) from public, anon, authenticated;

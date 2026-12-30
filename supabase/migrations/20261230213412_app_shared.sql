-- 같은 답은 한 번만 만들기 (2026-12-30 대표님 「미리 1000명이여도 1초안에 빠르게 움직일수있게 만들자. 최적화하자」 · 문서 85)
--
-- 왜: 앱을 켤 때 가장 무거운 일은 「같은 지점 회원이면 답이 똑같은 것」이었다 — 리그 순위 8.8ms · 이달의 상승 23ms · 주간 5.4ms · 소식 띠의
--   「지금 운동 중 · 오늘 온 사람」 2.5ms · 오늘 생일 1.5ms. 1,000명이 켜면 똑같은 계산을 1,000번 했다.
-- 무엇: 만든 답을 지점마다 30초 ~ 1분 두고 나눠 쓴다(_app_shared). 낡으면 한 사람만 새로 만들고, 그동안 온 사람은 조금 낡은 답을 받는다.
--   · 순위 다섯 가지는 app_batch 로 올 때만 나눠 쓴다 — 함수 자체는 그대로. 전체관리자는 고른 지점대로 보므로 늘 새로 만든다.
--   · 마켓 켜짐(market_on)은 화면 전체를 만들어 'on' 하나만 꺼내던 것 → 판정만 한다.
-- 되돌리기: 이 파일 앞 판의 함수 정의로 다시 만들면 된다(표는 비어 있어도 된다).

create unlogged table if not exists public._app_shared (
  key text primary key,
  val jsonb not null,
  at timestamptz not null
);
alter table public._app_shared enable row level security;
revoke all on table public._app_shared from public, anon, authenticated;

-- 쓸 만한 답이 있으면 그것, 새로 만들어야 하면 null. 낡은 지 얼마 안 됐고(5배까지) 다른 사람이 만드는 중이면 낡은 것을 준다
create or replace function public._app_shared_get(p_key text, p_ttl interval)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v jsonb;
  v_age interval;
begin
  select s.val, clock_timestamp() - s.at into v, v_age from public._app_shared s where s.key = p_key;
  if v is null or v_age < p_ttl then return v; end if;
  if v_age < p_ttl * 5 and not pg_try_advisory_xact_lock(hashtextextended('app_shared:' || p_key, 0)) then return v; end if;
  return null;
end;
$function$;

-- 만든 답 두기 — 읽기 전용으로 부른 때(함수를 따로 부르면 그렇다)나 다른 사람이 쓰는 중이면 그냥 지나간다
create or replace function public._app_shared_put(p_key text, p_val jsonb)
returns void
language plpgsql
volatile
security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  if p_val is null or current_setting('transaction_read_only') = 'on' then return; end if;
  if not pg_try_advisory_xact_lock(hashtextextended('app_shared:' || p_key, 0)) then return; end if;
  insert into public._app_shared as s (key, val, at) values (p_key, p_val, clock_timestamp())
  on conflict (key) do update set val = excluded.val, at = excluded.at;
end;
$function$;

-- 지점 순위 다섯 가지 — 원래 함수가 이 회원에게 줄 답과 같다(전체관리자 말고는 자기 지점 것만 나온다)
create or replace function public._app_shared_rank(p_fn text, p_branch text, p_limit int)
returns json
language plpgsql
volatile
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_uid uuid := auth.uid();
  v_mine text;
  v_key text;
  v jsonb;
begin
  if v_uid is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if not public.has_role(v_uid, 'super_admin') then
    select p.branch_name into v_mine from public.profiles p where p.user_id = v_uid;
  end if;
  if v_mine is not null and p_limit between 1 and 100 then
    v_key := p_fn || '|' || v_mine || '|' || coalesce(p_limit::text, '');
    v := public._app_shared_get(v_key, interval '60 seconds');
    if v is not null then return to_json(v); end if;
  end if;
  case p_fn
    when 'get_division_ranking' then select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) into v from (select * from public.get_division_ranking(_branch_name => p_branch, _limit => p_limit) limit 1000) t;
    when 'get_weekly_activity_ranking' then select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) into v from (select * from public.get_weekly_activity_ranking(_branch_name => p_branch, _limit => p_limit) limit 1000) t;
    when 'get_streak_ranking' then select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) into v from (select * from public.get_streak_ranking(_branch_name => p_branch, _limit => p_limit) limit 1000) t;
    when 'get_boss_conquerors' then select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) into v from (select * from public.get_boss_conquerors(_branch_name => p_branch, _limit => p_limit) limit 1000) t;
    when 'get_monthly_risers_v2' then select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) into v from (select * from public.get_monthly_risers_v2(_branch_name => p_branch, _limit => p_limit) limit 1000) t;
    else raise exception '모르는 순위예요: %', p_fn using errcode = '42883';
  end case;
  if v_key is not null then perform public._app_shared_put(v_key, v); end if;
  return to_json(v);
end;
$function$;

revoke all on function public._app_shared_get(text, interval) from public, anon, authenticated;
revoke all on function public._app_shared_put(text, jsonb) from public, anon, authenticated;
revoke all on function public._app_shared_rank(text, text, int) from public, anon;
grant execute on function public._app_shared_get(text, interval) to service_role;
grant execute on function public._app_shared_put(text, jsonb) to service_role;
grant execute on function public._app_shared_rank(text, text, int) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_community_home_strip(p_since timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_branch text;
  v_all boolean;
  v_day_start timestamptz := date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  v_since timestamptz := greatest(coalesce(p_since, now() - interval '24 hours'), now() - interval '7 days');
  v_wo jsonb;
  v_working int := 0;
  v_checkins int := 0;
  v_new int := 0;
  v_recv int := 0;
  v_calls int := 0;
  v_key text;
  v_same jsonb;
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  if not public._is_active_member(v_uid) then
    return jsonb_build_object('success', false, 'reason', 'not_active');
  end if;
  v_branch := public._community_branch_of(v_uid);
  v_all := public._dm_kind(v_uid) = 'hq';
  if v_branch is null and not v_all then
    return jsonb_build_object('success', true, 'branch', null);
  end if;

  -- 「지금 운동 중」 · 「오늘 온 사람」 수는 같은 지점이면 모두 같다 → 30초 동안 나눠 쓴다 (2026-12-30 · _app_shared)
  --   소식 자동 올리기를 끈 회원은 「지금 운동 중」에 자기가 더 보여 수가 다르다 → 그 회원만 따로 센다
  if not v_all and coalesce((select p.community_auto_post from public.profiles p where p.user_id = v_uid), true) then
    v_key := 'strip|' || v_branch;
    v_same := public._app_shared_get(v_key, interval '30 seconds');
  end if;
  if v_same is not null then
    v_working := (v_same ->> 'w')::int;
    v_checkins := (v_same ->> 'c')::int;
  else
    begin
      v_wo := public.get_working_out_now(case when v_all then null else v_branch end);
      v_working := coalesce(jsonb_array_length(v_wo -> 'members'), 0);
    exception when others then
      v_working := 0;
    end;

    select count(distinct a.user_id)::int into v_checkins
      from public.attendance_logs a
      join public.profiles p on p.user_id = a.user_id
     where a.checked_in_at >= v_day_start and a.checked_in_at <= now()
       and coalesce(a.is_duplicate, false) = false
       and ((v_all and public.is_branch_visible(p.branch_name)) or p.branch_name = v_branch)
       and coalesce(p.community_auto_post, true)
       and not coalesce(p.is_staff, false) and not coalesce(p.is_test_account, false);
    if v_key is not null then
      perform public._app_shared_put(v_key, jsonb_build_object('w', v_working, 'c', v_checkins));
    end if;
  end if;

  select
    (select count(*)::int
       from public.champion_journal_entries e
       join public.profiles p on p.user_id = e.user_id
      where e.kind = 'journal' and e.created_at > v_since and e.user_id <> v_uid and e.hidden_at is null
        and ((v_all and public.is_branch_visible(p.branch_name))
             or (e.visibility = 'branch' and p.branch_name = v_branch)
             or (e.visibility = 'partners' and public.is_journal_partner(v_uid, e.user_id))))
  + (select count(*)::int
       from public.champion_journal_entries e
       join public.profiles p on p.user_id = e.user_id
      where e.kind = 'weekly_goal' and e.created_at > v_since and e.user_id <> v_uid and e.hidden_at is null
        and ((v_all and public.is_branch_visible(p.branch_name)) or p.branch_name = v_branch))
  + (select count(*)::int
       from public.level_status_history h
       join public.profiles p on p.user_id = h.user_id
      where h.new_status = 'boss_cleared' and h.created_at > v_since and h.user_id <> v_uid
        and ((v_all and public.is_branch_visible(p.branch_name)) or p.branch_name = v_branch)
        and not coalesce(p.is_staff, false) and not coalesce(p.is_test_account, false))
  + (select count(distinct a.user_id)::int
       from public.attendance_logs a
       join public.profiles p on p.user_id = a.user_id
      where a.checked_in_at > v_since and a.checked_in_at >= v_day_start and a.checked_in_at <= now()
        and coalesce(a.is_duplicate, false) = false and a.user_id <> v_uid
        and ((v_all and public.is_branch_visible(p.branch_name)) or p.branch_name = v_branch)
        and coalesce(p.community_auto_post, true)
        and not coalesce(p.is_staff, false) and not coalesce(p.is_test_account, false)
        and not exists (select 1 from public.attendance_logs b
                         where b.user_id = a.user_id and coalesce(b.is_duplicate, false) = false
                           and b.checked_in_at < v_day_start))
    into v_new;

  select count(*)::int into v_recv
    from public.community_reactions x
    left join public.champion_journal_entries e on x.target_type = 'journal' and e.id = x.target_id
    left join public.attendance_logs a on x.target_type = 'checkin' and a.id = x.target_id
    left join public.level_status_history h on x.target_type = 'promotion' and h.id = x.target_id
   where x.created_at >= v_day_start
     and coalesce(e.user_id, a.user_id, h.user_id) = v_uid
     and x.user_id <> v_uid;

  -- 오늘 올라온 남의 운동 모집 (2026-10-28 운동 모집 1단계)
  select count(*)::int into v_calls
    from public.boxing_partner_calls c
   where c.call_date = (now() at time zone 'Asia/Seoul')::date
     and c.status = 'open'
     and c.user_id <> v_uid
     -- 30분이 지난 '지금' 모집(저요 없음)은 세지 않는다 — 모집 목록(get_partner_calls_v2)과 같게 (2026-10-28 2단계)
     and (c.expires_at is null or c.expires_at > now()
          or exists (select 1 from public.boxing_partner_call_joins j where j.call_id = c.id))
     and ((v_all and public.is_branch_visible(c.branch_name)) or c.branch_name = v_branch);

  return jsonb_build_object(
    'success', true,
    'branch', v_branch,
    'all_branches', v_all,
    -- 아직 앱에서 숨겨 둔 지점(설정에서 지점별로 켜고 끔)이면 홈 띠를 보이지 않는다
    'visible', v_all or public.is_branch_visible(v_branch),
    'working_now', v_working,
    'today', v_checkins,
    'new_count', coalesce(v_new, 0),
    'received_today', v_recv,
    'calls', coalesce(v_calls, 0)
  );
end $function$;

CREATE OR REPLACE FUNCTION public.get_today_birthdays()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_me public.profiles%rowtype;
  v_branch text;
  v_hq boolean;
  v_rows jsonb;
  v_mine jsonb;
  v_who jsonb;
begin
  if v_uid is null then return jsonb_build_object('rows', '[]'::jsonb); end if;
  select * into v_me from public.profiles where user_id = v_uid;
  v_branch := v_me.branch_name;
  v_hq := exists (select 1 from public.user_roles r where r.user_id = v_uid and r.role::text in ('super_admin', 'admin'));
  if v_hq and (v_branch is null or not public.is_branch_visible(v_branch)) then
    v_branch := (select b.name from public.branches b where b.is_visible order by b.name limit 1);
  end if;

  if v_branch is not null then
    -- 오늘 온 생일 회원이 누구인지는 같은 지점이면 모두 같다 → 1분 동안 나눠 쓴다 (2026-12-30 · _app_shared)
    v_who := public._app_shared_get('birthday|' || v_branch, interval '60 seconds');
    if v_who is null then
      select coalesce(jsonb_agg(b.user_id), '[]'::jsonb) into v_who from public.get_live_board_birthday_members(v_branch) b;
      perform public._app_shared_put('birthday|' || v_branch, v_who);
    end if;
    select coalesce(jsonb_agg(jsonb_build_object(
             'user_id', p.user_id,
             'name', coalesce(nullif(btrim(p.nickname), ''), nullif(btrim(p.name), ''), '회원'),
             'avatar_url', p.avatar_url,
             'league', coalesce(mp.current_rank, 'white'),
             'level', coalesce(mp.current_level, 1),
             'congrats', public._birthday_congrats_today(p.user_id),
             'sent', exists (select 1 from public.birthday_congrats c
                              where c.receiver_id = p.user_id and c.sender_id = v_uid
                                and c.birthday_on = (now() at time zone 'Asia/Seoul')::date)
           ) order by p.nickname), '[]'::jsonb)
      into v_rows
      from jsonb_array_elements_text(v_who) b(user_id)
      join public.profiles p on p.user_id = b.user_id::uuid
      left join public.member_progress mp on mp.user_id = p.user_id
     where p.user_id <> v_uid;
  end if;

  if public._is_birthday_today(v_me.birth_date) and not coalesce(v_me.is_staff, false) then
    v_mine := jsonb_build_object(
      'congrats', public._birthday_congrats_today(v_uid),
      'recent', coalesce((
        select jsonb_agg(x.name order by x.created_at desc)
          from (select coalesce(nullif(btrim(sp.nickname), ''), nullif(btrim(sp.name), ''), '회원') as name, c.created_at
                  from public.birthday_congrats c
                  join public.profiles sp on sp.user_id = c.sender_id
                 where c.receiver_id = v_uid and c.birthday_on = (now() at time zone 'Asia/Seoul')::date
                 order by c.created_at desc
                 limit 5) x), '[]'::jsonb));
  end if;

  return jsonb_build_object('branch', v_branch, 'rows', coalesce(v_rows, '[]'::jsonb), 'me', v_mine);
end $function$;

CREATE OR REPLACE FUNCTION public.market_on()
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- market_home() 의 'on' 과 같은 판정만 — 물건 · 주문 목록을 만들지 않는다 (4.8ms → 0.3ms · 2026-12-30). market_home 의 판정이 바뀌면 여기도 같이
declare
  v_uid    uuid := auth.uid();
  v_branch text;
  v_staff  boolean;
  v_boss   boolean;
begin
  if v_uid is null or not public._is_active_member(v_uid) then
    return false;
  end if;
  v_boss := public._market_is_boss(v_uid);
  select p.branch_name,
         (coalesce(p.is_staff, false) or public.has_role(v_uid, 'branch_manager') or public.has_role(v_uid, 'coach'))
    into v_branch, v_staff
    from public.profiles p
   where p.user_id = v_uid
   limit 1;
  v_staff := coalesce(v_staff, false) or v_boss;
  if not public._market_branch_on(v_branch) then
    if not v_boss then
      return false;
    end if;
    select e.b into v_branch
      from jsonb_array_elements_text(coalesce(public._market_conf() -> 'branches', '[]'::jsonb)) with ordinality as e(b, ord)
     order by e.ord
     limit 1;
    if v_branch is null then
      return false;
    end if;
  end if;
  return v_staff
      or exists (select 1 from public.market_products p
                  where p.is_active and (p.branches is null or v_branch = any (p.branches)))
      or exists (select 1 from public.market_orders mo
                  where mo.user_id = v_uid
                    and (mo.status in ('applied', 'paid', 'ordered', 'arrived') or mo.created_at > now() - interval '120 days'));
end $function$;

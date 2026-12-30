-- 요청 한 번에 받기 · 같은 답 나눠 쓰기 검수 뒤 고침 (2026-12-30 대표님 「그렇게하자 그리고 검수화 최적화한번더 하자」 · 문서 85)
-- 앞 파일: 20261230204546_app_batch.sql · 20261230213412_app_shared.sql. 모두 지금 DB 정의 위에서 고쳤다 — 지우는 문장 없음, 권한 그대로.

-- ── 같은 답 나눠 쓰기 — 어제 만든 답은 쓰지 않기 · 내 기록이 바뀌었으면 새로
CREATE OR REPLACE FUNCTION public._app_shared_get(p_key text, p_ttl interval)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v jsonb;
  v_age interval;
  v_day date;
begin
  select s.val, clock_timestamp() - s.at, (s.at at time zone 'Asia/Seoul')::date into v, v_age, v_day from public._app_shared s where s.key = p_key;
  if v_day is distinct from (clock_timestamp() at time zone 'Asia/Seoul')::date then return null; end if; -- 어제 만든 답(오늘 온 사람 · 오늘 생일)은 쓰지 않는다
  if v is null or v_age < p_ttl then return v; end if;
  if v_age < p_ttl * 5 and not pg_try_advisory_xact_lock(hashtextextended('app_shared:' || p_key, 0)) then return v; end if;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public._app_shared_rank(p_fn text, p_branch text, p_limit integer)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_mine text;
  v_key text;
  v jsonb;
  v_changed timestamptz;
begin
  if v_uid is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if not public.has_role(v_uid, 'super_admin') then
    select p.branch_name, greatest(p.updated_at, mp.updated_at) into v_mine, v_changed
      from public.profiles p left join public.member_progress mp on mp.user_id = p.user_id
     where p.user_id = v_uid;
  end if;
  if v_mine is not null and p_limit between 1 and 100 then
    v_key := p_fn || '|' || v_mine || '|' || coalesce(p_limit::text, '');
    v := public._app_shared_get(v_key, interval '60 seconds');
    -- 내 기록(출석 · 레벨 · 닉네임)이 그 답보다 나중에 바뀌었으면 새로 만든다 — 방금 온 회원이 순위에서 옛 값을 보지 않게
    if v is not null and not exists (select 1 from public._app_shared s where s.key = v_key and s.at < v_changed + interval '2 seconds') then
      return to_json(v);
    end if;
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

-- ── 홈 소식 띠 — 가입 종류가 비어 있는 회원(393명)도 나눠 쓰기(not null 이 참이 아니어서 늘 새로 세고 있었다)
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
  if not coalesce(v_all, false) and coalesce((select p.community_auto_post from public.profiles p where p.user_id = v_uid), true) then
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

-- ── 번호표 — 묶음이 바쁘다고 할 때만 뽑히게 · 16 → 24ms(급한 것과 누른 화면이 덜 밀린다 · scripts/surge)
CREATE OR REPLACE FUNCTION public._app_batch_gate(p_may_wait boolean)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if (select s.value->>'mode' from public.app_settings s where s.key = 'app_batch') = 'off' then return -1; end if;
  if not p_may_wait then return 0; end if;
  for i in 1 .. 4 loop
    if pg_try_advisory_xact_lock(153012, i) then return 0; end if; -- 묶음이 끝나면 저절로 비는 자리
  end loop;
  perform set_config('app.batch_busy', '1', true); -- 이 거래에서만 번호표를 뽑을 수 있다
  return 1;
end;
$function$;

CREATE OR REPLACE FUNCTION public._app_batch_ticket()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_now timestamptz := clock_timestamp();
  v timestamptz;
begin
  if coalesce(current_setting('app.batch_busy', true), '') <> '1' then return 40; end if; -- 따로 부른 것은 줄을 밀지 못한다
  insert into public._app_batch_line as l (id, next_at) values (1, v_now + interval '24 milliseconds')
  on conflict (id) do update set next_at = least(greatest(l.next_at, v_now) + interval '24 milliseconds', v_now + interval '60 seconds')
  returning l.next_at into v;
  return greatest(40, ceil(extract(epoch from v - v_now) * 1000))::int;
end;
$function$;

-- ── 묶음 — 안에서 난 오류를 기록에 남기기 · 번호표를 못 뽑아도 답은 주기
CREATE OR REPLACE FUNCTION public.app_batch(p_calls jsonb)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_t0 timestamptz := clock_timestamp();
  v_gate int;
  v_skip int[] := '{}';
  v_n int;
  v_r json[] := '{}';
  v_e jsonb := '{}'::jsonb;
  c jsonb;
  i int;
  v_ok boolean := true;
  v_state text;
  v_msg text;
  v_detail text;
  v_hint text;
  v_later int;
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  if jsonb_typeof(p_calls) is distinct from 'array' or jsonb_array_length(p_calls) > 32 then
    raise exception '묶음은 32개까지예요' using errcode = '22023';
  end if;
  v_gate := public._app_batch_gate(p_calls @> '[{"w":1}]');
  if v_gate = -1 then
    return json_build_object('off', true);
  end if;
  v_n := jsonb_array_length(p_calls);

  -- ① 차례로 — 대부분 여기서 끝난다
  begin
    for i in 1 .. v_n loop
      c := p_calls->(i - 1);
      if v_gate = 1 and c ? 'w' then
        v_r[i] := null;
        v_skip := v_skip || (i - 1);
      else
        v_r[i] := public._app_batch_one(c->>'fn', coalesce(c->'args', '{}'::jsonb), v_uid);
      end if;
    end loop;
  exception when others then
    v_ok := false;
  end;

  -- ② 하나라도 오류면 하나씩 감싸서 — 오류 난 칸만 오류로 돌려준다
  if not v_ok then
    v_r := '{}';
    select coalesce(array_agg(x.i - 1), '{}') into v_skip
      from jsonb_array_elements(p_calls) with ordinality x(c, i) where v_gate = 1 and x.c ? 'w';
    for i in 1 .. v_n loop
      c := p_calls->(i - 1);
      v_r[i] := null;
      continue when i - 1 = any (v_skip);
      begin
        v_r[i] := public._app_batch_one(c->>'fn', coalesce(c->'args', '{}'::jsonb), v_uid);
      exception when others then
        get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text,
                                v_detail = pg_exception_detail, v_hint = pg_exception_hint;
        v_e := v_e || jsonb_build_object((i - 1)::text, jsonb_build_object(
          'code', v_state, 'message', v_msg, 'details', nullif(v_detail, ''), 'hint', nullif(v_hint, '')));
        -- 회원에게 하는 안내(P0001 · 42501)가 아닌 오류는 기록에 이름과 번호만 — 묶음은 200 으로 답해서 기록에 안 보인다
        if v_state not in ('P0001', '42501') then
          raise log 'app_batch error % %', left(c->>'fn', 60), v_state;
        end if;
      end;
    end loop;
  end if;

  -- 묶으면 기록에 함수 이름이 안 보인다 → 오래 걸린 묶음만 이름을 남긴다(값은 남기지 않는다)
  if clock_timestamp() - v_t0 > interval '700 milliseconds' then
    raise log 'app_batch slow % ms: %', round(extract(epoch from clock_timestamp() - v_t0) * 1000),
      left((select string_agg(x.value->>'fn', ',') from jsonb_array_elements(p_calls) x), 1000);
  end if;
  if v_gate = 1 then
    begin
      v_later := public._app_batch_ticket();
    exception when others then
      v_later := 1000; -- 번호표를 못 뽑아도 한 일은 돌려준다
    end;
    return json_build_object('r', array_to_json(v_r), 'e', v_e, 'skip', array_to_json(v_skip), 'later', v_later);
  end if;
  return json_build_object('r', array_to_json(v_r), 'e', v_e);
end;
$function$;

-- ── 153 레코드(랭킹 화면) — 같은 답 나눠 쓰기
CREATE OR REPLACE FUNCTION public.get_153_records()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_out jsonb;
  v_mine timestamptz;
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  -- 2026-12-09: 열 때마다 refresh_153_records() 를 통째로 돌리던 줄을 뺐다 — 예약 작업 refresh-153-records(10분마다)가 만든 결과를 읽는다 (최초 기록 반영 최대 10분 · 문서 85)

  -- 「나」 표시(is_me) 말고는 누구에게나 같은 답 → 1분 동안 나눠 쓴다(41 → 1ms · _app_shared · 2026-12-30 문서 85). 내가 그 뒤에 새 기록을 냈으면 새로 만든다
  v_out := public._app_shared_get('records153', interval '60 seconds');
  if v_out is not null then
    select max(a.created_at) into v_mine from public.boxing_fun_challenge_attempts a where a.user_id = v_uid;
    if exists (select 1 from public._app_shared s where s.key = 'records153' and s.at < v_mine + interval '2 seconds') then v_out := null; end if;
  end if;

  if v_out is null then
  with elig as (
    select p.user_id
      from public.profiles p
     where p.branch_name in (select b.name from public.branches b where b.is_visible)
       and not coalesce(p.is_staff, false)
       and not coalesce(p.is_test_account, false)
       and not exists (select 1 from public.user_roles r
                        where r.user_id = p.user_id and r.role in ('super_admin', 'admin', 'branch_manager'))
  ),
  first_event as (
    select m.event_title
      from public.member_medals m
     where m.medal in ('gold', 'silver')
     group by m.event_title
     order by min(coalesce(m.event_date, (m.created_at at time zone 'Asia/Seoul')::date)), min(m.created_at), m.event_title
     limit 1
  )
  select jsonb_build_object(
    'firsts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'key', r.record_key, 'user_id', r.user_id,
               'nickname', coalesce(nullif(btrim(p.nickname), ''), nullif(btrim(p.name), ''), '익명 복서'),
               'avatar_url', p.avatar_url, 'branch_name', p.branch_name,
               'achieved_at', r.achieved_at, 'value', r.value)
             order by r.achieved_at)
        from public.records_153 r left join public.profiles p on p.user_id = r.user_id), '[]'::jsonb),
    'bests', coalesce((
      select jsonb_agg(jsonb_build_object(
               'code', c.code, 'category', c.category, 'title', c.title, 'metric', c.target_metric,
               'user_id', b.user_id,
               'nickname', case when b.user_id is null then null
                                else coalesce(nullif(btrim(p.nickname), ''), nullif(btrim(p.name), ''), '익명 복서') end,
               'value', b.v, 'achieved_at', b.at)
             order by c.sort_order, c.code)
        from public.boxing_fun_challenges c
        left join lateral (
          select a.user_id,
                 least(a.submitted_value, greatest(coalesce((c.difficulty_targets ->> 'advanced')::numeric, 0) * 3, 1)) as v,
                 a.created_at as at
            from public.boxing_fun_challenge_attempts a join elig e on e.user_id = a.user_id
           where a.challenge_id = c.id
             and a.status <> 'rejected' and a.submitted_value > 0 and a.submitted_value < 'Infinity'::numeric
           order by 2 desc, a.created_at asc
           limit 1) b on true
        left join public.profiles p on p.user_id = b.user_id
       where c.active
         and c.category in ('squat', 'pushup', 'sandbag', 'jump_rope', 'burpee', 'jab', 'one_two', 'combo', 'guard')), '[]'::jsonb),
    'tournament', (
      select jsonb_build_object(
               'title', fe.event_title,
               'branch_name', min(m.branch_name),
               'event_date', min(m.event_date),
               'holders', jsonb_agg(jsonb_build_object(
                            'medal', m.medal,
                            'name', m.person_name,
                            'user_id', m.user_id,
                            'avatar_url', p.avatar_url,
                            'staff', coalesce(p.is_staff, false))
                          order by case m.medal when 'gold' then 1 else 2 end, m.person_name))
        from first_event fe
        join public.member_medals m on m.event_title = fe.event_title and m.medal in ('gold', 'silver')
        left join public.profiles p on p.user_id = m.user_id
       group by fe.event_title),
    'pb_top_window', public.test153_top_window(),
    'members', (select count(*) from elig)
  ) into v_out;
  perform public._app_shared_put('records153', v_out);
  end if;

  return v_out || jsonb_build_object(
    'firsts', coalesce((select jsonb_agg(x.v || jsonb_build_object('is_me', (x.v ->> 'user_id')::uuid = v_uid) order by x.i)
                          from jsonb_array_elements(v_out -> 'firsts') with ordinality x(v, i)), '[]'::jsonb),
    'bests', coalesce((select jsonb_agg(x.v || jsonb_build_object('is_me', (x.v ->> 'user_id')::uuid = v_uid) order by x.i)
                         from jsonb_array_elements(v_out -> 'bests') with ordinality x(v, i)), '[]'::jsonb),
    'tournament', case when jsonb_typeof(v_out -> 'tournament') = 'object' then (v_out -> 'tournament') || jsonb_build_object(
      'holders', (select jsonb_agg(x.v || jsonb_build_object('is_me', coalesce((x.v ->> 'user_id')::uuid = v_uid, false)) order by x.i)
                    from jsonb_array_elements(v_out #> '{tournament,holders}') with ordinality x(v, i))) end);
end $function$;

-- ── 커뮤니티 글 — 오늘 온 사람을 날짜로 바꿔 견주지 않고 시각으로(색인을 탄다 · 13 → 5ms, 답은 같다)
CREATE OR REPLACE FUNCTION public.get_community_feed(p_limit integer DEFAULT 40)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_branch text;
  v_all boolean;
  v_granted boolean;
  v_limit int;
  v_days int;
  v_day_start timestamptz := date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  v_week_start timestamptz := date_trunc('week', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  v_order text[] := array['white', 'blue', 'red', 'black'];
  v_items jsonb;
  v_video boolean;
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  if not public._is_active_member(auth.uid()) then raise exception '승인된 회원만 쓸 수 있어요' using errcode = '42501'; end if;
  v_branch := public._community_branch_of(v_uid);
  v_all := public._dm_kind(v_uid) = 'hq';
  -- 본사가 보기 권한을 준 지점장·코치 — 자기 지점 글은 공개 범위·숨김과 상관없이 (2026-10-18)
  v_granted := not v_all and public._community_sees_branch_all(v_uid);
  v_limit := greatest(1, least(coalesce(p_limit, 40), case when v_all then 200 else 80 end));
  v_days := case when v_all then 30 else 14 end;
  -- 커뮤니티 영상 글(2026-12-02) — 스위치를 켜기 전에는 본사만
  v_video := v_all or public._community_video_on();
  if v_branch is null and not v_all then
    return jsonb_build_object('success', true, 'branch', null, 'all_branches', false,
                              'is_staff', public._community_is_staff(v_uid), 'items', '[]'::jsonb);
  end if;

  with
  goal as (
    select distinct on (p.branch_name)
           'goal'::text as type, e.id, e.user_id, e.created_at as at, true as pinned, 1 as pin_order,
           e.prompt, e.content, null::text as mood, e.photo_url, e.visibility, false as newbie,
           null::text as rank_name, null::int as level_number, e.hidden_at
      from public.champion_journal_entries e
      join public.profiles p on p.user_id = e.user_id
     where e.kind = 'weekly_goal' and (e.hidden_at is null or v_all or v_granted)
       and e.created_at >= v_week_start and ((v_all and public.is_branch_visible(p.branch_name)) or p.branch_name = v_branch)
     order by p.branch_name, e.created_at desc
  ),
  promo as (
    select 'promotion'::text, h.id, h.user_id, h.created_at, true, 2,
           null::text, null::text, null::text, null::text, null::text, false,
           h.rank_name::text, h.level_number, null::timestamptz
      from public.level_status_history h
      join public.profiles p on p.user_id = h.user_id
     where h.new_status = 'boss_cleared' and h.created_at >= now() - interval '7 days'
       and ((v_all and public.is_branch_visible(p.branch_name)) or p.branch_name = v_branch)
       and not coalesce(p.is_staff, false) and not coalesce(p.is_test_account, false)
  ),
  posts as (
    select 'journal'::text, e.id, e.user_id, e.created_at, false, 9,
           e.prompt, e.content, e.mood, e.photo_url, e.visibility, false,
           null::text, null::int, e.hidden_at
      from public.champion_journal_entries e
      join public.profiles p on p.user_id = e.user_id
     where e.kind = 'journal' and e.created_at >= now() - make_interval(days => v_days)
       and ((v_all and public.is_branch_visible(p.branch_name))
            or e.user_id = v_uid
            or (v_granted and p.branch_name = v_branch)
            or (e.hidden_at is null and e.visibility = 'branch' and p.branch_name = v_branch)
            or (e.hidden_at is null and e.visibility = 'partners' and public.is_journal_partner(v_uid, e.user_id)))
  ),
  vids as (
    select 'video'::text, e.id, e.user_id, e.created_at, false, 9,
           e.prompt, e.content, e.mood, e.photo_url, e.visibility, false,
           null::text, null::int, e.hidden_at
      from public.champion_journal_entries e
      join public.profiles p on p.user_id = e.user_id
     where v_video and e.kind = 'video' and e.created_at >= now() - make_interval(days => v_days)
       and ((v_all and public.is_branch_visible(p.branch_name))
            or e.user_id = v_uid
            or (v_granted and p.branch_name = v_branch)
            or (e.hidden_at is null and e.visibility = 'branch' and p.branch_name = v_branch))
  ),
  checkins as (
    select distinct on (a.user_id) 'checkin'::text, a.id, a.user_id, a.checked_in_at, false, 9,
           null::text, null::text, null::text, null::text, null::text,
           not exists (select 1 from public.attendance_logs b
                        where b.user_id = a.user_id and coalesce(b.is_duplicate, false) = false
                          and b.checked_in_at < v_day_start),
           null::text, null::int, null::timestamptz
      from public.attendance_logs a
      join public.profiles p on p.user_id = a.user_id
     where a.checked_in_at >= v_day_start
       and a.checked_in_at <= now()
       and coalesce(a.is_duplicate, false) = false
       and ((v_all and public.is_branch_visible(p.branch_name)) or p.branch_name = v_branch)
       and coalesce(p.community_auto_post, true)
       and not coalesce(p.is_staff, false) and not coalesce(p.is_test_account, false)
     order by a.user_id, a.checked_in_at
  ),
  allx as (
    select * from goal union all select * from promo union all select * from posts union all select * from vids
  ),
  ranked as (
    (select * from allx order by pinned desc, pin_order, at desc limit v_limit) union all (select * from checkins)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'type', r.type,
           'id', r.id,
           'userId', r.user_id,
           'nickname', coalesce(nullif(p.nickname, ''), nullif(p.name, ''), '회원'),
           'avatarUrl', p.avatar_url,
           'isStaff', coalesce(p.is_staff, false),
           'staffTitle', p.staff_title,
           'league', coalesce(mp.current_rank::text, 'white'),
           'level', (coalesce(array_position(v_order, mp.current_rank::text), 1) - 1) * 10 + coalesce(mp.current_level, 1),
           'at', r.at,
           'pinned', r.pinned,
           'prompt', r.prompt,
           'content', r.content,
           'mood', r.mood,
           'photoUrl', r.photo_url,
           'visibility', r.visibility,
           'newbie', r.newbie,
           'promoRank', r.rank_name,
           'promoLevel', case when r.rank_name is null then null
                              else (coalesce(array_position(v_order, r.rank_name), 1) - 1) * 10 + r.level_number end,
           'isMine', r.user_id = v_uid,
           'branch', p.branch_name,
           'hidden', r.hidden_at is not null,
           'comments', case when r.type in ('journal', 'goal', 'video')
                            then (select count(*) from public.champion_journal_comments c where c.entry_id = r.id) else 0 end,
           'count153', (select count(*) from public.community_reactions x
                         where x.target_type = case when r.type in ('goal', 'video') then 'journal' else r.type end and x.target_id = r.id),
           'reacted', exists (select 1 from public.community_reactions x
                               where x.target_type = case when r.type in ('goal', 'video') then 'journal' else r.type end
                                 and x.target_id = r.id and x.user_id = v_uid),
           'saved', r.type in ('journal', 'video')
                    and exists (select 1 from public.community_saves s where s.user_id = v_uid and s.entry_id = r.id),
           'video', case when r.type = 'video' then public._community_video_json(v_uid, r.id) end,
           'welcomes', case when r.newbie then (select count(*) from public.community_welcomes w where w.newbie_user_id = r.user_id) else 0 end,
           'welcomedByMe', r.newbie and exists (select 1 from public.community_welcomes w where w.newbie_user_id = r.user_id and w.sender_user_id = v_uid)
         ) order by r.pinned desc, r.pin_order, r.at desc), '[]'::jsonb)
    into v_items
    from ranked r
    left join public.profiles p on p.user_id = r.user_id
    left join public.member_progress mp on mp.user_id = r.user_id;

  return jsonb_build_object('success', true, 'branch', v_branch, 'all_branches', v_all, 'granted', v_granted,
                            'is_staff', public._community_is_staff(v_uid), 'video_on', public._community_video_on(),
                            'items', v_items);
end $function$;

CREATE OR REPLACE FUNCTION public.get_community_feed_member_view(p_branch text, p_limit integer DEFAULT 40)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_branch text := nullif(btrim(coalesce(p_branch, '')), '');
  v_limit int := greatest(1, least(coalesce(p_limit, 40), 80));
  v_day_start timestamptz := date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  v_week_start timestamptz := date_trunc('week', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  v_order text[] := array['white', 'blue', 'red', 'black'];
  v_items jsonb;
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  if public._dm_kind(v_uid) is distinct from 'hq' then raise exception '전체관리자만 볼 수 있어요'; end if;
  if v_branch is null then
    return jsonb_build_object('success', true, 'branch', null, 'all_branches', false, 'member_view', true,
                              'is_staff', false, 'items', '[]'::jsonb);
  end if;

  with
  goal as (
    select 'goal'::text as type, e.id, e.user_id, e.created_at as at, true as pinned, 1 as pin_order,
           e.prompt, e.content, null::text as mood, e.photo_url, e.visibility, false as newbie,
           null::text as rank_name, null::int as level_number
      from public.champion_journal_entries e
      join public.profiles p on p.user_id = e.user_id
     where e.kind = 'weekly_goal' and e.hidden_at is null
       and e.created_at >= v_week_start and p.branch_name = v_branch
     order by e.created_at desc limit 1
  ),
  promo as (
    select 'promotion'::text, h.id, h.user_id, h.created_at, true, 2,
           null::text, null::text, null::text, null::text, null::text, false,
           h.rank_name::text, h.level_number
      from public.level_status_history h
      join public.profiles p on p.user_id = h.user_id
     where h.new_status = 'boss_cleared' and h.created_at >= now() - interval '7 days'
       and p.branch_name = v_branch
       and not coalesce(p.is_staff, false) and not coalesce(p.is_test_account, false)
  ),
  posts as (
    select 'journal'::text, e.id, e.user_id, e.created_at, false, 9,
           e.prompt, e.content, e.mood, e.photo_url, e.visibility, false,
           null::text, null::int
      from public.champion_journal_entries e
      join public.profiles p on p.user_id = e.user_id
     where e.kind = 'journal' and e.created_at >= now() - interval '14 days'
       and e.hidden_at is null and e.visibility = 'branch' and p.branch_name = v_branch
  ),
  checkins as (
    select distinct on (a.user_id) 'checkin'::text, a.id, a.user_id, a.checked_in_at, false, 9,
           null::text, null::text, null::text, null::text, null::text,
           not exists (select 1 from public.attendance_logs b
                        where b.user_id = a.user_id and coalesce(b.is_duplicate, false) = false
                          and b.checked_in_at < v_day_start),
           null::text, null::int
      from public.attendance_logs a
      join public.profiles p on p.user_id = a.user_id
     where a.checked_in_at >= v_day_start
       and a.checked_in_at <= now()
       and coalesce(a.is_duplicate, false) = false
       and p.branch_name = v_branch
       and coalesce(p.community_auto_post, true)
       and not coalesce(p.is_staff, false) and not coalesce(p.is_test_account, false)
     order by a.user_id, a.checked_in_at
  ),
  allx as (
    select * from goal union all select * from promo union all select * from posts
  ),
  ranked as (
    (select * from allx order by pinned desc, pin_order, at desc limit v_limit) union all (select * from checkins)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'type', r.type,
           'id', r.id,
           'userId', r.user_id,
           'nickname', coalesce(nullif(p.nickname, ''), nullif(p.name, ''), '회원'),
           'avatarUrl', p.avatar_url,
           'isStaff', coalesce(p.is_staff, false),
           'staffTitle', p.staff_title,
           'league', coalesce(mp.current_rank::text, 'white'),
           'level', (coalesce(array_position(v_order, mp.current_rank::text), 1) - 1) * 10 + coalesce(mp.current_level, 1),
           'at', r.at,
           'pinned', r.pinned,
           'prompt', r.prompt,
           'content', r.content,
           'mood', r.mood,
           'photoUrl', r.photo_url,
           'visibility', r.visibility,
           'newbie', r.newbie,
           'promoRank', r.rank_name,
           'promoLevel', case when r.rank_name is null then null
                              else (coalesce(array_position(v_order, r.rank_name), 1) - 1) * 10 + r.level_number end,
           'isMine', r.user_id = v_uid,
           'branch', p.branch_name,
           'hidden', false,
           'comments', case when r.type in ('journal', 'goal')
                            then (select count(*) from public.champion_journal_comments c where c.entry_id = r.id) else 0 end,
           'count153', (select count(*) from public.community_reactions x
                         where x.target_type = case when r.type = 'goal' then 'journal' else r.type end and x.target_id = r.id),
           'reacted', exists (select 1 from public.community_reactions x
                               where x.target_type = case when r.type = 'goal' then 'journal' else r.type end
                                 and x.target_id = r.id and x.user_id = v_uid),
           'welcomes', case when r.newbie then (select count(*) from public.community_welcomes w where w.newbie_user_id = r.user_id) else 0 end,
           'welcomedByMe', r.newbie and exists (select 1 from public.community_welcomes w where w.newbie_user_id = r.user_id and w.sender_user_id = v_uid)
         ) order by r.pinned desc, r.pin_order, r.at desc), '[]'::jsonb)
    into v_items
    from ranked r
    left join public.profiles p on p.user_id = r.user_id
    left join public.member_progress mp on mp.user_id = r.user_id;

  return jsonb_build_object('success', true, 'branch', v_branch, 'all_branches', false, 'member_view', true,
                            'is_staff', false, 'items', v_items);
end $function$;

-- ── 오늘 컨디션 — 하루의 시작이 오후 6시로 계산되던 것
CREATE OR REPLACE FUNCTION public.get_today_boxing_condition()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_log public.boxing_condition_logs%ROWTYPE;
  v_kst_start timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'auth required';
  END IF;

  -- 한국 시각 오늘 0시 (2026-12-30 고침: ::timestamptz 로 두면 오후 6시가 되어 아침에 적은 컨디션이 「아직 기록 안 함」으로 보였다)
  v_kst_start := (now() AT TIME ZONE 'Asia/Seoul')::date::timestamp
                 AT TIME ZONE 'Asia/Seoul';

  SELECT * INTO v_log
  FROM public.boxing_condition_logs
  WHERE user_id = v_uid
    AND created_at >= v_kst_start
  ORDER BY created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', true,
      'has_today', false,
      'condition_type', NULL,
      'message', '오늘 컨디션이 아직 기록되지 않았습니다.'
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'has_today', true,
    'log_id', v_log.id,
    'condition_type', v_log.condition_type,
    'energy_level', v_log.energy_level,
    'pain_area', v_log.pain_area,
    'note', v_log.note,
    'selected_at', v_log.selected_at
  );
END;
$function$;

-- ── 운영본부 달력 생일 — 회원 고르기를 한 번만
CREATE OR REPLACE FUNCTION public._ops_plan_birthdays(_branch text, _from date, _to date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with days as (
    select d::date as d, to_char(d, 'MM-DD') as mmdd,
           extract(day from (date_trunc('month', d) + interval '1 month - 1 day'))::int as last_day
      from generate_series(_from, _to, interval '1 day') d
  ), recent as (
    select distinct a.user_id from public.attendance_logs a
     where a.branch_name = _branch and a.user_id is not null and a.checked_in_at >= now() - interval '30 days'
  ), mem as materialized ( -- 하루마다 다시 고르지 않게 한 번만 (482 → 17ms · 2026-12-30)
    select p.user_id, coalesce(nullif(btrim(p.nickname), ''), nullif(btrim(p.name), ''), '회원') as name,
           public._birth_mmdd(p.birth_date) as mmdd
      from public.profiles p
     where p.branch_name = _branch
       and nullif(btrim(coalesce(p.birth_date, '')), '') is not null
       and coalesce(p.is_approved, false) and not coalesce(p.is_staff, false) and not coalesce(p.is_test_account, false)
       and p.merged_into is null
       and (p.membership_end >= (now() at time zone 'Asia/Seoul')::date - 7 or p.user_id in (select r.user_id from recent r))
       and not exists (select 1 from public.user_roles ur
                        where ur.user_id = p.user_id and ur.role::text in ('coach', 'branch_manager', 'admin', 'super_admin'))
  )
  select coalesce(jsonb_agg(jsonb_build_object('date', x.d, 'user_id', x.user_id, 'name', x.name) order by x.d, x.name), '[]'::jsonb)
    from (
      select days.d, mem.user_id, mem.name
        from days join mem
          on mem.mmdd = days.mmdd or (mem.mmdd = '02-29' and days.mmdd = '02-28' and days.last_day = 28)
       order by days.d, mem.name
       limit 300
    ) x
$function$;

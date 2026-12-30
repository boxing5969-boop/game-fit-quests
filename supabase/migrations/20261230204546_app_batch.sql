-- 앱 요청 한 번에 받기: app_batch (2026-12-30 대표님 「미리 1000명이여도 1초안에 빠르게 움직일수있게 만들자. 최적화하자」 · 문서 85 · src/lib/rpcBatch.ts)
--
-- 왜: 회원이 앱을 한 번 열 때 서버에 37번 묻는다. 요청 하나마다 「받는 값」이 1.85ms 라 68ms, 실제 일은 56ms —
--   1분에 약 770명이 열면 CPU 2개가 꽉 찬다. 브라우저의 미리 묻기(OPTIONS)까지 치면 오가는 것은 두 배다.
-- 무엇: 앱이 같은 때 나가는 「회원 본인 읽기」를 요청 하나로 보내고, 여기서 차례로 불러 한꺼번에 돌려준다.
--   · 함수는 이름마다 바로 부른다 — 글로 만들어 부르던 12/11 판은 하나에 0.19ms, 지금은 0.02ms
--   · 표 읽기도 받는다('@' 로 시작 · 홈이 늘 읽는 모양 그대로만) — 그 회원 권한(SECURITY INVOKER · RLS) 그대로
--   · 하나가 오류여도 나머지는 정상: 먼저 그냥 부르고, 오류가 나면 하나씩 감싸 다시 부른다(감싸는 값 0.06ms 를 늘 내지 않게)
--   · 서버가 바쁠 때 — 번호표: 급하지 않은 칸('w' 가 붙은 것)은 함께 4묶음까지만 돌리고, 넘치면 하지 않고 「몇 ms 뒤에 다시」를 바로 준다.
--     1,000명이 같은 순간에 켜도 줄이 쌓이지 않아 내 정보 · 운동 시작 같은 급한 것은 바로 나간다. 두 번 기다린 칸은 앱이 'w' 를 떼고 보낸다
-- 답: {"r":[칸마다 답], "e":{"칸 번호":{code,message,details,hint}}, "later":ms, "skip":[안 한 칸 번호]} · 끄면 {"off":true}
-- 끄기: update public.app_settings set value = '{"mode":"off"}' where key = 'app_batch';  (앱은 곧바로 하나씩)
--   켜기: '{"mode":"all"}'
-- 함수를 더하면 src/lib/rpcBatch.ts 의 목록도 같이(시험 src/lib/rpcBatch.test.ts 가 맞춰 본다).

-- 하나 부르기. 모르는 이름이면 42883 → 앱이 그 요청만 원래대로 다시 보낸다
create or replace function public._app_batch_one(p_fn text, a jsonb, p_uid uuid)
returns json
language plpgsql
volatile
security invoker
set search_path to 'public', 'pg_temp'
as $function$
declare
  v json;
begin
  case p_fn
    -- 표 읽기 (조건은 auth.uid() 가 아니라 받아 둔 값으로 — 그래야 색인을 탄다: 1.3ms → 0.2ms)
    when '@profile' then select row_to_json(t) into v from public.profiles t where t.user_id = p_uid;
    when '@role' then select case when count(*) = 1 then json_build_object('role', min(t.role)) end into v from public.user_roles t where t.user_id = p_uid;
    when '@progress' then select row_to_json(t) into v from public.member_progress t where t.user_id = p_uid;
    when '@unread' then select to_json(count(*)) into v from public.notifications t where t.user_id = p_uid and t.read_at is null;
    when '@active_session' then
      select coalesce(json_agg(t), '[]'::json) into v
        from (select * from public.activity_sessions s
               where s.user_id = p_uid and s.branch_name = a->>'branch' and s.status = 'active' and s.ended_at is null
               order by s.started_at desc limit 1) t;
    when '@level_status' then
      select coalesce(json_agg(t), '[]'::json) into v
        from (select s.status from public.level_status s
               where s.user_id = p_uid and s.rank_name = (a->>'rank')::public.rank_name and s.level_number = (a->>'level')::int) t;
    when '@card_mode' then
      select coalesce(json_agg(t), '[]'::json) into v from (select d.mode from public.member_card_display d where d.user_id = p_uid) t;
    when '@character' then
      select coalesce(json_agg(t), '[]'::json) into v
        from (select c.*, (select row_to_json(p) from public.character_presets p where p.id = c.preset_id) as character_presets
                from public.member_character_assignments c where c.user_id = p_uid and c.is_active) t;
    when '@level_videos' then
      select coalesce(json_agg(t), '[]'::json) into v
        from (select m.id, m.title, m.description, m.key_point_1, m.key_point_2, m.key_point_3, m.sort_order,
                     (select coalesce(json_agg(x), '[]'::json)
                        from (select mv.video_url, mv.poster_url, mv.label, mv.sort_order, mv.created_at
                                from public.mission_videos mv where mv.mission_id = m.id) x) as mission_videos,
                     json_build_object('rank_name', l.rank_name, 'level_number', l.level_number) as levels
                from public.missions m
                join public.levels l on l.id = m.level_id
               where m.is_active and m.category <> 'warmup'
                 and l.rank_name = (a->>'rank')::public.rank_name and l.level_number = (a->>'level')::int
               order by m.sort_order) t;
    when '@levels' then select coalesce(json_agg(t), '[]'::json) into v from (select * from public.levels l order by l.display_order) t;
    when '@branches' then select coalesce(json_agg(t), '[]'::json) into v from (select * from public.branches b order by b.name) t;
    when '@survey_links' then
      select coalesce(json_agg(t), '[]'::json) into v
        from (select b.branch_name, b.feedback_slug, b.survey_slug from public.branch_survey_links b where b.branch_name = a->>'branch') t;
    when '@mileage_rules' then
      select coalesce(json_agg(t), '[]'::json) into v from (select s.value from public.app_settings s where s.key = 'mileage_rules') t;
    when '@world_why' then select coalesce(json_agg(t), '[]'::json) into v from (select w.why from public.world_me w) t;
    -- 함수
    when 'affirm_state' then v := to_json(public.affirm_state());
    when 'dm_summary' then v := to_json(public.dm_summary());
    when 'get_attendance_history' then v := to_json(public.get_attendance_history(p_user_id => (a->>'p_user_id')::uuid));
    when 'get_community_home_strip' then v := to_json(public.get_community_home_strip(p_since => (a->>'p_since')::timestamptz));
    when 'get_division_ranking' then v := public._app_shared_rank(p_fn, a->>'_branch_name', (a->>'_limit')::int);
    when 'get_hall_of_fame' then select coalesce(json_agg(t), '[]'::json) into v from (select * from public.get_hall_of_fame(_limit => (a->>'_limit')::int) limit 1000) t;
    when 'get_level_cycle_progress' then v := to_json(public.get_level_cycle_progress());
    when 'get_levelup_rules' then v := to_json(public.get_levelup_rules());
    when 'get_member_license' then v := to_json(public.get_member_license(p_user => (a->>'p_user')::uuid));
    when 'get_member_medals' then select coalesce(json_agg(t), '[]'::json) into v from (select * from public.get_member_medals() limit 1000) t;
    when 'get_my_attendance_stats' then v := to_json(public.get_my_attendance_stats());
    when 'get_my_avatar_reward' then v := to_json(public.get_my_avatar_reward());
    when 'get_my_body_info' then v := to_json(public.get_my_body_info());
    when 'get_my_card_deco' then v := to_json(public.get_my_card_deco());
    when 'get_my_cornerman_status' then v := to_json(public.get_my_cornerman_status());
    when 'get_my_fitness_extra' then v := to_json(public.get_my_fitness_extra());
    when 'get_my_growth' then v := to_json(public.get_my_growth(p_from => (a->>'p_from')::date, p_to => (a->>'p_to')::date));
    when 'get_my_handwrap_practice' then v := to_json(public.get_my_handwrap_practice());
    when 'get_my_marketing_consent' then v := to_json(public.get_my_marketing_consent());
    when 'get_my_menu_layout' then v := to_json(public.get_my_menu_layout());
    when 'get_my_motivation' then v := to_json(public.get_my_motivation());
    when 'get_my_push_reward' then v := to_json(public.get_my_push_reward());
    when 'get_my_review_missions' then v := to_json(public.get_my_review_missions());
    when 'get_my_survey_rewards' then v := to_json(public.get_my_survey_rewards());
    when 'get_my_workout_fix' then v := to_json(public.get_my_workout_fix());
    when 'get_my_workout_today' then v := to_json(public.get_my_workout_today());
    when 'get_today_birthdays' then v := to_json(public.get_today_birthdays());
    when 'goods_campaign_info' then v := to_json(public.goods_campaign_info(p_slug => a->>'p_slug'));
    when 'market_on' then v := to_json(public.market_on());
    when 'member_guide_status' then v := to_json(public.member_guide_status(p_guide => a->>'p_guide'));
    when 'my_guardian_state' then v := to_json(public.my_guardian_state());
    when 'season_pass_state' then v := to_json(public.season_pass_state());
    when 'sparvid_rec_on' then v := to_json(public.sparvid_rec_on());
    when 'sparvid_ring_ready' then v := to_json(public.sparvid_ring_ready());
    when 'team153_me' then v := to_json(public.team153_me(p_event => a->>'p_event'));
    when 'get_153_records' then v := to_json(public.get_153_records());
    when 'get_boss_conquerors' then v := public._app_shared_rank(p_fn, a->>'_branch_name', (a->>'_limit')::int);
    when 'get_lesson_today' then v := to_json(public.get_lesson_today());
    when 'get_monthly_risers_v2' then v := public._app_shared_rank(p_fn, a->>'_branch_name', (a->>'_limit')::int);
    when 'get_my_ranking_positions' then v := to_json(public.get_my_ranking_positions());
    when 'get_my_received_153' then v := to_json(public.get_my_received_153(p_days => (a->>'p_days')::int));
    when 'get_partner_calls_v2' then v := to_json(public.get_partner_calls_v2());
    when 'get_streak_ranking' then v := public._app_shared_rank(p_fn, a->>'_branch_name', (a->>'_limit')::int);
    when 'get_title_match_state' then v := to_json(public.get_title_match_state());
    when 'get_weekly_activity_ranking' then v := public._app_shared_rank(p_fn, a->>'_branch_name', (a->>'_limit')::int);
    when 'get_working_out_now' then v := to_json(public.get_working_out_now(p_branch => a->>'p_branch'));
    when 'my_classes' then v := to_json(public.my_classes());
    when 'sparvid_my_videos_v2' then v := to_json(public.sparvid_my_videos_v2(_limit => (a->>'_limit')::int));
    when 'sparvid_self_status' then v := to_json(public.sparvid_self_status());
    when 'sparvid_shared_videos_v2' then v := to_json(public.sparvid_shared_videos_v2(_limit => (a->>'_limit')::int));
    when 'team153_journey_me' then v := to_json(public.team153_journey_me(p_event => a->>'p_event'));
    when 'team153_meet_list' then v := to_json(public.team153_meet_list(p_event => a->>'p_event'));
    when 'team153_roster' then v := to_json(public.team153_roster(p_event => a->>'p_event'));
    when 'training_card_popular' then v := to_json(public.training_card_popular());
    when 'training_shelf_layout' then v := to_json(public.training_shelf_layout());
    else raise exception '묶을 수 없는 함수예요: %', p_fn using errcode = '42883';
  end case;
  return v;
end;
$function$;

-- 번호표 — 다음 사람이 올 시각 한 줄. 서버가 갑자기 꺼지면 비어도 되는 자료라 기록(WAL)을 남기지 않는 표
create unlogged table if not exists public._app_batch_line (
  id smallint primary key check (id = 1),
  next_at timestamptz not null
);
alter table public._app_batch_line enable row level security;
revoke all on table public._app_batch_line from public, anon, authenticated;

-- 문 앞: -1 = 꺼짐 · 0 = 모두 하기 · 1 = 바쁨(급한 칸만 하기). 급하지 않은 칸이 있을 때만 자리를 본다
create or replace function public._app_batch_gate(p_may_wait boolean)
returns int
language plpgsql
volatile
security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  if (select s.value->>'mode' from public.app_settings s where s.key = 'app_batch') = 'off' then return -1; end if;
  if not p_may_wait then return 0; end if;
  for i in 1 .. 4 loop
    if pg_try_advisory_xact_lock(153012, i) then return 0; end if; -- 묶음이 끝나면 저절로 비는 자리
  end loop;
  return 1;
end;
$function$;

-- 번호표 뽑기 — 몇 ms 뒤에 다시 오면 되나(16ms 에 한 사람 · 길어도 60초). 줄을 오래 붙잡지 않게 묶음의 맨 마지막에 부른다
create or replace function public._app_batch_ticket()
returns int
language plpgsql
volatile
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_now timestamptz := clock_timestamp();
  v timestamptz;
begin
  insert into public._app_batch_line as l (id, next_at) values (1, v_now + interval '16 milliseconds')
  on conflict (id) do update set next_at = least(greatest(l.next_at, v_now) + interval '16 milliseconds', v_now + interval '60 seconds')
  returning l.next_at into v;
  return greatest(40, ceil(extract(epoch from v - v_now) * 1000))::int;
end;
$function$;

create or replace function public.app_batch(p_calls jsonb)
returns json
language plpgsql
volatile
security invoker
set search_path to 'public', 'pg_temp'
as $function$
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
      end;
    end loop;
  end if;

  -- 묶으면 기록에 함수 이름이 안 보인다 → 오래 걸린 묶음만 이름을 남긴다(값은 남기지 않는다)
  if clock_timestamp() - v_t0 > interval '700 milliseconds' then
    raise log 'app_batch slow % ms: %', round(extract(epoch from clock_timestamp() - v_t0) * 1000),
      (select string_agg(x.value->>'fn', ',') from jsonb_array_elements(p_calls) x);
  end if;
  if v_gate = 1 then
    return json_build_object('r', array_to_json(v_r), 'e', v_e, 'skip', array_to_json(v_skip), 'later', public._app_batch_ticket());
  end if;
  return json_build_object('r', array_to_json(v_r), 'e', v_e);
end;
$function$;

revoke all on function public._app_batch_one(text, jsonb, uuid) from public, anon;
revoke all on function public._app_batch_gate(boolean) from public, anon;
revoke all on function public._app_batch_ticket() from public, anon;
revoke all on function public.app_batch(jsonb) from public, anon;
grant execute on function public._app_batch_one(text, jsonb, uuid) to authenticated, service_role;
grant execute on function public._app_batch_gate(boolean) to authenticated, service_role;
grant execute on function public._app_batch_ticket() to authenticated, service_role;
grant execute on function public.app_batch(jsonb) to authenticated, service_role;

-- 켠 채로 — 이 함수를 부르는 앱은 새 판뿐이다. 12/11 의 rpc_batch(꺼짐)는 아무도 부르지 않아 그대로 둔다
insert into public.app_settings (key, value) values ('app_batch', '{"mode":"all"}'::jsonb)
on conflict (key) do nothing;

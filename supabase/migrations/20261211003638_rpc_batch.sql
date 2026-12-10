-- DB 5단계 ③ (2026-12-11 · 문서 85) — 앱 첫 화면 요청 묶기: rpc_batch
--
-- 왜: 회원이 앱을 열면 요청 32개(최대 66개)가 같은 1초에 나가 앱 서버 연결 묶음(10개)이 차고 줄을 섰다
--   (가장 늦은 요청 중간값 0.58초 · 느린 10% 2.3초). 홈 함수들은 데운 연결에선 0.4~8ms 로 가볍지만,
--   새로 열린 연결에선 함수마다 15~110ms 가 더 든다 — 여러 연결로 흩어질수록 그 값을 여러 번 낸다.
-- 무엇: 앱(src/lib/rpcBatch.ts)이 20ms 안에 함께 나간 '회원 본인 읽기' RPC 를 5개씩 이 함수 하나로 보낸다.
--   함수마다 그 회원 권한(SECURITY INVOKER)으로 그대로 부르고, 결과 · 오류를 PostgREST 모양으로 돌려준다.
--   허용 목록 밖 · 글쓰기 함수는 묶지 않는다(record_attendance · claim_invite_reward_v2 · team153_me 등).
-- 스위치: app_settings.rpc_batch.mode — off | super_admin(대표님 계정만 · 처음) | staff | all.
--   꺼져 있거나 대상이 아니면 오류 PT503 → 앱은 이 세션 동안 묶기를 끄고 원래 요청을 하나씩 보낸다.
-- 같은 결과: 집합을 돌려주는 함수는 PostgREST max-rows 와 같은 1,000행까지. 오류는 sqlstate · message · detail · hint.
-- 되돌리기: update public.app_settings set value = '{"mode":"off"}' where key = 'rpc_batch';  (앱은 곧바로 하나씩)
-- 허용 목록을 바꾸면 src/lib/rpcBatch.ts 의 BATCHABLE_RPCS 도 같이 바꾼다(시험 src/lib/rpcBatch.test.ts 가 맞춰 본다).

create or replace function public.rpc_batch(p_calls jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_allow constant text[] := array[
    'affirm_state', 'dm_summary', 'get_attendance_history', 'get_community_home_strip',
    'get_division_ranking', 'get_hall_of_fame', 'get_level_cycle_progress', 'get_levelup_rules',
    'get_member_license', 'get_member_medals', 'get_my_attendance_stats', 'get_my_avatar_reward',
    'get_my_body_info', 'get_my_card_deco', 'get_my_cornerman_status', 'get_my_fitness_extra',
    'get_my_growth', 'get_my_handwrap_practice', 'get_my_push_reward', 'get_my_review_missions',
    'get_my_survey_rewards', 'get_my_workout_fix', 'get_my_workout_today', 'get_today_birthdays',
    'goods_campaign_info', 'goods_my_page', 'member_guide_status', 'my_guardian_state',
    'season_pass_state', 'sparvid_rec_on'
  ];
  v_uid uuid := auth.uid();
  v_mode text := coalesce((select s.value->>'mode' from public.app_settings s where s.key = 'rpc_batch'), 'off');
  c jsonb;
  v_fn text;
  v_args jsonb;
  v_an text;
  v_i int;
  v_parts text[];
  v_sql text;
  v_res jsonb;
  v_setof boolean;
  v_names text[];
  v_types oid[];
  v_nargs int;
  v_state text;
  v_msg text;
  v_detail text;
  v_hint text;
  v_out jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  if v_mode = 'all' then
    null;
  elsif v_mode = 'staff' and exists (
      select 1 from public.user_roles ur
       where ur.user_id = v_uid and ur.role in ('super_admin', 'admin', 'branch_manager', 'coach')) then
    null;
  elsif v_mode = 'super_admin' and public.has_role(v_uid, 'super_admin') then
    null;
  else
    raise exception '요청 묶기가 꺼져 있어요' using errcode = 'PT503';
  end if;
  if jsonb_typeof(p_calls) is distinct from 'array' or jsonb_array_length(p_calls) > 8 then
    raise exception '묶음은 8개까지예요' using errcode = '22023';
  end if;

  for c in select value from jsonb_array_elements(p_calls) loop
    v_fn := c->>'fn';
    v_args := coalesce(c->'args', '{}'::jsonb);
    begin
      if v_fn is null or not (v_fn = any (v_allow)) then
        raise exception '묶을 수 없는 함수예요: %', v_fn using errcode = '42883';
      end if;
      if jsonb_typeof(v_args) is distinct from 'object' then
        raise exception '인자는 객체여야 해요' using errcode = '22023';
      end if;
      select p.proretset, p.proargnames, p.pronargs,
             (select array_agg(t.oid_ order by t.ord) from unnest(p.proargtypes) with ordinality as t(oid_, ord))
        into v_setof, v_names, v_nargs, v_types
        from pg_proc p
       where p.pronamespace = 'public'::regnamespace and p.proname = v_fn;
      v_parts := '{}';
      for v_an in select jsonb_object_keys(v_args) loop
        v_i := array_position(v_names, v_an);
        if v_i is null or v_i > v_nargs then
          raise exception '모르는 인자예요: %', v_an using errcode = '42883';
        end if;
        v_parts := v_parts || format('%I => %s::%s', v_an,
          case jsonb_typeof(v_args->v_an)
            when 'null' then 'null'
            when 'string' then quote_literal(v_args->>v_an)
            else quote_literal((v_args->v_an)::text)
          end,
          format_type(v_types[v_i], null));
      end loop;
      if v_setof then
        v_sql := format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from (select * from public.%I(%s) limit 1000) t',
                        v_fn, array_to_string(v_parts, ', '));
      else
        v_sql := format('select to_jsonb(public.%I(%s))', v_fn, array_to_string(v_parts, ', '));
      end if;
      execute v_sql into v_res;
      v_out := v_out || jsonb_build_array(jsonb_build_object('ok', true, 'data', v_res));
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text,
                              v_detail = pg_exception_detail, v_hint = pg_exception_hint;
      v_out := v_out || jsonb_build_array(jsonb_build_object(
        'ok', false, 'code', v_state, 'message', v_msg,
        'details', nullif(v_detail, ''), 'hint', nullif(v_hint, '')));
    end;
  end loop;
  return v_out;
end;
$function$;

revoke all on function public.rpc_batch(jsonb) from public, anon;
grant execute on function public.rpc_batch(jsonb) to authenticated, service_role;

-- 처음엔 대표님 계정(super_admin)만 — 로그로 확인한 뒤 staff → all
insert into public.app_settings (key, value)
values ('rpc_batch', '{"mode":"super_admin"}'::jsonb)
on conflict (key) do nothing;

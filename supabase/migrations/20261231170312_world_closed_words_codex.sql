-- Applied via Supabase MCP on 2027-01-01 KST; filename uses the server-assigned UTC migration version.
-- Original reviewed patch: 153-world/db/20261231102816_world_closed_words.sql
-- 153 웰니스 월드 최고성능 검수에서 고친 것 둘째 (2026-12-31 대표님 「최고성능 검수하자」)
--   1) 앱 달력에 휴무로 적은 날은 world_gym 이 closed 를 알려 준다(닫힌 날에도 「○시가 가장 붐벼요」 하고 갈 시간을 받던 것)
--   2) 멀쩡한 말이 욕으로 걸리던 것(「9시발 KTX」 「달걀 3개 세끼로」 「민수씨팔굽혀펴기」 「가야지 랄라」)과 붙여 두 번 쓴 말이 빠져나가던 것.
--      화면(js/flows.js) · 접속 서버(server/src/index.js)와 글자까지 같은 규칙이다
--   3) 오래된 기록 지우기를 주 1회 → 날마다(안내한 90일을 넘기지 않게)
--   4) 쓰지 않는 순번 권한 거두기(표 권한이 없어 해는 없었다)
--   두 함수 모두 지금 운영 정의 위에서 고친 전문이다(world_gym 은 20261230183112 판 — 지도진 · 체험용 계정을 빼고 120분으로 세는 것). create or replace 라 권한은 그대로 남는다. 표와 자료는 건드리지 않는다.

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
    -- 앱 달력에 휴무로 적은 날: 화면이 붐비는 시간과 「갈 시간」을 묻지 않는다
    'closed', public._cal_closed_on(v_b, v_today),
    'at', to_char(v_now, 'HH24:MI'),
    'hour', extract(hour from v_now)::int,
    -- 오늘 들어온 지 120분이 안 됐고 나갔다는 기록이 없는 회원(지도진 · 체험용 계정 빼기)
    'now', (select count(distinct a.user_id) from public.attendance_logs a join public.profiles p on p.user_id = a.user_id
             where a.branch_name = v_b and not coalesce(a.is_duplicate, false)
               and not coalesce(p.is_staff, false) and not coalesce(p.is_test_account, false)
               and a.checked_in_at >= greatest(v_from, now() - interval '120 minutes') and (a.ended_at is null or a.ended_at > now())),
    'today', (select count(distinct a.user_id) from public.attendance_logs a join public.profiles p on p.user_id = a.user_id
               where a.branch_name = v_b and not coalesce(a.is_duplicate, false)
                 and not coalesce(p.is_staff, false) and not coalesce(p.is_test_account, false) and a.checked_in_at >= v_from),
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

create or replace function world.bad_word(t text)
 returns boolean language sql immutable set search_path to ''
as $function$
  select coalesce(
      t ~ '(^|[.,!?~ㅋㅎ]\s*|(?:^|\s)(?:아|야|이런|에이|진짜|걍|개|와)\s*)([시씨]\s+발)(?!\s*(?:목|바닥|가락|걸음|등|끝|차|놀림|자국|뒤꿈치|점|역|택시|표|달|전|견|생|레|라|력|음|볼|사이즈|이\s|을|은|도|부터|굽|뚝|꿈))'
      or t ~ '(^|[^가-힣\d]|아|야|개|이런|진짜|에이)([시씌쉬][이1ㅣ.~·*_-]{0,3}[발빨팔])(?!\s*(?:목|바닥|가락|걸음|등|끝|차|놀림|자국|뒤꿈치|점|역|택시|표|달|전|견|생|레|라|력|음|볼|사이즈|이\s|을|은|도|부터|굽|뚝|꿈))'
      or t ~ '씨[이1ㅣ.~·*_-]{0,3}[발빨팔](?!\s*(?:목|바닥|가락|걸음|등|끝|차|놀림|자국|뒤꿈치|점|역|택시|표|달|전|견|생|레|라|력|음|볼|사이즈|이\s|을|은|도|부터|굽|뚝|꿈))'
      or t ~ 'tlqkf|ㅈㄴ|ㄱ\s?ㅅ\s?ㄲ|ㅅ\s?ㅂ|ㅆ\s?ㅂ|ㅄ|ㅂ\s?ㅅ|ㅈ\s?ㄹ|좆|좃|존[\d.,_~*·-]{0,2}나|지[\s\d.,_~*·-]{0,2}랄(?!랄|라)|지\s?ㄹ|[병븅][\d.,_~*·/|-]{0,2}신(?!고|경|체|청|규|속|용|장|약|년에|년생)|썅|쌍[년놈](?!도)|느금|니\s?애[미비]|엠창|창녀|섹스|야동(?!\s?(?:초|중|고|면|리|동))'
      or t ~ '졸라(?=\s+[가-힣])(?!\s*(?:매|맸|대|보|봤|봐|달))'
      or t ~ '개(?:[\s\d.,_~*·-]*(?:새[\s\d.,_~*·-]*끼|색기|색히|섹히|쌔끼|쉐이|쉐끼)|세끼)(?!\s*(?:를|가|들|도)?\s*(?:낳|태어|귀여|분양|키우|데려|젖))|미친\s*(?:놈|년|새끼)'
      or t ~ '(^|[^가-힣])(?:이|저|그)\s*(?:새끼|쉐끼|쉑끼)야?(?!\s*(?:강아지|고양이|손가락|발가락))'
      or t ~ '(^|[!?.,~ㅋㅎ]\s*|너|좀|그냥|당장|빨리|제발|야|걍|이제)(\s*)꺼\s*져(?=라|버려|\s*이\s*(?:놈|자식)|\s*꺼\s*져|[\s!.~ㅋㅗ]*$)'
      or t ~ '(^|[!?.,~ㅋㅎ]\s*|너|좀|그냥|입|야|걍)(\s*)닥[\s\d.,_~*·-]{0,2}(?:쳐(?=라|\s*좀|\s*닥|[\s!.~ㅋㅗ]*$)|치(?=고|라|시))'
      or t ~ '죽\s*어\s*라(?=[\s!.~ㅋㅗ]*$)|나가\s*죽어'
      or t ~* 'fuck|shit|bitch|pussy|asshole|nigg', false)
$function$;

select cron.alter_job(job_id := j.jobid, schedule := '23 19 * * *') from cron.job j where j.jobname = 'world_cleanup';

revoke all on sequence public.world_consents_id_seq, public.world_notes_id_seq, public.world_reports_id_seq from anon, authenticated;


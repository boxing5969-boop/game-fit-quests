-- 153 웰니스 월드: 회원에게 문을 열기 전에 고칠 서버 규칙 (2026-12-30 정밀 검수 · 대표님 17:57 「추천대로 하자」)
--   있던 표와 정책은 그대로 둔다. 함수를 고치고, 내 정보 보기(world_me)에 칸 하나(quiet)를 더하고, 정기 청소에 한 줄을 더한다.
--   되돌리려면: 20261229204512_world_members.sql · 20261230114252_world_gym_now.sql 의 정의로 다시 만든다(quiet 칸은 남아도 된다).

set local lock_timeout = '4s';

-- 1) 아직 본인이 넘겨받지 않은 계정(must_change_credentials)은 문에서 돌려보낸다(까닭 first · 화면 글은 js/live.js WHY.first).
--    지금은 이런 계정으로 로그인할 길이 없다(비밀번호가 무작위) — 나중에 길이 생겨도 새지 않게 두 겹으로 막는다.
create or replace function world.why_of(u uuid)
 returns text language sql stable security definer set search_path to ''
as $function$
  select case
    when u is null then 'login'
    when world.rank_of(u) = 'hq' and not coalesce(p.must_change_credentials, false) then null
    when exists (select 1 from public.world_people w where w.user_id = u and w.stop_until > now()) then 'stopped'
    when c.open_to = 'hq' then 'closed'
    when p.user_id is null or not coalesce(p.is_approved, false) or p.merged_into is not null then 'approve'
    when coalesce(p.must_change_credentials, false) then 'first'
    when c.open_to <> 'all' and not (coalesce(p.branch_name, '') = any (c.branches)) then 'branch'
    when world.rank_of(u) = 'staff' then null
    when c.open_to = 'staff' then 'closed'
    when c.need_pass and coalesce(p.membership_end, date '1900-01-01') < (now() at time zone 'Asia/Seoul')::date then 'pass'
    else null end
  from public.world_config c left join public.profiles p on p.user_id = u
$function$;

-- 2) 다른 회원에게 보이는 이름: 실명은 보이지 않는다.
--    · 닉네임이 없거나, 실명을 그대로 넣어 둔 닉네임이면(계정을 만들 때 저절로 들어간다) 성만 「김○○」
--    · 만 19세가 안 됐거나 나이를 모르면 닉네임에 이름(성을 뺀 이름만이라도)이 들어 있어도 성만
--    · 지도진은 닉네임이나 이름 그대로
create or replace function world.nick_of(u uuid)
 returns text language sql stable security definer set search_path to ''
as $function$
  select left(case
    when q.nick <> '' and q.nick !~ '[0-9]{7,}' and (q.staff or q.name = '' or case
           when q.adult then q.nick <> q.name
           else position(q.name in q.nick) = 0 and (char_length(q.name) < 3 or position(right(q.name, -1) in q.nick) = 0) end) then q.raw
    when q.name = '' then '복서'
    when q.staff then q.name
    else left(q.name, 1) || '○○' end, 12)
  from (select btrim(coalesce(p.nickname, '')) as raw,
               replace(btrim(coalesce(p.nickname, '')), ' ', '') as nick,
               replace(btrim(coalesce(p.name, '')), ' ', '') as name,
               world.rank_of(p.user_id) <> 'member' as staff,
               coalesce(world.age_of(p.birth_date), 0) >= 19 as adult
          from public.profiles p where p.user_id = u) q
$function$;

-- 운영진만 보는 이름: 성만 보이는 회원도 누구인지 알 수 있게 실명을 붙인다(멈춘 회원 목록 · 신고)
create or replace function world.full_of(u uuid)
 returns text language sql stable security definer set search_path to ''
as $function$
  select q.n || case when q.r <> '' and replace(q.n, ' ', '') <> replace(q.r, ' ', '') then ' (' || left(q.r, 12) || ')' else '' end
  from (select coalesce(world.nick_of(p.user_id), '') as n, btrim(coalesce(p.name, '')) as r from public.profiles p where p.user_id = u) q
$function$;
create or replace function world.staff_nick(u uuid)
 returns text language sql stable security definer set search_path to ''
as $function$ select case when world.is_staff() then world.full_of(u) end $function$;

-- 3) 고른 말만 보낼 수 있는 회원: 만 14세가 안 됐거나 나이를 모르는 회원(지도진은 아님)
create or replace function world.quiet_of(u uuid)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select world.rank_of(u) = 'member'
     and coalesce((select world.age_of(p.birth_date) from public.profiles p where p.user_id = u), 0) < 14
$function$;
create or replace function world.my_quiet()
 returns boolean language sql stable security definer set search_path to ''
as $function$ select coalesce(world.quiet_of(auth.uid()), true) $function$;

create or replace view public.world_me with (security_invoker = true) as
  select w.pid,
         world.my_nick() as nick,
         nullif(btrim(replace(coalesce(p.branch_name, ''), '153복싱짐', '')), '') as branch,
         world.my_rank() as rank,
         case when world.is_staff() then p.staff_title end as title,
         world.why() as why,
         coalesce(world.age_of(p.birth_date) < 14, false) as kid,
         world.age_of(p.birth_date) as age,
         extract(year from world.birth_of(p.birth_date))::int as birth_year,
         p.gender as sex,
         c.open_to, c.notice,
         world.my_quiet() as quiet
  from public.profiles p
  cross join public.world_config c
  left join public.world_people w on w.user_id = p.user_id
  where p.user_id = (select auth.uid());

-- 4) 쓸 수 없는 말: 띄어 쓴 말을 붙여서 보지 않는다(「다시 발부터」 「역시 발이」 「이야 동작」이 막히던 것). 화면(js/flows.js) · 접속 서버와 같은 규칙
create or replace function world.bad_word(t text)
 returns boolean language sql immutable set search_path to ''
as $function$
  select coalesce(
      t ~ '(^|[.,!?~ㅋㅎ]\s*|(?:^|\s)(?:아|야|이런|에이|진짜|걍|개|와)\s*)([시씨]\s+발)(?!\s*(?:목|바닥|가락|걸음|등|끝|차|놀림|자국|뒤꿈치|점|역|택시|표|달|전|견|생|레|라|력|음|볼|사이즈|이\s|을|은|도|부터))'
      or t ~ '(^|[^가-힣]|아|야|개|이런|진짜|에이)([시씌쉬][이1ㅣ.~·*_-]{0,3}[발빨팔])(?!\s*(?:목|바닥|가락|걸음|등|끝|차|놀림|자국|뒤꿈치|점|역|택시|표|달|전|견|생|레|라|력|음|볼|사이즈|이\s|을|은|도|부터))'
      or t ~ '씨[이1ㅣ.~·*_-]{0,3}[발빨팔](?!\s*(?:목|바닥|가락|걸음|등|끝|차|놀림|자국|뒤꿈치|점|역|택시|표|달|전|견|생|레|라|력|음|볼|사이즈|이\s|을|은|도|부터))'
      or t ~ 'tlqkf|ㅈㄴ|ㄱ\s?ㅅ\s?ㄲ|ㅅ\s?ㅂ|ㅆ\s?ㅂ|ㅄ|ㅂ\s?ㅅ|ㅈ\s?ㄹ|좆|좃|존[\d.,_~*·-]{0,2}나|지[\s\d.,_~*·-]{0,2}랄(?!랄)|지\s?ㄹ|[병븅][\d.,_~*·/|-]{0,2}신(?!고|경|체|청|규|속|용|장|약|년에|년생)|썅|쌍[년놈](?!도)|느금|니\s?애[미비]|엠창|창녀|섹스|야동(?!\s?(?:초|중|고|면|리|동))'
      or t ~ '졸라(?=\s+[가-힣])(?!\s*(?:매|맸|대|보|봤|봐|달))'
      or t ~ '개[\s\d.,_~*·-]*(?:새[\s\d.,_~*·-]*끼|색기|색히|섹히|세끼|쌔끼|쉐이|쉐끼)(?!\s*(?:를|가|들|도)?\s*(?:낳|태어|귀여|분양|키우|데려|젖))|미친\s*(?:놈|년|새끼)'
      or t ~ '(^|[^가-힣])(?:이|저|그)\s*(?:새끼|쉐끼|쉑끼)야?(?!\s*(?:강아지|고양이|손가락|발가락))'
      or t ~ '(^|[!?.,~ㅋㅎ]\s*|너|좀|그냥|당장|빨리|제발|야|걍|이제)(\s*)꺼\s*져(?=라|버려|\s*이\s*(?:놈|자식)|[\s!.~ㅋㅗ]*$)'
      or t ~ '(^|[!?.,~ㅋㅎ]\s*|너|좀|그냥|입|야|걍)(\s*)닥[\s\d.,_~*·-]{0,2}(?:쳐(?=라|\s*좀|[\s!.~ㅋㅗ]*$)|치(?=고|라|시))'
      or t ~ '죽\s*어\s*라(?=[\s!.~ㅋㅗ]*$)|나가\s*죽어'
      or t ~* 'fuck|shit|bitch|pussy|asshole|nigg', false)
$function$;

-- 전화번호 · 메일 · 주소 · 아이디(화면의 HIDE 와 같은 규칙)
create or replace function world.bad_link(t text)
 returns boolean language sql immutable set search_path to ''
as $function$
  select coalesce(
      t ~ '(^|[^\d가-힣a-zA-Z]|[가-힣]\s|번호|전화|연락처|폰)((?:\+|00)?82[\s\-./·_,()ㅡ—–~에]*0?|[0oO공영ㅇ⓪][\s\-./·_,()ㅡ—–~에]*)[1일①][\s\-./·_,()ㅡ—–~에]*[016789공영ㅇoO육륙칠팔구⓪①⑥⑦⑧⑨](?:[\s\-./·_,()ㅡ—–~에]*[\doO공영ㅇ일이삼사오육륙칠팔구⓪①②③④⑤⑥⑦⑧⑨]){7,8}(?!\d)'
      or t ~ '(^|[^\d])0\d{1,2}[\s\-.)ㅡ—–]+\d{3,4}[\s\-.ㅡ—–]+\d{4}(?!\d)'
      or t ~ '(^|[^\d])0\s*1\s*[016789]\s*에\s*\d{3,4}\s*에\s*\d{4}(?!\d)'
      or t ~* '[\w.+-]+\s*@\s*[\w-]+\s*\.\s*[\w.]+|[\w.+-]+\s*(?:@|골뱅이)\s*(?:naver|gmail|daum|hanmail|kakao|nate|icloud|outlook|네이버|지메일|다음|한메일)[\w.]*'
      or t ~* '[\w.+-]+\s*[([]\s*at\s*[)\]]\s*[\w-]+(?:\s*[([]?\s*(?:dot|점)\s*[)\]]?\s*[\w-]+)*'
      or t ~ '\d{1,4}\s*동\s*\d{2,4}\s*호(?!\s*(?:실|선|점))'
      or t ~* '(?:https?://|www\.)\S+|(?!v?\d+\.)[a-z0-9][a-z0-9-]*\s*(?:\.|점\s*)(?:com|net|org|kr|me|ly|gg|io|co|page|link|site|xyz|app|dev|shop|tv)(?![a-z0-9])(?:/\S*)?'
      or t ~* '((?:^|[^가-힣])아\s*이\s*디)(\s*(?:은|는|이|:)?\s*)@?[a-z0-9][a-z0-9._-]{3,}'
      or t ~* '((?:^|[^a-z])id)(\s*(?:은|는|이|:)\s*)@?[a-z0-9][a-z0-9._-]{3,}'
      or t ~* '(카카오톡|카\s*톡|ㅋㅌ|카카오|kakao(?:talk)?(?![a-z])|인스타그램|인스타|insta(?:gram)?(?![a-z])|텔레그램|텔레|디스코드|디엠|(?:^|[^a-z])dm(?![a-z]))(\s*(?:친추|추가|아\s*이?\s*디)?\s*(?:은|는|이|:)?\s*)@?(?=[a-z0-9._-]*[a-z])[a-z0-9][a-z0-9._-]{3,}'
      or t ~* '(^|[^가-힣])(라인\s*(?:친추|추가|아\s*이?\s*디)?\s*(?:은|는|이|:)?\s*)@?(?=[a-z0-9._-]*[a-z])[a-z0-9][a-z0-9._-]{3,}'
      or t ~* '(^|\s)@[a-z0-9][a-z0-9._-]{2,}'
      or t ~ '오픈\s*채팅(?:방)?', false)
$function$;

-- 5) 쪽지: 고른 말만 쓰는 회원 · 번호와 주소 거르개를 화면과 같게
create or replace function world.note_fill()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  new.user_id := auth.uid();
  new.body := btrim(regexp_replace(new.body, '[[:cntrl:]\s]+', ' ', 'g'));
  if new.body = '' then raise exception '빈 쪽지예요' using errcode = '22023'; end if;
  if coalesce(world.quiet_of(new.user_id), true) and new.body <> all (array['오늘도 해냈어요', '다들 응원해요', '땀 흘리니 개운해요', '내일 또 올게요', '원투가 재밌어요']) then
    raise exception '지금은 고른 말만 붙일 수 있어요' using errcode = '22023';
  end if;
  if world.bad_word(new.body) then raise exception '다른 회원님도 보는 곳이라 쓸 수 없는 말이 있어요' using errcode = '22023'; end if;
  if world.bad_link(new.body) then
    raise exception '전화번호나 주소, 아이디는 붙일 수 없어요' using errcode = '22023';
  end if;
  if (select count(*) from public.world_notes n where n.user_id = new.user_id and n.at > now() - interval '1 day') >= 5 then
    raise exception '쪽지는 하루에 다섯 장까지 붙일 수 있어요' using errcode = '22023';
  end if;
  select w.pid into new.pid from public.world_people w where w.user_id = new.user_id;
  if new.pid is null then raise exception '월드에 먼저 들어와 주세요' using errcode = '42501'; end if;
  new.nick := world.nick_of(new.user_id);
  new.hidden := false;
  new.at := now();
  return new;
end $function$;

-- 신고: 대표님만 보는 칸이라 실명을 함께 남긴다
create or replace function world.report_fill()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  new.user_id := auth.uid();
  new.status := 'open';
  new.at := now();
  select w.user_id into new.target from public.world_people w where w.pid = new.pid;
  if new.target is null or new.target = new.user_id then raise exception '신고할 회원을 찾지 못했어요' using errcode = '22023'; end if;
  new.target_nick := coalesce(world.full_of(new.target), '');
  if (select count(*) from public.world_reports r where r.user_id = new.user_id and r.at > now() - interval '1 day') >= 10 then
    raise exception '신고는 하루에 열 번까지 할 수 있어요' using errcode = '22023';
  end if;
  return new;
end $function$;

-- 6) 건강 기록 지키기: 지우기만 하는 고침(동의를 거둘 때)은 나이와 상관없이 된다
create or replace function world.health_guard()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  if tg_op = 'UPDATE' and (new.body is null or new.body is not distinct from old.body) and (new.mind is null or new.mind is not distinct from old.mind) then
    new.updated_at := now();
    return new;
  end if;
  -- 나이를 모르면(생년월일이 비었거나 못 읽음) 저장하지 않는다
  if (new.body is not null or new.mind is not null)
     and coalesce((select world.age_of(p.birth_date) from public.profiles p where p.user_id = new.user_id), 0) < 14 then
    raise exception '건강 정보는 만 14세부터 저장할 수 있어요' using errcode = '42501';
  end if;
  if new.body is not null and not world.agreed(new.user_id, 'health') then
    raise exception '몸 정보 저장에 동의해야 저장할 수 있어요' using errcode = '42501';
  end if;
  if new.mind is not null and not world.agreed(new.user_id, 'mind') then
    raise exception '마음 기록 저장에 동의해야 저장할 수 있어요' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end $function$;

-- 7) 「지금 N명」: 마이복서153 「지금 운동 중」 · 체육관 TV와 같은 기준(오늘 들어온 지 120분 안 · 지도진과 체험용 계정 빼기)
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

-- 8) 권한: 새 함수도 처음 것과 같게(밖에서 못 부르고, 내 것을 묻는 함수만 회원에게)
revoke all on function world.full_of(uuid), world.quiet_of(uuid), world.my_quiet(), world.bad_link(text) from public, anon, authenticated;
grant execute on function world.my_quiet() to authenticated;
grant execute on function world.full_of(uuid), world.quiet_of(uuid), world.my_quiet(), world.bad_link(text) to service_role;

-- 9) 정기 청소에 지난 「갈 시간」 약속도(전에는 누가 새로 고를 때만 지워졌다)
do $do$
declare
  v_id bigint;
  v_cmd text;
begin
  select jobid, command into v_id, v_cmd from cron.job where jobname = 'world_cleanup';
  if v_id is not null and v_cmd not like '%world_plans%' then
    perform cron.alter_job(v_id, command := v_cmd || E'  delete from public.world_plans where day < (now() at time zone ''Asia/Seoul'')::date - 90;\n');
  end if;
end $do$;

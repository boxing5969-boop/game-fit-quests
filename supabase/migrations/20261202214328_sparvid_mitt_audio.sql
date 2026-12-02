-- 미트 소리 · 잡아 주는 코치님 · 코치님 고르기 (2026-12-02 21시 반)
-- 대표님: 「미트트레이닝도 소리 동의서 받고 소리 나오게 해줘 그리고 코치님들도 검색가능하게 해줘」
--        → 「소리 일단 켜지게 해줘 cctv도 소리까지 모두 녹음되고있으니까 괜찮아」
-- 링 노트북은 녹화 조각에 소리를 남긴다(ring_agent 1.6 · config audio). 회원 영상에 소리를 넣는 건 이 DB 가 경기마다 정한다:
--   sparvid_recorder_feed_v2 의 audio = 미트(user_b 없음) · 촬영 동의 · 회원 소리 동의(만 18세 이상)
--                                     · 잡아 주는 사람(holder_id, 없으면 코치가 시작한 미트의 recorded_by)이 있으면 그 사람도 소리 동의
-- 새 표 · 새 칸 · 새 함수 + 기존 함수 6개(DB 지금 정의 위에 고침):
--   sparvid_recorder_feed_v2(audio) · sparvid_self_status(소리 · 잡아 주는 코치님) · sparvid_self_partners(우리 지점 코치님)
--   · sparvid_self_request(미트 잡아 주는 코치님 · 스파링 상대가 코치님이면 출석 없이) · sparvid_self_respond(코치님은 출석 없이 수락)
--   · _sparvid_rec_done(잡아 준 코치님께 알림)

-- 1) 소리 동의 — 한 사람 한 줄(회원 · 코치님 모두) · 끄면 revoked_at · 기록은 log
create table if not exists public.sparvid_audio_consents (
  user_id uuid primary key references auth.users(id) on delete cascade,
  ok boolean not null default false,
  terms text not null default 'sa1',
  agreed_at timestamptz,
  revoked_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.sparvid_audio_consents enable row level security;
revoke all on public.sparvid_audio_consents from public, anon, authenticated;

create table if not exists public.sparvid_audio_consent_log (
  id bigserial primary key,
  user_id uuid not null,
  ok boolean not null,
  terms text not null,
  via text not null default 'toggle',
  created_at timestamptz not null default now()
);
alter table public.sparvid_audio_consent_log enable row level security;
revoke all on public.sparvid_audio_consent_log from public, anon, authenticated;

-- 2) 잡아 주는 사람(미트) — 회원 셀프 촬영에서 고른 우리 지점 코치님
alter table public.sparring_matches add column if not exists holder_id uuid;

-- 3) 안쪽 함수
create or replace function public._sparvid_branch_staff(_uid uuid, _branch text)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $function$
  select _uid is not null and coalesce(_branch, '') <> '' and exists (
    select 1 from public.profiles p
     where p.user_id = _uid and p.merged_into is null and p.branch_name = _branch
       and coalesce(p.account_kind, '') <> 'guardian' and not coalesce(p.is_test_account, false)
       and (coalesce(p.is_staff, false) or public.has_role(_uid, 'coach') or public.has_role(_uid, 'branch_manager')));
$function$;

create or replace function public._sparvid_audio_consent(_uid uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $function$
  select _uid is not null
     and coalesce(public._sparvid_age(_uid), 99) >= 18
     and not coalesce((select s.is_minor from public.sparring_consents s
                        where s.user_id = _uid order by s.created_at desc limit 1), false)
     and exists (select 1 from public.sparvid_audio_consents a
                  where a.user_id = _uid and a.ok and a.revoked_at is null and a.terms = 'sa1');
$function$;

create or replace function public._sparvid_audio_holder(m public.sparring_matches)
returns uuid
language sql
stable security definer
set search_path to 'public'
as $function$
  select coalesce(m.holder_id, case when m.started_via = 'coach' then m.recorded_by end);
$function$;

create or replace function public._sparvid_audio_ok(m public.sparring_matches)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $function$
  select m.user_b is null and coalesce(m.film_ok, false) and m.status <> 'cancelled'
     and public._sparvid_film_check(m.user_a) is null
     and public._sparvid_audio_consent(m.user_a)
     and (public._sparvid_audio_holder(m) is null
          or public._sparvid_audio_holder(m) = m.user_a
          or public._sparvid_audio_consent(public._sparvid_audio_holder(m)));
$function$;

revoke all on function public._sparvid_branch_staff(uuid, text) from public, anon, authenticated;
revoke all on function public._sparvid_audio_consent(uuid) from public, anon, authenticated;
revoke all on function public._sparvid_audio_holder(public.sparring_matches) from public, anon, authenticated;
revoke all on function public._sparvid_audio_ok(public.sparring_matches) from public, anon, authenticated;
grant execute on function public._sparvid_branch_staff(uuid, text) to service_role;
grant execute on function public._sparvid_audio_consent(uuid) to service_role;
grant execute on function public._sparvid_audio_holder(public.sparring_matches) to service_role;
grant execute on function public._sparvid_audio_ok(public.sparring_matches) to service_role;

-- 4) 회원 · 코치님: 내 소리 동의 보기 · 켜기 · 끄기
create or replace function public.sparvid_audio_my()
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  v_me uuid := auth.uid();
  a public.sparvid_audio_consents;
  v_age int;
  v_minor boolean;
  v_kind text;
  v_branch text;
begin
  if v_me is null then return jsonb_build_object('can', false, 'on', false); end if;
  select * into a from public.sparvid_audio_consents where user_id = v_me;
  v_age := public._sparvid_age(v_me);
  select coalesce(s.is_minor, false) into v_minor
    from public.sparring_consents s where s.user_id = v_me order by s.created_at desc limit 1;
  select p.account_kind, p.branch_name into v_kind, v_branch
    from public.profiles p where p.user_id = v_me order by (p.merged_into is null) desc limit 1;
  return jsonb_build_object(
    'on', public._sparvid_audio_consent(v_me),
    'can', coalesce(v_kind, '') <> 'guardian' and coalesce(v_age, 99) >= 18 and not coalesce(v_minor, false),
    'reason', case when coalesce(v_kind, '') = 'guardian' then '보호자 계정은 켤 수 없어요'
                   when coalesce(v_age, 99) < 18 or coalesce(v_minor, false) then '만 18세 이상만 켤 수 있어요' end,
    'staff', public._sparvid_branch_staff(v_me, v_branch),
    'agreed_at', case when coalesce(a.ok, false) and a.revoked_at is null then a.agreed_at end,
    'terms', 'sa1');
end $function$;

create or replace function public.sparvid_audio_set(_ok boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_me uuid := auth.uid();
  v_ok boolean := coalesce(_ok, false);
  v_was boolean;
begin
  if v_me is null then raise exception '로그인이 필요해요'; end if;
  if v_ok then
    if exists (select 1 from public.profiles p where p.user_id = v_me and coalesce(p.account_kind, '') = 'guardian') then
      raise exception '보호자 계정으로는 켤 수 없어요';
    end if;
    if coalesce(public._sparvid_age(v_me), 99) < 18
       or coalesce((select s.is_minor from public.sparring_consents s
                     where s.user_id = v_me order by s.created_at desc limit 1), false) then
      raise exception '만 18세 이상만 켤 수 있어요';
    end if;
  end if;
  v_was := public._sparvid_audio_consent(v_me);
  insert into public.sparvid_audio_consents as c (user_id, ok, terms, agreed_at, revoked_at, updated_at)
  values (v_me, v_ok, 'sa1', case when v_ok then now() end, case when v_ok then null else now() end, now())
  on conflict (user_id) do update
     set ok = excluded.ok,
         terms = 'sa1',
         agreed_at = case when excluded.ok then now() else c.agreed_at end,
         revoked_at = case when excluded.ok then null else now() end,
         updated_at = now();
  insert into public.sparvid_audio_consent_log (user_id, ok, terms) values (v_me, v_ok, 'sa1');
  return jsonb_build_object('ok', true, 'on', public._sparvid_audio_consent(v_me), 'changed', v_was is distinct from v_ok);
end $function$;

revoke all on function public.sparvid_audio_my() from public, anon;
revoke all on function public.sparvid_audio_set(boolean) from public, anon;
grant execute on function public.sparvid_audio_my() to authenticated;
grant execute on function public.sparvid_audio_set(boolean) to authenticated;

-- 5) 노트북 경기 목록 — audio 칸(소리를 넣어도 되는 경기)
CREATE OR REPLACE FUNCTION public.sparvid_recorder_feed_v2(_token text, _date date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_branch text := public._ringcam_key_branch(_token);
  v_date date := coalesce(_date, (now() at time zone 'Asia/Seoul')::date);
  v_out jsonb;
begin
  if v_date < (now() at time zone 'Asia/Seoul')::date - 14 then raise exception 'too old'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'code', m.match_code, 'seq', m.seq, 'status', m.status,
           'kind', case when m.user_b is null then 'mitt' else 'sparring' end,
           'film_ok', m.film_ok and m.status <> 'cancelled',
           'audio', public._sparvid_audio_ok(m),
           'start', m.started_at, 'end', public._sparvid_match_end_est(m), 'ended', m.ended_at is not null,
           'uploaded', exists (select 1 from public.member_videos v where v.match_id = m.id and v.provider = 'storage')
         ) order by m.seq), '[]'::jsonb)
    into v_out
    from public.sparring_matches m
   where m.branch_name = v_branch and m.match_date = v_date;
  return jsonb_build_object('branch_code', public._sparvid_branch_code(v_branch), 'date', v_date, 'matches', v_out);
end $function$;

-- 6) 셀프 촬영 상태 — 내 소리 동의 · 촬영 중 소리 · 잡아 주는 코치님
CREATE OR REPLACE FUNCTION public.sparvid_self_status()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  v_branch text;
  v_kind text;
  v_ok boolean;
  v_live jsonb;
  v_in jsonb;
  v_out jsonb;
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  perform public._sparvid_self_autoclose();
  select p.branch_name, p.account_kind, coalesce(p.is_approved, false) into v_branch, v_kind, v_ok
    from public.profiles p where p.user_id = me order by (p.merged_into is null) desc limit 1;
  if coalesce(v_branch, '') = '' or coalesce(v_kind, '') = 'guardian' or not v_ok then
    return jsonb_build_object('available', false);
  end if;
  select jsonb_build_object('id', m.id, 'match_code', m.match_code, 'kind', case when m.user_b is null then 'mitt' else 'sparring' end,
           'started_at', m.started_at, 'rounds', m.rounds, 'round_sec', m.round_sec, 'rest_sec', m.rest_sec,
           'ends_at_est', m.started_at + make_interval(secs => m.rounds * m.round_sec + greatest(m.rounds - 1, 0) * m.rest_sec),
           'a_name', public._sparvid_name(m.user_a), 'b_name', case when m.user_b is null then null else public._sparvid_name(m.user_b) end,
           'film_ok', m.film_ok, 'started_via', m.started_via, 'can_end', m.started_via = 'member',
           'audio', public._sparvid_audio_ok(m),
           'holder_name', case when m.holder_id is null then null else public._sparvid_staff_name(m.holder_id) end)
    into v_live
    from public.sparring_matches m
   where m.status = 'live' and (m.user_a = me or m.user_b = me) and m.match_date >= (now() at time zone 'Asia/Seoul')::date - 1
   order by m.started_at desc limit 1;
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'from_name', public._sparvid_name(r.requester), 'kind', r.kind,
           'rounds', r.rounds, 'round_sec', r.round_sec, 'rest_sec', r.rest_sec, 'created_at', r.created_at,
           'expires_at', r.created_at + interval '3 minutes') order by r.created_at desc), '[]'::jsonb)
    into v_in
    from public.sparvid_self_requests r where r.partner = me and r.status = 'pending';
  select jsonb_build_object('id', r.id, 'partner_name', public._sparvid_name(r.partner), 'status', r.status,
           'created_at', r.created_at, 'expires_at', r.created_at + interval '3 minutes', 'match_id', r.match_id)
    into v_out
    from public.sparvid_self_requests r
   where r.requester = me and r.kind = 'sparring'
     and (r.status = 'pending' or r.responded_at > now() - interval '2 minutes')
   order by r.created_at desc limit 1;
  return jsonb_build_object(
    'available', public._sparvid_self_branch_ok(v_branch),
    'branch', v_branch,
    'checked_in', public._sparvid_checked_in_today(me, v_branch),
    'staff', public._sparvid_branch_staff(me, v_branch),
    'my_block', public._sparvid_film_check(me),
    'audio_me', public._sparvid_audio_consent(me),
    'incoming', v_in,
    'outgoing', v_out,
    'live', v_live);
end $function$;

-- 7) 같이 찍을 사람 — 오늘 출석한 회원 + 우리 지점 코치님(출석 없이 · 소리 동의 여부)
CREATE OR REPLACE FUNCTION public.sparvid_self_partners()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  v_branch text := public._sparvid_my_branch();
  v_start timestamptz := ((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
  v_out jsonb;
  v_coaches jsonb;
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  if v_branch is null or not public._sparvid_checked_in_today(me, v_branch) then
    raise exception '오늘 출석한 뒤에 같이 찍을 회원님을 고를 수 있어요';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('user_id', x.uid, 'name', public._sparvid_name(x.uid),
           'title', x.title, 'audio_ok', public._sparvid_audio_consent(x.uid)) order by x.nm), '[]'::jsonb)
    into v_coaches
    from (select p.user_id as uid, coalesce(nullif(trim(p.staff_title), ''), '코치') as title,
                 coalesce(nullif(trim(p.name), ''), nullif(trim(p.nickname), ''), '') as nm
            from public.profiles p
           where p.branch_name = v_branch and p.merged_into is null and p.user_id <> me
             and public._sparvid_branch_staff(p.user_id, v_branch)
           limit 40) x;
  select coalesce(jsonb_agg(jsonb_build_object('user_id', x.uid, 'name', public._sparvid_name(x.uid), 'checked_in_at', x.at)
           order by x.at desc), '[]'::jsonb)
    into v_out
    from (select a.user_id as uid, min(a.checked_in_at) as at
            from public.attendance_logs a
           where a.branch_name = v_branch and a.checked_in_at >= v_start and not coalesce(a.is_duplicate, false)
             and a.user_id <> me
             and not public._sparvid_branch_staff(a.user_id, v_branch)
             and exists (select 1 from public.profiles p where p.user_id = a.user_id and p.merged_into is null
                           and coalesce(p.account_kind, '') <> 'guardian' and not coalesce(p.is_test_account, false))
           group by a.user_id
           limit 60) x;
  return jsonb_build_object('branch', v_branch, 'people', v_out, 'coaches', v_coaches);
end $function$;

-- 8) 촬영 요청 — 미트: 잡아 주는 코치님(_partner, 선택) · 스파링: 상대가 우리 지점 코치님이면 출석 없이
CREATE OR REPLACE FUNCTION public.sparvid_self_request(_kind text, _partner uuid DEFAULT NULL::uuid, _rounds integer DEFAULT 3, _round_sec integer DEFAULT 120, _rest_sec integer DEFAULT 60)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  v_branch text := public._sparvid_my_branch();
  v_block text;
  v_id uuid;
  v_match jsonb;
  v_r int := greatest(1, least(coalesce(_rounds, 3), 12));
  v_rs int := greatest(30, least(coalesce(_round_sec, 120), 300));
  v_rest int := greatest(0, least(coalesce(_rest_sec, 60), 180));
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  perform public._sparvid_self_autoclose();
  if v_branch is null or not public._sparvid_self_branch_ok(v_branch) then raise exception '우리 지점에는 아직 링 카메라가 없어요'; end if;
  if exists (select 1 from public.profiles p where p.user_id = me and coalesce(p.account_kind, '') = 'guardian') then
    raise exception '보호자 계정으로는 촬영할 수 없어요';
  end if;
  if not public._sparvid_checked_in_today(me, v_branch) then raise exception '오늘 출석한 뒤에 촬영할 수 있어요'; end if;
  v_block := public._sparvid_film_check(me);
  if v_block is not null then
    return jsonb_build_object('ok', false, 'need_consent', true, 'reason', v_block);
  end if;
  if exists (select 1 from public.sparring_matches m where m.status = 'live' and (m.user_a = me or m.user_b = me)
               and m.match_date >= (now() at time zone 'Asia/Seoul')::date - 1) then
    raise exception '이미 촬영 중이에요 · 끝을 누른 뒤 다시 해 주세요';
  end if;
  if (select count(*) from public.sparvid_self_requests r where r.requester = me and r.created_at > now() - interval '1 day') >= 40 then
    raise exception '오늘은 요청을 너무 많이 보냈어요 · 코치님께 말씀해 주세요';
  end if;
  if _kind = 'mitt' then
    if _partner is not null and (_partner = me or not public._sparvid_branch_staff(_partner, v_branch)) then
      raise exception '잡아 주는 코치님을 다시 골라 주세요';
    end if;
    v_match := public._sparvid_self_create_match(v_branch, me, null, v_r, v_rs, v_rest, me);
    if _partner is not null then
      update public.sparring_matches set holder_id = _partner where id = (v_match->>'id')::uuid;
      v_match := v_match || jsonb_build_object('holder_name', public._sparvid_staff_name(_partner));
    end if;
    insert into public.sparvid_self_requests (branch_name, kind, requester, partner, rounds, round_sec, rest_sec, status, match_id, responded_at)
    values (v_branch, 'mitt', me, null, v_r, v_rs, v_rest, 'accepted', (v_match->>'id')::uuid, now());
    return jsonb_build_object('ok', true, 'status', 'live', 'match',
             v_match || jsonb_build_object('audio', (select public._sparvid_audio_ok(m) from public.sparring_matches m
                                                      where m.id = (v_match->>'id')::uuid)));
  end if;
  if _kind <> 'sparring' then raise exception '스파링 또는 미트를 골라 주세요'; end if;
  if _partner is null or _partner = me then raise exception '같이 찍을 회원님을 골라 주세요'; end if;
  if not public._sparvid_checked_in_today(_partner, v_branch) and not public._sparvid_branch_staff(_partner, v_branch) then
    raise exception '상대 회원님이 오늘 출석하지 않았어요';
  end if;
  if exists (select 1 from public.sparring_matches m where m.status = 'live' and (m.user_a = _partner or m.user_b = _partner)
               and m.match_date >= (now() at time zone 'Asia/Seoul')::date - 1) then
    raise exception '상대 회원님이 지금 다른 촬영 중이에요';
  end if;
  update public.sparvid_self_requests set status = 'cancelled', responded_at = now()
   where requester = me and status = 'pending';
  insert into public.sparvid_self_requests (branch_name, kind, requester, partner, rounds, round_sec, rest_sec)
  values (v_branch, 'sparring', me, _partner, v_r, v_rs, v_rest)
  returning id into v_id;
  insert into public.notifications (user_id, title, body, link)
  values (_partner, '🎥 ' || public._sparvid_name(me) || ' 님이 스파링 영상 촬영을 요청했어요',
          v_r || '라운드 · ' || (v_rs / 60) || '분' || case when v_rs % 60 > 0 then ' ' || (v_rs % 60) || '초' else '' end
            || ' · 수락하면 바로 촬영돼요(3분 안)',
          '/missions?selfrec=' || v_id);
  return jsonb_build_object('ok', true, 'status', 'pending', 'request_id', v_id, 'partner_name', public._sparvid_name(_partner),
                            'expires_at', now() + interval '3 minutes');
end $function$;

-- 9) 요청 답하기 — 우리 지점 코치님은 출석 없이 수락
CREATE OR REPLACE FUNCTION public.sparvid_self_respond(_request uuid, _accept boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  r public.sparvid_self_requests;
  v_block text;
  v_match jsonb;
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  select * into r from public.sparvid_self_requests where id = _request for update;
  if not found or r.partner is distinct from me then raise exception '요청을 찾지 못했어요'; end if;
  if r.status <> 'pending' then
    raise exception '%', case r.status when 'cancelled' then '상대 회원님이 요청을 취소했어요'
                                       when 'expired' then '요청 시간(3분)이 지났어요'
                                       else '이미 답한 요청이에요' end;
  end if;
  if r.created_at < now() - interval '3 minutes' then
    update public.sparvid_self_requests set status = 'expired', responded_at = now() where id = r.id;
    return jsonb_build_object('ok', false, 'status', 'expired');
  end if;
  if not _accept then
    update public.sparvid_self_requests set status = 'declined', responded_at = now() where id = r.id;
    insert into public.notifications (user_id, title, body, link)
    values (r.requester, '🎥 ' || public._sparvid_name(me) || ' 님이 이번 촬영은 넘겼어요', '다음에 다시 요청해 보세요', '/missions?sparvid=1');
    return jsonb_build_object('ok', true, 'status', 'declined');
  end if;
  if not public._sparvid_checked_in_today(me, r.branch_name) and not public._sparvid_branch_staff(me, r.branch_name) then
    raise exception '오늘 출석한 뒤에 수락할 수 있어요';
  end if;
  v_block := public._sparvid_film_check(me);
  if v_block is not null then
    return jsonb_build_object('ok', false, 'need_consent', true, 'reason', v_block);
  end if;
  if public._sparvid_film_check(r.requester) is not null then
    raise exception '요청한 회원님의 영상 동의가 바뀌었어요';
  end if;
  if exists (select 1 from public.sparring_matches m where m.status = 'live'
               and (m.user_a in (me, r.requester) or m.user_b in (me, r.requester))
               and m.match_date >= (now() at time zone 'Asia/Seoul')::date - 1) then
    raise exception '두 분 중 한 분이 이미 촬영 중이에요';
  end if;
  v_match := public._sparvid_self_create_match(r.branch_name, r.requester, me, r.rounds, r.round_sec, r.rest_sec, r.requester);
  update public.sparvid_self_requests set status = 'accepted', responded_at = now(), match_id = (v_match->>'id')::uuid where id = r.id;
  insert into public.notifications (user_id, title, body, link)
  values (r.requester, '🎥 ' || public._sparvid_name(me) || ' 님이 수락했어요 · 촬영 시작', '끝나면 「끝」을 눌러 주세요', '/missions?selfrec=live');
  return jsonb_build_object('ok', true, 'status', 'live', 'match', v_match);
end $function$;

-- 10) 올린 뒤 등록 — 잡아 준 코치님께도 알림(코치님은 「링 카메라 › 경기 영상」에서 본다)
CREATE OR REPLACE FUNCTION public._sparvid_rec_done(_token text, _code text, _duration numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_branch text := public._ringcam_key_branch(_token);
  m public.sparring_matches;
  v_path text;
  v_poster text;
  v_kind text;
  v_vid uuid;
begin
  select * into m from public.sparring_matches where match_code = _code and branch_name = v_branch for update;
  if not found then raise exception 'no match'; end if;
  if m.status <> 'done' or not m.film_ok then raise exception 'not allowed'; end if;
  if public._sparvid_film_check(m.user_a) is not null
     or (m.user_b is not null and public._sparvid_film_check(m.user_b) is not null) then
    raise exception 'consent changed';
  end if;
  if exists (select 1 from public.member_videos v where v.match_id = m.id and v.provider = 'storage') then
    raise exception 'already';
  end if;
  v_path := 'rec/' || m.match_code || '.mp4';
  v_poster := 'rec/' || m.match_code || '.jpg';
  if not exists (select 1 from storage.objects o where o.bucket_id = 'member-videos' and o.name = v_path) then
    raise exception 'no file';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'member-videos' and o.name = v_poster) then
    v_poster := null;
  end if;
  v_kind := case when m.user_b is null then 'mitt' else 'sparring' end;
  insert into public.member_videos
    (kind, match_id, branch_name, provider, external_id, title, poster_path, duration_sec, recorded_at, status,
     added_by, added_via, want_feedback, others_ok, expires_at)
  values
    (v_kind, m.id, m.branch_name, 'storage', v_path, m.match_code, v_poster,
     case when _duration is null then null else greatest(0, least(round(_duration)::int, 7200)) end,
     m.started_at, 'ready', m.recorded_by, 'recorder', false, true, now() + interval '30 days')
  returning id into v_vid;
  insert into public.member_video_people (video_id, user_id, share_ok, share_set_at)
  select v_vid, u.uid,
         coalesce((select s.video_share_ok from public.sparring_consents s where s.user_id = u.uid
                    order by s.created_at desc limit 1), false),
         now()
    from (values (m.user_a), (m.user_b)) as u(uid)
   where u.uid is not null
  on conflict (video_id, user_id) do nothing;
  perform public._sparvid_notify(u.uid,
            case v_kind when 'mitt' then '🥊 오늘 미트 영상이 올라왔어요' else '🥊 오늘 스파링 영상이 올라왔어요' end,
            '훈련 탭 「훈련 영상」에서 다시 보세요 · 30일 동안 볼 수 있어요',
            '/missions?sparvid=' || v_vid::text)
     from (values (m.user_a), (m.user_b)) as u(uid)
    where u.uid is not null;
  if m.holder_id is not null and m.holder_id is distinct from m.user_a then
    perform public._sparvid_notify(m.holder_id,
              '🥊 ' || public._sparvid_name(m.user_a) || ' 님 미트 영상이 올라왔어요',
              '코치님이 잡아 준 미트예요 · 「링 카메라」 › 경기 영상에서 볼 수 있어요',
              '/missions?timer=spar');
  end if;
  return jsonb_build_object('video_id', v_vid, 'kind', v_kind, 'path', v_path, 'poster', v_poster);
end $function$;

-- 회원 셀프 촬영 (2026-12-02 대표님 「셀프 촬영 만들어」 · docs/features/64-스파링-영상.md 「회원 셀프 촬영」)
-- 회원이 앱 훈련 탭 「훈련 영상」 → [영상 촬영] → 스파링(상대 고르기 → 상대 폰에서 수락) / 미트(혼자) → 링 카메라 경기 기록.
-- 인증 = 오늘 그 지점 출석(두 사람 모두) + 스파링은 상대 수락 · 영상 동의(_sparvid_film_check) 그대로.
-- 끝나면 지금 있는 길(노트북 도우미 → sparvid-recorder → member_videos)로 두 사람 「내 영상」에 들어간다.
-- 미리보기 단계: 새 표 · 새 칸 · 새 함수 · 새 크론만(기존 함수는 그대로).

alter table public.sparring_matches add column if not exists started_via text not null default 'coach';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'sparring_matches_started_via_check') then
    alter table public.sparring_matches add constraint sparring_matches_started_via_check check (started_via in ('coach', 'member'));
  end if;
end $$;

create table if not exists public.sparvid_self_requests (
  id uuid primary key default gen_random_uuid(),
  branch_name text not null,
  kind text not null check (kind in ('sparring', 'mitt')),
  requester uuid not null,
  partner uuid,
  rounds int not null default 3,
  round_sec int not null default 120,
  rest_sec int not null default 60,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'expired', 'cancelled')),
  match_id uuid references public.sparring_matches(id) on delete set null,
  created_at timestamptz not null default now(),
  responded_at timestamptz
);
alter table public.sparvid_self_requests enable row level security;   -- 표에 직접 읽기 · 쓰기 없음(함수로만)
revoke all on table public.sparvid_self_requests from anon, authenticated;   -- 앱 API 목록에도 안 보이게(함수는 security definer)
create index if not exists sparvid_self_requests_partner_idx on public.sparvid_self_requests (partner, status, created_at desc);
create index if not exists sparvid_self_requests_requester_idx on public.sparvid_self_requests (requester, status, created_at desc);

-- 오늘(한국 날짜) 그 지점에 출석했는지
create or replace function public._sparvid_checked_in_today(_uid uuid, _branch text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.attendance_logs a
     where a.user_id = _uid and a.branch_name = _branch and not coalesce(a.is_duplicate, false)
       and a.checked_in_at >= ((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul');
$$;

-- 그 지점에 링 카메라(녹화 노트북 열쇠)가 있는지
create or replace function public._sparvid_self_branch_ok(_branch text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.sparring_recorder_keys k where k.branch_name = _branch and k.revoked_at is null);
$$;

-- 회원 셀프 촬영 경기 만들기(번호 · 촬영 판정은 코치 기록과 같은 줄) — 안쪽 함수
create or replace function public._sparvid_self_create_match(_branch text, _a uuid, _b uuid, _rounds int, _round_sec int, _rest_sec int, _by uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_date date := (now() at time zone 'Asia/Seoul')::date;
  v_seq int;
  v_code text;
  v_fa text;
  v_fb text;
  v_id uuid;
  v_r int := greatest(1, least(coalesce(_rounds, 3), 12));
  v_rs int := greatest(30, least(coalesce(_round_sec, 120), 300));
  v_rest int := greatest(0, least(coalesce(_rest_sec, 60), 180));
begin
  perform pg_advisory_xact_lock(hashtext('sparvid:' || _branch || ':' || v_date::text));
  select coalesce(max(m.seq), 0) + 1 into v_seq
    from public.sparring_matches m where m.branch_name = _branch and m.match_date = v_date;
  v_code := public._sparvid_branch_code(_branch) || '-' || to_char(v_date, 'YYMMDD') || '-' || lpad(v_seq::text, 2, '0');
  v_fa := public._sparvid_film_check(_a);
  v_fb := case when _b is null then null else public._sparvid_film_check(_b) end;
  insert into public.sparring_matches
    (match_code, branch_name, match_date, seq, user_a, user_b, film_ok, film_block, rounds, round_sec, rest_sec, recorded_by, started_via)
  values
    (v_code, _branch, v_date, v_seq, _a, _b, v_fa is null and v_fb is null,
     case when v_fa is null and v_fb is null then null
          else jsonb_strip_nulls(jsonb_build_object('a', v_fa, 'b', v_fb)) end,
     v_r, v_rs, v_rest, _by, 'member')
  returning id into v_id;
  return jsonb_build_object(
    'id', v_id, 'match_code', v_code, 'seq', v_seq, 'kind', case when _b is null then 'mitt' else 'sparring' end,
    'film_ok', v_fa is null and v_fb is null, 'started_at', now(),
    'rounds', v_r, 'round_sec', v_rs, 'rest_sec', v_rest,
    'a_name', public._sparvid_name(_a), 'b_name', case when _b is null then null else public._sparvid_name(_b) end);
end $$;

-- 끝을 안 누른 셀프 촬영은 라운드로 계산한 끝 + 5분이 지나면 그 끝 시각으로 닫는다(올리기가 밀리지 않게) · 3분 지난 요청은 expired
create or replace function public._sparvid_self_autoclose()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.sparvid_self_requests set status = 'expired', responded_at = now()
   where status = 'pending' and created_at < now() - interval '3 minutes';
  with c as (
    update public.sparring_matches m
       set status = 'done',
           ended_at = m.started_at + make_interval(secs => m.rounds * m.round_sec + greatest(m.rounds - 1, 0) * m.rest_sec)
     where m.status = 'live' and m.started_via = 'member'
       and m.started_at + make_interval(secs => m.rounds * m.round_sec + greatest(m.rounds - 1, 0) * m.rest_sec)
           + interval '5 minutes' < now()
    returning 1)
  select count(*) into n from c;
  return n;
end $$;

-- 화면 상태: 쓸 수 있는지 · 출석 · 내 촬영 동의 · 받은 요청 · 보낸 요청 · 지금 촬영 중
create or replace function public.sparvid_self_status()
returns jsonb language plpgsql security definer set search_path = public as $$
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
           'film_ok', m.film_ok, 'started_via', m.started_via, 'can_end', m.started_via = 'member')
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
    'my_block', public._sparvid_film_check(me),
    'incoming', v_in,
    'outgoing', v_out,
    'live', v_live);
end $$;

-- 같이 찍을 상대: 오늘 같은 지점에 출석한 회원(나 · 보호자 계정 · 시험 계정 빼고). 나도 오늘 출석했어야 보인다.
create or replace function public.sparvid_self_partners()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  v_branch text := public._sparvid_my_branch();
  v_start timestamptz := ((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
  v_out jsonb;
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  if v_branch is null or not public._sparvid_checked_in_today(me, v_branch) then
    raise exception '오늘 출석한 뒤에 같이 찍을 회원님을 고를 수 있어요';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('user_id', x.uid, 'name', public._sparvid_name(x.uid), 'checked_in_at', x.at)
           order by x.at desc), '[]'::jsonb)
    into v_out
    from (select a.user_id as uid, min(a.checked_in_at) as at
            from public.attendance_logs a
           where a.branch_name = v_branch and a.checked_in_at >= v_start and not coalesce(a.is_duplicate, false)
             and a.user_id <> me
             and exists (select 1 from public.profiles p where p.user_id = a.user_id and p.merged_into is null
                           and coalesce(p.account_kind, '') <> 'guardian' and not coalesce(p.is_test_account, false))
           group by a.user_id
           limit 60) x;
  return jsonb_build_object('branch', v_branch, 'people', v_out);
end $$;

-- 촬영 시작(미트) · 요청(스파링)
create or replace function public.sparvid_self_request(_kind text, _partner uuid default null, _rounds int default 3,
                                                      _round_sec int default 120, _rest_sec int default 60)
returns jsonb language plpgsql security definer set search_path = public as $$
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
    v_match := public._sparvid_self_create_match(v_branch, me, null, v_r, v_rs, v_rest, me);
    insert into public.sparvid_self_requests (branch_name, kind, requester, partner, rounds, round_sec, rest_sec, status, match_id, responded_at)
    values (v_branch, 'mitt', me, null, v_r, v_rs, v_rest, 'accepted', (v_match->>'id')::uuid, now());
    return jsonb_build_object('ok', true, 'status', 'live', 'match', v_match);
  end if;
  if _kind <> 'sparring' then raise exception '스파링 또는 미트를 골라 주세요'; end if;
  if _partner is null or _partner = me then raise exception '같이 찍을 회원님을 골라 주세요'; end if;
  if not public._sparvid_checked_in_today(_partner, v_branch) then raise exception '상대 회원님이 오늘 출석하지 않았어요'; end if;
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
end $$;

-- 받은 요청에 답하기(수락 · 거절)
create or replace function public.sparvid_self_respond(_request uuid, _accept boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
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
  if not public._sparvid_checked_in_today(me, r.branch_name) then raise exception '오늘 출석한 뒤에 수락할 수 있어요'; end if;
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
end $$;

-- 보낸 요청 취소
create or replace function public.sparvid_self_cancel(_request uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  update public.sparvid_self_requests set status = 'cancelled', responded_at = now()
   where id = _request and requester = me and status = 'pending';
  return jsonb_build_object('ok', found);
end $$;

-- 촬영 끝(두 사람 누구나) · 취소(잘못 눌렀을 때 — 영상을 만들지 않음)
create or replace function public.sparvid_self_end(_match uuid, _cancel boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  m public.sparring_matches;
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  select * into m from public.sparring_matches where id = _match for update;
  if not found or not (m.user_a = me or m.user_b = me) then raise exception '촬영을 찾지 못했어요'; end if;
  if m.started_via <> 'member' then raise exception '코치님이 시작한 경기는 코치님이 끝내요'; end if;
  if m.status <> 'live' then return jsonb_build_object('ok', true, 'status', m.status); end if;
  update public.sparring_matches
     set ended_at = now(),
         status = case when _cancel then 'cancelled' else 'done' end,
         film_ok = case when _cancel then false else film_ok end
   where id = m.id;
  return jsonb_build_object('ok', true, 'status', case when _cancel then 'cancelled' else 'done' end, 'film_ok', m.film_ok and not _cancel);
end $$;

revoke all on function public._sparvid_checked_in_today(uuid, text) from public, anon, authenticated;
revoke all on function public._sparvid_self_branch_ok(text) from public, anon, authenticated;
revoke all on function public._sparvid_self_create_match(text, uuid, uuid, int, int, int, uuid) from public, anon, authenticated;
revoke all on function public._sparvid_self_autoclose() from public, anon, authenticated;
revoke all on function public.sparvid_self_status() from public, anon;
revoke all on function public.sparvid_self_partners() from public, anon;
revoke all on function public.sparvid_self_request(text, uuid, int, int, int) from public, anon;
revoke all on function public.sparvid_self_respond(uuid, boolean) from public, anon;
revoke all on function public.sparvid_self_cancel(uuid) from public, anon;
revoke all on function public.sparvid_self_end(uuid, boolean) from public, anon;
grant execute on function public.sparvid_self_status() to authenticated;
grant execute on function public.sparvid_self_partners() to authenticated;
grant execute on function public.sparvid_self_request(text, uuid, int, int, int) to authenticated;
grant execute on function public.sparvid_self_respond(uuid, boolean) to authenticated;
grant execute on function public.sparvid_self_cancel(uuid) to authenticated;
grant execute on function public.sparvid_self_end(uuid, boolean) to authenticated;
grant execute on function public._sparvid_self_autoclose() to service_role;

-- 끝을 안 누른 셀프 촬영 닫기 · 지난 요청 정리: 5분마다
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'sparvid-self-autoclose') then
      perform cron.unschedule('sparvid-self-autoclose');
    end if;
    perform cron.schedule('sparvid-self-autoclose', '*/5 * * * *', 'select public._sparvid_self_autoclose();');
  end if;
end $$;

-- 훈련 영상 찍기 · 받기 간편하게 (2026-12-03 밤 대표님 「회원님들이나 코치님들이 간편하게 영상을 촬영하고 확인할수있게 되었나?
--   ui직관적이고 간편해야해」 → 계획 1~6 → 20:48 「해줘」 · docs/features/64-스파링-영상.md 「찍기 · 받기 간편하게」)
--
-- ① 지금 찍기 = 시작 · 끝 시각만 표시(sparvid_live_marks). 링 카메라는 늘 녹화하니 경기 표는 「끝」 때 만든다.
--    · 미트 = 시작 한 번(회원) · 코치님은 「누구 미트?」 회원을 골라 그 회원 영상으로(started_via 'coach').
--    · 스파링 = 상대만 고르면 바로 시작(상대 폰 수락을 기다리지 않음) → 「끝」 뒤 상대가 확인(하루) · 「자동으로 받기」면 바로.
--    · 끝을 안 누르면 35분 뒤 처음 30분으로 저절로 끝(_sparvid_self_autoclose).
-- ② 끝나고 받기는 처음엔 「나만」 — 받은 사람과 나온 사람이 다를 수 있다(12/3 시험 · 코치님 3개가 우리 지점 · 커뮤니티에 올라감).
--    공개는 나온 사람이 영상 화면에서 직접 켠다. 지금 찍기(회원이 링에서 직접 시작)는 지금처럼 동의대로.
-- ③ 코치님이 끝나고 받을 때 「누구 미트?」 — sparvid_after_mitt_for(회원 영상 · 잡아 준 코치님 = 나 · 처음엔 나만).
-- ④ 이미 받은 구간 = 내가 나온 모든 경기(지금 찍기 · 코치님 기록 포함) · 코치님은 출석 없이 「지금 찍기」 사람 목록.

-- 1) 지금 찍기 표시
create table if not exists public.sparvid_live_marks (
  id uuid primary key default gen_random_uuid(),
  branch_name text not null,
  user_id uuid not null references auth.users(id) on delete cascade,   -- 시작한 사람(회원 · 코치님)
  kind text not null check (kind in ('mitt', 'sparring')),
  partner uuid,          -- 스파링 상대
  member uuid,           -- 코치님이 찍는 미트의 회원
  holder uuid,           -- 회원이 고른 잡아 주는 코치님(미트)
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  status text not null default 'live' check (status in ('live', 'done', 'cancelled')),
  request_id uuid,
  match_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists sparvid_live_marks_live_idx on public.sparvid_live_marks (status, started_at);
alter table public.sparvid_live_marks enable row level security;   -- 함수로만
revoke all on public.sparvid_live_marks from public, anon, authenticated;

-- 2) 요청이 어디서 왔나 — after(끝나고 받기) · live(지금 찍기 끝난 뒤 확인) · coach(코치님이 회원에게)
alter table public.sparvid_self_requests add column if not exists origin text not null default 'after';

-- 3) 지금 찍기 끝 — 경기 한 줄(미트 · 자동 받기 스파링 · 상대가 「끝」) 또는 상대 확인 요청(하루).
--    auth.uid() 를 쓰지 않는다 — 누른 사람은 _by(저절로 끝이면 null)
create or replace function public._sparvid_live_finish(_id uuid, _cancel boolean, _end timestamptz, _by uuid default null)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare
  k public.sparvid_live_marks;
  v_end timestamptz;
  v_len numeric;
  v_match jsonb;
  v_rid uuid;
  v_auto boolean;
  v_by_partner boolean;
  v_when text;
  v_a uuid;
  v_holder uuid;
begin
  select * into k from public.sparvid_live_marks where id = _id for update;
  if not found then raise exception '촬영을 찾지 못했어요'; end if;
  if k.status <> 'live' then
    return jsonb_build_object('ok', true, 'status', k.status, 'match_id', k.match_id, 'request_id', k.request_id);
  end if;
  v_end := least(coalesce(_end, now()), k.started_at + interval '30 minutes', now());
  v_len := extract(epoch from v_end - k.started_at);
  if coalesce(_cancel, false) or v_len < 20 then
    update public.sparvid_live_marks set status = 'cancelled', ended_at = v_end where id = k.id;
    return jsonb_build_object('ok', true, 'status', 'cancelled', 'short', not coalesce(_cancel, false));
  end if;
  v_when := public._sparvid_after_when(k.started_at, v_end);

  if k.kind = 'mitt' then
    v_a := coalesce(k.member, k.user_id);
    v_holder := case when k.member is not null then k.user_id else k.holder end;
    v_match := public._sparvid_after_create_match(k.branch_name, v_a, null, k.started_at, v_end, k.user_id, v_holder);
    update public.sparring_matches set started_via = case when k.member is not null then 'coach' else 'member' end
     where id = (v_match->>'id')::uuid;
    insert into public.sparvid_self_requests
      (branch_name, kind, requester, partner, holder, rounds, round_sec, rest_sec, status, match_id, responded_at,
       mode, start_at, end_at, origin)
    values (k.branch_name, 'mitt', k.user_id, k.member, v_holder, 1, round(v_len)::int, 0, 'accepted', (v_match->>'id')::uuid, now(),
            'after', k.started_at, v_end, case when k.member is not null then 'coach' else 'live' end)
    returning id into v_rid;
    update public.sparvid_live_marks set status = 'done', ended_at = v_end, match_id = (v_match->>'id')::uuid, request_id = v_rid
     where id = k.id;
    if k.member is not null and _by is distinct from k.member then
      perform public._sparvid_notify(k.member,
                '🥊 ' || public._sparvid_staff_name(k.user_id) || ' 코치님이 미트 영상을 찍었어요',
                v_when || ' · 영상이 올라오면 다시 알려 드려요',
                '/missions?sparvid=1');
    elsif _by is null then
      perform public._sparvid_notify(k.user_id, '⏱ 「끝」을 안 눌러서 저절로 끝났어요',
                v_when || ' · 처음 30분으로 미트 영상을 만들어요', '/missions?sparvid=1');
    end if;
    return jsonb_build_object('ok', true, 'status', 'done', 'kind', 'mitt', 'match', v_match, 'when', v_when,
                              'member_name', case when k.member is not null then public._sparvid_name(k.member) end);
  end if;

  -- 스파링 — 상대가 「자동으로 받기」를 켰거나 상대가 직접 「끝」을 눌렀으면 바로 · 아니면 확인 요청(하루)
  v_by_partner := _by is not null and _by = k.partner;
  select coalesce(p.auto_accept, false) into v_auto from public.sparvid_after_prefs p where p.user_id = k.partner;
  v_auto := (coalesce(v_auto, false) or v_by_partner) and public._sparvid_film_check(k.partner) is null;
  if v_auto then
    v_match := public._sparvid_after_create_match(k.branch_name, k.user_id, k.partner, k.started_at, v_end, k.user_id, null);
    update public.sparring_matches set started_via = 'member' where id = (v_match->>'id')::uuid;
    insert into public.sparvid_self_requests
      (branch_name, kind, requester, partner, rounds, round_sec, rest_sec, status, match_id, responded_at, mode, start_at, end_at, origin)
    values (k.branch_name, 'sparring', k.user_id, k.partner, 1, round(v_len)::int, 0, 'accepted', (v_match->>'id')::uuid, now(),
            'after', k.started_at, v_end, 'live')
    returning id into v_rid;
    if v_by_partner then
      perform public._sparvid_notify(k.user_id,
                '🎥 ' || public._sparvid_name(k.partner) || ' 님이 「끝」을 눌렀어요 · 스파링 영상을 만들어요',
                v_when || ' · 영상이 올라오면 두 분께 알려 드려요',
                '/missions?sparvid=1');
    else
      perform public._sparvid_notify(k.partner,
                '🎥 ' || public._sparvid_name(k.user_id) || ' 님과 방금 한 스파링 영상을 받아요',
                v_when || ' · 「자동으로 받기」를 켜 두셨어요 · 영상이 올라오면 다시 알려 드려요',
                '/missions?sparvid=1');
    end if;
    update public.sparvid_live_marks set status = 'done', ended_at = v_end, match_id = (v_match->>'id')::uuid, request_id = v_rid
     where id = k.id;
    return jsonb_build_object('ok', true, 'status', 'done', 'kind', 'sparring', 'auto', not v_by_partner, 'by_partner', v_by_partner,
                              'match', v_match, 'partner_name', public._sparvid_name(k.partner), 'when', v_when);
  end if;
  insert into public.sparvid_self_requests
    (branch_name, kind, requester, partner, rounds, round_sec, rest_sec, mode, start_at, end_at, origin)
  values (k.branch_name, 'sparring', k.user_id, k.partner, 1, round(v_len)::int, 0, 'after', k.started_at, v_end, 'live')
  returning id into v_rid;
  perform public._sparvid_notify(k.partner,
            '🎥 ' || public._sparvid_name(k.user_id) || ' 님이 방금 같이 한 스파링 영상을 받으려고 해요',
            v_when || ' · 확인하면 두 분 「내 영상」에 들어와요(내일 이 시각까지)',
            '/missions?selfrec=' || v_rid::text);
  update public.sparvid_live_marks set status = 'done', ended_at = v_end, request_id = v_rid where id = k.id;
  return jsonb_build_object('ok', true, 'status', 'pending', 'kind', 'sparring', 'request_id', v_rid,
                            'partner_name', public._sparvid_name(k.partner), 'when', v_when);
end $$;

-- 지금 찍는 중인가 — 지금 찍기 표시(시작한 사람 · 상대 · 미트 회원) · 경기 촬영(live)
create or replace function public._sparvid_live_busy(_uid uuid)
returns boolean language sql stable security definer set search_path to 'public'
as $$
  select exists (select 1 from public.sparvid_live_marks x
                  where x.status = 'live' and (x.user_id = _uid or x.partner = _uid or x.member = _uid))
      or exists (select 1 from public.sparring_matches m
                  where m.status = 'live' and (m.user_a = _uid or m.user_b = _uid)
                    and m.match_date >= (now() at time zone 'Asia/Seoul')::date - 1);
$$;

-- 4) 지금 찍기 시작 — 회원은 오늘 출석 · 코치님은 출석 없이 · 링 카메라가 지금 녹화 중일 때만
create or replace function public.sparvid_live_start(_kind text, _partner uuid default null, _member uuid default null,
                                                     _holder uuid default null)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare
  me uuid := auth.uid();
  v_branch text := public._sparvid_my_branch();
  v_staff boolean;
  v_block text;
  v_rec boolean;
  v_member uuid := _member;
  k public.sparvid_live_marks;
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  perform public._sparvid_self_autoclose();
  if v_branch is null or not public._sparvid_self_branch_ok(v_branch) then raise exception '우리 지점에는 아직 링 카메라가 없어요'; end if;
  if exists (select 1 from public.profiles p where p.user_id = me and coalesce(p.account_kind, '') = 'guardian') then
    raise exception '보호자 계정으로는 촬영할 수 없어요';
  end if;
  if _kind is null or _kind not in ('mitt', 'sparring') then raise exception '스파링 또는 미트를 골라 주세요'; end if;
  v_staff := public._sparvid_after_staff(me, v_branch);
  if not v_staff and not public._sparvid_checked_in_today(me, v_branch) then
    raise exception '오늘 출석한 뒤에 찍을 수 있어요';
  end if;
  select coalesce(c.recording, false) and c.seen_at > now() - interval '5 minutes' into v_rec
    from public.ring_camera_status c where c.branch_name = v_branch order by c.seen_at desc nulls last limit 1;
  if not coalesce(v_rec, false) then
    raise exception '링 카메라가 지금 녹화하지 않아요 · 코치님께 말씀해 주세요';
  end if;
  if public._sparvid_live_busy(me) then
    raise exception '이미 찍는 중이에요 · 「끝」을 누른 뒤 다시 해 주세요';
  end if;

  if _kind = 'mitt' then
    if v_member = me then v_member := null; end if;
    if v_member is not null then
      if not v_staff then raise exception '코치님만 회원 미트를 찍을 수 있어요'; end if;
      if not public._sparvid_checked_in_today(v_member, v_branch) then raise exception '그 회원님이 오늘 출석하지 않았어요'; end if;
      if public._sparvid_film_check(v_member) is not null then raise exception '그 회원님은 영상 촬영 동의 전이에요'; end if;
      if public._sparvid_live_busy(v_member) then raise exception '그 회원님이 지금 다른 촬영 중이에요'; end if;
    else
      v_block := public._sparvid_film_check(me);
      if v_block is not null then return jsonb_build_object('ok', false, 'need_consent', true, 'reason', v_block); end if;
    end if;
    if v_member is null and _holder is not null and (_holder = me or not public._sparvid_branch_staff(_holder, v_branch)) then
      raise exception '잡아 주는 코치님을 다시 골라 주세요';
    end if;
    insert into public.sparvid_live_marks (branch_name, user_id, kind, member, holder)
    values (v_branch, me, 'mitt', v_member, case when v_member is null then _holder end)
    returning * into k;
  else
    v_block := public._sparvid_film_check(me);
    if v_block is not null then return jsonb_build_object('ok', false, 'need_consent', true, 'reason', v_block); end if;
    if _partner is null or _partner = me then raise exception '같이 찍을 사람을 골라 주세요'; end if;
    if not public._sparvid_checked_in_today(_partner, v_branch) and not public._sparvid_branch_staff(_partner, v_branch) then
      raise exception '상대가 오늘 출석하지 않았어요';
    end if;
    if public._sparvid_live_busy(_partner) then
      raise exception '상대가 지금 다른 촬영 중이에요';
    end if;
    insert into public.sparvid_live_marks (branch_name, user_id, kind, partner)
    values (v_branch, me, 'sparring', _partner)
    returning * into k;
  end if;
  return jsonb_build_object('ok', true, 'status', 'live', 'id', k.id, 'started_at', k.started_at);
end $$;

-- 5) 지금 찍기 끝 · 취소 — 시작한 사람 · 스파링 상대 · 코치님이 찍는 미트의 회원
create or replace function public.sparvid_live_end(_id uuid, _cancel boolean default false)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare
  me uuid := auth.uid();
  k public.sparvid_live_marks;
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  select * into k from public.sparvid_live_marks where id = _id;
  if not found or (k.user_id <> me and k.partner is distinct from me and k.member is distinct from me) then
    raise exception '촬영을 찾지 못했어요';
  end if;
  return public._sparvid_live_finish(_id, coalesce(_cancel, false), now(), me);
end $$;

-- 6) 코치님 · 끝나고 받기 「누구 미트?」 — 그 회원 영상(잡아 준 코치님 = 나 · 처음엔 나만)
create or replace function public.sparvid_after_mitt_for(_member uuid, _start timestamptz, _end timestamptz)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare
  me uuid := auth.uid();
  v_branch text := public._sparvid_my_branch();
  v_len numeric;
  v_cover numeric;
  v_act int;
  v_match jsonb;
  v_rid uuid;
  v_when text;
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  perform public._sparvid_self_autoclose();
  if v_branch is null or not public._sparvid_self_branch_ok(v_branch) then raise exception '우리 지점에는 아직 링 카메라가 없어요'; end if;
  if not public._sparvid_after_staff(me, v_branch) then raise exception '코치님만 회원 미트 영상을 보낼 수 있어요'; end if;
  if _member is null or _member = me then raise exception '회원님을 골라 주세요'; end if;
  if _start is null or _end is null or _end <= _start then raise exception '구간을 다시 골라 주세요'; end if;
  v_len := extract(epoch from _end - _start);
  if v_len < 30 then raise exception '30초보다 짧은 구간은 받을 수 없어요'; end if;
  if v_len > 30 * 60 + 5 then raise exception '한 번에 30분까지 받을 수 있어요 · 구간을 줄여 주세요'; end if;
  if _end > now() + interval '5 seconds' then raise exception '아직 끝나지 않은 구간이에요'; end if;
  if _start < public._sparvid_after_from() then raise exception '오늘 · 어제 · 그제 영상만 받을 수 있어요'; end if;
  if not exists (select 1 from public._sparvid_after_windows(_member, v_branch) w where w.ws < _end and w.we > _start) then
    raise exception '그 시간에 출석한 회원님이 아니에요';
  end if;
  if public._sparvid_film_check(_member) is not null then raise exception '그 회원님은 영상 촬영 동의 전이에요'; end if;
  select c.cover_sec, c.active_n into v_cover, v_act from public._sparvid_after_cover(v_branch, _start, _end) c;
  if coalesce(v_act, 0) = 0 or coalesce(v_cover, 0) < v_len * 0.9 then
    raise exception '이 구간의 링 영상이 없어요 · 목록을 새로 불러 다시 골라 주세요';
  end if;
  if exists (select 1 from public.sparring_matches m
              where m.status <> 'cancelled' and (m.user_a = _member or m.user_b = _member)
                and m.started_at < _end and coalesce(m.ended_at, m.started_at) > _start
                and extract(epoch from least(coalesce(m.ended_at, m.started_at), _end) - greatest(m.started_at, _start)) > v_len * 0.5) then
    raise exception '그 회원님이 이미 받은 구간이에요';
  end if;
  if (select count(*) from public.sparvid_self_requests r
       where r.requester = me and r.origin = 'coach' and r.created_at > now() - interval '1 day') >= 60 then
    raise exception '오늘은 회원 미트 영상을 너무 많이 보냈어요 · 내일 다시 해 주세요';
  end if;
  v_when := public._sparvid_after_when(_start, _end);
  v_match := public._sparvid_after_create_match(v_branch, _member, null, _start, _end, me, me);
  insert into public.sparvid_self_requests
    (branch_name, kind, requester, partner, holder, rounds, round_sec, rest_sec, status, match_id, responded_at, mode, start_at, end_at, origin)
  values (v_branch, 'mitt', me, _member, me, 1, round(v_len)::int, 0, 'accepted', (v_match->>'id')::uuid, now(),
          'after', _start, _end, 'coach')
  returning id into v_rid;
  perform public._sparvid_notify(_member,
            '🥊 ' || public._sparvid_staff_name(me) || ' 코치님이 미트 영상을 보내 줘요',
            v_when || ' · 영상이 올라오면 다시 알려 드려요 · 처음엔 나만 보여요',
            '/missions?sparvid=1');
  return jsonb_build_object('ok', true, 'status', 'done', 'match', v_match, 'when', v_when, 'member_name', public._sparvid_name(_member));
end $$;

-- 7) 자동 닫기 — 라이브 요청 3분 · 끝나고 받기 확인 하루 · 지금 찍기는 35분이면 처음 30분으로 끝
create or replace function public._sparvid_self_autoclose()
returns integer language plpgsql security definer set search_path to 'public'
as $$
declare
  n int;
  k record;
begin
  update public.sparvid_self_requests set status = 'expired', responded_at = now()
   where status = 'pending'
     and ((mode = 'live' and created_at < now() - interval '3 minutes')
          or (mode = 'after' and created_at < now() - interval '24 hours'));
  with c as (
    update public.sparring_matches m
       set status = 'done',
           ended_at = m.started_at + make_interval(secs => m.rounds * m.round_sec + greatest(m.rounds - 1, 0) * m.rest_sec)
     where m.status = 'live' and m.started_via = 'member'
       and m.started_at + make_interval(secs => m.rounds * m.round_sec + greatest(m.rounds - 1, 0) * m.rest_sec)
           + interval '5 minutes' < now()
    returning 1)
  select count(*) into n from c;
  for k in select x.id from public.sparvid_live_marks x
            where x.status = 'live' and x.started_at < now() - interval '35 minutes'
            order by x.started_at limit 20 loop
    perform public._sparvid_live_finish(k.id, false, null);
  end loop;
  return n;
end $$;

-- 8) 확인 요청 답 — 지금 찍기에서 온 요청은 원본 검사 없이(방금 끝난 조각은 아직 안 올라왔을 수 있다) · 경기는 「회원 촬영」
create or replace function public._sparvid_after_respond(r public.sparvid_self_requests, _accept boolean)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare
  me uuid := auth.uid();
  v_block text;
  v_match jsonb;
  v_dup uuid;
  v_cover numeric;
  v_len numeric := extract(epoch from r.end_at - r.start_at);
  v_when text := public._sparvid_after_when(r.start_at, r.end_at);
begin
  if r.status <> 'pending' then
    raise exception '%', case r.status when 'cancelled' then '상대 회원님이 요청을 취소했어요'
                                       when 'expired' then '확인 시간(하루)이 지났어요'
                                       else '이미 답한 요청이에요' end;
  end if;
  if r.created_at < now() - interval '24 hours' then
    update public.sparvid_self_requests set status = 'expired', responded_at = now() where id = r.id;
    return jsonb_build_object('ok', false, 'status', 'expired');
  end if;
  if not _accept then
    update public.sparvid_self_requests set status = 'declined', responded_at = now() where id = r.id;
    perform public._sparvid_notify(r.requester, '🎥 ' || public._sparvid_name(me) || ' 님이 이번 영상은 넘겼어요',
              v_when || ' · 스파링 영상은 두 분이 모두 확인해야 만들어요', '/missions?selfrec=1');
    return jsonb_build_object('ok', true, 'status', 'declined');
  end if;
  v_block := public._sparvid_film_check(me);
  if v_block is not null then
    return jsonb_build_object('ok', false, 'need_consent', true, 'reason', v_block);
  end if;
  if public._sparvid_film_check(r.requester) is not null then raise exception '요청한 회원님의 영상 동의가 바뀌었어요'; end if;
  -- 두 분이 서로 요청했으면 먼저 만든 경기 하나로
  select m.id into v_dup from public.sparring_matches m
   where m.status <> 'cancelled'
     and ((m.user_a = r.requester and m.user_b = me) or (m.user_a = me and m.user_b = r.requester))
     and m.started_at < r.end_at and coalesce(m.ended_at, m.started_at) > r.start_at
     and extract(epoch from least(coalesce(m.ended_at, m.started_at), r.end_at) - greatest(m.started_at, r.start_at)) > v_len * 0.5
   limit 1;
  if v_dup is not null then
    update public.sparvid_self_requests set status = 'accepted', responded_at = now(), match_id = v_dup where id = r.id;
    return jsonb_build_object('ok', true, 'status', 'done', 'same', true);
  end if;
  if r.origin <> 'live' then
    select c.cover_sec into v_cover from public._sparvid_after_cover(r.branch_name, r.start_at, r.end_at) c;
    if coalesce(v_cover, 0) < v_len * 0.9 then
      update public.sparvid_self_requests set status = 'expired', responded_at = now() where id = r.id;
      return jsonb_build_object('ok', false, 'status', 'gone');
    end if;
  end if;
  v_match := public._sparvid_after_create_match(r.branch_name, r.requester, me, r.start_at, r.end_at, r.requester, null);
  if r.origin = 'live' then
    update public.sparring_matches set started_via = 'member' where id = (v_match->>'id')::uuid;
  end if;
  update public.sparvid_self_requests set status = 'accepted', responded_at = now(), match_id = (v_match->>'id')::uuid where id = r.id;
  perform public._sparvid_notify(r.requester, '🎥 ' || public._sparvid_name(me) || ' 님이 확인했어요 · 영상을 만들고 있어요',
            v_when || ' · 다 되면 두 분 「내 영상」에 들어와요', '/missions?selfrec=1');
  return jsonb_build_object('ok', true, 'status', 'done', 'match', v_match);
end $$;

-- 9) 촬영 상태 — 지금 찍기 표시도 「촬영 중」(source 'mark') · 경기 촬영은 source 'match'
create or replace function public.sparvid_self_status()
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare
  me uuid := auth.uid();
  v_branch text;
  v_kind text;
  v_ok boolean;
  v_live jsonb;
  v_in jsonb;
  v_out jsonb;
  v_after jsonb;
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  perform public._sparvid_self_autoclose();
  select p.branch_name, p.account_kind, coalesce(p.is_approved, false) into v_branch, v_kind, v_ok
    from public.profiles p where p.user_id = me order by (p.merged_into is null) desc limit 1;
  if coalesce(v_branch, '') = '' or coalesce(v_kind, '') = 'guardian' or not v_ok then
    return jsonb_build_object('available', false);
  end if;
  select jsonb_build_object('id', m.id, 'source', 'match', 'match_code', m.match_code, 'kind', case when m.user_b is null then 'mitt' else 'sparring' end,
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
  if v_live is null then
    select jsonb_build_object(
             'id', k.id, 'source', 'mark', 'match_code', null, 'kind', k.kind,
             'started_at', k.started_at, 'rounds', 6, 'round_sec', 300, 'rest_sec', 0,
             'ends_at_est', k.started_at + interval '30 minutes',
             'a_name', public._sparvid_name(coalesce(k.member, k.user_id)),
             'b_name', case when k.kind = 'sparring' then public._sparvid_name(k.partner) end,
             'film_ok', public._sparvid_film_check(coalesce(k.member, k.user_id)) is null
                        and (k.partner is null or public._sparvid_film_check(k.partner) is null),
             'started_via', 'member',   -- 화면은 「끝을 누를 때까지」 시계(코치님이 회원 미트를 찍어도)
             'can_end', true,
             'for_member', k.member is not null,
             'audio', case
                        when k.kind = 'sparring' then public._sparvid_audio_consent_sparring(k.user_id)
                                                      and public._sparvid_audio_consent_sparring(k.partner)
                        when k.member is not null then public._sparvid_audio_consent(k.member) and public._sparvid_audio_consent(k.user_id)
                        else public._sparvid_audio_consent(k.user_id) and (k.holder is null or public._sparvid_audio_consent(k.holder))
                      end,
             'holder_name', case when k.member is not null then public._sparvid_staff_name(k.user_id)
                                 when k.holder is not null then public._sparvid_staff_name(k.holder) end)
      into v_live
      from public.sparvid_live_marks k
     where k.status = 'live' and (k.user_id = me or k.partner = me or k.member = me)
     order by k.started_at desc limit 1;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'from_name', public._sparvid_name(r.requester), 'kind', r.kind,
           'mode', r.mode, 'origin', r.origin, 'start_at', r.start_at, 'end_at', r.end_at,
           'rounds', r.rounds, 'round_sec', r.round_sec, 'rest_sec', r.rest_sec, 'created_at', r.created_at,
           'expires_at', r.created_at + case when r.mode = 'after' then interval '24 hours' else interval '3 minutes' end)
           order by r.created_at desc), '[]'::jsonb)
    into v_in
    from public.sparvid_self_requests r where r.partner = me and r.status = 'pending';
  select jsonb_build_object('id', r.id, 'partner_name', public._sparvid_name(r.partner), 'status', r.status,
           'created_at', r.created_at, 'expires_at', r.created_at + interval '3 minutes', 'match_id', r.match_id)
    into v_out
    from public.sparvid_self_requests r
   where r.requester = me and r.kind = 'sparring' and r.mode = 'live'
     and (r.status = 'pending' or r.responded_at > now() - interval '2 minutes')
   order by r.created_at desc limit 1;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id, 'kind', r.kind, 'start_at', r.start_at, 'end_at', r.end_at, 'status', r.status,
           'mine', r.requester = me, 'origin', r.origin,
           'other_name', case when r.requester = me then case when r.partner is null then null else public._sparvid_name(r.partner) end
                              else public._sparvid_name(r.requester) end,
           'holder_name', case when r.holder is null then null else public._sparvid_staff_name(r.holder) end,
           'created_at', r.created_at, 'expires_at', r.created_at + interval '24 hours',
           'film_ok', m.film_ok, 'match_status', m.status, 'video_id', v.id,
           'audio', case when m.id is null then null else public._sparvid_audio_ok(m) end)
           order by r.created_at desc), '[]'::jsonb)
    into v_after
    from (select * from public.sparvid_self_requests x
           where x.mode = 'after' and (x.requester = me or (x.partner = me and x.status = 'accepted'))
             and x.created_at > now() - interval '2 days'
           order by x.created_at desc limit 8) r
    left join public.sparring_matches m on m.id = r.match_id
    left join lateral (select y.id from public.member_videos y
                        where y.match_id = m.id and y.provider = 'storage' and y.status = 'ready'
                        order by y.created_at desc limit 1) v on true;
  return jsonb_build_object(
    'available', public._sparvid_self_branch_ok(v_branch),
    'branch', v_branch,
    'checked_in', public._sparvid_checked_in_today(me, v_branch),
    'staff', public._sparvid_after_staff(me, v_branch),
    'my_block', public._sparvid_film_check(me),
    'audio_me', public._sparvid_audio_consent(me),
    'audio_all_me', public._sparvid_audio_consent_sparring(me),
    'auto_accept', coalesce((select p.auto_accept from public.sparvid_after_prefs p where p.user_id = me), false),
    'incoming', v_in,
    'outgoing', v_out,
    'after', v_after,
    'live', v_live);
end $$;

-- 10) 같이 찍을 사람 — 코치님 · 전체 관리자는 출석 없이도 목록
create or replace function public.sparvid_self_partners()
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
declare
  me uuid := auth.uid();
  v_branch text := public._sparvid_my_branch();
  v_start timestamptz := ((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul';
  v_out jsonb;
  v_coaches jsonb;
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  if v_branch is null
     or not (public._sparvid_checked_in_today(me, v_branch) or public._sparvid_after_staff(me, v_branch)) then
    raise exception '오늘 출석한 뒤에 같이 찍을 회원님을 고를 수 있어요';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('user_id', x.uid, 'name', public._sparvid_name(x.uid),
           'title', x.title, 'audio_ok', public._sparvid_audio_consent(x.uid),
           'audio_all', public._sparvid_audio_consent_sparring(x.uid)) order by x.nm), '[]'::jsonb)
    into v_coaches
    from (select p.user_id as uid, coalesce(nullif(trim(p.staff_title), ''), '코치') as title,
                 coalesce(nullif(trim(p.name), ''), nullif(trim(p.nickname), ''), '') as nm
            from public.profiles p
           where p.branch_name = v_branch and p.merged_into is null and p.user_id <> me
             and public._sparvid_branch_staff(p.user_id, v_branch)
           limit 40) x;
  select coalesce(jsonb_agg(jsonb_build_object('user_id', x.uid, 'name', public._sparvid_name(x.uid), 'checked_in_at', x.at,
           'audio_all', public._sparvid_audio_consent_sparring(x.uid),
           'film_ok', public._sparvid_film_check(x.uid) is null)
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
end $$;

-- 11) 받기 창 — 이미 받은 구간 = 내가 나온 모든 경기(지금 찍기 · 코치님 기록 포함)
create or replace function public.sparvid_after_blocks()
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
declare
  me uuid := auth.uid();
  v_branch text;
  v_kind text;
  v_ok boolean;
  v_staff boolean;
  v_from timestamptz := public._sparvid_after_from();
  v_wins jsonb;
  v_blocks jsonb;
  v_mine jsonb;
  v_last timestamptz;
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  select p.branch_name, p.account_kind, coalesce(p.is_approved, false) into v_branch, v_kind, v_ok
    from public.profiles p where p.user_id = me order by (p.merged_into is null) desc limit 1;
  if coalesce(v_branch, '') = '' or coalesce(v_kind, '') = 'guardian' or not coalesce(v_ok, false)
     or not public._sparvid_self_branch_ok(v_branch) then
    return jsonb_build_object('available', false);
  end if;
  v_staff := public._sparvid_after_staff(me, v_branch);

  -- 내 출석 시간(겹치면 합침) · 코치님 · 전체 관리자는 3일 내내
  with w0 as (
    select ws, we from public._sparvid_after_windows(me, v_branch)
    union all
    select v_from, now() where v_staff
  ), w1 as (
    select ws, we,
           case when max(we) over (order by ws, we rows between unbounded preceding and 1 preceding) >= ws then 0 else 1 end as brk
      from w0
  ), w2 as (
    select ws, we, sum(brk) over (order by ws, we) as grp from w1
  )
  select coalesce(jsonb_agg(jsonb_build_object('start', z.s, 'end', z.e) order by z.s), '[]'::jsonb) into v_wins
    from (select min(ws) as s, max(we) as e from w2 group by grp) z;

  with w as (
    select (x->>'start')::timestamptz as ws, (x->>'end')::timestamptz as we from jsonb_array_elements(v_wins) x
  ), s as (
    select r.seg_start as t, r.seg_start + make_interval(secs => r.seg_sec) as e, r.seg_sec as sec, r.active,
           r.samples, r.hits, r.first_hit_sec as f, r.last_hit_sec as l
      from public.ring_activity_segments r
     where r.branch_name = v_branch and r.present and r.seg_start >= v_from - interval '30 minutes'
  ), a as (
    select s.*, case when lag(s.e) over (order by s.t) is null
                       or s.t - lag(s.e) over (order by s.t) > interval '130 seconds' then 1 else 0 end as brk
      from s where s.active
  ), g as (
    select a.*, sum(a.brk) over (order by a.t) as grp from a
  ), b as (   -- 움직인 조각 덩어리(조각 하나 비어도 이어 봄) · 첫 · 마지막 움직임 앞뒤 20초로 다듬기
    select grp,
           greatest(min(t), (array_agg(t + make_interval(secs => coalesce(f, 0)) order by t))[1] - interval '20 seconds') as bs,
           least(max(e), (array_agg(t + make_interval(secs => coalesce(l, sec)) order by t desc))[1] + interval '20 seconds') as be
      from g group by grp
  ), x as (   -- 내 출석 시간과 겹치는 부분만
    select greatest(b.bs, w.ws) as xs, least(b.be, w.we) as xe
      from b join w on w.ws < b.be and w.we > b.bs
     where least(b.be, w.we) - greatest(b.bs, w.ws) >= interval '30 seconds'
     order by 1 desc
     limit 30
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'start', x.xs, 'end', x.xe,
           'segs', (select coalesce(jsonb_agg(jsonb_build_array(
                        extract(epoch from greatest(s.t, x.xs))::bigint,
                        greatest(1, round(extract(epoch from least(s.e, x.xe) - greatest(s.t, x.xs))))::int,
                        case when not s.active then 0
                             when s.samples > 0 and s.hits >= s.samples * 0.8 then 3
                             when s.samples > 0 and s.hits >= s.samples * 0.4 then 2
                             else 1 end) order by s.t), '[]'::jsonb)
                      from s where s.t < x.xe and s.e > x.xs)
         ) order by x.xs desc), '[]'::jsonb)
    into v_blocks
    from x;

  -- 이미 받았거나 받는 중인 구간 — 내가 나온 모든 경기 · 기다리는 확인 요청
  select coalesce(jsonb_agg(z.j order by z.s desc), '[]'::jsonb) into v_mine from (
    select m.started_at as s,
           jsonb_build_object('start', m.started_at, 'end', coalesce(m.ended_at, m.started_at),
             'kind', case when m.user_b is null then 'mitt' else 'sparring' end,
             'state', case when exists (select 1 from public.member_videos v where v.match_id = m.id and v.provider = 'storage'
                                          and v.status = 'ready') then 'ready'
                           when m.film_ok then 'making' else 'nofilm' end) as j
      from public.sparring_matches m
     where m.status <> 'cancelled' and (m.user_a = me or m.user_b = me)
       and m.started_at >= v_from - interval '1 hour'
    union all
    select r.start_at, jsonb_build_object('start', r.start_at, 'end', r.end_at, 'kind', r.kind, 'state', 'pending')
      from public.sparvid_self_requests r
     where r.mode = 'after' and r.status = 'pending' and (r.requester = me or r.partner = me)
       and r.created_at > now() - interval '24 hours'
  ) z;

  select max(r.seg_start + make_interval(secs => r.seg_sec)) into v_last
    from public.ring_activity_segments r where r.branch_name = v_branch and r.present;

  return jsonb_build_object(
    'available', true, 'branch', v_branch, 'staff', v_staff, 'from', v_from,
    'my_block', public._sparvid_film_check(me),
    'audio_me', public._sparvid_audio_consent(me),
    'audio_all_me', public._sparvid_audio_consent_sparring(me),
    'auto_accept', coalesce((select p.auto_accept from public.sparvid_after_prefs p where p.user_id = me), false),
    'windows', v_wins, 'blocks', v_blocks, 'mine', v_mine, 'last_seg_end', v_last, 'max_sec', 1800);
end $$;

-- 12) 받기 — 겹침 검사도 내가 나온 모든 경기
create or replace function public.sparvid_after_request(_kind text, _start timestamptz, _end timestamptz, _partner uuid default null)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare
  me uuid := auth.uid();
  v_branch text := public._sparvid_my_branch();
  v_staff boolean;
  v_block text;
  v_len numeric;
  v_cover numeric;
  v_act int;
  v_match jsonb;
  v_id uuid;
  v_auto boolean;
  v_when text;
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  perform public._sparvid_self_autoclose();
  if v_branch is null or not public._sparvid_self_branch_ok(v_branch) then raise exception '우리 지점에는 아직 링 카메라가 없어요'; end if;
  if exists (select 1 from public.profiles p where p.user_id = me and coalesce(p.account_kind, '') = 'guardian') then
    raise exception '보호자 계정으로는 영상을 받을 수 없어요';
  end if;
  if _kind is null or _kind not in ('mitt', 'sparring') then raise exception '스파링 또는 미트를 골라 주세요'; end if;
  if _start is null or _end is null or _end <= _start then raise exception '구간을 다시 골라 주세요'; end if;
  v_len := extract(epoch from _end - _start);
  if v_len < 30 then raise exception '30초보다 짧은 구간은 받을 수 없어요'; end if;
  if v_len > 30 * 60 + 5 then raise exception '한 번에 30분까지 받을 수 있어요 · 칸을 줄여 주세요'; end if;
  if _end > now() + interval '5 seconds' then raise exception '아직 끝나지 않은 구간이에요'; end if;
  if _start < public._sparvid_after_from() then raise exception '오늘 · 어제 · 그제 영상만 받을 수 있어요'; end if;
  v_staff := public._sparvid_after_staff(me, v_branch);
  if not v_staff and not exists (select 1 from public._sparvid_after_windows(me, v_branch) w
                                  where w.ws <= _start + interval '30 seconds' and w.we >= _end - interval '30 seconds') then
    raise exception '내가 출석한 시간 안에서만 받을 수 있어요';
  end if;
  v_block := public._sparvid_film_check(me);
  if v_block is not null then
    return jsonb_build_object('ok', false, 'need_consent', true, 'reason', v_block);
  end if;
  select c.cover_sec, c.active_n into v_cover, v_act from public._sparvid_after_cover(v_branch, _start, _end) c;
  if coalesce(v_act, 0) = 0 or coalesce(v_cover, 0) < v_len * 0.9 then
    raise exception '이 구간의 링 영상이 없어요 · 목록을 새로 불러 다시 골라 주세요';
  end if;
  if exists (select 1 from public.sparring_matches m
              where m.status <> 'cancelled' and (m.user_a = me or m.user_b = me)
                and m.started_at < _end and coalesce(m.ended_at, m.started_at) > _start
                and extract(epoch from least(coalesce(m.ended_at, m.started_at), _end) - greatest(m.started_at, _start)) > v_len * 0.5)
     or exists (select 1 from public.sparvid_self_requests r
              where r.mode = 'after' and r.status = 'pending' and (r.requester = me or r.partner = me)
                and r.start_at < _end and r.end_at > _start
                and extract(epoch from least(r.end_at, _end) - greatest(r.start_at, _start)) > v_len * 0.5) then
    raise exception '이미 받았거나 받는 중인 구간이에요 · 받은 확인 요청이 있으면 위에서 답해 주세요';
  end if;
  if (select count(*) from public.sparvid_self_requests r
       where r.requester = me and r.mode = 'after' and r.origin = 'after' and r.created_at > now() - interval '1 day') >= 12 then
    raise exception '오늘은 영상을 너무 많이 받았어요 · 코치님께 말씀해 주세요';
  end if;
  v_when := public._sparvid_after_when(_start, _end);

  if _kind = 'mitt' then
    if _partner is not null and (_partner = me or not public._sparvid_branch_staff(_partner, v_branch)) then
      raise exception '잡아 준 코치님을 다시 골라 주세요';
    end if;
    v_match := public._sparvid_after_create_match(v_branch, me, null, _start, _end, me, _partner);
    insert into public.sparvid_self_requests
      (branch_name, kind, requester, partner, holder, rounds, round_sec, rest_sec, status, match_id, responded_at, mode, start_at, end_at)
    values (v_branch, 'mitt', me, null, _partner, 1, round(v_len)::int, 0, 'accepted', (v_match->>'id')::uuid, now(), 'after', _start, _end);
    return jsonb_build_object('ok', true, 'status', 'done', 'match', v_match, 'when', v_when);
  end if;

  if _partner is null or _partner = me then raise exception '같이 한 사람을 골라 주세요'; end if;
  if not public._sparvid_branch_staff(_partner, v_branch)
     and not exists (select 1 from public._sparvid_after_windows(_partner, v_branch) w where w.ws < _end and w.we > _start) then
    raise exception '그 시간에 출석한 회원님이 아니에요';
  end if;
  select coalesce(p.auto_accept, false) into v_auto from public.sparvid_after_prefs p where p.user_id = _partner;
  v_auto := coalesce(v_auto, false) and public._sparvid_film_check(_partner) is null;
  if v_auto then
    v_match := public._sparvid_after_create_match(v_branch, me, _partner, _start, _end, me, null);
    insert into public.sparvid_self_requests
      (branch_name, kind, requester, partner, rounds, round_sec, rest_sec, status, match_id, responded_at, mode, start_at, end_at)
    values (v_branch, 'sparring', me, _partner, 1, round(v_len)::int, 0, 'accepted', (v_match->>'id')::uuid, now(), 'after', _start, _end);
    perform public._sparvid_notify(_partner,
              '🎥 ' || public._sparvid_name(me) || ' 님과 같이 찍힌 스파링 영상을 받아요',
              v_when || ' · 「자동으로 받기」를 켜 두셨어요 · 영상이 올라오면 다시 알려 드려요',
              '/missions?sparvid=1');
    return jsonb_build_object('ok', true, 'status', 'done', 'auto', true, 'match', v_match,
                              'partner_name', public._sparvid_name(_partner), 'when', v_when);
  end if;
  insert into public.sparvid_self_requests
    (branch_name, kind, requester, partner, rounds, round_sec, rest_sec, mode, start_at, end_at)
  values (v_branch, 'sparring', me, _partner, 1, round(v_len)::int, 0, 'after', _start, _end)
  returning id into v_id;
  perform public._sparvid_notify(_partner,
            '🎥 ' || public._sparvid_name(me) || ' 님이 같이 찍힌 스파링 영상을 받으려고 해요',
            v_when || ' · 확인하면 두 분 「내 영상」에 들어와요(내일 이 시각까지)',
            '/missions?selfrec=' || v_id::text);
  return jsonb_build_object('ok', true, 'status', 'pending', 'request_id', v_id, 'partner_name', public._sparvid_name(_partner),
                            'expires_at', now() + interval '24 hours', 'when', v_when);
end $$;

-- 13) 노트북 올리기 끝 — 끝나고 받은 영상(started_via 'after')은 처음엔 「나만」 · 알림 글에서 「오늘」 빼기(어제 · 그제 영상도 온다)
create or replace function public._sparvid_rec_done(_token text, _code text, _duration numeric default null::numeric)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare
  v_branch text := public._ringcam_key_branch(_token);
  m public.sparring_matches;
  v_path text;
  v_poster text;
  v_kind text;
  v_vid uuid;
  v_after boolean;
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
  v_after := m.started_via = 'after';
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
         case when v_after then false
              else coalesce((select s.video_share_ok from public.sparring_consents s where s.user_id = u.uid
                              order by s.created_at desc limit 1), false) end,
         now()
    from (values (m.user_a), (m.user_b)) as u(uid)
   where u.uid is not null
  on conflict (video_id, user_id) do nothing;
  perform public._sparvid_notify(u.uid,
            case v_kind when 'mitt' then '🥊 미트 영상이 올라왔어요' else '🥊 스파링 영상이 올라왔어요' end,
            case when v_after then '처음엔 나만 보여요 · 「훈련 영상 › 내 영상」에서 보고, 원하면 우리 지점에 공개해요'
                 else '훈련 탭 「훈련 영상」에서 다시 보세요 · 30일 동안 볼 수 있어요' end,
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
end $$;

-- 14) 권한 — 안쪽 함수는 service_role 만 · 회원 함수는 로그인한 사람
revoke all on function public._sparvid_live_finish(uuid, boolean, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public._sparvid_live_finish(uuid, boolean, timestamptz, uuid) to service_role;
revoke all on function public._sparvid_live_busy(uuid) from public, anon, authenticated;
grant execute on function public._sparvid_live_busy(uuid) to service_role;
revoke all on function public.sparvid_live_start(text, uuid, uuid, uuid) from public, anon;
revoke all on function public.sparvid_live_end(uuid, boolean) from public, anon;
revoke all on function public.sparvid_after_mitt_for(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.sparvid_live_start(text, uuid, uuid, uuid) to authenticated;
grant execute on function public.sparvid_live_end(uuid, boolean) to authenticated;
grant execute on function public.sparvid_after_mitt_for(uuid, timestamptz, timestamptz) to authenticated;

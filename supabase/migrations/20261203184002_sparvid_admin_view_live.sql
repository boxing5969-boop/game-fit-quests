-- 전체 관리자 영상 전체 보기 + 회원 「지금 찍기」 다시 (2026-12-03 저녁 · docs/features/64-스파링-영상.md)
--   · 18:24 대표님 「관리자인나는 모든 영상을 볼수있게 해줘」 → 18:3x 「관리자 전체 보기」 선택:
--     「우리 지점」 칸에 모든 지점 · 공개 안 된 영상까지(admin_only = 「관리자만」) · 받기 창은 코치님처럼 3일 내내 모든 구간.
--     재생 권한은 이미 있다(저장소 sparvid_can_view_object → sparvid_staff_of 가 관리자 허용 · _sparvid_viewer_can 은 _dm_kind 'hq').
--   · 18:36 대표님 「예전처럼 수동으로 미트 영상 촬영 혹은 스파링 영상 촬영 처럼 수동으로도 촬영할수있게해줘」:
--     옛 라이브 촬영 함수(sparvid_self_request · respond · end · cancel)는 그대로 쓰고, 라운드 없이 「끝」 누를 때까지(최대 30분 =
--     6 × 300초 · 쉬기 0) — 상대 알림 글만 「끝을 누를 때까지 찍어요(최대 30분)」로. 같이 찍을 사람 목록에 스파링 소리 동의(audio_all).
--   · 「우리 지점」 이름 줄: 미트는 「이름 vs 회원」이 아니라 이름만.

-- 1) 받기 창의 「코치님처럼」 — 그 지점 코치진 또는 전체 관리자
create or replace function public._sparvid_after_staff(_uid uuid, _branch text)
returns boolean language sql stable security definer set search_path to 'public'
as $$
  select _uid is not null
     and (public._sparvid_branch_staff(_uid, _branch)
          or public.has_role(_uid, 'super_admin') or public.has_role(_uid, 'admin'));
$$;

-- 2) 받기 창 — 내 출석 시간 안 덩어리(코치님 · 전체 관리자는 3일 내내)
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

  -- 이미 받았거나 받는 중인 구간(그 칸은 다시 못 고름)
  select coalesce(jsonb_agg(z.j order by z.s desc), '[]'::jsonb) into v_mine from (
    select m.started_at as s,
           jsonb_build_object('start', m.started_at, 'end', coalesce(m.ended_at, m.started_at),
             'kind', case when m.user_b is null then 'mitt' else 'sparring' end,
             'state', case when exists (select 1 from public.member_videos v where v.match_id = m.id and v.provider = 'storage'
                                          and v.status = 'ready') then 'ready'
                           when m.film_ok then 'making' else 'nofilm' end) as j
      from public.sparring_matches m
     where m.started_via = 'after' and m.status <> 'cancelled' and (m.user_a = me or m.user_b = me)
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

-- 3) 받기 창 — 그 구간에 같이 있던 사람(코치님 · 전체 관리자는 출석 없이도 고를 수 있다)
create or replace function public.sparvid_after_partners(_start timestamptz, _end timestamptz)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
declare
  me uuid := auth.uid();
  v_branch text := public._sparvid_my_branch();
  v_people jsonb;
  v_coaches jsonb;
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  if v_branch is null or not public._sparvid_self_branch_ok(v_branch) then raise exception '우리 지점에는 아직 링 카메라가 없어요'; end if;
  if _start is null or _end is null or _end <= _start or _start < public._sparvid_after_from() - interval '1 hour' then
    raise exception '구간을 다시 골라 주세요';
  end if;
  if not public._sparvid_after_staff(me, v_branch)
     and not exists (select 1 from public._sparvid_after_windows(me, v_branch) w where w.ws < _end and w.we > _start) then
    raise exception '내가 출석한 시간 안에서만 고를 수 있어요';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('user_id', x.uid, 'name', public._sparvid_name(x.uid), 'title', x.title,
           'audio_ok', public._sparvid_audio_consent(x.uid), 'audio_all', public._sparvid_audio_consent_sparring(x.uid))
           order by x.nm), '[]'::jsonb)
    into v_coaches
    from (select p.user_id as uid, coalesce(nullif(trim(p.staff_title), ''), '코치') as title,
                 coalesce(nullif(trim(p.name), ''), nullif(trim(p.nickname), ''), '') as nm
            from public.profiles p
           where p.branch_name = v_branch and p.merged_into is null and p.user_id <> me
             and public._sparvid_branch_staff(p.user_id, v_branch)
           limit 40) x;
  select coalesce(jsonb_agg(jsonb_build_object('user_id', x.uid, 'name', public._sparvid_name(x.uid), 'checked_in_at', x.at,
           'audio_all', public._sparvid_audio_consent_sparring(x.uid)) order by x.at desc), '[]'::jsonb)
    into v_people
    from (select a.user_id as uid, min(a.checked_in_at) as at
            from public.attendance_logs a
           where a.branch_name = v_branch and not coalesce(a.is_duplicate, false) and a.user_id <> me
             and a.checked_in_at - interval '10 minutes' < _end
             and least(coalesce(a.ended_at, a.checked_in_at + interval '3 hours') + interval '10 minutes',
                       a.checked_in_at + interval '4 hours') > _start
             and not public._sparvid_branch_staff(a.user_id, v_branch)
             and exists (select 1 from public.profiles p where p.user_id = a.user_id and p.merged_into is null
                           and coalesce(p.account_kind, '') <> 'guardian' and not coalesce(p.is_test_account, false))
           group by a.user_id
           limit 60) x;
  return jsonb_build_object('branch', v_branch, 'people', v_people, 'coaches', v_coaches);
end $$;

-- 4) 받기 — 코치님 · 전체 관리자는 출석 시간 밖 구간도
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
              where m.started_via = 'after' and m.status <> 'cancelled' and (m.user_a = me or m.user_b = me)
                and m.started_at < _end and coalesce(m.ended_at, m.started_at) > _start
                and extract(epoch from least(coalesce(m.ended_at, m.started_at), _end) - greatest(m.started_at, _start)) > v_len * 0.5)
     or exists (select 1 from public.sparvid_self_requests r
              where r.mode = 'after' and r.status = 'pending' and (r.requester = me or r.partner = me)
                and r.start_at < _end and r.end_at > _start
                and extract(epoch from least(r.end_at, _end) - greatest(r.start_at, _start)) > v_len * 0.5) then
    raise exception '이미 받았거나 받는 중인 구간이에요 · 받은 확인 요청이 있으면 위에서 답해 주세요';
  end if;
  if (select count(*) from public.sparvid_self_requests r
       where r.requester = me and r.mode = 'after' and r.created_at > now() - interval '1 day') >= 12 then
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

-- 5) 「우리 지점」 칸 — 전체 관리자는 모든 지점 · 공개 안 된 영상까지(admin_only) · 미트 이름 줄은 이름만
create or replace function public.sparvid_shared_videos_v2(_limit integer default 60)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
declare
  v_me uuid := auth.uid();
  v_branch text;
  v_admin boolean;
  v_out jsonb;
begin
  if v_me is null then raise exception '로그인이 필요해요'; end if;
  v_admin := public.has_role(v_me, 'super_admin') or public.has_role(v_me, 'admin');
  v_branch := public._sparvid_viewer_branch();
  if v_branch is null and not v_admin then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(t.o order by t.rec desc), '[]'::jsonb) into v_out
    from (
      select coalesce(v.recorded_at, v.created_at) as rec,
             jsonb_build_object(
               'video_id', v.id, 'kind', v.kind, 'provider', v.provider, 'external_id', v.external_id,
               'poster_path', v.poster_path, 'caption', v.caption, 'title', v.title,
               'recorded_at', coalesce(v.recorded_at, v.created_at), 'is_upload', v.added_via = 'upload',
               'names', coalesce(
                 (select case when m.user_b is null then public._sparvid_name(m.user_a)
                              else public._sparvid_name(m.user_a) || ' vs ' || public._sparvid_name(m.user_b) end
                    from public.sparring_matches m where m.id = v.match_id),
                 (select string_agg(public._sparvid_name(p.user_id), ' · ') from public.member_video_people p
                   where p.video_id = v.id)),
               'is_mine', exists (select 1 from public.member_video_people p where p.video_id = v.id and p.user_id = v_me),
               'my_share_ok', (select p.share_ok from public.member_video_people p where p.video_id = v.id and p.user_id = v_me),
               'branch_name', v.branch_name,
               'admin_only', not (exists (select 1 from public.member_video_people p where p.video_id = v.id)
                                  and not exists (select 1 from public.member_video_people p
                                                   where p.video_id = v.id and not p.share_ok))
             ) as o
        from public.member_videos v
       where v.status = 'ready'
         and (v_admin
              or (v.branch_name = v_branch
                  and exists (select 1 from public.member_video_people p where p.video_id = v.id)
                  and not exists (select 1 from public.member_video_people p where p.video_id = v.id and not p.share_ok)))
       order by coalesce(v.recorded_at, v.created_at) desc
       limit greatest(1, least(coalesce(_limit, 60), 100))
    ) t;
  return v_out;
end $$;

-- 6) 지금 찍기 — 같이 찍을 사람(오늘 출석한 회원 · 우리 지점 코치님)에 스파링 소리 동의(audio_all)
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
  if v_branch is null or not public._sparvid_checked_in_today(me, v_branch) then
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
           'audio_all', public._sparvid_audio_consent_sparring(x.uid))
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

-- 7) 지금 찍기 요청 — 라운드 없이 찍는 판(쉬기 0 · 10분 넘게)이면 상대 알림 글을 「끝을 누를 때까지 찍어요(최대 N분)」로
create or replace function public.sparvid_self_request(_kind text, _partner uuid default null, _rounds integer default 3,
                                                       _round_sec integer default 120, _rest_sec integer default 60)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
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
   where requester = me and status = 'pending' and mode = 'live';
  insert into public.sparvid_self_requests (branch_name, kind, requester, partner, rounds, round_sec, rest_sec)
  values (v_branch, 'sparring', me, _partner, v_r, v_rs, v_rest)
  returning id into v_id;
  insert into public.notifications (user_id, title, body, link)
  values (_partner, '🎥 ' || public._sparvid_name(me) || ' 님이 스파링 영상 촬영을 요청했어요',
          case when v_rest = 0 and v_r * v_rs >= 600
               then '끝을 누를 때까지 찍어요(최대 ' || (v_r * v_rs / 60) || '분)'
               else v_r || '라운드 · ' || (v_rs / 60) || '분' || case when v_rs % 60 > 0 then ' ' || (v_rs % 60) || '초' else '' end
          end || ' · 수락하면 바로 촬영돼요(3분 안)',
          '/missions?selfrec=' || v_id);
  return jsonb_build_object('ok', true, 'status', 'pending', 'request_id', v_id, 'partner_name', public._sparvid_name(_partner),
                            'expires_at', now() + interval '3 minutes');
end $$;

-- 8) 권한 — 안쪽 함수는 service_role 만 (나머지는 create or replace 라 그대로)
revoke all on function public._sparvid_after_staff(uuid, text) from public, anon, authenticated;
grant execute on function public._sparvid_after_staff(uuid, text) to service_role;

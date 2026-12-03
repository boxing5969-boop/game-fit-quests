-- 스파링 · 미트 영상 「운동 끝나고 받기」 + 스파링 소리 (2026-12-03 대표님 「해줘 기존에 미트영상 촬영 혹은 스파링영상 촬영 선택할수있게 해주고」
--   · 12:48 「스파링소리도 넣자 모두동의하면 넣기 해서」 · docs/features/64-스파링-영상.md 「운동 끝나고 받기」)
--
-- 운동 중에는 폰을 꺼내지 않는다. 링 카메라는 늘 녹화하고, 노트북 도우미(1.7)가 2분 조각마다 링 가운데 움직임 수를 올린다
-- (ring_activity_segments). 운동이 끝나면 회원이 앱 「훈련 영상 › 받기」에서 내 출석 시간 안에 링에서 움직임이 있었던 구간을 골라
-- 미트(바로) · 스파링(같이 한 사람이 한 번 확인 · 또는 그 사람이 「자동으로 받기」를 켰으면 바로)을 받는다.
-- 받으면 지금 있는 경기 표(sparring_matches · started_via 'after' · 시작 · 끝 시각을 고른 대로 · 상태 done)에 한 줄 →
-- 노트북 자동 올리기(sparvid_recorder_feed_v2 → match_upload.py)가 원본에서 그 시간만 잘라 「내 영상」(30일).
-- 원본이 남아 있는 구간만 받는다(도우미가 지운 조각은 present=false).
--
-- 스파링 소리: 같이 나온 두 사람이 모두 「영상 소리」 새 판(sa2 = 미트 · 스파링)에 동의했을 때만(코치님이 기록한 스파링은 그 코치님도).
-- 미트는 그대로(sa1 · sa2 모두 인정). 지금까지 소리 동의 0명이라 다시 받을 사람은 없다.

-- 1) 링 카메라 움직임 조각 — 노트북 도우미가 올린다(열쇠 · ringcam_activity_push). 4일 지나면 지운다.
create table if not exists public.ring_activity_segments (
  branch_name text not null,
  seg_start timestamptz not null,
  seg_sec int not null check (seg_sec between 1 and 1200),
  samples int not null default 0,
  hits int not null default 0,
  active boolean not null default false,
  first_hit_sec int,
  last_hit_sec int,
  present boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (branch_name, seg_start)
);
alter table public.ring_activity_segments enable row level security;   -- 함수로만
revoke all on public.ring_activity_segments from public, anon, authenticated;

-- 2) 같이 찍힌 영상 자동으로 받기(스파링 상대가 받으면 묻지 않고 나도)
create table if not exists public.sparvid_after_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  auto_accept boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.sparvid_after_prefs enable row level security;
revoke all on public.sparvid_after_prefs from public, anon, authenticated;

-- 3) 요청 · 경기 칸
alter table public.sparvid_self_requests add column if not exists mode text not null default 'live';
alter table public.sparvid_self_requests add column if not exists start_at timestamptz;
alter table public.sparvid_self_requests add column if not exists end_at timestamptz;
alter table public.sparvid_self_requests add column if not exists holder uuid;
alter table public.sparvid_self_requests drop constraint if exists sparvid_self_requests_mode_check;
alter table public.sparvid_self_requests add constraint sparvid_self_requests_mode_check check (mode in ('live', 'after'));
alter table public.sparvid_self_requests drop constraint if exists sparvid_self_requests_after_range_chk;
alter table public.sparvid_self_requests add constraint sparvid_self_requests_after_range_chk
  check (mode = 'live' or (start_at is not null and end_at is not null and end_at > start_at));

alter table public.sparring_matches drop constraint if exists sparring_matches_started_via_check;
alter table public.sparring_matches add constraint sparring_matches_started_via_check
  check (started_via in ('coach', 'member', 'after'));

-- 4) 작은 도우미 함수
create or replace function public._sparvid_after_from()
returns timestamptz language sql stable
as $$
  -- 받을 수 있는 날 = 오늘 · 어제 · 그제 (원본은 노트북에 7일 · 디스크 바닥 20GB)
  select (((now() at time zone 'Asia/Seoul')::date - 2)::timestamp at time zone 'Asia/Seoul');
$$;

create or replace function public._sparvid_after_when(_s timestamptz, _e timestamptz)
returns text language sql stable
as $$
  select case ((_s at time zone 'Asia/Seoul')::date - (now() at time zone 'Asia/Seoul')::date)
           when 0 then '오늘' when -1 then '어제'
           else to_char(_s at time zone 'Asia/Seoul', 'FMMM"월" FMDD"일"') end
         || ' ' || to_char(_s at time zone 'Asia/Seoul', 'HH24:MI') || '~' || to_char(_e at time zone 'Asia/Seoul', 'HH24:MI');
$$;

-- 내 출석 시간(최근 3일) — 출석 10분 전 ~ 운동 끝(없으면 출석 + 3시간) + 10분 · 한 번에 4시간까지
create or replace function public._sparvid_after_windows(_uid uuid, _branch text)
returns table (ws timestamptz, we timestamptz)
language sql stable security definer set search_path to 'public'
as $$
  select x.ws, x.we from (
    select greatest(a.checked_in_at - interval '10 minutes', public._sparvid_after_from()) as ws,
           least(coalesce(a.ended_at, a.checked_in_at + interval '3 hours') + interval '10 minutes',
                 a.checked_in_at + interval '4 hours', now()) as we
      from public.attendance_logs a
     where a.user_id = _uid and a.branch_name = _branch and not coalesce(a.is_duplicate, false)
       and a.checked_in_at >= public._sparvid_after_from() - interval '4 hours'
       and a.checked_in_at <= now()
  ) x
  where x.we > x.ws;
$$;

-- 그 구간에 남아 있는 원본 초 · 움직인 조각 수
create or replace function public._sparvid_after_cover(_branch text, _s timestamptz, _e timestamptz)
returns table (cover_sec numeric, active_n int)
language sql stable security definer set search_path to 'public'
as $$
  select coalesce(sum(extract(epoch from least(r.seg_start + make_interval(secs => r.seg_sec), _e) - greatest(r.seg_start, _s))), 0)::numeric,
         (count(*) filter (where r.active))::int
    from public.ring_activity_segments r
   where r.branch_name = _branch and r.present
     and r.seg_start < _e and r.seg_start + make_interval(secs => r.seg_sec) > _s;
$$;

-- 5) 영상 소리 — sa1 = 미트만(12-02) · sa2 = 미트 · 스파링(12-03). 미트는 둘 다 인정, 스파링은 sa2 만.
create or replace function public._sparvid_audio_consent(_uid uuid)
returns boolean language sql stable security definer set search_path to 'public'
as $$
  select _uid is not null
     and coalesce(public._sparvid_age(_uid), 99) >= 18
     and not coalesce((select s.is_minor from public.sparring_consents s
                        where s.user_id = _uid order by s.created_at desc limit 1), false)
     and exists (select 1 from public.sparvid_audio_consents a
                  where a.user_id = _uid and a.ok and a.revoked_at is null and a.terms in ('sa1', 'sa2'));
$$;

create or replace function public._sparvid_audio_consent_sparring(_uid uuid)
returns boolean language sql stable security definer set search_path to 'public'
as $$
  select public._sparvid_audio_consent(_uid)
     and exists (select 1 from public.sparvid_audio_consents a
                  where a.user_id = _uid and a.ok and a.revoked_at is null and a.terms = 'sa2');
$$;

-- 이 경기 영상에 소리를 넣나 — 미트: 회원 + 잡아 주는 코치님 / 스파링: 두 사람 모두(sa2) + 기록한 코치님(코치 기록이면)
create or replace function public._sparvid_audio_ok(m public.sparring_matches)
returns boolean language sql stable security definer set search_path to 'public'
as $$
  select coalesce(m.film_ok, false) and m.status <> 'cancelled'
     and public._sparvid_film_check(m.user_a) is null
     and case
           when m.user_b is null then
             public._sparvid_audio_consent(m.user_a)
             and (public._sparvid_audio_holder(m) is null
                  or public._sparvid_audio_holder(m) = m.user_a
                  or public._sparvid_audio_consent(public._sparvid_audio_holder(m)))
           else
             public._sparvid_film_check(m.user_b) is null
             and public._sparvid_audio_consent_sparring(m.user_a)
             and public._sparvid_audio_consent_sparring(m.user_b)
             and (public._sparvid_audio_holder(m) is null
                  or public._sparvid_audio_holder(m) in (m.user_a, m.user_b)
                  or public._sparvid_audio_consent_sparring(public._sparvid_audio_holder(m)))
         end;
$$;

create or replace function public.sparvid_audio_my()
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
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
    'sparring', public._sparvid_audio_consent_sparring(v_me),
    'can', coalesce(v_kind, '') <> 'guardian' and coalesce(v_age, 99) >= 18 and not coalesce(v_minor, false),
    'reason', case when coalesce(v_kind, '') = 'guardian' then '보호자 계정은 켤 수 없어요'
                   when coalesce(v_age, 99) < 18 or coalesce(v_minor, false) then '만 18세 이상만 켤 수 있어요' end,
    'staff', public._sparvid_branch_staff(v_me, v_branch),
    'agreed_at', case when coalesce(a.ok, false) and a.revoked_at is null then a.agreed_at end,
    'terms', coalesce(a.terms, 'sa2'),
    'terms_now', 'sa2');
end $$;

-- 화면이 보여 준 글 판을 함께 받는다(옛 화면은 판 없이 → sa1 = 미트만). 지금 화면은 sa2.
drop function if exists public.sparvid_audio_set(boolean);
create or replace function public.sparvid_audio_set(_ok boolean, _terms text default 'sa1')
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare
  v_me uuid := auth.uid();
  v_ok boolean := coalesce(_ok, false);
  v_terms text := case when _terms in ('sa1', 'sa2') then _terms else 'sa1' end;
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
  values (v_me, v_ok, v_terms, case when v_ok then now() end, case when v_ok then null else now() end, now())
  on conflict (user_id) do update
     set ok = excluded.ok,
         terms = excluded.terms,
         agreed_at = case when excluded.ok then now() else c.agreed_at end,
         revoked_at = case when excluded.ok then null else now() end,
         updated_at = now();
  insert into public.sparvid_audio_consent_log (user_id, ok, terms) values (v_me, v_ok, v_terms);
  return jsonb_build_object('ok', true, 'on', public._sparvid_audio_consent(v_me),
                            'sparring', public._sparvid_audio_consent_sparring(v_me), 'changed', v_was is distinct from v_ok);
end $$;

-- 유튜브 보관 켜기 — 글 판 sv5(소리는 나온 사람이 모두 소리에 동의한 영상만 · 2026-12-03)
create or replace function public.sparvid_yt_consent_set(_ok boolean)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare
  v_me uuid := auth.uid();
  v_ok boolean := coalesce(_ok, false);
  s public.sparring_consents;
begin
  if v_me is null then raise exception '로그인이 필요해요'; end if;
  select * into s from public.sparring_consents
   where user_id = v_me
   order by created_at desc
   limit 1
   for update;
  if not found then raise exception '스파링 동의서를 먼저 써 주세요'; end if;
  if v_ok then
    if public._sparvid_film_check(v_me) is not null then
      raise exception '영상 촬영에 동의한 회원만 켤 수 있어요';
    end if;
    if coalesce(s.is_minor, false) or coalesce(public._sparvid_age(v_me), 99) < 18 then
      raise exception '만 18세 이상 회원만 켤 수 있어요';
    end if;
  end if;
  if coalesce(s.video_youtube_ok, false) = v_ok then
    return jsonb_build_object('ok', true, 'on', v_ok, 'changed', false);
  end if;
  update public.sparring_consents
     set video_youtube_ok = v_ok,
         video_terms = case when v_ok then 'sv5' else video_terms end,
         video_agreed_at = case when v_ok then now() else video_agreed_at end
   where id = s.id;
  insert into public.sparvid_yt_consent_log (user_id, consent_id, ok, via, terms)
  values (v_me, s.id, v_ok, 'toggle', 'sv5');
  return jsonb_build_object('ok', true, 'on', v_ok, 'changed', true);
end $$;

-- 6) 끝나고 받은 경기 한 줄 — 오늘 번호 · 고른 시작 · 끝 · 바로 done(노트북이 1분 안에 집어 간다)
create or replace function public._sparvid_after_create_match(_branch text, _a uuid, _b uuid, _start timestamptz, _end timestamptz,
                                                               _by uuid, _holder uuid)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare
  v_date date := (now() at time zone 'Asia/Seoul')::date;
  v_seq int;
  v_code text;
  v_fa text;
  v_fb text;
  m public.sparring_matches;
begin
  perform pg_advisory_xact_lock(hashtext('sparvid:' || _branch || ':' || v_date::text));
  select coalesce(max(x.seq), 0) + 1 into v_seq
    from public.sparring_matches x where x.branch_name = _branch and x.match_date = v_date;
  v_code := public._sparvid_branch_code(_branch) || '-' || to_char(v_date, 'YYMMDD') || '-' || lpad(v_seq::text, 2, '0');
  v_fa := public._sparvid_film_check(_a);
  v_fb := case when _b is null then null else public._sparvid_film_check(_b) end;
  insert into public.sparring_matches
    (match_code, branch_name, match_date, seq, user_a, user_b, film_ok, film_block, rounds, round_sec, rest_sec,
     started_at, ended_at, status, recorded_by, started_via, holder_id)
  values
    (v_code, _branch, v_date, v_seq, _a, _b, v_fa is null and v_fb is null,
     case when v_fa is null and v_fb is null then null
          else jsonb_strip_nulls(jsonb_build_object('a', v_fa, 'b', v_fb)) end,
     1, greatest(1, least(round(extract(epoch from _end - _start))::int, 7200)), 0,
     _start, _end, 'done', _by, 'after', _holder)
  returning * into m;
  return jsonb_build_object(
    'id', m.id, 'match_code', m.match_code, 'seq', m.seq, 'kind', case when _b is null then 'mitt' else 'sparring' end,
    'film_ok', m.film_ok, 'start', m.started_at, 'end', m.ended_at,
    'a_name', public._sparvid_name(_a), 'b_name', case when _b is null then null else public._sparvid_name(_b) end,
    'holder_name', case when _holder is null then null else public._sparvid_staff_name(_holder) end,
    'audio', public._sparvid_audio_ok(m));
end $$;

-- 7) 노트북 도우미 → 움직임 조각(바뀐 조각만 · 30분마다 남아 있는 조각 목록 전체)
--    _segs = [{t: 시작(유닉스 초), d: 길이(초), n: 표본, h: 기준을 넘은 수, a: 움직임 있음, f: 첫 움직임(초), l: 마지막 움직임(초)}]
--    _present + _since = 그 시각 뒤로 노트북에 남아 있는 조각(유닉스 초) — 목록에 없는 조각은 지워진 것
create or replace function public.ringcam_activity_push(_token text, _segs jsonb default '[]'::jsonb,
                                                        _present bigint[] default null, _since bigint default null)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare
  v_branch text := public._ringcam_key_branch(_token);
  v_segs jsonb := coalesce(_segs, '[]'::jsonb);
  v_saved int := 0;
  v_gone int := 0;
begin
  if jsonb_typeof(v_segs) <> 'array' or jsonb_array_length(v_segs) > 800 or pg_column_size(v_segs) > 400000 then
    raise exception 'bad segs';
  end if;
  if _present is not null and cardinality(_present) > 6000 then raise exception 'bad present'; end if;
  with x as (
    select to_timestamp((e->>'t')::numeric::bigint) as t,
           greatest(1, least(coalesce((e->>'d')::numeric::int, 120), 1200)) as d,
           greatest(0, least(coalesce((e->>'n')::numeric::int, 0), 100000)) as n,
           greatest(0, least(coalesce((e->>'h')::numeric::int, 0), 100000)) as h,
           coalesce((e->>'a')::boolean, false) as a,
           case when jsonb_typeof(e->'f') = 'number' then greatest(0, least((e->>'f')::numeric, 1200))::int end as f,
           case when jsonb_typeof(e->'l') = 'number' then greatest(0, least((e->>'l')::numeric, 1200))::int end as l
      from jsonb_array_elements(v_segs) e
     where jsonb_typeof(e) = 'object' and jsonb_typeof(e->'t') = 'number'
  ), y as (
    select distinct on (t) * from x
     where t > now() - interval '4 days' and t < now() + interval '10 minutes'
     order by t
  ), up as (
    insert into public.ring_activity_segments as r
      (branch_name, seg_start, seg_sec, samples, hits, active, first_hit_sec, last_hit_sec, present, updated_at)
    select v_branch, t, d, n, h, a, f, l, true, now() from y
    on conflict (branch_name, seg_start) do update
       set seg_sec = excluded.seg_sec, samples = excluded.samples, hits = excluded.hits, active = excluded.active,
           first_hit_sec = excluded.first_hit_sec, last_hit_sec = excluded.last_hit_sec, present = true, updated_at = now()
    returning 1
  )
  select count(*) into v_saved from up;
  if _present is not null and _since is not null then
    update public.ring_activity_segments r set present = false, updated_at = now()
     where r.branch_name = v_branch and r.present and r.seg_start >= to_timestamp(_since)
       and extract(epoch from r.seg_start)::bigint not in (select unnest(_present));
    get diagnostics v_gone = row_count;
  end if;
  delete from public.ring_activity_segments where seg_start < now() - interval '4 days';
  return jsonb_build_object('ok', true, 'saved', v_saved, 'gone', v_gone, 'now', now());
end $$;

-- 8) 회원 — 내 출석 시간 안에 링에서 움직임이 있었던 구간(최근 3일 · 새것부터 30개)
--    segs = [[시작(유닉스 초), 초, 세기 0~3]] — 앱이 2분 칸으로 보여 주고 회원이 칸을 골라 받는다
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
  v_staff := public._sparvid_branch_staff(me, v_branch);

  -- 내 출석 시간(겹치면 합침) · 코치님은 3일 내내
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

-- 9) 회원 — 그 구간에 같이 있던 사람(그 시간에 출석한 회원 · 우리 지점 코치님)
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
  if not public._sparvid_branch_staff(me, v_branch)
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

-- 10) 회원 — 받기. 미트 = 바로 · 스파링 = 상대가 「자동으로 받기」면 바로, 아니면 상대 확인(하루 안)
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
  v_staff := public._sparvid_branch_staff(me, v_branch);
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

-- 11) 상대 확인(끝나고 받기) — sparvid_self_respond 가 mode 'after' 면 여기로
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
   where m.started_via = 'after' and m.status <> 'cancelled'
     and ((m.user_a = r.requester and m.user_b = me) or (m.user_a = me and m.user_b = r.requester))
     and m.started_at < r.end_at and coalesce(m.ended_at, m.started_at) > r.start_at
     and extract(epoch from least(coalesce(m.ended_at, m.started_at), r.end_at) - greatest(m.started_at, r.start_at)) > v_len * 0.5
   limit 1;
  if v_dup is not null then
    update public.sparvid_self_requests set status = 'accepted', responded_at = now(), match_id = v_dup where id = r.id;
    return jsonb_build_object('ok', true, 'status', 'done', 'same', true);
  end if;
  select c.cover_sec into v_cover from public._sparvid_after_cover(r.branch_name, r.start_at, r.end_at) c;
  if coalesce(v_cover, 0) < v_len * 0.9 then
    update public.sparvid_self_requests set status = 'expired', responded_at = now() where id = r.id;
    return jsonb_build_object('ok', false, 'status', 'gone');
  end if;
  v_match := public._sparvid_after_create_match(r.branch_name, r.requester, me, r.start_at, r.end_at, r.requester, null);
  update public.sparvid_self_requests set status = 'accepted', responded_at = now(), match_id = (v_match->>'id')::uuid where id = r.id;
  perform public._sparvid_notify(r.requester, '🎥 ' || public._sparvid_name(me) || ' 님이 확인했어요 · 영상을 만들고 있어요',
            v_when || ' · 다 되면 두 분 「내 영상」에 들어와요', '/missions?selfrec=1');
  return jsonb_build_object('ok', true, 'status', 'done', 'match', v_match);
end $$;

-- 12) 받은 요청 답하기 — mode 'after' 면 위 함수 · 나머지(라이브 촬영)는 그대로
create or replace function public.sparvid_self_respond(_request uuid, _accept boolean)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare
  me uuid := auth.uid();
  r public.sparvid_self_requests;
  v_block text;
  v_match jsonb;
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  select * into r from public.sparvid_self_requests where id = _request for update;
  if not found or r.partner is distinct from me then raise exception '요청을 찾지 못했어요'; end if;
  if r.mode = 'after' then
    return public._sparvid_after_respond(r, _accept);
  end if;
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
end $$;

-- 13) 자동 닫기 — 라이브 요청 3분 · 끝나고 받기 확인 요청 하루
create or replace function public._sparvid_self_autoclose()
returns integer language plpgsql security definer set search_path to 'public'
as $$
declare n int;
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
  return n;
end $$;

-- 14) 촬영 상태 — 받은 요청에 mode · 구간 · 끝나고 받기 내 요청(after) · 자동 받기 · 스파링 소리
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
           'mode', r.mode, 'start_at', r.start_at, 'end_at', r.end_at,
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
           'mine', r.requester = me,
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
    'staff', public._sparvid_branch_staff(me, v_branch),
    'my_block', public._sparvid_film_check(me),
    'audio_me', public._sparvid_audio_consent(me),
    'audio_all_me', public._sparvid_audio_consent_sparring(me),
    'auto_accept', coalesce((select p.auto_accept from public.sparvid_after_prefs p where p.user_id = me), false),
    'incoming', v_in,
    'outgoing', v_out,
    'after', v_after,
    'live', v_live);
end $$;

-- 15) 같이 찍힌 영상 자동으로 받기 켜기 · 끄기
create or replace function public.sparvid_after_pref_set(_auto boolean)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  insert into public.sparvid_after_prefs (user_id, auto_accept, updated_at) values (me, coalesce(_auto, false), now())
  on conflict (user_id) do update set auto_accept = excluded.auto_accept, updated_at = now();
  return jsonb_build_object('ok', true, 'auto', coalesce(_auto, false));
end $$;

-- 16) 코치님 「오늘 경기」 — 끝나고 받은 경기 표시(started_via) · 잡아 준 코치님
create or replace function public.sparvid_day_matches(_date date default null, _branch text default null)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
declare
  v_branch text := coalesce(nullif(trim(_branch), ''), public._sparvid_my_branch());
  v_date date := coalesce(_date, (now() at time zone 'Asia/Seoul')::date);
  v_out jsonb;
begin
  if not public.sparvid_staff_of(v_branch) then raise exception '코치님 · 지점장님만 볼 수 있어요'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id, 'match_code', m.match_code, 'seq', m.seq, 'status', m.status,
           'started_at', m.started_at, 'ended_at', m.ended_at, 'ends_at_est', public._sparvid_match_end_est(m),
           'rounds', m.rounds, 'round_sec', m.round_sec, 'rest_sec', m.rest_sec,
           'film_ok', m.film_ok, 'film_block', m.film_block,
           'a_id', m.user_a, 'a_name', public._sparvid_name(m.user_a),
           'b_id', m.user_b, 'b_name', public._sparvid_name(m.user_b),
           'started_via', m.started_via,
           'holder_name', case when m.holder_id is null then null else public._sparvid_staff_name(m.holder_id) end,
           'video_id', v.id, 'video_provider', v.provider, 'video_external_id', v.external_id,
           'comment_count', (select count(*) from public.member_video_comments c
                              where c.video_id = v.id and c.status = 'published')
         ) order by m.seq desc), '[]'::jsonb)
    into v_out
    from public.sparring_matches m
    left join lateral (
      select x.* from public.member_videos x
       where x.match_id = m.id and x.status = 'ready' order by x.created_at desc limit 1
    ) v on true
   where m.branch_name = v_branch and m.match_date = v_date;
  return jsonb_build_object('branch', v_branch, 'date', v_date,
                            'branch_code', public._sparvid_branch_code(v_branch), 'matches', v_out);
end $$;

-- 17) 권한 — 안쪽 함수는 service_role 만 · 회원 함수는 로그인한 사람 · 도우미 함수는 열쇠(공개 키로 부름)
revoke all on function public._sparvid_after_from() from public, anon, authenticated;
revoke all on function public._sparvid_after_when(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public._sparvid_after_windows(uuid, text) from public, anon, authenticated;
revoke all on function public._sparvid_after_cover(text, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public._sparvid_audio_consent_sparring(uuid) from public, anon, authenticated;
revoke all on function public._sparvid_after_create_match(text, uuid, uuid, timestamptz, timestamptz, uuid, uuid) from public, anon, authenticated;
revoke all on function public._sparvid_after_respond(public.sparvid_self_requests, boolean) from public, anon, authenticated;
grant execute on function public._sparvid_after_from() to service_role;
grant execute on function public._sparvid_after_when(timestamptz, timestamptz) to service_role;
grant execute on function public._sparvid_after_windows(uuid, text) to service_role;
grant execute on function public._sparvid_after_cover(text, timestamptz, timestamptz) to service_role;
grant execute on function public._sparvid_audio_consent_sparring(uuid) to service_role;
grant execute on function public._sparvid_after_create_match(text, uuid, uuid, timestamptz, timestamptz, uuid, uuid) to service_role;
grant execute on function public._sparvid_after_respond(public.sparvid_self_requests, boolean) to service_role;

revoke all on function public.ringcam_activity_push(text, jsonb, bigint[], bigint) from public;
grant execute on function public.ringcam_activity_push(text, jsonb, bigint[], bigint) to anon, authenticated, service_role;

revoke all on function public.sparvid_after_blocks() from public, anon;
revoke all on function public.sparvid_after_partners(timestamptz, timestamptz) from public, anon;
revoke all on function public.sparvid_after_request(text, timestamptz, timestamptz, uuid) from public, anon;
revoke all on function public.sparvid_after_pref_set(boolean) from public, anon;
revoke all on function public.sparvid_audio_set(boolean, text) from public, anon;
grant execute on function public.sparvid_after_blocks() to authenticated;
grant execute on function public.sparvid_after_partners(timestamptz, timestamptz) to authenticated;
grant execute on function public.sparvid_after_request(text, timestamptz, timestamptz, uuid) to authenticated;
grant execute on function public.sparvid_after_pref_set(boolean) to authenticated;
grant execute on function public.sparvid_audio_set(boolean, text) to authenticated;

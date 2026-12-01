-- ③ 회원님 미트 · 스파링 다시 보기 — 노트북이 경기마다 잘라 우리 저장소에 자동으로 (2026-12-01 18:41 대표님 「다음가자」)
--   계획(대표님 승인): 타이머 「🥊 스파링 기록」에서 경기 시작 · 끝(미트는 회원 한 명) → 노트북이 그 시간만 녹화 파일에서 잘라
--   720p 로 우리 저장소에 올림(유튜브 없음) → 영상 동의한 회원님만 「훈련 영상 › 내 영상」에서 다시 보기 · 코치 피드백 → 30일 보관.
-- 문서: docs/features/64-스파링-영상.md 「노트북 자동 올리기」 · Edge Function sparvid-recorder · 도우미 ring_agent.py 1.3
--
-- 새 칸 · 새 함수만(미리보기 단계 규칙) — sparvid_match_start · sparvid_attach_video · sparvid_recorder_feed 는 그대로.
--   sparring_matches.user_b    NOT NULL 풀기 — user_b 가 비면 미트(회원 한 명 + 코치). 스파링 시작 함수는 지금처럼 두 사람을 요구한다.
--   sparvid_mitt_start         코치진 · 회원 한 명 · 번호는 스파링과 같은 줄(sunreung-261201-03) · 촬영 판정 = 그 회원
--   sparvid_recorder_feed_v2   노트북(anon · 열쇠): 종류(sparring/mitt) · 이미 올렸는지까지
--   _sparvid_rec_begin/done    Edge sparvid-recorder 만(서비스 열쇠): 올릴 경로 · 올린 뒤 member_videos(provider storage · 30일) + 나온 사람 + 알림
--   _sparvid_storage_*         member-videos 보관 끝(노트북 30일 · 직접 올린 영상 90일) · 지운 영상 파일 · 붙지 않은 파일 → Edge 가 지움(크론 하루 한 번)
-- 저장 경로: member-videos/rec/<경기 번호>.mp4 · .jpg(포스터). 보기는 기존 정책 member_videos_select → sparvid_can_view_object
--   (나온 회원 · 그 지점 코치진 · 나온 사람 모두 공개면 같은 지점 회원). 저장소 정책은 새로 만들지 않는다.

-- ── 미트 = user_b 없음 ─────────────────────────────────────────
alter table public.sparring_matches alter column user_b drop not null;

-- ── 코치: 미트 시작 (회원 한 명) ─────────────────────────────────────
create or replace function public.sparvid_mitt_start(
  _member uuid, _rounds integer default 3, _round_sec integer default 120, _rest_sec integer default 60,
  _branch text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_branch text := coalesce(nullif(trim(_branch), ''), public._sparvid_my_branch());
  v_date date := (now() at time zone 'Asia/Seoul')::date;
  v_seq int;
  v_code text;
  v_f text;
  v_id uuid;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  if not public.sparvid_staff_of(v_branch) then raise exception '코치님 · 지점장님만 미트를 기록할 수 있어요'; end if;
  if _member is null then raise exception '미트를 받을 회원을 골라 주세요'; end if;
  perform pg_advisory_xact_lock(hashtext('sparvid:' || v_branch || ':' || v_date::text));
  select coalesce(max(m.seq), 0) + 1 into v_seq
    from public.sparring_matches m where m.branch_name = v_branch and m.match_date = v_date;
  v_code := public._sparvid_branch_code(v_branch) || '-' || to_char(v_date, 'YYMMDD') || '-' || lpad(v_seq::text, 2, '0');
  v_f := public._sparvid_film_check(_member);
  insert into public.sparring_matches
    (match_code, branch_name, match_date, seq, user_a, user_b, film_ok, film_block, rounds, round_sec, rest_sec, recorded_by)
  values
    (v_code, v_branch, v_date, v_seq, _member, null, v_f is null,
     case when v_f is null then null else jsonb_build_object('a', v_f) end,
     greatest(1, least(coalesce(_rounds, 3), 20)),
     greatest(30, least(coalesce(_round_sec, 120), 600)),
     greatest(0, least(coalesce(_rest_sec, 60), 300)),
     auth.uid())
  returning id into v_id;
  return jsonb_build_object(
    'id', v_id, 'match_code', v_code, 'seq', v_seq, 'kind', 'mitt', 'film_ok', v_f is null,
    'a_name', public._sparvid_name(_member), 'b_name', null, 'a_block', v_f, 'b_block', null);
end $$;

-- ── 노트북(anon · 녹화 노트북 열쇠): 그날 경기 · 종류 · 이미 올렸는지 ─────────────
create or replace function public.sparvid_recorder_feed_v2(_token text, _date date default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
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
           'start', m.started_at, 'end', public._sparvid_match_end_est(m), 'ended', m.ended_at is not null,
           'uploaded', exists (select 1 from public.member_videos v where v.match_id = m.id and v.provider = 'storage')
         ) order by m.seq), '[]'::jsonb)
    into v_out
    from public.sparring_matches m
   where m.branch_name = v_branch and m.match_date = v_date;
  return jsonb_build_object('branch_code', public._sparvid_branch_code(v_branch), 'date', v_date, 'matches', v_out);
end $$;

-- ── Edge sparvid-recorder 만(서비스 열쇠): 올리기 전 · 뒤 ─────────────────────
-- 올리기 전: 열쇠의 지점 · 끝난 경기 · 촬영 동의(시작 때 + 지금 다시) · 아직 안 올림(한 번 올렸으면 지웠어도 다시 안 올림)
create or replace function public._sparvid_rec_begin(_token text, _code text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_branch text := public._ringcam_key_branch(_token);
  m public.sparring_matches;
begin
  select * into m from public.sparring_matches where match_code = _code and branch_name = v_branch;
  if not found then raise exception 'no match'; end if;
  if m.status <> 'done' then raise exception 'not done'; end if;
  if not m.film_ok then raise exception 'no consent'; end if;
  if public._sparvid_film_check(m.user_a) is not null
     or (m.user_b is not null and public._sparvid_film_check(m.user_b) is not null) then
    raise exception 'consent changed';
  end if;
  if exists (select 1 from public.member_videos v where v.match_id = m.id and v.provider = 'storage') then
    raise exception 'already';
  end if;
  return jsonb_build_object('code', m.match_code, 'kind', case when m.user_b is null then 'mitt' else 'sparring' end,
                            'path', 'rec/' || m.match_code || '.mp4', 'poster', 'rec/' || m.match_code || '.jpg');
end $$;

-- 올린 뒤: 파일 확인 → 영상(30일) · 나온 사람(공개는 동의서 video_share_ok 그대로) · 알림(밤 10시 ~ 아침 8시는 알림함만)
create or replace function public._sparvid_rec_done(_token text, _code text, _duration numeric default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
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
  return jsonb_build_object('video_id', v_vid, 'kind', v_kind, 'path', v_path, 'poster', v_poster);
end $$;

-- ── 보관 끝 · 지운 영상 · 붙지 않은 파일 (member-videos) ──────────────────────
-- expired = 보관 기간(노트북 30일 · 직접 올린 영상 90일)이 지남 / deleted = 코치 · 신고로 내린 지 하루 지남 /
-- orphan = 어느 영상에도 안 붙은 파일(올리다 끊김 · 등록 안 함) 하루 지남
create or replace function public._sparvid_storage_targets(_limit integer default 300)
returns table(video_id uuid, path text, reason text) language sql stable security definer set search_path = public as $$
  with vids as (
    select v.id, v.external_id, v.poster_path,
           case when v.status <> 'deleted' then 'expired' else 'deleted' end as reason
      from public.member_videos v
     where v.provider = 'storage'
       and ((v.status <> 'deleted' and v.expires_at is not null and v.expires_at < now())
            or (v.status = 'deleted' and coalesce(v.deleted_at, v.created_at) < now() - interval '1 day'))
  ), files as (
    select x.id, p.path, x.reason
      from vids x
      cross join lateral (values (x.external_id), (x.poster_path)) as p(path)
     where p.path is not null
       and exists (select 1 from storage.objects o where o.bucket_id = 'member-videos' and o.name = p.path)
    union all
    select null::uuid, o.name, 'orphan'::text
      from storage.objects o
     where o.bucket_id = 'member-videos' and o.created_at < now() - interval '1 day'
       and not exists (select 1 from public.member_videos v
                        where v.provider = 'storage' and (v.external_id = o.name or v.poster_path = o.name))
  )
  select f.id, f.path, f.reason from files f
   limit greatest(1, least(coalesce(_limit, 300), 1000));
$$;

-- 보관 기간이 지난 영상은 목록에서 내린다(파일은 위 대상으로 지움 · 못 지운 파일은 다음 날 deleted 로 다시)
create or replace function public._sparvid_storage_mark()
returns integer language plpgsql volatile security definer set search_path = public as $$
declare
  n integer;
begin
  update public.member_videos
     set status = 'deleted', deleted_at = now(), delete_reason = coalesce(delete_reason, '보관 기간이 끝나 지움')
   where provider = 'storage' and status <> 'deleted' and expires_at is not null and expires_at < now();
  get diagnostics n = row_count;
  return n;
end $$;

-- 하루 한 번: 할 일이 있을 때만 Edge Function 을 부른다(다른 크론과 같은 x-auto-key)
create or replace function public._sparvid_storage_kick()
returns boolean language plpgsql volatile security definer set search_path = public as $$
begin
  if not exists (select 1 from public._sparvid_storage_targets(1))
     and not exists (select 1 from public.member_videos v
                      where v.provider = 'storage' and v.status <> 'deleted' and v.expires_at < now()) then
    return false;
  end if;
  perform net.http_post(
    url := 'https://whnczhxyjmyywhlfbgsd.supabase.co/functions/v1/sparvid-recorder',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-auto-key', (select value from public.internal_sync_config where key = 'auto_sync_key')),
    body := jsonb_build_object('action', 'cleanup', 'source', 'cron'),
    timeout_milliseconds := 120000);
  return true;
end $$;

-- ── 권한 ─────────────────────────────────────────────────────────
revoke all on function public.sparvid_mitt_start(uuid, integer, integer, integer, text) from public, anon;
grant execute on function public.sparvid_mitt_start(uuid, integer, integer, integer, text) to authenticated;
revoke all on function public.sparvid_recorder_feed_v2(text, date) from public;
grant execute on function public.sparvid_recorder_feed_v2(text, date) to anon, authenticated;
revoke all on function public._sparvid_rec_begin(text, text) from public, anon, authenticated;
revoke all on function public._sparvid_rec_done(text, text, numeric) from public, anon, authenticated;
revoke all on function public._sparvid_storage_targets(integer) from public, anon, authenticated;
revoke all on function public._sparvid_storage_mark() from public, anon, authenticated;
revoke all on function public._sparvid_storage_kick() from public, anon, authenticated;
grant execute on function public._sparvid_rec_begin(text, text) to service_role;
grant execute on function public._sparvid_rec_done(text, text, numeric) to service_role;
grant execute on function public._sparvid_storage_targets(integer) to service_role;
grant execute on function public._sparvid_storage_mark() to service_role;

-- ── 하루 한 번(04:37 KST) 보관 끝난 영상 지우기 ──────────────────────────
do $c$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('sparvid-storage-cleanup', '37 19 * * *', 'select public._sparvid_storage_kick()');
  end if;
end
$c$;

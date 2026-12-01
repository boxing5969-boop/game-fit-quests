-- 링 카메라 10초 영상 (2026-12-01 대표님 「사진이 보이긴 하는데 영상으로 보려면 어떻게 해야 돼? 부드럽게 …」
--   → ① 지금 10초 영상 먼저 · ③ 회원 다시 보기는 다음 — 「추천대로 하자」)
-- docs/features/64-스파링-영상.md 「링 카메라 10초 영상」 · Edge Function ring-clip · 노트북 도우미 ring_agent.py 1.2
--
--   앱 [10초 영상 보기] → ringcam_request(지점, 'clip') → 노트북 도우미가 가져간다(ringcam_agent_sync · 4초마다)
--   → 녹화 중이면 녹화 파일의 마지막 10초 · 아니면 카메라 10초를 720p mp4(소리 없음)로 만든다
--   → Edge Function ring-clip 에 올린다(녹화 노트북 열쇠) → 비공개 저장소 ring-clips 에 지점마다 최신 1개
--   → 앱은 ring-clip 에서 15분짜리 서명 주소를 받아 재생한다(로그인 · ringcam_can_view = 처음엔 대표님만).
--   저장소 정책은 만들지 않는다 — 올리기 · 보기 주소 · 지우기는 모두 Edge Function(서비스 열쇠)만 한다.
--   하루 지난 영상은 크론 ring-clip-cleanup(한 시간마다 · 지울 것이 있을 때만)이 Edge Function 으로 지운다
--   (storage.objects 는 SQL 로 못 지운다 — protect_objects_delete).

-- ── 표 ────────────────────────────────────────────────────────────
alter table public.ring_camera_requests drop constraint if exists ring_camera_requests_kind_chk;
alter table public.ring_camera_requests add constraint ring_camera_requests_kind_chk check (kind in ('snapshot', 'clip'));

alter table public.ring_camera_status
  add column if not exists clip_path text,
  add column if not exists clip_at timestamptz,
  add column if not exists clip_source text,
  add column if not exists clip_seconds numeric(5, 1),
  add column if not exists clip_bytes integer,
  add column if not exists clip_width integer,
  add column if not exists clip_height integer;

-- ── 비공개 저장소 (정책 없음 · 20MB · mp4 만) ────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ring-clips', 'ring-clips', false, 20971520, array['video/mp4'])
on conflict (id) do nothing;

-- ── 노트북 도우미 → Edge Function(서비스 열쇠)만 부른다 ───────────────
-- 올리기 전: 열쇠 → 지점 · 그 지점의 열린 영상 요청인지 · 저장 경로
--   경로 = <지점 짧은 이름>/<KST 시각>-<요청 번호>.mp4 (영문 · 숫자만 — 저장소 이름에 한글을 쓰지 않는다)
create or replace function public._ringcam_clip_begin(_token text, _request_id bigint)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_branch text := public._ringcam_key_branch(_token);
  r public.ring_camera_requests;
begin
  select * into r from public.ring_camera_requests where id = _request_id and branch_name = v_branch;
  if not found or r.kind <> 'clip' or r.status not in ('pending', 'working') then
    raise exception 'no open clip request';
  end if;
  return jsonb_build_object(
    'branch', v_branch,
    'path', public._sparvid_branch_code(v_branch) || '/' || to_char(now() at time zone 'Asia/Seoul', 'YYYYMMDD-HH24MISS')
            || '-' || r.id || '.mp4');
end $$;

-- 올린 뒤: 최신 영상으로 적고 요청을 끝낸다 · 앞 영상 경로를 돌려준다(Edge Function 이 바로 지운다 — 지점마다 1개)
create or replace function public._ringcam_clip_done(_token text, _request_id bigint, _path text, _bytes integer,
                                                    _seconds numeric default null, _source text default null,
                                                    _width integer default null, _height integer default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_branch text := public._ringcam_key_branch(_token);
  v_old text;
begin
  if _path is null or _path !~ '^[a-z0-9]{1,24}/[0-9]{8}-[0-9]{6}-[0-9]{1,19}\.mp4$'
     or split_part(_path, '/', 1) <> public._sparvid_branch_code(v_branch) then
    raise exception 'bad path';
  end if;
  if coalesce(_bytes, 0) < 1000 or _bytes > 20971520 then raise exception 'bad size'; end if;
  perform 1 from public.ring_camera_requests
   where id = _request_id and branch_name = v_branch and kind = 'clip' and status in ('pending', 'working')
   for update;
  if not found then raise exception 'no open clip request'; end if;
  select clip_path into v_old from public.ring_camera_status where branch_name = v_branch for update;
  insert into public.ring_camera_status (branch_name, seen_at, clip_path, clip_at, clip_source, clip_seconds, clip_bytes,
                                         clip_width, clip_height, updated_at)
  values (v_branch, now(), _path, now(), left(coalesce(_source, ''), 60), _seconds, _bytes, _width, _height, now())
  on conflict (branch_name) do update
     set clip_path = excluded.clip_path, clip_at = excluded.clip_at, clip_source = excluded.clip_source,
         clip_seconds = excluded.clip_seconds, clip_bytes = excluded.clip_bytes, clip_width = excluded.clip_width,
         clip_height = excluded.clip_height, seen_at = now(), updated_at = now();
  update public.ring_camera_requests set status = 'done', done_at = now(), note = null where id = _request_id;
  return jsonb_build_object('ok', true, 'branch', v_branch,
                            'old_path', case when v_old is distinct from _path then v_old end);
end $$;

-- ── 하루 지난 영상 지우기 (크론 → Edge Function ring-clip {action:"cleanup"}) ──────
-- 지울 것: 하루 지난 최신 영상 + 어느 지점에도 안 붙은 파일(올리다 끊긴 것 · 한 시간 지난 것)
create or replace function public._ringcam_clip_targets()
returns table(path text, reason text) language sql stable security definer set search_path = public as $$
  select s.clip_path, 'old'::text
    from public.ring_camera_status s
   where s.clip_path is not null and s.clip_at < now() - interval '1 day'
  union all
  select o.name, 'orphan'::text
    from storage.objects o
   where o.bucket_id = 'ring-clips' and o.created_at < now() - interval '1 hour'
     and not exists (select 1 from public.ring_camera_status s2 where s2.clip_path = o.name);
$$;

-- 지운 뒤 칸 비우기
create or replace function public._ringcam_clip_clear(_paths text[])
returns integer language plpgsql volatile security definer set search_path = public as $$
declare
  n integer;
begin
  update public.ring_camera_status
     set clip_path = null, clip_at = null, clip_source = null, clip_seconds = null, clip_bytes = null,
         clip_width = null, clip_height = null, updated_at = now()
   where clip_path = any(coalesce(_paths, '{}'::text[]));
  get diagnostics n = row_count;
  return n;
end $$;

-- 한 시간마다: 지울 것이 있을 때만 Edge Function 을 부른다(다른 크론 함수와 같은 x-auto-key)
create or replace function public._ringcam_clip_kick()
returns boolean language plpgsql volatile security definer set search_path = public as $$
begin
  if not exists (select 1 from public._ringcam_clip_targets()) then return false; end if;
  perform net.http_post(
    url := 'https://whnczhxyjmyywhlfbgsd.supabase.co/functions/v1/ring-clip',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-auto-key', (select value from public.internal_sync_config where key = 'auto_sync_key')),
    body := jsonb_build_object('action', 'cleanup', 'source', 'cron'),
    timeout_milliseconds := 60000);
  return true;
end $$;

-- ── 앱(로그인) ──────────────────────────────────────────────────
-- Edge Function 이 사용자 로그인으로 부른다 — 볼 수 있으면 최신 영상 경로(하루 안), 없으면 null
create or replace function public.ringcam_clip_view(_branch text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  s public.ring_camera_status;
begin
  if not public.ringcam_can_view(_branch) then raise exception '링 카메라는 아직 대표님만 볼 수 있어요'; end if;
  select * into s from public.ring_camera_status where branch_name = _branch;
  if not found or s.clip_path is null or s.clip_at < now() - interval '1 day' then return null; end if;
  return jsonb_build_object('path', s.clip_path, 'at', s.clip_at, 'source', s.clip_source, 'seconds', s.clip_seconds,
                            'bytes', s.clip_bytes, 'width', s.clip_width, 'height', s.clip_height);
end $$;

-- 「지금 화면 보기」(snapshot) · 「10초 영상 보기」(clip) — 같은 종류가 기다리는 중이면 그걸 돌려준다(두 번 눌러도 한 번)
create or replace function public.ringcam_request(_branch text, _kind text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  r public.ring_camera_requests;
  v_kind text := coalesce(nullif(_kind, ''), 'snapshot');
begin
  if v_kind not in ('snapshot', 'clip') then raise exception '모르는 요청이에요'; end if;
  if not public.ringcam_can_view(_branch) then raise exception '링 카메라는 아직 대표님만 볼 수 있어요'; end if;
  if not exists (select 1 from public.ring_camera_status where branch_name = _branch) then
    raise exception '이 지점에 연결된 링 카메라가 없어요';
  end if;
  select * into r from public.ring_camera_requests
   where branch_name = _branch and kind = v_kind and status in ('pending', 'working')
     and requested_at > now() - case when v_kind = 'clip' then interval '120 seconds' else interval '60 seconds' end
   order by id desc limit 1;
  if found then
    return jsonb_build_object('id', r.id, 'kind', r.kind, 'status', r.status, 'requested_at', r.requested_at, 'reused', true);
  end if;
  insert into public.ring_camera_requests (branch_name, kind, requested_by) values (_branch, v_kind, auth.uid()) returning * into r;
  return jsonb_build_object('id', r.id, 'kind', r.kind, 'status', r.status, 'requested_at', r.requested_at, 'reused', false);
end $$;

-- 예전 이름(사진) 그대로 — 지금 배포된 카드가 부른다
create or replace function public.ringcam_request(_branch text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  return public.ringcam_request(_branch, 'snapshot'::text);
end $$;

-- 카드 상태 — 최신 영상(하루 안) · 마지막 요청 4개(종류 · 가져간 시각) 더함
create or replace function public.ringcam_view(_with_image boolean default true)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_out jsonb;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  perform public._ringcam_cleanup();
  select coalesce(jsonb_agg(jsonb_build_object(
           'branch', s.branch_name,
           'branch_code', public._sparvid_branch_code(s.branch_name),
           'agent', s.agent_version,
           'seen_at', s.seen_at,
           'recording', s.recording,
           'info', s.info,
           'snapshot_at', s.snapshot_at,
           'snapshot_source', s.snapshot_source,
           'snapshot_width', s.snapshot_width,
           'snapshot', case when coalesce(_with_image, true) then s.snapshot_jpeg end,
           'clip', case when s.clip_path is not null and s.clip_at > now() - interval '1 day' then
                     jsonb_build_object('at', s.clip_at, 'source', s.clip_source, 'seconds', s.clip_seconds,
                                        'bytes', s.clip_bytes, 'width', s.clip_width, 'height', s.clip_height) end,
           'request', (select jsonb_build_object('id', r.id, 'kind', r.kind, 'status', r.status, 'requested_at', r.requested_at,
                                                 'picked_at', r.picked_at, 'done_at', r.done_at, 'note', r.note)
                         from public.ring_camera_requests r where r.branch_name = s.branch_name order by r.id desc limit 1),
           'requests', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'status', x.status,
                                                   'requested_at', x.requested_at, 'picked_at', x.picked_at,
                                                   'done_at', x.done_at, 'note', x.note) order by x.id desc), '[]'::jsonb)
                          from (select * from public.ring_camera_requests r2
                                 where r2.branch_name = s.branch_name order by r2.id desc limit 4) x)
         ) order by s.branch_name), '[]'::jsonb)
    into v_out
    from public.ring_camera_status s
   where public.ringcam_can_view(s.branch_name);
  return jsonb_build_object('cameras', v_out, 'now', now());
end $$;

-- ── 권한 ─────────────────────────────────────────────────────────
revoke all on function public._ringcam_clip_begin(text, bigint) from public, anon, authenticated;
revoke all on function public._ringcam_clip_done(text, bigint, text, integer, numeric, text, integer, integer) from public, anon, authenticated;
revoke all on function public._ringcam_clip_targets() from public, anon, authenticated;
revoke all on function public._ringcam_clip_clear(text[]) from public, anon, authenticated;
revoke all on function public._ringcam_clip_kick() from public, anon, authenticated;
grant execute on function public._ringcam_clip_begin(text, bigint) to service_role;
grant execute on function public._ringcam_clip_done(text, bigint, text, integer, numeric, text, integer, integer) to service_role;
grant execute on function public._ringcam_clip_targets() to service_role;
grant execute on function public._ringcam_clip_clear(text[]) to service_role;
revoke all on function public.ringcam_clip_view(text) from public, anon;
grant execute on function public.ringcam_clip_view(text) to authenticated;
revoke all on function public.ringcam_request(text, text) from public, anon;
grant execute on function public.ringcam_request(text, text) to authenticated;

-- ── 한 시간마다(47분) 하루 지난 영상 지우기 ────────────────────────────
do $c$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('ring-clip-cleanup', '47 * * * *', 'select public._ringcam_clip_kick()');
  end if;
end
$c$;

-- 링 카메라 확인 (2026-12-01 대표님 「마이복서 153앱에서도 카메라를 확인할 수 있게 해 주고」 · 계획 「다음가자」)
-- docs/features/64-스파링-영상.md 「링 카메라 확인」 · 노트북 도우미 external/sparring-recorder/ring_agent.py
--
--   ring_camera_status    지점마다 한 줄 — 노트북 도우미 상태(켜짐 · 녹화 중 · 디스크 · 줌/노출) + 최신 사진 1장(하루 지나면 지움)
--   ring_camera_requests  앱 「지금 화면 보기」 요청 — 노트북 도우미가 가져가서 사진을 올린다(2분 안에 안 가져가면 expired)
--
-- 노트북 = 녹화 노트북 열쇠(sparring_recorder_keys · sha256)로만 쓴다(로그인 없음 · 그 열쇠의 지점만).
-- 앱 = 처음엔 전체관리자만(ringcam_can_view). 대표님 확인 뒤 sparvid_staff_of(지점 코치 · 지점장)로 넓힌다.
-- 표에 직접 읽기 · 쓰기 없음 — 모두 함수.

create table if not exists public.ring_camera_status (
  branch_name text primary key,
  agent_version text,
  seen_at timestamptz,
  recording boolean not null default false,
  info jsonb not null default '{}'::jsonb,
  snapshot_jpeg text,
  snapshot_at timestamptz,
  snapshot_source text,
  snapshot_width integer,
  updated_at timestamptz not null default now(),
  constraint ring_camera_status_snap_chk check (snapshot_jpeg is null or char_length(snapshot_jpeg) <= 1400000)
);

create table if not exists public.ring_camera_requests (
  id bigint generated always as identity primary key,
  branch_name text not null,
  kind text not null default 'snapshot',
  requested_by uuid,
  requested_at timestamptz not null default now(),
  status text not null default 'pending',
  picked_at timestamptz,
  done_at timestamptz,
  note text,
  constraint ring_camera_requests_kind_chk check (kind in ('snapshot')),
  constraint ring_camera_requests_status_chk check (status in ('pending', 'working', 'done', 'fail', 'expired'))
);
create index if not exists ring_camera_requests_open_idx on public.ring_camera_requests (branch_name, status, requested_at);

alter table public.ring_camera_status enable row level security;
alter table public.ring_camera_requests enable row level security;
revoke all on public.ring_camera_status, public.ring_camera_requests from anon, authenticated;

-- ── 누가 앱에서 보나 — 처음엔 전체관리자만 ───────────────────────────
-- 넓힐 때: `select auth.uid() is not null and (public.has_role(auth.uid(), 'super_admin') or public.sparvid_staff_of(_branch))`
create or replace function public.ringcam_can_view(_branch text)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and public.has_role(auth.uid(), 'super_admin');
$$;

-- ── 안쪽 도우미(밖에서 못 부름) ──────────────────────────────────────
-- 녹화 노트북 열쇠 → 지점. 마지막 사용 시각은 1분에 한 번만 적는다(도우미가 몇 초마다 부름).
create or replace function public._ringcam_key_branch(_token text)
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  k public.sparring_recorder_keys;
begin
  if coalesce(char_length(_token), 0) < 20 then raise exception 'bad key'; end if;
  select * into k from public.sparring_recorder_keys
   where token_sha256 = encode(sha256(convert_to(_token, 'UTF8')), 'hex') and revoked_at is null;
  if not found then raise exception 'bad key'; end if;
  update public.sparring_recorder_keys set last_used_at = now()
   where token_sha256 = k.token_sha256 and (last_used_at is null or last_used_at < now() - interval '1 minute');
  return k.branch_name;
end $$;

-- 하루 지난 사진 지우기 · 안 가져간 요청 닫기 · 7일 지난 요청 지우기
create or replace function public._ringcam_cleanup()
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  update public.ring_camera_status set snapshot_jpeg = null, snapshot_width = null
   where snapshot_jpeg is not null and snapshot_at < now() - interval '1 day';
  update public.ring_camera_requests
     set status = 'expired', done_at = now(), note = coalesce(note, '노트북 도우미가 가져가지 않았어요(꺼져 있나요?)')
   where status in ('pending', 'working') and requested_at < now() - interval '2 minutes';
  delete from public.ring_camera_requests where requested_at < now() - interval '7 days';
end $$;

-- ── 노트북 도우미(열쇠) ────────────────────────────────────────────
-- 몇 초마다: 상태를 적고, 기다리는 「지금 화면」 요청을 가져간다(working).
create or replace function public.ringcam_agent_sync(_token text, _status jsonb default '{}'::jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_branch text := public._ringcam_key_branch(_token);
  v_info jsonb := coalesce(_status, '{}'::jsonb);
  v_reqs jsonb;
begin
  if jsonb_typeof(v_info) <> 'object' or pg_column_size(v_info) > 20000 then raise exception 'bad status'; end if;
  perform public._ringcam_cleanup();
  insert into public.ring_camera_status (branch_name, agent_version, seen_at, recording, info, updated_at)
  values (v_branch, left(v_info ->> 'agent', 40), now(), coalesce(v_info ->> 'recording', '') = 'true', v_info - 'agent', now())
  on conflict (branch_name) do update
     set agent_version = excluded.agent_version, seen_at = excluded.seen_at, recording = excluded.recording,
         info = excluded.info, updated_at = now();
  with picked as (
    update public.ring_camera_requests r set status = 'working', picked_at = now()
     where r.branch_name = v_branch and r.status = 'pending'
     returning r.id, r.kind, r.requested_at
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'requested_at', requested_at) order by id), '[]'::jsonb)
    into v_reqs from picked;
  return jsonb_build_object('branch', v_branch, 'requests', v_reqs, 'now', now());
end $$;

-- 사진 올리기(성공) 또는 실패 알리기 — 최신 1장만 남긴다.
create or replace function public.ringcam_agent_snapshot(_token text, _request_id bigint, _ok boolean, _jpeg_b64 text default null,
                                                        _source text default null, _width integer default null, _note text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_branch text := public._ringcam_key_branch(_token);
  v_bytes bytea;
begin
  if coalesce(_ok, false) then
    if coalesce(char_length(_jpeg_b64), 0) < 100 or char_length(_jpeg_b64) > 1400000 then raise exception 'bad image size'; end if;
    v_bytes := decode(_jpeg_b64, 'base64');
    if substring(v_bytes from 1 for 3) <> '\xffd8ff'::bytea then raise exception 'not a jpeg'; end if;
    insert into public.ring_camera_status (branch_name, seen_at, snapshot_jpeg, snapshot_at, snapshot_source, snapshot_width, updated_at)
    values (v_branch, now(), _jpeg_b64, now(), left(coalesce(_source, ''), 60), _width, now())
    on conflict (branch_name) do update
       set snapshot_jpeg = excluded.snapshot_jpeg, snapshot_at = excluded.snapshot_at, snapshot_source = excluded.snapshot_source,
           snapshot_width = excluded.snapshot_width, seen_at = now(), updated_at = now();
  end if;
  if _request_id is not null then
    update public.ring_camera_requests
       set status = case when coalesce(_ok, false) then 'done' else 'fail' end, done_at = now(), note = left(_note, 300)
     where id = _request_id and branch_name = v_branch and status in ('pending', 'working');
  end if;
  return jsonb_build_object('ok', true, 'branch', v_branch);
end $$;

-- ── 앱(로그인) ──────────────────────────────────────────────────
-- 내가 볼 수 있는 링 카메라(없으면 빈 목록 → 카드 안 보임). 사진은 base64 JPEG.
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
           'request', (select jsonb_build_object('id', r.id, 'status', r.status, 'requested_at', r.requested_at,
                                                 'done_at', r.done_at, 'note', r.note)
                         from public.ring_camera_requests r where r.branch_name = s.branch_name order by r.id desc limit 1)
         ) order by s.branch_name), '[]'::jsonb)
    into v_out
    from public.ring_camera_status s
   where public.ringcam_can_view(s.branch_name);
  return jsonb_build_object('cameras', v_out, 'now', now());
end $$;

-- 「지금 화면 보기」 — 1분 안에 같은 지점 요청이 기다리는 중이면 그걸 돌려준다(두 번 눌러도 한 번).
create or replace function public.ringcam_request(_branch text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  r public.ring_camera_requests;
begin
  if not public.ringcam_can_view(_branch) then raise exception '링 카메라는 아직 대표님만 볼 수 있어요'; end if;
  if not exists (select 1 from public.ring_camera_status where branch_name = _branch) then
    raise exception '이 지점에 연결된 링 카메라가 없어요';
  end if;
  select * into r from public.ring_camera_requests
   where branch_name = _branch and status in ('pending', 'working') and requested_at > now() - interval '60 seconds'
   order by id desc limit 1;
  if found then
    return jsonb_build_object('id', r.id, 'status', r.status, 'requested_at', r.requested_at, 'reused', true);
  end if;
  insert into public.ring_camera_requests (branch_name, kind, requested_by) values (_branch, 'snapshot', auth.uid()) returning * into r;
  return jsonb_build_object('id', r.id, 'status', r.status, 'requested_at', r.requested_at, 'reused', false);
end $$;

-- ── 권한 ─────────────────────────────────────────────────────────
revoke all on function public.ringcam_can_view(text) from public, anon;
grant execute on function public.ringcam_can_view(text) to authenticated;
revoke all on function public._ringcam_key_branch(text) from public, anon, authenticated;
revoke all on function public._ringcam_cleanup() from public, anon, authenticated;
revoke all on function public.ringcam_agent_sync(text, jsonb) from public;
grant execute on function public.ringcam_agent_sync(text, jsonb) to anon, authenticated;
revoke all on function public.ringcam_agent_snapshot(text, bigint, boolean, text, text, integer, text) from public;
grant execute on function public.ringcam_agent_snapshot(text, bigint, boolean, text, text, integer, text) to anon, authenticated;
revoke all on function public.ringcam_view(boolean) from public, anon;
grant execute on function public.ringcam_view(boolean) to authenticated;
revoke all on function public.ringcam_request(text) from public, anon;
grant execute on function public.ringcam_request(text) to authenticated;

-- ── 한 시간마다 하루 지난 사진 지우기(도우미 · 앱이 안 불러도) ─────────────
do $c$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('ringcam-cleanup', '17 * * * *', 'select public._ringcam_cleanup()');
  end if;
end
$c$;

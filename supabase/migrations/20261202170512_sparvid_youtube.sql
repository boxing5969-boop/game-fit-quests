-- 스파링 영상 유튜브 자동 보관 (2026-12-02 대표님 「이거진행하자」 — 유튜브 Data API 2026-11-02 정책 바뀜 뒤)
--   docs/features/64-스파링-영상.md 「유튜브 자동 보관」 · Edge supabase/functions/sparvid-youtube/index.ts
--   · 링 카메라 스파링 영상(앱 저장소 30일) 가운데 나온 회원 모두가 동의서 sv3 에서 「유튜브(미국 Google) 보관」에
--     따로 동의한 영상만 → 153 채널에 일부공개로 올리고 → 유튜브 처리가 끝나면 앱 영상을 유튜브 영상으로 바꾼다
--     (보관 1년 · 앱 저장소 파일은 기존 청소 _sparvid_storage_targets 의 '붙지 않은 파일'이 하루 뒤 지운다).
--   · 지우기: 회원 · 코치가 내림 · 1년 지남 · 나온 사람 누구든 유튜브 동의를 거둠 → 유튜브에서도 지운다.
--   · 18세 미만 · 미트(잡아 주는 사람 동의 칸이 없음)는 이번엔 올리지 않는다 — 앱 저장소 30일 그대로
--     (미트를 켜려면 sparvid_yt_link.kinds 에 'mitt' 를 더한다).
--   · 구글 연결 열쇠(refresh token)는 Vault 에만 · 표 3개는 RLS + 앱 API 에서 숨김(함수는 security definer).
--   · 크론 sparvid-youtube-tick(10분마다) → _sparvid_yt_kick → 할 일이 있을 때만 Edge sparvid-youtube {action:"tick"}.
--   · 새 표 · 새 칸 · 새 함수만 — 기존 함수는 그대로.

-- 1) 동의서 — 유튜브 보관 따로 동의(sv3 부터)
alter table public.sparring_consents
  add column if not exists video_youtube_ok boolean not null default false;
comment on column public.sparring_consents.video_youtube_ok is
  '스파링 영상 유튜브(미국 Google LLC) 보관 · 일부공개 · 1년 — 동의서 sv3 부터 따로 고름 (2026-12-02)';

-- 2) 유튜브 연결(한 줄)
create table if not exists public.sparvid_yt_link (
  id smallint primary key default 1 constraint sparvid_yt_link_one check (id = 1),
  status text not null default 'off' constraint sparvid_yt_link_status_chk check (status in ('off', 'ok', 'error')),
  channel_id text,
  channel_title text,
  refresh_secret_id uuid,
  scope text,
  kinds text[] not null default array['sparring']::text[],
  connected_by uuid,
  connected_at timestamptz,
  last_ok_at timestamptz,
  last_error text,
  last_error_at timestamptz,
  paused_until timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.sparvid_yt_link (id) values (1) on conflict (id) do nothing;

-- 3) 올리기 일 — 영상 줄이 지워져도 유튜브 id 는 남겨 유튜브에서 지울 수 있게(on delete set null)
create table if not exists public.sparvid_yt_jobs (
  id bigint generated always as identity primary key,
  video_id uuid constraint sparvid_yt_jobs_video_uniq unique references public.member_videos(id) on delete set null,
  state text not null default 'uploading'
    constraint sparvid_yt_jobs_state_chk check (state in ('uploading', 'processing', 'done', 'failed', 'deleted')),
  yt_id text,
  upload_url text,
  tries integer not null default 0,
  error text,
  storage_path text,
  poster_path text,
  started_at timestamptz not null default now(),
  last_try_at timestamptz,
  uploaded_at timestamptz,
  done_at timestamptz,
  deleted_at timestamptz,
  delete_reason text,
  updated_at timestamptz not null default now()
);
create index if not exists sparvid_yt_jobs_state_idx on public.sparvid_yt_jobs (state, updated_at);
create index if not exists sparvid_yt_jobs_try_idx on public.sparvid_yt_jobs (last_try_at);

-- 4) 구글 로그인 한 번 쓰는 state
create table if not exists public.sparvid_yt_oauth_states (
  state text primary key,
  user_id uuid not null,
  return_to text,
  created_at timestamptz not null default now(),
  used_at timestamptz
);

alter table public.sparvid_yt_link enable row level security;
alter table public.sparvid_yt_jobs enable row level security;
alter table public.sparvid_yt_oauth_states enable row level security;
revoke all on table public.sparvid_yt_link from anon, authenticated;   -- 앱 API 목록에도 안 보이게(함수는 security definer)
revoke all on table public.sparvid_yt_jobs from anon, authenticated;
revoke all on table public.sparvid_yt_oauth_states from anon, authenticated;

-- 5) 동의 — 그 회원이 나온 영상이 유튜브에 가도 되나(촬영 동의 + 유튜브 따로 동의 + 18세 이상)
create or replace function public._sparvid_yt_consent_ok(_uid uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select _uid is not null
     and public._sparvid_film_check(_uid) is null
     and coalesce(public._sparvid_age(_uid), 99) >= 18
     and coalesce((select s.video_youtube_ok and not coalesce(s.is_minor, false)
                     from public.sparring_consents s
                    where s.user_id = _uid
                    order by s.created_at desc
                    limit 1), false);
$$;

-- 영상 하나 — 나온 회원 모두(스파링 2명 · 미트 1명 이상)가 유튜브 동의
create or replace function public._sparvid_yt_video_ok(_vid uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select coalesce((
    select count(*) >= (case when v.kind = 'sparring' then 2 else 1 end)
           and bool_and(public._sparvid_yt_consent_ok(p.user_id))
      from public.member_videos v
      join public.member_video_people p on p.video_id = v.id
     where v.id = _vid
     group by v.kind
  ), false);
$$;

-- 올릴 영상 — 링 카메라 영상(저장소) · 보이는 중 · 켠 종류 · 보관 12시간 넘게 남음 · 파일 있음 · 모두 동의
create or replace function public._sparvid_yt_candidates(_limit integer default 10)
returns table(video_id uuid)
language sql
stable security definer
set search_path to 'public'
as $$
  select v.id
    from public.member_videos v
    left join public.sparvid_yt_jobs j on j.video_id = v.id
   where v.provider = 'storage' and v.added_via = 'recorder' and v.status = 'ready'
     and v.kind = any (coalesce((select l.kinds from public.sparvid_yt_link l where l.id = 1), '{}'::text[]))
     and (v.expires_at is null or v.expires_at > now() + interval '12 hours')
     and (j.id is null
          or (j.state in ('failed', 'uploading') and j.tries < 5 and j.yt_id is null
              and j.updated_at < now() - interval '20 minutes'))
     and exists (select 1 from storage.objects o where o.bucket_id = 'member-videos' and o.name = v.external_id)
     and public._sparvid_yt_video_ok(v.id)
   order by coalesce(v.recorded_at, v.created_at)
   limit greatest(1, least(coalesce(_limit, 10), 200));
$$;

-- 올리기 잡기 — 겹쳐 돌아도 한 영상은 한 번만(skip locked) · 유튜브 하루 한도 100개 → 우리는 90개까지
create or replace function public._sparvid_yt_claim(_limit integer default 2)
returns table(job_id bigint, video_id uuid, path text, title text, upload_url text, bytes bigint)
language plpgsql
security definer
set search_path to 'public'
as $$
#variable_conflict use_column
declare
  v_day timestamptz := date_trunc('day', now() at time zone 'America/Los_Angeles') at time zone 'America/Los_Angeles';
  v_take integer;
  c record;
  v public.member_videos;
  j public.sparvid_yt_jobs;
  n integer := 0;
begin
  if not exists (select 1 from public.sparvid_yt_link l
                  where l.id = 1 and l.status = 'ok' and (l.paused_until is null or l.paused_until <= now())) then
    return;
  end if;
  select least(greatest(coalesce(_limit, 2), 1), 5, greatest(0, 90 - count(*)::integer)) into v_take
    from public.sparvid_yt_jobs x
   where x.last_try_at >= v_day;
  if coalesce(v_take, 0) <= 0 then return; end if;
  for c in select k.video_id as vid from public._sparvid_yt_candidates(v_take * 3) k loop
    exit when n >= v_take;
    select * into v from public.member_videos m where m.id = c.vid for update skip locked;
    if not found then continue; end if;
    insert into public.sparvid_yt_jobs (video_id, state, tries, storage_path, poster_path, last_try_at)
    values (v.id, 'uploading', 1, v.external_id, v.poster_path, now())
    on conflict on constraint sparvid_yt_jobs_video_uniq do nothing
    returning * into j;
    if j.id is null then
      select * into j from public.sparvid_yt_jobs x where x.video_id = v.id for update;
      if not found or not (j.state in ('failed', 'uploading') and j.tries < 5 and j.yt_id is null
                           and j.updated_at < now() - interval '20 minutes') then
        continue;
      end if;
      update public.sparvid_yt_jobs x
         set state = 'uploading', tries = x.tries + 1, last_try_at = now(), updated_at = now(), error = null,
             storage_path = v.external_id, poster_path = v.poster_path
       where x.id = j.id
      returning * into j;
    end if;
    n := n + 1;
    job_id := j.id;
    video_id := v.id;
    path := v.external_id;
    upload_url := j.upload_url;
    title := left(coalesce(v.branch_name, '153복싱짐') || ' '
                  || case v.kind when 'mitt' then '미트' else '스파링' end || ' · '
                  || to_char(coalesce(v.recorded_at, v.created_at) at time zone 'Asia/Seoul', 'FMMM"월" FMDD"일" HH24:MI'),
                  100);
    bytes := (select (o.metadata ->> 'size')::bigint from storage.objects o
               where o.bucket_id = 'member-videos' and o.name = v.external_id limit 1);
    return next;
  end loop;
end $$;

-- 이어 올리기 주소(유튜브 resumable session) — 함수가 중간에 끊겨도 다음 번에 다 올라갔는지 묻는다
create or replace function public._sparvid_yt_session(_job bigint, _url text)
returns void
language sql
security definer
set search_path to 'public'
as $$
  update public.sparvid_yt_jobs set upload_url = left(_url, 2000), updated_at = now() where id = _job;
$$;

create or replace function public._sparvid_yt_uploaded(_job bigint, _yt_id text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if _yt_id is null or _yt_id !~ '^[A-Za-z0-9_-]{11}$' then raise exception 'bad yt id'; end if;
  update public.sparvid_yt_jobs
     set state = 'processing', yt_id = _yt_id, uploaded_at = now(), updated_at = now(), error = null
   where id = _job;
  update public.sparvid_yt_link
     set last_ok_at = now(), last_error = null, last_error_at = null, updated_at = now()
   where id = 1;
end $$;

-- 실패 — _keep_try = 한도 · 일시 오류라 횟수를 쓰지 않음
create or replace function public._sparvid_yt_failed(_job bigint, _error text, _keep_try boolean default false)
returns void
language sql
security definer
set search_path to 'public'
as $$
  update public.sparvid_yt_jobs
     set state = 'failed', error = left(coalesce(_error, '알 수 없는 오류'), 500), updated_at = now(),
         tries = case when _keep_try then greatest(tries - 1, 0) else tries end
   where id = _job;
$$;

create or replace function public._sparvid_yt_processing(_limit integer default 50)
returns table(job_id bigint, yt_id text, uploaded_at timestamptz)
language sql
stable security definer
set search_path to 'public'
as $$
  select j.id, j.yt_id, j.uploaded_at
    from public.sparvid_yt_jobs j
   where j.state = 'processing' and j.yt_id is not null
   order by j.uploaded_at
   limit greatest(1, least(coalesce(_limit, 50), 50));
$$;

-- 유튜브 처리 끝 → 앱 영상을 유튜브 영상으로(보관 1년). 그사이 내렸거나 동의를 거뒀으면 'delete'(유튜브에서 지움)
create or replace function public._sparvid_yt_finish(_job bigint)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  j public.sparvid_yt_jobs;
  v public.member_videos;
begin
  select * into j from public.sparvid_yt_jobs where id = _job for update;
  if not found or j.state <> 'processing' or j.yt_id is null then return 'skip'; end if;
  select * into v from public.member_videos where id = j.video_id for update;
  if not found or v.status = 'deleted' or v.provider <> 'storage' or not public._sparvid_yt_video_ok(v.id) then
    return 'delete';
  end if;
  update public.member_videos
     set provider = 'youtube', external_id = j.yt_id, poster_path = null,
         expires_at = coalesce(v.recorded_at, v.created_at) + interval '1 year'
   where id = v.id;
  update public.sparvid_yt_jobs
     set state = 'done', done_at = now(), upload_url = null, updated_at = now()
   where id = j.id;
  return 'switched';
end $$;

-- 유튜브에서 지울 것 — remove: 내림 · 1년 지남 · 동의 거둠 · drop: 유튜브 처리에 실패한 사본(앱 영상은 그대로)
create or replace function public._sparvid_yt_delete_targets(_limit integer default 20)
returns table(job_id bigint, yt_id text, mode text, reason text)
language sql
stable security definer
set search_path to 'public'
as $$
  select j.id, j.yt_id,
         case when j.state = 'failed' then 'drop' else 'remove' end,
         case
           when j.state = 'failed' then 'failed'
           when v.id is null then 'gone'
           when v.status = 'deleted' then 'deleted'
           when v.provider <> 'youtube' or v.external_id is distinct from j.yt_id then 'replaced'
           when v.expires_at is not null and v.expires_at < now() then 'expired'
           else 'consent'
         end
    from public.sparvid_yt_jobs j
    left join public.member_videos v on v.id = j.video_id
   where j.yt_id is not null
     and (j.state = 'failed'
          or (j.state = 'done'
              and (v.id is null or v.status = 'deleted'
                   or v.provider <> 'youtube' or v.external_id is distinct from j.yt_id
                   or (v.expires_at is not null and v.expires_at < now())
                   or not public._sparvid_yt_video_ok(v.id))))
   order by j.updated_at
   limit greatest(1, least(coalesce(_limit, 20), 100));
$$;

create or replace function public._sparvid_yt_deleted(_job bigint, _reason text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  j public.sparvid_yt_jobs;
begin
  select * into j from public.sparvid_yt_jobs where id = _job for update;
  if not found then return; end if;
  if j.state = 'failed' then
    -- 처리에 실패한 유튜브 사본만 지움 — 앱 영상(저장소)은 그대로 · 20분 뒤 다시 올리기
    update public.sparvid_yt_jobs set yt_id = null, upload_url = null, updated_at = now() where id = _job;
    return;
  end if;
  update public.sparvid_yt_jobs
     set state = 'deleted', deleted_at = now(), delete_reason = left(coalesce(_reason, ''), 40), updated_at = now()
   where id = _job;
  if j.yt_id is not null then
    update public.member_videos
       set status = 'deleted', deleted_at = coalesce(deleted_at, now()),
           delete_reason = coalesce(delete_reason, case _reason
             when 'expired' then '보관 기간이 끝나 지움'
             when 'consent' then '유튜브 보관 동의를 거둬 지움'
             else '유튜브에서 지움' end)
     where id = j.video_id and provider = 'youtube' and external_id = j.yt_id and status <> 'deleted';
  end if;
end $$;

-- 연결 상태 — 한도(태평양 자정까지 쉼) · 오류(_auth = 연결이 끊김 → 다시 연결 필요)
create or replace function public._sparvid_yt_pause(_until timestamptz, _error text)
returns void
language sql
security definer
set search_path to 'public'
as $$
  update public.sparvid_yt_link
     set paused_until = _until, last_error = left(_error, 500), last_error_at = now(), updated_at = now()
   where id = 1;
$$;

create or replace function public._sparvid_yt_link_error(_error text, _auth boolean default false)
returns void
language sql
security definer
set search_path to 'public'
as $$
  update public.sparvid_yt_link
     set status = case when _auth and status = 'ok' then 'error' else status end,
         last_error = left(_error, 500), last_error_at = now(), updated_at = now()
   where id = 1;
$$;

-- 구글 연결 열쇠 — Vault 에만
create or replace function public._sparvid_yt_save_token(_channel_id text, _channel_title text, _refresh text,
                                                        _scope text, _by uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  l public.sparvid_yt_link;
  v_sid uuid;
begin
  if coalesce(_refresh, '') = '' then raise exception 'no refresh token'; end if;
  select * into l from public.sparvid_yt_link where id = 1 for update;
  v_sid := l.refresh_secret_id;
  if v_sid is null or not exists (select 1 from vault.secrets s where s.id = v_sid) then
    select s.id into v_sid from vault.secrets s where s.name = 'sparvid_yt_refresh';
  end if;
  if v_sid is not null then
    perform vault.update_secret(v_sid, _refresh);
  else
    v_sid := vault.create_secret(_refresh, 'sparvid_yt_refresh',
      '마이복서153 스파링 영상 유튜브 채널 연결(refresh token) — Edge sparvid-youtube 만 씀');
  end if;
  update public.sparvid_yt_link
     set status = 'ok', channel_id = left(_channel_id, 64), channel_title = left(_channel_title, 200),
         refresh_secret_id = v_sid, scope = left(_scope, 500), connected_by = _by, connected_at = now(),
         last_ok_at = now(), last_error = null, last_error_at = null, paused_until = null, updated_at = now()
   where id = 1;
end $$;

create or replace function public._sparvid_yt_token()
returns text
language sql
stable security definer
set search_path to 'public'
as $$
  select d.decrypted_secret
    from vault.decrypted_secrets d
   where d.id = (select l.refresh_secret_id from public.sparvid_yt_link l where l.id = 1 and l.status <> 'off');
$$;

create or replace function public._sparvid_yt_disconnect()
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_sid uuid;
begin
  select refresh_secret_id into v_sid from public.sparvid_yt_link where id = 1 for update;
  if v_sid is not null then delete from vault.secrets where id = v_sid; end if;
  update public.sparvid_yt_link
     set status = 'off', refresh_secret_id = null, scope = null, paused_until = null,
         last_error = null, last_error_at = null, updated_at = now()
   where id = 1;
end $$;

-- 구글 로그인 state — 30분 · 한 번만
create or replace function public._sparvid_yt_state_put(_state text, _user uuid, _return_to text)
returns void
language sql
security definer
set search_path to 'public'
as $$
  delete from public.sparvid_yt_oauth_states where created_at < now() - interval '1 day';
  insert into public.sparvid_yt_oauth_states (state, user_id, return_to) values (_state, _user, left(_return_to, 500));
$$;

create or replace function public._sparvid_yt_state_take(_state text)
returns table(user_id uuid, return_to text)
language sql
security definer
set search_path to 'public'
as $$
  update public.sparvid_yt_oauth_states s
     set used_at = now()
   where s.state = _state and s.used_at is null and s.created_at > now() - interval '30 minutes'
  returning s.user_id, s.return_to;
$$;

create or replace function public._sparvid_yt_can_admin(_uid uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select _uid is not null and public.has_role(_uid, 'super_admin');
$$;

-- 앱(전체관리자 = 처음엔 대표님만) — 연결 상태 · 숫자
create or replace function public.sparvid_yt_admin_status()
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  l public.sparvid_yt_link;
  v_day timestamptz := date_trunc('day', now() at time zone 'America/Los_Angeles') at time zone 'America/Los_Angeles';
begin
  if not public._sparvid_yt_can_admin(auth.uid()) then
    return jsonb_build_object('can', false);
  end if;
  select * into l from public.sparvid_yt_link where id = 1;
  return jsonb_build_object(
    'can', true,
    'status', coalesce(l.status, 'off'),
    'channel_id', l.channel_id,
    'channel_title', l.channel_title,
    'connected_at', l.connected_at,
    'last_ok_at', l.last_ok_at,
    'last_error', l.last_error,
    'last_error_at', l.last_error_at,
    'paused_until', l.paused_until,
    'kinds', to_jsonb(coalesce(l.kinds, '{}'::text[])),
    'waiting', (select count(*) from public._sparvid_yt_candidates(200)),
    'today', (select count(*) from public.sparvid_yt_jobs j where j.last_try_at >= v_day),
    'jobs', (select jsonb_build_object(
               'uploading', count(*) filter (where j.state = 'uploading'),
               'processing', count(*) filter (where j.state = 'processing'),
               'done', count(*) filter (where j.state = 'done'),
               'failed', count(*) filter (where j.state = 'failed'),
               'deleted', count(*) filter (where j.state = 'deleted'))
             from public.sparvid_yt_jobs j),
    'recent_error', (select j.error from public.sparvid_yt_jobs j
                      where j.state = 'failed' and j.error is not null
                      order by j.updated_at desc limit 1),
    'consented', (select count(*) from (
                    select distinct on (s.user_id) s.user_id, s.video_youtube_ok
                      from public.sparring_consents s
                     order by s.user_id, s.created_at desc) x
                   where x.video_youtube_ok)
  );
end $$;

-- 크론 — 연결돼 있고 할 일(지우기 · 처리 확인 · 올리기)이 있을 때만 Edge 를 부른다
create or replace function public._sparvid_yt_kick()
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not exists (select 1 from public.sparvid_yt_link l where l.id = 1 and l.status = 'ok') then
    return false;
  end if;
  if not exists (select 1 from public._sparvid_yt_delete_targets(1))
     and not exists (select 1 from public.sparvid_yt_jobs j where j.state = 'processing')
     and not (exists (select 1 from public.sparvid_yt_link l
                       where l.id = 1 and (l.paused_until is null or l.paused_until <= now()))
              and exists (select 1 from public._sparvid_yt_candidates(1))) then
    return false;
  end if;
  perform net.http_post(
    url := 'https://whnczhxyjmyywhlfbgsd.supabase.co/functions/v1/sparvid-youtube',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-auto-key', (select value from public.internal_sync_config where key = 'auto_sync_key')),
    body := jsonb_build_object('action', 'tick', 'source', 'cron'),
    timeout_milliseconds := 300000);
  return true;
end $$;

-- 권한 — 안쪽 함수는 서비스 열쇠(Edge)만 · 상태 보기만 로그인
revoke all on function public._sparvid_yt_consent_ok(uuid) from public, anon, authenticated;
revoke all on function public._sparvid_yt_video_ok(uuid) from public, anon, authenticated;
revoke all on function public._sparvid_yt_candidates(integer) from public, anon, authenticated;
revoke all on function public._sparvid_yt_claim(integer) from public, anon, authenticated;
revoke all on function public._sparvid_yt_session(bigint, text) from public, anon, authenticated;
revoke all on function public._sparvid_yt_uploaded(bigint, text) from public, anon, authenticated;
revoke all on function public._sparvid_yt_failed(bigint, text, boolean) from public, anon, authenticated;
revoke all on function public._sparvid_yt_processing(integer) from public, anon, authenticated;
revoke all on function public._sparvid_yt_finish(bigint) from public, anon, authenticated;
revoke all on function public._sparvid_yt_delete_targets(integer) from public, anon, authenticated;
revoke all on function public._sparvid_yt_deleted(bigint, text) from public, anon, authenticated;
revoke all on function public._sparvid_yt_pause(timestamptz, text) from public, anon, authenticated;
revoke all on function public._sparvid_yt_link_error(text, boolean) from public, anon, authenticated;
revoke all on function public._sparvid_yt_save_token(text, text, text, text, uuid) from public, anon, authenticated;
revoke all on function public._sparvid_yt_token() from public, anon, authenticated;
revoke all on function public._sparvid_yt_disconnect() from public, anon, authenticated;
revoke all on function public._sparvid_yt_state_put(text, uuid, text) from public, anon, authenticated;
revoke all on function public._sparvid_yt_state_take(text) from public, anon, authenticated;
revoke all on function public._sparvid_yt_can_admin(uuid) from public, anon, authenticated;
revoke all on function public._sparvid_yt_kick() from public, anon, authenticated;
grant execute on function public._sparvid_yt_consent_ok(uuid) to service_role;
grant execute on function public._sparvid_yt_video_ok(uuid) to service_role;
grant execute on function public._sparvid_yt_candidates(integer) to service_role;
grant execute on function public._sparvid_yt_claim(integer) to service_role;
grant execute on function public._sparvid_yt_session(bigint, text) to service_role;
grant execute on function public._sparvid_yt_uploaded(bigint, text) to service_role;
grant execute on function public._sparvid_yt_failed(bigint, text, boolean) to service_role;
grant execute on function public._sparvid_yt_processing(integer) to service_role;
grant execute on function public._sparvid_yt_finish(bigint) to service_role;
grant execute on function public._sparvid_yt_delete_targets(integer) to service_role;
grant execute on function public._sparvid_yt_deleted(bigint, text) to service_role;
grant execute on function public._sparvid_yt_pause(timestamptz, text) to service_role;
grant execute on function public._sparvid_yt_link_error(text, boolean) to service_role;
grant execute on function public._sparvid_yt_save_token(text, text, text, text, uuid) to service_role;
grant execute on function public._sparvid_yt_token() to service_role;
grant execute on function public._sparvid_yt_disconnect() to service_role;
grant execute on function public._sparvid_yt_state_put(text, uuid, text) to service_role;
grant execute on function public._sparvid_yt_state_take(text) to service_role;
grant execute on function public._sparvid_yt_can_admin(uuid) to service_role;
grant execute on function public._sparvid_yt_kick() to service_role;
revoke all on function public.sparvid_yt_admin_status() from public, anon;
grant execute on function public.sparvid_yt_admin_status() to authenticated, service_role;

-- 6) 크론 — 10분마다(6분부터 · 다른 크론과 안 겹치게)
do $$
begin
  if exists (select 1 from cron.job where jobname = 'sparvid-youtube-tick') then
    perform cron.unschedule('sparvid-youtube-tick');
  end if;
  perform cron.schedule('sparvid-youtube-tick', '6-59/10 * * * *', 'select public._sparvid_yt_kick();');
end $$;

-- 커뮤니티 2단계 — 앱 밖 공개 링크 (2026-12-03 대표님 「해줘 그리고 2단계 진행하자!」 · 문서 64)
--
-- 대표님이 고른 것(12/3 00:3x):
--   · 허락: 올린 회원만 연다 — 영상에 나온 다른 사람(미트를 잡아 준 코치님 포함)은 「막기」만 한다
--   · 이름: 닉네임만(실명으로 넘어가지 않게 — _sparvid_name 은 닉네임이 없으면 실명이라 따로 만든다)
--   · 기간: 영상이 있는 동안(우리 저장소 30일) — 끄거나 누가 막으면 그 자리에서 닫힌다
--   · 아래 단추: 체험 문의(그 지점 네이버 지도 — 링크 화면에서)
-- 우리가 지키는 것:
--   · 18세 미만이 나온 영상은 열리지 않는다 · 우리 저장소 영상(provider storage)만 · 숨김/지움/기간 끝 = 닫힘
--   · 누가 막으면 링크를 닫는다(풀어도 저절로 다시 열리지 않음 — 올린 회원이 새로 열면 새 주소)
--   · 스위치 internal_sync_config 'video_public_link_since' 전에는 전체관리자(hq)만 열 수 있다(자기 영상만)
--   · 연 · 끈 · 막은 기록을 남긴다(다툼이 생기면 누가 언제)
-- 링크 주소: https://myboxer153.com/watch/<token> → 정적 페이지 public/watch/index.html → Edge sparvid-public(서비스 열쇠로 sparvid_public_view)

-- 1) 링크 표 — 영상마다 하나(다시 열면 새 token)
create table if not exists public.member_video_public_links (
  video_id uuid primary key references public.member_videos(id) on delete cascade,
  token text not null unique,
  opened_by uuid not null,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by uuid,
  close_reason text,
  views integer not null default 0,
  last_view_at timestamptz
);
alter table public.member_video_public_links enable row level security;
revoke all on public.member_video_public_links from public, anon, authenticated;

-- 2) 기록 — 열기 · 끄기 · 막기 · 풀기
create table if not exists public.member_video_public_log (
  id bigserial primary key,
  video_id uuid not null,
  user_id uuid,
  action text not null check (action in ('open', 'close', 'block', 'unblock')),
  created_at timestamptz not null default now()
);
create index if not exists member_video_public_log_video_idx on public.member_video_public_log (video_id, created_at desc);
alter table public.member_video_public_log enable row level security;
revoke all on public.member_video_public_log from public, anon, authenticated;

-- 3) 막기 — 나온 다른 사람이 켜면 앱 밖 링크가 닫힌다(앱 안 다운로드 · 공유 설정과 따로)
alter table public.member_video_rights add column if not exists outside_block boolean not null default false;

-- 4) 스위치 — 비었거나 off 면 전체관리자만
create or replace function public._video_public_on()
returns boolean
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare v text;
begin
  select c.value into v from public.internal_sync_config c where c.key = 'video_public_link_since';
  if v is null or btrim(v) = '' or lower(btrim(v)) = 'off' then return false; end if;
  return v::timestamptz <= now();
exception when others then
  return false;
end $$;

-- 5) 링크에 관계된 사람 — 영상에 나온 회원 + 미트를 잡아 준 코치님
create or replace function public._sparvid_public_people(_vid uuid)
returns setof uuid
language sql stable security definer
set search_path = public
as $$
  select p.user_id from public.member_video_people p where p.video_id = _vid
  union
  select m.holder_id from public.member_videos v
    join public.sparring_matches m on m.id = v.match_id
   where v.id = _vid and m.holder_id is not null;
$$;

-- 6) 닉네임만 — 없으면 '회원'(실명 안 씀)
create or replace function public._sparvid_public_nick(_uid uuid)
returns text
language sql stable security definer
set search_path = public
as $$
  select coalesce(
    (select nullif(trim(p.nickname), '') from public.profiles p
      where p.user_id = _uid order by (p.merged_into is null) desc limit 1),
    '회원');
$$;

-- 7) 지금 열 수 있는지 · 안 되면 왜 — 앱 · 링크 화면이 같이 쓴다
create or replace function public._sparvid_public_state(_vid uuid)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  v public.member_videos;
  v_author uuid;
begin
  select * into v from public.member_videos where id = _vid;
  if v.id is null or v.deleted_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'gone');
  end if;
  v_author := public._sparvid_community_author(_vid);
  if v.provider is distinct from 'storage' then
    return jsonb_build_object('ok', false, 'reason', 'not_storage', 'author', v_author);
  end if;
  if v.status is distinct from 'ready' or v.hidden_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'hidden', 'author', v_author);
  end if;
  if v.expires_at is not null and v.expires_at <= now() then
    return jsonb_build_object('ok', false, 'reason', 'expired', 'author', v_author);
  end if;
  if exists (
    select 1 from public._sparvid_public_people(_vid) u(uid)
     where coalesce(public._sparvid_age(u.uid), 99) < 18
        or coalesce((select s.is_minor from public.sparring_consents s
                      where s.user_id = u.uid order by s.created_at desc limit 1), false)) then
    return jsonb_build_object('ok', false, 'reason', 'minor', 'author', v_author);
  end if;
  if exists (
    select 1 from public.member_video_rights x
     where x.video_id = _vid and x.outside_block
       and x.user_id is distinct from v_author
       and x.user_id in (select u.uid from public._sparvid_public_people(_vid) u(uid))) then
    return jsonb_build_object('ok', false, 'reason', 'blocked', 'author', v_author);
  end if;
  return jsonb_build_object('ok', true, 'reason', 'ok', 'author', v_author);
end $$;

-- 8) 앱 — 이 영상의 앱 밖 링크(주소는 올린 회원 · 전체관리자만 받는다)
create or replace function public.sparvid_public_get(_video_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_hq boolean;
  v_person boolean;
  v_state jsonb;
  v_author uuid;
  l public.member_video_public_links;
begin
  if v_me is null then raise exception '로그인이 필요해요'; end if;
  v_hq := coalesce(public._dm_kind(v_me) = 'hq', false);
  v_person := exists (select 1 from public._sparvid_public_people(_video_id) u(uid) where u.uid = v_me);
  if not v_person and not v_hq then
    return jsonb_build_object('person', false, 'feature_on', false);
  end if;
  v_state := public._sparvid_public_state(_video_id);
  v_author := (v_state->>'author')::uuid;
  select * into l from public.member_video_public_links where video_id = _video_id and closed_at is null;
  return jsonb_build_object(
    'person', v_person,
    'is_author', v_author is not null and v_author = v_me,
    'feature_on', public._video_public_on() or v_hq,
    'ok', coalesce((v_state->>'ok')::boolean, false),
    'reason', v_state->>'reason',
    'author_name', case when v_author is null then null else public._sparvid_public_nick(v_author) end,
    'my_block', coalesce((select x.outside_block from public.member_video_rights x
                           where x.video_id = _video_id and x.user_id = v_me), false),
    'link_open', l.video_id is not null,
    'link', case when l.video_id is not null and (v_author = v_me or v_hq)
                 then jsonb_build_object('token', l.token, 'opened_at', l.opened_at, 'views', l.views) end);
end $$;

-- 9) 앱 — 올린 회원이 연다(있으면 그 주소 그대로)
create or replace function public.sparvid_public_open(_video_id uuid)
returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_me uuid := auth.uid();
  v_hq boolean;
  v_state jsonb;
  v_token text;
begin
  if v_me is null then raise exception '로그인이 필요해요'; end if;
  v_hq := coalesce(public._dm_kind(v_me) = 'hq', false);
  if not public._video_public_on() and not v_hq then
    raise exception '앱 밖 링크는 아직 준비 중이에요';
  end if;
  v_state := public._sparvid_public_state(_video_id);
  if (v_state->>'author')::uuid is distinct from v_me then
    raise exception '영상을 올린 회원만 앱 밖 링크를 열 수 있어요';
  end if;
  if not coalesce((v_state->>'ok')::boolean, false) then
    raise exception '%', case v_state->>'reason'
      when 'minor' then '만 18세 미만이 나온 영상은 앱 밖 링크를 열 수 없어요'
      when 'blocked' then '영상에 나온 분이 앱 밖 링크를 막아 두었어요'
      when 'expired' then '보관 기간이 끝난 영상이에요'
      when 'not_storage' then '앱에 올린 영상만 앱 밖 링크를 열 수 있어요'
      else '지금은 앱 밖 링크를 열 수 없는 영상이에요' end;
  end if;
  select token into v_token from public.member_video_public_links where video_id = _video_id and closed_at is null;
  if v_token is null then
    v_token := translate(encode(extensions.gen_random_bytes(12), 'base64'), '+/=', '-_');
    insert into public.member_video_public_links (video_id, token, opened_by)
    values (_video_id, v_token, v_me)
    on conflict (video_id) do update
       set token = excluded.token, opened_by = excluded.opened_by, opened_at = now(),
           closed_at = null, closed_by = null, close_reason = null, views = 0, last_view_at = null;
    insert into public.member_video_public_log (video_id, user_id, action) values (_video_id, v_me, 'open');
  end if;
  return public.sparvid_public_get(_video_id);
end $$;

-- 10) 앱 — 끄기(올린 회원 · 전체관리자)
create or replace function public.sparvid_public_close(_video_id uuid)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_author uuid;
  v_hq boolean;
begin
  if v_me is null then raise exception '로그인이 필요해요'; end if;
  v_hq := coalesce(public._dm_kind(v_me) = 'hq', false);
  v_author := public._sparvid_community_author(_video_id);
  if v_author is distinct from v_me and not v_hq then
    raise exception '영상을 올린 회원만 끌 수 있어요';
  end if;
  update public.member_video_public_links
     set closed_at = now(), closed_by = v_me, close_reason = case when v_author = v_me then 'author' else 'hq' end
   where video_id = _video_id and closed_at is null;
  if found then
    insert into public.member_video_public_log (video_id, user_id, action) values (_video_id, v_me, 'close');
  end if;
  return public.sparvid_public_get(_video_id);
end $$;

-- 11) 앱 — 나온 다른 사람의 막기 · 풀기(막으면 링크를 닫는다)
create or replace function public.sparvid_public_block(_video_id uuid, _block boolean)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_on boolean := coalesce(_block, false);
begin
  if v_me is null then raise exception '로그인이 필요해요'; end if;
  if not exists (select 1 from public._sparvid_public_people(_video_id) u(uid) where u.uid = v_me) then
    raise exception '영상에 나온 사람만 막을 수 있어요';
  end if;
  if public._sparvid_community_author(_video_id) = v_me then
    raise exception '올린 회원은 「링크 끄기」를 눌러 주세요';
  end if;
  insert into public.member_video_rights (video_id, user_id, outside_block, updated_at)
  values (_video_id, v_me, v_on, now())
  on conflict (video_id, user_id) do update set outside_block = excluded.outside_block, updated_at = now();
  if v_on then
    update public.member_video_public_links
       set closed_at = now(), closed_by = v_me, close_reason = 'blocked'
     where video_id = _video_id and closed_at is null;
  end if;
  insert into public.member_video_public_log (video_id, user_id, action)
  values (_video_id, v_me, case when v_on then 'block' else 'unblock' end);
  return public.sparvid_public_get(_video_id);
end $$;

-- 12) Edge sparvid-public 만(서비스 열쇠) — 링크(token)로 볼 수 있으면 파일 경로 · 보여 줄 글
create or replace function public.sparvid_public_view(_token text)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  l public.member_video_public_links;
  v public.member_videos;
  m public.sparring_matches;
  v_state jsonb;
begin
  if _token is null or _token !~ '^[A-Za-z0-9_-]{10,40}$' then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  select * into l from public.member_video_public_links where token = _token;
  if l.video_id is null then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if l.closed_at is not null then return jsonb_build_object('ok', false, 'reason', 'closed'); end if;
  v_state := public._sparvid_public_state(l.video_id);
  if not coalesce((v_state->>'ok')::boolean, false) then
    return jsonb_build_object('ok', false,
      'reason', case when v_state->>'reason' in ('expired', 'gone') then 'expired' else 'closed' end);
  end if;
  if (v_state->>'author')::uuid is distinct from l.opened_by then
    return jsonb_build_object('ok', false, 'reason', 'closed');
  end if;
  select * into v from public.member_videos where id = l.video_id;
  select * into m from public.sparring_matches where id = v.match_id;
  update public.member_video_public_links set views = views + 1, last_view_at = now() where video_id = l.video_id;
  return jsonb_build_object(
    'ok', true,
    'path', v.external_id,
    'poster', v.poster_path,
    'kind', v.kind,
    'duration', v.duration_sec,
    'recorded_at', coalesce(v.recorded_at, v.created_at),
    'branch', v.branch_name,
    'names', coalesce(
      case when m.id is not null then
        public._sparvid_public_nick(m.user_a)
          || case when m.user_b is not null then ' vs ' || public._sparvid_public_nick(m.user_b) else '' end
      end,
      (select string_agg(public._sparvid_public_nick(p.user_id), ' · ' order by p.created_at)
         from public.member_video_people p where p.video_id = v.id)),
    'expires_at', v.expires_at);
end $$;

-- 13) 커뮤니티 영상 글 — 잡아 준 코치님도 설정 창(막기)을 열 수 있게 · 앱 밖 링크가 열렸는지 모두에게 보이기
--     (DB 지금 정의 위에 'publicPerson' · 'publicOpen' 만 더함)
create or replace function public._community_video_json(_viewer uuid, _entry uuid)
returns jsonb
language sql stable security definer
set search_path = public
as $function$
  select jsonb_build_object(
           'id', v.id, 'kind', v.kind, 'provider', v.provider, 'externalId', v.external_id,
           'posterPath', v.poster_path, 'durationSec', v.duration_sec,
           'recordedAt', coalesce(v.recorded_at, v.created_at), 'isUpload', v.added_via = 'upload',
           'names', coalesce(
             (select public._sparvid_name(m.user_a) || case when m.user_b is null then ' · 미트'
                                                           else ' vs ' || public._sparvid_name(m.user_b) end
                from public.sparring_matches m where m.id = v.match_id),
             (select string_agg(public._sparvid_name(p.user_id), ' · ') from public.member_video_people p where p.video_id = v.id)),
           'inVideo', exists (select 1 from public.member_video_people p where p.video_id = v.id and p.user_id = _viewer),
           'canDownload', v.provider = 'storage' and public._sparvid_right_ok(_viewer, v.id, 'download'),
           'canShare', public._sparvid_right_ok(_viewer, v.id, 'share'),
           'publicPerson', exists (select 1 from public._sparvid_public_people(v.id) u(uid) where u.uid = _viewer),
           'publicOpen', exists (select 1 from public.member_video_public_links l
                                  where l.video_id = v.id and l.closed_at is null)
                         and coalesce((public._sparvid_public_state(v.id)->>'ok')::boolean, false))
    from public.champion_journal_entries e
    join public.member_videos v on v.id = (e.metadata->>'video_id')::uuid
   where e.id = _entry and e.kind = 'video';
$function$;

-- 권한 — 안쪽 함수는 아무도 바로 못 부른다 · 앱 함수는 로그인한 사람 · 링크 보기는 서비스 열쇠만
revoke all on function public._video_public_on() from public, anon, authenticated;
revoke all on function public._sparvid_public_people(uuid) from public, anon, authenticated;
revoke all on function public._sparvid_public_nick(uuid) from public, anon, authenticated;
revoke all on function public._sparvid_public_state(uuid) from public, anon, authenticated;
revoke all on function public.sparvid_public_view(text) from public, anon, authenticated;
grant execute on function public.sparvid_public_view(text) to service_role;
revoke all on function public.sparvid_public_get(uuid) from public, anon;
revoke all on function public.sparvid_public_open(uuid) from public, anon;
revoke all on function public.sparvid_public_close(uuid) from public, anon;
revoke all on function public.sparvid_public_block(uuid, boolean) from public, anon;
grant execute on function public.sparvid_public_get(uuid) to authenticated;
grant execute on function public.sparvid_public_open(uuid) to authenticated;
grant execute on function public.sparvid_public_close(uuid) to authenticated;
grant execute on function public.sparvid_public_block(uuid, boolean) to authenticated;

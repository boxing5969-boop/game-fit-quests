-- 커뮤니티 영상 · 저장 · 공유 · 다운로드 권한 (2026-12-02 22시)
-- 대표님: 「공개하면 커뮤니티에서도 볼수있게 해주고 커뮤니티 기능도 인스타그램처럼 댓글도 달고 공유도하고 저장도 할수있게
--         저장은 원작자가 다운로드 공유 가능하게 설정하였을때만 누구나 다운로드 가능 누구나 공유 가능 파트너만 공유가능
--         파트너만 다운로드 가능 혹은 비공개로 본인만 다운로드 가능같은 기능 만들자」 → 계획 → 「다음가자」
-- 정한 것: 영상에 나온 사람이 모두 「우리 지점 공개」를 켠 영상 = 커뮤니티 글(kind 'video') 하나 — 153 · 댓글 · 답글 · 알림은
--   지금 커뮤니티 그대로(그 글의 공개 · 숨김만 영상 상태에 맞춰 이 DB 가 고친다). 파트너 = 운동 짝꿍(is_journal_partner).
--   다운로드 · 공유 = 영상에 나온 사람마다 「누구나 · 짝꿍만 · 나만」(기본 다운로드 나만 · 공유 누구나) — 가장 좁은 쪽을 따른다.
--   만 18세 미만이 나온 영상은 다운로드 없음. 저장 = 내 저장함(북마크 · community_saves).
-- 켜기 스위치: internal_sync_config key 'community_video_since'(시각) — 없거나 off 면 커뮤니티 영상 글은 전체관리자(본사)만 본다.
-- 새 표 · 새 칸 · 새 함수 + 기존: champion_journal_entries kind 검사에 'video' · get_community_feed(영상 글 · saved).

-- 1) 커뮤니티 글 종류에 영상
alter table public.champion_journal_entries drop constraint if exists champion_journal_entries_kind_chk;
alter table public.champion_journal_entries
  add constraint champion_journal_entries_kind_chk check (kind = any (array['journal'::text, 'weekly_goal'::text, 'video'::text]));

-- 2) 영상 ↔ 커뮤니티 글 (영상 하나에 글 하나)
alter table public.member_videos add column if not exists community_entry_id uuid
  references public.champion_journal_entries(id) on delete set null;
create unique index if not exists member_videos_community_entry_uniq on public.member_videos (community_entry_id)
  where community_entry_id is not null;

-- 3) 다운로드 · 공유 권한 — 나온 사람마다 · 없으면 기본(다운로드 self · 공유 anyone)
create table if not exists public.member_video_rights (
  video_id uuid not null references public.member_videos(id) on delete cascade,
  user_id uuid not null,
  download text not null default 'self' check (download in ('anyone', 'partners', 'self')),
  share text not null default 'anyone' check (share in ('anyone', 'partners', 'self')),
  updated_at timestamptz not null default now(),
  primary key (video_id, user_id)
);
alter table public.member_video_rights enable row level security;
revoke all on public.member_video_rights from public, anon, authenticated;

-- 4) 저장함(북마크)
create table if not exists public.community_saves (
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_id uuid not null references public.champion_journal_entries(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, entry_id)
);
create index if not exists community_saves_user_idx on public.community_saves (user_id, created_at desc);
alter table public.community_saves enable row level security;
revoke all on public.community_saves from public, anon, authenticated;

-- 5) 안쪽 함수
create or replace function public._community_video_on()
returns boolean
language plpgsql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
declare v text;
begin
  select c.value into v from public.internal_sync_config c where c.key = 'community_video_since';
  if v is null or btrim(v) = '' or lower(btrim(v)) = 'off' then return false; end if;
  return v::timestamptz <= now();
exception when others then
  return false;
end $function$;

-- 그 사람이 이 영상을 볼 수 있나(나온 사람 · 모두 공개한 같은 지점 · 그 지점 코치진 · 본사)
create or replace function public._sparvid_viewer_can(_viewer uuid, _vid uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $function$
  select _viewer is not null and exists (
    select 1 from public.member_videos v
     where v.id = _vid and v.status = 'ready'
       and (exists (select 1 from public.member_video_people p where p.video_id = v.id and p.user_id = _viewer)
            or public._dm_kind(_viewer) = 'hq'
            or public._sparvid_branch_staff(_viewer, v.branch_name)
            or (public._community_branch_of(_viewer) = v.branch_name
                and exists (select 1 from public.member_video_people p where p.video_id = v.id)
                and not exists (select 1 from public.member_video_people p where p.video_id = v.id and not p.share_ok))));
$function$;

-- 다운로드 · 공유 — 나온 사람 모두의 설정을 지나야(가장 좁은 쪽) · 18세 미만이 나오면 다운로드 없음
create or replace function public._sparvid_right_ok(_viewer uuid, _vid uuid, _what text)
returns boolean
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  r record;
  v_set text;
  v_any boolean := false;
begin
  if _viewer is null or _what not in ('download', 'share') then return false; end if;
  if not public._sparvid_viewer_can(_viewer, _vid) then return false; end if;
  for r in select p.user_id from public.member_video_people p where p.video_id = _vid loop
    v_any := true;
    if _what = 'download' and (coalesce(public._sparvid_age(r.user_id), 99) < 18
        or coalesce((select s.is_minor from public.sparring_consents s
                      where s.user_id = r.user_id order by s.created_at desc limit 1), false)) then
      return false;
    end if;
    v_set := null;
    select case when _what = 'download' then x.download else x.share end into v_set
      from public.member_video_rights x where x.video_id = _vid and x.user_id = r.user_id;
    v_set := coalesce(v_set, case when _what = 'download' then 'self' else 'anyone' end);
    if v_set = 'anyone' or r.user_id = _viewer then continue; end if;
    if v_set = 'partners' and public.is_journal_partner(_viewer, r.user_id) then continue; end if;
    return false;
  end loop;
  return v_any;
end $function$;

-- 영상 글 작성자 = 직접 올린 사람 · 링 카메라 영상은 그 경기 첫 회원(셀프 촬영을 누른 회원)
create or replace function public._sparvid_community_author(_vid uuid)
returns uuid
language sql
stable security definer
set search_path to 'public'
as $function$
  select coalesce(
    (select m.user_a from public.member_videos v join public.sparring_matches m on m.id = v.match_id where v.id = _vid),
    (select v.added_by from public.member_videos v
      where v.id = _vid and exists (select 1 from public.member_video_people p where p.video_id = v.id and p.user_id = v.added_by)),
    (select p.user_id from public.member_video_people p where p.video_id = _vid order by p.created_at limit 1));
$function$;

-- 영상 상태 → 커뮤니티 글: 모두 공개 · 준비됨 · 보관 안 끝남 = 보이기(처음이면 만들기) / 아니면 저절로 숨기기
-- (회원 · 운영진이 손으로 숨긴 글은 다시 보이게 하지 않는다 — metadata.auto_hidden 인 것만)
create or replace function public._sparvid_community_sync(_vid uuid, _backfill boolean default false)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v public.member_videos;
  e public.champion_journal_entries;
  v_shared boolean;
  v_author uuid;
  v_id uuid;
begin
  select * into v from public.member_videos where id = _vid;
  if not found then return; end if;
  v_shared := v.status = 'ready' and v.hidden_at is null and v.deleted_at is null
              and (v.expires_at is null or v.expires_at > now())
              and exists (select 1 from public.member_video_people p where p.video_id = v.id)
              and not exists (select 1 from public.member_video_people p where p.video_id = v.id and not p.share_ok);
  if v.community_entry_id is not null then
    select * into e from public.champion_journal_entries where id = v.community_entry_id;
  end if;
  if v_shared then
    if e.id is null then
      v_author := public._sparvid_community_author(v.id);
      if v_author is null then return; end if;
      insert into public.champion_journal_entries (user_id, prompt, content, kind, visibility, metadata, created_at)
      values (v_author, '',
              coalesce(nullif(btrim(v.caption), ''),
                       case v.kind when 'mitt' then '미트 영상을 올렸어요' when 'sparring' then '스파링 영상을 올렸어요'
                                   else '훈련 영상을 올렸어요' end),
              'video', 'branch', jsonb_build_object('video_id', v.id),
              case when _backfill then coalesce(v.recorded_at, v.created_at) else now() end)
      returning id into v_id;
      update public.member_videos set community_entry_id = v_id where id = v.id;
    elsif e.hidden_at is not null and coalesce((e.metadata->>'auto_hidden')::boolean, false) then
      update public.champion_journal_entries
         set hidden_at = null, hidden_by = null, metadata = metadata - 'auto_hidden'
       where id = e.id;
    end if;
  elsif e.id is not null and e.hidden_at is null then
    update public.champion_journal_entries
       set hidden_at = now(), metadata = metadata || jsonb_build_object('auto_hidden', true)
     where id = e.id;
  end if;
exception when others then
  -- 커뮤니티 글이 안 돼도 영상 일은 막지 않는다
  raise warning '_sparvid_community_sync %: %', _vid, sqlerrm;
end $function$;

create or replace function public._sparvid_people_community_trg()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  perform public._sparvid_community_sync(case when tg_op = 'DELETE' then old.video_id else new.video_id end);
  return null;
end $function$;

create or replace function public._sparvid_video_community_trg()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  perform public._sparvid_community_sync(new.id);
  return null;
end $function$;

-- 끝날 때(커밋 직전) 한 번 — 한 번에 두 사람 줄을 넣어도 다 들어간 뒤에 판단
create constraint trigger sparvid_people_community
  after insert or update of share_ok or delete on public.member_video_people
  deferrable initially deferred
  for each row execute function public._sparvid_people_community_trg();

create constraint trigger sparvid_video_community
  after update of status, hidden_at, deleted_at, expires_at on public.member_videos
  deferrable initially deferred
  for each row execute function public._sparvid_video_community_trg();

-- 피드 · 저장함에 붙는 영상 한 덩어리
create or replace function public._community_video_json(_viewer uuid, _entry uuid)
returns jsonb
language sql
stable security definer
set search_path to 'public'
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
           'canShare', public._sparvid_right_ok(_viewer, v.id, 'share'))
    from public.champion_journal_entries e
    join public.member_videos v on v.id = (e.metadata->>'video_id')::uuid
   where e.id = _entry and e.kind = 'video';
$function$;

revoke all on function public._community_video_on() from public, anon, authenticated;
revoke all on function public._sparvid_viewer_can(uuid, uuid) from public, anon, authenticated;
revoke all on function public._sparvid_right_ok(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public._sparvid_community_author(uuid) from public, anon, authenticated;
revoke all on function public._sparvid_community_sync(uuid, boolean) from public, anon, authenticated;
revoke all on function public._sparvid_people_community_trg() from public, anon, authenticated;
revoke all on function public._sparvid_video_community_trg() from public, anon, authenticated;
revoke all on function public._community_video_json(uuid, uuid) from public, anon, authenticated;
grant execute on function public._community_video_on() to service_role;
grant execute on function public._sparvid_viewer_can(uuid, uuid) to service_role;
grant execute on function public._sparvid_right_ok(uuid, uuid, text) to service_role;
grant execute on function public._sparvid_community_author(uuid) to service_role;
grant execute on function public._sparvid_community_sync(uuid, boolean) to service_role;
grant execute on function public._community_video_json(uuid, uuid) to service_role;

-- 6) 앱: 권한 보기 · 바꾸기(영상에 나온 사람만)
create or replace function public.sparvid_rights_get(_video_id uuid)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  v_me uuid := auth.uid();
  v_in boolean;
  m public.member_video_rights;
  v_minor boolean;
begin
  if v_me is null then raise exception '로그인이 필요해요'; end if;
  if not public._sparvid_viewer_can(v_me, _video_id) then raise exception '볼 수 없는 영상이에요'; end if;
  v_in := exists (select 1 from public.member_video_people p where p.video_id = _video_id and p.user_id = v_me);
  select * into m from public.member_video_rights where video_id = _video_id and user_id = v_me;
  v_minor := exists (
    select 1 from public.member_video_people p
     where p.video_id = _video_id
       and (coalesce(public._sparvid_age(p.user_id), 99) < 18
            or coalesce((select s.is_minor from public.sparring_consents s
                          where s.user_id = p.user_id order by s.created_at desc limit 1), false)));
  return jsonb_build_object(
    'in_video', v_in,
    'download', case when v_in then coalesce(m.download, 'self') end,
    'share', case when v_in then coalesce(m.share, 'anyone') end,
    'people', (select count(*) from public.member_video_people p where p.video_id = _video_id),
    'minor', v_minor,
    'can_download', public._sparvid_right_ok(v_me, _video_id, 'download'),
    'can_share', public._sparvid_right_ok(v_me, _video_id, 'share'));
end $function$;

create or replace function public.sparvid_rights_set(_video_id uuid, _download text, _share text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then raise exception '로그인이 필요해요'; end if;
  if _download not in ('anyone', 'partners', 'self') or _share not in ('anyone', 'partners', 'self') then
    raise exception '고를 수 있는 값이 아니에요';
  end if;
  if not exists (select 1 from public.member_video_people p where p.video_id = _video_id and p.user_id = v_me) then
    raise exception '내가 나온 영상만 바꿀 수 있어요';
  end if;
  insert into public.member_video_rights (video_id, user_id, download, share, updated_at)
  values (_video_id, v_me, _download, _share, now())
  on conflict (video_id, user_id) do update
     set download = excluded.download, share = excluded.share, updated_at = now();
  return public.sparvid_rights_get(_video_id);
end $function$;

-- 7) 앱: 저장(북마크) · 저장함
create or replace function public.toggle_community_save(p_entry_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_uid uuid := auth.uid();
  v_saved boolean;
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  if not public._is_active_member(v_uid) then raise exception '승인된 회원만 쓸 수 있어요' using errcode = '42501'; end if;
  if not exists (select 1 from public.champion_journal_entries e where e.id = p_entry_id and e.kind in ('journal', 'video')) then
    raise exception '저장할 수 없는 글이에요';
  end if;
  if not public.community_can_view_entry(v_uid, p_entry_id) then raise exception '볼 수 없는 글입니다'; end if;
  if exists (select 1 from public.community_saves s where s.user_id = v_uid and s.entry_id = p_entry_id) then
    delete from public.community_saves where user_id = v_uid and entry_id = p_entry_id;
    v_saved := false;
  else
    insert into public.community_saves (user_id, entry_id) values (v_uid, p_entry_id);
    v_saved := true;
  end if;
  return jsonb_build_object('success', true, 'saved', v_saved);
end $function$;

create or replace function public.get_my_saved_community(p_limit integer default 60)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_uid uuid := auth.uid();
  v_order text[] := array['white', 'blue', 'red', 'black'];
  v_items jsonb;
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  if not public._is_active_member(v_uid) then raise exception '승인된 회원만 쓸 수 있어요' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'type', case when e.kind = 'video' then 'video' else 'journal' end,
           'id', e.id,
           'userId', e.user_id,
           'nickname', coalesce(nullif(p.nickname, ''), nullif(p.name, ''), '회원'),
           'avatarUrl', p.avatar_url,
           'isStaff', coalesce(p.is_staff, false),
           'staffTitle', p.staff_title,
           'league', coalesce(mp.current_rank::text, 'white'),
           'level', (coalesce(array_position(v_order, mp.current_rank::text), 1) - 1) * 10 + coalesce(mp.current_level, 1),
           'at', e.created_at,
           'pinned', false,
           'prompt', e.prompt,
           'content', e.content,
           'mood', e.mood,
           'photoUrl', e.photo_url,
           'visibility', e.visibility,
           'newbie', false,
           'promoRank', null,
           'promoLevel', null,
           'isMine', e.user_id = v_uid,
           'branch', p.branch_name,
           'hidden', e.hidden_at is not null,
           'comments', (select count(*) from public.champion_journal_comments c where c.entry_id = e.id),
           'count153', (select count(*) from public.community_reactions x where x.target_type = 'journal' and x.target_id = e.id),
           'reacted', exists (select 1 from public.community_reactions x
                               where x.target_type = 'journal' and x.target_id = e.id and x.user_id = v_uid),
           'saved', true,
           'savedAt', s.created_at,
           'video', case when e.kind = 'video' then public._community_video_json(v_uid, e.id) end
         ) order by s.created_at desc), '[]'::jsonb)
    into v_items
    from (select * from public.community_saves where user_id = v_uid order by created_at desc
           limit greatest(1, least(coalesce(p_limit, 60), 200))) s
    join public.champion_journal_entries e on e.id = s.entry_id
    left join public.profiles p on p.user_id = e.user_id
    left join public.member_progress mp on mp.user_id = e.user_id
   where public.community_can_view_entry(v_uid, e.id)
     and (e.kind <> 'video' or public._community_video_on() or public._dm_kind(v_uid) = 'hq');
  return jsonb_build_object('success', true, 'items', v_items);
end $function$;

revoke all on function public.sparvid_rights_get(uuid) from public, anon;
revoke all on function public.sparvid_rights_set(uuid, text, text) from public, anon;
revoke all on function public.toggle_community_save(uuid) from public, anon;
revoke all on function public.get_my_saved_community(integer) from public, anon;
grant execute on function public.sparvid_rights_get(uuid) to authenticated;
grant execute on function public.sparvid_rights_set(uuid, text, text) to authenticated;
grant execute on function public.toggle_community_save(uuid) to authenticated;
grant execute on function public.get_my_saved_community(integer) to authenticated;

-- 8) 커뮤니티 피드 — 영상 글(kind 'video' · 스위치 전에는 본사만) · 저장 표시 · 영상 글 153/댓글은 'journal' 대상
CREATE OR REPLACE FUNCTION public.get_community_feed(p_limit integer DEFAULT 40)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_branch text;
  v_all boolean;
  v_granted boolean;
  v_limit int;
  v_days int;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_week_start timestamptz := date_trunc('week', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  v_order text[] := array['white', 'blue', 'red', 'black'];
  v_items jsonb;
  v_video boolean;
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  if not public._is_active_member(auth.uid()) then raise exception '승인된 회원만 쓸 수 있어요' using errcode = '42501'; end if;
  v_branch := public._community_branch_of(v_uid);
  v_all := public._dm_kind(v_uid) = 'hq';
  -- 본사가 보기 권한을 준 지점장·코치 — 자기 지점 글은 공개 범위·숨김과 상관없이 (2026-10-18)
  v_granted := not v_all and public._community_sees_branch_all(v_uid);
  v_limit := greatest(1, least(coalesce(p_limit, 40), case when v_all then 200 else 80 end));
  v_days := case when v_all then 30 else 14 end;
  -- 커뮤니티 영상 글(2026-12-02) — 스위치를 켜기 전에는 본사만
  v_video := v_all or public._community_video_on();
  if v_branch is null and not v_all then
    return jsonb_build_object('success', true, 'branch', null, 'all_branches', false,
                              'is_staff', public._community_is_staff(v_uid), 'items', '[]'::jsonb);
  end if;

  with
  goal as (
    select distinct on (p.branch_name)
           'goal'::text as type, e.id, e.user_id, e.created_at as at, true as pinned, 1 as pin_order,
           e.prompt, e.content, null::text as mood, e.photo_url, e.visibility, false as newbie,
           null::text as rank_name, null::int as level_number, e.hidden_at
      from public.champion_journal_entries e
      join public.profiles p on p.user_id = e.user_id
     where e.kind = 'weekly_goal' and (e.hidden_at is null or v_all or v_granted)
       and e.created_at >= v_week_start and ((v_all and public.is_branch_visible(p.branch_name)) or p.branch_name = v_branch)
     order by p.branch_name, e.created_at desc
  ),
  promo as (
    select 'promotion'::text, h.id, h.user_id, h.created_at, true, 2,
           null::text, null::text, null::text, null::text, null::text, false,
           h.rank_name::text, h.level_number, null::timestamptz
      from public.level_status_history h
      join public.profiles p on p.user_id = h.user_id
     where h.new_status = 'boss_cleared' and h.created_at >= now() - interval '7 days'
       and ((v_all and public.is_branch_visible(p.branch_name)) or p.branch_name = v_branch)
       and not coalesce(p.is_staff, false) and not coalesce(p.is_test_account, false)
  ),
  posts as (
    select 'journal'::text, e.id, e.user_id, e.created_at, false, 9,
           e.prompt, e.content, e.mood, e.photo_url, e.visibility, false,
           null::text, null::int, e.hidden_at
      from public.champion_journal_entries e
      join public.profiles p on p.user_id = e.user_id
     where e.kind = 'journal' and e.created_at >= now() - make_interval(days => v_days)
       and ((v_all and public.is_branch_visible(p.branch_name))
            or e.user_id = v_uid
            or (v_granted and p.branch_name = v_branch)
            or (e.hidden_at is null and e.visibility = 'branch' and p.branch_name = v_branch)
            or (e.hidden_at is null and e.visibility = 'partners' and public.is_journal_partner(v_uid, e.user_id)))
  ),
  vids as (
    select 'video'::text, e.id, e.user_id, e.created_at, false, 9,
           e.prompt, e.content, e.mood, e.photo_url, e.visibility, false,
           null::text, null::int, e.hidden_at
      from public.champion_journal_entries e
      join public.profiles p on p.user_id = e.user_id
     where v_video and e.kind = 'video' and e.created_at >= now() - make_interval(days => v_days)
       and ((v_all and public.is_branch_visible(p.branch_name))
            or e.user_id = v_uid
            or (v_granted and p.branch_name = v_branch)
            or (e.hidden_at is null and e.visibility = 'branch' and p.branch_name = v_branch))
  ),
  checkins as (
    select distinct on (a.user_id) 'checkin'::text, a.id, a.user_id, a.checked_in_at, false, 9,
           null::text, null::text, null::text, null::text, null::text,
           not exists (select 1 from public.attendance_logs b
                        where b.user_id = a.user_id and coalesce(b.is_duplicate, false) = false
                          and (b.checked_in_at at time zone 'Asia/Seoul')::date < v_today),
           null::text, null::int, null::timestamptz
      from public.attendance_logs a
      join public.profiles p on p.user_id = a.user_id
     where (a.checked_in_at at time zone 'Asia/Seoul')::date = v_today
       and a.checked_in_at <= now()
       and coalesce(a.is_duplicate, false) = false
       and ((v_all and public.is_branch_visible(p.branch_name)) or p.branch_name = v_branch)
       and coalesce(p.community_auto_post, true)
       and not coalesce(p.is_staff, false) and not coalesce(p.is_test_account, false)
     order by a.user_id, a.checked_in_at
  ),
  allx as (
    select * from goal union all select * from promo union all select * from posts union all select * from vids
  ),
  ranked as (
    (select * from allx order by pinned desc, pin_order, at desc limit v_limit) union all (select * from checkins)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'type', r.type,
           'id', r.id,
           'userId', r.user_id,
           'nickname', coalesce(nullif(p.nickname, ''), nullif(p.name, ''), '회원'),
           'avatarUrl', p.avatar_url,
           'isStaff', coalesce(p.is_staff, false),
           'staffTitle', p.staff_title,
           'league', coalesce(mp.current_rank::text, 'white'),
           'level', (coalesce(array_position(v_order, mp.current_rank::text), 1) - 1) * 10 + coalesce(mp.current_level, 1),
           'at', r.at,
           'pinned', r.pinned,
           'prompt', r.prompt,
           'content', r.content,
           'mood', r.mood,
           'photoUrl', r.photo_url,
           'visibility', r.visibility,
           'newbie', r.newbie,
           'promoRank', r.rank_name,
           'promoLevel', case when r.rank_name is null then null
                              else (coalesce(array_position(v_order, r.rank_name), 1) - 1) * 10 + r.level_number end,
           'isMine', r.user_id = v_uid,
           'branch', p.branch_name,
           'hidden', r.hidden_at is not null,
           'comments', case when r.type in ('journal', 'goal', 'video')
                            then (select count(*) from public.champion_journal_comments c where c.entry_id = r.id) else 0 end,
           'count153', (select count(*) from public.community_reactions x
                         where x.target_type = case when r.type in ('goal', 'video') then 'journal' else r.type end and x.target_id = r.id),
           'reacted', exists (select 1 from public.community_reactions x
                               where x.target_type = case when r.type in ('goal', 'video') then 'journal' else r.type end
                                 and x.target_id = r.id and x.user_id = v_uid),
           'saved', r.type in ('journal', 'video')
                    and exists (select 1 from public.community_saves s where s.user_id = v_uid and s.entry_id = r.id),
           'video', case when r.type = 'video' then public._community_video_json(v_uid, r.id) end,
           'welcomes', case when r.newbie then (select count(*) from public.community_welcomes w where w.newbie_user_id = r.user_id) else 0 end,
           'welcomedByMe', r.newbie and exists (select 1 from public.community_welcomes w where w.newbie_user_id = r.user_id and w.sender_user_id = v_uid)
         ) order by r.pinned desc, r.pin_order, r.at desc), '[]'::jsonb)
    into v_items
    from ranked r
    left join public.profiles p on p.user_id = r.user_id
    left join public.member_progress mp on mp.user_id = r.user_id;

  return jsonb_build_object('success', true, 'branch', v_branch, 'all_branches', v_all, 'granted', v_granted,
                            'is_staff', public._community_is_staff(v_uid), 'video_on', public._community_video_on(),
                            'items', v_items);
end $function$;

-- 9) 이미 공개된 영상은 지금 한 번(녹화 시각 그대로)
select public._sparvid_community_sync(v.id, true) from public.member_videos v;

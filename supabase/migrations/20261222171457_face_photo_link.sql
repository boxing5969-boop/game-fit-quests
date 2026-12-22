-- 출입문 사진 링크 문자 (문서 97 · 2026-12-22 대표님
--   「오늘 3개월 주3회 수강권 등록하신 회원님들 사진찍는걸안내를안해드려서 이런경우는 안면인식 사진등록할수있는 링크와 안내를
--    문자로 드리고 문자안에 링크에 사진을 업로드 하거나 찍어서 업로드 하면 마이복서153프로필 사진에 등록되고 브로제이에도 등록될수있게」
--   → 고름 「단추 + 자동」 · 「세 곳 모두」 · 「완성되면 바로」)
--
-- 링크 = myboxer153.com/photo?t=<열쇠 12자> (public/photo/index.html · 로그인 없이). 사진 한 장이 세 곳으로:
--   ① 마이복서153 프로필 사진 — avatars/<회원>/avatar.jpg · profiles.avatar_url
--   ② 출입문(브로제이) 대기열 — broj_face_photos(로봇이 07:12 · 23:12 회차에 브로제이 고객 프로필 사진으로 올리고 지운다)
--   ③ 코치 확인 사진 — coach-photos/<회원>/face.jpg · member_coach_photos(지도자 홈을 켠 지점 회원만)
-- 저장소 올리기 · 153OS 문자는 Edge face-photo-link(서비스 키)가 하고, DB 쓰기는 아래 서버 전용 함수가 한 번에 한다.
-- 링크를 줄 수 있는 회원 = 지금 출입문 사진 자격(_broj_photo_campaign — 진흥회 명단 또는 선릉 만 18세 이상)과 같다.

-- ── 열쇠 ────────────────────────────────────────────────────────────────────
create or replace function public._face_link_token()
returns text
language sql
volatile
set search_path to ''
as $function$
  select translate(encode(extensions.gen_random_bytes(9), 'base64'), '+/', 'Kq')
$function$;

revoke all on function public._face_link_token() from public, anon, authenticated;
grant execute on function public._face_link_token() to service_role;

-- ── 표 ──────────────────────────────────────────────────────────────────────
create table if not exists public.face_photo_links (
  token        text primary key default public._face_link_token(),
  user_id      uuid not null,
  branch_name  text,
  source       text not null default 'staff',
  created_by   uuid,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default (now() + interval '14 days'),
  revoked_at   timestamptz,
  sms_msg_id   uuid,          -- 153OS scheduled_messages.id
  sms_at       timestamptz,   -- 문자 예약 시각
  sms_status   text,          -- queued · sent · failed
  sms_error    text,
  opened_at    timestamptz,   -- 링크 화면을 처음 연 때
  uploaded_at  timestamptz,   -- 마지막으로 사진을 올린 때
  upload_count integer not null default 0,
  constraint face_photo_links_source_chk check (source in ('staff', 'auto')),
  constraint face_photo_links_token_chk check (token ~ '^[A-Za-z0-9]{12}$')
);

create index if not exists face_photo_links_user_idx on public.face_photo_links (user_id, created_at desc);

alter table public.face_photo_links enable row level security;
revoke all on table public.face_photo_links from public, anon, authenticated;
grant select, insert, update, delete on table public.face_photo_links to service_role;

-- ── 회원 한 명의 사진 상태 (서버 전용) ──────────────────────────────────────
create or replace function public._face_link_state(_uid uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_branch text;
  v_name text;
  v_avatar text;
  v_door text;
  v_key text;
  v_coach boolean;
begin
  select p.branch_name, coalesce(nullif(btrim(p.name), ''), nullif(btrim(p.nickname), ''), '회원'), p.avatar_url
    into v_branch, v_name, v_avatar
    from public.profiles p
   where p.user_id = _uid
   order by (p.merged_into is null) desc
   limit 1;
  if not found then
    return null;
  end if;
  v_key := public._broj_photo_campaign(_uid);
  select case when f.withdraw_requested_at is not null then 'withdraw'
              when f.uploaded_at is not null then 'done'
              when f.photo is not null then 'sent'
              else 'none' end
    into v_door
    from public.broj_face_photos f
   where f.user_id = _uid;
  v_coach := coalesce(public._leader_branch_on(v_branch) and public._leader_member_ok(_uid, v_branch), false);
  return jsonb_build_object(
    'branch', v_branch,
    'name', v_name,
    'avatar', coalesce(v_avatar, '') <> '',
    'door', v_key is not null,
    'door_state', coalesce(v_door, 'none'),
    'coach', v_coach);
end
$function$;

revoke all on function public._face_link_state(uuid) from public, anon, authenticated;
grant execute on function public._face_link_state(uuid) to service_role;

-- ── 링크 화면이 여는 곳 (로그인 없이 · 열쇠만) ──────────────────────────────
create or replace function public.face_link_get(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $function$
declare
  l public.face_photo_links%rowtype;
  s jsonb;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9]{12}$' then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  select * into l from public.face_photo_links where token = p_token;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  if l.revoked_at is not null or l.expires_at < now() then
    return jsonb_build_object('ok', false, 'code', 'EXPIRED');
  end if;
  s := public._face_link_state(l.user_id);
  if s is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  if l.opened_at is null then
    update public.face_photo_links set opened_at = now() where token = p_token;
  end if;
  return jsonb_build_object(
    'ok', true,
    'name', s->>'name',
    'door', (s->>'door')::boolean,
    'door_state', s->>'door_state',
    'coach', (s->>'coach')::boolean,
    'avatar', (s->>'avatar')::boolean,
    'uploaded_at', l.uploaded_at,
    'expires_at', l.expires_at);
end
$function$;

revoke all on function public.face_link_get(text) from public;
grant execute on function public.face_link_get(text) to anon, authenticated, service_role;

-- ── 링크 만들기 (서버 전용 — Edge 가 코치 확인 · 자동 대상 확인 뒤 부른다) ───
--   쓸 수 있는 링크가 있으면 그것을 다시 쓴다(14일 연장) — 문자를 다시 보내도 예전 링크가 그대로 열리게.
create or replace function public.face_link_issue(p_staff uuid, p_member uuid, p_source text default 'staff')
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $function$
declare
  s jsonb;
  v_branch text;
  v_phone text;
  l public.face_photo_links%rowtype;
begin
  if p_member is null then
    raise exception 'NOT_FOUND';
  end if;
  if p_source is null or p_source not in ('staff', 'auto') then
    raise exception 'BAD_SOURCE';
  end if;
  s := public._face_link_state(p_member);
  if s is null then
    raise exception 'NOT_FOUND';
  end if;
  v_branch := s->>'branch';
  if p_source = 'staff' then
    if p_staff is null
       or not (coalesce(public._leader_can(p_staff, v_branch), false) or coalesce(public._strategy_hq(p_staff), false)) then
      raise exception 'NO_ACCESS';
    end if;
  end if;
  if not (s->>'door')::boolean then
    raise exception 'NOT_ELIGIBLE';
  end if;
  select regexp_replace(coalesce(p.phone_number, ''), '\D', '', 'g') into v_phone
    from public.profiles p
   where p.user_id = p_member
   order by (p.merged_into is null) desc
   limit 1;
  if coalesce(v_phone, '') !~ '^01[016789][0-9]{7,8}$' then
    raise exception 'NO_PHONE';
  end if;
  select * into l from public.face_photo_links
   where user_id = p_member and revoked_at is null and expires_at > now()
   order by created_at desc
   limit 1
   for update;
  if found then
    update public.face_photo_links set expires_at = now() + interval '14 days'
     where token = l.token
     returning * into l;
  else
    insert into public.face_photo_links (user_id, branch_name, source, created_by)
    values (p_member, v_branch, p_source, p_staff)
    returning * into l;
  end if;
  return jsonb_build_object(
    'ok', true,
    'token', l.token,
    'name', s->>'name',
    'phone', v_phone,
    'branch', v_branch,
    'door_state', s->>'door_state',
    'sms_at', l.sms_at,
    'sms_status', l.sms_status,
    'uploaded_at', l.uploaded_at,
    'expires_at', l.expires_at);
end
$function$;

revoke all on function public.face_link_issue(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.face_link_issue(uuid, uuid, text) to service_role;

-- ── 올리기 전 확인 (서버 전용 — 저장소에 쓰기 전에 열쇠 · 하루 10번을 본다) ───
create or replace function public.face_link_check(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  l public.face_photo_links%rowtype;
  s jsonb;
  v_cnt integer;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9]{12}$' then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  select * into l from public.face_photo_links where token = p_token;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  if l.revoked_at is not null or l.expires_at < now() then
    return jsonb_build_object('ok', false, 'code', 'EXPIRED');
  end if;
  s := public._face_link_state(l.user_id);
  if s is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  select case when f.day = v_today then f.day_count else 0 end into v_cnt
    from public.broj_face_photos f
   where f.user_id = l.user_id;
  return jsonb_build_object(
    'ok', true,
    'user_id', l.user_id,
    'door', (s->>'door')::boolean,
    'coach', (s->>'coach')::boolean,
    'today', coalesce(v_cnt, 0));
end
$function$;

revoke all on function public.face_link_check(text) from public, anon, authenticated;
grant execute on function public.face_link_check(text) to service_role;

-- ── 올린 사진 기록 (서버 전용 — Edge 가 저장소에 올린 뒤 한 번에) ─────────────
--   출입문 대기열 규칙은 broj_photo_submit 과 같다(JPEG · 8KB~650KB · 하루 10번 · 브로제이에 올리면 지움).
create or replace function public.face_link_commit(
  p_token text, p_photo_b64 text, p_consent_version text, p_avatar_url text, p_coach_path text)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $function$
declare
  l public.face_photo_links%rowtype;
  s jsonb;
  v_uid uuid;
  v_bytes bytea;
  v_key text;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_row public.broj_face_photos%rowtype;
  v_door boolean := false;
  v_coach boolean := false;
  v_avatar boolean := false;
begin
  if p_consent_version is distinct from 'link-photo-2026-12-22' then
    raise exception 'CONSENT_VERSION';
  end if;
  if p_token is null or p_token !~ '^[A-Za-z0-9]{12}$' then
    raise exception 'NOT_FOUND';
  end if;
  select * into l from public.face_photo_links where token = p_token for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if l.revoked_at is not null or l.expires_at < now() then
    raise exception 'EXPIRED';
  end if;
  v_uid := l.user_id;
  s := public._face_link_state(v_uid);
  if s is null then
    raise exception 'NOT_FOUND';
  end if;
  if p_photo_b64 is null or length(p_photo_b64) > 900000 then
    raise exception 'PHOTO_SIZE';
  end if;
  begin
    v_bytes := decode(p_photo_b64, 'base64');
  exception when others then
    raise exception 'PHOTO_FORMAT';
  end;
  if octet_length(v_bytes) < 8000 or octet_length(v_bytes) > 650000 then
    raise exception 'PHOTO_SIZE';
  end if;
  if substring(v_bytes from 1 for 3) <> '\xffd8ff'::bytea then
    raise exception 'PHOTO_FORMAT';
  end if;

  -- ② 출입문 대기열
  v_key := public._broj_photo_campaign(v_uid);
  if v_key is not null then
    select * into v_row from public.broj_face_photos b where b.user_id = v_uid for update;
    if found and v_row.day = v_today and v_row.day_count >= 10 then
      raise exception 'TOO_MANY';
    end if;
    insert into public.broj_face_photos as b
      (user_id, campaign_key, photo, photo_bytes, consent_version, consented_at, sent_at, day, day_count,
       uploaded_at, uploaded_by, withdraw_requested_at, updated_at)
    values
      (v_uid, nullif(v_key, 'door'), v_bytes, octet_length(v_bytes), p_consent_version, now(), now(), v_today, 1,
       null, null, null, now())
    on conflict (user_id) do update set
      campaign_key = excluded.campaign_key,
      photo = excluded.photo,
      photo_bytes = excluded.photo_bytes,
      consent_version = excluded.consent_version,
      consented_at = now(),
      sent_at = now(),
      day = v_today,
      day_count = case when b.day = v_today then b.day_count + 1 else 1 end,
      uploaded_at = null,
      uploaded_by = null,
      withdraw_requested_at = null,
      updated_at = now();
    v_door := true;
  end if;

  -- ③ 코치 확인 사진
  if p_coach_path is not null then
    if p_coach_path <> v_uid::text || '/face.jpg' or not (s->>'coach')::boolean then
      raise exception 'COACH_PATH';
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'coach-photos' and o.name = p_coach_path) then
      raise exception 'COACH_MISSING';
    end if;
    insert into public.member_coach_photos (user_id, branch_name, path, consent_version, consent_at, taken_by)
    values (v_uid, s->>'branch', p_coach_path, p_consent_version, now(), v_uid)
    on conflict (user_id) do update
      set branch_name = excluded.branch_name,
          path = excluded.path,
          consent_version = excluded.consent_version,
          consent_at = excluded.consent_at,
          taken_by = excluded.taken_by,
          updated_at = now(),
          removed_at = null,
          removed_by = null,
          remove_reason = null,
          purged_at = null;
    v_coach := true;
  end if;

  -- ① 프로필 사진
  if p_avatar_url is not null then
    if p_avatar_url not like 'https://whnczhxyjmyywhlfbgsd.supabase.co/storage/v1/object/public/avatars/'
                             || v_uid::text || '/avatar.jpg?t=%' then
      raise exception 'AVATAR_URL';
    end if;
    update public.profiles set avatar_url = p_avatar_url where user_id = v_uid;
    v_avatar := true;
  end if;

  update public.face_photo_links
     set uploaded_at = now(), upload_count = upload_count + 1
   where token = p_token;
  return jsonb_build_object('ok', true, 'door', v_door, 'coach', v_coach, 'avatar', v_avatar);
end
$function$;

revoke all on function public.face_link_commit(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.face_link_commit(text, text, text, text, text) to service_role;

-- ── 자동 대상 (서버 전용) ───────────────────────────────────────────────────
--   선릉에서 앱으로 수강권(기간이 있는 상품)을 결제하고 2시간이 지났는데 출입문 사진 기록이 한 번도 없는 회원.
--   진흥회 명단(따로 안내)과 지도진 · 체험용 계정은 뺀다. 한 사람에게 30일에 한 번만.
create or replace function public.face_link_auto_targets()
returns table(user_id uuid)
language sql
stable
security definer
set search_path to 'public'
as $function$
  select distinct o.user_id
    from public.payment_orders o
    join public.profiles p on p.user_id = o.user_id and p.merged_into is null
   where o.status = 'paid'
     and o.paid_at between now() - interval '3 days' and now() - interval '2 hours'
     and coalesce(o.duration_days, 0) > 0
     and o.branch_name = (select s.branch_name from public.broj_entry_settings s where s.id = 1)
     and not coalesce(p.is_staff, false)
     and not coalesce(p.is_test_account, false)
     and public._broj_photo_campaign(o.user_id) = 'door'
     and not exists (select 1 from public.broj_face_photos f where f.user_id = o.user_id)
     and not exists (select 1 from public.face_photo_links l
                      where l.user_id = o.user_id and l.created_at > now() - interval '30 days')
$function$;

revoke all on function public.face_link_auto_targets() from public, anon, authenticated;
grant execute on function public.face_link_auto_targets() to service_role;

-- ── 회원 상세 사진 창이 보는 마지막 링크 상태 (그 지점 지도진 · 본사) ────────
create or replace function public.face_link_status(p_member uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_me uuid := auth.uid();
  v_branch text;
  l public.face_photo_links%rowtype;
begin
  if v_me is null or p_member is null then
    return null;
  end if;
  select p.branch_name into v_branch from public.profiles p
   where p.user_id = p_member
   order by (p.merged_into is null) desc
   limit 1;
  if v_branch is null
     or not (coalesce(public._leader_can(v_me, v_branch), false) or coalesce(public._strategy_hq(v_me), false)) then
    return null;
  end if;
  select * into l from public.face_photo_links
   where user_id = p_member
   order by coalesce(sms_at, created_at) desc
   limit 1;
  return jsonb_build_object(
    'can_send', public._broj_photo_campaign(p_member) is not null,
    'sms_at', l.sms_at,
    'sms_status', l.sms_status,
    'opened_at', l.opened_at,
    'uploaded_at', l.uploaded_at);
end
$function$;

revoke all on function public.face_link_status(uuid) from public, anon;
grant execute on function public.face_link_status(uuid) to authenticated, service_role;

-- 자동 보내기 크론은 Edge 시험이 끝난 뒤 따로 건다 → 20261222*_face_photo_link_cron.sql

-- 회원 확인 사진 한 장 → 브로제이 출입문 + 마이복서153 지도진 확인 (2026-12-10 대표님
--   「사진저장 해서 브로제이에 올려야되 그리고 마이복서153에서도 앞으로 사진 확인하게 해줘 얼굴을 알면 회원관리할때 더편할것같아」
--   → 동의는 「한 칸 · 선택」 · 이미 얼굴 등록한 분께 사진 부탁 알림 · 문서 66 · 80 · 82)
--
-- 1) 동의 판
--    · 'member-photo-2026-12-10' — 회원 본인이 얼굴 등록 창에서 한 칸으로 동의(출입문 + 지도진 확인).
--      같은 사진이 broj_photo_submit(출입문 대기열 · 브로제이에 올리면 지움)과 member_face_photo_saved(코치 확인 사진)로 간다.
--    · 'coach-photo-v2' — 데스크 폰 「여기서 찍기」(회원이 그 폰에서 읽고 누름). 지도진 확인 + 선릉은 출입문에도.
--    옛 판(broj-photo-2026-12-07 · coach-photo-self-v1 · coach-photo-v1)도 그대로 받는다(앱을 새로 고치기 전 화면).
-- 2) broj_photo_submit_for(회원, 사진, 판) — 데스크 사진을 출입문 대기열에도(그 지점 지도진 · 본사 · 출입문 자격 회원만)
-- 3) member_photo_paths(회원들) — 회원관리 목록이 사진 경로를 한 번에(볼 수 있는 회원만 · 300명까지)
--    member_photo_info(회원) — 회원 상세: 사진 경로 + 이 화면에서 찍을 수 있는지
-- 함수 본문은 12/10 운영 DB 지금 정의 위에 고쳤다(동의 판 검사 줄만 바뀜).

-- ── 1) 동의 판 ─────────────────────────────────────────────────────────────
create or replace function public.broj_photo_submit(p_photo_b64 text, p_consent_version text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_key text;
  v_bytes bytea;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_row public.broj_face_photos%rowtype;
begin
  if v_uid is null then
    raise exception 'LOGIN_REQUIRED';
  end if;
  v_key := public._broj_photo_campaign(v_uid);
  if v_key is null then
    raise exception 'NOT_ELIGIBLE';
  end if;
  -- 2026-12-10: 회원 확인 사진 판(한 칸 동의)도 받는다
  if p_consent_version is null or p_consent_version not in ('broj-photo-2026-12-07', 'member-photo-2026-12-10') then
    raise exception 'CONSENT_VERSION';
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
  -- JPEG 만(앱 카메라 한 장 · FF D8 FF)
  if substring(v_bytes from 1 for 3) <> '\xffd8ff'::bytea then
    raise exception 'PHOTO_FORMAT';
  end if;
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
  return jsonb_build_object('ok', true, 'sent_at', now());
end;
$function$;

create or replace function public.member_face_photo_saved(p_consent_version text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_me uuid := auth.uid();
  v_branch text;
  v_path text;
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  -- 2026-12-10: 회원 확인 사진 판(한 칸 동의)도 받는다
  if p_consent_version is null or p_consent_version not in ('coach-photo-self-v1', 'member-photo-2026-12-10') then
    raise exception '동의 문구 판이 맞지 않아요' using errcode = '22023';
  end if;
  select p.branch_name into v_branch from public.profiles p where p.user_id = v_me;
  if not coalesce(public._leader_branch_on(v_branch) and public._leader_member_ok(v_me, v_branch), false) then
    raise exception '코치님 확인 사진을 쓰는 지점 회원이 아니에요' using errcode = '42501';
  end if;
  v_path := v_me::text || '/face.jpg';
  if not exists (select 1 from storage.objects o where o.bucket_id = 'coach-photos' and o.name = v_path) then
    raise exception '사진이 아직 올라가지 않았어요' using errcode = 'P0002';
  end if;
  insert into public.member_coach_photos (user_id, branch_name, path, consent_version, consent_at, taken_by)
  values (v_me, v_branch, v_path, p_consent_version, now(), v_me)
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
  return jsonb_build_object('ok', true, 'path', v_path);
end
$function$;

create or replace function public.leader_photo_saved(p_member uuid, p_consent_version text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_me uuid := auth.uid();
  v_branch text;
  v_path text := p_member::text || '/face.jpg';
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  -- 2026-12-10: coach-photo-v2(데스크 사진 · 출입문에도)도 받는다
  if p_consent_version is null or p_consent_version not in ('coach-photo-v1', 'coach-photo-v2') then
    raise exception '동의 문구 판이 맞지 않아요' using errcode = '22023';
  end if;
  select p.branch_name into v_branch from public.profiles p where p.user_id = p_member;
  if not public._leader_branch_on(v_branch) or not public._leader_member_ok(p_member, v_branch) then
    raise exception '지도자 홈을 켠 지점 회원이 아니에요' using errcode = '42501';
  end if;
  if not public._leader_can(v_me, v_branch) then
    raise exception '지점 지도진만 사진을 남길 수 있어요' using errcode = '42501';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'coach-photos' and o.name = v_path) then
    raise exception '사진이 아직 올라가지 않았어요' using errcode = 'P0002';
  end if;
  insert into public.member_coach_photos (user_id, branch_name, path, consent_version, consent_at, taken_by)
  values (p_member, v_branch, v_path, p_consent_version, now(), v_me)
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
  return jsonb_build_object('ok', true, 'path', v_path);
end
$function$;

-- ── 2) 데스크 사진 → 출입문 대기열 ────────────────────────────────────────────
create or replace function public.broj_photo_submit_for(p_member uuid, p_photo_b64 text, p_consent_version text)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $function$
declare
  v_me uuid := auth.uid();
  v_branch text;
  v_key text;
  v_bytes bytea;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_row public.broj_face_photos%rowtype;
begin
  if v_me is null then
    raise exception 'LOGIN_REQUIRED';
  end if;
  if p_consent_version is distinct from 'coach-photo-v2' then
    raise exception 'CONSENT_VERSION';
  end if;
  select p.branch_name into v_branch from public.profiles p where p.user_id = p_member
   order by (p.merged_into is null) desc limit 1;
  if v_branch is null or not coalesce(public._leader_can(v_me, v_branch), false) then
    raise exception 'NO_ACCESS';
  end if;
  if not coalesce(public._leader_member_ok(p_member, v_branch), false) then
    raise exception 'NOT_MEMBER';
  end if;
  v_key := public._broj_photo_campaign(p_member);
  if v_key is null then
    raise exception 'NOT_ELIGIBLE';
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
  select * into v_row from public.broj_face_photos b where b.user_id = p_member for update;
  if found and v_row.day = v_today and v_row.day_count >= 10 then
    raise exception 'TOO_MANY';
  end if;
  insert into public.broj_face_photos as b
    (user_id, campaign_key, photo, photo_bytes, consent_version, consented_at, sent_at, day, day_count,
     uploaded_at, uploaded_by, withdraw_requested_at, updated_at)
  values
    (p_member, nullif(v_key, 'door'), v_bytes, octet_length(v_bytes), p_consent_version, now(), now(), v_today, 1,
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
  return jsonb_build_object('ok', true, 'sent_at', now());
end;
$function$;

revoke all on function public.broj_photo_submit_for(uuid, text, text) from public, anon;
grant execute on function public.broj_photo_submit_for(uuid, text, text) to authenticated;

-- ── 3) 회원관리에서 사진 보기 ────────────────────────────────────────────────
create or replace function public.member_photo_paths(p_members uuid[])
returns table(user_id uuid, path text, updated_at timestamptz)
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_me uuid := auth.uid();
  v_hq boolean;
begin
  if v_me is null or p_members is null then
    return;
  end if;
  v_hq := public._strategy_hq(v_me);
  return query
    select c.user_id, c.path, c.updated_at
      from public.member_coach_photos c
     where c.user_id = any (p_members[1:300])
       and c.removed_at is null
       and c.path is not null
       and (v_hq or coalesce(public._leader_can(v_me, c.branch_name), false));
end
$function$;

revoke all on function public.member_photo_paths(uuid[]) from public, anon;
grant execute on function public.member_photo_paths(uuid[]) to authenticated;

create or replace function public.member_photo_info(p_member uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_me uuid := auth.uid();
  v_branch text;
  v_path text;
  v_at timestamptz;
  v_can boolean;
begin
  if v_me is null or p_member is null then
    return null;
  end if;
  select p.branch_name into v_branch from public.profiles p where p.user_id = p_member
   order by (p.merged_into is null) desc limit 1;
  if v_branch is null or not coalesce(public._leader_can(v_me, v_branch), false) then
    return jsonb_build_object('path', null, 'at', null, 'can_take', false);
  end if;
  select c.path, c.updated_at into v_path, v_at
    from public.member_coach_photos c
   where c.user_id = p_member and c.removed_at is null and c.path is not null;
  v_can := coalesce(public._leader_branch_on(v_branch) and public._leader_member_ok(p_member, v_branch), false);
  return jsonb_build_object('path', v_path, 'at', v_at, 'can_take', v_can, 'door', public._broj_photo_campaign(p_member) is not null);
end
$function$;

revoke all on function public.member_photo_info(uuid) from public, anon;
grant execute on function public.member_photo_info(uuid) to authenticated;

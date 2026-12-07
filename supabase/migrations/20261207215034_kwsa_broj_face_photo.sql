-- 진흥회 회원 출입문(브로제이) 얼굴 사진 (2026-12-07 대표님 「프로필사진만 올리면 출입문이 얼굴을 인식되 안면인식용 사진 보내기 단계를 넣자」)
--
-- 선릉역점 출입문은 브로제이가 연다 — 브로제이 고객 「프로필 사진」이 곧 출입문 얼굴 인식 사진이다.
-- 앱 얼굴 출석 등록(face-enroll)은 사진을 남기지 않는다(휴대폰이 특징값 128개만 보냄). 그래서 진흥회 명단 회원이
-- 얼굴 등록 창에서 「출입문에도 등록」에 따로 동의하면, 같은 순간 찍은 정면 한 장을 여기에 잠깐 둔다.
--   · 클로드가 열쇠 RPC(broj_photo_pending)로 작업 공간 파일로 꺼내(대화에 사진을 싣지 않는다) 브로제이 프로필 사진에 올리고,
--     broj_photo_mark_uploaded 로 사진을 바로 지운다(photo = null · 올린 시각만 남김 → 앱 카드에 「출입문 등록 끝」).
--   · 안 올린 사진은 14일 뒤 매일 03:41(KST) 정리로 지운다 · 행사 끝 30일 뒤 줄도 지운다.
--   · 회원이 취소하면: 올리기 전이면 줄을 지우고, 올린 뒤면 삭제 요청만 적어 둔다(브로제이 사진은 클로드 · 데스크가 지움).
-- 꺼내기 열쇠는 이 파일에 없다 — DB 가 처음 만들 때 무작위로 만든다(서비스 역할만 읽는 표).

-- 1) 사진 표 ──────────────────────────────────────────────────────────
create table if not exists public.broj_face_photos (
  user_id uuid primary key references auth.users(id) on delete cascade,
  campaign_key text not null references public.promo_campaigns(key) on delete cascade,
  photo bytea,
  photo_bytes integer,
  consent_version text not null,
  consented_at timestamptz not null default now(),
  sent_at timestamptz not null default now(),
  day date not null default ((now() at time zone 'Asia/Seoul')::date),
  day_count integer not null default 1,
  uploaded_at timestamptz,
  uploaded_by text,
  withdraw_requested_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.broj_face_photos enable row level security;
revoke all on public.broj_face_photos from anon, authenticated;
comment on table public.broj_face_photos is '진흥회 회원 출입문(브로제이) 얼굴 사진 — 잠깐 보관 · 브로제이에 올리면 사진은 지운다 · 함수로만 (2026-12-07)';

-- 2) 꺼내기 열쇠 (서비스 역할만 읽는다 · 값은 DB 가 만든다) ────────────────────
create table if not exists public.broj_photo_export_key (
  id integer primary key default 1 check (id = 1),
  key text not null default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  created_at timestamptz not null default now()
);
alter table public.broj_photo_export_key enable row level security;
revoke all on public.broj_photo_export_key from anon, authenticated;
insert into public.broj_photo_export_key (id) values (1) on conflict (id) do nothing;

-- 3) 받을 수 있나 — 진흥회 명단 회원(행사 기간 · 선릉역점) ──────────────────────
create or replace function public._broj_photo_campaign(_uid uuid)
returns text
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_branch text;
  v_reason text;
begin
  select p.branch_name into v_branch from public.profiles p where p.user_id = _uid;
  v_reason := public._promo_block_reason(_uid, 'kwsa_2026', v_branch);
  if v_reason is null or v_reason = 'used' then
    return 'kwsa_2026';
  end if;
  return null;
end;
$$;
revoke all on function public._broj_photo_campaign(uuid) from public, anon, authenticated;

-- 4) 회원 — 보내기 · 상태 · 취소 ──────────────────────────────────────────
create or replace function public.broj_photo_submit(p_photo_b64 text, p_consent_version text)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $$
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
  if p_consent_version is distinct from 'broj-photo-2026-12-07' then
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
    (v_uid, v_key, v_bytes, octet_length(v_bytes), p_consent_version, now(), now(), v_today, 1,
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
$$;
revoke all on function public.broj_photo_submit(text, text) from public, anon;
grant execute on function public.broj_photo_submit(text, text) to authenticated;

create or replace function public.my_broj_photo_status()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_key text;
  r public.broj_face_photos%rowtype;
  v_found boolean;
begin
  if v_uid is null then
    return null;
  end if;
  v_key := public._broj_photo_campaign(v_uid);
  select * into r from public.broj_face_photos b where b.user_id = v_uid;
  v_found := found;
  return jsonb_build_object(
    'eligible', v_key is not null,
    'sent_at', r.sent_at,
    'pending', v_found and r.photo is not null and r.uploaded_at is null,
    'uploaded_at', r.uploaded_at,
    'withdraw_requested', v_found and r.withdraw_requested_at is not null
  );
end;
$$;
revoke all on function public.my_broj_photo_status() from public, anon;
grant execute on function public.my_broj_photo_status() to authenticated;

create or replace function public.broj_photo_cancel()
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  r public.broj_face_photos%rowtype;
begin
  if v_uid is null then
    raise exception 'LOGIN_REQUIRED';
  end if;
  select * into r from public.broj_face_photos b where b.user_id = v_uid for update;
  if not found then
    return jsonb_build_object('ok', true, 'state', 'none');
  end if;
  if r.uploaded_at is null then
    delete from public.broj_face_photos b where b.user_id = v_uid;
    return jsonb_build_object('ok', true, 'state', 'deleted');
  end if;
  update public.broj_face_photos b set withdraw_requested_at = now(), updated_at = now() where b.user_id = v_uid;
  return jsonb_build_object('ok', true, 'state', 'withdraw_requested');
end;
$$;
revoke all on function public.broj_photo_cancel() from public, anon;
grant execute on function public.broj_photo_cancel() to authenticated;

-- 5) 클로드 — 꺼내기 · 올림 표시 · 삭제 요청 끝 (열쇠가 맞아야만) ─────────────────
create or replace function public._broj_export_key_ok(p_key text)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select p_key is not null and length(p_key) >= 32
     and p_key = (select k.key from public.broj_photo_export_key k where k.id = 1);
$$;
revoke all on function public._broj_export_key_ok(text) from public, anon, authenticated;

create or replace function public.broj_photo_pending(p_key text)
returns table (
  r_user_id uuid,
  r_name text,
  r_phone text,
  r_branch text,
  r_photo_b64 text,
  r_sent_at timestamptz,
  r_withdraw boolean
)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  return query
    select b.user_id,
           p.name,
           regexp_replace(coalesce(p.phone_number, ''), '[^0-9]', '', 'g'),
           p.branch_name,
           case when b.photo is not null and b.uploaded_at is null then encode(b.photo, 'base64') end,
           b.sent_at,
           b.withdraw_requested_at is not null
      from public.broj_face_photos b
      join public.profiles p on p.user_id = b.user_id
     where (b.photo is not null and b.uploaded_at is null) or b.withdraw_requested_at is not null
     order by b.sent_at;
end;
$$;
revoke all on function public.broj_photo_pending(text) from public;
grant execute on function public.broj_photo_pending(text) to anon, authenticated;

create or replace function public.broj_photo_mark_uploaded(p_key text, p_user uuid, p_by text)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $$
declare
  v_n integer;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  update public.broj_face_photos b
     set photo = null, photo_bytes = null, uploaded_at = now(), uploaded_by = left(coalesce(p_by, ''), 60), updated_at = now()
   where b.user_id = p_user and b.photo is not null;
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', v_n = 1);
end;
$$;
revoke all on function public.broj_photo_mark_uploaded(text, uuid, text) from public;
grant execute on function public.broj_photo_mark_uploaded(text, uuid, text) to anon, authenticated;

create or replace function public.broj_photo_withdraw_done(p_key text, p_user uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $$
declare
  v_n integer;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  delete from public.broj_face_photos b where b.user_id = p_user and b.withdraw_requested_at is not null;
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', v_n = 1);
end;
$$;
revoke all on function public.broj_photo_withdraw_done(text, uuid) from public;
grant execute on function public.broj_photo_withdraw_done(text, uuid) to anon, authenticated;

-- 6) 정리 — 안 올린 사진 14일 · 행사 끝 30일 뒤 줄 ───────────────────────────
create or replace function public.broj_photo_retention()
returns void
language sql
volatile
security definer
set search_path to 'public'
as $$
  update public.broj_face_photos
     set photo = null, photo_bytes = null, updated_at = now()
   where photo is not null and uploaded_at is null and sent_at < now() - interval '14 days';
  delete from public.broj_face_photos b
   using public.promo_campaigns c
   where c.key = b.campaign_key
     and c.ends_at < now() - interval '30 days'
     and b.withdraw_requested_at is null;
$$;
revoke all on function public.broj_photo_retention() from public, anon, authenticated;

select cron.schedule('broj-photo-retention', '41 18 * * *', $cron$select public.broj_photo_retention()$cron$);

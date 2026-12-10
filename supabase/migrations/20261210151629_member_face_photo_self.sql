-- 회원이 얼굴 출석을 등록하면서 직접 남기는 코치 확인 사진 (2026-12-10 대표님 「진흥회 회원님들이 사진도 보내는데 … 지도진들이 얼굴확인가능하게」
--   → 「그지점 지도진만 · 동의는 얼굴촬영할때」 → 브로제이 사진 일괄은 막혀서 「1번진행하자」)
--
-- 11/26 「코치용 사진(사진 A안)」(20261126122904_leader_home.sql)을 그대로 쓴다 — 같은 저장소 coach-photos/<회원>/face.jpg ·
-- 같은 표 member_coach_photos · 같은 보관(수강권 끝나고 photo_keep_days 뒤 크론 leader-kpi 가 지움) · 같은 보는 사람(그 지점 지도진 · 본사).
-- 다른 점: 코치가 찍는 대신 회원이 얼굴 출석 등록 창에서 따로 동의(선택)하고 같은 순간의 정면 한 장을 올린다(taken_by = 본인 · 판 coach-photo-self-v1).
--
-- ① can_access_coach_photo — 본인 사진: 읽기 · 지우기는 언제나, 올리기는 지도자 홈을 켠 지점 회원일 때만(코치 길은 그대로)
-- ② member_face_photo_status() — {on, has} 등록 창에 칸을 보일지 · 지금 사진이 있는지
-- ③ member_face_photo_saved(판) — 올린 뒤 기록. 빼기는 기존 leader_photo_remove(본인 허용)를 쓴다.

-- ── ① 저장소 정책 도우미 — DB 지금 정의 위에 본인 길만 더함(authenticated 실행 그대로) ──
create or replace function public.can_access_coach_photo(_name text, _write boolean default false)
 returns boolean
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  v_name text := coalesce(_name, '');
  v_member uuid;
  v_branch text;
begin
  if auth.uid() is null
     or v_name !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/face\.jpg$' then
    return false;
  end if;
  v_member := split_part(v_name, '/', 1)::uuid;
  select p.branch_name into v_branch from public.profiles p where p.user_id = v_member;
  -- 2026-12-10: 회원 본인 — 읽기 · 지우기는 언제나, 올리기는 켠 지점 회원일 때만
  if v_member = auth.uid() then
    if _write then
      return v_branch is not null and public._leader_branch_on(v_branch) and public._leader_member_ok(v_member, v_branch);
    end if;
    return true;
  end if;
  if v_branch is null then
    return public._strategy_hq(auth.uid()) and not _write;
  end if;
  if _write and not (public._leader_branch_on(v_branch) and public._leader_member_ok(v_member, v_branch)) then
    return false;
  end if;
  return coalesce(public._leader_can(auth.uid(), v_branch), false);
end
$function$;

-- ── ② 내 상태 ──
create or replace function public.member_face_photo_status()
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  v_me uuid := auth.uid();
  v_branch text;
begin
  if v_me is null then
    return jsonb_build_object('on', false, 'has', false);
  end if;
  select p.branch_name into v_branch from public.profiles p where p.user_id = v_me;
  return jsonb_build_object(
    'on', coalesce(public._leader_branch_on(v_branch) and public._leader_member_ok(v_me, v_branch), false),
    'has', exists (select 1 from public.member_coach_photos x
                    where x.user_id = v_me and x.removed_at is null and x.purged_at is null));
end
$function$;

-- ── ③ 올린 뒤 기록 ──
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
  if p_consent_version is null or p_consent_version not in ('coach-photo-self-v1') then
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

revoke all on function public.member_face_photo_status() from public, anon;
revoke all on function public.member_face_photo_saved(text) from public, anon;
grant execute on function public.member_face_photo_status() to authenticated;
grant execute on function public.member_face_photo_saved(text) to authenticated;

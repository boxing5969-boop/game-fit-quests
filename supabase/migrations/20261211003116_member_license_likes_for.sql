-- DB 5단계 ② (2026-12-11 · 문서 85) — 회원 라이선스(get_member_license) 64ms → 1~2ms
--
-- 무엇: 받은 하트 수를 셀 때 _counted_nickname_likes(null) 로 '전체' 하트 304개를 모두 판정한 뒤(하트마다
--   _is_rankable_member · has_role · _is_hq_heart_target · _is_heart_coach 를 여러 번) 그 회원 것만 골랐다.
--   SQL 함수지만 SECURITY DEFINER + search_path 라 안쪽으로 펴지지 않아 거르기가 앞으로 못 온다.
-- 어떻게: 같은 판정 식에 'l.target_id = p_target' 만 더한 _counted_nickname_likes_for(p_target) 를 만들고
--   get_member_license 의 v_likes 한 줄만 그것으로 바꾼다. 다른 줄은 DB 지금 정의 그대로.
-- 확인: 하트를 받은 회원 전체 + 무작위 60명 = 145명, 옛 식 ↔ 새 식 차이 0 · 평균 63.67ms → 1.37ms.
-- 되돌리기: get_member_license 의 v_likes 줄을 아래 옛 줄로 다시 바꾸면 된다(새 도우미는 남겨도 무해).
--   select count(*)::int into v_likes from public._counted_nickname_likes(null) c where c.target_id = p_user;

create or replace function public._counted_nickname_likes_for(p_target uuid)
returns integer
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
  -- _counted_nickname_likes(null) 와 같은 판정 — 받는 사람을 먼저 거른다 (그 함수가 바뀌면 여기도 같이)
  select count(*)::int
    from public.nickname_likes l
    join public.profiles t  on t.user_id  = l.target_id
    join public.profiles lk on lk.user_id = l.liker_id
   where l.target_id = p_target
     and coalesce(t.branch_name, '') <> ''
     and l.created_at <= now()
     and (public._is_rankable_member(l.target_id)
          or ((public.has_role(l.liker_id, 'super_admin') or public.has_role(l.liker_id, 'admin'))
              and public._is_hq_heart_target(l.target_id))
          or (lk.branch_name = t.branch_name
              and public._is_heart_coach(l.liker_id)
              and public._is_hq_heart_target(l.target_id)))
     and (
       (    l.branch_name  = t.branch_name
        and lk.branch_name = t.branch_name
        and coalesce(lk.must_change_credentials, false) = false
        and public._is_rankable_member(l.liker_id))
       or (    l.branch_name  = t.branch_name
           and lk.branch_name = t.branch_name
           and coalesce(lk.must_change_credentials, false) = false
           and public._is_heart_coach(l.liker_id))
       or public.has_role(l.liker_id, 'super_admin')
       or public.has_role(l.liker_id, 'admin')
     );
$function$;

revoke all on function public._counted_nickname_likes_for(uuid) from public, anon, authenticated;
grant execute on function public._counted_nickname_likes_for(uuid) to service_role;

CREATE OR REPLACE FUNCTION public.get_member_license(p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_me public.profiles%rowtype;
  v_t public.profiles%rowtype;
  v_mp public.member_progress%rowtype;
  v_admin boolean;
  v_coach boolean;
  v_has_nick boolean;
  v_parts jsonb;
  v_likes integer;
  v_reason text;
  v_staff text;
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  if not public._is_active_member(auth.uid()) then raise exception '승인된 회원만 쓸 수 있어요' using errcode = '42501'; end if;
  if p_user is null then raise exception '회원을 찾을 수 없어요'; end if;
  select * into v_me from public.profiles where user_id = v_uid;
  select * into v_t from public.profiles where user_id = p_user;
  if v_t.user_id is null then raise exception '회원을 찾을 수 없어요'; end if;
  v_admin := public.has_role(v_uid, 'super_admin') or public.has_role(v_uid, 'admin');
  -- 코치 · 지점장 (2026-10-27) — 같은 지점 회원에게 하트
  v_coach := not v_admin and public._is_heart_coach(v_uid);

  if p_user <> v_uid then
    if not v_admin and (coalesce(v_me.branch_name, '') = '' or v_me.branch_name is distinct from v_t.branch_name) then
      raise exception '같은 지점 회원의 라이센스만 볼 수 있어요';
    end if;
    -- 체험용(테스트) 계정만 막는다 — 코치·지점장·운영진은 카드가 열리고 표시가 붙는다 (2026-10-18)
    if coalesce(v_t.is_test_account, false) then
      raise exception '라이센스를 볼 수 없는 계정이에요';
    end if;
  end if;

  v_staff := case
    when exists (select 1 from public.user_roles ur where ur.user_id = p_user and ur.role in ('super_admin', 'admin')) then 'admin'
    when exists (select 1 from public.user_roles ur where ur.user_id = p_user and ur.role = 'branch_manager') then 'branch_manager'
    when coalesce(v_t.is_staff, false)
      or exists (select 1 from public.user_roles ur where ur.user_id = p_user and ur.role = 'coach') then 'coach'
    else null
  end;

  select * into v_mp from public.member_progress where user_id = p_user;
  v_has_nick := nullif(btrim(v_t.nickname), '') is not null and btrim(v_t.nickname) <> btrim(coalesce(v_t.name, ''));
  select cp.parts_json into v_parts
    from public.member_character_assignments a
    join public.character_presets cp on cp.id = a.preset_id
   where a.user_id = p_user and a.is_active
   order by a.updated_at desc nulls last
   limit 1;
  -- 받은 하트 — 그 회원 것만 먼저 골라 센다 (2026-12-11 DB 5단계 ② · 같은 판정 · 64ms → 1~2ms)
  v_likes := public._counted_nickname_likes_for(p_user);

  -- 하트를 못 누르는 이유 (닉네임 조건은 2026-09-30 삭제 · 운영진 계정은 하트를 받지 않는다 2026-10-18)
  --   본사가 보면 승인된 지점 회원은 지점 회원 판정과 상관없이 하트 가능 (2026-10-25)
  --   코치 · 지점장도 같은 지점 회원에게 하트 — 받는 사람 규칙은 본사와 같다 (2026-10-27)
  v_reason := case
    when p_user = v_uid then 'self'
    when v_staff is not null then 'target_staff'
    when not public._is_rankable_member(p_user)
         and not ((v_admin or v_coach) and public._is_hq_heart_target(p_user)) then 'target_not_member'
    when v_admin then null
    when not v_coach and not public._is_rankable_member(v_uid) then 'not_member'
    when coalesce(v_me.must_change_credentials, false) then 'change_credentials'
    else null
  end;

  return jsonb_build_object(
    'user_id', p_user,
    'display', coalesce(nullif(btrim(v_t.nickname), ''), nullif(btrim(v_t.name), ''), '익명 복서'),
    'has_nickname', v_has_nick,
    'branch', v_t.branch_name,
    'rank', coalesce(v_mp.current_rank::text, 'white'),
    'level', coalesce(v_mp.current_level, 1),
    'bosses_cleared', coalesce(v_mp.bosses_cleared, 0),
    'streak_days', coalesce(v_mp.streak_days, 0),
    'master_track_unlocked', coalesce(v_mp.master_track_unlocked, false),
    'master_level', coalesce(v_mp.master_level, 0),
    'overall_level', v_mp.overall_level,
    'avatar_url', v_t.avatar_url,
    'parts_json', v_parts,
    'issued_at', v_t.created_at,
    'pt', public.is_pt_active(p_user),
    'likes', v_likes,
    'liked_by_me', exists (select 1 from public.nickname_likes l where l.liker_id = v_uid and l.target_id = p_user),
    'is_me', p_user = v_uid,
    'can_like', v_reason is null,
    'like_reason', v_reason,
    'staff_role', v_staff,
    'staff_title', case when v_staff is not null then nullif(btrim(v_t.staff_title), '') end
  );
end;
$function$;

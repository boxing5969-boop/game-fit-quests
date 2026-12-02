-- 커뮤니티 영상 글 — 스위치(_community_video_on)가 꺼져 있을 때 짝꿍 피드 · 댓글 · 저장 · 153 경로로 새던 것 막기
-- (2026-12-03 풀파워 검수 G-4: get_community_feed · get_my_saved_community 만 스위치를 봤다 — 캡션 · 글 id · 댓글이 짝꿍(다른 지점 포함)에게 보였다)
-- 작성자 본인 · 본사는 그대로 본다. 스위치를 켜면 예전 규칙 그대로.

create or replace function public.community_can_view_entry(p_viewer uuid, p_entry_id uuid)
 returns boolean
 language plpgsql
 stable security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  e record;
  v_branch text;
begin
  if p_viewer is null then return false; end if;
  select user_id, visibility, hidden_at, kind into e from public.champion_journal_entries where id = p_entry_id;
  if not found then return false; end if;
  if e.user_id = p_viewer then return true; end if;
  -- 본사(전체관리자·관리자)는 친구만 · 나만 보기 · 숨긴 글까지 모두 (2026-10-16)
  if public._dm_kind(p_viewer) = 'hq' then return true; end if;
  -- 영상 글은 스위치를 켜기 전에는 작성자 · 본사만 (2026-12-03)
  if e.kind = 'video' and not public._community_video_on() then return false; end if;
  -- 본사가 보기 권한을 준 지점장·코치 — 자기 지점 회원 글은 모두 (2026-10-18)
  if public._community_granted_for(p_viewer, e.user_id) then return true; end if;
  if e.hidden_at is not null then return false; end if;
  -- 나만 보기는 여기까지 (2026-10-18)
  if e.visibility = 'private' then return false; end if;
  if e.visibility = 'branch' then
    v_branch := public._community_branch_of(p_viewer);
    if v_branch is not null and v_branch = public._community_branch_of(e.user_id) then return true; end if;
  end if;
  return public.is_journal_partner(p_viewer, e.user_id);
end $function$;

create or replace function public.get_partner_journal_feed(p_limit integer default 10)
 returns table(id uuid, user_id uuid, display_name text, prompt text, content text, mood text, created_at timestamp with time zone, comment_count integer, relation text)
 language plpgsql
 stable security definer
 set search_path to 'public', 'pg_temp'
as $function$
DECLARE
  v_viewer uuid := auth.uid();
BEGIN
  IF v_viewer IS NULL THEN
    RAISE EXCEPTION 'auth required';
  END IF;

  -- 결과 컬럼(relation 등)과 이름이 겹치지 않게 CTE 컬럼은 rel 로 쓴다 (2026-09-30 — 겹쳐서 매번 오류였다)
  RETURN QUERY
  WITH cornerman_partners AS (
    SELECT
      CASE WHEN cp.requester_user_id = v_viewer THEN cp.receiver_user_id
           ELSE cp.requester_user_id END AS partner_id,
      'cornerman'::text AS rel
    FROM public.boxing_cornerman_pairs cp
    WHERE cp.status = 'active'
      AND (cp.requester_user_id = v_viewer OR cp.receiver_user_id = v_viewer)
  ),
  cheer_partners AS (
    -- 양방향 cheer 인 사용자만 — A→B AND B→A
    SELECT DISTINCT c1.receiver_user_id AS partner_id, 'second'::text AS rel
    FROM public.boxing_cheers c1
    WHERE c1.sender_user_id = v_viewer
      AND c1.created_at >= (now() - interval '30 days')
      AND EXISTS (
        SELECT 1 FROM public.boxing_cheers c2
        WHERE c2.sender_user_id = c1.receiver_user_id
          AND c2.receiver_user_id = v_viewer
          AND c2.created_at >= (now() - interval '30 days')
      )
  ),
  all_partners AS (
    -- cornerman 우선
    SELECT cm.partner_id, cm.rel FROM cornerman_partners cm
    UNION
    SELECT chp.partner_id, chp.rel
    FROM cheer_partners chp
    WHERE NOT EXISTS (SELECT 1 FROM cornerman_partners cm2 WHERE cm2.partner_id = chp.partner_id)
  )
  SELECT
    e.id,
    e.user_id,
    COALESCE(NULLIF(p.nickname, ''), NULLIF(p.name, ''), '익명 복서')::text,
    e.prompt::text,
    e.content::text,
    e.mood::text,
    e.created_at,
    (SELECT COUNT(*)::integer FROM public.champion_journal_comments jc WHERE jc.entry_id = e.id),
    ap.rel
  FROM public.champion_journal_entries e
  JOIN all_partners ap ON ap.partner_id = e.user_id
  LEFT JOIN public.profiles p ON p.user_id = e.user_id
  -- 나만 보기 · 숨긴 글은 빼고 (2026-10-18) · 영상 글은 스위치를 켜기 전엔 빼고 (2026-12-03)
  WHERE e.visibility <> 'private' AND e.hidden_at IS NULL
    AND (e.kind IS DISTINCT FROM 'video' OR public._community_video_on())
  ORDER BY e.created_at DESC
  LIMIT GREATEST(1, LEAST(p_limit, 50));
END;
$function$;

-- 링 카메라가 지금 찍고 있나 (2026-12-22 · 문서 64) — 사람을 고르기 전에 미리 알려 휴대폰 촬영으로 안내한다.
--   기준은 sparvid_live_start 와 같다(녹화 중 · 5분 안 연락). 읽기만 · 내 지점만 · 상태 하나만 돌려준다.
create or replace function public.sparvid_ring_ready()
returns boolean
language sql stable security definer
set search_path to 'public', 'pg_temp'
as $function$
  select coalesce((
    select coalesce(c.recording, false) and c.seen_at > now() - interval '5 minutes'
      from public.ring_camera_status c
     where c.branch_name = public._sparvid_my_branch()
     order by c.seen_at desc nulls last limit 1), false);
$function$;
revoke all on function public.sparvid_ring_ready() from public, anon;
grant execute on function public.sparvid_ring_ready() to authenticated, service_role;

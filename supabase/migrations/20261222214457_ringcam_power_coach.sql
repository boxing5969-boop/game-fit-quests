-- 링 카메라 「켜기」를 그 지점 코치님 · 지점장님께도 (2026-12-22 21:44 대표님 「그래」 · 문서 64)
--   켜기만 연다. 카메라 화면 · 10초 영상 보기(ringcam_can_view)는 그대로 전체관리자만.
create or replace function public.ringcam_can_power(_branch text)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select auth.uid() is not null
     and (public.ringcam_can_view(_branch) or public._sparvid_branch_staff(auth.uid(), _branch));
$function$;
revoke all on function public.ringcam_can_power(text) from public, anon;
grant execute on function public.ringcam_can_power(text) to authenticated, service_role;

-- 켜기 단추가 보는 상태 — 사진 · 영상 · 다른 요청은 주지 않는다. 꺼져 있으면 노트북이 빨리(4초) 연락하게 「보는 중」도 남긴다.
create or replace function public.ringcam_power_view()
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_out jsonb;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  if not exists (select 1 from public.ring_camera_status s where public.ringcam_can_power(s.branch_name)) then
    return jsonb_build_object('cameras', '[]'::jsonb, 'now', now());
  end if;
  perform public._ringcam_cleanup();
  update public.ring_camera_status s set viewer_at = now()
   where public.ringcam_can_power(s.branch_name) and not coalesce(s.recording, false)
     and (s.viewer_at is null or s.viewer_at < now() - interval '20 seconds');
  select coalesce(jsonb_agg(jsonb_build_object(
           'branch', s.branch_name,
           'seen_at', s.seen_at,
           'recording', coalesce(s.recording, false) and s.seen_at > now() - interval '5 minutes',
           'info', jsonb_build_object('devices', s.info -> 'devices'),
           'requests', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'status', x.status,
                                                   'requested_at', x.requested_at, 'picked_at', x.picked_at,
                                                   'done_at', x.done_at, 'note', x.note) order by x.id desc), '[]'::jsonb)
                          from (select * from public.ring_camera_requests r
                                 where r.branch_name = s.branch_name and r.kind = 'record_on' order by r.id desc limit 3) x)
         ) order by s.branch_name), '[]'::jsonb)
    into v_out
    from public.ring_camera_status s
   where public.ringcam_can_power(s.branch_name);
  return jsonb_build_object('cameras', v_out, 'now', now());
end $function$;
revoke all on function public.ringcam_power_view() from public, anon;
grant execute on function public.ringcam_power_view() to authenticated, service_role;

create or replace function public.ringcam_request(_branch text, _kind text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  r public.ring_camera_requests;
  v_kind text := coalesce(nullif(_kind, ''), 'snapshot');
begin
  if v_kind not in ('snapshot', 'clip', 'record_on') then raise exception '모르는 요청이에요'; end if;
  if v_kind = 'record_on' then
    if not public.ringcam_can_power(_branch) then raise exception '링 카메라는 우리 지점 코치님만 켤 수 있어요'; end if;
  elsif not public.ringcam_can_view(_branch) then
    raise exception '링 카메라는 아직 대표님만 볼 수 있어요';
  end if;
  if not exists (select 1 from public.ring_camera_status where branch_name = _branch) then
    raise exception '이 지점에 연결된 링 카메라가 없어요';
  end if;
  select * into r from public.ring_camera_requests
   where branch_name = _branch and kind = v_kind and status in ('pending', 'working')
     and requested_at > now() - case when v_kind = 'snapshot' then interval '60 seconds' else interval '120 seconds' end
   order by id desc limit 1;
  if found then
    return jsonb_build_object('id', r.id, 'kind', r.kind, 'status', r.status, 'requested_at', r.requested_at, 'reused', true);
  end if;
  insert into public.ring_camera_requests (branch_name, kind, requested_by) values (_branch, v_kind, auth.uid()) returning * into r;
  return jsonb_build_object('id', r.id, 'kind', r.kind, 'status', r.status, 'requested_at', r.requested_at, 'reused', false);
end $function$;

-- 바뀐 것 없음 — 이름이 같은 함수가 둘이라 어긋남 점검이 최근 정의 두 개를 본다(DB 지금 정의 그대로 다시 적음)
create or replace function public.ringcam_request(_branch text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  return public.ringcam_request(_branch, 'snapshot'::text);
end $function$;

-- DB 느려짐 대책 2단계 ③ — 링 카메라 도우미 연락을 평소 30초마다로 (2026-12-09 대표님 「응 적용하자」 · 문서 85)
--
-- 전: 노트북 도우미(ring_agent.py)가 4초마다 ringcam_agent_sync 를 불렀다 → 하루 21,600번 · 부를 때마다 정리(_ringcam_cleanup)
--     까지 돌아 한 번 11ms(12/09 pg_stat_statements 101,568번 · 합계 19분).
-- 후: 서버가 다음 연락 간격(next_in)을 알려 준다 — 앱에서 링 카메라 카드를 보는 중(3분 안)이거나 요청이 남아 있으면 4초 ·
--     아니면 30초. 도우미 1.8 이 이 값을 따른다(옛 도우미는 next_in 을 모르고 4초 그대로 — 결과는 같다).
--   · 카드는 열려 있는 동안 1분마다 ringcam_watch() 로 「보는 중」을 알린다(viewer_at).
--   · 정리(_ringcam_cleanup)는 매시 예약 작업(ringcam-cleanup)과 카드(ringcam_view)가 한다 — 도우미 연락마다 돌지 않는다.
--     대신 2분 넘은 요청은 가져가지 않는다(정리가 '만료'로 바꾸기 전이라도 예전과 같은 결과).
-- 되돌리기: ringcam_agent_sync 를 20261201145504 의 본문으로 · drop function public.ringcam_watch(); · viewer_at 칸은 둬도 무해.

alter table public.ring_camera_status add column if not exists viewer_at timestamptz;

create or replace function public.ringcam_agent_sync(_token text, _status jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_branch text := public._ringcam_key_branch(_token);
  v_info jsonb := coalesce(_status, '{}'::jsonb);
  v_reqs jsonb;
  v_fast boolean;
begin
  if jsonb_typeof(v_info) <> 'object' or pg_column_size(v_info) > 20000 then raise exception 'bad status'; end if;
  insert into public.ring_camera_status (branch_name, agent_version, seen_at, recording, info, updated_at)
  values (v_branch, left(v_info ->> 'agent', 40), now(), coalesce(v_info ->> 'recording', '') = 'true', v_info - 'agent', now())
  on conflict (branch_name) do update
     set agent_version = excluded.agent_version, seen_at = excluded.seen_at, recording = excluded.recording,
         info = excluded.info, updated_at = now();
  with picked as (
    update public.ring_camera_requests r set status = 'working', picked_at = now()
     where r.branch_name = v_branch and r.status = 'pending'
       and r.requested_at > now() - interval '2 minutes'
     returning r.id, r.kind, r.requested_at
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'requested_at', requested_at) order by id), '[]'::jsonb)
    into v_reqs from picked;
  -- 다음 연락: 앱에서 보는 중(3분 안) · 가져간 요청 · 남은 요청이 있으면 4초, 아니면 30초
  select coalesce(s.viewer_at > now() - interval '3 minutes', false) into v_fast
    from public.ring_camera_status s where s.branch_name = v_branch;
  v_fast := coalesce(v_fast, false)
         or jsonb_array_length(v_reqs) > 0
         or exists (select 1 from public.ring_camera_requests r
                     where r.branch_name = v_branch and r.status in ('pending', 'working')
                       and r.requested_at > now() - interval '2 minutes');
  return jsonb_build_object('branch', v_branch, 'requests', v_reqs, 'now', now(),
                            'next_in', case when v_fast then 4 else 30 end);
end $function$;

-- 「지금 보는 중」 — 링 카메라 카드가 열려 있는 동안 1분마다 부른다. 볼 수 있는 지점(ringcam_can_view)만 표시.
create or replace function public.ringcam_watch()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_n int;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  update public.ring_camera_status s set viewer_at = now()
   where public.ringcam_can_view(s.branch_name)
     and (s.viewer_at is null or s.viewer_at < now() - interval '20 seconds');
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', true, 'marked', v_n);
end $function$;

comment on function public.ringcam_watch() is
  '링 카메라 카드를 보는 중 — 노트북 도우미가 3분 동안 4초마다 연락(평소 30초 · 문서 85 · 2026-12-09)';

revoke all on function public.ringcam_watch() from public, anon;
grant execute on function public.ringcam_watch() to authenticated;

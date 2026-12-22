-- 앱에서 링 카메라 「녹화 켜기」 (2026-12-22 대표님 「링카메라 켜줘 … 앱에서도 킬수있게 해주고」 · 문서 64)
--   요청 kind 에 record_on 을 더하고, 노트북 도우미(1.9)가 결과를 적는 함수를 새로 만든다. 누를 수 있는 사람은 지금 화면 보기와 같다(ringcam_can_view).
alter table public.ring_camera_requests drop constraint if exists ring_camera_requests_kind_chk;
alter table public.ring_camera_requests add constraint ring_camera_requests_kind_chk check (kind in ('snapshot', 'clip', 'record_on'));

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
  if not public.ringcam_can_view(_branch) then raise exception '링 카메라는 아직 대표님만 볼 수 있어요'; end if;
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

-- 노트북 도우미가 부른다(열쇠 = 녹화 노트북 열쇠). 켜졌으면 상태도 바로 녹화 중으로.
create or replace function public.ringcam_agent_done(_token text, _request_id bigint, _ok boolean, _note text default null)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_branch text := public._ringcam_key_branch(_token);
  v_n int;
begin
  update public.ring_camera_requests
     set status = case when coalesce(_ok, false) then 'done' else 'fail' end, done_at = now(), note = left(_note, 300)
   where id = _request_id and branch_name = v_branch and kind = 'record_on' and status in ('pending', 'working');
  get diagnostics v_n = row_count;
  if v_n > 0 and coalesce(_ok, false) then
    update public.ring_camera_status set recording = true, seen_at = now(), updated_at = now() where branch_name = v_branch;
  end if;
  return jsonb_build_object('ok', true, 'marked', v_n);
end $function$;
revoke all on function public.ringcam_agent_done(text, bigint, boolean, text) from public;
grant execute on function public.ringcam_agent_done(text, bigint, boolean, text) to anon, authenticated, service_role;

-- 153운영본부 · PT 수당 다시 안 꼬이게 (2026-12-03 대표님 「또다시 이런일 발생하지않도록 하자」 → 「다음가자」 · 작업판 myboxer:ops-pt-pay)
--
--   11월 이재우 코치 PT 수당 점검에서 11/11 에 브로제이 로그를 보지 않고 「10월 보정분(10/13)」으로 뺀 차감이
--   사실 11/10 수업 차감이었다(10/13 은 10/19 에 이미 차감 — 브로제이 CRM › 고객관리 › 회원 › 로그기록).
--   ① 빼기 = 까닭 필수: ops_pt_event_set 이 status 를 excluded 로 바꿀 때 p.reason(2자 이상)이 없으면 막고,
--      메모에 「뺀 까닭(날짜): …」를 붙인다. 나머지 문장은 DB 지금 정의 그대로(2026-12-03 확인).
--   ② 단체 PT 기록 → 수당 줄: 앱 계정이 없는 이름만 기록(member_user_id 없음)인데 수업권이 「…(수업당)」이고 kind lesson 이면
--      같은 이름 · 같은 날 · 같은 코치의 차감 줄(kind manual)을 함께 남긴다 — 관리자가 넣으면 인정(confirmed), 코치가 넣으면 auto.
--      기록 날짜 · 횟수 · 코치가 바뀌면 따라가고, 기록을 지우거나 수업이 아니게 바꾸면 그 줄을 뺀다(excluded).
--      팀 수업권이 브로제이에 없어 팀원 차감이 안 잡히는 단체 PT 를 지점장이 손으로 넣지 않게(12/3 단체피티 4회는 손으로 넣었다).
--      줄과 기록은 새 칸 ops_pt_events.session_id 로 잇는다(한 기록에 한 줄 — 같은 수업을 두 번 넣지 않게).
--   줄을 지우는 문장이 없다.

-- ───────────────────────── 새 칸: 차감 줄 ↔ PT 기록 ─────────────────────────
alter table public.ops_pt_events add column if not exists session_id uuid references public.ops_pt_sessions(id) on delete set null;
create unique index if not exists ops_pt_events_session_uq on public.ops_pt_events(session_id) where session_id is not null;

-- 12/3 손으로 넣은 단체피티 차감(11/16 · 11/30)을 같은 날 이름만 기록과 잇는다 — 그 기록을 고쳐도 줄이 두 번 생기지 않게
update public.ops_pt_events e
   set session_id = s.id
  from public.ops_pt_sessions s
 where e.session_id is null and e.kind = 'manual' and e.member_user_id is null
   and s.member_user_id is null and s.status = 'open' and s.kind = 'lesson'
   and s.branch_name = e.branch_name and s.member_name = e.member_name
   and s.ticket_name is not distinct from e.ticket_name and s.session_date = e.work_date
   and coalesce(s.ticket_name, '') ~ '수업당';

-- ───────────────────────── ① 빼기 = 까닭 필수 ─────────────────────────
create or replace function public.ops_pt_event_set(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); e public.ops_pt_events; v_coach uuid; v_reason text; v_note text;
begin
  select * into e from public.ops_pt_events where id = p_id for update;
  if e.id is null then raise exception '기록을 찾을 수 없어요'; end if;
  if not public._ops_can_manage(v_uid, e.branch_name) then raise exception '관리 권한이 없어요'; end if;
  if p ? 'coach_staff_id' then
    v_coach := nullif(p->>'coach_staff_id', '')::uuid;
    if v_coach is not null and public._ops_branch_of(v_coach) is distinct from e.branch_name then
      raise exception '같은 지점 코치만 고를 수 있어요';
    end if;
  end if;
  v_note := case when p ? 'note' then nullif(btrim(coalesce(p->>'note', '')), '') else e.note end;
  -- 빼기(2026-12-03): 까닭 없이 빼지 않는다 — 앱의 차감 날짜는 브로제이를 확인한 때라 실제 차감과 다를 수 있다
  if p->>'status' = 'excluded' and e.status is distinct from 'excluded' then
    v_reason := nullif(btrim(coalesce(p->>'reason', '')), '');
    if v_reason is null or char_length(v_reason) < 2 then
      raise exception '뺄 때는 까닭을 적어 주세요 — 브로제이 로그기록에서 차감 날짜를 먼저 확인해요';
    end if;
    v_note := left(coalesce(v_note || ' · ', '') || '뺀 까닭(' || to_char((now() at time zone 'Asia/Seoul')::date, 'FMMM/FMDD') || '): '
                   || left(v_reason, 120), 300);
  end if;
  update public.ops_pt_events set
    status = case when p ? 'status' then
               case when p->>'status' in ('auto', 'check', 'confirmed', 'excluded') then p->>'status' else status end
             else status end,
    coach_staff_id = case when p ? 'coach_staff_id' then v_coach else coach_staff_id end,
    used = case when p ? 'used' then greatest(0, least(200, (p->>'used')::integer)) else used end,
    work_date = case when p ? 'work_date' then (p->>'work_date')::date else work_date end,
    note = v_note,
    updated_by = v_uid, updated_at = now()
  where id = p_id;
end $$;

-- ───────────────────────── ② 단체 PT 기록 → 수당 줄 ─────────────────────────
create or replace function public._ops_pt_team_class_sync()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  e public.ops_pt_events;
  v_want boolean;
begin
  begin
    if new.member_user_id is not null or coalesce(new.ticket_name, '') !~ '수업당' then return new; end if;
    v_want := new.status = 'open' and new.kind = 'lesson';
    select * into e from public.ops_pt_events where session_id = new.id limit 1;
    if e.id is null then
      if not v_want then return new; end if;
      insert into public.ops_pt_events (branch_name, member_user_id, member_name, ticket_name, before_remaining, after_remaining,
                                        used, kind, status, coach_staff_id, work_date, note, created_by, session_id)
      values (new.branch_name, null, new.member_name, new.ticket_name, null, null, greatest(1, new.uses), 'manual',
              case when new.reviewed_by is not null then 'confirmed' else 'auto' end,
              new.coach_staff_id, new.session_date,
              '단체 PT 기록에서 자동(수업 한 번 = 팀 1회 수당) — 기록을 지우면 함께 빠져요', new.created_by, new.id);
    elsif v_want then
      update public.ops_pt_events
         set work_date = new.session_date, used = greatest(1, new.uses), coach_staff_id = new.coach_staff_id,
             member_name = new.member_name, ticket_name = new.ticket_name, updated_at = now()
       where id = e.id
         and (work_date, used, coach_staff_id, member_name, ticket_name)
             is distinct from (new.session_date, greatest(1, new.uses), new.coach_staff_id, new.member_name, new.ticket_name);
    elsif e.status is distinct from 'excluded' then
      update public.ops_pt_events
         set status = 'excluded', updated_at = now(),
             note = left(coalesce(e.note || ' · ', '')
                         || case when new.status <> 'open' then '단체 PT 기록을 지워 함께 뺐어요' else '단체 PT 기록이 수업이 아니게 바뀌어 뺐어요' end
                         || coalesce('(' || nullif(btrim(new.void_reason), '') || ')', ''), 300)
       where id = e.id;
    end if;
  exception when others then
    raise warning 'ops_pt_team_class_sync: %', sqlerrm;
  end;
  return new;
end $$;
revoke all on function public._ops_pt_team_class_sync() from public, anon, authenticated;

drop trigger if exists ops_pt_sessions_team_class on public.ops_pt_sessions;
create trigger ops_pt_sessions_team_class after insert or update on public.ops_pt_sessions
  for each row execute function public._ops_pt_team_class_sync();

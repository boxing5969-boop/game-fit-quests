-- 브로제이 자동 입력 — 앱 결제 직후 바로 (2026-12-09 00:3x 대표님 「마이복서153에서 앱결제가 진행되어도 자동으로 브로제이에 입력해줘」
--   → 고름 「결제 직후 바로 (추천)」 · 문서 82)
--   · 선릉 앱 결제가 브로제이에 넣을 차례가 되면(paid + 모든 줄 반영 = broj_entry_pending 조건) 중계 예약 작업
--     「브로제이 API 중계」(trig_01XkFpbznQKofF3gBggFBbCW · Claude Code 작업 · PC 필요 없음 · 일정 없음 · API 트리거)를 API 로 깨운다 — pg_net → POST …/routines/<id>/fire.
--     중계 작업은 fire_trigger 로 「브로제이 자동 입력 (선릉)」(trig_01145fdCuprrHCxR1XpMj7DN)을 바로 실행시킨다.
--     (브로제이 작업은 대표님 PC 가 필요한 작업이라 API 토큰을 붙일 수 없다 — 12/09 편집 화면에 트리거 + 칸 없음 → 대표님 「중계 작업 추가」)
--   · 토큰은 Vault 비밀 'broj_routine_fire_token'(대표님이 claude.ai 「새 예약된 작업」 · 트리거 API 로 만든 것 · 저장소 · 표에 없음). 없으면 아무것도 안 함.
--   · 밤 0~7시 결제는 깨우지 않는다(PC 가 꺼져 있을 때가 많음 → 아침 07:12 회차가 넣음).
--   · 회차가 도는 중이면 run_requested_at 만 남기고, 그 회차가 끝날 때(broj_run_finish) 다시 깨운다.
--   · 07:12 · 23:12 정기 회차는 그대로(진흥회 · 출입문 사진 · 환불 · 놓친 것 모두).
--   · 결제를 절대 막지 않는다 — 트리거 안 오류는 경고만 · 깨운 기록은 broj_fires.
--   · 끄기: 관리자 「브로제이」 칸 「앱 결제 직후 바로 넣기」 또는 update broj_entry_settings set instant_enabled = false.

alter table public.broj_entry_settings
  add column if not exists instant_enabled boolean not null default true,
  add column if not exists instant_fire_url text not null
    default 'https://api.anthropic.com/v1/claude_code/routines/trig_01XkFpbznQKofF3gBggFBbCW/fire';

-- 깨운 기록 — fired 보냄 · running 회차 도는 중(끝나고 깨움) · waiting 방금 깨운 회차가 시작 전 · night 밤 0~7시
--             · no_token 토큰 없음 · cap 한 시간 10번 넘음 · off 꺼짐 · error 오류
create table if not exists public.broj_fires (
  id bigserial primary key,
  at timestamptz not null default now(),
  reason text,
  order_id uuid,
  result text not null,
  request_id bigint
);
create index if not exists broj_fires_at_idx on public.broj_fires (at desc);
alter table public.broj_fires enable row level security;
revoke all on public.broj_fires from anon, authenticated;
revoke all on sequence public.broj_fires_id_seq from anon, authenticated;

-- 예약 작업 깨우기 (서버만) — p_force = 시험 실행(밤 · 한도 · 방금 깨움 검사 건너뜀)
create or replace function public._broj_fire(p_reason text, p_order uuid default null, p_force boolean default false)
returns text
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  s public.broj_entry_settings%rowtype;
  v_token text;
  v_req bigint;
  v_res text;
  v_last timestamptz;
begin
  select * into s from public.broj_entry_settings where id = 1 for update;
  if not found or not s.enabled or not s.instant_enabled then
    v_res := 'off';
  elsif not p_force and extract(hour from now() at time zone 'Asia/Seoul') < 7 then
    -- 밤 0~7시 — PC 가 꺼져 있을 때가 많아 깨우지 않는다(아침 07:12 회차가 넣음)
    v_res := 'night';
  else
    select ds.decrypted_secret into v_token
      from vault.decrypted_secrets ds
     where ds.name = 'broj_routine_fire_token'
     limit 1;
    if coalesce(v_token, '') = '' then
      v_res := 'no_token';
    elsif not p_force
          and (select count(*) from public.broj_fires f where f.result = 'fired' and f.at > now() - interval '1 hour') >= 10 then
      -- 한 시간에 10번까지(예약 작업 한도 30번/시간) — 넘으면 정기 회차가 넣는다
      v_res := 'cap';
    else
      -- 다음 회차가 꼭 돌게(broj_run_begin 의 manual) — 도는 회차가 있으면 끝날 때 broj_run_finish 가 다시 깨운다
      update public.broj_entry_settings
         set run_requested_at = now(),
             run_requested_by = case when p_force then '시험 실행' else '결제 직후' end
       where id = 1;
      select max(f.at) into v_last from public.broj_fires f where f.result = 'fired';
      if exists (select 1 from public.broj_runs r where r.finished_at is null and r.started_at > now() - interval '25 minutes') then
        v_res := 'running';
      elsif not p_force and v_last is not null
            and v_last > coalesce(s.last_run_at, '-infinity'::timestamptz)
            and v_last > now() - interval '10 minutes' then
        -- 방금 깨운 회차가 아직 시작 전 — 그 회차가 같이 넣는다
        v_res := 'waiting';
      else
        select net.http_post(
                 url := s.instant_fire_url,
                 body := jsonb_build_object('text', '마이복서153 → 브로제이 바로 실행 · ' || coalesce(p_reason, '')),
                 headers := jsonb_build_object(
                   'Authorization', 'Bearer ' || v_token,
                   'anthropic-version', '2023-06-01',
                   'anthropic-beta', 'experimental-cc-routine-2026-04-01',
                   'Content-Type', 'application/json'),
                 timeout_milliseconds := 15000)
          into v_req;
        v_res := 'fired';
      end if;
    end if;
  end if;
  insert into public.broj_fires (reason, order_id, result, request_id)
  values (left(p_reason, 200), p_order, v_res, v_req);
  return v_res;
exception when others then
  begin
    insert into public.broj_fires (reason, order_id, result)
    values (left(coalesce(p_reason, '') || ' · ' || sqlerrm, 300), p_order, 'error');
  exception when others then
    null;
  end;
  return 'error';
end;
$fn$;
revoke all on function public._broj_fire(text, uuid, boolean) from public, anon, authenticated;

-- 이 주문이 브로제이에 넣을 차례가 됐을 때만 깨운다 (broj_entry_pending 의 orders 조건과 같게)
create or replace function public._broj_kick_order(p_order uuid)
returns text
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  s public.broj_entry_settings%rowtype;
begin
  select * into s from public.broj_entry_settings where id = 1;
  if not found or not s.enabled or not s.instant_enabled then
    return 'off';
  end if;
  if not exists (
    select 1
      from public.payment_orders o
      left join public.broj_entries e on e.order_id = o.id
     where o.id = p_order
       and o.status = 'paid'
       and o.branch_name = s.branch_name
       and coalesce(o.bill_id, '') not like 'TEST-%'
       and (o.paid_at >= s.go_live_at or o.id = any (s.backfill_orders))
       and (e.order_id is null or (e.status = 'failed' and e.attempts < 3))
       and not exists (select 1 from public.payment_order_items i
                        where i.order_id = o.id and i.applied_at is null and i.reverted_at is null)) then
    return 'not_ready';
  end if;
  return public._broj_fire('앱 결제', p_order);
end;
$fn$;
revoke all on function public._broj_kick_order(uuid) from public, anon, authenticated;

-- 결제가 paid 가 될 때 · 결제 줄이 반영될 때 — 마지막 변경에서 차례가 된다
create or replace function public.broj_kick_trg()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_order uuid;
begin
  if tg_table_name = 'payment_orders' then
    v_order := new.id;
  else
    v_order := new.order_id;
  end if;
  begin
    perform public._broj_kick_order(v_order);
  exception when others then
    -- 결제는 절대 막지 않는다
    raise warning 'broj_kick_trg %: %', v_order, sqlerrm;
  end;
  return null;
end;
$fn$;
revoke all on function public.broj_kick_trg() from public, anon, authenticated;

drop trigger if exists payment_orders_broj_kick on public.payment_orders;
create trigger payment_orders_broj_kick
  after update of status on public.payment_orders
  for each row when (new.status = 'paid' and old.status is distinct from 'paid')
  execute function public.broj_kick_trg();

drop trigger if exists payment_order_items_broj_kick on public.payment_order_items;
create trigger payment_order_items_broj_kick
  after update of applied_at on public.payment_order_items
  for each row when (new.applied_at is not null and old.applied_at is null)
  execute function public.broj_kick_trg();

-- 회차 끝 — 도는 동안 새 앱 결제가 들어왔으면(run_requested_at ≥ 이 회차 시작) 바로 다음 회차를 깨운다
create or replace function public.broj_run_finish(p_key text, p_run uuid, p_result jsonb, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_n integer;
  v_started timestamptz;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  update public.broj_runs
     set finished_at = now(), result = coalesce(p_result, '{}'::jsonb), note = left(p_note, 500)
   where id = p_run and finished_at is null
  returning started_at into v_started;
  get diagnostics v_n = row_count;
  if v_n = 1 and exists (select 1 from public.broj_entry_settings s
                          where s.id = 1 and s.run_requested_at is not null and s.run_requested_at >= v_started) then
    perform public._broj_fire('회차 중 들어온 결제', null);
  end if;
  return jsonb_build_object('ok', v_n = 1);
end;
$fn$;
revoke all on function public.broj_run_finish(text, uuid, jsonb, text) from public;
grant execute on function public.broj_run_finish(text, uuid, jsonb, text) to anon, authenticated;

-- 관리자 「브로제이」 칸 — 「앱 결제 직후 바로 넣기」 켜기 · 끄기 (관리자만)
create or replace function public.broj_instant_set(p_on boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_uid uuid := auth.uid();
begin
  if not public._broj_admin(v_uid) then
    raise exception 'FORBIDDEN';
  end if;
  if p_on is null then
    raise exception 'BAD_VALUE';
  end if;
  update public.broj_entry_settings
     set instant_enabled = p_on, updated_by = public._broj_who(v_uid), updated_at = now()
   where id = 1;
  return jsonb_build_object('ok', true);
end;
$fn$;
revoke all on function public.broj_instant_set(boolean) from public, anon;
grant execute on function public.broj_instant_set(boolean) to authenticated;

-- 읽기 — settings.instant_enabled · instant(토큰 있음 · 마지막 깨운 기록과 응답) 더함
create or replace function public.broj_control_get()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
declare
  v_uid uuid := auth.uid();
  s public.broj_entry_settings%rowtype;
begin
  if not public._broj_viewer(v_uid) then
    raise exception 'FORBIDDEN';
  end if;
  select * into s from public.broj_entry_settings where id = 1;
  return jsonb_build_object(
    'admin', public._broj_admin(v_uid),
    'settings', jsonb_build_object(
      'enabled', s.enabled, 'photo_enabled', s.photo_enabled, 'interval_min', s.interval_min, 'refund_mode', s.refund_mode,
      'branch', s.branch_name, 'go_live_at', s.go_live_at, 'run_requested_at', s.run_requested_at,
      'run_requested_by', s.run_requested_by, 'last_run_at', s.last_run_at, 'updated_at', s.updated_at, 'updated_by', s.updated_by,
      'instant_enabled', s.instant_enabled),
    'instant', jsonb_build_object(
      'ready', exists (select 1 from vault.secrets vs where vs.name = 'broj_routine_fire_token'),
      'last', (select jsonb_build_object('at', f.at, 'result', f.result, 'reason', f.reason,
                                         'code', r.status_code, 'error', r.error_msg)
                 from public.broj_fires f
                 left join net._http_response r on r.id = f.request_id
                order by f.at desc
                limit 1)),
    'running', exists (select 1 from public.broj_runs r where r.finished_at is null and r.started_at > now() - interval '25 minutes'),
    'photos', jsonb_build_object(
      'wait', (select count(*) from public.broj_face_photos f where f.photo is not null and f.uploaded_at is null),
      'withdraw', (select count(*) from public.broj_face_photos f where f.withdraw_requested_at is not null),
      'uploaded', (select count(*) from public.broj_face_photos f where f.uploaded_at is not null)),
    -- 자동 대상(자동 시작 뒤 · 지난 결제 넣기 목록) 결제 — 최근 60개
    'orders', coalesce((
      select jsonb_agg(x order by x->>'paid_at' desc) from (
        select jsonb_build_object(
                 'order_id', o.id, 'paid_at', o.paid_at, 'order_status', o.status, 'product', o.product_name, 'amount', o.amount,
                 'name', coalesce(nullif(btrim(p.name), ''), p.nickname, '회원'),
                 'tail', right(regexp_replace(coalesce(p.phone_number, ''), '\D', '', 'g'), 4),
                 'backfill', o.id = any (s.backfill_orders),
                 'applied', not exists (select 1 from public.payment_order_items i
                                         where i.order_id = o.id and i.applied_at is null and i.reverted_at is null),
                 'entry', case when e.order_id is null then null else jsonb_build_object(
                   'status', e.status, 'note', e.note, 'attempts', e.attempts, 'entered_at', e.entered_at, 'entered_by', e.entered_by,
                   'customer', e.broj_customer, 'cancel_noticed_at', e.cancel_noticed_at,
                   'refund_status', e.refund_status, 'refund_note', e.refund_note, 'refund_attempts', e.refund_attempts,
                   'refund_approved_by', e.refund_approved_by, 'refund_done_at', e.refund_done_at) end) as x
          from public.payment_orders o
          left join public.broj_entries e on e.order_id = o.id
          left join lateral (select pp.name, pp.nickname, pp.phone_number from public.profiles pp
                              where pp.user_id = o.user_id order by (pp.merged_into is null) desc limit 1) p on true
         where o.branch_name = s.branch_name
           and o.status in ('paid', 'canceled', 'refunded')
           and coalesce(o.bill_id, '') not like 'TEST-%'
           and (o.paid_at >= s.go_live_at or o.id = any (s.backfill_orders) or e.order_id is not null)
         order by o.paid_at desc nulls last
         limit 60) t), '[]'::jsonb),
    -- 자동 시작 전 결제 중 아직 브로제이 기록이 없는 것(골라서 넣기) — 최근 180일
    'past', coalesce((
      select jsonb_agg(jsonb_build_object(
               'order_id', o.id, 'paid_at', o.paid_at, 'product', o.product_name, 'amount', o.amount,
               'name', coalesce(nullif(btrim(p.name), ''), p.nickname, '회원'),
               'tail', right(regexp_replace(coalesce(p.phone_number, ''), '\D', '', 'g'), 4))
             order by o.paid_at desc)
        from public.payment_orders o
        left join lateral (select pp.name, pp.nickname, pp.phone_number from public.profiles pp
                            where pp.user_id = o.user_id order by (pp.merged_into is null) desc limit 1) p on true
       where o.branch_name = s.branch_name and o.status = 'paid'
         and coalesce(o.bill_id, '') not like 'TEST-%'
         and o.paid_at < s.go_live_at and o.paid_at > now() - interval '180 days'
         and not (o.id = any (s.backfill_orders))
         and not exists (select 1 from public.broj_entries e where e.order_id = o.id)), '[]'::jsonb),
    'runs', coalesce((
      select jsonb_agg(jsonb_build_object('kind', r.kind, 'requested_by', r.requested_by, 'started_at', r.started_at,
                                          'finished_at', r.finished_at, 'result', r.result, 'note', r.note)
             order by r.started_at desc)
        from (select * from public.broj_runs order by started_at desc limit 12) r), '[]'::jsonb)
  );
end;
$fn$;
revoke all on function public.broj_control_get() from public, anon;
grant execute on function public.broj_control_get() to authenticated;

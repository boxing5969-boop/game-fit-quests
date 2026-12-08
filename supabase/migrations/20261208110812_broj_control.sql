-- 브로제이 연동 컨트롤 (2026-12-08 대표님 10:34 「마이복서 153에 브로제이에 사진과 수강정보 결제내역 등등 모두 자동으로 올리고
--   수동으로 올리는 컨트롤 기능 만들어줘」 → 10:39 「자동으로 매시간 올라가는걸 마이복서 153에서 통제하고 컨트롤」 ·
--   「수동으로 브로제이에 올리기 버튼 누르면 바로실행 · 15분 30분 1시간 선택」 · 선릉역점만 → 10:58 「추천대로 하고 둘다 만들어줘」)
--
-- 앱(관리자 「브로제이」 칸)에서: 결제 입력 · 출입문 사진 켜기/끄기 · 주기(15 · 30 · 60분) · 「지금 올리기」 ·
--   줄마다 다시 시도 · 건너뛰기 · 지난 결제 골라 넣기 · 앱 결제 취소 → 브로제이 환불 기록(관리자 확인 뒤 / 자동 · 끔).
-- 예약 작업(대표님 PC 크롬)은 15분마다 깨어나 broj_run_begin(열쇠)로 「지금 할 차례인지」 묻고, 아니면 바로 끝난다.
-- 결제 표(payment_orders)는 읽기만 한다. 새 표 1 · 칸 추가 · 함수 추가/교체(broj_entry_pending · broj_entry_mark 는 같은 모양에 칸만 더함).
-- 13:21 대표님 「이작업은 하루에 두번만진행하자 오전 7시에 한번 저녁 11시에한번」 → 13:4x 「올려」 · 「하루 두 번만」:
--   예약 작업은 매일 07:12 · 23:12 에만 깨어난다(cron 12 7,23). 주기 · 「지금 올리기」 칸은 화면에서 뺐다 — interval_min 은 15 로 둔다(손으로 바로 돌려도 막히지 않게).

-- 1) 설정 칸 ───────────────────────────────────────────────────────────
alter table public.broj_entry_settings
  add column if not exists photo_enabled boolean not null default true,
  add column if not exists interval_min integer not null default 60,
  add column if not exists refund_mode text not null default 'confirm',
  add column if not exists run_requested_at timestamptz,
  add column if not exists run_requested_by text,
  add column if not exists last_run_at timestamptz,
  add column if not exists updated_by text;
do $$ begin
  alter table public.broj_entry_settings add constraint broj_entry_settings_interval_chk check (interval_min in (15, 30, 60));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.broj_entry_settings add constraint broj_entry_settings_refund_chk check (refund_mode in ('off', 'confirm', 'auto'));
exception when duplicate_object then null; end $$;

-- 2) 환불 기록 칸 (브로제이에 넣은 뒤 앱에서 취소된 결제) ───────────────────────────
--   wait = 관리자 확인 기다림 · approved = 다음 회차에 브로제이 환불 기록 · done · desk = 데스크가 · failed(3번까지)
alter table public.broj_entries
  add column if not exists refund_status text,
  add column if not exists refund_note text,
  add column if not exists refund_attempts integer not null default 0,
  add column if not exists refund_approved_by text,
  add column if not exists refund_approved_at timestamptz,
  add column if not exists refund_done_at timestamptz;
do $$ begin
  alter table public.broj_entries add constraint broj_entries_refund_chk
    check (refund_status is null or refund_status in ('wait', 'approved', 'done', 'desk', 'failed'));
exception when duplicate_object then null; end $$;

-- 3) 실행 기록 ─────────────────────────────────────────────────────────
create table if not exists public.broj_runs (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('auto', 'manual')),
  requested_by text,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  result jsonb not null default '{}'::jsonb,
  note text
);
create index if not exists broj_runs_started_idx on public.broj_runs (started_at desc);
alter table public.broj_runs enable row level security;
revoke all on public.broj_runs from anon, authenticated;
comment on table public.broj_runs is '브로제이 연동 실행 기록 — 회차마다 한 줄(자동 · 지금 올리기) · 함수로만 (2026-12-08)';

-- 4) 누가 보나 ─────────────────────────────────────────────────────────
create or replace function public._broj_admin(_uid uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select _uid is not null and (public.has_role(_uid, 'admin'::app_role) or public.has_role(_uid, 'super_admin'::app_role));
$$;
create or replace function public._broj_viewer(_uid uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select public._broj_admin(_uid)
      or public._ops_can_manage(_uid, (select s.branch_name from public.broj_entry_settings s where s.id = 1));
$$;
revoke all on function public._broj_admin(uuid) from public, anon, authenticated;
revoke all on function public._broj_viewer(uuid) from public, anon, authenticated;

create or replace function public._broj_who(_uid uuid)
returns text language sql stable security definer set search_path to 'public' as $$
  select left(coalesce((select coalesce(nullif(btrim(p.name), ''), p.nickname) from public.profiles p
                         where p.user_id = _uid order by (p.merged_into is null) desc limit 1), '관리자'), 30);
$$;
revoke all on function public._broj_who(uuid) from public, anon, authenticated;

-- 5) 화면 — 읽기 ────────────────────────────────────────────────────────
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
      'run_requested_by', s.run_requested_by, 'last_run_at', s.last_run_at, 'updated_at', s.updated_at, 'updated_by', s.updated_by),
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

-- 6) 화면 — 설정 바꾸기 (관리자) ─────────────────────────────────────────────
create or replace function public.broj_control_set(
  p_enabled boolean default null, p_photo_enabled boolean default null,
  p_interval integer default null, p_refund_mode text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $fn$
declare
  v_uid uuid := auth.uid();
begin
  if not public._broj_admin(v_uid) then
    raise exception 'FORBIDDEN';
  end if;
  if p_interval is not null and p_interval not in (15, 30, 60) then
    raise exception 'BAD_INTERVAL';
  end if;
  if p_refund_mode is not null and p_refund_mode not in ('off', 'confirm', 'auto') then
    raise exception 'BAD_REFUND_MODE';
  end if;
  update public.broj_entry_settings
     set enabled = coalesce(p_enabled, enabled),
         photo_enabled = coalesce(p_photo_enabled, photo_enabled),
         interval_min = coalesce(p_interval, interval_min),
         refund_mode = coalesce(p_refund_mode, refund_mode),
         updated_by = public._broj_who(v_uid),
         updated_at = now()
   where id = 1;
  -- 자동 환불로 바꾸면 기다리던 환불도 다음 회차에 처리
  if p_refund_mode = 'auto' then
    update public.broj_entries set refund_status = 'approved', refund_approved_by = '자동(' || public._broj_who(v_uid) || ')', refund_approved_at = now()
     where refund_status = 'wait';
  end if;
  return jsonb_build_object('ok', true);
end;
$fn$;
revoke all on function public.broj_control_set(boolean, boolean, integer, text) from public, anon;
grant execute on function public.broj_control_set(boolean, boolean, integer, text) to authenticated;

-- 7) 「지금 올리기」 (관리자 · 그 지점 지점장) ──────────────────────────────────
create or replace function public.broj_run_request()
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $fn$
declare
  v_uid uuid := auth.uid();
begin
  if not public._broj_viewer(v_uid) then
    raise exception 'FORBIDDEN';
  end if;
  update public.broj_entry_settings
     set run_requested_at = now(), run_requested_by = public._broj_who(v_uid)
   where id = 1;
  return jsonb_build_object('ok', true, 'requested_at', now());
end;
$fn$;
revoke all on function public.broj_run_request() from public, anon;
grant execute on function public.broj_run_request() to authenticated;

-- 8) 줄마다 (관리자) — retry 다시 시도 · skip 건너뛰기 · queue 지난 결제 넣기 · unqueue 빼기 · refund_ok 환불 진행 · refund_desk 데스크가 환불함
create or replace function public.broj_entry_action(p_order uuid, p_action text, p_note text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $fn$
declare
  v_uid uuid := auth.uid();
  v_who text;
  v_n integer := 0;
  s public.broj_entry_settings%rowtype;
begin
  if not public._broj_admin(v_uid) then
    raise exception 'FORBIDDEN';
  end if;
  v_who := public._broj_who(v_uid);
  select * into s from public.broj_entry_settings where id = 1;
  if not exists (select 1 from public.payment_orders o where o.id = p_order and o.branch_name = s.branch_name) then
    raise exception 'NO_ORDER';
  end if;

  if p_action = 'retry' then
    update public.broj_entries
       set status = 'failed', attempts = 0,
           note = left(concat_ws(' · ', note, '다시 시도(' || v_who || ')'), 1000), updated_at = now()
     where order_id = p_order and status in ('desk', 'failed');
    get diagnostics v_n = row_count;
  elsif p_action = 'skip' then
    insert into public.broj_entries as e (order_id, status, note, entered_by, entered_at, updated_at)
    values (p_order, 'skipped', left('관리자가 건너뜀(' || v_who || ')' || coalesce(' · ' || nullif(btrim(p_note), ''), ''), 1000),
            left('관리자:' || v_who, 60), now(), now())
    on conflict (order_id) do update set
      status = 'skipped', note = left(concat_ws(' · ', e.note, excluded.note), 1000),
      entered_by = excluded.entered_by, entered_at = now(), updated_at = now()
    where e.status in ('desk', 'failed');
    get diagnostics v_n = row_count;
  elsif p_action = 'queue' then
    if exists (select 1 from public.broj_entries e where e.order_id = p_order) then
      raise exception 'ALREADY';
    end if;
    update public.broj_entry_settings
       set backfill_orders = array_append(backfill_orders, p_order), updated_by = v_who, updated_at = now()
     where id = 1 and not (p_order = any (backfill_orders))
       and exists (select 1 from public.payment_orders o where o.id = p_order and o.status = 'paid');
    get diagnostics v_n = row_count;
  elsif p_action = 'unqueue' then
    update public.broj_entry_settings
       set backfill_orders = array_remove(backfill_orders, p_order), updated_by = v_who, updated_at = now()
     where id = 1 and p_order = any (backfill_orders)
       and not exists (select 1 from public.broj_entries e where e.order_id = p_order);
    get diagnostics v_n = row_count;
  elsif p_action = 'refund_ok' then
    update public.broj_entries
       set refund_status = 'approved', refund_attempts = 0, refund_approved_by = v_who, refund_approved_at = now(), updated_at = now()
     where order_id = p_order and status = 'done' and refund_status in ('wait', 'failed', 'desk')
       and exists (select 1 from public.payment_orders o where o.id = p_order and o.status in ('canceled', 'refunded'));
    get diagnostics v_n = row_count;
  elsif p_action = 'refund_desk' then
    update public.broj_entries
       set refund_status = 'done', refund_done_at = now(),
           refund_note = left(concat_ws(' · ', refund_note, '데스크가 환불함(' || v_who || ')'), 1000), updated_at = now()
     where order_id = p_order and status = 'done' and refund_status in ('wait', 'approved', 'failed', 'desk');
    get diagnostics v_n = row_count;
  else
    raise exception 'BAD_ACTION';
  end if;
  return jsonb_build_object('ok', v_n = 1);
end;
$fn$;
revoke all on function public.broj_entry_action(uuid, text, text) from public, anon;
grant execute on function public.broj_entry_action(uuid, text, text) to authenticated;

-- 9) 예약 작업 — 회차 시작 · 끝 (열쇠) ───────────────────────────────────────
--   go = (결제 · 사진 · 환불 중 하나라도 켜짐) and (지금 올리기 요청 or 주기가 됨) and 진행 중인 회차 없음
create or replace function public.broj_run_begin(p_key text)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $fn$
declare
  s public.broj_entry_settings%rowtype;
  v_manual boolean;
  v_due boolean;
  v_id uuid;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  select * into s from public.broj_entry_settings where id = 1 for update;
  if not (s.enabled or s.photo_enabled or s.refund_mode <> 'off') then
    return jsonb_build_object('go', false, 'why', 'off');
  end if;
  if exists (select 1 from public.broj_runs r where r.finished_at is null and r.started_at > now() - interval '25 minutes') then
    return jsonb_build_object('go', false, 'why', 'running');
  end if;
  v_manual := s.run_requested_at is not null and (s.last_run_at is null or s.run_requested_at >= s.last_run_at);
  -- 예약 작업이 15분마다 깨어나 몇 분 늦게 올 수 있어 3분 여유
  v_due := s.last_run_at is null or now() - s.last_run_at >= make_interval(mins => s.interval_min - 3);
  if not (v_manual or v_due) then
    return jsonb_build_object('go', false, 'why', 'not_due', 'next_at', s.last_run_at + make_interval(mins => s.interval_min));
  end if;
  insert into public.broj_runs (kind, requested_by)
  values (case when v_manual then 'manual' else 'auto' end, case when v_manual then s.run_requested_by end)
  returning id into v_id;
  update public.broj_entry_settings set last_run_at = now(), run_requested_at = null where id = 1;
  return jsonb_build_object('go', true, 'run_id', v_id, 'manual', v_manual,
                            'orders_on', s.enabled, 'photos_on', s.photo_enabled, 'refund_mode', s.refund_mode);
end;
$fn$;
revoke all on function public.broj_run_begin(text) from public;
grant execute on function public.broj_run_begin(text) to anon, authenticated;

create or replace function public.broj_run_finish(p_key text, p_run uuid, p_result jsonb, p_note text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $fn$
declare
  v_n integer;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  update public.broj_runs
     set finished_at = now(), result = coalesce(p_result, '{}'::jsonb), note = left(p_note, 500)
   where id = p_run and finished_at is null;
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', v_n = 1);
end;
$fn$;
revoke all on function public.broj_run_finish(text, uuid, jsonb, text) from public;
grant execute on function public.broj_run_finish(text, uuid, jsonb, text) to anon, authenticated;

-- 10) 꺼내기 — 결제(켜졌을 때만) · 취소 알림 · 환불 할 일 · 사진 켜짐 여부 ────────────────────
create or replace function public.broj_entry_pending(p_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
declare
  s public.broj_entry_settings%rowtype;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  select * into s from public.broj_entry_settings where id = 1;
  if not found then
    return jsonb_build_object('enabled', false, 'orders', '[]'::jsonb, 'cancels', '[]'::jsonb, 'refunds', '[]'::jsonb, 'photo_enabled', false);
  end if;
  return jsonb_build_object(
    'enabled', s.enabled,
    'photo_enabled', s.photo_enabled,
    'refund_mode', s.refund_mode,
    'branch', s.branch_name,
    'orders', case when not s.enabled then '[]'::jsonb else coalesce((
      select jsonb_agg(public._broj_order_plan(o.id)
                       || jsonb_build_object('attempts', coalesce(e.attempts, 0), 'last_note', e.note,
                                             'backfill', o.id = any (s.backfill_orders))
                       order by o.paid_at)
        from public.payment_orders o
        left join public.broj_entries e on e.order_id = o.id
       where o.status = 'paid'
         and o.branch_name = s.branch_name
         and coalesce(o.bill_id, '') not like 'TEST-%'
         and (o.paid_at >= s.go_live_at or o.id = any (s.backfill_orders))
         and (e.order_id is null or (e.status = 'failed' and e.attempts < 3))
         and not exists (select 1 from public.payment_order_items i
                          where i.order_id = o.id and i.applied_at is null and i.reverted_at is null)
    ), '[]'::jsonb) end,
    -- 브로제이에 넣은 뒤 앱에서 취소된 결제 — 처음 본 것(알림 · 환불 대기로 넘김)
    'cancels', coalesce((
      select jsonb_agg(jsonb_build_object(
               'order_id', o.id, 'order_status', o.status,
               'paid_at', to_char(o.paid_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'),
               'amount', o.amount, 'product', o.product_name,
               'customer', e.broj_customer, 'entered_at', e.entered_at)
             order by o.paid_at)
        from public.payment_orders o
        join public.broj_entries e on e.order_id = o.id
       where e.status = 'done' and o.status in ('canceled', 'refunded') and e.cancel_noticed_at is null
    ), '[]'::jsonb),
    -- 브로제이 환불 기록 할 일 — 관리자가 「환불 진행」을 눌렀거나 자동 · 꺼져 있으면 없음
    'refunds', case when s.refund_mode = 'off' then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
               'order_id', o.id, 'order_status', o.status,
               'paid_at', to_char(o.paid_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'),
               'amount', o.amount, 'product', o.product_name, 'appr_num', o.appr_num,
               'customer', e.broj_customer, 'detail', e.detail, 'entered_note', e.note,
               'phone', (select regexp_replace(coalesce(pp.phone_number, ''), '\D', '', 'g') from public.profiles pp
                          where pp.user_id = o.user_id order by (pp.merged_into is null) desc limit 1),
               'attempts', e.refund_attempts, 'approved_by', e.refund_approved_by)
             order by o.paid_at)
        from public.payment_orders o
        join public.broj_entries e on e.order_id = o.id
       where e.status = 'done' and o.status in ('canceled', 'refunded')
         and e.refund_status = 'approved' and e.refund_attempts < 3
    ), '[]'::jsonb) end
  );
end;
$fn$;
revoke all on function public.broj_entry_pending(text) from public;
grant execute on function public.broj_entry_pending(text) to anon, authenticated;

-- 11) 결과 적기 — cancel_noticed 가 환불 대기(확인) · 진행(자동)으로 넘김 + refund_done · refund_desk · refund_failed
create or replace function public.broj_entry_mark(
  p_key text, p_order uuid, p_status text, p_note text,
  p_customer text default null, p_detail jsonb default null, p_by text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $fn$
declare
  v_n integer;
  v_mode text;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  if p_status = 'cancel_noticed' then
    select refund_mode into v_mode from public.broj_entry_settings where id = 1;
    update public.broj_entries
       set cancel_noticed_at = now(),
           refund_status = case v_mode when 'auto' then 'approved' when 'confirm' then 'wait' else refund_status end,
           refund_approved_by = case when v_mode = 'auto' then '자동' else refund_approved_by end,
           refund_approved_at = case when v_mode = 'auto' then now() else refund_approved_at end,
           note = left(concat_ws(' · ', note, '앱 결제 취소: ' || coalesce(p_note, '')), 1000),
           updated_at = now()
     where order_id = p_order and status = 'done' and cancel_noticed_at is null;
    get diagnostics v_n = row_count;
    return jsonb_build_object('ok', v_n = 1, 'refund_mode', v_mode);
  end if;
  if p_status in ('refund_done', 'refund_desk', 'refund_failed') then
    update public.broj_entries
       set refund_status = case p_status when 'refund_done' then 'done' when 'refund_desk' then 'desk' else 'failed' end,
           refund_attempts = refund_attempts + case when p_status = 'refund_failed' then 1 else 0 end,
           refund_done_at = case when p_status = 'refund_done' then now() else refund_done_at end,
           refund_note = left(concat_ws(' · ', refund_note, coalesce(p_note, '')), 1000),
           -- 3번 실패하면 데스크로
           updated_at = now()
     where order_id = p_order and status = 'done' and refund_status in ('approved', 'failed');
    get diagnostics v_n = row_count;
    update public.broj_entries set refund_status = 'desk'
     where order_id = p_order and refund_status = 'failed' and refund_attempts >= 3;
    return jsonb_build_object('ok', v_n = 1);
  end if;
  if p_status not in ('done', 'skipped', 'desk', 'failed') then
    raise exception 'BAD_STATUS';
  end if;
  if not exists (select 1 from public.payment_orders o where o.id = p_order) then
    raise exception 'NO_ORDER';
  end if;
  insert into public.broj_entries as e
    (order_id, status, note, broj_customer, detail, attempts, entered_by, entered_at, updated_at)
  values
    (p_order, p_status, left(coalesce(p_note, ''), 1000), left(p_customer, 80), coalesce(p_detail, '{}'::jsonb),
     case when p_status = 'failed' then 1 else 0 end, left(coalesce(p_by, '클로드·예약'), 60),
     case when p_status in ('done', 'skipped') then now() end, now())
  on conflict (order_id) do update set
    status = excluded.status,
    note = excluded.note,
    broj_customer = coalesce(excluded.broj_customer, e.broj_customer),
    detail = case when p_detail is null then e.detail else excluded.detail end,
    attempts = e.attempts + case when excluded.status = 'failed' then 1 else 0 end,
    entered_by = excluded.entered_by,
    entered_at = coalesce(excluded.entered_at, e.entered_at),
    updated_at = now()
  where e.status not in ('done', 'skipped');
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', v_n = 1);
end;
$fn$;
revoke all on function public.broj_entry_mark(text, uuid, text, text, text, jsonb, text) from public;
grant execute on function public.broj_entry_mark(text, uuid, text, text, text, jsonb, text) to anon, authenticated;

-- 지금 상태 맞추기: 주기는 지금처럼 1시간 · 마지막 회차 = 지금(바로 다시 돌지 않게)
update public.broj_entry_settings set last_run_at = coalesce(last_run_at, now()) where id = 1;

-- 11) 하루 두 번(07:12 · 23:12) — 주기는 화면에서 안 씀 · 가장 짧게 두어 손으로 바로 돌려도 직전 회차 12분 뒤면 go ─────────
update public.broj_entry_settings set interval_min = 15 where id = 1;

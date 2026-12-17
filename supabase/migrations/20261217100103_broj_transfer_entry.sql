-- 브로제이 양도 자동 입력 (2026-12-17 대표님 「양도도 가능하게 해주고」 → 고름 「만들기 · 수수료는 데스크(추천)」 · 문서 82 「양도 자동 입력」)
--   첫 건(같은 날 황○○ → 딸 회원)은 대표님 확인으로 손으로 넣었다(수수료 0원) — 그때 본 브로제이 양도 창 4단계에 맞춘다.
--
-- 앱에서 선릉역점 양도(type 'transfer')를 승인하면(process_membership_request 그대로 — 양도는 앱 기간을 바꾸지 않는다)
--   → 로봇 할 일 broj_entry_pending(열쇠).transfers → 브로제이 고객 창 「홀딩·연장·양도」 → 「양도」 → 「양도하기」
--     ① 양수인 = 신청서의 받는 분 전화번호로 검색(브로제이에 없거나 여러 명이면 데스크) · 양도일자 = 넣는 날(브로제이 기본)
--     ② 멤버십(수강권) 남은 일수 전부 — 이용권 · 대여권 · 락커는 넘기지 않는다
--     ③ 받는 분 수강권 뒤에 브로제이가 이어 붙인 기간 확인
--     ④ 양도 사유 = memo · 양도인 결제 · 양도 비용 0원(수수료는 데스크에서 따로 결제 — 사유 칸에 적음)
--   → broj_transfer_mark(열쇠, 신청, done|skipped|desk|failed, …) · 3번 실패하면 데스크.
-- 켜기는 로봇이 양도 창을 저장 없이 시험한 뒤(transfer_enabled 기본 꺼짐) · 켠 뒤에 승인한 양도만(transfer_since = 켠 때).
-- 문지기(broj_watch_due)도 양도 승인을 새 할 일로 센다('t:<신청 id>') → 승인 1~5분 뒤 브로제이(07~23시).
-- 관리자 「브로제이」 칸: broj_control_get.transfers · broj_transfer_set(켜기/끄기) · broj_transfer_action(다시 시도 · 데스크가 넣음 · 넣지 않음).
-- 기존 함수 네 개(broj_entry_pending · broj_watch_due · broj_run_begin · broj_control_get)는 12/17 DB 정의 위에 양도만 덧붙였다(다른 출력 그대로).

alter table public.broj_entry_settings
  add column if not exists transfer_enabled boolean not null default false,
  add column if not exists transfer_since timestamptz not null default now();

create table if not exists public.broj_transfer_entries (
  request_id uuid primary key references public.membership_requests(id) on delete cascade,
  status text not null check (status in ('done', 'skipped', 'desk', 'failed')),
  attempts integer not null default 0,
  note text,
  broj_customer text,
  detail jsonb not null default '{}'::jsonb,
  entered_by text,
  entered_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.broj_transfer_entries enable row level security;
do $$
begin
  if not exists (select 1 from pg_policy
                  where polrelid = 'public.broj_transfer_entries'::regclass and polname = 'admin broj transfer entries select') then
    create policy "admin broj transfer entries select" on public.broj_transfer_entries
      for select to authenticated
      using ((select public.has_role((select auth.uid()), 'admin'::app_role))
             or (select public.has_role((select auth.uid()), 'super_admin'::app_role)));
  end if;
end $$;

-- 양도 한 건 → 브로제이 양도 계획(서버만)
create or replace function public._broj_transfer_plan(p_request uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
declare
  r public.membership_requests%rowtype;
  v_name text;
  v_phone text;
  v_to_name text;
  v_to_phone text;
  v_by text;
  v_day date;
  v_reason text;
  v_desk text[] := '{}';
begin
  select * into r from public.membership_requests where id = p_request;
  if not found or r.type <> 'transfer' then
    return null;
  end if;
  select p.name, regexp_replace(coalesce(p.phone_number, ''), '\D', '', 'g')
    into v_name, v_phone
    from public.profiles p where p.user_id = r.user_id
   order by (p.merged_into is null) desc limit 1;
  v_to_name := nullif(btrim(regexp_replace(coalesce(r.transferee_name, ''), '\s+', ' ', 'g')), '');
  v_to_phone := regexp_replace(coalesce(r.transferee_phone, ''), '\D', '', 'g');
  if coalesce(v_phone, '') !~ '^01\d{8,9}$' then
    v_desk := array_append(v_desk, '양도하는 회원 전화번호가 없거나 이상함');
  end if;
  if v_to_phone !~ '^01\d{8,9}$' then
    v_desk := array_append(v_desk, '받는 분 전화번호가 없거나 이상함');
  elsif v_to_phone = coalesce(v_phone, '') then
    v_desk := array_append(v_desk, '받는 분 번호가 양도하는 회원과 같음');
  end if;
  if v_to_name is null then
    v_desk := array_append(v_desk, '받는 분 이름이 없음');
  end if;
  v_day := (coalesce(r.processed_at, now()) at time zone 'Asia/Seoul')::date;
  v_reason := nullif(btrim(regexp_replace(coalesce(r.reason, ''), '\s+', ' ', 'g')), '');
  v_by := public._broj_who(r.processed_by);
  return jsonb_build_object(
    'request_id', r.id,
    'approved_day', v_day,
    'requested_at', to_char(r.created_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'),
    'approved_at', to_char(r.processed_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'),
    'approved_by', v_by,
    'member', jsonb_build_object('user_id', r.user_id, 'name', v_name, 'phone', v_phone),
    'to', jsonb_build_object('name', v_to_name, 'phone', v_to_phone),
    -- 브로제이 「양도 사유」 칸에 그대로 (양도 비용은 0원 — 수수료는 데스크에서 따로)
    'memo', concat_ws(' · ',
              '마이복서153 앱 양도 승인 ' || to_char(v_day, 'MM/DD') || '(' || v_by || ')',
              '받는 분 ' || coalesce(v_to_name, '?') || '(' || right(v_to_phone, 4) || ')',
              '수강권 남은 기간 전부',
              '양도 수수료는 데스크에서 결제',
              '신청 ' || to_char(r.created_at at time zone 'Asia/Seoul', 'MM/DD'),
              case when v_reason is not null then '회원 사유: ' || left(v_reason, 300) end,
              '클로드 자동 입력'),
    'desk', to_jsonb(v_desk)
  );
end;
$fn$;
revoke all on function public._broj_transfer_plan(uuid) from public, anon, authenticated;

-- 로봇 할 일 — 12/17 정의 위에 transfer_enabled · transfers 만 덧붙임(다른 칸 그대로)
create or replace function public.broj_entry_pending(p_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  s public.broj_entry_settings%rowtype;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  select * into s from public.broj_entry_settings where id = 1;
  if not found then
    return jsonb_build_object('enabled', false, 'orders', '[]'::jsonb, 'cancels', '[]'::jsonb, 'refunds', '[]'::jsonb,
                              'photo_enabled', false, 'hold_enabled', false, 'holds', '[]'::jsonb,
                              'transfer_enabled', false, 'transfers', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'enabled', s.enabled,
    'photo_enabled', s.photo_enabled,
    'refund_mode', s.refund_mode,
    'hold_enabled', s.hold_enabled,
    'transfer_enabled', s.transfer_enabled,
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
    ), '[]'::jsonb) end,
    -- 앱에서 승인한 홀딩 → 브로제이 홀딩(2026-12-15) — hold_since 뒤 승인만 · 실패 3번까지 다시
    'holds', case when not s.hold_enabled then '[]'::jsonb else coalesce((
      select jsonb_agg(public._broj_hold_plan(r.id)
                       || jsonb_build_object('attempts', coalesce(h.attempts, 0), 'last_note', h.note)
                       order by r.processed_at)
        from public.membership_requests r
        left join public.broj_hold_entries h on h.request_id = r.id
       where r.status = 'approved'
         and r.type in ('hold', 'postpone')
         and coalesce(r.hold_days, 0) > 0
         and r.branch_name = s.branch_name
         and r.processed_at >= s.hold_since
         and (h.request_id is null or (h.status = 'failed' and h.attempts < 3))
    ), '[]'::jsonb) end,
    -- 앱에서 승인한 양도 → 브로제이 양도(2026-12-17) — transfer_since 뒤 승인만 · 실패 3번까지 다시
    'transfers', case when not s.transfer_enabled then '[]'::jsonb else coalesce((
      select jsonb_agg(public._broj_transfer_plan(r.id)
                       || jsonb_build_object('attempts', coalesce(t.attempts, 0), 'last_note', t.note)
                       order by r.processed_at)
        from public.membership_requests r
        left join public.broj_transfer_entries t on t.request_id = r.id
       where r.status = 'approved'
         and r.type = 'transfer'
         and r.branch_name = s.branch_name
         and r.processed_at >= s.transfer_since
         and (t.request_id is null or (t.status = 'failed' and t.attempts < 3))
    ), '[]'::jsonb) end
  );
end;
$function$;

-- 양도 기록(로봇 · 열쇠) — done · skipped · desk · failed(3번이면 데스크)
create or replace function public.broj_transfer_mark(p_key text, p_request uuid, p_status text, p_note text,
                                                     p_customer text default null, p_detail jsonb default null,
                                                     p_by text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_n integer;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  if p_status not in ('done', 'skipped', 'desk', 'failed') then
    raise exception 'BAD_STATUS';
  end if;
  if not exists (select 1 from public.membership_requests where id = p_request and type = 'transfer') then
    raise exception 'NO_REQUEST';
  end if;
  insert into public.broj_transfer_entries as e
    (request_id, status, note, broj_customer, detail, attempts, entered_by, entered_at, updated_at)
  values
    (p_request, p_status, left(coalesce(p_note, ''), 1000), left(p_customer, 80), coalesce(p_detail, '{}'::jsonb),
     case when p_status = 'failed' then 1 else 0 end, left(coalesce(p_by, '클로드·예약'), 60),
     case when p_status in ('done', 'skipped') then now() end, now())
  on conflict (request_id) do update set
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
  -- 3번 실패하면 데스크로
  update public.broj_transfer_entries set status = 'desk'
   where request_id = p_request and status = 'failed' and attempts >= 3;
  return jsonb_build_object('ok', v_n = 1);
end;
$fn$;
revoke all on function public.broj_transfer_mark(text, uuid, text, text, text, jsonb, text) from public;
grant execute on function public.broj_transfer_mark(text, uuid, text, text, text, jsonb, text) to anon, authenticated;

-- 관리자 켜기/끄기 — 켤 때부터 승인한 양도만(꺼져 있던 동안 승인한 것은 데스크가 넣었을 수 있어 두 번 넣지 않게)
create or replace function public.broj_transfer_set(p_on boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_uid uuid := auth.uid();
begin
  if not public._broj_admin(v_uid) or p_on is null then
    raise exception 'FORBIDDEN';
  end if;
  update public.broj_entry_settings
     set transfer_since = case when p_on and not transfer_enabled then now() else transfer_since end,
         transfer_enabled = p_on, updated_by = public._broj_who(v_uid), updated_at = now()
   where id = 1;
  return jsonb_build_object('ok', true);
end;
$fn$;
revoke all on function public.broj_transfer_set(boolean) from public, anon;
grant execute on function public.broj_transfer_set(boolean) to authenticated;

-- 관리자 — 다시 시도 · 데스크가 넣음 · 넣지 않음
create or replace function public.broj_transfer_action(p_request uuid, p_action text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_uid uuid := auth.uid();
  v_who text;
  v_n integer;
begin
  if not public._broj_admin(v_uid) then
    raise exception 'FORBIDDEN';
  end if;
  v_who := public._broj_who(v_uid);
  if not exists (select 1 from public.membership_requests r
                  where r.id = p_request and r.status = 'approved' and r.type = 'transfer') then
    raise exception 'NO_REQUEST';
  end if;
  if p_action = 'retry' then
    update public.broj_transfer_entries
       set status = 'failed', attempts = 0,
           note = left(concat_ws(' · ', note, '다시 시도(' || v_who || ')'), 1000), updated_at = now()
     where request_id = p_request and status in ('desk', 'failed');
  elsif p_action in ('resolve', 'skip') then
    insert into public.broj_transfer_entries as e (request_id, status, note, entered_by, entered_at, updated_at)
    values (p_request, case p_action when 'resolve' then 'done' else 'skipped' end,
            left(concat_ws(' · ', case p_action when 'resolve' then '데스크가 브로제이에 넣음' else '브로제이에 넣지 않음' end
                                   || '(' || v_who || ')', nullif(btrim(coalesce(p_note, '')), '')), 1000),
            v_who, now(), now())
    on conflict (request_id) do update set
      status = excluded.status,
      note = left(concat_ws(' · ', e.note, excluded.note), 1000),
      entered_by = excluded.entered_by,
      entered_at = now(),
      updated_at = now()
    where e.status not in ('done', 'skipped');
  else
    raise exception 'BAD_ACTION';
  end if;
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', v_n = 1);
end;
$fn$;
revoke all on function public.broj_transfer_action(uuid, text, text) from public, anon;
grant execute on function public.broj_transfer_action(uuid, text, text) to authenticated;

-- 회차 시작 — 양도만 켜져도 go · transfers_on (12/17 정의 위에)
create or replace function public.broj_run_begin(p_key text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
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
  if not (s.enabled or s.photo_enabled or s.refund_mode <> 'off' or s.hold_enabled or s.transfer_enabled) then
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
                            'orders_on', s.enabled, 'photos_on', s.photo_enabled, 'refund_mode', s.refund_mode,
                            'holds_on', s.hold_enabled, 'transfers_on', s.transfer_enabled);
end;
$function$;

-- 문지기 — 't:<신청 id>' 도 새 할 일 · 실패 다시(12/17 정의 위에)
create or replace function public.broj_watch_due(p_token text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_hash text;
  s public.broj_entry_settings%rowtype;
  v_key text;
  q jsonb;
  w jsonb;
  n jsonb;
  v_ids text[];
  v_new text[];
  v_retry text[];
  v_hour int;
begin
  select value into v_hash from public.internal_sync_config where key = 'broj_watch_token';
  if v_hash is null or p_token is null or length(p_token) < 32
     or encode(extensions.digest(p_token, 'sha256'), 'hex') <> v_hash then
    raise exception 'FORBIDDEN';
  end if;

  select * into s from public.broj_entry_settings where id = 1;
  if not found or not s.instant_enabled then
    return jsonb_build_object('due', false, 'why', 'off');
  end if;
  if not (s.enabled or s.refund_mode <> 'off' or s.hold_enabled or s.transfer_enabled) then
    return jsonb_build_object('due', false, 'why', 'off');
  end if;

  v_hour := extract(hour from (now() at time zone 'Asia/Seoul'))::int;
  if v_hour < 7 or v_hour >= 23 then
    return jsonb_build_object('due', false, 'why', 'night');
  end if;

  if exists (select 1 from public.broj_runs r where r.finished_at is null and r.started_at > now() - interval '25 minutes') then
    return jsonb_build_object('due', false, 'why', 'running');
  end if;

  select key into v_key from public.broj_photo_export_key where id = 1;
  q := public.broj_entry_pending(v_key);
  w := public.kwsa_broj_pending(v_key);
  n := public.naver_broj_pending(v_key);

  select coalesce(array_agg(distinct x order by x), '{}') into v_ids from (
    select 'o:' || (o->>'order_id') x
      from jsonb_array_elements(coalesce(q->'orders', '[]')) o
     where coalesce(jsonb_array_length(o->'desk'), 0) = 0
    union all
    select 'c:' || (c->>'order_id') from jsonb_array_elements(coalesce(q->'cancels', '[]')) c
    union all
    select 'r:' || (r->>'order_id') from jsonb_array_elements(coalesce(q->'refunds', '[]')) r
    union all
    select 'h:' || (h->>'request_id') from jsonb_array_elements(coalesce(q->'holds', '[]')) h
     where coalesce(jsonb_array_length(h->'desk'), 0) = 0
    union all
    select 't:' || (t->>'request_id') from jsonb_array_elements(coalesce(q->'transfers', '[]')) t
     where coalesce(jsonb_array_length(t->'desk'), 0) = 0
    union all
    select 'k:' || (k->>'phone') from jsonb_array_elements(coalesce(w->'rows', '[]')) k
     where coalesce(k->>'gender', '') <> ''
    union all
    select 'n:' || (r->>'id') from jsonb_array_elements(coalesce(n->'rows', '[]')) r
     where coalesce(jsonb_array_length(r->'desk'), 0) = 0
  ) t where x is not null;

  select coalesce(array_agg(x), '{}') into v_new from unnest(v_ids) x where not (x = any (s.watch_seen));

  if cardinality(v_new) = 0 then
    -- 12/17: 실패한 건 다시 — 마지막 실패에서 20분 지난 건(3번 미만 · 지금 할 일 목록에 있는 것)
    --        회차 사이 20분 · 하루 6회차까지 · 브로제이 로그인 풀림으로 멈춘 회차가 3시간 안에 있으면 쉰다
    select coalesce(array_agg(x), '{}') into v_retry from (
      select 'o:' || e.order_id::text x from public.broj_entries e
       where e.status = 'failed' and e.attempts < 3 and e.updated_at < now() - interval '20 minutes'
      union all
      select 'h:' || h.request_id::text from public.broj_hold_entries h
       where h.status = 'failed' and h.attempts < 3 and h.updated_at < now() - interval '20 minutes'
      union all
      select 't:' || t.request_id::text from public.broj_transfer_entries t
       where t.status = 'failed' and t.attempts < 3 and t.updated_at < now() - interval '20 minutes'
      union all
      select 'k:' || r.phone from public.promo_roster r
       where r.broj_status = 'failed' and r.broj_attempts < 3 and r.updated_at < now() - interval '20 minutes'
      union all
      select 'n:' || c.id::text from public.naver_pay_claims c
       where c.broj_status = 'failed' and c.broj_attempts < 3 and c.updated_at < now() - interval '20 minutes'
    ) t where x = any (v_ids);

    if cardinality(v_retry) > 0
       and not exists (select 1 from public.broj_runs r where r.started_at > now() - interval '20 minutes')
       and not exists (select 1 from public.broj_runs r
                        where r.started_at > now() - interval '3 hours' and r.note ~ '로그인.{0,6}풀')
       and (select count(*) from public.broj_runs r
             where r.requested_by = '문지기(실패 다시)'
               and r.started_at >= (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')) < 6 then
      update public.broj_entry_settings
         set watch_seen = v_ids, watch_at = now(),
             run_requested_at = now(), run_requested_by = '문지기(실패 다시)'
       where id = 1;
      return jsonb_build_object('due', true, 'new', 0, 'retry', cardinality(v_retry), 'pending', cardinality(v_ids),
                                'robot_mode', s.robot_mode);
    end if;

    if not (s.watch_seen <@ v_ids) then
      update public.broj_entry_settings
         set watch_seen = array(select x from unnest(s.watch_seen) x where x = any (v_ids))
       where id = 1;
    end if;
    return jsonb_build_object('due', false, 'why', 'nothing_new', 'pending', cardinality(v_ids));
  end if;

  update public.broj_entry_settings
     set watch_seen = v_ids, watch_at = now(),
         run_requested_at = now(), run_requested_by = '문지기(결제 직후)'
   where id = 1;
  return jsonb_build_object('due', true, 'new', cardinality(v_new), 'pending', cardinality(v_ids),
                            'robot_mode', s.robot_mode);
end;
$function$;

-- 관리자 「브로제이」 칸 — 양도 켜기 · 최근 양도 30개(12/17 정의 위에 · 사유는 안 보냄)
create or replace function public.broj_control_get()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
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
      'hold_enabled', s.hold_enabled, 'hold_since', s.hold_since,
      'transfer_enabled', s.transfer_enabled, 'transfer_since', s.transfer_since,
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
    -- 앱에서 승인한 홀딩 → 브로제이 홀딩 — 홀딩 자동 시작 뒤 승인 · 최근 30개(사유는 안 보냄)
    'holds', coalesce((
      select jsonb_agg(x order by x->>'approved_at' desc) from (
        select jsonb_build_object(
                 'request_id', r.id, 'approved_at', r.processed_at, 'type', r.type, 'kind', r.hold_kind, 'days', r.hold_days,
                 'start', (r.processed_at at time zone 'Asia/Seoul')::date,
                 'name', coalesce(nullif(btrim(p.name), ''), p.nickname, '회원'),
                 'tail', right(regexp_replace(coalesce(p.phone_number, ''), '\D', '', 'g'), 4),
                 'entry', case when h.request_id is null then null else jsonb_build_object(
                   'status', h.status, 'note', h.note, 'attempts', h.attempts, 'entered_at', h.entered_at,
                   'entered_by', h.entered_by, 'customer', h.broj_customer, 'app_rental', h.app_rental_extended) end) as x
          from public.membership_requests r
          left join public.broj_hold_entries h on h.request_id = r.id
          left join lateral (select pp.name, pp.nickname, pp.phone_number from public.profiles pp
                              where pp.user_id = r.user_id order by (pp.merged_into is null) desc limit 1) p on true
         where r.status = 'approved' and r.type in ('hold', 'postpone') and coalesce(r.hold_days, 0) > 0
           and r.branch_name = s.branch_name
           and (r.processed_at >= s.hold_since or h.request_id is not null)
         order by r.processed_at desc
         limit 30) t), '[]'::jsonb),
    -- 앱에서 승인한 양도 → 브로제이 양도 — 양도 자동 시작 뒤 승인 · 최근 30개(사유는 안 보냄 · 받는 분은 이름 · 뒤 4자리만)
    'transfers', coalesce((
      select jsonb_agg(x order by x->>'approved_at' desc) from (
        select jsonb_build_object(
                 'request_id', r.id, 'approved_at', r.processed_at,
                 'name', coalesce(nullif(btrim(p.name), ''), p.nickname, '회원'),
                 'tail', right(regexp_replace(coalesce(p.phone_number, ''), '\D', '', 'g'), 4),
                 'to_name', nullif(btrim(coalesce(r.transferee_name, '')), ''),
                 'to_tail', right(regexp_replace(coalesce(r.transferee_phone, ''), '\D', '', 'g'), 4),
                 'entry', case when t.request_id is null then null else jsonb_build_object(
                   'status', t.status, 'note', t.note, 'attempts', t.attempts, 'entered_at', t.entered_at,
                   'entered_by', t.entered_by, 'customer', t.broj_customer) end) as x
          from public.membership_requests r
          left join public.broj_transfer_entries t on t.request_id = r.id
          left join lateral (select pp.name, pp.nickname, pp.phone_number from public.profiles pp
                              where pp.user_id = r.user_id order by (pp.merged_into is null) desc limit 1) p on true
         where r.status = 'approved' and r.type = 'transfer'
           and r.branch_name = s.branch_name
           and ((s.transfer_enabled and r.processed_at >= s.transfer_since) or t.request_id is not null)
         order by r.processed_at desc
         limit 30) t), '[]'::jsonb),
    'runs', coalesce((
      select jsonb_agg(jsonb_build_object('kind', r.kind, 'requested_by', r.requested_by, 'started_at', r.started_at,
                                          'finished_at', r.finished_at, 'result', r.result, 'note', r.note)
             order by r.started_at desc)
        from (select * from public.broj_runs order by started_at desc limit 12) r), '[]'::jsonb)
  );
end;
$function$;

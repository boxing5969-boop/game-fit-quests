-- 세금 · 영수증 1단계 (2026-12-28 대표님 「운영본부에 현금영수증 끊고 세금관리하는 기능 만들자」 → 계획 「그래 추천대로」)
--   문서 docs/features/105-세금-영수증.md · 셈 규칙 supabase/functions/_shared/taxReceipts.ts
--
--   발급은 홈택스에서 사람이 한다. 여기는 장부(tax_receipts) · 어느 매출을 끊었나(tax_sale_marks) · 세금 달력 표시 · 알림 기록.
--   보는 · 쓰는 분 = 돈을 보는 분(_ops_can_see_pay — 대표님 · 회계매니저). 표는 함수로만(RLS 켬 · 권한 없음).
--   휴대폰 번호는 뒤 4자리만 · 주민등록번호 · 카드번호는 받지 않는다. 새 표 6 · 새 함수만(기존 표 · 함수는 그대로).

create table if not exists public.tax_branches (
  branch_name text primary key references public.ops_branches(branch_name) on update cascade on delete cascade,
  tax_type text not null default 'exempt' check (tax_type in ('exempt')),   -- 과세 지점은 다음 단계(부가세 달력)에서
  since date not null,                                                      -- 이날 매출부터 살핀다
  created_at timestamptz not null default now()
);

create table if not exists public.tax_receipts (
  id uuid primary key default gen_random_uuid(),
  branch_name text not null references public.tax_branches(branch_name) on update cascade,
  kind text not null check (kind in ('cash_biz', 'cash_personal', 'cash_self', 'invoice')),
  issued_on date not null,
  amount bigint not null check (amount > 0 and amount < 10000000000),
  buyer_name text not null default '' check (char_length(buyer_name) <= 60),
  buyer_no text not null default '' check (buyer_no ~ '^([0-9]{4}|[0-9]{10})?$'),
  approval_no text not null check (char_length(btrim(approval_no)) between 1 and 40),
  memo text not null default '' check (char_length(memo) <= 200),
  status text not null default 'issued' check (status in ('issued', 'canceled', 'void')),   -- void = 잘못 적은 기록(화면에서 숨김)
  canceled_on date,
  cancel_no text not null default '' check (char_length(cancel_no) <= 40),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now()
);
create unique index if not exists tax_receipts_no_uq on public.tax_receipts (branch_name, upper(btrim(approval_no))) where status <> 'void';
create index if not exists tax_receipts_day on public.tax_receipts (branch_name, issued_on);

create table if not exists public.tax_sale_marks (
  branch_name text not null references public.tax_branches(branch_name) on update cascade,
  sale_key text not null check (char_length(sale_key) between 11 and 80),   -- 날짜|이름 (매출 줄 아이디는 동기화 때마다 바뀐다)
  sale_day date not null,
  amount bigint not null check (amount > 0),
  state text not null check (state in ('receipt', 'skip')),
  receipt_id uuid references public.tax_receipts(id) on delete cascade,
  note text not null default '' check (char_length(note) <= 100),
  marked_by uuid,
  marked_at timestamptz not null default now(),
  primary key (branch_name, sale_key),
  check ((state = 'receipt') = (receipt_id is not null))
);
create index if not exists tax_sale_marks_receipt on public.tax_sale_marks (receipt_id) where receipt_id is not null;

create table if not exists public.tax_due_done (
  branch_name text not null references public.tax_branches(branch_name) on update cascade,
  due_key text not null check (due_key ~ '^[a-z]+:[0-9]{4}-[0-9]{2}$'),
  done_by uuid,
  done_at timestamptz not null default now(),
  primary key (branch_name, due_key)
);

create table if not exists public.tax_todos (
  id uuid primary key default gen_random_uuid(),
  branch_name text not null references public.tax_branches(branch_name) on update cascade,
  title text not null check (char_length(btrim(title)) between 1 and 60),
  due_on date not null,
  memo text not null default '' check (char_length(memo) <= 200),
  done_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.tax_notice_log (
  branch_name text not null references public.tax_branches(branch_name) on update cascade,
  notice_key text not null check (char_length(notice_key) <= 120),
  sent_at timestamptz not null default now(),
  primary key (branch_name, notice_key)
);

alter table public.tax_branches enable row level security;
alter table public.tax_receipts enable row level security;
alter table public.tax_sale_marks enable row level security;
alter table public.tax_due_done enable row level security;
alter table public.tax_todos enable row level security;
alter table public.tax_notice_log enable row level security;
revoke all on public.tax_branches, public.tax_receipts, public.tax_sale_marks, public.tax_due_done, public.tax_todos, public.tax_notice_log from anon, authenticated;

-- 선릉역점(면세)부터 — 칠금점은 과세 유형을 확인한 뒤
insert into public.tax_branches (branch_name, tax_type, since)
select b.branch_name, 'exempt', date '2026-12-01' from public.ops_branches b where b.branch_name = '153복싱짐 선릉역점'
on conflict (branch_name) do nothing;

-- ── 안쪽 ──────────────────────────────────────────────
create or replace function public._tax_guard(_branch text)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or not public._ops_can_see_pay(v_uid, _branch) then
    raise exception '세금 · 영수증은 대표님 · 회계매니저만 볼 수 있어요';
  end if;
  if not exists (select 1 from public.tax_branches t where t.branch_name = _branch) then
    raise exception '아직 켜지 않은 지점이에요';
  end if;
  return v_uid;
end $$;
revoke all on function public._tax_guard(text) from public, anon, authenticated;

create or replace function public._tax_marks_json(_branch text, _from date, _to date)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('key', m.sale_key, 'state', m.state, 'amount', m.amount,
                                               'receipt_id', m.receipt_id, 'note', m.note) order by m.sale_key), '[]'::jsonb)
    from public.tax_sale_marks m where m.branch_name = _branch and m.sale_day between _from and _to;
$$;
revoke all on function public._tax_marks_json(text, date, date) from public, anon, authenticated;

-- ── 화면 ──────────────────────────────────────────────
-- 켠 지점만(화면이 칸을 보일지 정한다)
create or replace function public.tax_scope()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('branches', coalesce(jsonb_agg(t.branch_name order by t.branch_name), '[]'::jsonb))
    from public.tax_branches t where public._ops_can_see_pay(auth.uid(), t.branch_name);
$$;
revoke all on function public.tax_scope() from public, anon;
grant execute on function public.tax_scope() to authenticated;

-- 달(p_from ~ p_to) — 표시는 매출 날, 영수증은 발급한 날 기준
create or replace function public.tax_home(p_branch text, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public._tax_guard(p_branch);
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then raise exception '기간이 이상해요'; end if;
  return jsonb_build_object(
    'since', (select t.since from public.tax_branches t where t.branch_name = p_branch),
    'marks', public._tax_marks_json(p_branch, p_from, p_to),
    'receipts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'kind', r.kind, 'issued_on', r.issued_on, 'amount', r.amount, 'buyer_name', r.buyer_name,
               'buyer_no', r.buyer_no, 'approval_no', r.approval_no, 'memo', r.memo, 'status', r.status,
               'canceled_on', r.canceled_on, 'cancel_no', r.cancel_no, 'covered', c.s, 'covered_n', c.n)
             order by r.issued_on desc, r.created_at desc)
        from public.tax_receipts r
        cross join lateral (select coalesce(sum(m.amount), 0) as s, count(*) as n from public.tax_sale_marks m where m.receipt_id = r.id) c
       where r.branch_name = p_branch and r.status <> 'void' and r.issued_on between p_from and p_to), '[]'::jsonb),
    'done', coalesce((select jsonb_agg(d.due_key) from public.tax_due_done d where d.branch_name = p_branch), '[]'::jsonb),
    'todos', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'due_on', t.due_on, 'memo', t.memo) order by t.due_on)
                         from public.tax_todos t where t.branch_name = p_branch and t.done_at is null), '[]'::jsonb));
end $$;
revoke all on function public.tax_home(text, date, date) from public, anon;
grant execute on function public.tax_home(text, date, date) to authenticated;

-- 영수증 적기 · 고치기. sales = 이 영수증으로 끊은 매출 [{key, day, amount}] (고칠 때 sales 가 없으면 묶음은 그대로)
create or replace function public.tax_receipt_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_branch text := p->>'branch';
  v_uid uuid := public._tax_guard(p->>'branch');
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_kind text := coalesce(p->>'kind', '');
  v_no text := regexp_replace(coalesce(p->>'buyer_no', ''), '\D', '', 'g');
  v_day date := (p->>'issued_on')::date;
  v_bad text;
begin
  if v_kind not in ('cash_biz', 'cash_personal', 'cash_self', 'invoice') then raise exception '영수증 종류를 골라 주세요'; end if;
  if v_day is null or v_day > v_today then raise exception '발급한 날을 다시 골라 주세요'; end if;
  if coalesce((p->>'amount')::bigint, 0) <= 0 then raise exception '금액을 적어 주세요'; end if;
  if btrim(coalesce(p->>'approval_no', '')) = '' then raise exception '승인번호를 적어 주세요'; end if;
  if v_kind in ('cash_biz', 'invoice') and char_length(v_no) <> 10 then raise exception '사업자번호 10자리를 확인해 주세요'; end if;
  v_no := case v_kind when 'cash_self' then '' when 'cash_personal' then right(v_no, 4) else v_no end;
  if v_kind = 'cash_personal' and char_length(v_no) <> 4 then raise exception '휴대폰 번호를 확인해 주세요'; end if;

  if exists (select 1 from public.tax_receipts r where r.branch_name = v_branch and r.status <> 'void' and r.id is distinct from v_id
              and upper(btrim(r.approval_no)) = upper(btrim(p->>'approval_no'))) then
    raise exception '같은 승인번호가 이미 적혀 있어요';
  end if;

  if v_id is null then
    insert into public.tax_receipts (branch_name, kind, issued_on, amount, buyer_name, buyer_no, approval_no, memo, created_by, updated_by)
    values (v_branch, v_kind, v_day, (p->>'amount')::bigint, btrim(coalesce(p->>'buyer_name', '')), v_no, btrim(p->>'approval_no'),
            btrim(coalesce(p->>'memo', '')), v_uid, v_uid)
    returning id into v_id;
  else
    update public.tax_receipts set kind = v_kind, issued_on = v_day, amount = (p->>'amount')::bigint, buyer_name = btrim(coalesce(p->>'buyer_name', '')),
           buyer_no = v_no, approval_no = btrim(p->>'approval_no'), memo = btrim(coalesce(p->>'memo', '')), updated_by = v_uid, updated_at = now()
     where id = v_id and branch_name = v_branch and status = 'issued';
    if not found then raise exception '고칠 수 없는 영수증이에요'; end if;
  end if;

  if jsonb_typeof(p->'sales') = 'array' then
    -- 같은 매출에 두 번 끊지 않게
    select s->>'key' into v_bad from jsonb_array_elements(p->'sales') s
      join public.tax_sale_marks m on m.branch_name = v_branch and m.sale_key = s->>'key'
     where m.state = 'receipt' and m.receipt_id <> v_id and m.amount >= (s->>'amount')::bigint limit 1;
    if v_bad is not null then raise exception '이미 다른 영수증으로 끊은 매출이 들어 있어요'; end if;
    delete from public.tax_sale_marks where branch_name = v_branch and receipt_id = v_id;
    insert into public.tax_sale_marks (branch_name, sale_key, sale_day, amount, state, receipt_id, marked_by)
    select distinct on (s->>'key') v_branch, s->>'key', (s->>'day')::date, (s->>'amount')::bigint, 'receipt', v_id, v_uid
      from jsonb_array_elements(p->'sales') s order by s->>'key'
    on conflict (branch_name, sale_key) do update set sale_day = excluded.sale_day, amount = excluded.amount, state = 'receipt',
      receipt_id = excluded.receipt_id, note = '', marked_by = excluded.marked_by, marked_at = now();
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
revoke all on function public.tax_receipt_save(jsonb) from public, anon;
grant execute on function public.tax_receipt_save(jsonb) to authenticated;

-- 발급 취소(취소 승인번호) · 잘못 적은 기록 지우기(p_void) — 묶인 매출은 다시 '안 끊음'
create or replace function public.tax_receipt_cancel(p_id uuid, p_day date, p_no text, p_void boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.tax_receipts; v_uid uuid;
begin
  select * into r from public.tax_receipts where id = p_id for update;
  if r.id is null then raise exception '영수증을 찾지 못했어요'; end if;
  v_uid := public._tax_guard(r.branch_name);
  if r.status <> 'issued' then raise exception '이미 취소한 영수증이에요'; end if;
  if not p_void and (p_day is null or p_day < r.issued_on or p_day > (now() at time zone 'Asia/Seoul')::date) then raise exception '취소한 날을 다시 골라 주세요'; end if;
  update public.tax_receipts set status = case when p_void then 'void' else 'canceled' end, canceled_on = case when p_void then null else p_day end,
         cancel_no = case when p_void then '' else btrim(coalesce(p_no, '')) end, updated_by = v_uid, updated_at = now() where id = p_id;
  delete from public.tax_sale_marks where receipt_id = p_id;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.tax_receipt_cancel(uuid, date, text, boolean) from public, anon;
grant execute on function public.tax_receipt_cancel(uuid, date, text, boolean) to authenticated;

-- 안 끊어도 되는 매출로 표시(까닭 필수) · 되돌리기
create or replace function public.tax_sale_skip(p_branch text, p_key text, p_day date, p_amount bigint, p_note text, p_on boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public._tax_guard(p_branch);
begin
  if not p_on then
    delete from public.tax_sale_marks where branch_name = p_branch and sale_key = p_key and state = 'skip';
    return jsonb_build_object('ok', true);
  end if;
  if char_length(btrim(coalesce(p_note, ''))) < 2 then raise exception '까닭을 적어 주세요'; end if;
  if exists (select 1 from public.tax_sale_marks m where m.branch_name = p_branch and m.sale_key = p_key and m.state = 'receipt' and m.amount >= p_amount) then
    raise exception '이미 영수증을 끊은 매출이에요';
  end if;
  insert into public.tax_sale_marks (branch_name, sale_key, sale_day, amount, state, note, marked_by)
  values (p_branch, p_key, p_day, p_amount, 'skip', btrim(p_note), v_uid)
  on conflict (branch_name, sale_key) do update set amount = excluded.amount, state = 'skip', receipt_id = null, note = excluded.note,
    marked_by = excluded.marked_by, marked_at = now();
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.tax_sale_skip(text, text, date, bigint, text, boolean) from public, anon;
grant execute on function public.tax_sale_skip(text, text, date, bigint, text, boolean) to authenticated;

create or replace function public.tax_due_set(p_branch text, p_key text, p_done boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public._tax_guard(p_branch);
begin
  if p_key like 'todo:%' then
    update public.tax_todos set done_at = case when p_done then now() end where id = substr(p_key, 6)::uuid and branch_name = p_branch;
  elsif p_done then
    insert into public.tax_due_done (branch_name, due_key, done_by) values (p_branch, p_key, v_uid) on conflict do nothing;
  else
    delete from public.tax_due_done where branch_name = p_branch and due_key = p_key;
  end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.tax_due_set(text, text, boolean) from public, anon;
grant execute on function public.tax_due_set(text, text, boolean) to authenticated;

create or replace function public.tax_todo_add(p_branch text, p_title text, p_due date, p_memo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public._tax_guard(p_branch);
begin
  if btrim(coalesce(p_title, '')) = '' or p_due is null then raise exception '할 일과 날짜를 적어 주세요'; end if;
  insert into public.tax_todos (branch_name, title, due_on, memo, created_by) values (p_branch, btrim(p_title), p_due, btrim(coalesce(p_memo, '')), v_uid);
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.tax_todo_add(text, text, date, text) from public, anon;
grant execute on function public.tax_todo_add(text, text, date, text) to authenticated;

-- ── 알림 (Edge Function tax-watch 만 · service_role) ─────────────
create or replace function public.tax_watch_state()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'branch', t.branch_name, 'since', t.since,
    'marks', public._tax_marks_json(t.branch_name, t.since, current_date + 1),
    'done', coalesce((select jsonb_agg(d.due_key) from public.tax_due_done d where d.branch_name = t.branch_name), '[]'::jsonb),
    'todos', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'due_on', x.due_on, 'memo', x.memo))
                         from public.tax_todos x where x.branch_name = t.branch_name and x.done_at is null), '[]'::jsonb),
    'sent', coalesce((select jsonb_agg(n.notice_key) from public.tax_notice_log n where n.branch_name = t.branch_name), '[]'::jsonb))), '[]'::jsonb)
  from public.tax_branches t join public.ops_branches b on b.branch_name = t.branch_name and b.enabled;
$$;
revoke all on function public.tax_watch_state() from public, anon, authenticated;
grant execute on function public.tax_watch_state() to service_role;

create or replace function public.tax_watch_notify(p_branch text, p_keys text[], p_title text, p_body text)
returns integer language plpgsql security definer set search_path = public as $$
declare v_new integer; v_n integer := 0;
begin
  insert into public.tax_notice_log (branch_name, notice_key) select p_branch, k from unnest(p_keys) k on conflict do nothing;
  get diagnostics v_new = row_count;
  if v_new = 0 then return 0; end if;
  insert into public.notifications (user_id, title, body, link)
  select r.uid, left(p_title, 120), left(p_body, 300), '/office?tab=sales&view=tax'
    from (select m.user_id as uid from public.ops_managers m where m.title = '회계매니저' and (m.branch_name is null or m.branch_name = p_branch)
          union select ur.user_id from public.user_roles ur where ur.role::text = 'super_admin') r
   where r.uid is not null;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.tax_watch_notify(text, text[], text, text) from public, anon, authenticated;
grant execute on function public.tax_watch_notify(text, text[], text, text) to service_role;

-- 매일 10:07 KST — 매출 동기화(0시 5분) 뒤, 문 열기 전
select cron.schedule('tax-watch', '7 1 * * *', $cron$
  select net.http_post(
    url := 'https://whnczhxyjmyywhlfbgsd.supabase.co/functions/v1/tax-watch',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-auto-key', (select value from public.internal_sync_config where key = 'auto_sync_key')),
    body := jsonb_build_object('source', 'cron'),
    timeout_milliseconds := 60000);
$cron$);

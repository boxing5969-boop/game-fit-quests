-- 회사 제출용 결제 확인서 — 내정보에서 회원이 직접 받는다 (2026-12-08 대표님 「다음가자」)
--
-- 왜: 회사 복지포인트 · 자기계발비를 돌려받으려면 「얼마를 냈다」는 서류가 필요하다.
--     지금은 회원이 데스크에 와서 부탁해야 한다.
--
-- 금액의 정본은 153OS 다 — 브로제이 지점은 sales_entries · 칠금점은 다짐 dagym_sales.
-- 그건 이 앱 DB 에 없어서 Edge Function `member-pay-cert` 가 서버 키로 읽는다(153OS member_sales_history).
-- 이 마이그레이션은 앱 쪽 몫만 맡는다:
--   ① 본인 프로필(성명 · 생년월일 · 연락처 · 지점 · 등록일)
--   ② 그 지점 발급기관 정보(ops_employers — 상호 · 대표자 · 사업자등록번호 · 주소 · 전화)
--   ③ 앱에서 한 결제(payment_orders · payment_order_items)
--   ④ 발급 기록(문서번호) — 회사가 진위를 물어오면 문서번호로 대조한다
--
-- 안전장치
--   · 회원은 늘 자기 것만 본다 — 인자로 남의 user_id 를 받지 않고 auth.uid() 만 쓴다.
--   · 대표님 손글씨 서명(ops_employers.sign)은 회원에게 내보내지 않는다 — 3,500명이 받아 가면
--     위조에 쓰일 수 있다. 증명서에는 상호로 그린 직인을 앱이 그린다.
--   · 발급 기록 표는 함수로만 읽고 쓴다(anon · authenticated 권한 없음).
--
-- 기존 표 · 함수 · 예약은 건드리지 않는다. 줄을 지우는 문장도 없다.

-- ─────────────────────────────────────────────────────────────
-- ① 발급 기록
-- ─────────────────────────────────────────────────────────────
create table if not exists public.payment_cert_issues (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  doc_no        text not null unique,
  branch_name   text,
  period_from   date not null,
  period_to     date not null,
  total_amount  bigint not null default 0,
  rows_count    integer not null default 0,
  show_birth    boolean not null default true,
  src           text,
  issued_at     timestamptz not null default now(),
  constraint payment_cert_issues_period_chk check (period_to >= period_from),
  constraint payment_cert_issues_total_chk  check (total_amount >= 0),
  constraint payment_cert_issues_rows_chk   check (rows_count between 0 and 500),
  constraint payment_cert_issues_src_chk    check (src is null or src in ('broj', 'dagym', 'app', 'none'))
);

create index if not exists payment_cert_issues_user_idx
  on public.payment_cert_issues (user_id, issued_at desc);

alter table public.payment_cert_issues enable row level security;
revoke all on public.payment_cert_issues from anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- ② 문서번호 — C + 발급일(한국) + 4자. 겹치면 몇 번 다시 뽑는다
-- ─────────────────────────────────────────────────────────────
create or replace function public._payment_cert_doc_no()
returns text
language plpgsql
volatile
security definer
set search_path to 'public'
as $$
declare
  v_try integer := 0;
  v_no  text;
begin
  loop
    v_try := v_try + 1;
    v_no := 'C' || to_char(now() at time zone 'Asia/Seoul', 'YYMMDD') || '-'
            || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4));
    if not exists (select 1 from public.payment_cert_issues where doc_no = v_no) then
      return v_no;
    end if;
    if v_try >= 20 then
      -- 20번이나 겹치면 더 긴 꼬리로
      return 'C' || to_char(now() at time zone 'Asia/Seoul', 'YYMMDD') || '-'
             || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
    end if;
  end loop;
end;
$$;

revoke all on function public._payment_cert_doc_no() from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- ③ 증명서 바탕 자료 — 본인만
-- ─────────────────────────────────────────────────────────────
create or replace function public.my_payment_cert(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_uid   uuid := auth.uid();
  v_name  text;
  v_nick  text;
  v_birth date;
  v_phone text;
  v_br    text;
  v_reg   date;
  v_end   date;
  v_emp   jsonb := null;
  v_app   jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('on', false, 'why', 'login');
  end if;
  if not public._is_active_member(v_uid) then
    return jsonb_build_object('on', false, 'why', 'not_member');
  end if;
  if p_from is null or p_to is null or p_to < p_from or (p_to - p_from) > 1100 then
    return jsonb_build_object('on', false, 'why', 'range');
  end if;

  select p.name, p.nickname, p.birth_date, p.phone_number, p.branch_name,
         coalesce(p.gym_reg_date, p.created_at::date), p.membership_end
    into v_name, v_nick, v_birth, v_phone, v_br, v_reg, v_end
    from public.profiles p
   where p.user_id = v_uid;

  if coalesce(btrim(coalesce(v_name, v_nick, '')), '') = '' then
    return jsonb_build_object('on', false, 'why', 'no_name');
  end if;

  -- 발급기관 — 손글씨 서명(sign)은 내보내지 않는다
  select jsonb_build_object(
           'biz_name',   nullif(btrim(coalesce(e.biz_name, '')), ''),
           'owner_name', nullif(btrim(coalesce(e.owner_name, '')), ''),
           'biz_number', nullif(btrim(coalesce(e.biz_number, '')), ''),
           'address',    nullif(btrim(coalesce(e.address, '')), ''),
           'phone',      nullif(btrim(coalesce(e.phone, '')), ''))
    into v_emp
    from public.ops_employers e
   where e.branch_name = v_br;

  -- 앱에서 한 결제 — 항목이 있으면 항목, 없으면 주문 한 줄
  with ords as (
    select o.id, o.product_name, o.amount, o.paid_at, o.appr_card, o.mileage_used
      from public.payment_orders o
     where o.user_id = v_uid
       and o.status = 'paid'
       and o.paid_at is not null
       and (o.paid_at at time zone 'Asia/Seoul')::date between p_from and p_to
  ),
  items as (
    select o.id, o.paid_at, o.appr_card,
           i.product_name, i.amount, i.start_date, i.end_date, i.kind
      from ords o
      join public.payment_order_items i on i.order_id = o.id
     where i.applied_at is not null and i.reverted_at is null
  ),
  rows as (
    select (i.paid_at at time zone 'Asia/Seoul')::date as day,
           coalesce(nullif(btrim(coalesce(i.product_name, '')), ''), '수강권') as product,
           i.amount::bigint as amount,
           i.start_date, i.end_date, i.kind, i.appr_card as method
      from items i
    union all
    select (o.paid_at at time zone 'Asia/Seoul')::date,
           coalesce(nullif(btrim(coalesce(o.product_name, '')), ''), '수강권'),
           o.amount::bigint, null::date, null::date, null::text, o.appr_card
      from ords o
     where not exists (select 1 from items i where i.id = o.id)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'day', day, 'product', product, 'amount', amount,
           'start', start_date, 'end', end_date, 'kind', kind,
           'method', method) order by day desc, product), '[]'::jsonb)
    into v_app from rows;

  return jsonb_build_object(
    'on', true,
    'me', jsonb_build_object(
      'name',  btrim(coalesce(v_name, v_nick)),
      'birth', v_birth,
      'phone', nullif(btrim(coalesce(v_phone, '')), ''),
      'branch', v_br,
      'reg_on', v_reg,
      'membership_end', v_end),
    'employer', v_emp,
    'app', v_app,
    'period', jsonb_build_object('from', p_from, 'to', p_to));
end;
$$;

revoke all on function public.my_payment_cert(date, date) from public, anon;
grant execute on function public.my_payment_cert(date, date) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- ④ 발급 기록 남기기 — 문서번호를 돌려준다 (하루 10건)
-- ─────────────────────────────────────────────────────────────
create or replace function public.my_payment_cert_issue(
  p_from       date,
  p_to         date,
  p_total      bigint,
  p_rows       integer,
  p_show_birth boolean default true,
  p_src        text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $$
declare
  v_uid   uuid := auth.uid();
  v_br    text;
  v_today integer;
  v_no    text;
  v_at    timestamptz;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'why', '로그인이 필요해요.');
  end if;
  if not public._is_active_member(v_uid) then
    return jsonb_build_object('ok', false, 'why', '지점에서 승인된 회원만 받을 수 있어요.');
  end if;
  if p_from is null or p_to is null or p_to < p_from or (p_to - p_from) > 1100 then
    return jsonb_build_object('ok', false, 'why', '기간을 다시 골라 주세요.');
  end if;
  if coalesce(p_total, 0) < 0 then
    return jsonb_build_object('ok', false, 'why', '금액을 다시 확인해 주세요.');
  end if;
  if coalesce(p_rows, 0) < 0 or coalesce(p_rows, 0) > 500 then
    return jsonb_build_object('ok', false, 'why', '내역이 너무 많아요 — 기간을 줄여 주세요.');
  end if;
  if p_src is not null and p_src not in ('broj', 'dagym', 'app', 'none') then
    return jsonb_build_object('ok', false, 'why', '발급 자료를 다시 확인해 주세요.');
  end if;

  select count(*) into v_today
    from public.payment_cert_issues
   where user_id = v_uid
     and (issued_at at time zone 'Asia/Seoul')::date = (now() at time zone 'Asia/Seoul')::date;
  if v_today >= 10 then
    return jsonb_build_object('ok', false, 'why', '오늘은 10장까지 받을 수 있어요 — 내일 다시 받아 주세요.');
  end if;

  select branch_name into v_br from public.profiles where user_id = v_uid;

  v_no := public._payment_cert_doc_no();
  insert into public.payment_cert_issues
    (user_id, doc_no, branch_name, period_from, period_to, total_amount, rows_count, show_birth, src)
  values
    (v_uid, v_no, v_br, p_from, p_to, coalesce(p_total, 0), coalesce(p_rows, 0),
     coalesce(p_show_birth, true), p_src)
  returning issued_at into v_at;

  return jsonb_build_object('ok', true, 'doc_no', v_no, 'issued_at', v_at);
end;
$$;

revoke all on function public.my_payment_cert_issue(date, date, bigint, integer, boolean, text) from public, anon;
grant execute on function public.my_payment_cert_issue(date, date, bigint, integer, boolean, text) to authenticated;

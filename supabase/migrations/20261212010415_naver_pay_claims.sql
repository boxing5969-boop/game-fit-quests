-- 네이버 예약으로 결제한 손님 가입 (2026-12-11 대표님 「네이버 통해 결제하면 네이버톡톡에 마이복서 153 가입링크를 보내주고
--   네이버로 결제등록했어요 라는 버튼이 마이복서 153에 있고 얼굴등록부터 신규 가입까지 완료하게 하자」 → 19:03 「안내 문구로 가자」
--   → 12-12 00:52 「앱쪽만들어」 · 문서 87).
--
-- 흐름: 네이버 예약 확정 안내 문구의 myboxer153.com/naver → 앱 가입(선릉역점 · 결제 단계 없음 · 승인 대기)
--       → naver_claim_submit(예약자 이름 · 번호 · 산 수강권 · 결제한 날) → 대기 화면에서 출입문 얼굴 사진(broj_photo_submit)
--       → 데스크(관리자 · 선릉 지점장) naver_claims_admin 로 보고 네이버 예약과 맞춰 본 뒤 naver_claim_resolve
--          · match: 가입 승인(is_approved) + 수강권 끝나는 날(membership_end · _pass_period 와 같은 식)
--          · reject: 까닭을 남기고 손님이 고쳐 다시 보낸다
--       → 브로제이: 데스크가 이미 넣었으면 match 때 「넣었어요」(done) · 아니면 로봇이 naver_broj_pending → naver_broj_mark.
--         (로봇 예약 작업 지시문에 이 두 함수를 붙이는 건 대표님 확인 뒤 — 문서 82 지시문)
-- 네이버 예약 정보는 어디서도 받지 못한다(톡톡 웹훅에 예약 확정 카드가 안 옴 · 12/11 시험) → 맞춰 보기는 사람이 한다.
-- 고를 수 있는 상품: 켜진 수강권(membership) · 1일권(daypass) — 행사 상품 · 락카 · 운동복 · PT 는 뺀다.
--   1일권은 브로제이 상품 짝(broj_product_map)이 없어 로봇이 lines 없이 받는다 → 로봇은 desk 로 남긴다.
-- 표는 함수로만 쓴다 — 손님 · 관리자 모두 표를 직접 읽거나 쓰지 못한다.

-- 1) 표 ────────────────────────────────────────────────────────────────────
create table if not exists public.naver_pay_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  branch_name text not null,
  booker_name text not null check (char_length(booker_name) between 1 and 40),
  booker_phone text not null check (booker_phone ~ '^0\d{9,10}$'),
  product_id uuid references public.membership_products(id) on delete set null,
  product_name text not null,
  duration_days integer not null check (duration_days > 0),
  amount integer,
  paid_on date not null,
  booking_no text check (booking_no is null or char_length(booking_no) <= 40),
  status text not null default 'waiting' check (status in ('waiting', 'matched', 'rejected', 'cancelled')),
  reject_reason text check (reject_reason is null or char_length(reject_reason) <= 200),
  resolved_by uuid,
  resolved_at timestamptz,
  membership_start date,
  membership_end date,
  broj_status text check (broj_status is null or broj_status in ('done', 'skipped', 'desk', 'failed')),
  broj_note text,
  broj_customer text,
  broj_attempts integer not null default 0,
  broj_entered_at timestamptz,
  broj_entered_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- 한 사람에 확인 기다림은 한 줄
create unique index if not exists naver_pay_claims_one_waiting on public.naver_pay_claims (user_id) where status = 'waiting';
create index if not exists naver_pay_claims_status on public.naver_pay_claims (status, created_at desc);
alter table public.naver_pay_claims enable row level security;
revoke all on public.naver_pay_claims from anon, authenticated;
comment on table public.naver_pay_claims is '네이버 예약 결제 손님 — 앱 가입 뒤 「네이버로 결제했어요」 확인 요청 · 데스크가 맞춰 보고 승인 · 함수로만 (2026-12-12 · 문서 87)';

-- 2) 누가 보나 — 대표님 · 관리자 · 그 지점 지점장 ─────────────────────────────
create or replace function public._naver_staff_ok(_uid uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $fn$
  select _uid is not null and (
    public.has_role(_uid, 'super_admin'::app_role)
    or public.has_role(_uid, 'admin'::app_role)
    or (public.has_role(_uid, 'branch_manager'::app_role)
        and exists (select 1 from public.profiles p
                     where p.user_id = _uid and p.merged_into is null
                       and p.branch_name = (select s.branch_name from public.broj_entry_settings s where s.id = 1)))
  );
$fn$;
revoke all on function public._naver_staff_ok(uuid) from public, anon, authenticated;

-- 손님 화면 한 줄 모양
create or replace function public._naver_claim_json(c public.naver_pay_claims)
returns jsonb
language sql
stable
set search_path to 'public'
as $fn$
  select jsonb_build_object(
    'id', c.id,
    'status', c.status,
    'booker_name', c.booker_name,
    'booker_phone', c.booker_phone,
    'product_id', c.product_id,
    'product_name', c.product_name,
    'duration_days', c.duration_days,
    'paid_on', c.paid_on,
    'booking_no', c.booking_no,
    'reject_reason', c.reject_reason,
    'membership_start', c.membership_start,
    'membership_end', c.membership_end,
    'created_at', c.created_at
  );
$fn$;
revoke all on function public._naver_claim_json(public.naver_pay_claims) from public, anon, authenticated;

-- 3) 손님 — 보내기 · 내 것 보기 · 거두기 ─────────────────────────────────────
-- 기다리는 줄이 있으면 고쳐 쓴다(다시 보내기) · 하루 다섯 번까지
create or replace function public.naver_claim_submit(
  p_booker_name text, p_booker_phone text, p_product_id uuid, p_paid_on date, p_booking_no text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $fn$
declare
  v_uid uuid := auth.uid();
  v_branch text;
  v_naver_branch text;
  v_prod record;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_name text := left(btrim(coalesce(p_booker_name, '')), 40);
  v_phone text := regexp_replace(coalesce(p_booker_phone, ''), '\D', '', 'g');
  v_no text := nullif(left(btrim(coalesce(p_booking_no, '')), 40), '');
  v_row public.naver_pay_claims%rowtype;
  v_n integer;
begin
  if v_uid is null then
    raise exception 'LOGIN_REQUIRED';
  end if;
  select s.branch_name into v_naver_branch from public.broj_entry_settings s where s.id = 1;
  select p.branch_name into v_branch from public.profiles p where p.user_id = v_uid and p.merged_into is null limit 1;
  if v_branch is null or v_branch is distinct from coalesce(v_naver_branch, '153복싱짐 선릉역점') then
    raise exception 'NOT_NAVER_BRANCH';
  end if;
  if v_name = '' or v_phone !~ '^0\d{9,10}$' then
    raise exception 'BAD_BOOKER';
  end if;
  if p_paid_on is null or p_paid_on > v_today or p_paid_on < v_today - 60 then
    raise exception 'BAD_DATE';
  end if;
  select mp.id, mp.name, mp.duration_days, mp.price into v_prod
    from public.membership_products mp
   where mp.id = p_product_id
     and mp.is_active
     and coalesce(mp.duration_days, 0) > 0
     and coalesce(mp.category, 'membership') in ('membership', 'daypass')
     and mp.promo is null
     and (mp.branch_name is null or mp.branch_name = v_branch);
  if not found then
    raise exception 'BAD_PRODUCT';
  end if;
  select count(*) into v_n from public.naver_pay_claims c
   where c.user_id = v_uid and c.updated_at > now() - interval '1 day';
  if v_n >= 5 then
    raise exception 'TOO_MANY';
  end if;

  update public.naver_pay_claims c
     set booker_name = v_name, booker_phone = v_phone, product_id = v_prod.id, product_name = v_prod.name,
         duration_days = v_prod.duration_days, amount = v_prod.price, paid_on = p_paid_on, booking_no = v_no,
         updated_at = now()
   where c.user_id = v_uid and c.status = 'waiting'
  returning * into v_row;
  if not found then
    insert into public.naver_pay_claims
      (user_id, branch_name, booker_name, booker_phone, product_id, product_name, duration_days, amount, paid_on, booking_no)
    values
      (v_uid, v_branch, v_name, v_phone, v_prod.id, v_prod.name, v_prod.duration_days, v_prod.price, p_paid_on, v_no)
    returning * into v_row;
  end if;
  return public._naver_claim_json(v_row);
end;
$fn$;
revoke all on function public.naver_claim_submit(text, text, uuid, date, text) from public, anon;
grant execute on function public.naver_claim_submit(text, text, uuid, date, text) to authenticated;

-- 내 가장 최근 줄(거둔 줄은 빼고) · 없으면 null
create or replace function public.my_naver_claim()
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $fn$
  select public._naver_claim_json(c)
    from public.naver_pay_claims c
   where c.user_id = auth.uid() and c.status <> 'cancelled'
   order by c.created_at desc
   limit 1;
$fn$;
revoke all on function public.my_naver_claim() from public, anon;
grant execute on function public.my_naver_claim() to authenticated;

create or replace function public.naver_claim_cancel()
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $fn$
declare
  v_n integer;
begin
  if auth.uid() is null then
    raise exception 'LOGIN_REQUIRED';
  end if;
  update public.naver_pay_claims set status = 'cancelled', updated_at = now()
   where user_id = auth.uid() and status = 'waiting';
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', v_n > 0);
end;
$fn$;
revoke all on function public.naver_claim_cancel() from public, anon;
grant execute on function public.naver_claim_cancel() to authenticated;

-- 4) 데스크 — 목록 · 맞아요 / 아니에요 ──────────────────────────────────────
-- 기다림 전부 + 최근 30일 확인 · 거절(브로제이 확인용)
create or replace function public.naver_claims_admin()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
begin
  if not public._naver_staff_ok(auth.uid()) then
    raise exception 'FORBIDDEN';
  end if;
  return coalesce((
    select jsonb_agg(public._naver_claim_json(c) || jsonb_build_object(
             'user_id', c.user_id,
             'member_name', p.name,
             'member_nickname', p.nickname,
             'member_phone', p.phone_number,
             'approved', coalesce(p.is_approved, false),
             'broj_status', c.broj_status,
             'broj_note', c.broj_note
           ) order by (c.status = 'waiting') desc, c.created_at desc)
      from public.naver_pay_claims c
      left join lateral (
        select pp.name, pp.nickname, pp.phone_number, pp.is_approved
          from public.profiles pp where pp.user_id = c.user_id order by (pp.merged_into is null) desc limit 1
      ) p on true
     where c.status = 'waiting'
        or (c.status in ('matched', 'rejected') and c.resolved_at > now() - interval '30 days')
  ), '[]'::jsonb);
end;
$fn$;
revoke all on function public.naver_claims_admin() from public, anon;
grant execute on function public.naver_claims_admin() to authenticated;

-- p_action: match | reject
-- match — p_start(첫 운동일 · 없으면 오늘) · p_product_id(손님이 잘못 골랐으면 바꿔서) · p_broj_done(데스크가 브로제이에 이미 넣음)
create or replace function public.naver_claim_resolve(
  p_id uuid, p_action text, p_start date default null, p_product_id uuid default null,
  p_reason text default null, p_broj_done boolean default false
)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $fn$
declare
  v_uid uuid := auth.uid();
  v_c public.naver_pay_claims%rowtype;
  v_prod record;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_cur date;
  v_months integer;
  v_start date;
  v_end date;
begin
  if not public._naver_staff_ok(v_uid) then
    raise exception 'FORBIDDEN';
  end if;
  select * into v_c from public.naver_pay_claims where id = p_id for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if v_c.status <> 'waiting' then
    raise exception 'NOT_WAITING';
  end if;

  if p_action = 'reject' then
    update public.naver_pay_claims
       set status = 'rejected',
           reject_reason = nullif(left(btrim(coalesce(p_reason, '')), 200), ''),
           resolved_by = v_uid, resolved_at = now(), updated_at = now()
     where id = p_id;
    return jsonb_build_object('ok', true, 'status', 'rejected');
  end if;
  if p_action is distinct from 'match' then
    raise exception 'BAD_ACTION';
  end if;

  if p_product_id is not null and p_product_id is distinct from v_c.product_id then
    select mp.id, mp.name, mp.duration_days, mp.price into v_prod
      from public.membership_products mp
     where mp.id = p_product_id and coalesce(mp.duration_days, 0) > 0
       and coalesce(mp.category, 'membership') in ('membership', 'daypass');
    if not found then
      raise exception 'BAD_PRODUCT';
    end if;
    v_c.product_id := v_prod.id;
    v_c.product_name := v_prod.name;
    v_c.duration_days := v_prod.duration_days;
    v_c.amount := v_prod.price;
  end if;
  if p_start is not null and (p_start < v_today - 60 or p_start > v_today + 60) then
    raise exception 'BAD_DATE';
  end if;

  -- 수강권 기간 — 앱 결제(apply_payment_order)와 같은 식: 지금 수강권이 남아 있으면 그 다음 날부터 이어서
  select p.membership_end into v_cur from public.profiles p
   where p.user_id = v_c.user_id and p.merged_into is null limit 1;
  v_months := greatest(round(v_c.duration_days / 30.0)::integer, 0);
  select pp.start_on, pp.end_on into v_start, v_end
    from public._pass_period(v_cur, least(coalesce(p_start, v_today), v_today), p_start, v_months, v_c.duration_days) pp;

  update public.naver_pay_claims
     set status = 'matched',
         product_id = v_c.product_id, product_name = v_c.product_name,
         duration_days = v_c.duration_days, amount = v_c.amount,
         membership_start = v_start, membership_end = v_end,
         resolved_by = v_uid, resolved_at = now(),
         broj_status = case when p_broj_done then 'done' else null end,
         broj_note = case when p_broj_done then '데스크가 브로제이에 넣음' else null end,
         broj_entered_at = case when p_broj_done then now() else null end,
         broj_entered_by = case when p_broj_done then '데스크' else null end,
         updated_at = now()
   where id = p_id;

  update public.profiles
     set is_approved = true,
         membership_end = greatest(coalesce(membership_end, v_end), v_end)
   where user_id = v_c.user_id and merged_into is null;

  return jsonb_build_object('ok', true, 'status', 'matched', 'membership_start', v_start, 'membership_end', v_end);
end;
$fn$;
revoke all on function public.naver_claim_resolve(uuid, text, date, uuid, text, boolean) from public, anon;
grant execute on function public.naver_claim_resolve(uuid, text, date, uuid, text, boolean) to authenticated;

-- 5) 로봇 — 브로제이에 넣을 줄 · 결과 적기 (열쇠 broj_photo_export_key · 진흥회 kwsa_broj_* 와 같은 모양) ──
create or replace function public.naver_broj_pending(p_key text)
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
  if not found or not s.enabled then
    return jsonb_build_object('enabled', false, 'rows', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'enabled', true,
    'branch', s.branch_name,
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id,
               'phone', p.phone_number,
               'name', p.name,
               'gender', p.gender,
               'birth', p.birth_date,
               'booker_name', c.booker_name,
               'booker_phone', c.booker_phone,
               'start', c.membership_start,
               'end', c.membership_end,
               'app_product', c.product_name,
               'lines', m.lines,
               'amount', c.amount,
               'method', '네이버페이',
               'memo', '네이버 예약 결제 · 마이복서153 데스크 확인 ' || to_char(c.resolved_at at time zone 'Asia/Seoul', 'MM/DD')
                       || coalesce(' · 예약번호 ' || c.booking_no, ''),
               'attempts', c.broj_attempts,
               'last_note', c.broj_note
             ) order by c.resolved_at)
        from public.naver_pay_claims c
        left join lateral (
          select pp.phone_number, pp.name, pp.gender, pp.birth_date
            from public.profiles pp where pp.user_id = c.user_id order by (pp.merged_into is null) desc limit 1
        ) p on true
        left join public.broj_product_map m on m.app_key = 'membership:' || c.product_name
       where c.status = 'matched'
         and c.branch_name = s.branch_name
         and (c.broj_status is null or (c.broj_status = 'failed' and c.broj_attempts < 3))
    ), '[]'::jsonb)
  );
end;
$fn$;
revoke all on function public.naver_broj_pending(text) from public, anon, authenticated;

create or replace function public.naver_broj_mark(
  p_key text, p_id uuid, p_status text, p_note text default null, p_customer text default null, p_by text default null
)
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
  if p_status is null or p_status not in ('done', 'skipped', 'desk', 'failed') then
    raise exception 'BAD_STATUS';
  end if;
  update public.naver_pay_claims
     set broj_status = p_status,
         broj_note = left(nullif(btrim(coalesce(p_note, '')), ''), 1000),
         broj_customer = coalesce(left(nullif(btrim(coalesce(p_customer, '')), ''), 80), broj_customer),
         broj_attempts = broj_attempts + case when p_status = 'failed' then 1 else 0 end,
         broj_entered_at = case when p_status in ('done', 'skipped') then now() else broj_entered_at end,
         broj_entered_by = left(coalesce(nullif(btrim(coalesce(p_by, '')), ''), '클로드·예약'), 60),
         updated_at = now()
   where id = p_id
     and status = 'matched'
     and coalesce(broj_status, '') not in ('done', 'skipped');
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', v_n = 1);
end;
$fn$;
revoke all on function public.naver_broj_mark(text, uuid, text, text, text, text) from public, anon, authenticated;

-- 데스크가 브로제이를 손으로 끝냈을 때(로봇이 desk · failed 로 남긴 줄)
create or replace function public.naver_claim_broj_done(p_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $fn$
declare
  v_n integer;
begin
  if not public._naver_staff_ok(auth.uid()) then
    raise exception 'FORBIDDEN';
  end if;
  update public.naver_pay_claims
     set broj_status = 'done', broj_note = '데스크가 브로제이에 넣음', broj_entered_at = now(), broj_entered_by = '데스크', updated_at = now()
   where id = p_id and status = 'matched' and coalesce(broj_status, '') not in ('done', 'skipped');
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', v_n = 1);
end;
$fn$;
revoke all on function public.naver_claim_broj_done(uuid) from public, anon;
grant execute on function public.naver_claim_broj_done(uuid) to authenticated;

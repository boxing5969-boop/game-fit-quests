-- 대회 참가비 받는 곳 — 선릉역점 계좌 이체 (2026-12-08 대표님 「돈은 153복싱짐 선릉역점 계좌번호로 받자」 · 작업판 myboxer:events-nokonowin)
--
-- 계좌번호 · 받는 분은 저장소(공개)에 쓰지 않는다 → event_entry_events 새 칸에 두고,
-- 대표님 · 관리자가 운영진 화면(/events/nokonowin?admin=1)에서 직접 넣는다(코드 · 마이그레이션에는 값 없음).
-- 계좌는 신청을 마친 사람에게만 — 신청 번호와 휴대폰 번호가 같이 맞을 때 돌려준다.
-- event_entry_info · event_entry_apply · 운영진 함수는 그대로(계좌가 대회 정보에 섞여 나가지 않는다).
--
-- 새 칸 5 · 새 함수 3
--   event_entry_pay_info(slug, 신청 번호, 휴대폰)   anon · 회원  신청 끝 화면이 받을 계좌를 읽는다
--   event_entry_pay_get(slug)                       운영진       지금 계좌 보기(대표님 · 관리자만 고칠 수 있음 표시)
--   event_entry_pay_set(slug, 은행, 계좌, 받는 분)  대표님 · 관리자   계좌 넣기 · 바꾸기 · 셋 다 비우면 지우기

alter table public.event_entry_events
  add column if not exists pay_bank       text check (pay_bank is null or char_length(pay_bank) between 1 and 20),
  add column if not exists pay_account    text check (pay_account is null or pay_account ~ '^[0-9][0-9-]{4,28}[0-9]$'),
  add column if not exists pay_holder     text check (pay_holder is null or char_length(pay_holder) between 1 and 30),
  add column if not exists pay_updated_at timestamptz,
  add column if not exists pay_updated_by uuid;

-- 계좌 → 화면용 (없으면 null)
create or replace function public._event_pay_json(ev public.event_entry_events)
returns jsonb
language sql
immutable
set search_path to 'public', 'pg_temp'
as $function$
  select case when ev.pay_account is null then null
         else jsonb_build_object('bank', ev.pay_bank, 'account', ev.pay_account, 'holder', ev.pay_holder) end
$function$;

-- ── 신청한 사람 (anon · 회원) ─────────────────────────────────

create or replace function public.event_entry_pay_info(p_slug text, p_entry_no text, p_phone text)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  ev      public.event_entry_events;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_row   public.event_entries;
begin
  select * into ev from public.event_entry_events where slug = p_slug;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  select * into v_row from public.event_entries
   where event = ev.slug and entry_no = btrim(coalesce(p_entry_no, '')) and phone = v_phone and status <> 'canceled'
   limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  return jsonb_build_object(
    'ok', true,
    'entry_no', v_row.entry_no,
    'status', v_row.status,
    'member_fee', ev.member_fee,
    'pay', public._event_pay_json(ev));
end $function$;

-- ── 운영진 ────────────────────────────────────────────────

create or replace function public.event_entry_pay_get(p_slug text)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_scope text := public._goods_staff_scope();   -- 운영진이 아니면 여기서 '운영진만 볼 수 있어요'
  ev      public.event_entry_events;
begin
  select * into ev from public.event_entry_events where slug = p_slug;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  return jsonb_build_object(
    'ok', true,
    'can_edit', v_scope = '*',
    'pay', public._event_pay_json(ev),
    'updated_at', ev.pay_updated_at);
end $function$;

create or replace function public.event_entry_pay_set(p_slug text, p_bank text, p_account text, p_holder text)
returns jsonb
language plpgsql
volatile security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_scope   text := public._goods_staff_scope();
  v_bank    text := nullif(btrim(coalesce(p_bank, '')), '');
  v_account text := nullif(regexp_replace(btrim(coalesce(p_account, '')), '\s+', '', 'g'), '');
  v_holder  text := nullif(btrim(coalesce(p_holder, '')), '');
  v_digits  integer;
  ev        public.event_entry_events;
begin
  if v_scope <> '*' then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  select * into ev from public.event_entry_events where slug = p_slug for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;

  -- 셋 다 비우면 지우기 · 하나라도 비면 다시
  if v_bank is not null or v_account is not null or v_holder is not null then
    v_digits := char_length(regexp_replace(coalesce(v_account, ''), '[^0-9]', '', 'g'));
    if v_bank is null or v_holder is null or v_account is null then
      return jsonb_build_object('ok', false, 'code', 'NEED_ALL');
    end if;
    if char_length(v_bank) > 20 or char_length(v_holder) > 30
       or v_account !~ '^[0-9][0-9-]{4,28}[0-9]$' or v_digits not between 6 and 20 then
      return jsonb_build_object('ok', false, 'code', 'BAD_PAY');
    end if;
  end if;

  update public.event_entry_events set
    pay_bank = v_bank, pay_account = v_account, pay_holder = v_holder,
    pay_updated_at = now(), pay_updated_by = auth.uid(), updated_at = now()
  where slug = ev.slug
  returning * into ev;

  return jsonb_build_object(
    'ok', true,
    'can_edit', true,
    'pay', public._event_pay_json(ev),
    'updated_at', ev.pay_updated_at);
end $function$;

revoke all on function public._event_pay_json(public.event_entry_events) from public, anon, authenticated;
revoke all on function public.event_entry_pay_info(text, text, text) from public;
revoke all on function public.event_entry_pay_get(text) from public, anon;
revoke all on function public.event_entry_pay_set(text, text, text, text) from public, anon;
grant execute on function public.event_entry_pay_info(text, text, text) to anon, authenticated;
grant execute on function public.event_entry_pay_get(text) to authenticated;
grant execute on function public.event_entry_pay_set(text, text, text, text) to authenticated;

-- 진흥회 3개월 등록도 브로제이 자동 입력 로봇에 (2026-12-08 10:45 대표님 「붙히자」 — 「원하시면 이 등록도 브로제이 자동 입력 로봇에 붙일 수 있어요」에)
-- 문서 80 · 82. 예약 작업 「브로제이 자동 입력 (선릉)」(07~23시 :12 · 대표님 PC 크롬)이 kwsa_broj_pending 으로 받아
--   브로제이 고객 등록(없으면 · 약관은 [필수] 두 줄만 — 대표님 12/07 승인 방식) + 현장판매
--   「153복싱짐 프리미엄 무제한 3개월 수강권」 정가 540,000 − 할인 378,000 = 162,000 · 계좌이체 (12/07 대표님이 넣은 첫 5명과 같은 모양)
--   → kwsa_broj_mark 로 적는다. 그 뒤 브로제이 → 153OS(밤 0:05) → 앱 빈 계정(30분) → 가입 링크 문자(kwsa-roster 자동 · 8~21시).
-- 브로제이 신규 등록에 성별이 꼭 있어야 해서 명단에 성별 · 생년월일(선택) 칸을 더한다.

alter table public.promo_roster
  add column if not exists gender text check (gender is null or gender in ('남성', '여성')),
  add column if not exists birth_date date,
  add column if not exists broj_status text check (broj_status is null or broj_status in ('done', 'skipped', 'desk', 'failed')),
  add column if not exists broj_note text,
  add column if not exists broj_customer text,
  add column if not exists broj_attempts integer not null default 0,
  add column if not exists broj_entered_at timestamptz,
  add column if not exists broj_entered_by text;

-- 12/07 대표님이 브로제이에 직접 넣은 첫 명단
update public.promo_roster
   set broj_status = 'done',
       broj_note = '대표님이 브로제이에 직접 넣음(12/07 · 프리미엄 무제한 3개월 · 162,000 · 계좌이체)',
       broj_entered_at = timestamptz '2026-12-07 19:00:00+09',
       broj_entered_by = '대표님'
 where campaign_key = 'kwsa_2026'
   and broj_status is null
   and created_at < timestamptz '2026-12-08 00:00:00+09';

-- 상품 짝(브로제이 상품 이름 · 정가 · 실제 금액 · 결제수단) — 바꾸려면 이 줄만 고친다
insert into public.broj_product_map (app_key, lines, note) values (
  'kwsa:3m',
  '[{"type":"수강권","product":"153복싱짐 프리미엄 무제한 3개월 수강권","price":540000,"months":3,"amount":162000,"method":"계좌이체"}]'::jsonb,
  '생활건강체육진흥회 3개월(12/07 대표님 입력과 같은 모양) — 정가 540,000 − 할인 378,000 = 162,000 · 계좌이체'
)
on conflict (app_key) do update set lines = excluded.lines, note = excluded.note, updated_at = now();

-- 로봇이 넣을 진흥회 명단 — 열쇠(broj_photo_export_key)가 맞을 때만
create or replace function public.kwsa_broj_pending(p_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
declare
  s public.broj_entry_settings%rowtype;
  v_line jsonb;
  v_price integer;
  v_amount integer;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  select * into s from public.broj_entry_settings where id = 1;
  if not found or not s.enabled then
    return jsonb_build_object('enabled', false, 'rows', '[]'::jsonb);
  end if;
  select m.lines -> 0 into v_line from public.broj_product_map m where m.app_key = 'kwsa:3m';
  if v_line is null then
    return jsonb_build_object('enabled', false, 'rows', '[]'::jsonb, 'error', 'kwsa:3m 상품 짝 없음');
  end if;
  v_price := (v_line ->> 'price')::integer;
  v_amount := (v_line ->> 'amount')::integer;
  return jsonb_build_object(
    'enabled', true,
    'branch', s.branch_name,
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
               'phone', r.phone,
               'name', r.name,
               'gender', r.gender,
               'birth', r.birth_date,
               'start', r.start_date,
               'end', (r.start_date + interval '3 months' - interval '1 day')::date,
               'product', v_line ->> 'product',
               'list_price', v_price,
               'discount', v_price - v_amount,
               'amount', v_amount,
               'method', coalesce(v_line ->> 'method', '계좌이체'),
               'memo', '생활건강체육진흥회 3개월(진흥회 결제 · 계좌이체) · 마이복서153 진흥회 명단 '
                       || to_char(r.created_at at time zone 'Asia/Seoul', 'MM/DD'),
               'customer_note', '생활건강체육진흥회 3개월 · 마이복서153 진흥회 명단',
               'attempts', r.broj_attempts,
               'last_note', r.broj_note
             ) order by r.created_at)
        from public.promo_roster r
        join public.promo_campaigns c on c.key = r.campaign_key
       where r.campaign_key = 'kwsa_2026'
         and c.is_active
         and (r.broj_status is null or (r.broj_status = 'failed' and r.broj_attempts < 3))
         -- 브로제이 수강권이 이미 프로그램 기간을 덮는 사람(→ 153OS → 앱)은 빼기
         and not exists (select 1 from public.profiles p
                          where p.phone_number = r.phone
                            and p.merged_into is null
                            and p.membership_end >= (r.start_date + interval '2 months')::date)
    ), '[]'::jsonb)
  );
end;
$fn$;
revoke all on function public.kwsa_broj_pending(text) from public, anon, authenticated;

-- 로봇 기록 — done · skipped(이미 있음) · desk(데스크 확인) · failed(3번까지 다음 회차) · 이미 done/skipped 면 그대로
create or replace function public.kwsa_broj_mark(
  p_key text, p_phone text, p_status text, p_note text default null, p_customer text default null, p_by text default null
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
  update public.promo_roster
     set broj_status = p_status,
         broj_note = left(nullif(btrim(coalesce(p_note, '')), ''), 1000),
         broj_customer = coalesce(left(nullif(btrim(coalesce(p_customer, '')), ''), 80), broj_customer),
         broj_attempts = broj_attempts + case when p_status = 'failed' then 1 else 0 end,
         broj_entered_at = case when p_status in ('done', 'skipped') then now() else broj_entered_at end,
         broj_entered_by = left(coalesce(nullif(btrim(coalesce(p_by, '')), ''), '클로드·예약'), 60),
         updated_at = now()
   where campaign_key = 'kwsa_2026'
     and phone = regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')
     and coalesce(broj_status, '') not in ('done', 'skipped');
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', v_n = 1);
end;
$fn$;
revoke all on function public.kwsa_broj_mark(text, text, text, text, text, text) from public, anon, authenticated;

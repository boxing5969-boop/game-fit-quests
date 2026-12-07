-- NO KO NO WIN 전국 생활체육 복싱 대회 · 153복싱짐 전 지점 단체 참가 신청
--   (2026-12-07 대표님 「이대회 153복싱짐 전지점 참가하려고하는데 참가신청 받자」 → 신청 링크 · 로그인 없이 ·
--    참가비 10만원 = 대회 참가비(12월 9일까지 5만원 · 그 뒤 6만원) + 대회 참가 비용, 대회 끝나고 남으면 돌려줌 · 코치 세컨 동행)
--
-- 새 표 2 · 새 함수 4 · 새 번호표 1 (기존 표 · 함수는 손대지 않는다).
--   event_entry_events  대회 한 줄 — 날짜 · 장소 · 회원 참가비 · 1차 마감 · 최종 마감 · 받는 지점 · 부문/체급(요강 그대로).
--                       값만 바꾸면 페이지를 다시 올리지 않아도 된다(마감 연장 · 지점 추가).
--   event_entries       신청 한 줄 — 누가 · 어느 지점 · 성별 · 생년월일 · 부문 · 몸무게 · 희망 체급 · 경력 · 자격 확인 · 동의 ·
--                       보호자(미성년) · 차수(1차/2차) · 상태 applied(신청) → paid(지점 결제 확인) / canceled.
--
-- 표는 anon · authenticated 모두 막고 함수로만 읽고 쓴다.
--   event_entry_info(slug)                       anon · 회원  신청 페이지(public/events/nokonowin)가 대회 정보 · 지점 · 부문을 읽는다
--   event_entry_apply(…)                         anon · 회원  신청. 같은 대회 · 같은 번호 · 같은 이름이면 결제 전까지 고쳐 저장
--   event_entry_admin_list(slug, 지점)           운영진       대표님 · 관리자 = 전 지점, 지점장 · 코치 = 자기 지점 (범위는 굿즈와 같은 _goods_staff_scope)
--   event_entry_admin_update(id, 상태, 메모)     운영진       결제 확인 · 결제 취소 · 신청 취소 · 되살리기 · 메모

create table if not exists public.event_entry_events (
  slug          text primary key check (slug ~ '^[a-z0-9-]{3,40}$'),
  title         text not null,
  event_date    date not null,
  venue         text not null,
  member_fee    integer not null check (member_fee between 0 and 1000000),
  round1_until  timestamptz,
  opens_at      timestamptz not null default now(),
  closes_at     timestamptz not null,
  is_open       boolean not null default true,
  branches      text[] not null,
  divisions     jsonb not null,               -- [{"key":"adult2030","label":"일반부 20·30대","gender":"m","classes":["-55",…]}, …]
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create sequence if not exists public.event_entry_no_seq;

create table if not exists public.event_entries (
  id             uuid primary key default gen_random_uuid(),
  entry_no       text not null unique,
  event          text not null references public.event_entry_events(slug) on delete restrict,
  user_id        uuid,
  name           text not null check (char_length(name) between 1 and 30),
  phone          text not null check (phone ~ '^01[016789][0-9]{7,8}$'),
  branch_name    text not null,
  gender         text not null check (gender in ('m', 'f')),
  birth_date     date not null,
  division       text not null,
  weight_kg      numeric(5,1) not null check (weight_kg between 15 and 200),
  wish_class     text check (wish_class is null or char_length(wish_class) <= 10),
  boxing_months  integer not null check (boxing_months between 0 and 600),
  eligibility    jsonb not null,
  guardian_name  text check (guardian_name is null or char_length(guardian_name) between 1 and 30),
  guardian_phone text check (guardian_phone is null or guardian_phone ~ '^01[016789][0-9]{7,8}$'),
  agreements     jsonb not null,
  round          smallint not null check (round in (1, 2)),
  status         text not null default 'applied' check (status in ('applied', 'paid', 'canceled')),
  paid_at        timestamptz,
  paid_by        uuid,
  canceled_at    timestamptz,
  canceled_by    uuid,
  staff_memo     text check (staff_memo is null or char_length(staff_memo) <= 300),
  source         text not null default 'link' check (source in ('link', 'app')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create unique index if not exists event_entries_one_live
  on public.event_entries (event, phone, name) where status <> 'canceled';
create index if not exists event_entries_event_branch
  on public.event_entries (event, branch_name, created_at desc);

alter table public.event_entry_events enable row level security;
alter table public.event_entries enable row level security;
revoke all on table public.event_entry_events from anon, authenticated;
revoke all on table public.event_entries from anon, authenticated;
revoke all on sequence public.event_entry_no_seq from anon, authenticated;

-- ── 대회 정보 (anon · 회원) ─────────────────────────────────

create or replace function public.event_entry_info(p_slug text)
returns jsonb
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
  select case when e.slug is null then jsonb_build_object('ok', false, 'code', 'NOT_FOUND')
  else jsonb_build_object(
    'ok', true,
    'slug', e.slug,
    'title', e.title,
    'event_date', e.event_date,
    'venue', e.venue,
    'member_fee', e.member_fee,
    'round1_until', e.round1_until,
    'opens_at', e.opens_at,
    'closes_at', e.closes_at,
    'open', e.is_open and now() >= e.opens_at and now() < e.closes_at,
    'round', case when e.round1_until is not null and now() <= e.round1_until then 1 else 2 end,
    'branches', to_jsonb(e.branches),
    'divisions', e.divisions)
  end
  from (select 1) one
  left join public.event_entry_events e on e.slug = p_slug
$function$;

-- 신청 한 줄 → 화면용 (운영진이면 전화 · 보호자 · 메모까지)
create or replace function public._event_entry_json(e public.event_entries, p_staff boolean)
returns jsonb
language sql
immutable
set search_path to 'public', 'pg_temp'
as $function$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', e.id,
    'entry_no', e.entry_no,
    'name', e.name,
    'phone', case when p_staff then e.phone
                  else left(e.phone, 3) || '-****-' || right(e.phone, 4) end,
    'branch', e.branch_name,
    'gender', e.gender,
    'birth_date', case when p_staff then e.birth_date end,
    'division', e.division,
    'weight_kg', e.weight_kg,
    'wish_class', e.wish_class,
    'boxing_months', e.boxing_months,
    'guardian_name', case when p_staff then e.guardian_name end,
    'guardian_phone', case when p_staff then e.guardian_phone end,
    'round', e.round,
    'status', e.status,
    'paid_at', e.paid_at,
    'canceled_at', e.canceled_at,
    'staff_memo', case when p_staff then e.staff_memo end,
    'created_at', e.created_at,
    'updated_at', e.updated_at))
$function$;

-- ── 신청 (anon · 회원) ──────────────────────────────────────

create or replace function public.event_entry_apply(
  p_slug           text,
  p_name           text,
  p_phone          text,
  p_branch         text,
  p_gender         text,
  p_birth_date     date,
  p_division       text,
  p_weight_kg      numeric,
  p_wish_class     text,
  p_boxing_months  integer,
  p_eligibility    jsonb,
  p_guardian_name  text,
  p_guardian_phone text,
  p_agreements     jsonb,
  p_source         text default 'link'
)
returns jsonb
language plpgsql
volatile security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_uid    uuid := auth.uid();
  ev       public.event_entry_events;
  v_name   text := btrim(coalesce(p_name, ''));
  v_phone  text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_gphone text := nullif(regexp_replace(coalesce(p_guardian_phone, ''), '[^0-9]', '', 'g'), '');
  v_gname  text := nullif(btrim(coalesce(p_guardian_name, '')), '');
  v_wish   text := nullif(btrim(coalesce(p_wish_class, '')), '');
  v_div    jsonb;
  v_minor  boolean;
  v_round  smallint;
  v_tries  integer;
  v_old    public.event_entries;
  v_row    public.event_entries;
  v_agree  jsonb;
begin
  select * into ev from public.event_entry_events where slug = p_slug;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  if not ev.is_open or now() < ev.opens_at or now() >= ev.closes_at then
    return jsonb_build_object('ok', false, 'code', 'CLOSED');
  end if;

  -- 값 확인 (화면도 같은 확인을 하지만 서버가 정본)
  if char_length(v_name) not between 1 and 30 then
    return jsonb_build_object('ok', false, 'code', 'BAD_NAME');
  end if;
  if v_phone !~ '^01[016789][0-9]{7,8}$' then
    return jsonb_build_object('ok', false, 'code', 'BAD_PHONE');
  end if;
  if p_branch is null or not (p_branch = any (ev.branches)) then
    return jsonb_build_object('ok', false, 'code', 'BAD_BRANCH');
  end if;
  if p_gender not in ('m', 'f') then
    return jsonb_build_object('ok', false, 'code', 'BAD_GENDER');
  end if;
  if p_birth_date is null or p_birth_date < date '1940-01-01' or p_birth_date > ev.event_date - interval '6 years' then
    return jsonb_build_object('ok', false, 'code', 'BAD_BIRTH');
  end if;
  select d into v_div from jsonb_array_elements(ev.divisions) d where d->>'key' = p_division limit 1;
  if v_div is null then
    return jsonb_build_object('ok', false, 'code', 'BAD_DIVISION');
  end if;
  if coalesce(v_div->>'gender', p_gender) <> p_gender then
    return jsonb_build_object('ok', false, 'code', 'DIVISION_GENDER');
  end if;
  if p_weight_kg is null or p_weight_kg < 15 or p_weight_kg > 200 then
    return jsonb_build_object('ok', false, 'code', 'BAD_WEIGHT');
  end if;
  if v_wish is not null and not ((v_div->'classes') ? v_wish) then
    return jsonb_build_object('ok', false, 'code', 'BAD_CLASS');
  end if;
  if p_boxing_months is null or p_boxing_months < 0 or p_boxing_months > 600 then
    return jsonb_build_object('ok', false, 'code', 'BAD_MONTHS');
  end if;

  -- 참가 자격(요강 제외 대상) — 넷 다 확인해야 신청된다
  if coalesce((p_eligibility->>'no_pro')::boolean, false) is not true
     or coalesce((p_eligibility->>'no_amateur')::boolean, false) is not true
     or coalesce((p_eligibility->>'no_mma')::boolean, false) is not true
     or coalesce((p_eligibility->>'healthy')::boolean, false) is not true then
    return jsonb_build_object('ok', false, 'code', 'NOT_ELIGIBLE');
  end if;

  -- 동의 — 안전 안내 · 개인정보 수집 · 대회 측 제공은 모두 필수
  if coalesce((p_agreements->>'safety')::boolean, false) is not true
     or coalesce((p_agreements->>'privacy')::boolean, false) is not true
     or coalesce((p_agreements->>'third_party')::boolean, false) is not true then
    return jsonb_build_object('ok', false, 'code', 'NEED_AGREE');
  end if;

  -- 대회 날 기준 만 19세 미만 = 보호자 이름 · 번호 · 보호자 동의 필수
  v_minor := p_birth_date > (ev.event_date - interval '19 years');
  if v_minor then
    if v_gname is null or char_length(v_gname) > 30 or v_gphone is null or v_gphone !~ '^01[016789][0-9]{7,8}$'
       or coalesce((p_agreements->>'guardian')::boolean, false) is not true then
      return jsonb_build_object('ok', false, 'code', 'NEED_GUARDIAN');
    end if;
  else
    v_gname := null;
    v_gphone := null;
  end if;

  -- 같은 번호로 너무 많이(한 대회 10번) 넣지 못하게
  select count(*) into v_tries from public.event_entries where event = ev.slug and phone = v_phone;
  select * into v_old from public.event_entries
   where event = ev.slug and phone = v_phone and name = v_name and status <> 'canceled'
   for update;
  if v_old.id is null and v_tries >= 10 then
    return jsonb_build_object('ok', false, 'code', 'TOO_MANY');
  end if;
  if v_old.id is not null and v_old.status = 'paid' then
    return jsonb_build_object('ok', false, 'code', 'ALREADY_PAID',
                              'entry', public._event_entry_json(v_old, false));
  end if;

  v_round := case when ev.round1_until is not null and now() <= ev.round1_until then 1 else 2 end;
  v_agree := jsonb_build_object(
    'safety', true, 'privacy', true, 'third_party', true,
    'guardian', case when v_minor then true end,
    'version', '2026-12-07', 'at', now());

  if v_old.id is not null then
    update public.event_entries set
      branch_name = p_branch, gender = p_gender, birth_date = p_birth_date, division = p_division,
      weight_kg = round(p_weight_kg, 1), wish_class = v_wish, boxing_months = p_boxing_months,
      eligibility = jsonb_build_object('no_pro', true, 'no_amateur', true, 'no_mma', true, 'healthy', true),
      guardian_name = v_gname, guardian_phone = v_gphone, agreements = v_agree,
      user_id = coalesce(v_uid, user_id), updated_at = now()
    where id = v_old.id
    returning * into v_row;
    return jsonb_build_object('ok', true, 'updated', true, 'member_fee', ev.member_fee,
                              'entry', public._event_entry_json(v_row, false));
  end if;

  insert into public.event_entries (
    entry_no, event, user_id, name, phone, branch_name, gender, birth_date, division, weight_kg, wish_class,
    boxing_months, eligibility, guardian_name, guardian_phone, agreements, round, source)
  values (
    'NK-' || lpad(nextval('public.event_entry_no_seq')::text, 4, '0'), ev.slug, v_uid, v_name, v_phone, p_branch,
    p_gender, p_birth_date, p_division, round(p_weight_kg, 1), v_wish, p_boxing_months,
    jsonb_build_object('no_pro', true, 'no_amateur', true, 'no_mma', true, 'healthy', true),
    v_gname, v_gphone, v_agree, v_round, case when p_source = 'app' then 'app' else 'link' end)
  returning * into v_row;

  return jsonb_build_object('ok', true, 'updated', false, 'member_fee', ev.member_fee,
                            'entry', public._event_entry_json(v_row, false));
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'RETRY');
end $function$;

-- ── 운영진 ────────────────────────────────────────────────

create or replace function public.event_entry_admin_list(p_slug text, p_branch text default null)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_scope   text := public._goods_staff_scope();
  v_filter  text;
  ev        public.event_entry_events;
  v_entries jsonb;
  v_counts  jsonb;
begin
  select * into ev from public.event_entry_events where slug = p_slug;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  v_filter := case when v_scope = '*' then nullif(btrim(coalesce(p_branch, '')), '') else v_scope end;
  select coalesce(jsonb_agg(public._event_entry_json(e, true) order by e.created_at), '[]'::jsonb)
    into v_entries
    from (select * from public.event_entries e
           where e.event = ev.slug and (v_filter is null or e.branch_name = v_filter)
           order by e.created_at
           limit 2000) e;
  select coalesce(jsonb_object_agg(b.branch_name, b.c), '{}'::jsonb)
    into v_counts
    from (select e.branch_name,
                 jsonb_build_object('applied', count(*) filter (where e.status = 'applied'),
                                    'paid', count(*) filter (where e.status = 'paid'),
                                    'canceled', count(*) filter (where e.status = 'canceled')) c
            from public.event_entries e
           where e.event = ev.slug and (v_filter is null or e.branch_name = v_filter)
           group by e.branch_name) b;
  return jsonb_build_object(
    'ok', true,
    'scope', jsonb_build_object('all', v_scope = '*', 'branch', case when v_scope = '*' then v_filter else v_scope end),
    'event', public.event_entry_info(p_slug),
    'counts', v_counts,
    'entries', v_entries);
end $function$;

create or replace function public.event_entry_admin_update(
  p_id     uuid,
  p_status text default null,
  p_memo   text default null
)
returns jsonb
language plpgsql
volatile security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_uid   uuid := auth.uid();
  v_scope text := public._goods_staff_scope();
  v_row   public.event_entries;
begin
  select * into v_row from public.event_entries where id = p_id for update;
  if not found or (v_scope <> '*' and v_row.branch_name <> v_scope) then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;

  if p_status is not null and p_status <> v_row.status then
    if p_status not in ('applied', 'paid', 'canceled') then
      return jsonb_build_object('ok', false, 'code', 'BAD_STATUS');
    end if;
    -- 취소한 신청을 되살릴 때 같은 이름 · 번호의 살아 있는 신청이 있으면 막는다
    if v_row.status = 'canceled' and exists (
         select 1 from public.event_entries x
          where x.event = v_row.event and x.phone = v_row.phone and x.name = v_row.name
            and x.status <> 'canceled' and x.id <> v_row.id) then
      return jsonb_build_object('ok', false, 'code', 'DUPLICATE_LIVE');
    end if;
    update public.event_entries set
      status      = p_status,
      paid_at     = case when p_status = 'paid' then now() when p_status = 'applied' then null else paid_at end,
      paid_by     = case when p_status = 'paid' then v_uid when p_status = 'applied' then null else paid_by end,
      canceled_at = case when p_status = 'canceled' then now() else null end,
      canceled_by = case when p_status = 'canceled' then v_uid else null end,
      updated_at  = now()
    where id = v_row.id
    returning * into v_row;
  end if;

  if p_memo is not null then
    update public.event_entries
       set staff_memo = nullif(left(btrim(p_memo), 300), ''), updated_at = now()
     where id = v_row.id
    returning * into v_row;
  end if;

  return jsonb_build_object('ok', true, 'entry', public._event_entry_json(v_row, true));
end $function$;

revoke all on function public.event_entry_info(text) from public;
revoke all on function public._event_entry_json(public.event_entries, boolean) from public, anon, authenticated;
revoke all on function public.event_entry_apply(text, text, text, text, text, date, text, numeric, text, integer, jsonb, text, text, jsonb, text) from public;
revoke all on function public.event_entry_admin_list(text, text) from public, anon;
revoke all on function public.event_entry_admin_update(uuid, text, text) from public, anon;
grant execute on function public.event_entry_info(text) to anon, authenticated;
grant execute on function public.event_entry_apply(text, text, text, text, text, date, text, numeric, text, integer, jsonb, text, text, jsonb, text) to anon, authenticated;
grant execute on function public.event_entry_admin_list(text, text) to authenticated;
grant execute on function public.event_entry_admin_update(uuid, text, text) to authenticated;

-- ── 첫 대회 ───────────────────────────────────────────────
-- 체급은 대회 요강(구글 문서) 그대로 · 여성부는 여자 회원만, 나머지 부문은 남자 회원만.
insert into public.event_entry_events (slug, title, event_date, venue, member_fee, round1_until, opens_at, closes_at, branches, divisions)
values (
  'nokonowin',
  'NO KO NO WIN 전국 생활체육 복싱 대회',
  date '2027-01-23',
  '서울과학기술대학교 체육관 (서울 노원구 공릉로 232)',
  100000,
  timestamptz '2026-12-09 22:00:00+09',
  now(),
  timestamptz '2027-01-03 23:59:59+09',
  array['153복싱짐 선릉역점', '153복싱짐 칠금점', '153복싱짐 잠실점', '153복싱짐 역삼점'],
  '[
    {"key":"elem","label":"초등부","gender":"m","classes":["-35","-40","-45","-50","-55","-60","-65","-70","+70"]},
    {"key":"middle","label":"중등부","gender":"m","classes":["-45","-50","-55","-60","-65","-70","-75","+80"]},
    {"key":"high","label":"고등부","gender":"m","classes":["-50","-55","-60","-65","-70","-75","-80","-85","+85"]},
    {"key":"adult2030","label":"일반부 20·30대","gender":"m","classes":["-55","-60","-65","-70","-75","-80","-85","-90","+90"]},
    {"key":"adult40","label":"일반부 40대","gender":"m","classes":["-55","-60","-65","-70","-75","-80","-85","-90","+90"]},
    {"key":"adult50","label":"일반부 50대","gender":"m","classes":["-55","-60","-65","-70","-75","-80","-85","-90","+90"]},
    {"key":"women_jr","label":"여성부 초·중등","gender":"f","classes":["-40","-45","-50","-55","-60","-65","-70","+70"]},
    {"key":"women_sr","label":"여성부 고·일반","gender":"f","classes":["-40","-45","-50","-55","-60","-65","-70","+70"]}
  ]'::jsonb
)
on conflict (slug) do nothing;

-- 🥊 대회 참가 신청 — 153복싱짐 한 팀 · 대회 측 신청서 칸 (2026-12-08 대표님 「우리 링크 통해서 전체 출전 명단 확보후 니가
--    한번에 신청할수있어??」 → 「그래 그렇게하자!! 회원님들이 최대한 대회에 많이 참가할수있도록 … 구조 만들자」 · 문서 81)
--   대회 측 구글폼(참가 신청서)에 있는데 우리가 안 받던 것: 주소(시 · 구) · 경력(주관식) · 동의(체급 변경 안내 · 건강 · 안전 3 ·
--   개인정보 3 · 자발적 참가). 회원이 우리 페이지에서 같은 내용에 직접 동의해야 153이 대신 낼 수 있다.
--   · event_entries 새 칸 region(사는 곳 시 · 구 · 2~30자) · career_note(대회 경력 메모 · 100자까지)
--   · event_entry_apply 새 인자 p_region · p_career_note(기본값 null — 예전 화면 호출도 그대로 된다) ·
--     동의 'organizer'(대회 측 신청서 내용) 기록 · 고쳐 다시 내면 예전 사는 곳 · 동의는 남긴다 · 'team_count'(취소 빼고 신청 수) 돌려줌
--   · _event_entry_json — 운영진에게 region · career_note, 모두에게 organizer_ok · needs_more(사는 곳이나 대회 측 동의가 빠진 신청)
--   · event_entry_info — 'entry_count'(취소 빼고 신청 수 · 이름 없이 숫자만 — 신청 페이지 「지금까지 N명」)
--   · 중등부 체급을 대회 측 신청서와 같게: -45 · -50 · -55 · -60 · -65 · -70 · -75 · -83 · +83 (예전 끝칸 +80)

alter table public.event_entries
  add column if not exists region text,
  add column if not exists career_note text;
alter table public.event_entries drop constraint if exists event_entries_region_len;
alter table public.event_entries
  add constraint event_entries_region_len check (region is null or char_length(region) between 2 and 30);
alter table public.event_entries drop constraint if exists event_entries_career_note_len;
alter table public.event_entries
  add constraint event_entries_career_note_len check (career_note is null or char_length(career_note) <= 100);

drop function if exists public.event_entry_apply(text, text, text, text, text, date, text, numeric, text, integer, jsonb, text, text, jsonb, text);

create or replace function public.event_entry_apply(
  p_slug text, p_name text, p_phone text, p_branch text, p_gender text, p_birth_date date, p_division text,
  p_weight_kg numeric, p_wish_class text, p_boxing_months integer, p_eligibility jsonb, p_guardian_name text,
  p_guardian_phone text, p_agreements jsonb, p_source text default 'link'::text,
  p_region text default null, p_career_note text default null)
 returns jsonb
 language plpgsql
 security definer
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
  v_region text := nullif(regexp_replace(btrim(coalesce(p_region, '')), '\s+', ' ', 'g'), '');
  v_note   text := nullif(btrim(coalesce(p_career_note, '')), '');
  v_org    boolean := coalesce((p_agreements->>'organizer')::boolean, false);
  v_div    jsonb;
  v_minor  boolean;
  v_round  smallint;
  v_tries  integer;
  v_count  integer;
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
  -- 사는 곳(시 · 구) · 대회 경력 메모 — 대회 측 신청서 칸 (예전 화면은 안 보내도 된다)
  if v_region is not null and char_length(v_region) not between 2 and 30 then
    return jsonb_build_object('ok', false, 'code', 'BAD_REGION');
  end if;
  if v_note is not null and char_length(v_note) > 100 then
    return jsonb_build_object('ok', false, 'code', 'BAD_NOTE');
  end if;

  -- 참가 자격(요강 제외 대상) — 넷 다 확인해야 신청된다
  if coalesce((p_eligibility->>'no_pro')::boolean, false) is not true
     or coalesce((p_eligibility->>'no_amateur')::boolean, false) is not true
     or coalesce((p_eligibility->>'no_mma')::boolean, false) is not true
     or coalesce((p_eligibility->>'healthy')::boolean, false) is not true then
    return jsonb_build_object('ok', false, 'code', 'NOT_ELIGIBLE');
  end if;

  -- 동의 — 안전 안내 · 개인정보 수집 · 대회 측 제공은 모두 필수 (대회 측 신청서 내용 'organizer' 는 기록만 · 화면이 필수로 받는다)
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

  -- 고쳐 다시 내면: 예전에 받은 대회 측 동의 · 사는 곳 · 메모는 남긴다(예전 화면으로 고쳐도 지워지지 않게)
  if v_old.id is not null then
    v_org := v_org or coalesce((v_old.agreements->>'organizer')::boolean, false);
    v_region := coalesce(v_region, v_old.region);
    v_note := coalesce(v_note, v_old.career_note);
  end if;

  v_round := case when ev.round1_until is not null and now() <= ev.round1_until then 1 else 2 end;
  v_agree := jsonb_strip_nulls(jsonb_build_object(
    'safety', true, 'privacy', true, 'third_party', true,
    'organizer', case when v_org then true end,
    'guardian', case when v_minor then true end,
    'version', case when v_org then '2026-12-08' else '2026-12-07' end, 'at', now()));

  if v_old.id is not null then
    update public.event_entries set
      branch_name = p_branch, gender = p_gender, birth_date = p_birth_date, division = p_division,
      weight_kg = round(p_weight_kg, 1), wish_class = v_wish, boxing_months = p_boxing_months,
      eligibility = jsonb_build_object('no_pro', true, 'no_amateur', true, 'no_mma', true, 'healthy', true),
      guardian_name = v_gname, guardian_phone = v_gphone, agreements = v_agree,
      region = v_region, career_note = v_note,
      user_id = coalesce(v_uid, user_id), updated_at = now()
    where id = v_old.id
    returning * into v_row;
    select count(*) into v_count from public.event_entries where event = ev.slug and status <> 'canceled';
    return jsonb_build_object('ok', true, 'updated', true, 'member_fee', ev.member_fee, 'team_count', v_count,
                              'entry', public._event_entry_json(v_row, false));
  end if;

  insert into public.event_entries (
    entry_no, event, user_id, name, phone, branch_name, gender, birth_date, division, weight_kg, wish_class,
    boxing_months, eligibility, guardian_name, guardian_phone, agreements, round, source, region, career_note)
  values (
    'NK-' || lpad(nextval('public.event_entry_no_seq')::text, 4, '0'), ev.slug, v_uid, v_name, v_phone, p_branch,
    p_gender, p_birth_date, p_division, round(p_weight_kg, 1), v_wish, p_boxing_months,
    jsonb_build_object('no_pro', true, 'no_amateur', true, 'no_mma', true, 'healthy', true),
    v_gname, v_gphone, v_agree, v_round, case when p_source = 'app' then 'app' else 'link' end, v_region, v_note)
  returning * into v_row;

  select count(*) into v_count from public.event_entries where event = ev.slug and status <> 'canceled';
  return jsonb_build_object('ok', true, 'updated', false, 'member_fee', ev.member_fee, 'team_count', v_count,
                            'entry', public._event_entry_json(v_row, false));
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'RETRY');
end $function$;

revoke all on function public.event_entry_apply(text, text, text, text, text, date, text, numeric, text, integer, jsonb, text, text, jsonb, text, text, text) from public;
grant execute on function public.event_entry_apply(text, text, text, text, text, date, text, numeric, text, integer, jsonb, text, text, jsonb, text, text, text) to anon, authenticated, service_role;

create or replace function public._event_entry_json(e event_entries, p_staff boolean)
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
    'region', case when p_staff then e.region end,
    'career_note', case when p_staff then e.career_note end,
    'organizer_ok', coalesce((e.agreements->>'organizer')::boolean, false),
    'needs_more', (e.region is null or coalesce((e.agreements->>'organizer')::boolean, false) is not true),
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
    'divisions', e.divisions,
    'entry_count', (select count(*) from public.event_entries x where x.event = e.slug and x.status <> 'canceled'))
  end
  from (select 1) one
  left join public.event_entry_events e on e.slug = p_slug
$function$;

-- 중등부 체급 — 대회 측 신청서와 같게 (-83 · +83)
update public.event_entry_events
   set divisions = (
     select jsonb_agg(case when t.d->>'key' = 'middle'
                           then jsonb_set(t.d, '{classes}', '["-45","-50","-55","-60","-65","-70","-75","-83","+83"]'::jsonb)
                           else t.d end
                      order by t.ord)
       from jsonb_array_elements(divisions) with ordinality as t(d, ord))
 where slug = 'nokonowin';

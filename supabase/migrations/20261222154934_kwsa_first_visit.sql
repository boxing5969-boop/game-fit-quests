-- 진흥회 첫 방문 시간 고르기 (2026-12-22 대표님 「12월23일에 방문 하시는분들에게 환영 메세지와 … 몇시쯤에 방문하실건데
-- 시간표와 함께 시간표를 선택할수있도록 만들어서」 · 문서 80)
-- 안내 문자의 개인 링크 myboxer153.com/kwsa/visit?t=<열쇠 12자> → 로그인 없이 첫 방문 날짜 · 시간을 고른다.
-- 운영진(선릉 지도진 · 관리자)은 같은 페이지 ?admin=1 에서 누가 언제 오는지 본다(앱 로그인이 남아 있는 휴대폰).
-- 시간표는 AI 상담원(153OS bot_tenants 'sunreung')과 같다: 아침반 07~09 · 점심반 12~14 · 저녁반 17~23 · 주말 정규 수업 없음.
-- 기존 표에는 칸만 더한다(명단 · 링크 문자 · 브로제이 칸은 그대로).

alter table public.promo_roster
  add column if not exists visit_token  text,
  add column if not exists visit_date   date,
  add column if not exists visit_time   text,
  add column if not exists visit_set_at timestamptz;

-- 열쇠 12자(영문 대소문자 · 숫자) — 문자 링크에 그대로 넣는다. 새로 넣는 명단 줄도 기본값으로 받는다.
create or replace function public._kwsa_visit_token()
returns text
language sql
volatile
set search_path = public, extensions, pg_temp
as $$
  select translate(encode(extensions.gen_random_bytes(9), 'base64'), '+/', 'Kq')
$$;
revoke all on function public._kwsa_visit_token() from public, anon, authenticated;
grant execute on function public._kwsa_visit_token() to authenticated, service_role;

alter table public.promo_roster alter column visit_token set default public._kwsa_visit_token();
update public.promo_roster set visit_token = public._kwsa_visit_token() where visit_token is null;
create unique index if not exists promo_roster_visit_token_key on public.promo_roster (visit_token);

-- 고를 수 있는 시간(코치 수업 시간 안 · 입장 마감 08:20 · 13:20 · 22:20 전)
create or replace function public._kwsa_visit_times()
returns text[]
language sql
immutable
as $$
  select array['07:00','07:30','08:00','12:00','12:30','13:00','17:00','18:00','19:00','20:00','21:00','22:00']
$$;
revoke all on function public._kwsa_visit_times() from public, anon, authenticated;

-- 명단 한 줄의 앱 가입 · 출입문 얼굴 사진 상태(none · sent · done)
create or replace function public._kwsa_visit_state(_phone text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
           'joined', coalesce(u.last_sign_in_at is not null, false),
           'face', case when f.uploaded_at is not null then 'done'
                        when f.sent_at is not null and f.withdraw_requested_at is null then 'sent'
                        else 'none' end)
    from (select 1) one
    left join lateral (select p.user_id from public.profiles p
                        where p.phone_number = _phone and p.merged_into is null
                        order by p.created_at limit 1) p on true
    left join auth.users u on u.id = p.user_id
    left join public.broj_face_photos f on f.user_id = p.user_id
$$;
revoke all on function public._kwsa_visit_state(text) from public, anon, authenticated;

-- 개인 링크로 읽기 — 이름 · 운동 시작일 · 고른 날짜 · 시간 · 가입 · 얼굴 사진 상태만
create or replace function public.kwsa_visit_get(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  r public.promo_roster;
begin
  if p_token is null or length(p_token) < 10 or length(p_token) > 40 then
    return jsonb_build_object('ok', false, 'code', 'BAD_TOKEN');
  end if;
  select * into r from public.promo_roster where visit_token = p_token and campaign_key = 'kwsa_2026';
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  return jsonb_build_object('ok', true, 'name', r.name, 'start_date', r.start_date,
           'visit_date', r.visit_date, 'visit_time', r.visit_time)
         || public._kwsa_visit_state(r.phone);
end
$$;

-- 개인 링크로 고르기 — 평일(12/25 · 1/1 빼고) 오늘부터 1/31까지 · 정해진 시간만. 날짜를 비우면 고른 것을 지운다.
create or replace function public.kwsa_visit_set(p_token text, p_date date, p_time text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  r       public.promo_roster;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if p_token is null or length(p_token) < 10 or length(p_token) > 40 then
    return jsonb_build_object('ok', false, 'code', 'BAD_TOKEN');
  end if;
  if p_date is not null then
    if p_date < greatest(date '2026-12-23', v_today) or p_date > date '2027-01-31'
       or extract(isodow from p_date) > 5 or p_date in (date '2026-12-25', date '2027-01-01') then
      return jsonb_build_object('ok', false, 'code', 'BAD_DATE');
    end if;
    if p_time is null or not (p_time = any (public._kwsa_visit_times())) then
      return jsonb_build_object('ok', false, 'code', 'BAD_TIME');
    end if;
  end if;
  update public.promo_roster
     set visit_date   = p_date,
         visit_time   = case when p_date is null then null else p_time end,
         visit_set_at = now(),
         updated_at   = now()
   where visit_token = p_token and campaign_key = 'kwsa_2026'
   returning * into r;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  return jsonb_build_object('ok', true, 'visit_date', r.visit_date, 'visit_time', r.visit_time);
end
$$;

-- 운영진 명단(선릉 지도진 · 관리자) — 오는 날 · 시간 순
create or replace function public.kwsa_visit_admin_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_scope text := public._goods_staff_scope();
  v_rows  jsonb;
begin
  if v_scope <> '*' and v_scope <> '153복싱짐 선릉역점' then
    raise exception '선릉역점 운영진만 볼 수 있어요' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(x.j order by x.visit_date nulls last, x.visit_time nulls last, x.name), '[]'::jsonb)
    into v_rows
    from (select r.name, r.visit_date, r.visit_time,
                 jsonb_build_object('name', r.name, 'phone', r.phone, 'visit_date', r.visit_date,
                                    'visit_time', r.visit_time, 'set_at', r.visit_set_at)
                 || public._kwsa_visit_state(r.phone) as j
            from public.promo_roster r
           where r.campaign_key = 'kwsa_2026') x;
  return jsonb_build_object('ok', true, 'rows', v_rows);
end
$$;

revoke all on function public.kwsa_visit_get(text) from public, anon, authenticated;
revoke all on function public.kwsa_visit_set(text, date, text) from public, anon, authenticated;
revoke all on function public.kwsa_visit_admin_list() from public, anon, authenticated;
grant execute on function public.kwsa_visit_get(text) to anon, authenticated;
grant execute on function public.kwsa_visit_set(text, date, text) to anon, authenticated;
grant execute on function public.kwsa_visit_admin_list() to authenticated;

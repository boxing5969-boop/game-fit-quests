-- 153 웰니스 월드 2단계 — 회원 입장 · 기록 저장 · 건강 정보 동의 · 한마디 게시판 · 신고
--   (2026-12-29 대표님 「시작」: 마이복서153 로그인 연결 · 실시간 접속 서버 · 건강 정보 동의와 저장)
--   · 새 표와 새 함수만 더한다. 있던 표 · 함수 · 정책은 하나도 바꾸지 않는다.
--   · 함수는 밖에서 부를 수 없는 schema world 에만 둔다(PostgREST 에 안 나감). 앱은 public.world_* 표와 보기만 쓴다.
--   · world_health 는 민감정보(건강): 본인만 읽고 쓰고 지운다. 코치 · 지점장 · 대표 화면에서도 읽는 길이 없다.
--     동의(world_consents)가 켜져 있어야 저장되고, 동의를 거두면 그 자리에서 지운다. 1년 동안 안 들어오면 저절로 지운다.
--   · 만 14세가 안 됐거나 나이를 모르는 회원은 몸 · 마음 기록을 저장할 수 없다.

set local lock_timeout = '4s';

create schema if not exists world;
revoke all on schema world from public;
grant usage on schema world to authenticated;

/* ── 누가 들어올 수 있나 (한 줄짜리 표) ── */
create table public.world_config (
  id boolean primary key default true check (id),
  open_to text not null default 'hq' check (open_to in ('hq', 'staff', 'branch', 'all')),
  branches text[] not null default array['153복싱짐 선릉역점'],
  need_pass boolean not null default true,
  notice text not null default '' check (char_length(notice) <= 120),
  updated_at timestamptz not null default now()
);
comment on table public.world_config is '153 웰니스 월드 문: hq=대표님만 · staff=코치진까지 · branch=그 지점 회원까지 · all=모든 지점. need_pass=수강권이 남은 회원만';
insert into public.world_config default values;

/* ── 월드 회원 번호: 다른 회원에게는 계정 번호 대신 pid 만 보인다 ── */
create function world.new_pid() returns text language sql volatile set search_path = '' as $$
  select 'm' || encode(extensions.gen_random_bytes(6), 'hex')
$$;
create table public.world_people (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  pid text not null unique default world.new_pid(),
  stop_until timestamptz,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now()
);

/* ── 놀이 기록 · 설정 (건강 정보 아님) ── */
create table public.world_saves (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  game jsonb not null default '{}'::jsonb check (jsonb_typeof(game) = 'object' and octet_length(game::text) <= 60000),
  updated_at timestamptz not null default now()
);

/* ── 동의 기록 (고치거나 지울 수 없고 쌓이기만 한다) ── */
create table public.world_consents (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('health', 'mind')),
  agreed boolean not null,
  ver text not null check (char_length(ver) between 1 and 20),
  at timestamptz not null default now()
);
create index world_consents_user on public.world_consents (user_id, kind, id desc);

/* ── 몸 점검 · 마음 기록 (민감정보) ── */
create table public.world_health (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  body jsonb check (body is null or (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 60000)),
  mind jsonb check (mind is null or (jsonb_typeof(mind) = 'object' and octet_length(mind::text) <= 60000)),
  updated_at timestamptz not null default now()
);
comment on table public.world_health is '민감정보(건강). 본인만 읽고 쓰고 지운다. 운영진 조회 화면 · 통계 · AI 전송에 쓰지 않는다';

/* ── 한마디 게시판 ── */
create table public.world_notes (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  pid text not null default '',
  nick text not null default '',
  body text not null check (char_length(body) between 1 and 60),
  hidden boolean not null default false,
  at timestamptz not null default now()
);
create index world_notes_at on public.world_notes (at desc) where not hidden;
create index world_notes_user on public.world_notes (user_id, at desc);

/* ── 신고 ── */
create table public.world_reports (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  pid text not null check (char_length(pid) <= 20),
  target uuid,
  target_nick text not null default '',
  why text not null check (why in ('bad', 'spam', 'harass', 'other')),
  memo text not null default '' check (char_length(memo) <= 200),
  log jsonb not null default '[]'::jsonb check (jsonb_typeof(log) = 'array' and octet_length(log::text) <= 8000),
  status text not null default 'open' check (status in ('open', 'done')),
  at timestamptz not null default now()
);
create index world_reports_open on public.world_reports (at desc) where status = 'open';
create index world_reports_user on public.world_reports (user_id, at desc);

/* ── 안쪽 함수 ── */
-- 생년월일 글자를 날짜로. 앱(src/lib/kids153.ts kidsAgeOf)이 읽는 모양을 똑같이 읽는다. 못 읽으면 null
create function world.birth_of(b text) returns date language plpgsql stable set search_path = '' as $$
declare
  t date := (now() at time zone 'Asia/Seoul')::date;
  s text := btrim(coalesce(b, ''));
  m text[];
  y int;
  d date;
begin
  m := coalesce(regexp_match(s, '^(\d{4})[-./\s]+(\d{1,2})[-./\s]+(\d{1,2})\.?([T\s].*)?$'), regexp_match(s, '^(\d{4})(\d{2})(\d{2})([T\s].*)?$'));
  if m is not null then y := m[1]::int;
  else
    m := regexp_match(s, '^(\d{2})(\d{2})(\d{2})$');
    if m is null then return null; end if;
    y := m[1]::int + case when m[1]::int <= extract(year from t)::int % 100 then 2000 else 1900 end;
  end if;
  if y < 1920 then return null; end if;
  d := make_date(y, m[2]::int, m[3]::int);
  return case when d <= t then d end;
exception when others then return null;
end $$;
create function world.age_of(b text) returns integer language sql stable set search_path = '' as $$
  select extract(year from age((now() at time zone 'Asia/Seoul')::date, world.birth_of(b)))::int
$$;

create function world.rank_of(u uuid) returns text language sql stable security definer set search_path = '' as $$
  select case
    when u is null then null
    when exists (select 1 from public.user_roles r where r.user_id = u and r.role::text in ('super_admin', 'admin')) then 'hq'
    when exists (select 1 from public.user_roles r where r.user_id = u and r.role::text in ('coach', 'branch_manager'))
      or exists (select 1 from public.profiles p where p.user_id = u and coalesce(p.is_staff, false) and not coalesce(p.is_test_account, false)) then 'staff'
    else 'member' end
$$;
create function world.my_rank() returns text language sql stable security definer set search_path = '' as $$ select world.rank_of(auth.uid()) $$;
create function world.is_staff() returns boolean language sql stable security definer set search_path = '' as $$ select coalesce(world.rank_of(auth.uid()) in ('hq', 'staff'), false) $$;
create function world.is_hq() returns boolean language sql stable security definer set search_path = '' as $$ select coalesce(world.rank_of(auth.uid()) = 'hq', false) $$;

-- null 이면 들어갈 수 있다. 아니면 까닭: login · stopped · closed · approve · branch · pass
create function world.why_of(u uuid) returns text language sql stable security definer set search_path = '' as $$
  select case
    when u is null then 'login'
    when world.rank_of(u) = 'hq' then null
    when exists (select 1 from public.world_people w where w.user_id = u and w.stop_until > now()) then 'stopped'
    when c.open_to = 'hq' then 'closed'
    when p.user_id is null or not coalesce(p.is_approved, false) or p.merged_into is not null then 'approve'
    when c.open_to <> 'all' and not (coalesce(p.branch_name, '') = any (c.branches)) then 'branch'
    when world.rank_of(u) = 'staff' then null
    when c.open_to = 'staff' then 'closed'
    when c.need_pass and coalesce(p.membership_end, date '1900-01-01') < (now() at time zone 'Asia/Seoul')::date then 'pass'
    else null end
  from public.world_config c left join public.profiles p on p.user_id = u
$$;
create function world.why() returns text language sql stable security definer set search_path = '' as $$ select world.why_of(auth.uid()) $$;
create function world.can_enter() returns boolean language sql stable security definer set search_path = '' as $$ select auth.uid() is not null and world.why_of(auth.uid()) is null $$;

-- 화면에 보이는 이름: 앱과 같은 순서(닉네임 → 이름). 미성년이거나 나이를 모르는 회원은 닉네임이 없으면 성만
create function world.nick_of(u uuid) returns text language sql stable security definer set search_path = '' as $$
  select left(case
    when nullif(btrim(p.nickname), '') is not null then btrim(p.nickname)
    when coalesce(world.age_of(p.birth_date), 0) < 19 then left(btrim(coalesce(p.name, '복')), 1) || '○○'
    else coalesce(nullif(btrim(p.name), ''), '복서') end, 12)
  from public.profiles p where p.user_id = u
$$;
create function world.my_nick() returns text language sql stable security definer set search_path = '' as $$ select world.nick_of(auth.uid()) $$;
-- 운영진이 멈춘 회원의 이름을 볼 때만 쓴다(회원이 부르면 빈칸)
create function world.staff_nick(u uuid) returns text language sql stable security definer set search_path = '' as $$ select case when world.is_staff() then world.nick_of(u) end $$;
create function world.agreed(u uuid, k text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select c.agreed from public.world_consents c where c.user_id = u and c.kind = k order by c.id desc limit 1), false)
$$;
create function world.bad_word(t text) returns boolean language sql immutable set search_path = '' as $$
  select regexp_replace(lower(coalesce(t, '')), '[^0-9a-z가-힣ㄱ-ㅎㅏ-ㅣ]', '', 'g')
    ~ '(씨발|시발|씨팔|시팔|씨빨|ㅅㅂ|ㅆㅂ|병신|븅신|ㅂㅅ|좆|존나|졸라|지랄|ㅈㄹ|개새끼|개색기|개세끼|미친놈|미친년|썅|쌍년|느금마|니애미|엠창|창녀|섹스|야동|닥쳐|fuck|shit|bitch|pussy|asshole|nigg)'
$$;

/* ── 트리거 ── */
create function world.people_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  if new.user_id is distinct from old.user_id or new.pid is distinct from old.pid or new.first_at is distinct from old.first_at then
    raise exception '바꿀 수 없는 칸이에요' using errcode = '42501';
  end if;
  if new.stop_until is distinct from old.stop_until and (not world.is_staff() or old.user_id = auth.uid() or world.rank_of(old.user_id) <> 'member') then
    raise exception '운영진만 할 수 있어요' using errcode = '42501';
  end if;
  if old.user_id = auth.uid() then new.last_at := now(); else new.last_at := old.last_at; end if;
  return new;
end $$;
create trigger world_people_guard before update on public.world_people for each row execute function world.people_guard();

create function world.touch() returns trigger language plpgsql set search_path = '' as $$ begin new.updated_at := now(); return new; end $$;
create trigger world_saves_touch before insert or update on public.world_saves for each row execute function world.touch();
create trigger world_config_touch before update on public.world_config for each row execute function world.touch();

create function world.health_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- 나이를 모르면(생년월일이 비었거나 못 읽음) 저장하지 않는다
  if (new.body is not null or new.mind is not null)
     and coalesce((select world.age_of(p.birth_date) from public.profiles p where p.user_id = new.user_id), 0) < 14 then
    raise exception '건강 정보는 만 14세부터 저장할 수 있어요' using errcode = '42501';
  end if;
  if new.body is not null and not world.agreed(new.user_id, 'health') then
    raise exception '몸 정보 저장에 동의해야 저장할 수 있어요' using errcode = '42501';
  end if;
  if new.mind is not null and not world.agreed(new.user_id, 'mind') then
    raise exception '마음 기록 저장에 동의해야 저장할 수 있어요' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger world_health_guard before insert or update on public.world_health for each row execute function world.health_guard();

-- 동의를 거두면 그 자리에서 지운다
create function world.consent_after() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not new.agreed then
    if new.kind = 'health' then update public.world_health set body = null where user_id = new.user_id; end if;
    if new.kind = 'mind' then update public.world_health set mind = null where user_id = new.user_id; end if;
    delete from public.world_health where user_id = new.user_id and body is null and mind is null;
  end if;
  return null;
end $$;
create trigger world_consents_after after insert on public.world_consents for each row execute function world.consent_after();

create function world.note_fill() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.user_id := auth.uid();
  new.body := btrim(regexp_replace(new.body, '[[:cntrl:]\s]+', ' ', 'g'));
  if new.body = '' then raise exception '빈 쪽지예요' using errcode = '22023'; end if;
  if world.bad_word(new.body) then raise exception '다른 회원님도 보는 곳이라 쓸 수 없는 말이 있어요' using errcode = '22023'; end if;
  if new.body ~ '01[016789][-. ]?\d{3,4}[-. ]?\d{4}' or new.body ~* '(https?:|www\.|\.com|\.kr|@[a-z0-9])' then
    raise exception '전화번호나 주소는 붙일 수 없어요' using errcode = '22023';
  end if;
  if (select count(*) from public.world_notes n where n.user_id = new.user_id and n.at > now() - interval '1 day') >= 5 then
    raise exception '쪽지는 하루에 다섯 장까지 붙일 수 있어요' using errcode = '22023';
  end if;
  select w.pid into new.pid from public.world_people w where w.user_id = new.user_id;
  if new.pid is null then raise exception '월드에 먼저 들어와 주세요' using errcode = '42501'; end if;
  new.nick := world.nick_of(new.user_id);
  new.hidden := false;
  new.at := now();
  return new;
end $$;
create trigger world_notes_fill before insert on public.world_notes for each row execute function world.note_fill();

create function world.report_fill() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.user_id := auth.uid();
  new.status := 'open';
  new.at := now();
  select w.user_id into new.target from public.world_people w where w.pid = new.pid;
  if new.target is null or new.target = new.user_id then raise exception '신고할 회원을 찾지 못했어요' using errcode = '22023'; end if;
  new.target_nick := coalesce(world.nick_of(new.target), '');
  if (select count(*) from public.world_reports r where r.user_id = new.user_id and r.at > now() - interval '1 day') >= 10 then
    raise exception '신고는 하루에 열 번까지 할 수 있어요' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger world_reports_fill before insert on public.world_reports for each row execute function world.report_fill();

/* ── 내 정보 한 줄: 월드 화면과 접속 서버가 이 보기만 읽는다 ── */
create view public.world_me with (security_invoker = true) as
  select w.pid,
         world.my_nick() as nick,
         nullif(btrim(replace(coalesce(p.branch_name, ''), '153복싱짐', '')), '') as branch,
         world.my_rank() as rank,
         case when world.is_staff() then p.staff_title end as title,
         world.why() as why,
         coalesce(world.age_of(p.birth_date) < 14, false) as kid,
         world.age_of(p.birth_date) as age,
         extract(year from world.birth_of(p.birth_date))::int as birth_year,
         p.gender as sex,
         c.open_to, c.notice
  from public.profiles p
  cross join public.world_config c
  left join public.world_people w on w.user_id = p.user_id
  where p.user_id = (select auth.uid());

/* ── 지금 이용이 멈춘 회원(운영진만 이름이 보인다. 줄 보안은 world_people 을 그대로 따른다) ── */
create view public.world_stops with (security_invoker = true) as
  select w.pid, world.staff_nick(w.user_id) as nick, w.stop_until from public.world_people w where w.stop_until > now();

/* ── 권한 ── */
revoke all on public.world_stops from public, anon, authenticated;
grant select on public.world_stops to authenticated;
revoke all on public.world_config, public.world_people, public.world_saves, public.world_consents, public.world_health, public.world_notes, public.world_reports, public.world_me from public, anon, authenticated;
grant select, update (open_to, need_pass, notice) on public.world_config to authenticated;
grant select (user_id, pid, stop_until, first_at, last_at), insert (user_id), update (last_at, stop_until) on public.world_people to authenticated;
grant select, insert (user_id, game), update (user_id, game), delete on public.world_saves to authenticated;
grant select (id, kind, agreed, ver, at), insert (kind, agreed, ver) on public.world_consents to authenticated;
grant select, insert (user_id, body, mind), update (user_id, body, mind), delete on public.world_health to authenticated;
grant select (id, pid, nick, body, at), insert (body), delete on public.world_notes to authenticated;
grant select (id, pid, target_nick, why, memo, log, status, at), insert (pid, why, memo, log), update (status) on public.world_reports to authenticated;
grant select on public.world_me to authenticated;
grant all on public.world_config, public.world_people, public.world_saves, public.world_consents, public.world_health, public.world_notes, public.world_reports to service_role;
grant usage on schema world to service_role;

revoke all on all functions in schema world from public, anon, authenticated;
grant execute on function world.my_rank(), world.is_staff(), world.is_hq(), world.why(), world.can_enter(), world.my_nick(), world.age_of(text), world.birth_of(text), world.new_pid(), world.staff_nick(uuid) to authenticated;
grant execute on all functions in schema world to service_role;

/* ── 줄마다 누가 볼 수 있나 ── */
alter table public.world_config enable row level security;
alter table public.world_people enable row level security;
alter table public.world_saves enable row level security;
alter table public.world_consents enable row level security;
alter table public.world_health enable row level security;
alter table public.world_notes enable row level security;
alter table public.world_reports enable row level security;

create policy "누구나 문 상태 보기" on public.world_config for select to authenticated using (true);
create policy "대표님만 문 여닫기" on public.world_config for update to authenticated using ((select world.is_hq())) with check ((select world.is_hq()));

create policy "내 줄 보기" on public.world_people for select to authenticated using (user_id = (select auth.uid()) or (select world.is_staff()));
create policy "내 줄 만들기" on public.world_people for insert to authenticated with check (user_id = (select auth.uid()));
create policy "내 줄 · 운영진 멈춤" on public.world_people for update to authenticated using (user_id = (select auth.uid()) or (select world.is_staff())) with check (user_id = (select auth.uid()) or (select world.is_staff()));

create policy "내 기록" on public.world_saves for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "내 동의 보기" on public.world_consents for select to authenticated using (user_id = (select auth.uid()));
create policy "내 동의 남기기" on public.world_consents for insert to authenticated with check (user_id = (select auth.uid()));
create policy "내 건강 기록" on public.world_health for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "쪽지 보기" on public.world_notes for select to authenticated using (not hidden and (select world.can_enter()));
create policy "쪽지 붙이기" on public.world_notes for insert to authenticated with check (user_id = (select auth.uid()) and (select world.can_enter()));
create policy "내 쪽지 · 운영진 떼기" on public.world_notes for delete to authenticated using (user_id = (select auth.uid()) or (select world.is_staff()));

create policy "신고하기" on public.world_reports for insert to authenticated with check (user_id = (select auth.uid()) and (select world.can_enter()));
create policy "대표님만 신고 보기" on public.world_reports for select to authenticated using ((select world.is_hq()));
create policy "대표님만 신고 처리" on public.world_reports for update to authenticated using ((select world.is_hq())) with check ((select world.is_hq()));

/* ── 저절로 지우기: 매주 월요일 04:23(한국) ── 1년 안 들어온 회원의 건강 기록 · 90일 지난 쪽지 · 1년 지난 신고 */
select cron.schedule('world_cleanup', '23 19 * * 0', $cron$
  delete from public.world_health h using public.world_people p where p.user_id = h.user_id and p.last_at < now() - interval '365 days';
  delete from public.world_notes where at < now() - interval '90 days';
  delete from public.world_reports where at < now() - interval '365 days';
$cron$);

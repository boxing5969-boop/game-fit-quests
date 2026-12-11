-- 운영본부 PT — 브로제이 로그기록을 앱으로 (2026-12-11 대표님 「그래그렇게하자」 · 「응 추천대로」 — 1주는 보기만 · 코치는 자기 PT 회원만)
-- 문서 05 「PT — 브로제이 로그기록」 · 82 「PT 로그기록 읽기」(예약 작업 7-2).
--   브로제이 CRM › 고객관리 › 회원 › 로그기록(작업 일시 초까지 · 서비스 유형 출석부/CRM · 작업 종류 출석 기록 생성/예약권 수정 ·
--   내용 「퍼스널 트레이닝 20회권 / 남은횟수 5 > 4」 · 사유 · 작업자 · 비고)을 「브로제이 자동 입력 (선릉)」 예약 작업
--   (매일 07:12 · 23:12 · 대표님 PC 크롬)이 PT 회원마다 **읽기만** 해서 넣는다. 브로제이에서는 아무것도 고치지 않는다.
--   앱은 보여 주기만 — 차감 기록(ops_pt_events) 날짜는 고치지 않는다(1주 본 뒤 대표님이 자동 정정 여부를 정함).
--   작업자는 공용 로그인이라 차감 줄이 모두 「이용희」 — 누가 차감했는지는 못 가린다.
-- 새 표 · 새 함수만(기존 함수 그대로).

create table if not exists public.broj_pt_logs (
  id uuid primary key default gen_random_uuid(),
  branch_name text not null,
  member_user_id uuid not null,
  log_at timestamptz not null,
  service text not null default '',
  action text not null default '',
  content text not null default '',
  reason text,
  actor text,
  note text,
  ticket_name text,
  before_remaining integer,
  after_remaining integer,
  fingerprint text not null,
  broj_customer text,
  fetched_at timestamptz not null default now(),
  fetched_by text,
  constraint broj_pt_logs_fingerprint_key unique (fingerprint)
);
create index if not exists broj_pt_logs_member_idx on public.broj_pt_logs (branch_name, member_user_id, log_at desc);

-- 표는 막고 함수로만(anon · authenticated 모두)
alter table public.broj_pt_logs enable row level security;
revoke all on table public.broj_pt_logs from public, anon, authenticated;

-- 기록 보관 — 고치기 · 지우기 막음. 잘못 들어간 줄은 대표님 확인 뒤 이 트리거를 잠깐 끄고 손으로.
create or replace function public._broj_pt_logs_keep()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception '브로제이 로그 기록은 고치거나 지울 수 없어요';
end $$;
revoke all on function public._broj_pt_logs_keep() from public, anon, authenticated;

-- drop 없이(Postgres 17 — create or replace trigger) · 다시 돌려도 같다
create or replace trigger broj_pt_logs_keep
  before update or delete on public.broj_pt_logs
  for each row execute function public._broj_pt_logs_keep();

-- 로봇이 읽을 PT 회원 — 열쇠(broj_photo_export_key)가 맞을 때만.
--   지점 = broj_entry_settings(선릉역점) · PT 수업권이 있는 회원(끝난 지 14일 안까지 — 마지막 차감을 놓치지 않게) · 시험 계정 빼고
--   last_log_at = 이미 받은 마지막 줄의 작업 일시(KST) — 로봇은 그 뒤 줄만 새로 읽는다.
create or replace function public.broj_pt_log_targets(p_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_branch text;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  select s.branch_name into v_branch from public.broj_entry_settings s where s.id = 1;
  if v_branch is null then
    return jsonb_build_object('branch', null, 'rows', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'branch', v_branch,
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id', p.user_id,
               'name', coalesce(nullif(btrim(p.name), ''), '회원'),
               'phone', regexp_replace(coalesce(p.phone_number, ''), '\D', '', 'g'),
               'ticket', p.pt_ticket,
               'remaining', p.pt_remaining,
               'end_date', p.pt_end_date,
               'last_log_at', to_char((select max(l.log_at) from public.broj_pt_logs l
                                        where l.branch_name = v_branch and l.member_user_id = p.user_id) at time zone 'Asia/Seoul',
                                      'YYYY-MM-DD HH24:MI:SS'),
               'logs', (select count(*) from public.broj_pt_logs l
                         where l.branch_name = v_branch and l.member_user_id = p.user_id))
             order by p.name)
        from public.profiles p
       where p.branch_name = v_branch
         and p.pt_ticket is not null
         and coalesce(p.is_test_account, false) = false
         and (p.pt_end_date is null or p.pt_end_date >= v_today - 14)
         and length(regexp_replace(coalesce(p.phone_number, ''), '\D', '', 'g')) >= 10), '[]'::jsonb));
end $$;
revoke all on function public.broj_pt_log_targets(text) from public, anon, authenticated;
grant execute on function public.broj_pt_log_targets(text) to service_role;

-- 로봇이 읽은 줄 넣기 — 열쇠 · 그 지점 PT 회원만 · 같은 줄(회원 · 작업 일시 · 작업 종류 · 내용)은 한 번만.
--   p_rows = [{"at":"2026-12-09 16:03:23","service":"출석부","action":"출석 기록 생성","content":"입장출석","reason":"-","actor":"…","note":"-"}, …]
--   at 은 브로제이 화면 그대로(KST). 「-」 칸은 비운다. 내용이 「<수업권> / 남은횟수 n > m」이면 수업권 · 전 · 후 횟수를 뽑아 둔다.
--   돈이 든 줄(매출 · 결제 · 환불 · 「…원」 — 예: 「매출 생성 · … / 990,000원 / 카드결제」)은 넣지 않는다 — PT 화면엔 금액을 두지 않는다(코치도 본다).
--   「수업단가 49500 > 25000」 은 숫자를 지우고 「수업단가 바뀜」 으로 넣는다(담당자 바뀜 같은 나머지 글은 남김).
--   개인 정보가 바뀐 줄(생년월일 · 전화번호 · 주소 · 비밀번호 · 메모 …)은 넣지 않는다 — PT 확인에 필요 없음(처음 채우기에서 「생년월일 … > …」 줄을 봄).
create or replace function public.broj_pt_log_add(p_key text, p_user uuid, p_rows jsonb, p_customer text default null, p_by text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_branch text;
  r jsonb;
  v_at timestamptz;
  v_action text;
  v_content text;
  m text[];
  v_added integer := 0;
  v_seen integer := 0;
  v_bad integer := 0;
  v_money integer := 0;
  v_private integer := 0;
  v_n integer;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  select s.branch_name into v_branch from public.broj_entry_settings s where s.id = 1;
  if v_branch is null or not exists (
       select 1 from public.profiles p
        where p.user_id = p_user and p.branch_name = v_branch and p.pt_ticket is not null) then
    raise exception 'NOT_PT_MEMBER';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'BAD_ROWS';
  end if;
  if jsonb_array_length(p_rows) > 300 then
    raise exception 'TOO_MANY_ROWS';
  end if;

  for r in select value from jsonb_array_elements(p_rows) loop
    v_seen := v_seen + 1;
    if jsonb_typeof(r) <> 'object' or coalesce(r->>'at', '') !~ '^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$' then
      v_bad := v_bad + 1;
      continue;
    end if;
    begin
      v_at := (r->>'at')::timestamp at time zone 'Asia/Seoul';
    exception when others then
      v_bad := v_bad + 1;
      continue;
    end;
    if v_at > now() + interval '10 minutes' then
      v_bad := v_bad + 1;
      continue;
    end if;
    v_action := left(btrim(coalesce(r->>'action', '')), 60);
    v_content := left(btrim(coalesce(r->>'content', '')), 300);
    if v_action ~ '(매출|결제|환불)' or v_content ~ '[0-9]원' then
      v_money := v_money + 1;
      continue;
    end if;
    if v_action ~ '메모' or v_content ~ '(생년월일|전화번호|휴대폰|연락처|주소|이메일|비밀번호|성별|메모)' then
      v_private := v_private + 1;
      continue;
    end if;
    v_content := regexp_replace(v_content, '수업단가\s*[0-9,]+(\s*>\s*[0-9,]+)?', '수업단가 바뀜', 'g');
    m := regexp_match(v_content, '^(.*\S)\s*/\s*남은횟수\s*(\d+)\s*>\s*(\d+)');
    insert into public.broj_pt_logs (branch_name, member_user_id, log_at, service, action, content, reason, actor, note,
                                     ticket_name, before_remaining, after_remaining, fingerprint, broj_customer, fetched_by)
    values (v_branch, p_user, v_at,
            left(btrim(coalesce(r->>'service', '')), 40),
            v_action,
            v_content,
            nullif(nullif(left(btrim(coalesce(r->>'reason', '')), 200), ''), '-'),
            nullif(nullif(left(btrim(coalesce(r->>'actor', '')), 60), ''), '-'),
            nullif(nullif(left(btrim(coalesce(r->>'note', '')), 200), ''), '-'),
            case when m is not null then left(m[1], 120) end,
            case when m is not null then m[2]::integer end,
            case when m is not null then m[3]::integer end,
            md5(p_user::text || '|' || (r->>'at') || '|' || v_action || '|' || v_content),
            nullif(left(btrim(coalesce(p_customer, '')), 60), ''),
            nullif(left(btrim(coalesce(p_by, '')), 60), ''))
    on conflict (fingerprint) do nothing;
    get diagnostics v_n = row_count;
    v_added := v_added + v_n;
  end loop;

  return jsonb_build_object(
    'ok', true, 'added', v_added, 'seen', v_seen, 'bad', v_bad, 'money_skipped', v_money, 'private_skipped', v_private,
    'last_log_at', to_char((select max(l.log_at) from public.broj_pt_logs l
                             where l.branch_name = v_branch and l.member_user_id = p_user) at time zone 'Asia/Seoul',
                           'YYYY-MM-DD HH24:MI:SS'));
end $$;
revoke all on function public.broj_pt_log_add(text, uuid, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.broj_pt_log_add(text, uuid, jsonb, text, text) to service_role;

-- 화면 — 운영본부 근무자 카드 'PT' 탭 회원 줄 → 「브로제이 로그」
--   대표님 · 지점장(_ops_can_manage) = 지점 PT 회원 모두 / PT 위탁 코치 = 자기 PT 회원만
--   (그 회원의 PT 코치 _ops_pt_book_coach_of 가 나 · 또는 최근 120일 그 회원 차감 담당이 나). 금액 없음.
create or replace function public.ops_pt_broj_logs(p_branch text, p_member uuid, p_days integer default 60)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_manage boolean := public._ops_can_manage(v_uid, p_branch);
  v_mine uuid;
  v_days integer := least(greatest(coalesce(p_days, 60), 1), 400);
begin
  if v_uid is null then raise exception '로그인이 필요해요'; end if;
  if not v_manage then
    v_mine := public._ops_pt_my_staff(v_uid, p_branch);
    if v_mine is null then raise exception 'PT 자료를 볼 수 없어요'; end if;
    if not (public._ops_pt_book_coach_of(p_branch, p_member) is not distinct from v_mine
            or exists (select 1 from public.ops_pt_events e
                        where e.branch_name = p_branch and e.member_user_id = p_member
                          and e.coach_staff_id = v_mine and e.work_date >= v_today - 120)) then
      raise exception '담당 PT 회원의 로그만 볼 수 있어요';
    end if;
  end if;

  return jsonb_build_object(
    'branch', p_branch,
    'member_user_id', p_member,
    'member_name', public._ops_pt_member_name(p_branch, p_member),
    'days', v_days,
    'fetched_at', (select max(l.fetched_at) from public.broj_pt_logs l
                    where l.branch_name = p_branch and l.member_user_id = p_member),
    'branch_fetched_at', (select max(l.fetched_at) from public.broj_pt_logs l where l.branch_name = p_branch),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
               'at', to_char(x.log_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI:SS'),
               'service', x.service, 'action', x.action, 'content', x.content,
               'reason', x.reason, 'actor', x.actor,
               'ticket', x.ticket_name, 'before', x.before_remaining, 'after', x.after_remaining)
             order by x.log_at desc)
        from (select l.* from public.broj_pt_logs l
               where l.branch_name = p_branch and l.member_user_id = p_member
                 and l.log_at >= ((v_today - v_days)::timestamp at time zone 'Asia/Seoul')
               order by l.log_at desc
               limit 400) x), '[]'::jsonb));
end $$;
revoke all on function public.ops_pt_broj_logs(text, uuid, integer) from public, anon;
grant execute on function public.ops_pt_broj_logs(text, uuid, integer) to authenticated, service_role;

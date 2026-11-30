-- 보호자(어머님 · 아버님)가 직접 가입해 자녀 연결 요청 · 어머님이 아이 수강권 결제 · 데스크 수험표 원본 확인
-- (2026-11-30 대표님 「마이복서 153가입할때 어머니이면 어머니 가입할수있수 하자 그리고 어머님은 자녀 연동할수있게 해줘」 ·
--  「어머니가 가입할때 자녀 부모로 가입하고 어머니가 수험생 결제하면 아이에게 수강권이 들어가게 해줘」 → 계획 「그대로 만들어」 · 작업판 myboxer:membership)
--
-- ① 연결 요청(via 'parent_request'): 보호자가 아이 이름 + 아이 휴대폰 번호(아이가 가입할 때 쓴 번호)를 넣으면 승인된 회원 한 명을 찾아
--    「기다림(pending)」 연결을 만든다 — 아이가 앱에서 수락(guardian_respond 그대로)하거나, 미성년(또는 나이를 모름)이면 같은 지점
--    지도진이 회원 상세에서 확인(guardian_staff_confirm)해야 이어진다. 모르는 사람이 아이 출석 시각을 보지 못하게. 하루 10번까지 찾기.
-- ② 보호자 결제: 결제 함수(payssam-create-bill)가 body.for_member 로 연결된 아이 몫 주문을 만든다 — 주문 user_id = 아이 ·
--    payment_orders.paid_by = 결제한 사람(이 파일에서 칸 추가). 할인 판정(수험생 할인 트리거) · 수강권 반영은 아이 기준 그대로.
--    화면은 guardian_kid_pay 로 아이 지점 · 끝나는 날 · 열린 할인 상태를 읽는다(연결된 보호자만).
-- ③ 데스크 수험표 원본 확인(staff_exam_verify): 사진 없이 「확인됨」 수험표를 넣는다(사진 필수 제약에 '지도진이 확인한 것' 예외).
-- 새 함수 · 새 칸 · 새 표 · 제약 넓히기만. 지우는 문장 없음(제약 바꾸기만).

-- 1) 연결 길에 「보호자 요청」을 더한다
alter table public.guardian_links drop constraint if exists guardian_links_via_check;
alter table public.guardian_links add constraint guardian_links_via_check
  check (via = any (array['child_invite', 'desk_qr', 'parent_request']));

-- 찾기 기록 — 하루 10번까지(이름 · 번호를 돌려 가며 찾지 못하게). 화면에서는 안 읽는다(정책 없음 · 함수만)
create table if not exists public.guardian_link_tries (
  id          bigserial primary key,
  guardian_id uuid not null references auth.users(id) on delete cascade,
  found       boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists guardian_link_tries_recent on public.guardian_link_tries (guardian_id, created_at desc);
alter table public.guardian_link_tries enable row level security;

-- 2) 결제한 사람 (보호자가 아이 몫으로 낸 주문 — 회원 본인 결제면 비움)
alter table public.payment_orders
  add column if not exists paid_by uuid references auth.users(id) on delete set null;

-- 3) 수험표 사진 필수 — 지도진이 원본을 보고 확인한 것(확인됨 · 처리한 사람 있음)은 사진 없이
alter table public.membership_requests drop constraint if exists membership_requests_exam_doc_chk;
alter table public.membership_requests add constraint membership_requests_exam_doc_chk
  check (type <> 'exam' or doc_path is not null or (status = 'approved' and processed_by is not null));

-- 4) 보호자가 아이에게 연결 요청
create or replace function public.guardian_request_link(p_name text, p_phone text, p_relation text, p_my_name text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $function$
declare
  v_me uuid := auth.uid();
  v_conf jsonb := public._guardian_conf();
  v_rel text := coalesce(nullif(btrim(p_relation), ''), 'guardian');
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_name text := regexp_replace(coalesce(p_name, ''), '\s', '', 'g');
  v_my text := left(btrim(coalesce(p_my_name, '')), 20);
  v_tries int;
  v_ids uuid[];
  v_member uuid;
  v_existing public.guardian_links%rowtype;
  v_n int;
  v_max int := greatest(1, coalesce((v_conf->>'max_guardians')::int, 4));
  v_id uuid;
begin
  if v_me is null then raise exception '로그인이 필요해요'; end if;
  if not coalesce((v_conf->>'on')::boolean, true) then raise exception '지금은 보호자 연결을 쓸 수 없어요'; end if;
  if v_rel not in ('mom', 'dad', 'guardian') then raise exception '엄마 · 아빠 · 보호자 중에서 골라 주세요'; end if;
  if char_length(v_name) < 2 then raise exception '아이 이름을 적어 주세요'; end if;
  if v_phone !~ '^01[0-9]{8,9}$' then raise exception '아이 휴대폰 번호를 다시 확인해 주세요'; end if;

  select count(*) into v_tries
    from public.guardian_link_tries
   where guardian_id = v_me and created_at > now() - interval '1 day';
  if v_tries >= 10 then raise exception '오늘은 더 찾을 수 없어요 · 내일 다시 하거나 데스크에 말씀해 주세요'; end if;

  -- 보호자 이름 — 승인 전 계정(보호자만 쓰는 계정)이면 적은 이름으로. 아이 화면 「엄마 · ○○님」에 나간다
  if char_length(v_my) >= 2 then
    update public.profiles set name = v_my
     where user_id = v_me and not coalesce(is_approved, false) and not coalesce(is_staff, false);
  end if;

  select array_agg(p.user_id) into v_ids
    from public.profiles p
   where regexp_replace(coalesce(p.phone_number, ''), '\D', '', 'g') = v_phone
     and regexp_replace(coalesce(p.name, ''), '\s', '', 'g') = v_name
     and public._guardian_member_ok(p.user_id);
  insert into public.guardian_link_tries (guardian_id, found) values (v_me, coalesce(array_length(v_ids, 1), 0) = 1);

  if coalesce(array_length(v_ids, 1), 0) = 0 then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if array_length(v_ids, 1) > 1 then return jsonb_build_object('ok', false, 'code', 'many'); end if;
  v_member := v_ids[1];
  if v_member = v_me then return jsonb_build_object('ok', false, 'code', 'self'); end if;

  select * into v_existing from public.guardian_links
   where guardian_id = v_me and member_id = v_member and status in ('pending', 'active');
  if found then
    return jsonb_build_object('ok', true, 'already', true, 'status', v_existing.status, 'link_id', v_existing.id,
                              'name', public._guardian_name(v_member), 'minor', public._guardian_minor(v_member));
  end if;

  select count(*) into v_n from public.guardian_links where member_id = v_member and status in ('pending', 'active');
  if v_n >= v_max then raise exception '보호자는 %명까지 연결할 수 있어요', v_max; end if;

  insert into public.guardian_links (guardian_id, member_id, relation, via, status, created_by)
  values (v_me, v_member, v_rel, 'parent_request', 'pending', v_me)
  returning id into v_id;

  -- 보호자만 쓰는 계정 표시 (승인된 회원 · 지도진 계정은 그대로)
  update public.profiles set account_kind = 'guardian'
   where user_id = v_me and not coalesce(is_approved, false) and not coalesce(is_staff, false) and account_kind is null;

  perform public._guardian_notify(v_member, '보호자 연결 요청이 왔어요',
    public._guardian_rel_label(v_rel) || ' · ' || public._guardian_name(v_me)
      || '님이 연결을 요청했어요 · 수락하면 체육관에 온 시각과 운동 시간이 보여요',
    '/settings?guardian=1', true);

  return jsonb_build_object('ok', true, 'status', 'pending', 'link_id', v_id,
                            'name', public._guardian_name(v_member), 'minor', public._guardian_minor(v_member));
end;
$function$;

revoke all on function public.guardian_request_link(text, text, text, text) from public, anon;
grant execute on function public.guardian_request_link(text, text, text, text) to authenticated;

-- 5) 보호자 화면 — 내가 보낸 요청 중 기다리는 것
create or replace function public.guardian_my_requests()
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $function$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', l.id, 'relation', l.relation, 'name', public._guardian_name(l.member_id),
           'since', l.created_at, 'minor', public._guardian_minor(l.member_id))
           order by l.created_at desc), '[]'::jsonb)
    from public.guardian_links l
   where l.guardian_id = auth.uid()
     and l.status = 'pending';
$function$;

revoke all on function public.guardian_my_requests() from public, anon;
grant execute on function public.guardian_my_requests() to authenticated;

-- 6) 데스크 확인 — 미성년(또는 나이를 모르는) 회원에게 온 요청을 같은 지점 지도진이 보호자를 확인하고 잇는다.
--    성인 회원은 본인이 앱에서 수락해야 한다(2026-11-23 결정 그대로).
create or replace function public.guardian_staff_confirm(p_link uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $function$
declare
  l public.guardian_links%rowtype;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  select * into l from public.guardian_links where id = p_link for update;
  if not found then raise exception '요청을 찾을 수 없어요'; end if;
  if not public._guardian_staff_can(l.member_id) then raise exception '같은 지점 지도진만 확인할 수 있어요'; end if;
  if l.status <> 'pending' then return jsonb_build_object('ok', true, 'status', l.status); end if;
  if public._guardian_minor(l.member_id) is false then
    raise exception '성인 회원은 본인이 앱에서 수락해야 연결돼요';
  end if;
  update public.guardian_links set status = 'active', accepted_at = now() where id = p_link;
  perform public._guardian_notify(l.guardian_id, '보호자 연결이 이어졌어요',
    public._guardian_name(l.member_id) || ' 회원과 연결됐어요 · 체육관에 오면 알림이 가요', '/guardian', true);
  perform public._guardian_notify(l.member_id, '보호자가 연결됐어요',
    public._guardian_rel_label(l.relation) || ' · ' || public._guardian_name(l.guardian_id)
      || '님이 체육관에 온 시각과 운동 시간을 볼 수 있어요', '/settings?guardian=1', true);
  return jsonb_build_object('ok', true, 'status', 'active');
end;
$function$;

revoke all on function public.guardian_staff_confirm(uuid) from public, anon;
grant execute on function public.guardian_staff_confirm(uuid) to authenticated;

-- 7) 보호자 결제 화면 — 연결된 아이의 지점 · 끝나는 날 · 열린 할인 상태 (아이 기준 판정 = 결제 지킴과 같은 함수)
create or replace function public.guardian_kid_pay(p_member uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_me uuid := auth.uid();
  v_branch text;
  v_end date;
  v_promos jsonb;
begin
  if v_me is null then raise exception '로그인이 필요해요'; end if;
  if not exists (
    select 1 from public.guardian_links l
     where l.guardian_id = v_me and l.member_id = p_member and l.status = 'active'
  ) then
    raise exception '연결된 아이만 볼 수 있어요';
  end if;
  select p.branch_name, p.membership_end into v_branch, v_end from public.profiles p where p.user_id = p_member;
  select coalesce(jsonb_agg(jsonb_build_object(
           'key', c.key,
           'blocked', public._promo_block_reason(p_member, c.key, v_branch))), '[]'::jsonb)
    into v_promos
    from public.promo_campaigns c
   where c.is_active and now() between c.starts_at and c.ends_at;
  return jsonb_build_object(
    'ok', true,
    'name', public._guardian_name(p_member),
    'branch', v_branch,
    'membership_end', v_end,
    'promos', v_promos);
end;
$function$;

revoke all on function public.guardian_kid_pay(uuid) from public, anon;
grant execute on function public.guardian_kid_pay(uuid) to authenticated;

-- 8) 데스크 수험표 원본 확인 — 확인 중인 수험표가 있으면 「확인됨」으로, 없으면 사진 없이 「확인됨」 한 줄
--    (수험생 할인 판정 _promo_block_reason 이 그대로 받아들인다 · 알림 트리거는 '기다림'만 보내서 조용하다)
create or replace function public.staff_exam_verify(p_member uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $function$
declare
  v_me uuid := auth.uid();
  v_id uuid;
  v_branch text;
  v_name text;
begin
  if v_me is null then raise exception '로그인이 필요해요'; end if;
  if not public._guardian_staff_can(p_member) then raise exception '같은 지점 지도진만 확인할 수 있어요'; end if;
  if exists (
    select 1
      from public.membership_requests r
      join public.promo_campaigns c on c.proof_type = r.type and c.is_active and now() between c.starts_at and c.ends_at
     where r.user_id = p_member and r.type = 'exam' and r.status = 'approved' and r.created_at >= c.starts_at
  ) then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  update public.membership_requests
     set status = 'approved', processed_at = now(), processed_by = v_me
   where user_id = p_member and type = 'exam' and status = 'pending'
  returning id into v_id;
  if v_id is not null then
    return jsonb_build_object('ok', true, 'id', v_id, 'from_pending', true);
  end if;
  select p.branch_name, coalesce(nullif(btrim(p.nickname), ''), nullif(btrim(p.name), ''))
    into v_branch, v_name
    from public.profiles p where p.user_id = p_member;
  insert into public.membership_requests (user_id, branch_name, type, status, member_name, reason, processed_at, processed_by)
  values (p_member, v_branch, 'exam', 'approved', v_name, '데스크에서 수험표 원본 확인', now(), v_me)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$function$;

revoke all on function public.staff_exam_verify(uuid) from public, anon;
grant execute on function public.staff_exam_verify(uuid) to authenticated;

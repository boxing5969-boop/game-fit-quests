-- 👦 만 13세 이하 회원(키즈)과의 새 대화는 코치님 · 본사만 연다 (2026-12-15 대표님 「그래 그렇게 하자」 · 문서 89)
-- 키즈 화면은 메시지 단추를 숨기기만 해서, 서버는 같은 지점 14세 이상 회원이 아이에게 대화 요청을 열 수 있었다
-- (12/15 검수 실측: 선릉 102 · 칠금 23명 · 지금까지 아이가 낀 대화는 본사가 연 3개 · 아이 답 0).
-- 바뀌는 것
--   · _dm_start_reason — 회원끼리 새 대화에서 둘 중 한 명이라도 키즈면 'kids_staff_only' (dm_peer · dm_send 가 쓴다)
--   · _dm_reason_text — 그 이유의 글
--   · dm_people — 그 줄을 흐리게(closed · 누르면 막히는 줄)
--   코치님 · 본사(hq)와의 대화, 이미 있는 대화는 그대로. 나이 규칙은 앱 src/lib/kids153.ts 와 같다.
-- 함수 본문은 운영 DB 의 지금 정의(= 20260930073749 · 20260930083146, 어긋남 점검 0) 위에 고쳤다.

-- 👦 만 나이(한국 시간) — 앱 src/lib/kids153.ts kidsAgeOf 와 같은 규칙(같은 모양을 읽고 같은 값):
--   "2014-03-05" · "20140305" · "2014.3.5" · "2014/03/05" · "2014. 3. 5." · 뒤에 시각 · "140305"(YYMMDD). 못 읽으면 null.
create or replace function public._kids_age(p_birth text)
returns integer
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v text := btrim(coalesce(p_birth, ''));
  m text[];
  y int;
  mo int;
  d int;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  ty int := extract(year from v_today)::int;
  tm int := extract(month from v_today)::int;
  td int := extract(day from v_today)::int;
  v_age int;
begin
  m := regexp_match(v, '^(\d{4})[-./\s]+(\d{1,2})[-./\s]+(\d{1,2})\.?(?:[T\s].*)?$');
  if m is null then
    m := regexp_match(v, '^(\d{4})(\d{2})(\d{2})(?:[T\s].*)?$');
  end if;
  if m is not null then
    y := m[1]::int;
    mo := m[2]::int;
    d := m[3]::int;
  else
    m := regexp_match(v, '^(\d{2})(\d{2})(\d{2})$');
    if m is null then
      return null;
    end if;
    y := case when m[1]::int <= ty % 100 then 2000 + m[1]::int else 1900 + m[1]::int end;
    mo := m[2]::int;
    d := m[3]::int;
  end if;
  if y < 1920 or mo < 1 or mo > 12 or d < 1 or d > 31 then
    return null;
  end if;
  v_age := ty - y;
  if tm < mo or (tm = mo and td < d) then
    v_age := v_age - 1;
  end if;
  return case when v_age >= 0 and v_age < 120 then v_age end;
end
$$;

-- 👦 키즈 회원 — 만 5~13세(5세 미만은 생년 입력 실수로 본다 · 앱 KIDS_MIN_AGE · KIDS_MAX_AGE) · 운영진(is_staff) 빼고
create or replace function public._is_kids_member(p_user uuid)
returns boolean
language sql
stable security definer
set search_path = public, pg_temp
as $$
  select coalesce((
    select not coalesce(p.is_staff, false) and coalesce(public._kids_age(p.birth_date) between 5 and 13, false)
      from public.profiles p
     where p.user_id = p_user
  ), false);
$$;

-- 안쪽 도우미 — 회원 화면에서 바로 부르지 않는다(누가 아이인지 물어보는 길을 열지 않게). 쓰는 곳은 SECURITY DEFINER 함수뿐
revoke all on function public._kids_age(text) from public, anon, authenticated;
revoke all on function public._is_kids_member(uuid) from public, anon, authenticated;

create or replace function public._dm_start_reason(p_me uuid, p_to uuid)
returns text
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  v_reason text;
  v_mk text;
  v_ok text;
  v_mb text;
  v_ob text;
begin
  if p_to is null or p_to = p_me then
    return 'self';
  end if;
  -- 누구에게 보낼 수 있는지부터 (다른 지점·본사·차단 — 이 경우 상대 정보를 돌려주지 않는다)
  v_mk := public._dm_kind(p_me);
  if v_mk is null then
    return 'not_member';
  end if;
  v_ok := public._dm_kind(p_to);
  if v_ok is null then
    return 'target_unavailable';
  end if;
  -- 본사가 아니면 같은 지점끼리만. 회원·코치님이 본사 계정에 먼저 말을 걸 수는 없다(본사가 보낸 대화에는 답장한다)
  if v_mk <> 'hq' then
    if v_ok = 'hq' then
      return 'target_unavailable';
    end if;
    select p.branch_name into v_mb from public.profiles p where p.user_id = p_me;
    select p.branch_name into v_ob from public.profiles p where p.user_id = p_to;
    if nullif(btrim(v_mb), '') is null or v_ob is distinct from v_mb then
      return 'other_branch';
    end if;
  end if;
  -- 👦 만 13세 이하 회원(키즈)과의 새 대화는 코치님 · 본사만 연다 — 회원끼리는 둘 중 한 명이라도 키즈면 막는다
  --    (2026-12-15 대표님 「그래 그렇게 하자」 · 문서 89). 이미 있는 대화는 그대로.
  if v_mk = 'member' and v_ok = 'member'
     and (public._is_kids_member(p_me) or public._is_kids_member(p_to)) then
    return 'kids_staff_only';
  end if;
  if exists (select 1 from public.dm_blocks b where b.blocker = p_to and b.blocked = p_me) then
    return 'unavailable';
  end if;
  if exists (select 1 from public.dm_blocks b where b.blocker = p_me and b.blocked = p_to) then
    return 'you_blocked';
  end if;
  -- 그다음 내 상태 (제한·처음 아이디)
  v_reason := public._dm_self_reason(p_me);
  if v_reason is not null then
    return v_reason;
  end if;
  if v_mk = 'member' and v_ok = 'member'
     and exists (select 1 from public.dm_settings s where s.user_id = p_to and not s.allow_requests) then
    return 'target_closed';
  end if;
  if v_mk = 'member'
     and (select count(*) from public.dm_threads t
           where t.initiator = p_me and t.created_at > now() - interval '1 day') >= 10 then
    return 'too_many_requests';
  end if;
  return null;
end;
$$;

create or replace function public._dm_reason_text(p_code text)
returns text
language sql immutable
set search_path = public, pg_temp
as $$
  select case p_code
    when 'self' then '나에게는 메시지를 보낼 수 없어요'
    when 'not_member' then '지점 회원·코치님만 메시지를 쓸 수 있어요'
    when 'suspended' then '신고 처리로 메시지 보내기가 잠시 제한됐어요'
    when 'change_credentials' then '처음 받은 아이디·비밀번호(전화번호)를 바꾸면 메시지를 보낼 수 있어요'
    when 'you_blocked' then '차단한 회원이에요 — 차단을 풀면 메시지를 보낼 수 있어요'
    when 'unavailable' then '지금은 이 회원에게 메시지를 보낼 수 없어요'
    when 'target_unavailable' then '메시지를 받을 수 없는 계정이에요'
    when 'other_branch' then '같은 지점 회원·코치님께만 메시지를 보낼 수 있어요'
    when 'target_closed' then '이 회원은 지금 메시지 요청을 받지 않아요'
    when 'too_many_requests' then '새 대화는 하루 10명까지 시작할 수 있어요 — 내일 다시 보내 주세요'
    when 'awaiting_accept' then '상대가 수락하면 대화를 이어 갈 수 있어요'
    when 'kids_staff_only' then '만 13세 이하 회원과의 메시지는 코치님 · 본사만 열 수 있어요'
    else null
  end;
$$;

create or replace function public.dm_people(p_search text default null, p_limit integer default 40)
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  v_me uuid := auth.uid();
  v_kind text;
  v_all boolean;
  v_branch text;
  v_pat text;
  v_limit integer := greatest(1, least(coalesce(p_limit, 40), 100));
  v_rows jsonb;
  v_reason text;
  v_me_kid boolean := false;
begin
  if v_me is null then
    raise exception '로그인이 필요해요';
  end if;
  v_kind := public._dm_kind(v_me);
  v_all := v_kind = 'hq';
  -- 👦 내가 키즈(만 5~13세 회원)면 회원 줄은 모두 흐리게 — 새 대화는 코치님 · 본사만 (2026-12-15 · 문서 89)
  v_me_kid := v_kind = 'member' and public._is_kids_member(v_me);
  select p.branch_name into v_branch from public.profiles p where p.user_id = v_me;
  v_reason := public._dm_self_reason(v_me);
  if v_kind is null or (not v_all and nullif(btrim(v_branch), '') is null) then
    return jsonb_build_object('branch', v_branch, 'all_branches', false, 'rows', '[]'::jsonb,
                              'reason', coalesce(v_reason, 'not_member'),
                              'reason_text', public._dm_reason_text(coalesce(v_reason, 'not_member')));
  end if;
  if nullif(btrim(coalesce(p_search, '')), '') is not null then
    v_pat := '%' || replace(replace(replace(btrim(p_search), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  -- 사람마다 _dm_kind·_dm_display 를 부르면 전 지점(본사) 목록이 2초 가까이 걸려서, 같은 규칙을 한 번에 계산한다.
  -- 규칙은 _dm_kind(누구인가) · _dm_display(보이는 이름)와 같아야 한다 (롤백 테스트로 전체 계정 대조).
  select coalesce(jsonb_agg(jsonb_build_object(
           'user_id', c.user_id,
           'display', c.disp,
           'kind', c.kind,
           'branch', c.branch_name,
           'rank', case when c.kind = 'coach' then 'champion' else lower(coalesce(c.current_rank, 'white')) end,
           'level', coalesce(c.current_level, 1),
           'avatar_url', c.avatar_url,
           'thread_id', c.thread_id,
           -- 회원끼리 새 대화인데 상대가 '메시지 요청 받기'를 꺼 둠 — 목록에서 흐리게 (누르면 막히는 줄)
           -- 👦 키즈(만 5~13세)와 회원 사이 새 대화도 흐리게 — 코치님 · 본사만 연다 (2026-12-15 · 문서 89)
           'closed', v_kind = 'member' and c.kind = 'member' and c.thread_id is null
                     and (c.allow_requests is false or v_me_kid
                          or coalesce(public._kids_age(c.birth_date) between 5 and 13, false))
         ) order by c.ord_kind, c.ord_app, c.last_at desc nulls last, c.disp), '[]'::jsonb)
    into v_rows
    from (
      select k.user_id, k.branch_name, k.avatar_url, k.kind, k.disp, k.birth_date,
             mp.current_rank::text as current_rank, mp.current_level,
             t.id as thread_id, ds.allow_requests,
             case k.kind when 'coach' then 0 when 'member' then 1 else 2 end as ord_kind,
             case when u.last_sign_in_at is not null then 0 else 1 end as ord_app,
             la.last_at
        from (
          select b.*,
                 case when b.kind = 'coach' then
                        btrim(coalesce(nullif(btrim(b.name), ''), nullif(btrim(b.nickname), ''), '') || ' ' ||
                              case when right(b.title, 1) = '님' then b.title else b.title || '님' end)
                      else coalesce(nullif(btrim(b.nickname), ''), nullif(btrim(b.name), ''), '익명 복서')
                 end as disp
            from (
              select p.user_id, p.branch_name, p.avatar_url, p.name, p.nickname, p.is_test_account, p.birth_date,
                     coalesce(nullif(btrim(p.staff_title), ''),
                              case when rr.has_bm then '지점장' when rr.has_coach then '코치' end, '코치') as title,
                     case
                       when rr.has_hq then 'hq'
                       when coalesce(p.is_staff, false) or rr.has_coach then 'coach'
                       when coalesce(p.is_approved, false) and not coalesce(p.is_test_account, false)
                            and (p.membership_end is not null
                                 or exists (select 1 from public.attendance_logs a
                                             where a.user_id = p.user_id and a.method in ('broj', 'face'))) then 'member'
                       when coalesce(p.is_test_account, false) and coalesce(p.is_approved, false) then 'member'
                     end as kind
                from public.profiles p
                left join lateral (
                  select coalesce(bool_or(ur.role in ('super_admin', 'admin')), false) as has_hq,
                         coalesce(bool_or(ur.role in ('coach', 'branch_manager')), false) as has_coach,
                         coalesce(bool_or(ur.role = 'branch_manager'), false) as has_bm
                    from public.user_roles ur where ur.user_id = p.user_id
                ) rr on true
               where p.user_id <> v_me
                 and (v_all or p.branch_name = v_branch)
            ) b
        ) k
        left join public.member_progress mp on mp.user_id = k.user_id
        left join auth.users u on u.id = k.user_id
        left join public.dm_settings ds on ds.user_id = k.user_id
        left join public.dm_threads t on t.user_a = least(v_me, k.user_id) and t.user_b = greatest(v_me, k.user_id)
        left join lateral (
          select max(a.checked_in_at) as last_at from public.attendance_logs a where a.user_id = k.user_id
        ) la on true
       where k.kind is not null
         and (v_all or k.kind <> 'hq')
         and (v_all or not coalesce(k.is_test_account, false))
         and not exists (select 1 from public.dm_blocks bl
                          where (bl.blocker = v_me and bl.blocked = k.user_id)
                             or (bl.blocker = k.user_id and bl.blocked = v_me))
         and (v_pat is null or k.disp ilike v_pat escape '\')
       order by ord_kind, ord_app, la.last_at desc nulls last, k.disp
       limit v_limit
    ) c;

  return jsonb_build_object(
    'branch', v_branch,
    'all_branches', v_all,
    'rows', v_rows,
    'reason', v_reason,
    'reason_text', public._dm_reason_text(v_reason)
  );
end;
$$;

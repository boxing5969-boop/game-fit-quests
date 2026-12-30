-- 153 대표선수단 「모임 공지」 — 코치님이 합동훈련 · 모임을 올리고, 대회 신청 회원이 「갈게요 · 못 가요」를 누른다
-- (2026-12-30 16:31 대표님 「앱에서 소통하자 … 대회 메뉴에 합동훈련 공지할테니 …
--  대회 메뉴에 코치님이 모임 공지 올릴수있는 기능 만들어줘」 · 문서 86 · 작업판 myboxer:team153)
--
--   새 표 2 · 새 함수만. 기존 표 · 함수의 동작은 바꾸지 않는다(미리보기 단계 규칙).
--
--   team153_meet_list(event)                             회원 · 운영진  모임 목록. 대회를 신청한 회원과 코치진만 본다(그 밖은 can_see = false)
--                                                        코치진에게는 사람마다 답 · 앱 연결 · 휴대폰 알림이 켜졌는지까지
--   team153_meet_save(event, id, title, starts, ends, place, body, capacity)
--                                                        코치진        올리기 → 신청 회원 모두에게 알림 / 고치기(내 것 · 대표님 · 관리자는 모두)
--                                                                      날짜 · 시간 · 장소가 바뀌면 다시 알림(올린 코치님께도). 글만 고치면 조용히
--   team153_meet_answer(id, answer, note)                신청 회원     yes 갈게요 · no 못 가요(다시 누르면 바뀐다). 한마디(40자)는 코치진만 본다
--   team153_meet_set(id, status)                         올린 코치님 · 대표님 · 관리자  closed 그만 받기 · open 다시 받기 · canceled 취소(모두에게 알림)
--   team153_meet_nudge(id, to)                           올린 코치님 · 대표님 · 관리자  none 아직 답 없는 사람(바뀌기 전에 답한 사람도) · yes 오기로 한 사람에게 다시 알리기(6시간에 한 번)
--
--   알림은 다른 대표선수단 알림과 같은 길(notifications → push-send). 밤 10시 ~ 아침 7시는 휴대폰을 울리지 않고 알림함에만.

-- ── 표 ──────────────────────────────────────────────────────────────────────────────────
create table if not exists public.team153_meets (
  id            uuid primary key default gen_random_uuid(),
  event         text not null references public.event_entry_events(slug) on delete cascade,
  author        uuid references auth.users(id) on delete set null,
  title         text not null check (char_length(title) between 1 and 30),
  starts_at     timestamptz not null,
  ends_at       timestamptz check (ends_at is null or ends_at > starts_at),
  place         text not null check (char_length(place) between 1 and 40),
  body          text check (body is null or char_length(body) between 1 and 400),
  capacity      smallint check (capacity is null or capacity between 2 and 100),
  status        text not null default 'open' check (status in ('open', 'closed', 'canceled')),
  moved_at      timestamptz,
  told_at       timestamptz,
  nudge_none_at timestamptz,
  nudge_yes_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists team153_meets_event on public.team153_meets (event, starts_at);
alter table public.team153_meets enable row level security;
revoke all on public.team153_meets from anon, authenticated;

create table if not exists public.team153_meet_answers (
  meet_id    uuid not null references public.team153_meets(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  answer     text not null check (answer in ('yes', 'no')),
  note       text check (note is null or char_length(note) between 1 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (meet_id, user_id)
);
create index if not exists team153_meet_answers_user on public.team153_meet_answers (user_id);
alter table public.team153_meet_answers enable row level security;
revoke all on public.team153_meet_answers from anon, authenticated;

-- ── 안쪽 도움 함수 ───────────────────────────────────────────────────────────────────────
-- 여러 줄 글 다듬기: 줄바꿈은 두고 다른 조절 글자는 띄어쓰기로 · 빈 줄은 하나까지 · n 자까지
create or replace function public._team153_lines(p text, n int)
returns text
language sql
immutable
set search_path to 'public', 'pg_temp'
as $$
  select nullif(btrim(left(btrim(
           regexp_replace(
             regexp_replace(
               regexp_replace(replace(replace(coalesce(p, ''), E'\r\n', E'\n'), E'\r', E'\n'),
                              '[\u0001-\u0009\u000B-\u001F\u007F]', ' ', 'g'),
               ' *\n *', E'\n', 'g'),
             '\n{3,}', E'\n\n', 'g'),
         E' \n'), n), E' \n'), '')
$$;

-- "1월 9일(토) 오후 2시 30분~4시" · 오전에서 오후로 넘어가면 "오전 11시~오후 1시" — 화면(lib/team153Meet meetWhen)과 같은 말
create or replace function public._team153_when(p_start timestamptz, p_end timestamptz default null)
returns text
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  select extract(month from k.s)::int || '월 ' || extract(day from k.s)::int || '일('
         || (array['일', '월', '화', '수', '목', '금', '토'])[extract(dow from k.s)::int + 1] || ') '
         || case when k.sh < 12 then '오전 ' else '오후 ' end
         || case when k.sh % 12 = 0 then 12 else k.sh % 12 end || '시'
         || case when k.sm > 0 then ' ' || k.sm || '분' else '' end
         || case when p_end is null then ''
                 else '~' || case when (k.sh < 12) = (k.eh < 12) then '' when k.eh < 12 then '오전 ' else '오후 ' end
                      || case when k.eh % 12 = 0 then 12 else k.eh % 12 end || '시'
                      || case when k.em > 0 then ' ' || k.em || '분' else '' end end
    from (select t.s, extract(hour from t.s)::int as sh, extract(minute from t.s)::int as sm,
                 extract(hour from t.e)::int as eh, extract(minute from t.e)::int as em
            from (select p_start at time zone 'Asia/Seoul' as s, p_end at time zone 'Asia/Seoul' as e) t) k
$$;

-- 대회를 신청한(취소 안 한) 회원 중 앱 계정과 이어진 사람
create or replace function public._team153_entrants(p_slug text)
returns uuid[]
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select coalesce(array_agg(distinct e.user_id), '{}'::uuid[])
    from public.event_entries e
   where e.event = p_slug and e.status <> 'canceled' and e.user_id is not null
$$;

-- 여러 사람에게 알림 한 줄씩(한 번에 넣어 휴대폰 발송도 한 번) — 실패해도 본 일은 막지 않되, 실패했다고 돌려준다
--   told 알림함에 들어간 사람 · push 그중 휴대폰 알림을 켠 사람(밤이면 0) · quiet 밤 10시 ~ 아침 7시 · failed 알림을 넣지 못함
create or replace function public._team153_tell(p_uids uuid[], p_title text, p_body text, p_link text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_h     int := extract(hour from now() at time zone 'Asia/Seoul')::int;
  v_quiet boolean := v_h >= 22 or v_h < 7;
  v_told  int := 0;
  v_push  int := 0;
  v_fail  boolean := false;
begin
  begin
    insert into public.notifications (user_id, title, body, link, pushed_at)
    select distinct u, p_title, p_body, p_link, case when v_quiet then now() end
      from unnest(coalesce(p_uids, '{}'::uuid[])) as t(u)
     where u is not null;
    get diagnostics v_told = row_count;
  exception when others then
    v_told := 0;
    v_fail := true;
    raise warning '_team153_tell: % %', sqlstate, sqlerrm;
  end;
  if v_told > 0 and not v_quiet then
    select count(distinct s.user_id) into v_push
      from public.push_subscriptions s
     where s.active and s.user_id = any(p_uids);
  end if;
  return jsonb_build_object('told', v_told, 'push', v_push, 'quiet', v_quiet, 'failed', v_fail);
end $$;

-- 모임 한 칸 → 화면용. 이름은 명단(team153_roster)과 같은 기준 · 「명단에서 숨기기」를 켠 사람은 코치진과 본인에게만
create or replace function public._team153_meet_json(m public.team153_meets, p_uid uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_admin boolean := public._team153_is_admin(p_uid);
  v_staff boolean := public._team153_is_staff(p_uid);
  v_all   uuid[] := public._team153_entrants(m.event);
begin
  return jsonb_build_object(
    'id', m.id, 'title', m.title, 'starts_at', m.starts_at, 'ends_at', m.ends_at,
    'place', m.place, 'body', m.body, 'capacity', m.capacity, 'status', m.status,
    'mine', m.author is not distinct from p_uid,
    'can_edit', v_admin or (v_staff and m.author is not distinct from p_uid),
    'author_name', coalesce((select coalesce(nullif(btrim(p.nickname), ''), nullif(btrim(p.name), ''))
                               from public.profiles p where p.user_id = m.author and p.merged_into is null
                              order by p.created_at limit 1), '153'),
    'author_ceo', m.author is not null and public.has_role(m.author, 'super_admin'::public.app_role),
    'yes', (select count(*) from public.team153_meet_answers a where a.meet_id = m.id and a.answer = 'yes' and a.user_id = any(v_all)),
    'no',  (select count(*) from public.team153_meet_answers a where a.meet_id = m.id and a.answer = 'no'  and a.user_id = any(v_all)),
    'moved_at', m.moved_at,
    'my',  (select jsonb_build_object('a', a.answer, 'n', a.note, 'at', a.updated_at)
              from public.team153_meet_answers a where a.meet_id = m.id and a.user_id = p_uid),
    'going', (select coalesce(jsonb_agg(jsonb_build_object(
                       'user_id', x.user_id, 'name', x.name, 'avatar_url', x.avatar_url, 'me', x.user_id = p_uid)
                       order by x.at, x.user_id), '[]'::jsonb)
                from (select distinct on (a.user_id) a.user_id, a.created_at as at, p.avatar_url,
                             coalesce(nullif(btrim(p.nickname), ''), nullif(btrim(p.name), ''), '복서') as name
                        from public.team153_meet_answers a
                        join public.profiles p on p.user_id = a.user_id and p.merged_into is null
                        left join public.team153_prefs f on f.user_id = a.user_id and f.event = m.event
                       where a.meet_id = m.id and a.answer = 'yes' and a.user_id = any(v_all)
                         and (not coalesce(f.hide_public, false) or a.user_id = p_uid or v_staff)
                       order by a.user_id, p.created_at) x),
    -- 아래는 코치진만: 사람마다 답 · 한마디 · 알린 때
    'author_id', case when v_staff then m.author end,
    'replies', case when v_staff then
                 (select coalesce(jsonb_agg(jsonb_build_object('user_id', a.user_id, 'a', a.answer, 'n', a.note, 'at', a.updated_at)
                                            order by a.updated_at), '[]'::jsonb)
                    from public.team153_meet_answers a where a.meet_id = m.id and a.user_id = any(v_all)) end,
    'told_at', case when v_staff then m.told_at end,
    'nudge_none_at', case when v_staff then m.nudge_none_at end,
    'nudge_yes_at', case when v_staff then m.nudge_yes_at end);
end $$;

-- ── 목록 ────────────────────────────────────────────────────────────────────────────────
create or replace function public.team153_meet_list(p_event text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid    uuid := auth.uid();
  v_cfg    jsonb := public._team153_cfg();
  v_slug   text := public._team153_slug(p_event, v_cfg);
  v_staff  boolean;
  v_entry  boolean;
  v_list   jsonb;
  v_people jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'LOGIN');
  end if;
  if not public._team153_live(v_cfg) then
    return jsonb_build_object('ok', true, 'on', false, 'meets', '[]'::jsonb);
  end if;
  v_staff := public._team153_is_staff(v_uid);
  v_entry := v_uid = any(public._team153_entrants(v_slug));
  if not v_staff and not v_entry then
    return jsonb_build_object('ok', true, 'on', true, 'can_see', false, 'can_write', false, 'can_answer', false, 'meets', '[]'::jsonb);
  end if;

  -- 회원은 어제 것까지 · 코치진은 지난 30일 것까지
  select coalesce(jsonb_agg(public._team153_meet_json(m, v_uid) order by m.starts_at, m.created_at), '[]'::jsonb)
    into v_list
    from public.team153_meets m
   where m.event = v_slug
     and m.starts_at > now() - case when v_staff then interval '30 days' else interval '1 day' end;

  if v_staff then
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', e.id, 'name', e.name, 'branch', e.branch_name, 'user_id', e.user_id,
             'push', e.user_id is not null and exists (select 1 from public.push_subscriptions s
                                                        where s.user_id = e.user_id and s.active))
             order by e.branch_name, e.name), '[]'::jsonb)
      into v_people
      from public.event_entries e
     where e.event = v_slug and e.status <> 'canceled';
  end if;

  return jsonb_build_object('ok', true, 'on', true, 'can_see', true, 'can_write', v_staff, 'can_answer', v_entry,
                            'meets', v_list, 'people', v_people);
end $$;

-- ── 코치진: 올리기 · 고치기 ─────────────────────────────────────────────────────────────
create or replace function public.team153_meet_save(
  p_event    text,
  p_id       uuid,
  p_title    text,
  p_starts   timestamptz,
  p_ends     timestamptz,
  p_place    text,
  p_body     text,
  p_capacity int default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid    uuid := auth.uid();
  v_cfg    jsonb := public._team153_cfg();
  v_slug   text := public._team153_slug(p_event, v_cfg);
  v_admin  boolean;
  v_title  text := public._team153_clean(p_title, 30);
  v_place  text := public._team153_clean(p_place, 40);
  v_body   text := public._team153_lines(p_body, 400);
  v_old    public.team153_meets;
  v_row    public.team153_meets;
  v_all    uuid[];
  v_moved  boolean := false;
  v_sent   jsonb := jsonb_build_object('told', 0, 'push', 0, 'quiet', false, 'failed', false);
  v_name   text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'LOGIN');
  end if;
  if not public._team153_is_staff(v_uid) then
    return jsonb_build_object('ok', false, 'error', 'FORBIDDEN');
  end if;
  if not public._team153_live(v_cfg) then
    return jsonb_build_object('ok', false, 'error', 'OFF');
  end if;
  if v_title is null or v_place is null or p_starts is null then
    return jsonb_build_object('ok', false, 'error', 'EMPTY');
  end if;
  if p_starts > now() + interval '180 days'
     or (p_ends is not null and (p_ends <= p_starts or p_ends > p_starts + interval '24 hours')) then
    return jsonb_build_object('ok', false, 'error', 'BAD_TIME');
  end if;
  if p_capacity is not null and p_capacity not between 2 and 100 then
    return jsonb_build_object('ok', false, 'error', 'BAD_CAP');
  end if;
  v_admin := public._team153_is_admin(v_uid);
  v_all := public._team153_entrants(v_slug);

  if p_id is null then
    if p_starts < now() then
      return jsonb_build_object('ok', false, 'error', 'PAST');
    end if;
    -- 두 번 눌리거나 끊겼다 다시 보내도 같은 모임은 하나 · 알림도 한 번
    perform pg_advisory_xact_lock(hashtextextended('team153_meet:' || v_uid::text, 0));
    select * into v_row from public.team153_meets m
     where m.event = v_slug and m.author = v_uid and m.title = v_title and m.starts_at = p_starts and m.place = v_place
       and m.status <> 'canceled' and m.created_at > now() - interval '10 minutes'
     order by m.created_at desc limit 1;
    if v_row.id is not null then
      return jsonb_build_object('ok', true, 'meet', public._team153_meet_json(v_row, v_uid), 'sent', v_sent, 'again', true);
    end if;
    if (select count(*) from public.team153_meets m
         where m.event = v_slug and m.author = v_uid and m.status <> 'canceled' and m.starts_at > now()) >= 10 then
      return jsonb_build_object('ok', false, 'error', 'LIMIT');
    end if;
    insert into public.team153_meets (event, author, title, starts_at, ends_at, place, body, capacity, told_at)
    values (v_slug, v_uid, v_title, p_starts, p_ends, v_place, v_body, p_capacity, now())
    returning * into v_row;
    v_sent := public._team153_tell(array_remove(v_all, v_uid),
      '모임 공지 · ' || v_title,
      public._team153_when(v_row.starts_at, v_row.ends_at) || ' · ' || v_place || '. 올 수 있는지 눌러 주세요',
      '/team?meet=' || v_row.id);
    -- 대표님 · 관리자에게도 한 줄(올린 사람 · 대회 신청 회원으로 이미 받은 사람은 빼고)
    v_name := coalesce((select coalesce(nullif(btrim(p.nickname), ''), nullif(btrim(p.name), ''))
                          from public.profiles p where p.user_id = v_uid and p.merged_into is null
                         order by p.created_at limit 1), '코치님');
    perform public._team153_tell(
      (select array_agg(distinct ur.user_id) from public.user_roles ur
        where ur.role::text in ('super_admin', 'admin') and ur.user_id <> v_uid and not (ur.user_id = any(v_all))),
      v_name || ' 코치님이 모임을 올렸어요',
      v_title || ' · ' || public._team153_when(v_row.starts_at, v_row.ends_at) || ' · ' || v_place,
      '/team?meet=' || v_row.id);
  else
    select * into v_old from public.team153_meets m where m.id = p_id and m.event = v_slug for update;
    if v_old.id is null or not (v_admin or v_old.author is not distinct from v_uid) then
      return jsonb_build_object('ok', false, 'error', 'NOT_FOUND');
    end if;
    if v_old.status = 'canceled' then
      return jsonb_build_object('ok', false, 'error', 'CANCELED');
    end if;
    if v_old.starts_at < now() then
      return jsonb_build_object('ok', false, 'error', 'STARTED');
    end if;
    if p_starts < now() then
      return jsonb_build_object('ok', false, 'error', 'PAST');
    end if;
    if p_capacity is not null and p_capacity < (select count(*) from public.team153_meet_answers a
                                                 where a.meet_id = p_id and a.answer = 'yes' and a.user_id = any(v_all)) then
      return jsonb_build_object('ok', false, 'error', 'CAP_UNDER');
    end if;
    v_moved := v_old.starts_at <> p_starts or v_old.ends_at is distinct from p_ends or v_old.place <> v_place;
    update public.team153_meets m
       set title = v_title, starts_at = p_starts, ends_at = p_ends, place = v_place, body = v_body, capacity = p_capacity,
           moved_at = case when v_moved then now() else m.moved_at end,
           told_at = case when v_moved then now() else m.told_at end, updated_at = now()
     where m.id = p_id
    returning * into v_row;
    if v_moved then
      v_sent := public._team153_tell(array_remove(array_append(v_all, v_row.author), v_uid),
        '모임이 바뀌었어요 · ' || v_title,
        public._team153_when(v_row.starts_at, v_row.ends_at) || ' · ' || v_place || '. 다시 확인해 주세요',
        '/team?meet=' || v_row.id);
    end if;
  end if;

  return jsonb_build_object('ok', true, 'meet', public._team153_meet_json(v_row, v_uid), 'sent', v_sent, 'moved', v_moved);
end $$;

-- ── 신청 회원: 갈게요 · 못 가요 ─────────────────────────────────────────────────────────
create or replace function public.team153_meet_answer(p_id uuid, p_answer text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid    uuid := auth.uid();
  v_cfg    jsonb := public._team153_cfg();
  v_answer text := nullif(lower(btrim(coalesce(p_answer, ''))), '');
  v_note   text := public._team153_clean(p_note, 40);
  v_row    public.team153_meets;
  v_before public.team153_meet_answers;
  v_all    uuid[];
  v_name   text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'LOGIN');
  end if;
  if not public._team153_live(v_cfg) then
    return jsonb_build_object('ok', false, 'error', 'OFF');
  end if;
  if v_answer is null or v_answer not in ('yes', 'no') then
    return jsonb_build_object('ok', false, 'error', 'BAD_ANSWER');
  end if;
  -- 줄을 잠가 두고 센다 — 마지막 한 자리에 둘이 같이 들어오지 않게
  select * into v_row from public.team153_meets m where m.id = p_id for update;
  if v_row.id is null then
    return jsonb_build_object('ok', false, 'error', 'NOT_FOUND');
  end if;
  v_all := public._team153_entrants(v_row.event);
  if not (v_uid = any(v_all)) then
    return jsonb_build_object('ok', false, 'error', 'NO_ENTRY');
  end if;
  if v_row.status = 'canceled' then
    return jsonb_build_object('ok', false, 'error', 'CANCELED');
  end if;
  if v_row.starts_at < now() then
    return jsonb_build_object('ok', false, 'error', 'STARTED');
  end if;
  select * into v_before from public.team153_meet_answers a where a.meet_id = p_id and a.user_id = v_uid;

  if v_answer = 'yes' and v_before.answer is distinct from 'yes' then
    if v_row.status = 'closed' then
      return jsonb_build_object('ok', false, 'error', 'MEET_CLOSED');
    end if;
    if v_row.capacity is not null and (select count(*) from public.team153_meet_answers a
                                        where a.meet_id = p_id and a.answer = 'yes' and a.user_id = any(v_all)) >= v_row.capacity then
      return jsonb_build_object('ok', false, 'error', 'FULL');
    end if;
  end if;

  insert into public.team153_meet_answers (meet_id, user_id, answer, note)
  values (p_id, v_uid, v_answer, v_note)
  on conflict (meet_id, user_id) do update
     set answer = excluded.answer, note = excluded.note, updated_at = now(),
         -- 오기로 한 순서 — 못 가요에서 갈게요로 바꾸면 그때부터
         created_at = case when public.team153_meet_answers.answer <> excluded.answer then now()
                           else public.team153_meet_answers.created_at end;

  -- 한마디를 새로 남기면 올린 코치님께(본인이 올린 모임은 빼고)
  if v_note is not null and v_note is distinct from v_before.note and v_row.author is distinct from v_uid then
    select e.name into v_name from public.event_entries e
     where e.event = v_row.event and e.user_id = v_uid and e.status <> 'canceled' order by e.created_at limit 1;
    perform public._team153_tell(array[v_row.author],
      coalesce(v_name, '회원') || '님 · ' || case when v_answer = 'yes' then '갈게요' else '못 가요' end,
      v_row.title || ' · ' || v_note,
      '/team?meet=' || v_row.id);
  end if;

  return jsonb_build_object('ok', true, 'meet', public._team153_meet_json(v_row, v_uid));
end $$;

-- ── 올린 코치님 · 대표님 · 관리자: 그만 받기 · 다시 받기 · 취소 ─────────────────────────
create or replace function public.team153_meet_set(p_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid    uuid := auth.uid();
  v_status text := lower(btrim(coalesce(p_status, '')));
  v_old    public.team153_meets;
  v_row    public.team153_meets;
  v_sent   jsonb := jsonb_build_object('told', 0, 'push', 0, 'quiet', false, 'failed', false);
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'LOGIN');
  end if;
  if not public._team153_is_staff(v_uid) then
    return jsonb_build_object('ok', false, 'error', 'FORBIDDEN');
  end if;
  if v_status not in ('open', 'closed', 'canceled') then
    return jsonb_build_object('ok', false, 'error', 'BAD_STATUS');
  end if;
  select * into v_old from public.team153_meets m where m.id = p_id for update;
  if v_old.id is null or not (public._team153_is_admin(v_uid) or v_old.author is not distinct from v_uid) then
    return jsonb_build_object('ok', false, 'error', 'NOT_FOUND');
  end if;
  if v_old.status = 'canceled' then
    return jsonb_build_object('ok', false, 'error', 'CANCELED');
  end if;
  if v_old.starts_at < now() then
    return jsonb_build_object('ok', false, 'error', 'STARTED');
  end if;
  update public.team153_meets m set status = v_status, updated_at = now() where m.id = p_id returning * into v_row;
  if v_status = 'canceled' then
    v_sent := public._team153_tell(array_remove(array_append(public._team153_entrants(v_row.event), v_row.author), v_uid),
      '모임이 취소됐어요 · ' || v_row.title,
      public._team153_when(v_row.starts_at, v_row.ends_at) || ' · ' || v_row.place || ' 모임은 열리지 않아요',
      '/team?meet=' || v_row.id);
  end if;
  return jsonb_build_object('ok', true, 'meet', public._team153_meet_json(v_row, v_uid), 'sent', v_sent);
end $$;

-- ── 올린 코치님 · 대표님 · 관리자: 다시 알리기 ──────────────────────────────────────────
create or replace function public.team153_meet_nudge(p_id uuid, p_to text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid   uuid := auth.uid();
  v_to    text := lower(btrim(coalesce(p_to, '')));
  v_h     int := extract(hour from now() at time zone 'Asia/Seoul')::int;
  v_row   public.team153_meets;
  v_all   uuid[];
  v_uids  uuid[];
  v_left  int;
  v_day   text;
  v_sent  jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'LOGIN');
  end if;
  if not public._team153_is_staff(v_uid) then
    return jsonb_build_object('ok', false, 'error', 'FORBIDDEN');
  end if;
  if v_to not in ('none', 'yes') then
    return jsonb_build_object('ok', false, 'error', 'BAD_TO');
  end if;
  select * into v_row from public.team153_meets m where m.id = p_id for update;
  if v_row.id is null or not (public._team153_is_admin(v_uid) or v_row.author is not distinct from v_uid) then
    return jsonb_build_object('ok', false, 'error', 'NOT_FOUND');
  end if;
  if v_row.status = 'canceled' then
    return jsonb_build_object('ok', false, 'error', 'CANCELED');
  end if;
  if v_row.starts_at < now() then
    return jsonb_build_object('ok', false, 'error', 'STARTED');
  end if;
  if v_to = 'none' and v_row.status = 'closed' then
    return jsonb_build_object('ok', false, 'error', 'MEET_CLOSED');
  end if;
  -- 밤에는 휴대폰이 안 울려서 보내도 소용이 없다 — 막고 횟수도 쓰지 않는다(알림을 넣지 못했을 때도 횟수를 쓰지 않는다)
  if v_h >= 22 or v_h < 7 then
    return jsonb_build_object('ok', false, 'error', 'QUIET');
  end if;
  if coalesce(case v_to when 'none' then v_row.nudge_none_at else v_row.nudge_yes_at end, '-infinity') > now() - interval '6 hours'
     or (v_to = 'none' and coalesce(v_row.told_at, '-infinity') > now() - interval '1 hour') then
    return jsonb_build_object('ok', false, 'error', 'TOO_SOON');
  end if;

  -- 지금 누른 사람 · 올린 코치님은 빼고
  v_all := array_remove(array_remove(public._team153_entrants(v_row.event), v_uid), v_row.author);
  select array_agg(u) into v_uids
    from unnest(v_all) as t(u)
    left join public.team153_meet_answers a on a.meet_id = p_id and a.user_id = t.u
   where case v_to when 'none' then a.answer is null or a.updated_at < coalesce(v_row.moved_at, '-infinity') else a.answer = 'yes' end;
  if v_uids is null then
    return jsonb_build_object('ok', false, 'error', 'NOBODY');
  end if;

  if v_to = 'none' then
    v_sent := public._team153_tell(v_uids, '답을 기다리고 있어요 · ' || v_row.title,
      public._team153_when(v_row.starts_at, v_row.ends_at) || ' · ' || v_row.place || '. 갈게요 · 못 가요 중에 눌러 주세요',
      '/team?meet=' || v_row.id);
    if not (v_sent->>'failed')::boolean then
      update public.team153_meets m set nudge_none_at = now() where m.id = p_id returning * into v_row;
    end if;
  else
    v_left := (v_row.starts_at at time zone 'Asia/Seoul')::date - (now() at time zone 'Asia/Seoul')::date;
    v_day := case v_left when 0 then '오늘이에요' when 1 then '내일이에요' else '잊지 마세요' end;
    v_sent := public._team153_tell(v_uids, v_row.title || ' · ' || v_day,
      public._team153_when(v_row.starts_at, v_row.ends_at) || ' · ' || v_row.place || '에서 만나요',
      '/team?meet=' || v_row.id);
    if not (v_sent->>'failed')::boolean then
      update public.team153_meets m set nudge_yes_at = now() where m.id = p_id returning * into v_row;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'meet', public._team153_meet_json(v_row, v_uid), 'sent', v_sent);
end $$;

-- ── 권한 ────────────────────────────────────────────────────────────────────────────────
revoke all on function public._team153_lines(text, int) from public, anon, authenticated;
revoke all on function public._team153_when(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public._team153_entrants(text) from public, anon, authenticated;
revoke all on function public._team153_tell(uuid[], text, text, text) from public, anon, authenticated;
revoke all on function public._team153_meet_json(public.team153_meets, uuid) from public, anon, authenticated;

revoke all on function public.team153_meet_list(text) from public, anon;
revoke all on function public.team153_meet_save(text, uuid, text, timestamptz, timestamptz, text, text, int) from public, anon;
revoke all on function public.team153_meet_answer(uuid, text, text) from public, anon;
revoke all on function public.team153_meet_set(uuid, text) from public, anon;
revoke all on function public.team153_meet_nudge(uuid, text) from public, anon;

grant execute on function public.team153_meet_list(text) to authenticated;
grant execute on function public.team153_meet_save(text, uuid, text, timestamptz, timestamptz, text, text, int) to authenticated;
grant execute on function public.team153_meet_answer(uuid, text, text) to authenticated;
grant execute on function public.team153_meet_set(uuid, text) to authenticated;
grant execute on function public.team153_meet_nudge(uuid, text) to authenticated;

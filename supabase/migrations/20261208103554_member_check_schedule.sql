-- 📅 스케줄러 「나만의 체크」 업그레이드 (2026-12-08 대표님 「매일 매주 화요일 오늘 하루만 할일인데 매주 체크되게 되어있어서 스케줄 관리할때
--    니가생각하고 추천하는 모든 기능 만들어줘 업그레이드 최적화하자」 → 계획 ①~⑥ 「전부」 · 「적용하고 올려」 · 작업판 myboxer:scheduler)
--   ① 언제? = 매일 · 요일 · 주 n번 + 하루만(start_on = end_on) + 매월(month_days 1~31 · 32 = 말일 · 짧은 달은 말일로)
--   ② 기간 — 반복 체크에 시작일(start_on) · 끝날(end_on · 그날까지)
--   ③ 하루만 체크 날짜 옮기기(move_my_check_day — 「내일로」) · 지난 하루만 · 끝난 기간 체크는 목록(_my_check_items)에서 빠진다(달력 기록은 그대로)
--   ④ 업무 체크 5 → 10개 · 운동 3개 그대로 — 끝난 것(end_on < 오늘)은 세지 않는다
--   ⑤ 체크마다 알림 시각(remind_at) — member_check_remind_tick(1분마다) · 그날 아직 안 했을 때 한 번(reminded_on) ·
--      주 n번은 이번 주를 다 채웠으면 안 보냄 · 운동 체크는 쉬어요 날 안 보냄 · 밤 10시 ~ 아침 8시는 알림함에만(내 일정 알림과 같은 규칙)
--   ⑥ 순서 바꾸기 — sort_order · set_my_check_order
--   · 어느 날의 체크인지는 한 곳 _check_item_on(항목, 날) — set_my_check_done · _cal_check_count · 알림이 같이 쓴다(화면 lib/calendarChecks itemsForDay 와 같은 식).
--   · 고친 함수 — 모두 운영 DB 의 지금 정의(저장소 마지막 정의와 지문 같음 · 12/08 DB 어긋남 점검 0) 위에 이번 것만:
--       set_my_check_item : p_schedule(새 화면만 true) · p_start · p_end · p_month_days · p_week_goal · p_remind — 옛 화면(p_schedule 없음)이
--                           고치면 새 칸은 그대로 둔다 · 업무 10개 · 끝난 것은 안 셈
--       _my_check_items   : 새 칸 · 순서 · 끝난 것 빼기
--       set_my_check_goal : 매월 비우기 · 하루만에는 안 됨
--       set_my_check_done : _check_item_on
--       _cal_check_count  : _check_item_on
--       get_my_calendar   : 체크 항목 = _check_item_json(새 칸) · 순서 · 이 범위 전에 끝난 것 빼기 (그 밖은 그대로)
--       get_my_habits     : 시작일부터 · 끝날까지 · 하루만 · 매월은 주 기록에서 뺌

-- ═══════════════════════════ 1) 칸 · 제약 ═══════════════════════════
alter table public.member_check_items add column if not exists start_on date;
alter table public.member_check_items add column if not exists end_on date;
alter table public.member_check_items add column if not exists month_days smallint[];
alter table public.member_check_items add column if not exists remind_at time;
alter table public.member_check_items add column if not exists reminded_on date;
alter table public.member_check_items add column if not exists sort_order integer;

alter table public.member_check_items drop constraint if exists member_check_items_period_chk;
alter table public.member_check_items add constraint member_check_items_period_chk
  check (end_on is null or start_on is null or end_on >= start_on);
alter table public.member_check_items drop constraint if exists member_check_items_month_chk;
alter table public.member_check_items add constraint member_check_items_month_chk check (
  month_days is null
  or (cardinality(month_days) between 1 and 32 and 1 <= all (month_days) and 32 >= all (month_days)
      and weekdays is null and week_goal is null));
alter table public.member_check_items drop constraint if exists member_check_items_remind_chk;
alter table public.member_check_items add constraint member_check_items_remind_chk
  check (remind_at is null or extract(second from remind_at) = 0);

create index if not exists member_check_items_remind_idx
  on public.member_check_items (remind_at)
  where remind_at is not null and archived_at is null;

comment on column public.member_check_items.start_on is '나만의 체크 시작일 — 없으면 만든 날 (2026-12-08)';
comment on column public.member_check_items.end_on is '나만의 체크 끝날(그날까지) — 없으면 계속 · start_on = end_on 이면 하루만 (2026-12-08)';
comment on column public.member_check_items.month_days is '매월 n일 — 1~31 · 32 = 말일 · 그 달에 없는 날은 말일 (2026-12-08)';
comment on column public.member_check_items.remind_at is '알림 시각(한국 시각) — 그날 아직 안 했으면 한 번 (member_check_remind_tick · 2026-12-08)';
comment on column public.member_check_items.reminded_on is '마지막으로 알림을 보낸 날 — 하루 한 번 (2026-12-08)';
comment on column public.member_check_items.sort_order is '목록 순서 — 없으면 만든 순서 (set_my_check_order · 2026-12-08)';


-- ═══════════════════════════ 2) 어느 날의 체크인가 · 보낼 모양 ═══════════════════════════
create or replace function public._check_item_on(_i public.member_check_items, _day date)
returns boolean
language sql
stable
set search_path to 'public'
as $$
  select _day is not null
     and _day >= coalesce(_i.start_on, (_i.created_at at time zone 'Asia/Seoul')::date)
     and (_i.end_on is null or _day <= _i.end_on)
     and (_i.archived_at is null or (_i.archived_at at time zone 'Asia/Seoul')::date > _day)
     and (_i.weekdays is null or extract(dow from _day)::smallint = any (_i.weekdays))
     and (_i.month_days is null or exists (
           select 1
             from unnest(_i.month_days) md
            where least(md::integer, extract(day from (date_trunc('month', _day) + interval '1 month - 1 day'))::integer)
                  = extract(day from _day)::integer))
$$;

create or replace function public._check_item_json(_i public.member_check_items)
returns jsonb
language sql
stable
set search_path to 'public'
as $$
  select jsonb_build_object(
    'id', _i.id, 'label', _i.label, 'target', _i.target, 'unit', _i.unit,
    'weekdays', to_jsonb(_i.weekdays), 'week_goal', _i.week_goal, 'kind', _i.kind,
    'created_on', (_i.created_at at time zone 'Asia/Seoul')::date,
    'archived_on', (_i.archived_at at time zone 'Asia/Seoul')::date,
    'start_on', _i.start_on,
    'end_on', _i.end_on,
    'month_days', to_jsonb(_i.month_days),
    'remind_at', to_char(_i.remind_at, 'HH24:MI'),
    'sort', _i.sort_order)
$$;

-- 지금 목록 — 뺀 것 · 끝난 것(하루만 · 기간)은 빠진다 · 순서(없으면 만든 순서)
create or replace function public._my_check_items(_uid uuid)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(jsonb_agg(public._check_item_json(i) order by coalesce(i.sort_order, 0), i.created_at), '[]'::jsonb)
    from public.member_check_items i
   where i.user_id = _uid
     and i.archived_at is null
     and (i.end_on is null or i.end_on >= (now() at time zone 'Asia/Seoul')::date)
$$;


-- ═══════════════════════════ 3) 만들기 · 고치기 ═══════════════════════════
-- 인자가 늘어 옛 함수를 지우고 다시 만든다(같은 이름 두 개면 앱 부름이 어느 것인지 못 고른다).
-- 옛 화면은 p_schedule 없이 부른다 → 만들면 예전처럼(만든 날부터 · 계속) · 고치면 새 칸(기간 · 매월 · 알림 · 순서)은 그대로.
drop function if exists public.set_my_check_item(uuid, text, integer, text, integer[], text);
create or replace function public.set_my_check_item(
  p_id uuid default null,
  p_label text default null,
  p_target integer default null,
  p_unit text default null,
  p_weekdays integer[] default null,
  p_kind text default null,
  p_schedule boolean default false,
  p_start date default null,
  p_end date default null,
  p_month_days integer[] default null,
  p_week_goal integer default null,
  p_remind text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_me uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_label text := nullif(btrim(regexp_replace(coalesce(p_label, ''), '\s+', ' ', 'g')), '');
  v_unit text := case when p_target is null then null else nullif(btrim(coalesce(p_unit, '')), '') end;
  v_days smallint[];
  v_md smallint[];
  v_goal smallint;
  v_remind time;
  v_start date;
  v_end date;
  v_eff_old date;
  v_n integer;
  v_kind text;
  v_sched boolean := coalesce(p_schedule, false);
  v_old public.member_check_items%rowtype;
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if not public._is_active_member(v_me) then
    raise exception '승인된 회원만 쓸 수 있어요' using errcode = '42501';
  end if;
  if p_kind is not null and p_kind not in ('workout', 'work') then
    raise exception '체크 종류를 다시 골라 주세요';
  end if;
  -- 만들 때는 고른 종류(없으면 운동) · 고칠 때는 만든 종류 그대로
  if p_id is null then
    v_kind := coalesce(p_kind, 'workout');
  else
    select * into v_old
      from public.member_check_items i
     where i.id = p_id and i.user_id = v_me and i.archived_at is null;
    if not found then
      raise exception '체크를 찾지 못했어요';
    end if;
    v_kind := v_old.kind;
  end if;
  if v_label is null then
    raise exception '체크 이름을 적어 주세요';
  end if;
  if char_length(v_label) > 20 then
    raise exception '체크 이름은 20자 안으로 적어 주세요';
  end if;
  if p_target is not null and (p_target < 1 or p_target > 9999) then
    raise exception '목표 숫자는 1부터 9,999까지 적어 주세요';
  end if;
  if v_unit is not null and not (
       (v_kind = 'workout' and v_unit in ('번', '분', '라운드', '세트', 'km', '개'))
    or (v_kind = 'work' and v_unit in ('건', '통', '개', '번', '분', '시간'))) then
    raise exception '단위를 다시 골라 주세요';
  end if;
  if p_weekdays is not null then
    if exists (select 1 from unnest(p_weekdays) d where d is null or d < 0 or d > 6) then
      raise exception '요일을 다시 골라 주세요';
    end if;
    select coalesce(array_agg(x order by x), '{}'::smallint[]) into v_days
      from (select distinct d::smallint as x from unnest(p_weekdays) d) s;
    if cardinality(v_days) = 0 then
      raise exception '요일을 하나 이상 골라 주세요';
    end if;
    if cardinality(v_days) = 7 then
      v_days := null;
    end if;
  end if;

  -- (12/08) 새 화면 — 매월 · 주 n번 · 알림 · 기간(하루만 = 시작일 = 끝날)
  if v_sched then
    if p_month_days is not null then
      if exists (select 1 from unnest(p_month_days) d where d is null or d < 1 or d > 32) then
        raise exception '날짜를 다시 골라 주세요';
      end if;
      select coalesce(array_agg(x order by x), '{}'::smallint[]) into v_md
        from (select distinct d::smallint as x from unnest(p_month_days) d) s;
      if cardinality(v_md) = 0 then
        raise exception '날짜를 하나 이상 골라 주세요';
      end if;
      v_days := null;
    end if;
    if p_week_goal is not null then
      if p_week_goal < 1 or p_week_goal > 6 then
        raise exception '주 1번부터 6번까지 골라 주세요';
      end if;
      if v_md is not null then
        raise exception '체크하는 방식을 하나만 골라 주세요';
      end if;
      v_goal := p_week_goal::smallint;
      v_days := null;
    end if;
    if nullif(btrim(coalesce(p_remind, '')), '') is not null then
      if btrim(p_remind) !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
        raise exception '알림 시각을 다시 골라 주세요';
      end if;
      v_remind := btrim(p_remind)::time;
    end if;

    v_start := p_start;
    v_end := p_end;
    if p_id is null then
      v_start := coalesce(v_start, v_today);
      if v_start < v_today then
        raise exception '시작일은 오늘부터 고를 수 있어요';
      end if;
    else
      v_eff_old := coalesce(v_old.start_on, (v_old.created_at at time zone 'Asia/Seoul')::date);
      if v_start is null then
        v_start := v_old.start_on;
      end if;
      if v_start is distinct from v_old.start_on then
        if v_eff_old < v_today then
          raise exception '이미 시작한 체크는 시작일을 바꿀 수 없어요 — 새로 만들어 주세요';
        end if;
        if v_start < v_today then
          raise exception '시작일은 오늘부터 고를 수 있어요';
        end if;
      end if;
    end if;
    if v_start is not null and v_start > v_today + 366 then
      raise exception '시작일은 1년 안으로 골라 주세요';
    end if;
    if v_end is not null then
      if v_end < coalesce(v_start, v_eff_old, v_today) then
        raise exception '끝날은 시작일보다 앞설 수 없어요';
      end if;
      if (p_id is null or v_end is distinct from v_old.end_on) and v_end < v_today then
        raise exception '끝날은 오늘부터 고를 수 있어요';
      end if;
      if v_end > coalesce(v_start, v_today) + 731 then
        raise exception '기간은 2년 안으로 정해 주세요';
      end if;
      -- 하루만 — 요일 · 매월 · 주 n번 없이 그날 하루
      if v_start = v_end then
        v_days := null;
        v_md := null;
        v_goal := null;
      end if;
    end if;
  end if;

  if p_id is null then
    -- 동시에 두 번 눌러도 운동 3개 · 업무 10개를 넘지 않게 — 끝난 하루만 · 기간 체크는 세지 않는다
    perform pg_advisory_xact_lock(hashtext('member-check-items:' || v_me::text));
    select count(*)::integer into v_n
      from public.member_check_items
     where user_id = v_me and archived_at is null and kind = v_kind
       and (end_on is null or end_on >= v_today);
    if v_kind = 'work' and v_n >= 10 then
      raise exception '업무 체크는 10개까지 만들 수 있어요';
    end if;
    if v_kind = 'workout' and v_n >= 3 then
      raise exception '운동 체크는 3개까지 만들 수 있어요';
    end if;
    insert into public.member_check_items
      (user_id, label, target, unit, weekdays, kind, start_on, end_on, month_days, week_goal, remind_at, sort_order)
    values (v_me, v_label, p_target, v_unit, v_days, v_kind,
            case when v_sched then v_start end, case when v_sched then v_end end,
            case when v_sched then v_md end, case when v_sched then v_goal end,
            case when v_sched then v_remind end,
            (select max(s.sort_order) + 1 from public.member_check_items s
              where s.user_id = v_me and s.kind = v_kind and s.archived_at is null));
  elsif v_sched then
    update public.member_check_items
       set label = v_label, target = p_target, unit = v_unit, weekdays = v_days,
           month_days = v_md, week_goal = v_goal,
           start_on = v_start, end_on = v_end,
           remind_at = v_remind,
           reminded_on = case when v_remind is distinct from v_old.remind_at then null else reminded_on end,
           updated_at = now()
     where id = p_id and user_id = v_me and archived_at is null;
    if not found then
      raise exception '체크를 찾지 못했어요';
    end if;
  else
    -- 옛 화면 — 예전과 같다(새 칸은 그대로 · 요일을 고르면 주 n번 비움)
    update public.member_check_items
       set label = v_label, target = p_target, unit = v_unit, weekdays = v_days,
           week_goal = case when v_days is not null then null else week_goal end,
           month_days = case when v_days is not null then null else month_days end,
           updated_at = now()
     where id = p_id and user_id = v_me and archived_at is null;
    if not found then
      raise exception '체크를 찾지 못했어요';
    end if;
  end if;
  return jsonb_build_object('items', public._my_check_items(v_me));
end
$$;
revoke all on function public.set_my_check_item(uuid, text, integer, text, integer[], text, boolean, date, date, integer[], integer, text) from public, anon;
grant execute on function public.set_my_check_item(uuid, text, integer, text, integer[], text, boolean, date, date, integer[], integer, text) to authenticated;


-- 주 n번 (3-4 판 위) — 매월도 비움 · 하루만 체크에는 안 됨
create or replace function public.set_my_check_goal(p_id uuid, p_goal integer default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if not public._is_active_member(v_me) then
    raise exception '승인된 회원만 쓸 수 있어요' using errcode = '42501';
  end if;
  if p_goal is not null and (p_goal < 1 or p_goal > 6) then
    raise exception '주 1번부터 6번까지 골라 주세요';
  end if;
  if p_goal is not null and exists (
       select 1 from public.member_check_items
        where id = p_id and user_id = v_me and archived_at is null
          and start_on is not null and start_on = end_on) then
    raise exception '하루만 체크에는 주 n번을 쓸 수 없어요';
  end if;
  update public.member_check_items
     set week_goal = p_goal::smallint,
         weekdays = case when p_goal is not null then null else weekdays end,
         month_days = case when p_goal is not null then null else month_days end,
         updated_at = now()
   where id = p_id and user_id = v_me and archived_at is null;
  if not found then
    raise exception '체크를 찾을 수 없어요';
  end if;
  return jsonb_build_object('items', public._my_check_items(v_me));
end
$$;


-- ═══════════════════════════ 4) 그날 체크 — 어느 날의 체크인지는 _check_item_on ═══════════════════════════
create or replace function public.set_my_check_done(p_day date, p_item uuid, p_done boolean default true)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_me uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_item public.member_check_items%rowtype;
  v_row public.member_check_days%rowtype;
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if not public._is_active_member(v_me) then
    raise exception '승인된 회원만 쓸 수 있어요' using errcode = '42501';
  end if;
  if p_day is null or p_day > v_today or p_day < v_today - 6 then
    raise exception '오늘부터 6일 전까지만 고칠 수 있어요';
  end if;
  select * into v_item from public.member_check_items where id = p_item and user_id = v_me;
  if not found then
    raise exception '체크를 찾지 못했어요';
  end if;
  if not public._check_item_on(v_item, p_day) then
    raise exception '이날의 체크가 아니에요';
  end if;

  insert into public.member_check_days as m (user_id, day, done)
  values (v_me, p_day, case when coalesce(p_done, true) then array[p_item] else '{}'::uuid[] end)
  on conflict (user_id, day) do update
     set done = case
                  when coalesce(p_done, true) then
                    (select coalesce(array_agg(distinct x), '{}'::uuid[]) from unnest(m.done || p_item) x)
                  else array_remove(m.done, p_item)
                end,
         updated_at = now()
  returning * into v_row;

  return jsonb_build_object('day', v_row.day, 'done', to_jsonb(v_row.done), 'sticker', v_row.sticker);
end
$$;


-- ═══════════════════════════ 5) 하루만 체크 날짜 옮기기 (「내일로」) ═══════════════════════════
create or replace function public.move_my_check_day(p_id uuid, p_day date)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_me uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_item public.member_check_items%rowtype;
  v_n integer;
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if not public._is_active_member(v_me) then
    raise exception '승인된 회원만 쓸 수 있어요' using errcode = '42501';
  end if;
  select * into v_item
    from public.member_check_items
   where id = p_id and user_id = v_me and archived_at is null;
  if not found then
    raise exception '체크를 찾지 못했어요';
  end if;
  if v_item.start_on is null or v_item.end_on is null or v_item.start_on <> v_item.end_on then
    raise exception '하루만 체크만 날짜를 옮길 수 있어요';
  end if;
  if p_day is null or p_day < v_today then
    raise exception '오늘부터 고를 수 있어요';
  end if;
  if p_day > v_today + 366 then
    raise exception '1년 안으로 골라 주세요';
  end if;
  if p_day = v_item.start_on then
    return jsonb_build_object('items', public._my_check_items(v_me));
  end if;
  if exists (select 1 from public.member_check_days m
              where m.user_id = v_me and m.day = v_item.start_on and p_id = any (m.done)) then
    raise exception '이미 끝낸 체크예요';
  end if;
  -- 지난 하루만 체크를 앞으로 옮기면 다시 목록에 들어온다 — 그때만 개수를 본다
  if v_item.end_on < v_today then
    perform pg_advisory_xact_lock(hashtext('member-check-items:' || v_me::text));
    select count(*)::integer into v_n
      from public.member_check_items
     where user_id = v_me and archived_at is null and kind = v_item.kind
       and (end_on is null or end_on >= v_today);
    if (v_item.kind = 'work' and v_n >= 10) or (v_item.kind = 'workout' and v_n >= 3) then
      raise exception '체크가 가득 찼어요 — 하나를 빼고 옮겨 주세요';
    end if;
  end if;
  update public.member_check_items
     set start_on = p_day, end_on = p_day, reminded_on = null, updated_at = now()
   where id = p_id and user_id = v_me;
  return jsonb_build_object('items', public._my_check_items(v_me));
end
$$;
revoke all on function public.move_my_check_day(uuid, date) from public, anon;
grant execute on function public.move_my_check_day(uuid, date) to authenticated;


-- ═══════════════════════════ 6) 순서 바꾸기 ═══════════════════════════
create or replace function public.set_my_check_order(p_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if not public._is_active_member(v_me) then
    raise exception '승인된 회원만 쓸 수 있어요' using errcode = '42501';
  end if;
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 50 then
    raise exception '순서를 다시 정해 주세요';
  end if;
  if (select count(distinct x) from unnest(p_ids) x where x is not null) <> cardinality(p_ids) then
    raise exception '순서를 다시 정해 주세요';
  end if;
  if exists (select 1 from unnest(p_ids) x
              where not exists (select 1 from public.member_check_items i
                                 where i.id = x and i.user_id = v_me and i.archived_at is null)) then
    raise exception '체크를 찾지 못했어요';
  end if;
  update public.member_check_items i
     set sort_order = o.ord::integer, updated_at = now()
    from unnest(p_ids) with ordinality as o(id, ord)
   where i.id = o.id and i.user_id = v_me;
  return jsonb_build_object('items', public._my_check_items(v_me));
end
$$;
revoke all on function public.set_my_check_order(uuid[]) from public, anon;
grant execute on function public.set_my_check_order(uuid[]) to authenticated;


-- ═══════════════════════════ 7) 금색 별 · 저녁 알림 셈 — _check_item_on (업무 체크 · 주 n번은 그대로 빼고) ═══════════════════════════
create or replace function public._cal_check_count(_uid uuid, _day date)
returns table(total integer, done integer)
language sql
stable
security definer
set search_path to 'public'
as $$
  with b as (
    select (_day::timestamp at time zone 'Asia/Seoul') as f,
           ((_day + 1)::timestamp at time zone 'Asia/Seoul') as t,
           (select p.branch_name from public.profiles p where p.user_id = _uid) as branch
  ), x as (
    select
      exists (select 1 from public.attendance_logs a
               where a.user_id = _uid and not coalesce(a.is_duplicate, false)
                 and a.checked_in_at >= b.f and a.checked_in_at < b.t) as gym,
      (public._cal_closed_on(b.branch, _day) or public._cal_rest_on(_uid, _day)) as closed,
      (exists (select 1 from public.boxing_cheers c
                where c.sender_user_id = _uid and c.created_at >= b.f and c.created_at < b.t)
       or exists (select 1 from public.community_reactions r
                   where r.user_id = _uid and r.created_at >= b.f and r.created_at < b.t)) as cheer,
      exists (select 1 from public.champion_journal_entries j
               where j.user_id = _uid and coalesce(j.kind, 'journal') = 'journal'
                 and j.created_at >= b.f and j.created_at < b.t) as line
      from b
  ), items as (
    select i.id
      from public.member_check_items i
     where i.user_id = _uid
       and public._check_item_on(i, _day)
       and i.week_goal is null
       and i.kind = 'workout'
  ), d as (
    select coalesce((select m.done from public.member_check_days m where m.user_id = _uid and m.day = _day), '{}'::uuid[]) as done
  ), g as (
    select public._growth_check_on(_uid, _day) as on_check,
           exists (select 1 from public.growth_read_days r where r.user_id = _uid and r.day = _day) as read
  )
  select
    ((case when x.closed and not x.gym then 0 else 1 end) + 2 + (select count(*) from items)
      + (case when g.on_check then 1 else 0 end))::integer as total,
    (x.gym::integer + x.cheer::integer + x.line::integer
      + (select count(*) from items, d where items.id = any (d.done))
      + (case when g.on_check and g.read then 1 else 0 end))::integer as done
    from x, g
$$;


-- ═══════════════════════════ 8) 달력 — 체크 항목에 새 칸 · 순서 · 이 범위 전에 끝난 것 빼기 ═══════════════════════════
CREATE OR REPLACE FUNCTION public.get_my_calendar(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_me uuid := auth.uid();
  v_from timestamptz;
  v_to timestamptz;
  v_items jsonb;
  v_days jsonb;
  v_branch text;
  v_events jsonb;
  v_calls jsonb;
  v_nudge boolean;
  v_acts jsonb;
  v_notes jsonb;
  v_anniv jsonb;
  v_recap boolean;
  v_todos jsonb;
  v_mine jsonb;
  v_off text[];
  v_theme text;
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if not public._is_active_member(v_me) then
    return jsonb_build_object('on', false);
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then
    raise exception '날짜를 다시 골라 주세요';
  end if;
  v_from := (p_from::timestamp at time zone 'Asia/Seoul');
  v_to := ((p_to + 1)::timestamp at time zone 'Asia/Seoul');

  -- 이 날짜들에 있던 항목(그 뒤에 뺀 것 포함 — 그날의 체크를 세려고)
  -- (12/08 스케줄러) 새 칸(시작일 · 끝날 · 매월 · 알림 · 순서)은 _check_item_json · 이 범위 전에 끝난 하루만 · 기간 체크는 뺀다
  select coalesce(jsonb_agg(public._check_item_json(i) order by coalesce(i.sort_order, 0), i.created_at), '[]'::jsonb)
    into v_items
    from public.member_check_items i
   where i.user_id = v_me
     and i.created_at < v_to
     and (i.archived_at is null or i.archived_at >= v_from)
     and (i.end_on is null or i.end_on >= p_from);

  with d as (
    select g::date as day from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g
  ), ch as (
    select distinct (c.created_at at time zone 'Asia/Seoul')::date as day
      from public.boxing_cheers c
     where c.sender_user_id = v_me and c.created_at >= v_from and c.created_at < v_to
  ), rx as (
    select distinct (r.created_at at time zone 'Asia/Seoul')::date as day
      from public.community_reactions r
     where r.user_id = v_me and r.created_at >= v_from and r.created_at < v_to
  ), jr as (
    select distinct on ((j.created_at at time zone 'Asia/Seoul')::date)
           (j.created_at at time zone 'Asia/Seoul')::date as day,
           jsonb_build_object(
             'id', j.id, 'content', j.content, 'mood', j.mood, 'photo_url', j.photo_url,
             'visibility', coalesce(j.visibility, 'branch'), 'at', j.created_at,
             'photos', coalesce(j.metadata -> 'photos', case when j.photo_url is not null then jsonb_build_array(j.photo_url) else '[]'::jsonb end)) as entry
      from public.champion_journal_entries j
     where j.user_id = v_me
       and coalesce(j.kind, 'journal') = 'journal'
       and j.created_at >= v_from and j.created_at < v_to
     order by (j.created_at at time zone 'Asia/Seoul')::date, j.created_at desc
  ), md as (
    select m.day, m.done, m.sticker
      from public.member_check_days m
     where m.user_id = v_me and m.day between p_from and p_to
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'day', d.day,
           'cheer', ch.day is not null,
           'give153', rx.day is not null,
           'journal', jr.entry,
           'done', coalesce(to_jsonb(md.done), '[]'::jsonb),
           'sticker', md.sticker)
         order by d.day), '[]'::jsonb)
    into v_days
    from d
    left join ch on ch.day = d.day
    left join rx on rx.day = d.day
    left join jr on jr.day = d.day
    left join md on md.day = d.day
   where ch.day is not null or rx.day is not null or jr.day is not null or md.day is not null;

  -- (2-2) 내 지점 153 일정 — 이 날짜들에 걸친 것 (2-3 승급 심사 = kind exam)
  select p.branch_name into v_branch from public.profiles p where p.user_id = v_me;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', e.id, 'kind', case when e.is_exam then 'exam' else e.kind end,
           'title', e.title, 'start_on', e.start_on, 'end_on', e.end_on)
         order by e.start_on, e.created_at), '[]'::jsonb)
    into v_events
    from public.branch_calendar_events e
   where v_branch is not null and e.branch_name = v_branch and e.removed_at is null
     and e.start_on <= p_to and e.end_on >= p_from;

  -- (2-2) 내가 올렸거나 저요 한 운동 모집 (내리지 않은 것)
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'day', c.call_date, 'hour', c.slot_hour, 'purpose', c.purpose,
           'mine', c.user_id = v_me,
           'host', coalesce(nullif(btrim(hp.nickname), ''), nullif(btrim(hp.name), ''), '동료'),
           'joiners', (select count(*) from public.boxing_partner_call_joins j where j.call_id = c.id),
           'done', exists (select 1 from public.boxing_partner_call_done dn where dn.call_id = c.id and dn.user_id = v_me),
           'now', c.expires_at is not null)
         order by c.call_date, c.slot_hour nulls first, c.created_at), '[]'::jsonb)
    into v_calls
    from public.boxing_partner_calls c
    left join public.profiles hp on hp.user_id = c.user_id
   where c.status = 'open'
     and c.call_date between p_from and p_to
     and (c.user_id = v_me
          or exists (select 1 from public.boxing_partner_call_joins j where j.call_id = c.id and j.user_id = v_me));

  select cp.evening_nudge, cp.weekly_recap, cp.cals_off, cp.theme into v_nudge, v_recap, v_off, v_theme
    from public.member_calendar_prefs cp where cp.user_id = v_me;

  -- (2-3) 그날 한 일 — PT 수업 · 153 PB · 타이틀매치 · 레벨업 (DB 에 이미 있는 기록만)
  with pt as (
    select distinct on (s.session_date)
           s.session_date as day,
           jsonb_build_object(
             'day', s.session_date, 'kind', 'pt',
             'coach', coalesce(nullif(btrim(cp.name), ''), nullif(btrim(cp.nickname), ''), nullif(btrim(st.name), ''))) as j,
           4 as ord
      from public.ops_pt_sessions s
      left join public.ops_staff st on st.id = s.coach_staff_id
      left join public.profiles cp on cp.user_id = st.user_id
     where s.member_user_id = v_me and s.kind = 'lesson' and s.status = 'open'
       and s.session_date between p_from and p_to
     order by s.session_date, s.created_at
  ), pb as (
    select (t.measured_at at time zone 'Asia/Seoul')::date as day,
           jsonb_build_object(
             'day', (t.measured_at at time zone 'Asia/Seoul')::date, 'kind', 'pb', 'division', t.division,
             'first', not exists (
               select 1 from public.test153_records t2
                where t2.user_id = v_me and t2.official and t2.division = t.division
                  and (t2.measured_at < t.measured_at or (t2.measured_at = t.measured_at and t2.id < t.id))),
             'best', not exists (
               select 1 from public.test153_records t3
                where t3.user_id = v_me and t3.official and t3.division = t.division
                  and (t3.measured_at < t.measured_at or (t3.measured_at = t.measured_at and t3.id < t.id))
                  and t3.score_ms <= t.score_ms)) as j,
           3 as ord
      from public.test153_records t
     where t.user_id = v_me and t.official and t.measured_at >= v_from and t.measured_at < v_to
  ), tm as (
    select (a.recorded_at at time zone 'Asia/Seoul')::date as day,
           jsonb_build_object(
             'day', (a.recorded_at at time zone 'Asia/Seoul')::date, 'kind', 'title',
             'passed', coalesce(a.passed, false), 'rank', c.rank_name::text) as j,
           1 as ord
      from public.title_match_attempts a
      left join public.title_match_challenges c on c.id = a.challenge_id
     where a.user_id = v_me and a.recorded_at >= v_from and a.recorded_at < v_to
  ), lv as (
    select (h.created_at at time zone 'Asia/Seoul')::date as day,
           jsonb_build_object(
             'day', (h.created_at at time zone 'Asia/Seoul')::date, 'kind', 'level',
             'level', least(40, max((case h.rank_name::text when 'white' then 0 when 'blue' then 1 when 'red' then 2 else 3 end) * 10
                                    + h.level_number + 1))) as j,
           2 as ord
      from public.level_status_history h
     where h.user_id = v_me and h.new_status::text = 'approved'
       and h.created_at >= v_from and h.created_at < v_to
     group by (h.created_at at time zone 'Asia/Seoul')::date
  ), all_acts as (
    select day, j, ord from pt
    union all select day, j, ord from pb
    union all select day, j, ord from tm
    union all select day, j, ord from lv
  )
  select coalesce(jsonb_agg(j order by day, ord), '[]'::jsonb) into v_acts from all_acts;

  -- (2-3) 코치 한마디 — 이 날짜들
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', n.id, 'day', n.day,
           'who', public._cal_staff_who(n.coach_user_id),
           'title', public._cal_staff_title(n.coach_user_id),
           'body', n.body, 'at', n.updated_at)
         order by n.day, n.created_at), '[]'::jsonb)
    into v_notes
    from public.coach_day_notes n
   where n.member_user_id = v_me and n.removed_at is null and n.day between p_from and p_to;

  -- (2-3) 153 기념일 — 이 날짜들에 든 n주년
  select coalesce(jsonb_agg(jsonb_build_object(
           'day', (a.day + make_interval(years => g))::date, 'years', g, 'basis', a.basis)
         order by g), '[]'::jsonb)
    into v_anniv
    from public._cal_anchor(v_me) a, generate_series(1, 80) g
   where (a.day + make_interval(years => g))::date between p_from and p_to;

  -- (3-4) 보이는 날짜가 마감인 할 일 (뺀 것 빼고)
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'due_on', t.due_on, 'done', t.done_at is not null)
         order by t.due_on, t.created_at), '[]'::jsonb)
    into v_todos
    from public.member_todos t
   where t.user_id = v_me and t.removed_at is null and t.due_on between p_from and p_to;

  -- (3-5) 보이는 날짜에 걸친 내 일정 · 기념일 (반복 · 음력은 화면이 날마다 펼친다)
  select coalesce(jsonb_agg(public._my_cal_event_json(e) order by e.start_on, e.start_time nulls first, e.created_at), '[]'::jsonb)
    into v_mine
    from public.member_calendar_events e
   where e.user_id = v_me and e.removed_at is null
     and (case when cardinality(e.occ_dates) > 0 then exists (select 1 from unnest(e.occ_dates) x where x between p_from and p_to)
               when e.rrule is null then e.start_on <= p_to and e.end_on >= p_from
               else e.start_on <= p_to and coalesce(e.until_on, 'infinity'::date) >= p_from end);

  return jsonb_build_object(
    'on', true,
    'today', (now() at time zone 'Asia/Seoul')::date,
    'items', v_items,
    'todos', v_todos,
    'mine', v_mine,
    'birthday', public._birth_mmdd((select p.birth_date from public.profiles p where p.user_id = v_me)),
    'league', (select mp.current_rank::text from public.member_progress mp where mp.user_id = v_me limit 1),
    'view', jsonb_build_object('cals_off', to_jsonb(coalesce(v_off, '{}'::text[])), 'theme', v_theme),
    'weather', public._branch_weather_json(v_branch, p_from, p_to),
    'days', v_days,
    'events', v_events,
    'calls', v_calls,
    'nudge', jsonb_build_object('on', coalesce(v_nudge, false), 'at', coalesce(public._cal_conf() ->> 'nudge_at', '20:00')),
    'acts', v_acts,
    'notes', v_notes,
    'anniv', v_anniv,
    'ddays', public._cal_ddays(v_me),
    'recap', jsonb_build_object(
      'on', coalesce(v_recap, true),
      'at', coalesce(public._cal_conf() ->> 'recap_at', '19:30'),
      'sends', public._promise_member(v_me) is not null),
    'partner', public._cal_partner_json(v_me, p_from, p_to));
end
$function$;


-- ═══════════════════════════ 9) 습관 기록 — 시작일부터 · 끝날까지 · 하루만 · 매월은 주 기록 없음 ═══════════════════════════
create or replace function public.get_my_habits()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_me uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_mon date := (now() at time zone 'Asia/Seoul')::date - (extract(isodow from (now() at time zone 'Asia/Seoul')::date)::int - 1);
  v_items jsonb := '[]'::jsonb;
  r record;
  w date;
  v_goal integer;
  v_avail integer;
  v_gw integer;
  v_done integer;
  v_met boolean;
  v_run integer;
  v_best integer;
  v_now integer;
  v_this_done integer;
  v_this_goal integer;
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if not public._is_active_member(v_me) then
    return jsonb_build_object('on', false);
  end if;

  for r in
    -- (12/08 스케줄러) 시작일부터(없으면 만든 날) · 끝날까지 — 하루만 · 매월 · 끝난 체크는 주 기록이 없다
    select i.id, i.label, i.target, i.unit, i.weekdays, i.week_goal, i.end_on,
           coalesce(i.start_on, (i.created_at at time zone 'Asia/Seoul')::date) as c_on
      from public.member_check_items i
     where i.user_id = v_me and i.archived_at is null
       and i.month_days is null
       and (i.end_on is null or i.end_on >= v_today)
       and not coalesce(i.start_on = i.end_on, false)
     order by coalesce(i.sort_order, 0), i.created_at
  loop
    v_goal := coalesce(r.week_goal::integer, coalesce(cardinality(r.weekdays), 7));
    v_run := 0;
    v_best := 0;
    v_now := 0;
    v_this_done := 0;
    v_this_goal := 0;
    w := greatest(r.c_on - (extract(isodow from r.c_on)::int - 1), v_mon - 7 * 103);
    while w <= v_mon loop
      select count(*)::integer into v_avail
        from generate_series(greatest(w, r.c_on)::timestamp, least(w + 6, coalesce(r.end_on, w + 6))::timestamp, interval '1 day') g
       where r.weekdays is null or extract(dow from g)::smallint = any (r.weekdays);
      v_gw := least(v_goal, v_avail);
      select count(*)::integer into v_done
        from public.member_check_days m
       where m.user_id = v_me
         and m.day between greatest(w, r.c_on) and least(w + 6, v_today)
         and r.id = any (m.done);
      v_met := v_gw > 0 and v_done >= v_gw;
      if w = v_mon then
        v_this_done := v_done;
        v_this_goal := v_gw;
        if v_met then
          v_run := v_run + 1;
        end if;
        v_now := v_run;
      elsif v_met then
        v_run := v_run + 1;
      else
        v_run := 0;
      end if;
      v_best := greatest(v_best, v_run);
      w := w + 7;
    end loop;

    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'id', r.id, 'label', r.label, 'target', r.target, 'unit', r.unit,
      'weekdays', to_jsonb(r.weekdays), 'week_goal', r.week_goal, 'goal', v_goal,
      'created_on', r.c_on,
      'week', jsonb_build_object('done', v_this_done, 'goal', v_this_goal),
      'now_weeks', v_now, 'best_weeks', v_best));
  end loop;

  return jsonb_build_object(
    'on', true,
    'today', v_today,
    'monday', v_mon,
    'items', v_items,
    'todos', public._my_todos(v_me));
end
$$;


-- ═══════════════════════════ 10) 체크 알림 — 1분마다 · 그날 아직 안 했을 때 한 번 ═══════════════════════════
create or replace function public.member_check_remind_tick(p_at timestamp default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_now timestamptz := now();
  v_local timestamp := coalesce(p_at, now() at time zone 'Asia/Seoul');
  v_today date := coalesce(p_at, now() at time zone 'Asia/Seoul')::date;
  v_hm int := extract(hour from coalesce(p_at, now() at time zone 'Asia/Seoul'))::int * 60
              + extract(minute from coalesce(p_at, now() at time zone 'Asia/Seoul'))::int;
  v_mon date;
  v_quiet boolean;
  v_n int := 0;
begin
  v_mon := v_today - (extract(isodow from v_today)::int - 1);
  -- 밤 10시 ~ 아침 8시는 휴대폰을 울리지 않고 알림함에만(내 일정 알림과 같은 규칙)
  v_quiet := v_hm < 480 or v_hm >= 1320;
  with due as (
    select i.id, i.user_id, i.label, i.target, i.unit
      from public.member_check_items i
     where i.remind_at is not null
       and i.archived_at is null
       and (i.reminded_on is null or i.reminded_on < v_today)
       -- 정한 시각부터 10분 안(예약이 늦게 돌아도 한 번)
       and (extract(hour from i.remind_at)::int * 60 + extract(minute from i.remind_at)::int) between v_hm - 9 and v_hm
       and public._check_item_on(i, v_today)
       and not exists (select 1 from public.member_check_days m
                        where m.user_id = i.user_id and m.day = v_today and i.id = any (m.done))
       and (i.week_goal is null
            or (select count(*) from public.member_check_days m
                 where m.user_id = i.user_id and m.day between v_mon and v_today and i.id = any (m.done)) < i.week_goal)
       and not (i.kind = 'workout' and public._cal_rest_on(i.user_id, v_today))
       and public._is_active_member(i.user_id)
  ), upd as (
    update public.member_check_items x
       set reminded_on = v_today
      from due
     where x.id = due.id
       and (x.reminded_on is null or x.reminded_on < v_today)
    returning due.user_id, due.label, due.target, due.unit
  )
  insert into public.notifications (user_id, title, body, link, pushed_at)
  select upd.user_id,
         '⏰ ' || upd.label || ' · 체크할 시간이에요',
         case when upd.target is not null
              then '오늘 목표 ' || to_char(upd.target, 'FM9,999') || coalesce(upd.unit, '') || ' · '
              else '' end
           || '끝내면 스케줄러에서 체크해요',
         '/home?cal=' || to_char(v_today, 'YYYY-MM-DD'),
         case when v_quiet then v_now end
    from upd;
  get diagnostics v_n = row_count;
  return jsonb_build_object('sent', v_n, 'quiet', v_quiet, 'at', to_char(v_local, 'HH24:MI'));
end
$$;


-- ═══════════════════════════ 11) 실행 권한 · 예약 ═══════════════════════════
revoke all on function public._check_item_on(public.member_check_items, date) from public, anon, authenticated;
revoke all on function public._check_item_json(public.member_check_items) from public, anon, authenticated;
revoke all on function public._my_check_items(uuid) from public, anon, authenticated;
revoke all on function public.member_check_remind_tick(timestamp) from public, anon, authenticated;
revoke all on function public._cal_check_count(uuid, date) from public, anon, authenticated;
revoke all on function public.set_my_check_goal(uuid, integer) from public, anon;
grant execute on function public.set_my_check_goal(uuid, integer) to authenticated;
revoke all on function public.set_my_check_done(date, uuid, boolean) from public, anon;
grant execute on function public.set_my_check_done(date, uuid, boolean) to authenticated;
revoke all on function public.get_my_calendar(date, date) from public, anon;
grant execute on function public.get_my_calendar(date, date) to authenticated;
revoke all on function public.get_my_habits() from public, anon;
grant execute on function public.get_my_habits() to authenticated;

-- 체크 알림 — 1분마다 · 끄기: select cron.unschedule('member-check-remind');
select cron.schedule('member-check-remind', '* * * * *', 'select public.member_check_remind_tick()');

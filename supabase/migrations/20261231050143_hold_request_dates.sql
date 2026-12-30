-- 홀딩 신청에 기간 — 며칠부터 며칠까지 (2026-12-16 22:27 대표님 「홀딩 신청할때 기간을 입력할수있도록하자 몇일 부터 몇일까지 대신
--   오늘이전날짜는 안되고 오늘부터 가능하도록 하자 … 지나간 날짜는 홀딩이 어렵다고 안내하고 신청 자체가 안되게 하자」
--   → 고르신 것: 승인이 늦어 시작하는 날이 지났으면 승인한 날부터 같은 일수 · 시작하는 날은 오늘 ~ 수강권이 끝나는 날) · 문서 21 · 화면 lib/holdDates.ts
-- ① 칸 hold_start · hold_end(한국 날짜 · 둘 다 쉬는 날). 비어 있으면 옛 신청 = 승인한 날부터
-- ② 넣을 때 _membership_request_hold_dates 가 규칙을 본다 — 어기면 「HOLD_…: 회원에게 보일 말」
-- ③ 승인할 때 process_membership_request 가 지난 시작일을 승인한 날로 민다
-- ④ 승인한 날을 시작일로 보던 함수들(브로제이 로봇 · 관리자 칸 · 알림 · 코치 문구)이 고른 날을 본다 — DB 지금 정의에서 그 줄만 바꾼다

-- ① ────────────────────────────────────────────────────────────────
alter table public.membership_requests
  add column if not exists hold_start date,
  add column if not exists hold_end date;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.membership_requests'::regclass and conname = 'membership_requests_hold_dates_chk') then
    alter table public.membership_requests add constraint membership_requests_hold_dates_chk
      check ((hold_start is null and hold_end is null)
             or (hold_start is not null and hold_end is not null and hold_days is not null
                 and hold_end >= hold_start and hold_days = hold_end - hold_start + 1));
  end if;
end $$;

comment on column public.membership_requests.hold_start is
  '홀딩 시작하는 날(한국 날짜) — 회원이 고른 날 · 승인이 늦으면 승인한 날로 밀린다 · 비어 있으면 옛 신청(승인한 날부터)';
comment on column public.membership_requests.hold_end is '홀딩 끝나는 날(쉬는 마지막 날) — hold_days = hold_end - hold_start + 1';

-- ② ────────────────────────────────────────────────────────────────
create or replace function public._membership_request_hold_dates()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_mend date;
  v_min int := case when new.hold_kind in ('medical', 'business_trip') then 7 else 1 end;
begin
  if new.type is distinct from 'hold' then
    new.hold_start := null;
    new.hold_end := null;
    return new;
  end if;
  -- 옛 화면은 일수만 보낸다 → 오늘부터. 승인이 늦으면 ③ 이 승인한 날로 미니 예전과 같다
  new.hold_start := coalesce(new.hold_start, v_today);
  new.hold_end := coalesce(new.hold_end, new.hold_start + new.hold_days - 1);
  if new.hold_end is null then
    raise exception 'HOLD_BAD_RANGE: 끝나는 날을 골라 주세요';
  end if;

  select p.membership_end into v_mend from public.profiles p
   where p.user_id = new.user_id order by (p.merged_into is null) desc limit 1;
  if v_mend < v_today then
    raise exception 'HOLD_AFTER_END: 수강권이 끝나서 앱으로는 홀딩을 신청할 수 없어요. 데스크에 문의해 주세요';
  end if;
  if new.hold_start < v_today then
    raise exception 'HOLD_PAST_START: 지나간 날짜는 홀딩할 수 없어요. 오늘부터 골라 주세요';
  end if;
  if new.hold_start > v_mend then
    raise exception 'HOLD_AFTER_END: 홀딩은 수강권이 끝나는 날(%)까지 시작해야 해요', to_char(v_mend, 'FMMM/FMDD');
  end if;

  new.hold_days := new.hold_end - new.hold_start + 1;
  if new.hold_days < 1 then
    raise exception 'HOLD_BAD_RANGE: 끝나는 날이 시작하는 날보다 빨라요';
  elsif new.hold_days < v_min or new.hold_days > 30 then
    raise exception 'HOLD_BAD_RANGE: 한 번에 %~30일까지 신청할 수 있어요. 지금 고른 기간은 %일이에요', v_min, new.hold_days;
  end if;
  return new;
end;
$function$;

revoke all on function public._membership_request_hold_dates() from public, anon, authenticated;

create or replace trigger membership_request_hold_dates
  before insert on public.membership_requests
  for each row execute function public._membership_request_hold_dates();

-- ③ ────────────────────────────────────────────────────────────────
create or replace function public.process_membership_request(_request_id uuid, _approve boolean)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  r public.membership_requests;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  select * into r from public.membership_requests where id = _request_id for update;
  if not found then raise exception 'request not found'; end if;
  if r.status <> 'pending' then raise exception 'already processed'; end if;
  if not (has_role(auth.uid(),'admin') or has_role(auth.uid(),'super_admin') or is_same_branch(r.user_id)) then
    raise exception 'no permission';
  end if;
  -- 고른 시작일이 승인하기 전에 지났으면 승인한 날부터 같은 일수(대표님 2026-12-16)
  if _approve and r.hold_start < v_today then
    r.hold_start := v_today;
    r.hold_end := v_today + r.hold_days - 1;
  end if;
  update public.membership_requests
     set status = case when _approve then 'approved' else 'rejected' end,
         processed_at = now(), processed_by = auth.uid(),
         hold_start = r.hold_start, hold_end = r.hold_end
   where id = _request_id;
  if _approve and r.type in ('hold','postpone') and coalesce(r.hold_days,0) > 0 then
    update public.profiles
       set membership_end = coalesce(membership_end, current_date) + r.hold_days
     where user_id = r.user_id;
  end if;
end;
$function$;

-- ④ ────────────────────────────────────────────────────────────────
do $patch$
declare
  c record;
  d text;
begin
  for c in
    select * from (values
      -- 브로제이 로봇: 시작 · 끝 = 고른 기간. 메모의 「승인 MM/DD」는 승인한 날 그대로
      ('_broj_hold_plan', 1,
       $a$  v_start := (coalesce(r.processed_at, now()) at time zone 'Asia/Seoul')::date;$a$,
       $b$  -- 2026-12-31: 회원이 고른 시작일이 있으면 그날부터(승인이 늦으면 승인한 날로 밀려 있다)
  v_start := coalesce(r.hold_start, (coalesce(r.processed_at, now()) at time zone 'Asia/Seoul')::date);$b$),
      ('_broj_hold_plan', 1,
       $a$'마이복서153 앱 홀딩 승인 ' || to_char(v_start, 'MM/DD')$a$,
       $b$'마이복서153 앱 홀딩 승인 ' || to_char(coalesce(r.processed_at, now()) at time zone 'Asia/Seoul', 'MM/DD')$b$),
      -- 홀딩을 시작하기 전에 끝나는 운동복 · 락카 서비스는 늘리지 않는다
      ('broj_hold_mark', 1,
       $a$ga.end_date >= (r.processed_at at time zone 'Asia/Seoul')::date$a$,
       $b$ga.end_date >= coalesce(r.hold_start, (r.processed_at at time zone 'Asia/Seoul')::date)$b$),
      -- 관리자 「브로제이」 칸 · 「앱 현황」 칸
      ('broj_control_get', 1,
       $a$'start', (r.processed_at at time zone 'Asia/Seoul')::date,$a$,
       $b$'start', coalesce(r.hold_start, (r.processed_at at time zone 'Asia/Seoul')::date),$b$),
      ('app_activity_board', 1,
       $a$'days', r.hold_days, 'status', r.status,$a$,
       $b$'days', r.hold_days, 'start', r.hold_start, 'end', r.hold_end, 'status', r.status,$b$),
      -- 관장님 알림: 「홀딩 7일(1/2~1/8)」 · 일반 · 부상 · 출장 세 줄
      ('membership_request_alert_trg', 3,
       $a$coalesce(new.hold_days::text || '일', '')$a$,
       $b$coalesce(new.hold_days::text || '일', '') || coalesce('(' || to_char(new.hold_start, 'FMMM/FMDD') || '~' || to_char(new.hold_end, 'FMMM/FMDD') || ')', '')$b$),
      -- 쉬는 동안(끝나고 이레까지) 복귀 응원을 보내지 않는다 — 앞날에 시작하는 홀딩은 그날부터 센다
      ('coach_targets', 1,
       $a$coalesce(r.processed_at, r.created_at) >= _day0$a$,
       $b$coalesce(r.hold_start::timestamp at time zone 'Asia/Seoul', r.processed_at, r.created_at) >= _day0$b$)
    ) t(fn, times, old, new)
  loop
    d := pg_get_functiondef(('public.' || c.fn)::regproc);
    if (length(d) - length(replace(d, c.old, ''))) / length(c.old) <> c.times then
      raise exception '%: 바꿀 줄이 %번 나와야 하는데 다름 — 그사이 함수가 바뀌었다', c.fn, c.times;
    end if;
    execute replace(d, c.old, c.new);
  end loop;
end $patch$;

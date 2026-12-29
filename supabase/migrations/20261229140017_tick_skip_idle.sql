-- 예약 작업이 헛도는 계산 줄이기 (2026-12-29 대표님 「마이복서 153 최고성능 검사 최적화 효율화 작업하자」 · 문서 85)
--   DB 의 지금 정의(12/29 읽음) 위에 조건만 더했다. 결과(축하 · 기록)는 같다.
--   motivation_tick: 새 출석은 하루 약 46건인데 5분마다(288회) 사흘치 회원을 다시 계산하던 것
--   refresh_153_records: 이미 주인이 정해진 '최초' 기록의 후보를 10분마다 다시 찾던 것

create or replace function public.motivation_tick(p_lookback interval default interval '3 days')
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  c jsonb := public._motivation_conf();
  v_start date;
  v_win integer;
  v_goal integer;
  v_mileage integer;
  v_early integer[];
  r record;
  d record;
  m integer;
  v_on date;
  v_next integer;
  v_early_n integer := 0;
  v_starter_n integer := 0;
begin
  if jsonb_array_length(coalesce(c -> 'branches', '[]'::jsonb)) = 0 then
    return jsonb_build_object('off', true);
  end if;
  v_start := coalesce((c ->> 'start_date')::date, (now() at time zone 'Asia/Seoul')::date);
  v_win := greatest(7, coalesce((c ->> 'starter_days')::integer, 28));
  v_goal := greatest(1, coalesce((c ->> 'starter_goal')::integer, 8));
  v_mileage := greatest(0, coalesce((c ->> 'starter_mileage')::integer, 0));
  select coalesce(array_agg(x::integer order by x::integer), '{}'::integer[]) into v_early
    from jsonb_array_elements_text(coalesce(c -> 'early', '[]'::jsonb)) x;

  for r in
    select distinct a.user_id
      from public.attendance_logs a
     where a.checked_in_at >= now() - p_lookback
       and a.user_id is not null
       and not coalesce(a.is_duplicate, false)
       -- 평소(5분마다)에는 최근 20분에 새로 들어온 출석만 본다. 매시 첫 5분에는 예전처럼 사흘치를 다시 본다
       -- (나중에 회원이 이어진 출석 · 고친 출석 · 건너뛴 틱을 챙김). 사흘이 아닌 기간을 직접 주면 늘 다 본다 (2026-12-29 · 문서 85)
       and (p_lookback <> interval '3 days'
            or extract(minute from now()) < 5
            or a.created_at >= now() - interval '20 minutes')
  loop
    continue when not public._motivation_member(r.user_id);
    continue when not exists (select 1 from public.member_progress mp where mp.user_id = r.user_id);
    select * into d from public._motivation_days(r.user_id, v_win);
    continue when coalesce(d.total, 0) = 0;

    -- 이른 출석 축하 — m번째 출석일이 켠 날 뒤인 것만
    foreach m in array v_early loop
      exit when m > d.total;
      continue when exists (
        select 1 from public.motivation_awards w where w.user_id = r.user_id and w.kind = 'early' and w.value = m
      );
      v_on := null;
      select x.day into v_on
        from (select distinct (a.checked_in_at at time zone 'Asia/Seoul')::date as day
                from public.attendance_logs a
               where a.user_id = r.user_id and not coalesce(a.is_duplicate, false) and a.checked_in_at is not null
               order by 1) x
       offset m - 1 limit 1;
      continue when v_on is null or v_on < v_start;
      insert into public.motivation_awards (user_id, kind, value, reached_on)
      values (r.user_id, 'early', m, v_on)
      on conflict do nothing;
      if found then
        select min(e) into v_next from unnest(v_early) e where e > m;
        insert into public.notifications (user_id, title, body, link)
        values (r.user_id,
                '출석 ' || m || '번째! 🎉',
                '축하 편지가 왔어요. 다음 축하는 출석 ' || coalesce(v_next, 50) || '번째예요',
                '/home');
        v_early_n := v_early_n + 1;
      end if;
    end loop;

    -- 첫 4주 v_goal 번 — 창(첫 출석일 ~ +v_win-1일)이 켠 날과 겹치고, 창 안 출석이 v_goal 번 이상
    if d.first_day >= v_start - (v_win - 1)
       and coalesce(d.in_window, 0) >= v_goal
       and not exists (select 1 from public.motivation_awards w where w.user_id = r.user_id and w.kind = 'starter') then
      v_on := null;
      select x.day into v_on
        from (select distinct (a.checked_in_at at time zone 'Asia/Seoul')::date as day
                from public.attendance_logs a
               where a.user_id = r.user_id and not coalesce(a.is_duplicate, false) and a.checked_in_at is not null
               order by 1) x
       offset v_goal - 1 limit 1;
      insert into public.motivation_awards (user_id, kind, value, reached_on, mileage)
      values (r.user_id, 'starter', v_goal, v_on, v_mileage)
      on conflict do nothing;
      if found then
        if v_mileage > 0 then
          perform public.grant_mileage(r.user_id, 'milestone', v_mileage,
                                       '첫 4주 ' || v_goal || '번 달성',
                                       'starter4w:' || r.user_id::text, null);
        end if;
        insert into public.notifications (user_id, title, body, link)
        values (r.user_id,
                '첫 4주 ' || v_goal || '번 달성! 🥊',
                case when v_mileage > 0
                     then '마일리지 +' || to_char(v_mileage, 'FM999,999,999') || '점을 드렸어요. 153이 습관이 되기 시작했어요'
                     else '153이 습관이 되기 시작했어요. 앱에서 축하 편지를 열어 보세요' end,
                '/home');
        v_starter_n := v_starter_n + 1;
      end if;
    end if;
  end loop;

  return jsonb_build_object('early', v_early_n, 'starter', v_starter_n);
end
$$;

create or replace function public.refresh_153_records()
 returns void
 language sql
 security definer
 set search_path to 'public'
as $function$
  -- done: 이미 정해진 기록은 후보를 다시 찾지 않는다 — 끝에서 어차피 버리던 줄이라 결과는 같다 (2026-12-29 · 문서 85)
  with done as materialized (select r.record_key from public.records_153 r),
  elig as (
    select p.user_id, p.created_at
      from public.profiles p
     where public.is_branch_visible(p.branch_name)
       and not coalesce(p.is_staff, false)
       and not coalesce(p.is_test_account, false)
       and not exists (select 1 from public.user_roles r
                        where r.user_id = p.user_id and r.role in ('super_admin', 'admin', 'branch_manager'))
  ),
  att as (
    select a.user_id, a.checked_in_at,
           row_number() over (partition by a.user_id order by a.checked_in_at) as n
      from public.attendance_logs a join elig e on e.user_id = a.user_id
     where not coalesce(a.is_duplicate, false)
  ),
  win as (
    select (w ->> 'starts_at')::timestamptz as starts_at, (w ->> 'ends_at')::timestamptz as ends_at
      from (select public.test153_top_window() as w) x
     where x.w is not null
  ),
  cand(k, user_id, at, v) as (
    select 'first_signup', e.user_id, e.created_at, null::numeric from elig e join auth.users au on au.id = e.user_id where coalesce(au.email, '') not ilike '%@153rankup.app'
       and not exists (select 1 from done d where d.record_key = 'first_signup')
    union all
    select 'first_app_payment', o.user_id, o.paid_at, null
      from public.payment_orders o join elig e on e.user_id = o.user_id
     where o.status = 'paid' and o.paid_at is not null and o.amount > 0
       and not exists (select 1 from done d where d.record_key = 'first_app_payment')
    union all
    select 'first_checkin', a.user_id, a.checked_in_at, null
      from public.attendance_logs a join elig e on e.user_id = a.user_id
     where a.method = 'qr_manual'
       and not exists (select 1 from done d where d.record_key = 'first_checkin')
    union all
    select 'first_100_checkins', a.user_id, a.checked_in_at, 100 from att a where a.n = 100
       and not exists (select 1 from done d where d.record_key = 'first_100_checkins')
    union all
    select 'first_lv10', h.user_id, h.created_at, 10
      from public.level_status_history h join elig e on e.user_id = h.user_id
     where h.rank_name = 'white' and h.level_number = 10
       and not exists (select 1 from done d where d.record_key = 'first_lv10')
    union all
    select x.k, h.user_id, h.created_at, x.v
      from public.level_status_history h join elig e on e.user_id = h.user_id
      join (values ('first_lv11', 11::numeric, array['blue','red','black']),
                   ('first_lv21', 21, array['red','black']),
                   ('first_lv31', 31, array['black'])) x(k, v, ranks)
        on h.rank_name::text = any (x.ranks)
    union all
    select x.k, mp.user_id, coalesce(mp.level_started_at, mp.updated_at), x.v
      from public.member_progress mp join elig e on e.user_id = mp.user_id
      join (values ('first_lv11', 11::numeric, array['blue','red','black']),
                   ('first_lv21', 21, array['red','black']),
                   ('first_lv31', 31, array['black'])) x(k, v, ranks)
        on mp.current_rank::text = any (x.ranks)
    union all
    select 'first_test153', t.user_id, t.measured_at, t.total_ms::numeric
      from public.test153_records t join elig e on e.user_id = t.user_id
     where t.official and t.finished
       and not exists (select 1 from done d where d.record_key = 'first_test153')
    union all
    -- 최초 153 PB 1위 — 한 달이 끝난 뒤에만 후보가 생긴다 (남녀 각각 1명, 153 PB 순위와 같은 순서)
    select x.k, b.user_id, b.measured_at, b.score_ms::numeric
      from win w
      cross join (values ('first_test153_top_m', '남'), ('first_test153_top_f', '여')) x(k, g)
      cross join lateral (
        select t.user_id, t.measured_at, t.score_ms
          from public.test153_records t join elig e on e.user_id = t.user_id
         where t.official and t.division = 'open' and t.gender = x.g
           and t.measured_at >= w.starts_at and t.measured_at < w.ends_at
         order by t.score_ms asc, t.measured_at asc, t.user_id
         limit 1) b
     where now() >= w.ends_at
    union all
    select 'first_journal', j.user_id, j.created_at, null
      from public.champion_journal_entries j join elig e on e.user_id = j.user_id
     where j.kind = 'journal' and j.hidden_at is null
       and not exists (select 1 from done d where d.record_key = 'first_journal')
    union all
    -- 최초 커뮤니티 사진 (2026-10-28) — 같은 지점 전체 공개(branch)로 올린 사진 글만 (친구만 · 나만 보기 · 숨긴 글 제외)
    select 'first_journal_photo', j.user_id, j.created_at, null
      from public.champion_journal_entries j join elig e on e.user_id = j.user_id
     where j.kind = 'journal' and j.hidden_at is null
       and coalesce(j.visibility, 'branch') = 'branch'
       and nullif(btrim(coalesce(j.photo_url, '')), '') is not null
       and not exists (select 1 from done d where d.record_key = 'first_journal_photo')
    union all
    select 'first_handwrap', w.user_id, w.created_at, null
      from public.handwrap_practice_logs w join elig e on e.user_id = w.user_id
     where not exists (select 1 from done d where d.record_key = 'first_handwrap')
  )
  insert into public.records_153 (record_key, user_id, achieved_at, value)
  select distinct on (c.k) c.k, c.user_id, c.at, c.v
    from cand c
   where c.at is not null and c.at <= now()
     and not exists (select 1 from public.records_153 r where r.record_key = c.k)
   order by c.k, c.at, c.user_id
  on conflict (record_key) do nothing;
$function$;

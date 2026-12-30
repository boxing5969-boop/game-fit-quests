-- 브로제이 로봇 — 두 번째 검수 2026-12-30 밤 ~ 12-31 새벽(대표님 「그렇게하자 그리고 검수와 최적화하자」)
-- 문서: docs/features/82-브로제이-자동-입력.md 「두 번째 검수」 · 로봇 코드는 가지 claude/broj-local-robot
-- 모두 운영의 지금 정의(pg_get_functiondef) 위에 고친 것 · 다시 돌려도 같다
--   락커 맞추기: 환불 신청한 분은 건드리지 않음 · 같은 번호 고객 둘은 표시만 · 돌려준 이용권은 브로제이에 남은 그것만 막음(새로 산 것은 맞춤) ·
--                돌려준 뒤 브로제이에서도 끝난 것은 앱에서도 지움(끝나는 날이 그 이용권일 때만) · 한꺼번에 많이 바뀌면 멈추고 알림(12/30 밤 번호가 하나씩 밀린 사고)
--                정말 맞는 날에는: update broj_entry_settings set rental_many_ok_at = now(), rental_synced_at = null where id = 1 → 다음 견주기 한 번만 그대로 적는다
--   문지기: 로그인 다시 한 뒤 3시간을 기다리지 않음 · 하루 몫을 다 써도 한 시간에 한 번은 다시 · 상품 짝 한 줄이 이상해도 앱 결제는 바로
--   알림: 로봇이 못 넣는 결제는 데스크로 · 넣기 전 취소는 할 일 없음 · 밤에 묻힌 「사람이 할 일」은 아침에 한 번 더 · 홀딩 · 양도만 켜 둔 때도 밀리면 알림
--   할 일: 이상한 줄 하나는 그 줄만 데스크로 · 부분 환불한 운동복을 다시 사면 환불 기록부터 · 같은 상품을 두 번 산 결제를 빠뜨리지 않게
--   홀딩: 앱에서만 드린 운동복 서비스도 같은 날수만큼(한 번만) · 대타: 「두 번 넣을까 봐」 멈춘 것은 넘기지 않음 · 사진: 다시 찍어 보낸 뒤 지워도 브로제이의 앞 사진까지 지움

-- ══ 1) 새 칸 두 개 ══
-- 한꺼번에 많이 바뀌는 것이 정말 맞는 날(휴관 연장 등) 사람이 확인하고 적는 시각 — 다음 견주기 한 번만 그대로 적는다
alter table public.broj_entry_settings add column if not exists rental_many_ok_at timestamptz;
-- 브로제이에 이 회원 사진이 올라간 적이 있나 — 다시 찍어 보내면 uploaded_at 이 비어, 「보낸 사진 지우기」를 눌러도 브로제이의 앞 사진이 남았다
alter table public.broj_face_photos add column if not exists on_broj_at timestamptz;
update public.broj_face_photos set on_broj_at = uploaded_at where on_broj_at is null and uploaded_at is not null;

-- ══ 2) 락커 · 운동복 맞추기 broj_rental_sync ══
CREATE OR REPLACE FUNCTION public.broj_rental_sync(p_key text, p_rows jsonb, p_meta jsonb DEFAULT '{}'::jsonb, p_by text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s public.broj_entry_settings%rowtype;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_n integer;
  v_prev integer;
  v_id uuid;
  v_match integer := 0;
  v_ready integer := 0;
  v_applied integer := 0;
  v_res jsonb;
  v_same jsonb;
  v_many text;
  v_ok boolean;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'BAD_ROWS';
  end if;
  v_n := jsonb_array_length(p_rows);
  select * into s from public.broj_entry_settings where id = 1 for update;
  if not found or s.rental_mode = 'off' then
    return jsonb_build_object('ok', false, 'why', 'off');
  end if;
  update public.broj_entry_settings set rental_synced_at = now() where id = 1;
  v_ok := coalesce(s.rental_many_ok_at > now() - interval '26 hours', false);

  -- 목록이 갑자기 줄었으면(화면이 덜 뜸 · 브로제이가 바뀜) 아무것도 고치지 않는다
  select r.rows_n into v_prev from public.broj_rental_syncs r where r.ok order by r.ran_at desc limit 1;
  if v_n < 10 or (v_prev is not null and v_n < v_prev * 0.6) then
    insert into public.broj_rental_syncs (ok, mode, by_who, rows_n, meta, result)
    values (false, s.rental_mode, left(p_by, 60), v_n, coalesce(p_meta, '{}'::jsonb), jsonb_build_object('why', 'too_few', 'prev', v_prev));
    return jsonb_build_object('ok', false, 'why', 'too_few', 'rows', v_n, 'prev', v_prev);
  end if;

  insert into public.broj_rental_syncs (mode, by_who, rows_n, meta)
  values (s.rental_mode, left(p_by, 60), v_n, coalesce(p_meta, '{}'::jsonb))
  returning id into v_id;

  with r as (
    select distinct on (z.phone) z.* from (
      select regexp_replace(coalesce(x ->> 'phone', ''), '\D', '', 'g') as phone,
             case when pg_input_is_valid(x ->> 'locker_live', 'date') then (x ->> 'locker_live')::date end as ll, case when pg_input_is_valid(x ->> 'locker_past', 'date') then (x ->> 'locker_past')::date end as lp,
             left(nullif(btrim(coalesce(x ->> 'locker_no', '')), ''), 40) as ln,
             case when pg_input_is_valid(x ->> 'wear_live', 'date') then (x ->> 'wear_live')::date end as wl, case when pg_input_is_valid(x ->> 'wear_past', 'date') then (x ->> 'wear_past')::date end as wp,
             coalesce((x ->> 'locker_void')::boolean, false) as lv, coalesce((x ->> 'wear_void')::boolean, false) as wv,
             coalesce((x ->> 'dup')::boolean, false) as dup
        from jsonb_array_elements(p_rows) x) z
     where z.phone ~ '^01\d{8,9}$'
     order by z.phone
  ), p as (
    select pr.user_id, regexp_replace(coalesce(pr.phone_number, ''), '\D', '', 'g') as phone,
           pr.locker_end, pr.sportswear_end, pr.locker_label,
           count(*) over (partition by regexp_replace(coalesce(pr.phone_number, ''), '\D', '', 'g')) as same
      from public.profiles pr
     where pr.branch_name = s.branch_name and pr.merged_into is null and coalesce(pr.is_test_account, false) = false
  ), g as (
    -- 앱에서 돌려준(취소 · 부분 환불) 락카 · 운동복 — e 그 이용권 끝 · h 산 뒤에 홀딩한 날수 · note 로봇이 넣은 기간 · open 브로제이 환불 기록이 아직
    select o.user_id, z.kind, z.e, e.note, coalesce(e.refund_status, '') <> 'done' as open,
           (select coalesce(sum(q.hold_days), 0)::int from public.membership_requests q
             where q.user_id = o.user_id and q.type in ('hold', 'postpone') and q.status = 'approved' and q.processed_at > o.paid_at) as h
      from (select i.order_id, i.kind, i.end_date as e from public.payment_order_items i
             where i.kind in ('locker', 'sportswear') and i.reverted_at is not null
            union all
            select a.order_id, k.kind, k.e from public.promo_rental_applied a
             cross join lateral (values ('locker', a.locker_end), ('sportswear', a.sportswear_end)) k(kind, e)
             where a.reverted_at is not null) z
      join public.payment_orders o on o.id = z.order_id
      left join public.broj_entries e on e.order_id = o.id
     where z.e >= v_today
  ), l as (
    -- 앱에 지금 살아 있는 락카 · 운동복(산 것 · 세트 · 서비스)
    select o.user_id, i.kind from public.payment_order_items i join public.payment_orders o on o.id = i.order_id and o.status = 'paid'
     where i.kind in ('locker', 'sportswear') and i.applied_at is not null and i.reverted_at is null and i.end_date >= v_today
    union
    select o.user_id, k.kind from public.promo_rental_applied a join public.payment_orders o on o.id = a.order_id and o.status = 'paid'
     cross join lateral (values ('locker', a.locker_end), ('sportswear', a.sportswear_end)) k(kind, e)
     where a.reverted_at is null and k.e >= v_today
    union
    select ga.user_id, ga.kind from public.rental_gift_applied ga where ga.reverted_at is null and ga.end_date >= v_today
  ), x as (
    -- 앱에서 산 락카(돌려준 것 빼고 · 아직 안 끝난 것)
    select o.user_id, min(z.s) as s, max(z.e) as e from (
      select i.order_id, i.start_date as s, i.end_date as e from public.payment_order_items i
       where i.kind = 'locker' and i.applied_at is not null and i.reverted_at is null and i.end_date >= v_today
      union all
      -- 세트(3개월)는 산 날이 아니라 쓰기 시작하는 날부터 — 12/7 에 산 12/23 시작 세트를 12/7 부터 「번호가 없다」고 세지 않게
      select a.order_id, greatest((a.locker_end + 1 - interval '3 months')::date, (a.applied_at at time zone 'Asia/Seoul')::date), a.locker_end from public.promo_rental_applied a
       where a.reverted_at is null and a.locker_end >= v_today
    ) z join public.payment_orders o on o.id = z.order_id and o.status = 'paid' and o.branch_name = s.branch_name
     group by o.user_id
  ), m as (
    select p.user_id, p.locker_end, p.sportswear_end, p.locker_label, r.ll, r.lp, r.ln, r.wl, r.wp, r.lv, r.wv, x.s as xs, x.e as xe, r.phone is not null as hit,
           coalesce(r.dup, false) as dup,
           -- 앱에서 산 락카인데 브로제이에 번호가 아직 없다 — 브로제이에서 돌려줬거나(lv) 산 뒤에 끝난 락커가 있으면 그것이 산 락카다
           --   다만 로봇이 앞 락커가 끝난 다음 날부터 이어 넣은 것이면(기록 글) 끝난 것은 앞 락커다 — 새 락커 번호를 아직 안 정했다
           r.ll is null and x.e is not null and not coalesce(r.lv, false)
             and (r.lp is null or r.lp < x.s
                  or exists (select 1 from public.payment_orders o join public.broj_entries e on e.order_id = o.id
                              where o.user_id = p.user_id and o.status = 'paid'
                                and position('락커가 ' || to_char(r.lp, 'MM/DD') || '까지 남아 있어' in coalesce(e.note, '')) > 0)) as un,
           -- 브로제이 끝이 돌려준 이용권의 끝(±3일 · 그 뒤 홀딩한 만큼)이거나 로봇이 넣었다고 적은 기간이면, 브로제이에 남아 있는 그 이용권이다 → 되살리지 않는다.
           --   그 밖의 날짜는 새로 산 것 — 예전엔 돌려준 적이 있으면 그 날짜가 지날 때까지 새로 산 것도 못 맞췄다
           exists (select 1 from g where g.user_id = p.user_id and g.kind = 'locker' and g.open
                    and (r.ll between g.e - 3 and g.e + 3 + g.h or position('~' || r.ll::text in coalesce(g.note, '')) > 0))
             and not coalesce(abs(x.e - r.ll) <= 3, false) as lr,
           exists (select 1 from g where g.user_id = p.user_id and g.kind = 'sportswear' and g.open
                    and (r.wl between g.e - 3 and g.e + 3 + g.h or position('~' || r.wl::text in coalesce(g.note, '')) > 0)) as wr,
           -- 브로제이에서도 끝났고 앱 날짜가 돌려준 그 이용권 것인데 앱에 다른 것이 없다 → 앱에서도 지운다.
           --   취소하면 앱이 바로 되돌리지만, 그사이 홀딩 · 맞추기로 날짜가 바뀌었으면 「누가 고친 날짜」로 보고 그대로 두어 끝까지 남았다.
           --   지우는 일이라 날짜가 딱 맞을 때만(그 끝 · 그 끝 + 홀딩 날수, 사흘 안) — 데스크가 그 뒤에 새로 판 락카까지 지우지 않게
           r.ll is null and not exists (select 1 from l where l.user_id = p.user_id and l.kind = 'locker')
             and exists (select 1 from g where g.user_id = p.user_id and g.kind = 'locker'
                          and (p.locker_end between g.e - 3 and g.e + 3 or p.locker_end between g.e + g.h - 3 and g.e + g.h + 3
                               or position('~' || p.locker_end::text in coalesce(g.note, '')) > 0)) as lx,
           r.wl is null and not exists (select 1 from l where l.user_id = p.user_id and l.kind = 'sportswear')
             and exists (select 1 from g where g.user_id = p.user_id and g.kind = 'sportswear'
                          and (p.sportswear_end between g.e - 3 and g.e + 3 or p.sportswear_end between g.e + g.h - 3 and g.e + g.h + 3
                               or position('~' || p.sportswear_end::text in coalesce(g.note, '')) > 0)) as wx,
           -- 브로제이에 아직 안 들어간 결제(취소했는데 브로제이 환불 전도) · 승인된 홀딩 · 환불 신청 — 이번엔 건드리지 않는다
           (exists (select 1 from public.payment_orders o left join public.broj_entries e on e.order_id = o.id
                     where o.user_id = p.user_id and o.branch_name = s.branch_name
                       and ((o.status = 'paid' and o.paid_at >= s.go_live_at and coalesce(o.bill_id, '') not like 'TEST-%'
                             and coalesce(e.status, '') not in ('done', 'skipped'))
                            or (o.status in ('canceled', 'refunded') and e.cancel_noticed_at is null and e.status in ('done', 'skipped'))))
            or exists (select 1 from public.membership_requests q left join public.broj_hold_entries h on h.request_id = q.id
                        where q.user_id = p.user_id and q.status = 'approved' and q.type in ('hold', 'postpone')
                          and q.branch_name = s.branch_name and coalesce(q.hold_days, 0) > 0
                          and q.processed_at >= s.hold_since and coalesce(h.status, '') not in ('done', 'skipped'))
            -- 앱으로 환불을 신청한 분(데스크에서 산 것도) — 브로제이 환불 기록이 늦으면 끝난 락카 · 운동복이 앱에 되살아난다(12/30 한 분)
            or exists (select 1 from public.membership_requests q
                        where q.user_id = p.user_id and q.type = 'refund' and q.status in ('pending', 'approved')
                          and coalesce(q.processed_at, q.created_at) > now() - interval '30 days')) as busy
      from p left join r on r.phone = p.phone left join x on x.user_id = p.user_id
     where p.same = 1 and (r.phone is not null or x.user_id is not null)
  ), d as (
    select m.user_id, 'locker_end'::text as field, m.locker_end::text as old_value,
           case when m.un then m.xs::text || '~' || m.xe::text else coalesce(m.ll, m.lp)::text end as new_value,
           case when m.dup then 'dup' when m.busy then 'busy' when m.un then 'unassigned' when m.lx then null when m.ll is null then 'ended'
                when m.locker_end > m.ll then 'shorter' when m.lr then 'refunded' end as held
      from m
     where (m.ll is not null and m.locker_end is distinct from m.ll)
        or (m.ll is null and (m.lp is not null or m.lv or m.xe is not null) and m.locker_end >= v_today)
    union all
    select m.user_id, 'sportswear_end', m.sportswear_end::text, coalesce(m.wl, m.wp)::text,
           case when m.dup then 'dup' when m.busy then 'busy' when m.wx then null when m.wl is null then 'ended' when m.sportswear_end > m.wl then 'shorter' when m.wr then 'refunded' end
      from m
     where (m.wl is not null and m.sportswear_end is distinct from m.wl)
        or (m.wl is null and (m.wp is not null or m.wv) and m.sportswear_end >= v_today)
    union all
    select m.user_id, 'locker_label', m.locker_label, m.ln, case when m.dup then 'dup' when m.busy then 'busy' when m.lr then 'refunded' end
      from m where (m.ll is not null and m.ln is not null and m.locker_label is distinct from m.ln)
                or (m.lx and (m.lp is not null or m.lv) and m.locker_end >= v_today and nullif(btrim(m.locker_label), '') is not null)
  ), ins as (
    insert into public.broj_rental_diffs (sync_id, user_id, field, old_value, new_value, held)
    select v_id, d.user_id, d.field, d.old_value, d.new_value, d.held from d
    returning 1
  )
  select count(*) filter (where m.hit),
         jsonb_build_object('locker_end', count(*) filter (where m.locker_end = m.ll), 'sportswear_end', count(*) filter (where m.sportswear_end = m.wl),
                            'locker_label', count(*) filter (where m.locker_label = m.ln))
    into v_match, v_same from m;

  -- 이미 적혀 있던 것이 셋 넘게 바뀌는데 그대로인 것보다 많으면, 회원이 아니라 브로제이 쪽 세는 법이 바뀐 것이다 → 그 칸은 하나도 적지 않고 알린다
  --   (12/30 밤 락카 번호 75명이 하나씩 작게 적혔다가 되돌림 — 데스크가 적어 둔 다섯 명 번호가 모두 달라진 것이 그 신호였다)
  --   정말 모두 바뀐 날(휴관으로 전원 연장 등)은 확인한 뒤 rental_many_ok_at 에 지금 시각을 적으면 하루 안의 다음 견주기 한 번만 그대로 적는다
  with c as (
    select d.field, count(*) as n from public.broj_rental_diffs d
     where d.sync_id = v_id and d.held is null and nullif(btrim(d.old_value), '') is not null group by d.field
  ), u as (
    update public.broj_rental_diffs d set held = 'many' from c
     where d.sync_id = v_id and d.held is null and d.field = c.field and c.n >= 3 and c.n > (v_same ->> c.field)::int
       and not v_ok
    returning d.field
  )
  select string_agg(case t.field when 'locker_label' then '락카 번호' when 'locker_end' then '락카 끝나는 날' else '운동복 끝나는 날' end || ' ' || t.n || '명', ' · ' order by t.field)
    into v_many from (select u.field, count(*) as n from u group by u.field) t;

  if s.rental_mode = 'apply' then
    update public.profiles p set locker_end = d.new_value::date
      from public.broj_rental_diffs d
     where d.sync_id = v_id and d.field = 'locker_end' and d.held is null and p.user_id = d.user_id and p.merged_into is null
       and p.locker_end is not distinct from d.old_value::date; -- 견주는 사이 앱에서 바뀌었으면 덮지 않는다
    update public.profiles p set sportswear_end = d.new_value::date
      from public.broj_rental_diffs d
     where d.sync_id = v_id and d.field = 'sportswear_end' and d.held is null and p.user_id = d.user_id and p.merged_into is null
       and p.sportswear_end is not distinct from d.old_value::date; -- 견주는 사이 앱에서 바뀌었으면 덮지 않는다
    update public.profiles p set locker_label = d.new_value, locker_updated_at = now(), locker_updated_by = null
      from public.broj_rental_diffs d
     where d.sync_id = v_id and d.field = 'locker_label' and d.held is null and p.user_id = d.user_id and p.merged_into is null
       and p.locker_label is not distinct from d.old_value; -- 견주는 사이 앱에서 바뀌었으면 덮지 않는다
    update public.broj_rental_diffs set applied = true where sync_id = v_id and held is null;
    get diagnostics v_applied = row_count;
  end if;

  select count(*) filter (where held is null),
         jsonb_build_object(
           'ready', jsonb_build_object('locker_end', count(*) filter (where held is null and field = 'locker_end'),
                                       'sportswear_end', count(*) filter (where held is null and field = 'sportswear_end'),
                                       'locker_label', count(*) filter (where held is null and field = 'locker_label')),
           'shorter', count(*) filter (where held = 'shorter'), 'ended', count(*) filter (where held = 'ended'),
           'busy', count(*) filter (where held = 'busy'), 'refunded', count(*) filter (where held = 'refunded'),
           'unassigned', count(*) filter (where held = 'unassigned'), 'dup', count(*) filter (where held = 'dup'),
           'many', count(*) filter (where held = 'many'), 'applied', v_applied)
    into v_ready, v_res
    from public.broj_rental_diffs where sync_id = v_id;
  update public.broj_rental_syncs set matched = v_match, result = v_res where id = v_id;
  if v_ok and s.rental_mode = 'apply' then
    update public.broj_entry_settings set rental_many_ok_at = null where id = 1; -- 한 번만
  end if;
  if v_many is not null and s.rental_mode = 'apply' then
    perform public.broj_robot_notify(p_key, '🔐 락카 · 운동복 맞추기', '브로제이와 맞춰 보니 한꺼번에 너무 많이 달라져서 앱에 적지 않았어요(' || v_many || ') — 확인이 필요해요. 클로드에게 「락카 맞추기 봐 줘」라고 말해 주세요');
  end if;
  delete from public.broj_rental_syncs where ran_at < now() - interval '60 days';
  return jsonb_build_object('ok', true, 'mode', s.rental_mode, 'rows', v_n, 'matched', v_match, 'diffs', v_ready, 'applied', v_applied) || (v_res - 'applied');
end;
$function$;

-- ══ 3) 계획 _broj_order_plan — 말일에 산 세트의 시작일 ══
CREATE OR REPLACE FUNCTION public._broj_order_plan(p_order uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  o public.payment_orders%rowtype;
  it record;
  ml jsonb;
  v_lines jsonb := '[]'::jsonb;
  v_desk text[] := '{}';
  v_checks text[] := '{}';
  v_name text; v_phone text; v_birth text; v_gender text;
  v_payer_name text; v_payer_phone text;
  v_paid_day date;
  v_key text;
  v_map jsonb;
  v_price bigint;
  v_amount bigint;
  v_disc bigint;
  v_start date;
  v_end date;
  v_sum bigint := 0;
  v_prod record;
  v_pra record;
  v_roster_start date;
  v_total_price bigint;
  v_disc_left bigint;
  v_has_items boolean;
  v_note text;
begin
  select * into o from public.payment_orders where id = p_order;
  if not found then
    return null;
  end if;
  v_paid_day := (coalesce(o.paid_at, o.created_at) at time zone 'Asia/Seoul')::date;

  select p.name, regexp_replace(coalesce(p.phone_number, ''), '[^0-9]', '', 'g'), public._broj_birth(p.birth_date),
         case p.gender when '남' then '남성' when '여' then '여성' end
    into v_name, v_phone, v_birth, v_gender
    from public.profiles p where p.user_id = o.user_id
   order by (p.merged_into is null) desc limit 1;
  if coalesce(v_phone, '') !~ '^01\d{8,9}$' then
    v_desk := array_append(v_desk, '회원 전화번호가 없거나 이상함');
  end if;
  if o.paid_by is not null and o.paid_by <> o.user_id then
    select p.name, regexp_replace(coalesce(p.phone_number, ''), '[^0-9]', '', 'g')
      into v_payer_name, v_payer_phone
      from public.profiles p where p.user_id = o.paid_by
     order by (p.merged_into is null) desc limit 1;
    v_desk := array_append(v_desk, '보호자 결제 — 데스크가 회원 · 번호를 확인해 넣어 주세요');
  end if;

  select exists (select 1 from public.payment_order_items i where i.order_id = o.id) into v_has_items;

  if v_has_items then
    -- 장바구니 주문: 줄마다 짝 하나 (수강권 → 락카 → 운동복)
    for it in
      select i.* from public.payment_order_items i
       where i.order_id = o.id and i.reverted_at is null
       order by case i.kind when 'membership' then 0 when 'locker' then 1 else 2 end, i.created_at
    loop
      if it.kind = 'membership' then
        v_key := 'membership:' || it.product_name;
        select m.lines into v_map from public.broj_product_map m where m.app_key = v_key;
      else
        select m.lines into v_map from public.broj_product_map m where m.app_key = it.kind || ':' || it.months;
        if v_map is null then
          select m.lines into v_map from public.broj_product_map m where m.app_key = it.kind || ':*';
        end if;
      end if;
      if v_map is null or jsonb_array_length(v_map) <> 1 then
        v_desk := array_append(v_desk, ('짝 없는 상품: ' || coalesce(it.product_name, it.kind)));
        continue;
      end if;
      ml := v_map -> 0;
      v_price := coalesce((ml ->> 'price')::bigint, (ml ->> 'per_month')::bigint * greatest(coalesce(it.months, 1), 1));
      v_amount := coalesce(it.amount, 0);
      v_disc := v_price - v_amount;
      if v_disc < 0 then
        v_checks := array_append(v_checks, ('앱 금액이 브로제이 정가보다 큼: ' || coalesce(it.product_name, it.kind)));
        v_price := v_amount;
        v_disc := 0;
      end if;
      v_note := concat_ws(' · ',
        case when coalesce(it.list_amount, v_amount) < v_price then '앱 할인 ' || to_char(v_price - coalesce(it.list_amount, v_amount), 'FM999,999,999') end,
        case when coalesce(it.mileage_used, 0) > 0 then '마일리지 ' || to_char(it.mileage_used, 'FM999,999,999') end);
      if it.start_date is null or it.end_date is null then
        v_desk := array_append(v_desk, ('기간이 아직 없음(결제 반영 전): ' || coalesce(it.product_name, it.kind)));
      end if;
      if ml ? 'check' then
        v_checks := array_append(v_checks, (ml ->> 'check'));
      end if;
      v_lines := v_lines || jsonb_build_object(
        'app', it.product_name, 'app_kind', it.kind, 'app_months', it.months,
        'product', ml ->> 'product', 'type', ml ->> 'type',
        'start', it.start_date, 'end', it.end_date,
        'price', v_price, 'discount', v_disc, 'amount', v_amount,
        'discount_note', nullif(v_note, ''),
        'custom', coalesce((ml ->> 'custom')::boolean, false),
        'locker_number', case when it.kind = 'locker' then '비워 둠(데스크 배정)' end);
      v_sum := v_sum + v_amount;
    end loop;
  else
    -- 예전 단품 주문(진흥회 MOU · 예전 수강권): 상품 하나 → 짝 여러 줄 · 할인은 앞줄부터 나눔
    select p.id, p.name, p.category, p.duration_days into v_prod from public.membership_products p where p.id = o.product_id;
    v_map := null;
    if v_prod.id is not null then
      select m.lines into v_map from public.broj_product_map m where m.app_key = 'product:' || v_prod.id::text;
      if v_map is null and v_prod.category = 'membership' then
        select m.lines into v_map from public.broj_product_map m where m.app_key = 'membership:' || v_prod.name;
      end if;
    end if;
    if v_map is null then
      v_desk := array_append(v_desk, ('짝 없는 상품: ' || coalesce(o.product_name, v_prod.name, '?')));
    else
      select r.* into v_pra from public.promo_rental_applied r where r.order_id = o.id;
      select ro.start_date into v_roster_start
        from public.promo_roster ro
       where ro.phone = v_phone and ro.campaign_key = 'kwsa_2026'
       limit 1;
      -- 12/20 PT: price_from = 'order' 줄은 앱 결제 정가(list_price)를 브로제이 줄 정가로 쓴다(브로제이 상품 정가와 달라 이 주문만 바꿔 넣음 · set_price)
      select coalesce(sum(case when x ->> 'price_from' = 'order'
                               then coalesce(o.list_price::bigint, o.amount::bigint, (x ->> 'price')::bigint, 0)
                               else coalesce((x ->> 'price')::bigint, 0) end), 0)
        into v_total_price from jsonb_array_elements(v_map) x;
      v_disc_left := greatest(v_total_price - coalesce(o.amount, 0), 0);
      if v_total_price < coalesce(o.amount, 0) then
        v_checks := array_append(v_checks, '앱 금액이 브로제이 정가 합보다 큼');
      end if;
      for ml in select x from jsonb_array_elements(v_map) x
      loop
        v_price := case when ml ->> 'price_from' = 'order'
                        then coalesce(o.list_price::bigint, o.amount::bigint, (ml ->> 'price')::bigint, 0)
                        else coalesce((ml ->> 'price')::bigint, 0) end;
        v_disc := least(v_disc_left, v_price);
        v_disc_left := v_disc_left - v_disc;
        v_amount := v_price - v_disc;
        v_start := null;
        v_end := null;
        if ml ->> 'dates' = 'rental:sportswear' or ml ->> 'dates' = 'rental:locker' then
          v_end := case when ml ->> 'dates' = 'rental:sportswear' then v_pra.sportswear_end else v_pra.locker_end end;
          if v_end is not null then
            -- 말일에 시작하면 거꾸로 셈한 시작이 하루 이틀 앞선다(1/31 → 끝 4/29 → 1/30 · 11/30 → 11/28) →
            --   앱이 적어 둔 시작일 · 명단 시작일 · 결제한 날 가운데 끝이 딱 맞는 날이 있으면 그날, 없으면 거꾸로 셈하되 결제한 날보다 앞서지 않게
            v_start := coalesce(
              (select c.d from unnest(array[case when o.raw ->> '_os_start_date' ~ '^\d{4}-\d{2}-\d{2}$' then (o.raw ->> '_os_start_date')::date end, v_roster_start, v_paid_day]) with ordinality c(d, no)
                where (c.d + make_interval(months => coalesce((ml ->> 'months')::int, 3)))::date - 1 = v_end order by c.no limit 1),
              greatest((v_end + 1 - make_interval(months => coalesce((ml ->> 'months')::int, 3)))::date, v_paid_day));
          else
            v_start := greatest(v_paid_day, coalesce(v_roster_start, v_paid_day));
            v_end := (v_start + make_interval(months => coalesce((ml ->> 'months')::int, 3)))::date - 1;
          end if;
        elsif ml ->> 'dates' = 'paid' then
          -- 12/20 PT(예약권): 결제한 날부터 브로제이 상품 기간(개월) — 앱에는 PT 기간이 없다
          v_start := v_paid_day;
          v_end := (v_start + make_interval(months => coalesce((ml ->> 'months')::int, 1)))::date - 1;
        elsif ml ->> 'dates' = 'item' then
          -- 2026-12-30: 시작일은 앱이 153OS 이용권에 맞춰 둔 날(raw._os_start_date — 재등록은 앞 수강권이 끝난 다음 날),
          --   개월은 앱 상품 기간(÷30일) — 수험생 3+1개월(120일)을 짝 표의 브로제이 상품 개월(3)로 넣으면 한 달이 빠진다
          v_start := case when o.raw ->> '_os_start_date' ~ '^\d{4}-\d{2}-\d{2}$' then (o.raw ->> '_os_start_date')::date end;
          if v_start is null then
            v_start := v_paid_day;
            v_checks := array_append(v_checks, '예전 주문 — 기간은 결제한 날부터로 계산(앱 기록에 시작일 없음)');
          end if;
          v_end := (v_start + make_interval(months => coalesce(nullif(round(v_prod.duration_days / 30.0)::int, 0), (ml ->> 'months')::int, 1)))::date - 1;
        end if;
        if ml ? 'check' then
          v_checks := array_append(v_checks, (ml ->> 'check'));
        end if;
        v_lines := v_lines || jsonb_build_object(
          'app', coalesce(o.product_name, v_prod.name), 'app_kind', 'product', 'app_months', null,
          'product', ml ->> 'product', 'type', ml ->> 'type',
          'start', v_start, 'end', v_end,
          'price', v_price, 'discount', v_disc, 'amount', v_amount,
          'discount_note', case when v_disc > 0 then
              concat_ws(' · ',
                case when coalesce(o.mileage_used, 0) > 0 then '마일리지 ' || to_char(o.mileage_used, 'FM999,999,999') end,
                '앱 할인가') end,
          'custom', false,
          'set_price', coalesce((ml ->> 'set_price')::boolean, false),
          'locker_number', case when ml ->> 'type' = '락커' then '비워 둠(데스크 배정)' end);
        v_sum := v_sum + v_amount;
      end loop;
    end if;
  end if;

  if jsonb_array_length(v_lines) > 0 and v_sum <> coalesce(o.amount, 0) and coalesce(array_length(v_desk, 1), 0) = 0 then
    v_desk := array_append(v_desk, ('금액 계산이 안 맞음(앱 ' || to_char(coalesce(o.amount, 0), 'FM999,999,999') || '원 · 계획 ' || to_char(v_sum, 'FM999,999,999') || '원)'));
  end if;

  return jsonb_build_object(
    'order_id', o.id,
    'order_status', o.status,
    'paid_at', to_char(coalesce(o.paid_at, o.created_at) at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'),
    'paid_day', v_paid_day,
    'member', jsonb_build_object('user_id', o.user_id, 'name', v_name, 'phone', v_phone, 'birth', v_birth, 'gender', v_gender),
    'payer', case when v_payer_name is not null or v_payer_phone is not null
                  then jsonb_build_object('name', v_payer_name, 'phone', v_payer_phone) end,
    'pay', jsonb_build_object('total', coalesce(o.amount, 0), 'method', '카드', 'card', o.appr_card, 'appr_num', o.appr_num,
                              'mileage', coalesce(o.mileage_used, 0), 'list', o.list_price),
    'memo', '마이복서153 앱 결제 ' || to_char(coalesce(o.paid_at, o.created_at) at time zone 'Asia/Seoul', 'MM/DD HH24:MI')
            || case when coalesce(o.appr_num, '') <> '' then ' · 승인번호 ' || o.appr_num else '' end,
    'lines', v_lines,
    'lines_total', v_sum,
    'desk', to_jsonb(v_desk),
    'checks', to_jsonb(v_checks)
  );
end;
$function$;

-- ══ 4) 한 줄의 계획 _broj_plan_safe — 이상한 줄 하나에 모두 멈추지 않게 ══
CREATE OR REPLACE FUNCTION public._broj_plan_safe(p_kind text, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- 한 줄의 계획 — 만들다 오류가 나면 그 줄만 데스크로(예전엔 이상한 줄 하나에 할 일 목록 · 문지기 · 감시가 함께 멈춰 모든 결제가 섰다)
declare
  v jsonb;
begin
  v := case p_kind when 'hold' then public._broj_hold_plan(p_id) when 'transfer' then public._broj_transfer_plan(p_id) else public._broj_order_plan(p_id) end;
  if v is null then
    raise exception '계획이 비어 있음';
  end if;
  return v;
exception when others then
  return jsonb_build_object(case when p_kind = 'order' then 'order_id' else 'request_id' end, p_id, 'member', '{}'::jsonb, 'pay', '{}'::jsonb,
                            'lines', '[]'::jsonb, 'checks', '[]'::jsonb, 'desk', jsonb_build_array('넣을 내용을 못 만듦(' || left(sqlerrm, 80) || ')'));
end;
$function$;
revoke all on function public._broj_plan_safe(text, uuid) from public, anon, authenticated;

-- ══ 5) 할 일 broj_entry_pending ══
CREATE OR REPLACE FUNCTION public.broj_entry_pending(p_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s public.broj_entry_settings%rowtype;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  select * into s from public.broj_entry_settings where id = 1;
  if not found then
    return jsonb_build_object('enabled', false, 'orders', '[]'::jsonb, 'cancels', '[]'::jsonb, 'refunds', '[]'::jsonb,
                              'photo_enabled', false, 'hold_enabled', false, 'holds', '[]'::jsonb,
                              'transfer_enabled', false, 'transfers', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'enabled', s.enabled,
    'photo_enabled', s.photo_enabled,
    'refund_mode', s.refund_mode,
    'hold_enabled', s.hold_enabled,
    'transfer_enabled', s.transfer_enabled,
    'branch', s.branch_name,
    'orders', case when not s.enabled then '[]'::jsonb else coalesce((
      select jsonb_agg(pl.j
                       || jsonb_build_object('attempts', coalesce(e.attempts, 0), 'last_note', e.note,
                                             'backfill', o.id = any (s.backfill_orders),
                                             -- 같은 회원이 이틀 안에 같은 상품을 산 다른 결제 가운데 브로제이에 있다고 적힌 수 — 둘째를 「이미 있음」으로 빠뜨리지 않게
                                             'same_paid', (select count(*) from public.payment_orders y
                                                             join public.broj_entries ey on ey.order_id = y.id and ey.status in ('done', 'skipped')
                                                            where y.user_id = o.user_id and y.branch_name = o.branch_name and y.id <> o.id and y.status = 'paid'
                                                              and y.product_name = o.product_name and abs(extract(epoch from y.paid_at - o.paid_at)) < 172800))
                       || case when c.txt is null then '{}'::jsonb
                               else jsonb_build_object('desk', coalesce(pl.j -> 'desk', '[]'::jsonb) || to_jsonb(c.txt)) end
                       order by o.paid_at)
        from public.payment_orders o
        left join public.broj_entries e on e.order_id = o.id
        cross join lateral (select public._broj_plan_safe('order', o.id) as j) pl
        -- 12/30: 앞 결제를 취소했는데 브로제이 환불 기록이 아직이면 그 이용권이 살아 있는 것으로 보여, 새 결제를 「이미 있음」으로 빠뜨리거나
        --        운동복 · 락커를 그 뒤로 밀어 넣는다 → 환불 기록부터(관리자가 이 글을 보고 「다시 시도」를 누르면 그대로 넣는다)
        left join lateral (
          select '앞 결제(' || to_char(x.paid_at at time zone 'Asia/Seoul', 'MM/DD') || ' ' || to_char(x.amount, 'FM999,999,999')
                 || '원)' || case when x.status = 'paid' then '에서 일부 돌려준' else '' end
                 || ' 취소분이 브로제이에 남아 있을 수 있음 — 환불 기록부터 하고 「다시 시도」를 눌러 주세요' as txt
            from public.payment_orders x
            join public.broj_entries ex on ex.order_id = x.id
           where x.user_id = o.user_id and x.branch_name = o.branch_name and x.id <> o.id
             and ex.status in ('done', 'skipped') and coalesce(ex.refund_status, '') <> 'done'
             and ((x.status in ('canceled', 'refunded') and x.paid_at > o.paid_at - interval '60 days')
                  -- 부분 환불(결제는 살아 있고 운동복만 돌려준 것 등) — 같은 종류를 다시 사면 돌려준 기간 뒤로 몇 달이 밀려 들어간다
                  or (x.status = 'paid' and exists (
                        select 1 from public.payment_order_items ri
                          join jsonb_array_elements(coalesce(pl.j -> 'lines', '[]'::jsonb)) ln
                            on ln ->> 'type' = case ri.kind when 'sportswear' then '대여권' when 'locker' then '락커' else '멤버십' end
                         where ri.order_id = x.id and ri.reverted_at is not null
                           and ri.end_date >= (o.paid_at at time zone 'Asia/Seoul')::date)))
             and not (coalesce(e.note, '') like '%취소분이 브로제이에%' and e.note like '%다시 시도(%')
           order by x.paid_at desc limit 1) c on true
       where o.status = 'paid'
         and o.branch_name = s.branch_name
         and coalesce(o.bill_id, '') not like 'TEST-%'
         and (o.paid_at >= s.go_live_at or o.id = any (s.backfill_orders))
         and (e.order_id is null or (e.status = 'failed' and e.attempts < 3))
         and not exists (select 1 from public.payment_order_items i
                          where i.order_id = o.id and i.applied_at is null and i.reverted_at is null)
         -- 12/30: 항목 없는 수강권 결제는 앱이 시작일(raw._os_start)을 적을 때까지 기다린다 — 최대 10분
         and not (o.raw -> '_os_start' is null and coalesce(o.paid_at, o.created_at) > now() - interval '10 minutes'
                  and not exists (select 1 from public.payment_order_items i where i.order_id = o.id)
                  and exists (select 1 from public.membership_products mp where mp.id = o.product_id and mp.category = 'membership'))
    ), '[]'::jsonb) end,
    -- 브로제이에 넣은 뒤 앱에서 취소된 결제 — 처음 본 것(알림 · 환불 대기로 넘김)
    -- 12/30: 데스크가 먼저 넣어 「이미 있음」 · 「건너뛰기」로 넘긴 결제도(예전엔 취소돼도 아무 안내가 없었다)
    'cancels', coalesce((
      select jsonb_agg(jsonb_build_object(
               'order_id', o.id, 'order_status', o.status,
               'paid_at', to_char(o.paid_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'),
               'amount', o.amount, 'product', o.product_name,
               'customer', e.broj_customer, 'entered_at', e.entered_at)
             order by o.paid_at)
        from public.payment_orders o
        join public.broj_entries e on e.order_id = o.id
       where e.status in ('done', 'skipped')
         and o.status in ('canceled', 'refunded') and e.cancel_noticed_at is null
    ), '[]'::jsonb),
    -- 브로제이 환불 기록 할 일 — 관리자가 「환불 진행」을 눌렀거나 자동 · 꺼져 있으면 없음
    'refunds', case when s.refund_mode = 'off' then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
               'order_id', o.id, 'order_status', o.status,
               'paid_at', to_char(o.paid_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'),
               'amount', o.amount, 'product', o.product_name, 'appr_num', o.appr_num,
               'customer', e.broj_customer, 'detail', e.detail, 'entered_note', e.note,
               'phone', (select regexp_replace(coalesce(pp.phone_number, ''), '\D', '', 'g') from public.profiles pp
                          where pp.user_id = o.user_id order by (pp.merged_into is null) desc limit 1),
               'attempts', e.refund_attempts, 'approved_by', e.refund_approved_by)
             order by o.paid_at)
        from public.payment_orders o
        join public.broj_entries e on e.order_id = o.id
       where e.status = 'done' and o.status in ('canceled', 'refunded')
         and e.refund_status = 'approved' and e.refund_attempts < 3
    ), '[]'::jsonb) end,
    -- 앱에서 승인한 홀딩 → 브로제이 홀딩(2026-12-15) — hold_since 뒤 승인만 · 실패 3번까지 다시
    'holds', case when not s.hold_enabled then '[]'::jsonb else coalesce((
      select jsonb_agg(public._broj_plan_safe('hold', r.id)
                       || jsonb_build_object('attempts', coalesce(h.attempts, 0), 'last_note', h.note)
                       order by r.processed_at)
        from public.membership_requests r
        left join public.broj_hold_entries h on h.request_id = r.id
       where r.status = 'approved'
         and r.type in ('hold', 'postpone')
         and coalesce(r.hold_days, 0) > 0
         and r.branch_name = s.branch_name
         and r.processed_at >= s.hold_since
         and (h.request_id is null or (h.status = 'failed' and h.attempts < 3))
    ), '[]'::jsonb) end,
    -- 앱에서 승인한 양도 → 브로제이 양도(2026-12-17) — transfer_since 뒤 승인만 · 실패 3번까지 다시
    'transfers', case when not s.transfer_enabled then '[]'::jsonb else coalesce((
      select jsonb_agg(public._broj_plan_safe('transfer', r.id)
                       || jsonb_build_object('attempts', coalesce(t.attempts, 0), 'last_note', t.note)
                       order by r.processed_at)
        from public.membership_requests r
        left join public.broj_transfer_entries t on t.request_id = r.id
       where r.status = 'approved'
         and r.type = 'transfer'
         and r.branch_name = s.branch_name
         and r.processed_at >= s.transfer_since
         and (t.request_id is null or (t.status = 'failed' and t.attempts < 3))
    ), '[]'::jsonb) end
  );
end;
$function$;

-- ══ 6) 할 일 번호 _broj_pending_ids — 진흥회 · 네이버 목록이 이상해도 앱 결제는 바로 깨운다 ══
CREATE OR REPLACE FUNCTION public._broj_pending_ids()
 RETURNS text[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_key text;
  q jsonb;
  w jsonb;
  n jsonb;
  v_ids text[];
begin
  select key into v_key from public.broj_photo_export_key where id = 1;
  q := public.broj_entry_pending(v_key);
  -- 상품 짝(broj_product_map) 한 줄이 이상하면 문지기가 오류로 끝나 앱 결제까지 정시만 기다렸다 → 그 목록만 비우고 이어 간다(알림은 broj_watchdog_tick)
  begin
    w := public.kwsa_broj_pending(v_key);
  exception when others then
    w := null;
  end;
  begin
    n := public.naver_broj_pending(v_key);
  exception when others then
    n := null;
  end;
  -- o 앱 결제 · c 취소 알림 · r 환불 기록 · h 홀딩 · t 양도 · k 진흥회 · n 네이버. 데스크 몫(desk)도 넣는다 — 기록 · 알림은 로봇이 한다
  select coalesce(array_agg(distinct x order by x), '{}') into v_ids from (
    select 'o:' || (o->>'order_id') x from jsonb_array_elements(coalesce(q->'orders', '[]')) o
    union all
    select 'c:' || (c->>'order_id') from jsonb_array_elements(coalesce(q->'cancels', '[]')) c
    union all
    select 'r:' || (r->>'order_id') from jsonb_array_elements(coalesce(q->'refunds', '[]')) r
    union all
    select 'h:' || (h->>'request_id') from jsonb_array_elements(coalesce(q->'holds', '[]')) h
    union all
    select 't:' || (t->>'request_id') from jsonb_array_elements(coalesce(q->'transfers', '[]')) t
    union all
    select 'k:' || (k->>'phone') from jsonb_array_elements(coalesce(w->'rows', '[]')) k
    union all
    select 'n:' || (r->>'id') from jsonb_array_elements(coalesce(n->'rows', '[]')) r
  ) t where x is not null;
  return v_ids;
end;
$function$;

-- ══ 7) 문지기 broj_watch_due ══
CREATE OR REPLACE FUNCTION public.broj_watch_due(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_hash text;
  s public.broj_entry_settings%rowtype;
  v_ids text[];
  v_new text[];
  v_retry text[];
  v_failed text[];
  v_stuck text[] := '{}';
  v_hour int;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  select value into v_hash from public.internal_sync_config where key = 'broj_watch_token';
  if v_hash is null or p_token is null or length(p_token) < 32
     or encode(extensions.digest(p_token, 'sha256'), 'hex') <> v_hash then
    raise exception 'FORBIDDEN';
  end if;

  select * into s from public.broj_entry_settings where id = 1;
  if not found or not s.instant_enabled then
    return jsonb_build_object('due', false, 'why', 'off');
  end if;
  if not (s.enabled or s.refund_mode <> 'off' or s.hold_enabled or s.transfer_enabled) then
    return jsonb_build_object('due', false, 'why', 'off');
  end if;

  -- 12/30: 노트북 문지기가 살아 있다는 표시 — 5분에 한 번만 적는다(broj_watchdog_tick 이 본다)
  if s.watch_beat_at is null or s.watch_beat_at < now() - interval '5 minutes' then
    update public.broj_entry_settings set watch_beat_at = now() where id = 1;
  end if;

  v_hour := extract(hour from (now() at time zone 'Asia/Seoul'))::int;
  if v_hour < 7 or v_hour >= 23 then
    return jsonb_build_object('due', false, 'why', 'night');
  end if;

  if exists (select 1 from public.broj_runs r where r.finished_at is null and r.started_at > now() - interval '25 minutes') then
    return jsonb_build_object('due', false, 'why', 'running');
  end if;

  v_ids := public._broj_pending_ids();
  select coalesce(array_agg(x), '{}') into v_new from unnest(v_ids) x where not (x = any (s.watch_seen));

  -- 자체 점검(저장 없이 화면을 끝까지 따라가 보기)을 적어 두었으면 할 일이 없어도 한 회차 — 못 돌았으면 20분 뒤 다시(하루 안)
  if s.selftest_at > now() - interval '1 day' and s.robot_mode <> 'claude'
     and (s.run_requested_at is null or s.run_requested_at < s.selftest_at or s.run_requested_at < now() - interval '20 minutes') then
    update public.broj_entry_settings
       set watch_seen = v_ids, watch_at = now(), run_requested_at = now(), run_requested_by = '문지기(자체 점검)'
     where id = 1;
    return jsonb_build_object('due', true, 'new', cardinality(v_new), 'pending', cardinality(v_ids), 'selftest', true, 'robot_mode', s.robot_mode);
  end if;

  if cardinality(v_new) = 0 then
    -- 12/17: 실패한 건 다시 — 마지막 실패에서 20분 지난 건(3번 미만 · 지금 할 일 목록에 있는 것)
    --        회차 사이 20분 · 하루 6회차까지 · 브로제이 로그인 풀림으로 멈춘 회차가 3시간 안에 있으면 쉰다
    select coalesce(array_agg(x) filter (where at < now() - interval '20 minutes'), '{}'), coalesce(array_agg(x), '{}')
      into v_retry, v_failed from (
      select 'o:' || e.order_id::text x, e.updated_at at from public.broj_entries e
       where e.status = 'failed' and e.attempts < 3
      union all
      select 'h:' || h.request_id::text, h.updated_at from public.broj_hold_entries h
       where h.status = 'failed' and h.attempts < 3
      union all
      select 't:' || t.request_id::text, t.updated_at from public.broj_transfer_entries t
       where t.status = 'failed' and t.attempts < 3
      union all
      select 'k:' || r.phone, r.updated_at from public.promo_roster r
       where r.broj_status = 'failed' and r.broj_attempts < 3
      union all
      select 'n:' || c.id::text, c.updated_at from public.naver_pay_claims c
       where c.broj_status = 'failed' and c.broj_attempts < 3
    ) t where x = any (v_ids);

    -- 12/30: 불렀는데 20분이 지나도록 기록(넣음 · 데스크 · 실패)이 하나도 없는 것 — 도중에 꺼짐 · 답이 끊김 · 로그인 풀림.
    --        예전엔 「본 것」으로만 남아 정시(23:12)까지 기다렸다(12/14 16:29 결제가 413분). 환불 기록(r:)은 로봇이 넣지 않아 뺀다
    if s.watch_at is null or s.watch_at < now() - interval '20 minutes' then
      select coalesce(array_agg(x), '{}') into v_stuck
        from unnest(v_ids) x where not (x = any (v_failed)) and x not like 'r:%';
    end if;

    if cardinality(v_retry) + cardinality(v_stuck) > 0
       and not exists (select 1 from public.broj_runs r where r.started_at > now() - interval '20 minutes')
       -- 로그인 풀림으로 멈췄으면 3시간 쉰다 — 마지막 회차만 본다. 로그인을 다시 하고 한 번 돌았으면 바로 이어 간다
       and not coalesce((select r.started_at > now() - interval '3 hours' and r.note ~ '로그인.{0,6}풀'
                           from public.broj_runs r order by r.started_at desc limit 1), false)
       -- 하루 상한은 부른 횟수로 센다 — 회차 줄(broj_runs)로 세면 코드가 깨져 회차를 못 여는 날 20분마다 끝없이 부른다.
       --   다 썼어도 한 시간에 한 번은 해 본다 — 아침에 다 쓰면 밤 23:12 까지 밀린 결제가 그대로였다
       and ((case when s.retry_day = v_today then s.retry_n else 0 end) < (case when cardinality(v_stuck) > 0 then 12 else 6 end)
            or s.watch_at is null or s.watch_at < now() - interval '60 minutes') then
      update public.broj_entry_settings
         set watch_seen = v_ids, watch_at = now(), run_requested_at = now(),
             retry_day = v_today, retry_n = case when s.retry_day = v_today then s.retry_n else 0 end + 1,
             run_requested_by = case when cardinality(v_retry) > 0 then '문지기(실패 다시)' else '문지기(멈춘 것 다시)' end
       where id = 1;
      return jsonb_build_object('due', true, 'new', 0, 'retry', cardinality(v_retry) + cardinality(v_stuck),
                                'stuck', cardinality(v_stuck), 'pending', cardinality(v_ids), 'robot_mode', s.robot_mode);
    end if;

    if not (s.watch_seen <@ v_ids) then
      update public.broj_entry_settings
         set watch_seen = array(select x from unnest(s.watch_seen) x where x = any (v_ids))
       where id = 1;
    end if;
    return jsonb_build_object('due', false, 'why', 'nothing_new', 'pending', cardinality(v_ids));
  end if;

  update public.broj_entry_settings
     set watch_seen = v_ids, watch_at = now(),
         run_requested_at = now(), run_requested_by = '문지기(결제 직후)'
   where id = 1;
  return jsonb_build_object('due', true, 'new', cardinality(v_new), 'pending', cardinality(v_ids),
                            'robot_mode', s.robot_mode);
end;
$function$;

-- ══ 8) 회차 시작 broj_run_begin ══
CREATE OR REPLACE FUNCTION public.broj_run_begin(p_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s public.broj_entry_settings%rowtype;
  v_manual boolean;
  v_due boolean;
  v_id uuid;
  v_test boolean;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  select * into s from public.broj_entry_settings where id = 1 for update;
  if not (s.enabled or s.photo_enabled or s.refund_mode <> 'off' or s.hold_enabled or s.transfer_enabled) then
    return jsonb_build_object('go', false, 'why', 'off');
  end if;
  if exists (select 1 from public.broj_runs r where r.finished_at is null and r.started_at > now() - interval '25 minutes') then
    return jsonb_build_object('go', false, 'why', 'running');
  end if;
  -- 1시간이 지난 부름은 버린다 — 노트북이 꺼진 사이 남은 부름이 다음 날 정시 회차를 「문지기가 부른 것」으로 만들지 않게
  v_manual := coalesce(s.run_requested_at > now() - interval '60 minutes', false) and (s.last_run_at is null or s.run_requested_at >= s.last_run_at);
  -- 예약 작업이 15분마다 깨어나 몇 분 늦게 올 수 있어 여유 · 12/30: 3 → 5분(07:00 문지기 회차 뒤 07:12 정시가 몇 초 모자라 쉬었다)
  v_due := s.last_run_at is null or now() - s.last_run_at >= make_interval(mins => greatest(s.interval_min - 5, 1))
           -- 로그인 풀림으로 멈춘 바로 뒤 「로그인 준비」를 마쳤으면 기다리지 않고 돈다(예전엔 10분이 안 지나 그냥 끝나고, 문지기도 3시간 쉬었다)
           or coalesce((select r.note ~ '로그인.{0,6}풀' from public.broj_runs r order by r.started_at desc limit 1), false);
  if not (v_manual or v_due) then
    return jsonb_build_object('go', false, 'why', 'not_due', 'next_at', s.last_run_at + make_interval(mins => s.interval_min));
  end if;
  insert into public.broj_runs (kind, requested_by)
  values (case when v_manual then 'manual' else 'auto' end, case when v_manual then s.run_requested_by end)
  returning id into v_id;
  -- 12/30: 자체 점검 — 적어 두었거나(selftest_at) 일요일 밤 정시 회차(한 주에 한 번 · 브로제이 화면이 바뀐 것을 결제가 오기 전에 안다)
  v_test := coalesce(s.selftest_at > now() - interval '1 day', false)
         or (not v_manual and extract(isodow from now() at time zone 'Asia/Seoul') = 7 and extract(hour from now() at time zone 'Asia/Seoul') >= 22
             and coalesce(s.selftest_ran_at, '-infinity') < now() - interval '6 days');
  update public.broj_entry_settings
     set last_run_at = now(), run_requested_at = null, selftest_at = null, selftest_ran_at = case when v_test then now() else selftest_ran_at end
   where id = 1;
  return jsonb_build_object('go', true, 'run_id', v_id, 'manual', v_manual, 'selftest', v_test,
                            'orders_on', s.enabled, 'photos_on', s.photo_enabled, 'refund_mode', s.refund_mode,
                            'holds_on', s.hold_enabled, 'transfers_on', s.transfer_enabled,
                            -- 12/30: 이 회차에서 막히면 문지기가 바로 클로드 크롬을 띄우나(문지기가 부른 회차 · 하루 4번까지) — 알림 글이 사실과 맞게
                            'handoff', v_manual and s.robot_mode = 'program_claude' and coalesce(s.run_requested_by, '') like '문지기%'
                              and (select count(*) from public.broj_runs r
                                    where r.requested_by = '문지기(클로드 대타)'
                                      and r.started_at >= (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')) < 4);
end;
$function$;

-- ══ 9) 클로드 크롬 대타 broj_claude_handoff — 안전하려고 멈춘 것은 넘기지 않는다 ══
CREATE OR REPLACE FUNCTION public.broj_claude_handoff(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_hash text;
  s public.broj_entry_settings%rowtype;
  v_n int;
begin
  select value into v_hash from public.internal_sync_config where key = 'broj_watch_token';
  if v_hash is null or p_token is null or length(p_token) < 32
     or encode(extensions.digest(p_token, 'sha256'), 'hex') <> v_hash then
    raise exception 'FORBIDDEN';
  end if;

  select * into s from public.broj_entry_settings where id = 1;
  if not found or s.robot_mode = 'program' then
    return jsonb_build_object('start', false, 'why', 'mode');
  end if;
  if exists (select 1 from public.broj_runs r where r.finished_at is null and r.started_at > now() - interval '25 minutes') then
    return jsonb_build_object('start', false, 'why', 'running');
  end if;

  if s.robot_mode = 'claude' then
    -- 문지기가 broj_watch_due 에서 이미 회차를 요청해 둔다 — 그 요청이 지난 회차에 쓰였으면 새로 요청
    if s.run_requested_at is null or (s.last_run_at is not null and s.run_requested_at < s.last_run_at) then
      update public.broj_entry_settings
         set run_requested_at = now(), run_requested_by = '문지기(클로드 크롬)'
       where id = 1;
    end if;
    return jsonb_build_object('start', true, 'why', 'claude');
  end if;

  -- program_claude: 프로그램이 방금(30분 안) 실패로 남긴 건(3번 미만)이 있을 때만 · 하루 4번까지
  select count(*) into v_n from (
    select 1 from public.broj_entries e
     where e.status = 'failed' and e.attempts < 3 and e.updated_at > now() - interval '30 minutes'
    union all
    select 1 from public.broj_hold_entries h
     where h.status = 'failed' and h.attempts < 3 and h.updated_at > now() - interval '30 minutes'
    union all
    select 1 from public.promo_roster r
     where r.broj_status = 'failed' and r.broj_attempts < 3 and r.updated_at > now() - interval '30 minutes'
    union all
    select 1 from public.naver_pay_claims c
     where c.broj_status = 'failed' and c.broj_attempts < 3 and c.updated_at > now() - interval '30 minutes'
  ) t;
  if v_n = 0 then
    return jsonb_build_object('start', false, 'why', 'nothing_failed');
  end if;
  -- 2026-12-31: 로봇이 「두 번 넣을까 봐 · 다른 분에게 넣을까 봐」 멈춘 것(로봇 plan.SAFETY_STOP 과 같은 글)이나 사람이 확인하고 「다시 시도」를 누른 것이
  --   하나라도 남아 있으면 넘기지 않는다. 대타의 지시문은 12/14 판이라 「데스크가 먼저 넣은 것」 확인이 없고, 뜨면 남은 할 일을 모두 받는다.
  --   로봇이 20분 뒤 다시 하고, 세 번 막히면 데스크로 간다
  if exists (
    select 1 from (
      select e.note from public.broj_entries e where e.status = 'failed' and e.attempts < 3
      union all
      select h.note from public.broj_hold_entries h where h.status = 'failed' and h.attempts < 3
      union all
      select r.broj_note from public.promo_roster r where r.broj_status = 'failed' and r.broj_attempts < 3
      union all
      select c.broj_note from public.naver_pay_claims c where c.broj_status = 'failed' and c.broj_attempts < 3
    ) f(note)
    where f.note ~ '두 번 넣지 않게|누가 넣은 것인지|단말기 연동결제|못 만듦|누르지 않고 멈춤|매출내역 확인|고객 찾기|고객 창|다른 고객|다시 시도\('
  ) then
    return jsonb_build_object('start', false, 'why', 'safety_stop', 'failed', v_n);
  end if;
  if (select count(*) from public.broj_runs r
       where r.requested_by = '문지기(클로드 대타)'
         and r.started_at >= (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')) >= 4 then
    return jsonb_build_object('start', false, 'why', 'daily_cap');
  end if;
  update public.broj_entry_settings
     set run_requested_at = now(), run_requested_by = '문지기(클로드 대타)'
   where id = 1;
  return jsonb_build_object('start', true, 'why', 'fallback', 'failed', v_n);
end;
$function$;

-- ══ 10) 휴대폰 알림 broj_robot_notify ══
CREATE OR REPLACE FUNCTION public.broj_robot_notify(p_key text, p_title text, p_body text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_title text := left(coalesce(nullif(btrim(p_title), ''), '브로제이 자동 입력'), 80);
  v_body text := left(coalesce(btrim(p_body), ''), 300);
  v_h int := extract(hour from now() at time zone 'Asia/Seoul')::int;
  v_n integer;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  if v_body = '' then
    return jsonb_build_object('ok', false, 'why', 'empty');
  end if;
  insert into public.notifications (user_id, title, body, link, pushed_at)
  select ur.user_id, v_title, v_body, '/admin?tab=broj',
         case when v_h >= 22 or v_h < 7 then now() end
    from public.user_roles ur
   where ur.role = 'super_admin'
     and not exists (
       select 1 from public.notifications n
        where n.user_id = ur.user_id and n.title = v_title and n.body = v_body
          -- 같은 고장 글은 3시간에 한 번 — 멈춘 것은 한 시간마다 다시 해 보는데, 그때마다 휴대폰이 울리지 않게
          and n.created_at > now() - case when v_body ~ '^브로제이 (자동 입력이 중간에 멈췄어요|로그인이 풀려)' then interval '3 hours' else interval '10 minutes' end);
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', true, 'sent', v_n);
end;
$function$;

-- ══ 11) 결제 · 취소 알림 notify_payment_orders ══
CREATE OR REPLACE FUNCTION public.notify_payment_orders()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r record;
  v_done integer := 0;
  v_n integer;
  v_title text;
  v_body text;
  v_member text;
  v_phone4 text;
  v_items text;
  v_mileage integer;
  v_robot text;
  v_desk text;
  v_entry text;
begin
  -- 1분 점검이 겹쳐 돌아도 같은 주문을 두 번 알리지 않게 한 번에 하나만
  if not pg_try_advisory_xact_lock(hashtext('notify_payment_orders')) then
    return 0;
  end if;

  -- 2026-12-30: 브로제이 로봇이 도는 지점은 로봇이 넣는다 — 「입력해 주세요」를 보고 손으로 먼저 넣으면 같은 결제가 두 번 들어간다
  select s.branch_name into v_robot from public.broj_entry_settings s where s.id = 1 and s.enabled;

  for r in
    select q.* from (
      select o.id, o.user_id, o.branch_name, o.product_name, o.amount, o.paid_at, 'paid'::text as kind
        from public.payment_orders o
       where o.status = 'paid'
         and coalesce(o.paid_at, o.created_at) > now() - interval '7 days'
         and not exists (select 1 from public.payment_alert_log l where l.order_id = o.id and l.kind = 'paid')
         -- 결제 직후 항목 반영(apply_payment_order)이 끝나야 기간이 나온다 — 반영 전이면 5분까지 기다린다 (2026-11-20)
         and (
           not exists (select 1 from public.payment_order_items i where i.order_id = o.id and i.applied_at is null)
           or coalesce(o.paid_at, o.created_at) < now() - interval '5 minutes'
         )
      union all
      select o.id, o.user_id, o.branch_name, o.product_name, o.amount, o.paid_at, 'canceled'::text
        from public.payment_orders o
       where o.status = 'canceled'
         and exists (select 1 from public.payment_alert_log l where l.order_id = o.id and l.kind = 'paid')
         and not exists (select 1 from public.payment_alert_log l where l.order_id = o.id and l.kind = 'canceled')
    ) q
    order by q.paid_at nulls last
    limit 50
  loop
    v_member := null;
    v_phone4 := null;
    select coalesce(nullif(btrim(p.name), ''), nullif(btrim(p.nickname), '')),
           right(regexp_replace(coalesce(p.phone_number, ''), '\D', '', 'g'), 4)
      into v_member, v_phone4
      from public.profiles p
     where p.user_id = r.user_id;
    v_member := coalesce(v_member, '회원') || case when coalesce(v_phone4, '') <> '' then '(' || v_phone4 || ')' else '' end;

    -- 장바구니 주문(2026-10-27): "주5회 기간권 3개월 540,000 (11/27~2/26) · 운동복 3개월 30,000 (11/27~2/26) = 570,000원"
    --   항목마다 기간 (2026-11-20 시작일 고르기 — 데스크가 브로제이에 같은 날로 넣게)
    select string_agg(
             i.product_name || ' ' || to_char(i.list_amount, 'FM999,999,999,990')
             || case
                  when i.start_date is not null and i.end_date is not null
                    then ' (' || to_char(i.start_date, 'FMMM/FMDD') || '~' || to_char(i.end_date, 'FMMM/FMDD') || ')'
                  when i.start_date is not null
                    then ' (' || to_char(i.start_date, 'FMMM/FMDD') || '~)'
                  else ''
                end,
             ' · '
             order by case i.kind when 'membership' then 0 when 'sportswear' then 1 else 2 end),
           coalesce(sum(i.mileage_used), 0)
      into v_items, v_mileage
      from public.payment_order_items i
     where i.order_id = r.id;

    -- 로봇이 못 넣는 결제(짝이 없는 상품 등)는 까닭과 함께 데스크로 · 취소는 브로제이에 들어갔는지 보고 말한다(2026-12-30)
    v_desk := null;
    v_entry := null;
    if r.branch_name = v_robot then
      if r.kind = 'paid' then
        begin
          v_desk := nullif(public._broj_order_plan(r.id) -> 'desk' ->> 0, '');
          -- 「기간이 아직 없음(결제 반영 전)」은 곧 반영되고 로봇이 넣는다 — 데스크에 넣으라고 하면 두 번 들어간다
          if v_desk like '%아직 없음%' then
            v_desk := null;
          end if;
        exception when others then
          v_desk := null; -- 알림이 이 때문에 막히지 않게
        end;
      else
        select coalesce(max(e.status), 'none') into v_entry from public.broj_entries e where e.order_id = r.id;
      end if;
    end if;
    v_title := case
      when v_desk is not null then '💳 앱 결제 완료 — 브로제이는 데스크에서 넣어 주세요'
      when r.kind = 'paid' and r.branch_name = v_robot then '💳 앱 결제 완료 — 브로제이는 로봇이 넣어요'
      when r.kind = 'paid' then '💳 앱 결제 완료 — 브로제이 입력해 주세요'
      when v_entry in ('none', 'failed') then '↩️ 앱 결제 취소 — 브로제이에 넣기 전이에요(할 일 없음)'
      when v_entry = 'desk' then '↩️ 앱 결제 취소 — 데스크에서 넣으셨으면 환불해 주세요'
      else '↩️ 앱 결제 취소 — 브로제이에서 환불 처리해 주세요'
    end;
    v_body := concat_ws(' · ',
      nullif(btrim(r.branch_name), ''),
      v_member,
      case
        when v_items is not null then
          v_items
          || case when v_mileage > 0 then ' · 마일리지 -' || to_char(v_mileage, 'FM999,999,990') else '' end
          || ' = ' || to_char(coalesce(r.amount, 0), 'FM999,999,999,990') || '원'
        else
          concat_ws(' · ', nullif(btrim(r.product_name), ''), to_char(coalesce(r.amount, 0), 'FM999,999,999,990') || '원')
      end,
      to_char(coalesce(r.paid_at, now()) at time zone 'Asia/Seoul', 'MM/DD HH24:MI'),
      case when v_desk is not null then '로봇이 못 넣는 까닭: ' || v_desk end
    );

    insert into public.notifications (user_id, title, body, link)
    -- 누르면 회원 상세 '수강' 탭(전체관리자) — 지점장은 화면이 개요로 돌려 준다 (2026-10-27)
    select rcpt.user_id, v_title, v_body, '/manager/member/' || r.user_id::text || '?tab=pass'
      from (
        select ur.user_id
          from public.user_roles ur
         where ur.role = 'super_admin'
        union
        select ur.user_id
          from public.user_roles ur
          join public.profiles pm on pm.user_id = ur.user_id
         where ur.role = 'branch_manager'
           and pm.branch_name is not null
           and pm.branch_name = r.branch_name
      ) rcpt;
    get diagnostics v_n = row_count;

    insert into public.payment_alert_log (order_id, kind, recipients)
    values (r.id, r.kind, v_n)
    on conflict (order_id, kind) do nothing;
    v_done := v_done + 1;
  end loop;
  return v_done;
end;
$function$;

-- ══ 12) 감시 · 아침 알림 broj_watchdog_tick ══
CREATE OR REPLACE FUNCTION public.broj_watchdog_tick(p_dry boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s public.broj_entry_settings%rowtype;
  v_local timestamp := now() at time zone 'Asia/Seoul';
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_seven timestamptz := ((now() at time zone 'Asia/Seoul')::date + time '07:00') at time zone 'Asia/Seoul';
  v_key text;
  v_wait int := 0;
  v_note text;
  v_late text;
  v_desk int := 0;
  v_list text;
  v_morning text;
  v_lock int := 0;
  v_lock_text text;
  v_night text;
  v_ids text[];
  v_broken text;
begin
  select * into s from public.broj_entry_settings where id = 1;
  -- 결제 자동만 끄고 홀딩 · 양도를 켜 둔 때도 본다(예전엔 홀딩이 며칠 밀려도 말이 없었다)
  if not found or not (s.enabled or s.hold_enabled or s.transfer_enabled) then
    return jsonb_build_object('ok', true, 'why', 'off');
  end if;
  select key into v_key from public.broj_photo_export_key where id = 1;

  -- 할 일 목록이 읽히나 — 상품 짝 하나가 이상하면 문지기 · 이 감시까지 조용히 멈췄다(12/31)
  begin
    v_ids := public._broj_pending_ids();
  exception when others then
    v_ids := '{}';
    v_broken := '앱 결제 · 홀딩(' || left(sqlerrm, 80) || ')';
  end;
  begin
    perform public.kwsa_broj_pending(v_key);
  exception when others then
    v_broken := concat_ws(' · ', v_broken, '진흥회(' || left(sqlerrm, 80) || ')');
  end;
  begin
    perform public.naver_broj_pending(v_key);
  exception when others then
    v_broken := concat_ws(' · ', v_broken, '네이버 결제(' || left(sqlerrm, 80) || ')');
  end;

  -- ① 1시간 넘게 브로제이에 못 들어간 할 일 — 3시간에 한 번까지(밤에 온 것은 아침 7시부터 센다)
  select count(*) into v_wait
    from unnest(v_ids) x
   cross join lateral (
     select case left(x, 2)
       -- 「다시 시도」 · 「지난 결제 넣기」를 방금 누른 것은 그때부터 센다(결제한 때부터 세면 누르자마자 헛알림)
       when 'o:' then (select greatest(coalesce(o.paid_at, o.created_at), e.updated_at, case when o.id = any (s.backfill_orders) then s.updated_at end)
                         from public.payment_orders o left join public.broj_entries e on e.order_id = o.id where o.id = substr(x, 3)::uuid)
       when 'h:' then (select greatest(m.processed_at, e.updated_at)
                         from public.membership_requests m left join public.broj_hold_entries e on e.request_id = m.id where m.id = substr(x, 3)::uuid)
       when 't:' then (select greatest(m.processed_at, e.updated_at)
                         from public.membership_requests m left join public.broj_transfer_entries e on e.request_id = m.id where m.id = substr(x, 3)::uuid)
       when 'n:' then (select greatest(c.resolved_at, c.updated_at) from public.naver_pay_claims c where c.id = substr(x, 3)::uuid)
       when 'k:' then (select greatest(r.created_at, r.updated_at) from public.promo_roster r where r.campaign_key = 'kwsa_2026' and r.phone = substr(x, 3))
     end as at) w
   where w.at is not null
     -- 「바로 넣기」를 꺼 둔 동안은 하루 두 번(07:12 · 23:12)만 넣는다 → 그 사이(16시간)를 넘긴 것만 밀린 것이다
     and case when s.instant_enabled then greatest(w.at, v_seven) < now() - interval '60 minutes' else w.at < now() - interval '17 hours' end;
  if v_wait > 0 and (s.watchdog_at is null or s.watchdog_at < now() - interval '3 hours') then
    select r.note into v_note from public.broj_runs r where r.finished_at is not null order by r.started_at desc limit 1;
    v_late := '브로제이에 ' || case when s.instant_enabled then '1시간' else '반나절' end || ' 넘게 못 넣은 것 ' || v_wait || '건 — ' || case
      when s.watch_beat_at is null or s.watch_beat_at < now() - interval '30 minutes' then
        '로봇 노트북이 꺼져 있거나 인터넷이 끊긴 것 같아요'
        || coalesce('(마지막 신호 ' || to_char(s.watch_beat_at at time zone 'Asia/Seoul', 'MM/DD HH24:MI') || ')', '')
      when v_note ~ '로그인.{0,6}풀' then '로봇의 브로제이 로그인이 풀려 있어요. 노트북에서 「로그인 준비」를 한 번 해 주세요'
      else '로봇이 넣다가 계속 막혀요' end
      || ' · 급하면 데스크에서 먼저 넣고, 로봇이 또 넣지 않게 「브로제이」 칸에서 「건너뛰기」를 눌러 주세요';
  end if;

  if v_broken is not null and (s.watchdog_at is null or s.watchdog_at < now() - interval '3 hours') then
    v_late := concat_ws(' / ', v_late, '로봇이 할 일 목록을 못 읽어요: ' || v_broken || ' — 클로드에게 「브로제이 할 일 목록 오류」라고 말해 주세요');
  end if;

  -- ② 아침 7시대 한 번 — 데스크가 넣어야 하는데 아직 표시가 없는 것(사흘은 날마다 · 그 뒤로는 월요일마다 한 달까지). 22~07시 알림은 휴대폰이 울리지 않아 묻혔다
  if v_local::time >= time '07:00' and v_local::time < time '08:00' and s.watchdog_day is distinct from v_today then
    select count(*), string_agg(t.txt, ' · ' order by t.at desc) filter (where t.no <= 5) into v_desk, v_list from (
      select u.txt, u.at, row_number() over (order by u.at desc) no from (
        select left(coalesce(nullif(btrim(p.name), ''), '회원'), 1) || '○○ 결제 ' || to_char(coalesce(o.amount, 0), 'FM999,999,999') || '원' txt, e.updated_at at
          from public.broj_entries e
          join public.payment_orders o on o.id = e.order_id and o.status = 'paid'
          left join lateral (select pp.name from public.profiles pp where pp.user_id = o.user_id order by (pp.merged_into is null) desc limit 1) p on true
         where e.status = 'desk' or (e.status = 'failed' and e.attempts >= 3)
        union all
        select left(coalesce(nullif(btrim(p.name), ''), '회원'), 1) || '○○ 홀딩 ' || m.hold_days || '일', h.updated_at
          from public.broj_hold_entries h
          join public.membership_requests m on m.id = h.request_id and m.status = 'approved'
          left join lateral (select pp.name from public.profiles pp where pp.user_id = m.user_id order by (pp.merged_into is null) desc limit 1) p on true
         where h.status = 'desk' or (h.status = 'failed' and h.attempts >= 3)
        union all
        select left(coalesce(nullif(btrim(p.name), ''), '회원'), 1) || '○○ 양도', t2.updated_at
          from public.broj_transfer_entries t2
          join public.membership_requests m on m.id = t2.request_id and m.status = 'approved'
          left join lateral (select pp.name from public.profiles pp where pp.user_id = m.user_id order by (pp.merged_into is null) desc limit 1) p on true
         where t2.status = 'desk' or (t2.status = 'failed' and t2.attempts >= 3)
        union all
        select left(coalesce(nullif(btrim(r.name), ''), '회원'), 1) || '○○ 진흥회', r.updated_at
          from public.promo_roster r
         where r.campaign_key = 'kwsa_2026' and (r.broj_status = 'desk' or (r.broj_status = 'failed' and r.broj_attempts >= 3))
        union all
        select left(coalesce(nullif(btrim(c.booker_name), ''), '회원'), 1) || '○○ 네이버 ' || to_char(coalesce(c.amount, 0), 'FM999,999,999') || '원', c.updated_at
          from public.naver_pay_claims c
         where c.status = 'matched' and (c.broj_status = 'desk' or (c.broj_status = 'failed' and c.broj_attempts >= 3))
      -- 아침 7시 뒤에 데스크로 간 것은 방금 로봇이 알렸다 → 내일부터
      ) u where u.at < v_seven and (u.at > now() - interval '3 days' or (extract(isodow from v_local) = 1 and u.at > now() - interval '30 days'))
    ) t;
    if v_desk > 0 then
      v_morning := '데스크에서 브로제이에 넣어 주셔야 할 것 ' || v_desk || '건: ' || v_list
        || case when v_desk > 5 then ' …' else '' end || ' · 넣은 뒤 「브로제이」 칸에서 「건너뛰기」나 「데스크가 넣었어요」를 누르면 알림이 멈춰요';
    end if;

    -- ③ 락카를 샀는데 브로제이에 번호가 아직 없는 분(어젯밤 견주기에서) — 시작하고 사흘은 날마다, 그 뒤로는 월요일마다
    select count(*), string_agg(t.txt, ' · ' order by t.since desc) filter (where t.no <= 5) into v_lock, v_list from (
      select left(coalesce(nullif(btrim(p.name), ''), '회원'), 1) || '○○(' || to_char(u.since, 'FMMM/FMDD') || '부터)' txt, u.since,
             row_number() over (order by u.since desc) no
        from (select d.user_id, split_part(d.new_value, '~', 1)::date as since from public.broj_rental_diffs d
               where d.held = 'unassigned'
                 and d.sync_id = (select r.id from public.broj_rental_syncs r where r.ok and r.ran_at > now() - interval '36 hours' order by r.ran_at desc limit 1)) u
        left join lateral (select pp.name from public.profiles pp where pp.user_id = u.user_id order by (pp.merged_into is null) desc limit 1) p on true
       where u.since <= v_today and (u.since > v_today - 4 or extract(isodow from v_local) = 1)
    ) t;
    if v_lock > 0 then
      v_lock_text := '락카를 사셨는데 브로제이에 번호가 아직 없는 분 ' || v_lock || '명: ' || v_list
        || case when v_lock > 5 then ' …' else '' end || ' · 데스크에서 락커 번호를 정해 주세요(브로제이 고객 창 「상품내역」에 「미배정 락커」로 보여요)';
    end if;

    -- ④ 어젯밤(22~07시) 울리지 않은 알림 가운데 사람이 손대야 하는 것 — 안 읽었으면 한 번 더(로봇이 스스로 다시 하는 실패 · 멈춤은 뺀다)
    select string_agg(t.body, ' / ' order by t.at) into v_night from (
      select left(n.body, 140) as body, min(n.created_at) as at
        from public.notifications n
        join public.user_roles ur on ur.user_id = n.user_id and ur.role = 'super_admin'
       where n.title in ('🥊 브로제이 자동 입력', '🔐 락카 · 운동복 맞추기') and n.read_at is null
         and n.created_at >= v_seven - interval '9 hours' and n.created_at < v_seven
         and n.body ~ '확인 ?(이 )?필요|해 주실 것|통과하지 못|점검을 못|로그인|환불|지워 주세요'
       group by left(n.body, 140) order by 2 limit 2) t;
    -- ⑤ 락커 · 운동복 맞추기가 이틀째 안 돌았다(밤에 노트북이 꺼져 있음)
    if s.rental_mode <> 'off' and s.rental_synced_at < now() - interval '36 hours' then
      v_night := concat_ws(' / ', v_night, '락카 · 운동복 맞추기가 ' || to_char(s.rental_synced_at at time zone 'Asia/Seoul', 'FMMM/FMDD') || ' 뒤로 안 돌았어요 — 밤 11시에 로봇 노트북이 켜져 있는지 봐 주세요');
    end if;
    v_night := '어젯밤 알림 — ' || v_night;
  end if;

  if not p_dry then
    if v_late is not null then
      perform public.broj_robot_notify(v_key, '🥊 브로제이 자동 입력', v_late);
      update public.broj_entry_settings set watchdog_at = now() where id = 1;
    end if;
    if v_morning is not null then
      perform public.broj_robot_notify(v_key, '🥊 브로제이 자동 입력', v_morning);
    end if;
    if v_lock_text is not null then
      perform public.broj_robot_notify(v_key, '🔐 락카 번호', v_lock_text);
    end if;
    if v_night is not null then
      perform public.broj_robot_notify(v_key, '🥊 브로제이 자동 입력', v_night);
    end if;
    if v_morning is not null or v_lock_text is not null or v_night is not null then
      update public.broj_entry_settings set watchdog_day = v_today where id = 1;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'wait', v_wait, 'late', v_late, 'desk', v_desk, 'morning', v_morning, 'locker', v_lock, 'locker_text', v_lock_text, 'night', v_night, 'broken', v_broken, 'dry', p_dry);
end;
$function$;

-- ══ 13) 홀딩 기록 broj_hold_mark ══
CREATE OR REPLACE FUNCTION public.broj_hold_mark(p_key text, p_request uuid, p_status text, p_note text, p_customer text DEFAULT NULL::text, p_detail jsonb DEFAULT NULL::jsonb, p_by text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.membership_requests%rowtype;
  v_n integer;
  v_items jsonb;
  v_ends jsonb;
  v_lend date;
  v_send date;
  v_ext jsonb;
  v_lold date;
  v_sold date;
  g record;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  if p_status not in ('done', 'skipped', 'desk', 'failed') then
    raise exception 'BAD_STATUS';
  end if;
  select * into r from public.membership_requests where id = p_request;
  if not found or r.type not in ('hold', 'postpone') then
    raise exception 'NO_REQUEST';
  end if;
  insert into public.broj_hold_entries as e
    (request_id, status, note, broj_customer, detail, attempts, entered_by, entered_at, updated_at)
  values
    (p_request, p_status, left(coalesce(p_note, ''), 1000), left(p_customer, 80), coalesce(p_detail, '{}'::jsonb),
     case when p_status = 'failed' then 1 else 0 end, left(coalesce(p_by, '클로드·예약'), 60),
     case when p_status in ('done', 'skipped') then now() end, now())
  on conflict (request_id) do update set
    status = excluded.status,
    note = excluded.note,
    broj_customer = coalesce(excluded.broj_customer, e.broj_customer),
    detail = case when p_detail is null then e.detail else excluded.detail end,
    attempts = e.attempts + case when excluded.status = 'failed' then 1 else 0 end,
    entered_by = excluded.entered_by,
    entered_at = coalesce(excluded.entered_at, e.entered_at),
    updated_at = now()
  where e.status not in ('done', 'skipped');
  get diagnostics v_n = row_count;
  -- 3번 실패하면 데스크로
  update public.broj_hold_entries set status = 'desk'
   where request_id = p_request and status = 'failed' and attempts >= 3;

  -- 브로제이에서 락커 · 운동복도 같이 홀딩했으면 앱 기간도 같은 일수만큼(한 번만 · 앱에 기간이 있을 때만)
  select p.locker_end, p.sportswear_end into v_lold, v_sold from public.profiles p where p.user_id = r.user_id and p.merged_into is null;
  if v_n = 1 and p_status = 'done' and coalesce(r.hold_days, 0) > 0 then
    v_items := coalesce(p_detail -> 'items', '[]'::jsonb);
    if jsonb_typeof(v_items) = 'array' and (v_items ? 'locker' or v_items ? 'sportswear') then
      -- 12/30: 홀딩 창이 보여 준 새 끝(detail.ends)이 있으면 그 날짜로 — 앱에 적힌 날에 일수만 더하면 앱 날짜가 틀렸을 때 같이 틀린다
      --        (실제 두 건이 7일 · 46일 짧았다) · 날짜 맞추기가 먼저 돌았어도 두 번 더해지지 않는다 ·
      --        앱이 더 길면(주5회 5개월의 운동복 서비스는 브로제이 대여권에 없다) 줄이지 않고 예전처럼 일수만 더한다 ·
      --        브로제이가 두 달 넘게 길면 앱에서 돌려준 이용권이 남아 있는 것이다(12/17 부분 환불 두 분 · 5/9 → 10/9) → 일수만 더한다
      v_ends := case when jsonb_typeof(p_detail -> 'ends') = 'object' then p_detail -> 'ends' else '{}'::jsonb end;
      v_lend := case when v_ends ->> 'locker' ~ '^\d{4}-\d{2}-\d{2}$' then (v_ends ->> 'locker')::date end;
      v_send := case when v_ends ->> 'sportswear' ~ '^\d{4}-\d{2}-\d{2}$' then (v_ends ->> 'sportswear')::date end;
      update public.profiles p
         set locker_end = case when v_items ? 'locker' and p.locker_end is not null
                               then case when v_lend between p.locker_end and p.locker_end + r.hold_days + 60 then v_lend else p.locker_end + r.hold_days end else p.locker_end end,
             sportswear_end = case when v_items ? 'sportswear' and p.sportswear_end is not null
                                   then case when v_send between p.sportswear_end and p.sportswear_end + r.hold_days + 60 then v_send else p.sportswear_end + r.hold_days end else p.sportswear_end end
       where p.user_id = r.user_id and p.merged_into is null
         and ((v_items ? 'locker' and p.locker_end is not null)
              or (v_items ? 'sportswear' and p.sportswear_end is not null))
       returning jsonb_build_object('locker_end', p.locker_end, 'sportswear_end', p.sportswear_end) into v_ext;
      update public.broj_hold_entries
         set app_rental_extended = coalesce(v_ext, '{}'::jsonb)
                                   || jsonb_build_object('days', r.hold_days, 'items', v_items, 'at', now())
       where request_id = p_request;
    end if;
  end if;

  -- 12/30: 앱에서만 드린 락카 · 운동복 서비스(주5회 5개월의 운동복 — rental_gift_applied)는 브로제이에 없어 홀딩 창에 안 나온다
  --        → 그 이용권만 홀딩한 날수가 안 늘던 것. 수강권 홀딩이면 같은 날수만큼(대표님 「수강권과 락커 · 운동복 함께」)
  if v_n = 1 and p_status = 'done' and coalesce(r.hold_days, 0) > 0 then
    for g in
      -- 종류마다 한 번 — 끝이 같은 서비스 줄이 둘이면 15일이 30일로 늘었다(12/31)
      select ga.kind, array_agg(ga.item_id) as items from public.rental_gift_applied ga
       where ga.user_id = r.user_id and ga.reverted_at is null and ga.end_date >= (r.processed_at at time zone 'Asia/Seoul')::date
         and ga.end_date = case ga.kind when 'locker' then v_lold else v_sold end -- 데스크가 날짜를 고쳤으면 건드리지 않는다
       group by ga.kind
    loop
      if not coalesce(v_items ? g.kind, false) then
        update public.profiles p
           set locker_end = case when g.kind = 'locker' then p.locker_end + r.hold_days else p.locker_end end,
               sportswear_end = case when g.kind = 'sportswear' then p.sportswear_end + r.hold_days else p.sportswear_end end
         where p.user_id = r.user_id and p.merged_into is null;
        update public.broj_hold_entries
           set app_rental_extended = coalesce(app_rental_extended, jsonb_build_object('days', r.hold_days, 'at', now()))
                                     || jsonb_build_object('gift', coalesce(app_rental_extended -> 'gift', '[]'::jsonb) || to_jsonb(g.kind))
         where request_id = p_request;
      end if;
      -- 서비스 줄의 끝도 같이 옮긴다 — 나중에 결제를 취소하면 앱 날짜가 이 날짜와 같을 때만 되돌린다
      update public.rental_gift_applied ga
         set end_date = coalesce((select case g.kind when 'locker' then p.locker_end else p.sportswear_end end
                                    from public.profiles p where p.user_id = r.user_id and p.merged_into is null), ga.end_date)
       where ga.item_id = any (g.items);
    end loop;
  end if;
  return jsonb_build_object('ok', v_n = 1, 'app_rental', v_ext);
end;
$function$;

-- ══ 14) 관리 단추 broj_entry_action — 「데스크가 환불했어요」 ══
CREATE OR REPLACE FUNCTION public.broj_entry_action(p_order uuid, p_action text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_who text;
  v_n integer := 0;
  s public.broj_entry_settings%rowtype;
begin
  if not public._broj_admin(v_uid) then
    raise exception 'FORBIDDEN';
  end if;
  v_who := public._broj_who(v_uid);
  select * into s from public.broj_entry_settings where id = 1;
  if not exists (select 1 from public.payment_orders o where o.id = p_order and o.branch_name = s.branch_name) then
    raise exception 'NO_ORDER';
  end if;

  if p_action = 'retry' then
    update public.broj_entries
       set status = 'failed', attempts = 0,
           note = left(concat_ws(' · ', note, '다시 시도(' || v_who || ')'), 1000), updated_at = now()
     where order_id = p_order and status in ('desk', 'failed');
    get diagnostics v_n = row_count;
  elsif p_action = 'skip' then
    insert into public.broj_entries as e (order_id, status, note, entered_by, entered_at, updated_at)
    values (p_order, 'skipped', left('관리자가 건너뜀(' || v_who || ')' || coalesce(' · ' || nullif(btrim(p_note), ''), ''), 1000),
            left('관리자:' || v_who, 60), now(), now())
    on conflict (order_id) do update set
      status = 'skipped', note = left(concat_ws(' · ', e.note, excluded.note), 1000),
      entered_by = excluded.entered_by, entered_at = now(), updated_at = now()
    where e.status in ('desk', 'failed');
    get diagnostics v_n = row_count;
  elsif p_action = 'queue' then
    if exists (select 1 from public.broj_entries e where e.order_id = p_order) then
      raise exception 'ALREADY';
    end if;
    update public.broj_entry_settings
       set backfill_orders = array_append(backfill_orders, p_order), updated_by = v_who, updated_at = now()
     where id = 1 and not (p_order = any (backfill_orders))
       and exists (select 1 from public.payment_orders o where o.id = p_order and o.status = 'paid');
    get diagnostics v_n = row_count;
  elsif p_action = 'unqueue' then
    update public.broj_entry_settings
       set backfill_orders = array_remove(backfill_orders, p_order), updated_by = v_who, updated_at = now()
     where id = 1 and p_order = any (backfill_orders)
       and not exists (select 1 from public.broj_entries e where e.order_id = p_order);
    get diagnostics v_n = row_count;
  elsif p_action = 'refund_ok' then
    update public.broj_entries
       set refund_status = 'approved', refund_attempts = 0, refund_approved_by = v_who, refund_approved_at = now(), updated_at = now()
     where order_id = p_order and status = 'done' and refund_status in ('wait', 'failed', 'desk')
       and exists (select 1 from public.payment_orders o where o.id = p_order and o.status in ('canceled', 'refunded'));
    get diagnostics v_n = row_count;
  elsif p_action = 'refund_desk' then
    -- 12/31: 데스크가 먼저 넣은 결제(skipped) · 로봇이 취소를 보기 전 · 환불 방식 「끔」 · 운동복만 돌려준 부분 환불도 이 단추로 끝낸다
    --   (예전엔 늘 실패해, 그 회원이 다시 살 때마다 「환불 기록부터」로 데스크에 갔다)
    update public.broj_entries e
       set refund_status = 'done', refund_done_at = now(),
           cancel_noticed_at = case when o.status in ('canceled', 'refunded') then coalesce(e.cancel_noticed_at, now()) else e.cancel_noticed_at end,
           refund_note = left(concat_ws(' · ', e.refund_note, '데스크가 환불함(' || v_who || ')'), 1000), updated_at = now()
      from public.payment_orders o
     where e.order_id = p_order and o.id = e.order_id and e.status in ('done', 'skipped') and coalesce(e.refund_status, '') <> 'done'
       and (o.status in ('canceled', 'refunded')
            or exists (select 1 from public.payment_order_items i where i.order_id = o.id and i.reverted_at is not null));
    get diagnostics v_n = row_count;
  else
    raise exception 'BAD_ACTION';
  end if;
  return jsonb_build_object('ok', v_n = 1);
end;
$function$;

-- ══ 15) 출입문 사진 지우기(회원) broj_photo_cancel ══
CREATE OR REPLACE FUNCTION public.broj_photo_cancel()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  r public.broj_face_photos%rowtype;
begin
  if v_uid is null then
    raise exception 'LOGIN_REQUIRED';
  end if;
  select * into r from public.broj_face_photos b where b.user_id = v_uid for update;
  if not found then
    return jsonb_build_object('ok', true, 'state', 'none');
  end if;
  -- 브로제이에 올라간 적이 없을 때만 바로 지운다. 올린 뒤 다시 찍어 보냈다가 지우면 앞 사진이 브로제이에 남는데 「지웠다」고 했다(12/31)
  if r.uploaded_at is null and r.on_broj_at is null then
    delete from public.broj_face_photos b where b.user_id = v_uid;
    return jsonb_build_object('ok', true, 'state', 'deleted');
  end if;
  update public.broj_face_photos b
     set withdraw_requested_at = now(), photo = null, photo_bytes = null, uploaded_at = coalesce(b.uploaded_at, b.on_broj_at), updated_at = now()
   where b.user_id = v_uid;
  return jsonb_build_object('ok', true, 'state', 'withdraw_requested');
end;
$function$;

-- ══ 16) 출입문 사진 올림 기록(로봇) broj_photo_mark_uploaded ══
drop function if exists public.broj_photo_mark_uploaded(text, uuid, text);
CREATE OR REPLACE FUNCTION public.broj_photo_mark_uploaded(p_key text, p_user uuid, p_by text, p_sent timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.broj_face_photos%rowtype;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  select * into r from public.broj_face_photos b where b.user_id = p_user for update;
  if not found then
    -- 로봇이 올리는 사이 회원이 「보낸 사진 지우기」를 눌렀다 → 브로제이에는 올라갔으니 지울 일로 남긴다(12/31 — 예전엔 아무 기록도 없이 남았다)
    begin
      insert into public.broj_face_photos (user_id, consent_version, uploaded_at, uploaded_by, on_broj_at, withdraw_requested_at)
      values (p_user, 'withdrawn', now(), left(coalesce(p_by, ''), 60), now(), now())
      on conflict (user_id) do nothing;
    exception when foreign_key_violation then
      null; -- 그사이 탈퇴한 회원
    end;
    return jsonb_build_object('ok', false, 'why', 'gone');
  end if;
  if r.withdraw_requested_at is not null then
    update public.broj_face_photos b set on_broj_at = now(), updated_at = now() where b.user_id = p_user;
    return jsonb_build_object('ok', false, 'why', 'withdrawn');
  end if;
  if r.photo is null then
    return jsonb_build_object('ok', false, 'why', 'empty');
  end if;
  if p_sent is not null and r.sent_at is distinct from p_sent then
    -- 올리는 사이 새로 찍어 보냈다 → 새 사진은 남겨 두고 다음 회차에 올린다
    update public.broj_face_photos b set on_broj_at = now(), updated_at = now() where b.user_id = p_user;
    return jsonb_build_object('ok', false, 'why', 'changed');
  end if;
  update public.broj_face_photos b
     set photo = null, photo_bytes = null, uploaded_at = now(), uploaded_by = left(coalesce(p_by, ''), 60), on_broj_at = now(), updated_at = now()
   where b.user_id = p_user;
  return jsonb_build_object('ok', true);
end;
$function$;
revoke all on function public.broj_photo_mark_uploaded(text, uuid, text, timestamptz) from public;
grant execute on function public.broj_photo_mark_uploaded(text, uuid, text, timestamptz) to anon, authenticated, service_role;

-- ══ 17) 홀딩 · 양도 기록 표 — 앱(로그인한 사람)이 직접 쓰지 않는다. 읽기는 관리자 정책 그대로 ══
revoke all on public.broj_hold_entries, public.broj_transfer_entries from anon;
revoke insert, update, delete, truncate, references, trigger on public.broj_hold_entries, public.broj_transfer_entries from authenticated;

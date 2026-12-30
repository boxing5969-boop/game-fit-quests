-- 락카 맞추기 — 앞 락커가 새 락카 시작 뒤 며칠 겹쳐 끝난 분을 「끝난 락카」가 아니라 「번호가 아직 없는 락카」로 (2026-12-31 아침 점검)
-- 문서: docs/features/82-브로제이-자동-입력.md 「두 번째 검수」
-- 12/18 에 시작한 락카 한 분: 앞 락커가 12/19 에 끝나, 새 락커에 번호가 없는데도 월요일 아침 「락카 번호」 알림에서 빠질 뻔했다
-- 20261231004943_broj_robot_audit2.sql 의 함수에서 한 줄(r.lp < x.s → r.lp < x.s + 7)과 설명만 다르다 · 앱에 적는 값은 바뀌지 않는다(표시만)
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
           --   산 락카의 시작에서 이레 안에 끝난 것도 앞 락커로 본다(12/18 에 시작한 한 분 — 앞 락커가 12/19 에 끝나 「끝난 락카」로 세어 번호 알림에서 빠졌다)
           r.ll is null and x.e is not null and not coalesce(r.lv, false)
             and (r.lp is null or r.lp < x.s + 7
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

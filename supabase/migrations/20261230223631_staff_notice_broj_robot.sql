-- 직원 알림 글 — 선릉역점(브로제이 로봇이 도는 지점)은 손으로 넣지 않게 (2026-12-30 22:32 대표님 「그렇게하자」)
create or replace function public.notify_payment_orders()
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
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

    v_title := case
      when r.kind = 'paid' and r.branch_name = v_robot then '💳 앱 결제 완료 — 브로제이는 로봇이 넣어요'
      when r.kind = 'paid' then '💳 앱 결제 완료 — 브로제이 입력해 주세요'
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
      to_char(coalesce(r.paid_at, now()) at time zone 'Asia/Seoul', 'MM/DD HH24:MI')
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

create or replace function public.membership_request_alert_trg()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_branch text;
  v_name text;
  v_title text;
  v_body text;
  v_broj text := '승인하면 브로제이에도 같은 일수를 넣어 주세요';
begin
  if new.status is distinct from 'pending' then
    return new;
  end if;

  select p.branch_name, coalesce(nullif(btrim(p.name), ''), nullif(btrim(p.nickname), ''))
    into v_branch, v_name
    from public.profiles p
   where p.user_id = new.user_id;
  v_branch := coalesce(nullif(btrim(new.branch_name), ''), v_branch);
  v_name := coalesce(v_name, nullif(btrim(new.member_name), ''), '회원');
  -- 2026-12-30: 브로제이 로봇이 홀딩까지 넣는 지점은 손으로 넣지 않는다(두 번 들어감)
  if exists (select 1 from public.broj_entry_settings s where s.id = 1 and s.enabled and s.hold_enabled and s.branch_name = v_branch) then
    v_broj := '승인하면 브로제이 홀딩은 로봇이 넣어요';
  end if;

  if new.type = 'hold' and new.hold_kind = 'medical' then
    v_title := '⏸ 부상·질병 홀딩 신청 · ' || v_name;
    v_body := '부상·질병 홀딩 ' || coalesce(new.hold_days::text || '일', '')
           || ' · 병원 서류를 보고 승인해 주세요. ' || v_broj;
  elsif new.type = 'hold' and new.hold_kind = 'business_trip' then
    v_title := '⏸ 출장 홀딩 신청 · ' || v_name;
    v_body := '출장 홀딩 ' || coalesce(new.hold_days::text || '일', '')
           || ' · 출장 서류를 보고 승인해 주세요. ' || v_broj;
  elsif new.type = 'hold' then
    v_title := '⏸ 홀딩 신청 · ' || v_name;
    v_body := '홀딩 ' || coalesce(new.hold_days::text || '일', '')
           || ' · ' || v_broj;
  elsif new.type = 'transfer' then
    v_title := '🔁 양도 신청 · ' || v_name;
    v_body := coalesce('받는 분 ' || nullif(btrim(new.transferee_name), '') || ' · ', '')
           || '확인하고 처리해 주세요';
  elsif new.type = 'refund' then
    v_title := '↩️ 환불 신청 · ' || v_name;
    v_body := coalesce('예상 환불액 ' || to_char(new.est_refund, 'FM999,999,999,990') || '원 · ', '')
           || '회원님께 연락해 금액을 확정해 주세요';
  elsif new.type = 'exam' then
    v_title := '🎓 수험생 할인 · ' || v_name;
    v_body := '수험표 사진을 보고 확인해 주세요. 회원님은 지금 바로 할인 가격으로 결제할 수 있어요 · 수험표가 아니면 반려';
  else
    v_title := '📋 수강권 신청 · ' || v_name;
    v_body := '확인하고 처리해 주세요';
  end if;

  insert into public.notifications (user_id, title, body, link)
  select r.uid, v_title, v_body, '/manager?focus=membership'
    from (
      select ur.user_id as uid
        from public.user_roles ur
       where ur.role::text in ('super_admin', 'admin')
      union
      select ur.user_id
        from public.user_roles ur
        join public.profiles sp on sp.user_id = ur.user_id
       where ur.role::text = 'branch_manager'
         and v_branch is not null
         and sp.branch_name = v_branch
    ) r
   where r.uid is not null
     and r.uid <> new.user_id
     and not exists (
       select 1 from public.notifications n
        where n.user_id = r.uid and n.title = v_title and n.created_at > now() - interval '2 minutes'
     );

  return new;
exception when others then
  return new;
end;
$function$;

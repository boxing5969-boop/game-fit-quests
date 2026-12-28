-- 153OS: 브로제이 줄이 앱 매출 줄을 대신하는 조건에 금액을 본다 (2026-12-28 검수)
--   전: 3일 안에 같은 이름의 브로제이 줄이 하나라도(붕대 1만 원) 들어오면 앱 수강권 매출을 통째로 지웠다.
--   후: 앱 주문 날짜부터 3일 안 브로제이 합계(이번 줄 포함)가 앱 주문 합계 이상일 때만 — app_sale_record 의 건너뛰기와 같은 기준.
create or replace function public.trg_sales_broj_replaces_app()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare r record;
begin
  if new.source = 'broj' and new.amount > 0 then
    for r in
      select x.ext_order, min(x.sale_date) as d, sum(x.amount) as total
        from sales_entries x
       where x.source = 'app' and x.branch_id = new.branch_id
         and _norm_name(x.member_name) = _norm_name(new.member_name)
         and x.sale_date between new.sale_date - 3 and new.sale_date
       group by x.ext_order
    loop
      if new.amount + coalesce((
           select sum(b.amount) from sales_entries b
            where b.source = 'broj' and b.branch_id = new.branch_id and b.amount > 0 and b.id <> new.id
              and _norm_name(b.member_name) = _norm_name(new.member_name)
              and b.sale_date between r.d and r.d + 3), 0) >= r.total then
        delete from sales_entries a where a.source = 'app' and a.ext_order = r.ext_order;
        perform recalc_daily_revenue(new.branch_id, r.d, r.d);
      end if;
    end loop;
  end if;
  return new;
end $function$;

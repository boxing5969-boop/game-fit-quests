-- 지점 매출 — 역삼 · 잠실 매출 보기 (2026-12-22 대표님 「마이복서 153에 역삼이랑 잠실도 매출 내가 알 수 있도록 메뉴」)
-- 역삼 · 잠실은 153운영본부(근무 · 비용 · 가계부) 지점이 아니라 매출만 본다 — 본사(_strategy_hq)만.
-- 이름은 153OS branches.name 과 같아야 한다(ops-sales 가 그 이름으로 153OS 매출을 읽는다).

create table if not exists public.ops_sales_view_branches (
  branch_name text primary key,
  note text,
  created_at timestamptz not null default now()
);
alter table public.ops_sales_view_branches enable row level security;
revoke all on public.ops_sales_view_branches from anon, authenticated;

insert into public.ops_sales_view_branches (branch_name, note) values
  ('153복싱짐 역삼점', '매출만 · 본사'),
  ('153복싱짐 잠실점', '매출만 · 본사')
on conflict (branch_name) do nothing;

create or replace function public.ops_sales_scope()
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  with ops as (
    select b.branch_name
      from public.ops_branches b
     where b.enabled and public._ops_can_see_pay(auth.uid(), b.branch_name)
  ), extra as (
    select v.branch_name
      from public.ops_sales_view_branches v
     where auth.uid() is not null and public._strategy_hq(auth.uid())
       and not exists (select 1 from ops o where o.branch_name = v.branch_name)
  )
  select jsonb_build_object(
    'branches', coalesce((select jsonb_agg(x.branch_name order by x.ord, x.branch_name)
                            from (select branch_name, 0 as ord from ops union all select branch_name, 1 from extra) x), '[]'::jsonb),
    'view_only', coalesce((select jsonb_agg(e.branch_name order by e.branch_name) from extra e), '[]'::jsonb));
$function$;

revoke all on function public.ops_sales_scope() from public, anon;
grant execute on function public.ops_sales_scope() to authenticated;

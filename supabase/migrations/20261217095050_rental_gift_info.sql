-- 수강권에 딸린 운동복 서비스를 앱이 읽는 함수 (2026-12-17)
--   대표님 「5개월 등록한 사람들은 운동복결재 하려고하면 5개월 등록혜택서비스로 결제하지않으셔도 이용가능하다고 안내드리자」
--   → 고름 「안내 + 결제 막기」. 12/08 · 12/11 주5회 5개월 결제 2건이 운동복 5개월(서비스와 별도)을 또 결제했다.
--   rental_gift_rules · rental_gift_applied 는 RLS 정책이 없어 앱이 못 읽는다(20261208005339) → 읽기만 하는 함수 하나.
--   새 함수만 · 표 · 기존 함수는 그대로.
--   rules = 수강권 상품마다 딸린 서비스(지금: 주5회 기간권 5개월 → 운동복 5개월)
--   mine  = 로그인한 회원의 서비스 기간 중 오늘 이후까지 이어지는 것(시작 전인 것 포함 · 되돌린 것 빼고)
create or replace function public.rental_gift_info()
returns jsonb
language sql
stable
security definer
set search_path = public
as $fn$
  select jsonb_build_object(
    'rules', coalesce((
      select jsonb_agg(jsonb_build_object('product_id', g.product_id, 'kind', g.kind, 'months', g.months) order by g.created_at)
        from public.rental_gift_rules g
    ), '[]'::jsonb),
    'mine', case when auth.uid() is null then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('kind', a.kind, 'months', a.months, 'start', a.start_date, 'end', a.end_date)
                       order by a.end_date desc)
        from public.rental_gift_applied a
       where a.user_id = auth.uid()
         and a.reverted_at is null
         and a.end_date >= (now() at time zone 'Asia/Seoul')::date
    ), '[]'::jsonb) end
  );
$fn$;

comment on function public.rental_gift_info() is '수강권에 딸린 운동복 · 락카 서비스 규칙 + 내 서비스 기간(읽기만) — 앱 결제 창 · 렌탈 탭이 서비스 줄은 결제하지 않게 (2026-12-17)';

revoke all on function public.rental_gift_info() from public, anon;
grant execute on function public.rental_gift_info() to authenticated;

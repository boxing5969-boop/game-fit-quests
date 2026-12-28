-- 속도 요약을 대표님(super_admin)도 볼 수 있게 — admin 역할은 운영에 0명 (2026-12-28 검수)
do $$
declare d text := pg_get_functiondef('public.app_speed_summary(int)'::regprocedure);
begin
  if position('public.has_role(auth.uid(), ''admin'')' in d) = 0 then raise notice 'already'; return; end if;
  execute replace(d, 'public.has_role(auth.uid(), ''admin'')', 'public._strategy_hq(auth.uid())');
end $$;

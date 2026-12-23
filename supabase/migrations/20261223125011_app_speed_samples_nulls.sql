-- 속도 기록: 없는 값은 0 이 아니라 비워 둔다 (2026-12-23 · 문서 96 3단계)
create or replace function public.log_app_speed(p jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); v_day date := (now() at time zone 'Asia/Seoul')::date; v_after boolean := coalesce((p->>'after_update')::boolean, false);
  v_dev text := p->>'device'; v_os text := p->>'os';
begin
  if v_uid is null then return; end if;
  if v_dev not in ('phone','tablet','pc') then return; end if;
  if v_os is not null and v_os not in ('ios','android','other') then v_os := 'other'; end if;
  insert into public.app_speed_samples (day, k, device, os, net, after_update, app_ms, home_ms, db_ms, db_n)
  values (v_day, md5(v_uid::text || v_day::text || v_after::text), v_dev, v_os, left(p->>'net', 12), v_after,
    case when (p->>'app_ms') is null then null else least(greatest((p->>'app_ms')::int, 0), 120000) end,
    case when (p->>'home_ms') is null then null else least(greatest((p->>'home_ms')::int, 0), 120000) end,
    case when (p->>'db_ms') is null then null else least(greatest((p->>'db_ms')::int, 0), 120000) end,
    least(greatest(coalesce((p->>'db_n')::int, 0), 0), 500))
  on conflict (k) do nothing;
exception when others then return;
end $$;
delete from public.app_speed_samples where app_ms = 0;

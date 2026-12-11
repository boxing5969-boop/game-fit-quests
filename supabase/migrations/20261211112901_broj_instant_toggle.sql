-- 브로제이 「결제 직후 바로」 스위치 — 관리자 「브로제이」 칸 (2026-12-11 대표님 「진행」)
-- 읽기 = 브로제이 칸을 보는 분(_broj_viewer) · 바꾸기 = 관리자(_broj_admin). 새 함수만.

create or replace function public.broj_instant_get()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  s public.broj_entry_settings%rowtype;
begin
  if not public._broj_viewer(auth.uid()) then
    raise exception 'FORBIDDEN';
  end if;
  select * into s from public.broj_entry_settings where id = 1;
  return jsonb_build_object('on', coalesce(s.instant_enabled, false), 'watch_at', s.watch_at);
end;
$function$;

create or replace function public.broj_instant_set(p_on boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
begin
  if not public._broj_admin(v_uid) or p_on is null then
    raise exception 'FORBIDDEN';
  end if;
  update public.broj_entry_settings
     set instant_enabled = p_on, updated_by = public._broj_who(v_uid), updated_at = now()
   where id = 1;
  return jsonb_build_object('ok', true);
end;
$function$;

revoke all on function public.broj_instant_get() from public, anon;
revoke all on function public.broj_instant_set(boolean) from public, anon;
grant execute on function public.broj_instant_get() to authenticated, service_role;
grant execute on function public.broj_instant_set(boolean) to authenticated, service_role;

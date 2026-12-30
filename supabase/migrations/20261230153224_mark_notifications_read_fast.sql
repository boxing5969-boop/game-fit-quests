-- 알림 읽음 표시 — 내 알림만 보게 (2026-12-30 대표님 「기다림도 없어야되」 · 문서 85)
--   예전 글(sql)은 user_id = auth.uid() 를 행 보안 뒤에서야 견줘서, 알림함을 열 때마다 모든 회원의 안 읽은 알림(1만 1천여 개)을 훑었다.
--   누구인지 먼저 값으로 받아 두면 회원별 색인을 바로 쓴다(시험: 9.5 → 0.8ms). 돌려주는 값 · 권한 · 행 보안은 그대로.
create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns integer
language plpgsql
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_n integer;
begin
  if v_uid is null then
    return 0;
  end if;
  update public.notifications
     set read_at = now()
   where user_id = v_uid
     and read_at is null
     and (p_ids is null or id = any (p_ids));
  get diagnostics v_n = row_count;
  return v_n;
end;
$function$;

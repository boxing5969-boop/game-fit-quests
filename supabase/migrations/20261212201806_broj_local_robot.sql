-- 브로제이 자동 입력 — 클로드 없이 도는 노트북 프로그램(tools/broj-robot) 준비 (2026-12-12 대표님 「프로그램으로 바꿔줘」 · 문서 82)
-- 프로그램은 서비스 키 없이 공개 앱 키 + 브로제이 열쇠(broj_photo_export_key)로만 DB 를 부른다.
-- 1) 진흥회 · 네이버 로봇 함수 4개를 열쇠로 부를 수 있게(앱 결제 함수 broj_entry_pending · broj_entry_mark 와 같은 모양).
--    함수 몸은 그대로 — 열쇠가 맞지 않으면 FORBIDDEN.
-- 2) broj_robot_notify: 프로그램이 대표님 휴대폰 알림을 보낼 길(클로드 SendUserMessage 대신).
--    super_admin 알림함에 한 통 → notifications 트리거가 휴대폰 알림(push-send). 밤 22~7시는 알림함에만.
--    같은 글은 10분에 한 번만(회차가 겹쳐도 두 번 울리지 않게).

grant execute on function public.kwsa_broj_pending(text) to anon, authenticated;
grant execute on function public.kwsa_broj_mark(text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.naver_broj_pending(text) to anon, authenticated;
grant execute on function public.naver_broj_mark(text, uuid, text, text, text, text) to anon, authenticated;

create or replace function public.broj_robot_notify(p_key text, p_title text, p_body text)
returns jsonb
language plpgsql
volatile
security definer
set search_path to 'public'
as $fn$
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
          and n.created_at > now() - interval '10 minutes');
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', true, 'sent', v_n);
end;
$fn$;
revoke all on function public.broj_robot_notify(text, text, text) from public;
grant execute on function public.broj_robot_notify(text, text, text) to anon, authenticated;

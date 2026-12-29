-- 앱 설정 표 잠그기 (2026-12-29 대표님 「그렇게하자」 · 문서 90)
--   외부 자동 스캔이 로그인 없이 app_settings 20줄(운영 메모 · 코치 점수 기준 · 계좌 안내)을 읽었다.
--   앱이 직접 읽는 3가지만 로그인한 회원에게. 나머지는 서버 함수(security definer) · 서버 열쇠만 읽는다.
--   화면에서 새 설정을 직접 읽어야 하면 아래 목록에 이름을 더한다(비밀 · 운영 메모는 넣지 않기).
drop policy if exists app_settings_public_read on public.app_settings;
drop policy if exists app_settings_member_read on public.app_settings;
create policy app_settings_member_read on public.app_settings
  for select to authenticated
  using (key in ('mileage_rules', 'welcome_letters', 'offline_payment'));
revoke select on public.app_settings from anon;

-- 코치님(지도진)이 회원으로 입장해도 출근부에 같이 남게 (2026-12-01 대표님 「다음가자」 · 작업판 myboxer:db:_att_staff_duty)
--   발단: 12/1 신동윤 코치님 문자 「얼굴 인식 후에 제가 코치로도 회원으로도 어디에도 입장 기록이 남지 않아」
--
-- 원인(우리 쪽): 브로제이가 코치님을 '고객'(회원 입장)으로 찍는 날이 있다 — 같은 번호가 브로제이에 고객 · 직원 두 사람으로 있는 코치님
--   (신동윤 코치님: 11/27 직원 출근 · 11/28 · 11/30 고객 입장).
--   그러면 attendance_logs(회원 출석)만 남고 staff_duty_logs(출근부)는 안 남는다 →
--   · TV 회원 칸은 지도진(profiles.is_staff)을 빼고, 코치진 띠(public_staff_on_duty)는 출근부만 본다 → TV 어디에도 안 뜸
--   · 153운영본부 근태(_ops_duty_checked)도 출근부만 본다 → 근무한 날도 '누락'
--   QR 출석(qr_manual_checkin)만 지도진이면 출석 + 출근부(_qr_staff_duty)를 같이 남기고 있었다.
--
-- 고친 곳: attendance_logs 새 줄 뒤 트리거 하나 — 지도진이면 _qr_staff_duty 로 그날 그 지점 출근부 한 줄(이미 있으면 그대로).
--   모든 출석 길이 같아진다: 브로제이 동기화(sync-broj-checkins) · 얼굴 키오스크(face-kiosk checkin) · QR(두 번 불러도 한 줄).
--   · 중복 출석(is_duplicate) · 24시간보다 오래된 출석(백필)은 건너뜀 → 지난 근태 · 급여는 그대로
--   · 급여 시간은 근무 시간표(_ops_duty_segments) 기준 — 쉬는 날 운동하러 온 코치님은 출근부만 생기고 시간은 0
--     (TV 코치진 띠에는 출근 뒤 4시간 뜬다 — QR 출석과 같은 기준)
--   · 출근부 줄의 source_ref 는 'qr:' + md5(사람|지점|날짜) — _qr_staff_duty 그대로라 QR 이 아닌 길에서도 'qr:' 로 보인다
--   · 실패해도 출석은 막지 않는다(경고만)
-- 한계: 브로제이에 기록 자체가 없으면(12/1 06:55 신동윤 코치님 — 고객 · 직원 둘 다 없음) 우리 쪽은 볼 수 없다
--   → 브로제이 등록 정리 · 153운영본부 출근 신고로.
-- 되돌리기: drop trigger if exists attendance_staff_duty on public.attendance_logs;

create or replace function public.attendance_staff_duty_trg()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  if new.user_id is null or coalesce(new.is_duplicate, false) or new.checked_in_at is null
     or coalesce(btrim(new.branch_name), '') = '' then
    return null;
  end if;
  if new.checked_in_at < now() - interval '24 hours' or new.checked_in_at > now() + interval '10 minutes' then
    return null;
  end if;
  if not exists (select 1 from public.profiles p where p.user_id = new.user_id and coalesce(p.is_staff, false)) then
    return null;
  end if;
  perform public._qr_staff_duty(new.user_id, new.branch_name, new.checked_in_at);
  return null;
exception when others then
  raise warning 'attendance_staff_duty_trg: %', sqlerrm;
  return null;
end $function$;
revoke all on function public.attendance_staff_duty_trg() from public, anon, authenticated;

drop trigger if exists attendance_staff_duty on public.attendance_logs;
create trigger attendance_staff_duty
  after insert on public.attendance_logs
  for each row when (new.is_duplicate is not true)
  execute function public.attendance_staff_duty_trg();

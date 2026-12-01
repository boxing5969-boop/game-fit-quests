-- 서류 홀딩 두 가지 — 부상·질병(진단서 등 병원 서류) · 회사 출장(출장 서류) (2026-11-30 대표님
--   「질병이나 부상으로 홀딩할때 진단서 첨부하면 횟수 제한 없이 단 기간은 제한이 있고 … 회사 출장도 마찬가지로 … 서류 제출 해야해 …
--    기간은 최소 일주일에서 최대 한달까지」 · 작업판 myboxer:membership)
--
-- · hold_kind 에 'business_trip'(회사 출장) 추가
-- · 서류 홀딩(medical · business_trip)은 한 번에 7~30일 — 옛 부상·질병은 1~90일. 일반 홀딩은 그대로 1~30일(이용권 표는 화면에서)
-- · 둘 다 서류(doc_path) 필수. 건강정보 별도 동의(med_consent_at · membership_requests_medical_consent_chk)는 부상·질병만 그대로
-- · 횟수 제한 없음 = 일반 홀딩 횟수 · 일수에 세지 않는다(화면 계산 · 관장 승인함). 대기 중 홀딩은 한 사람에 하나(membership_requests_one_pending_hold 그대로)
-- · 서류 저장 · 보기 · 지우기(hold-docs 버킷 · can_access_hold_doc · mark_hold_doc_deleted)는 종류를 보지 않아서 그대로 쓴다
-- 기존 행(2026-11-30 확인): 홀딩 신청 0건 · 전체 1건(환불, hold_kind 'regular' · hold_days 없음) → 새 제약에 어긋나는 행이 없다
-- 화면 값: src/data/gymPolicies.ts DOC_HOLD_MIN_DAYS · DOC_HOLD_MAX_DAYS 와 같게 둔다

alter table public.membership_requests drop constraint if exists membership_requests_hold_kind_chk;
alter table public.membership_requests add constraint membership_requests_hold_kind_chk
  check (hold_kind = any (array['regular'::text, 'medical'::text, 'business_trip'::text]));

alter table public.membership_requests drop constraint if exists membership_requests_hold_days_chk;
alter table public.membership_requests add constraint membership_requests_hold_days_chk
  check (
    hold_days is null
    or (case when hold_kind in ('medical', 'business_trip') then hold_days between 7 and 30
             else hold_days between 1 and 30 end)
  );

alter table public.membership_requests drop constraint if exists membership_requests_medical_doc_chk;
alter table public.membership_requests add constraint membership_requests_medical_doc_chk
  check (hold_kind not in ('medical', 'business_trip') or (type = 'hold' and doc_path is not null));

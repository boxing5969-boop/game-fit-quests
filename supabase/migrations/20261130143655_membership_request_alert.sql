-- 수강권 홀딩 · 양도 · 환불 신청이 들어오면 처리할 사람에게 바로 알림 (2026-11-30 대표님 「그렇게하자」 · 작업판 myboxer:membership)
--
-- 왜: 회원이 수강권 화면에서 신청해도(membership_requests) 알림이 없어서, 관리자 홈을 열어야만 보였다.
--     환불 신청은 그날 바로 연락해야 사유를 듣고 홀딩 · 양도도 안내할 수 있다.
-- 받는 사람 = 이 신청을 보고 처리할 수 있는 사람과 같다
--   · RLS 'admin view requests'(admin · super_admin) · 'branch manager view requests'(is_same_branch — 같은 지점 branch_manager · super_admin)
--   · process_membership_request 도 같은 사람만 처리한다 → 코치는 받지 않는다(notify_approval_request 는 코치까지 보내서 따로 만든다)
--   · 신청한 본인은 빼고, 같은 사람에게 같은 제목은 2분 안에 한 번만
-- 본문: 종류 · 일수 · 받는 분 · 예상 환불액만. 사유와 첨부 서류 내용은 넣지 않는다(건강정보 — 서류는 관리자 화면 「서류 보기」에서만).
-- 종류: 일반 · 부상·질병(medical) · 회사 출장(business_trip · 같은 날 20261130*_hold_doc_kinds.sql 에서 추가) · 양도 · 환불
--       · 수험표(exam · 20261130215244_exam_promo.sql 수험생 할인 — 회원은 올리자마자 할인 가격으로 결제할 수 있어서 관장님이 사진을 확인하고 아니면 반려)
-- 링크: /manager?focus=membership → 관리자 홈이 「수강권 홀딩·양도·환불 신청」 칸으로 내려 준다(BranchManagerHome).
-- 휴대폰 알림: notifications 에 넣으면 notifications_push_after_insert 가 push-send 로 보낸다(집중 시간은 _ops_focus_quiet 가 조용히).
-- 알림이 실패해도 회원 신청은 절대 막지 않는다(예외는 삼킨다).

create or replace function public.membership_request_alert_trg()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_branch text;
  v_name text;
  v_title text;
  v_body text;
begin
  if new.status is distinct from 'pending' then
    return new;
  end if;

  select p.branch_name, coalesce(nullif(btrim(p.name), ''), nullif(btrim(p.nickname), ''))
    into v_branch, v_name
    from public.profiles p
   where p.user_id = new.user_id;
  v_branch := coalesce(nullif(btrim(new.branch_name), ''), v_branch);
  v_name := coalesce(v_name, nullif(btrim(new.member_name), ''), '회원');

  if new.type = 'hold' and new.hold_kind = 'medical' then
    v_title := '⏸ 부상·질병 홀딩 신청 · ' || v_name;
    v_body := '부상·질병 홀딩 ' || coalesce(new.hold_days::text || '일', '')
           || ' · 병원 서류를 보고 승인해 주세요. 승인하면 브로제이에도 같은 일수를 넣어 주세요';
  elsif new.type = 'hold' and new.hold_kind = 'business_trip' then
    v_title := '⏸ 출장 홀딩 신청 · ' || v_name;
    v_body := '출장 홀딩 ' || coalesce(new.hold_days::text || '일', '')
           || ' · 출장 서류를 보고 승인해 주세요. 승인하면 브로제이에도 같은 일수를 넣어 주세요';
  elsif new.type = 'hold' then
    v_title := '⏸ 홀딩 신청 · ' || v_name;
    v_body := '홀딩 ' || coalesce(new.hold_days::text || '일', '')
           || ' · 승인하면 브로제이에도 같은 일수를 넣어 주세요';
  elsif new.type = 'transfer' then
    v_title := '🔁 양도 신청 · ' || v_name;
    v_body := coalesce('받는 분 ' || nullif(btrim(new.transferee_name), '') || ' · ', '')
           || '확인하고 처리해 주세요';
  elsif new.type = 'refund' then
    v_title := '↩️ 환불 신청 · ' || v_name;
    v_body := coalesce('예상 환불액 ' || to_char(new.est_refund, 'FM999,999,999,990') || '원 · ', '')
           || '회원님께 연락해 금액을 확정해 주세요';
  elsif new.type = 'exam' then
    v_title := '🎓 수험생 할인 · ' || v_name;
    v_body := '수험표 사진을 보고 확인해 주세요. 회원님은 지금 바로 할인 가격으로 결제할 수 있어요 · 수험표가 아니면 반려';
  else
    v_title := '📋 수강권 신청 · ' || v_name;
    v_body := '확인하고 처리해 주세요';
  end if;

  insert into public.notifications (user_id, title, body, link)
  select r.uid, v_title, v_body, '/manager?focus=membership'
    from (
      select ur.user_id as uid
        from public.user_roles ur
       where ur.role::text in ('super_admin', 'admin')
      union
      select ur.user_id
        from public.user_roles ur
        join public.profiles sp on sp.user_id = ur.user_id
       where ur.role::text = 'branch_manager'
         and v_branch is not null
         and sp.branch_name = v_branch
    ) r
   where r.uid is not null
     and r.uid <> new.user_id
     and not exists (
       select 1 from public.notifications n
        where n.user_id = r.uid and n.title = v_title and n.created_at > now() - interval '2 minutes'
     );

  return new;
exception when others then
  return new;
end;
$function$;

-- create or replace trigger (PG14+) — 지우는 문장 없이 몇 번 돌려도 같은 결과
create or replace trigger membership_request_alert
  after insert on public.membership_requests
  for each row execute function public.membership_request_alert_trg();

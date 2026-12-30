-- 회원 연동(「기존 회원 연동하기」)이 PT 기록 있는 회원만 실패하던 것 고침 (2026-12-30 대표님 「검수와 최적화 하자」)
--   PT 로그기록 표(broj_pt_logs · 12/11)는 고치기 · 지우기를 모두 막는데, 계정 합치기(merge_linked_account)가 주인을
--   새 계정으로 옮기는 것까지 막혀 연동 전체가 되돌아갔다(12/30 15:19 회원 한 분이 네 번 실패).
--   이제 「아직 넘겨받지 않은 일괄등록 계정 → 새 계정」으로 **주인 칸만** 바뀌는 것은 허용한다.
--   기록 내용이 한 글자라도 바뀌거나, 쓰는 계정의 기록을 옮기거나, 지우는 것은 전처럼 막는다.
create or replace function public._broj_pt_logs_keep()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
     and new.member_user_id is distinct from old.member_user_id
     and (to_jsonb(new) - 'member_user_id') = (to_jsonb(old) - 'member_user_id')
     and not exists (select 1 from public.profiles p
                      where p.user_id = old.member_user_id and p.must_change_credentials is not true) then
    return new;
  end if;
  raise exception '브로제이 로그 기록은 고치거나 지울 수 없어요';
end $$;
revoke all on function public._broj_pt_logs_keep() from public, anon, authenticated;

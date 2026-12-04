-- 매뉴얼 탭 「피드백」 (2026-12-04 대표님 「코치님들에게 피드백할수있는 기능 만들자 메뉴얼 탭에 코치님별로 나 혹은 지점장님이 피드백
--   지점장은 코치님에게 피드백 할수있고」 → 같은 피드백함(coach_notes) 재사용 · 장 없이 코치님별로 · 대표님 → 지점장님도)
--   새 표 없음. 기존 함수 두 개에 한 줄씩 덧댄다(DB 지금 정의 위에 replace — 바뀌지 않으면 멈춘다):
--   ① coach_note_send — 지점장님께는 대표님만 보낸다(지점장님 → 지점장님 막기) · 알림을 누르면 매뉴얼 탭 피드백으로
--   ② coach_mind_state — 대표님이 아니면 고르는 목록(team)에서 지점장님 빼기
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.coach_note_send(text,jsonb,jsonb)'::regprocedure);
  n := replace(d,
    $a$    if public._coach_target_branch(v_uid, v_coach) is distinct from v_branch then raise exception '다른 지점 코치님이 섞여 있어요'; end if;$a$,
    $b$    if public._coach_target_branch(v_uid, v_coach) is distinct from v_branch then raise exception '다른 지점 코치님이 섞여 있어요'; end if;
    if not public._strategy_hq(v_uid) and public._strategy_can_direct(v_coach) then raise exception '지점장님께는 대표님만 피드백을 보낼 수 있어요'; end if;$b$);
  n := replace(n, $a$left(v_core ->> 'title', 60), '/office?tab=strategy&s=std');$a$, $b$left(v_core ->> 'title', 60), '/office?tab=manual&view=feedback');$b$);
  if n = d or position('지점장님께는 대표님만' in n) = 0 or position('tab=manual&view=feedback' in n) = 0 then
    raise exception 'coach_note_send 정의가 예상과 달라요';
  end if;
  execute n;

  d := pg_get_functiondef('public.coach_mind_state(text)'::regprocedure);
  n := replace(d,
    $a$             where s.user_id <> v_uid and not public._strategy_hq(s.user_id)) t;$a$,
    $b$             where s.user_id <> v_uid and not public._strategy_hq(s.user_id)
               and (v_hq or not public._strategy_can_direct(s.user_id))) t;$b$);
  if n = d then raise exception 'coach_mind_state 정의가 예상과 달라요'; end if;
  execute n;
end $$;

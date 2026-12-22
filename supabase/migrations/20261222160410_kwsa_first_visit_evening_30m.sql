-- 진흥회 첫 방문 시간 — 저녁반도 30분마다 (2026-12-22 대표님 「저녁반도 30분단위도 버튼 클릭할수있게하자」 · 문서 80)
-- 17:00 ~ 22:00 30분마다(입장 마감 22:20 전까지). 아침반 · 점심반은 그대로. 페이지(public/kwsa/index.html TIMES)와 같아야 한다.
create or replace function public._kwsa_visit_times()
returns text[]
language sql
immutable
as $$
  select array['07:00','07:30','08:00','12:00','12:30','13:00',
               '17:00','17:30','18:00','18:30','19:00','19:30','20:00','20:30','21:00','21:30','22:00']
$$;
revoke all on function public._kwsa_visit_times() from public, anon, authenticated;

-- 톡톡 시험 통로 기록 (2026-12-11 대표님 「테스트해보자 되는지 되면 2번방식」)
-- 네이버 예약 「예약이 확정되었습니다」 카드가 챗봇 echo 이벤트로 오는지 보려고, 선릉 웹훅을 잠깐
-- Edge Function talktalk-probe 로 돌린다. echo 는 봇 서버로 넘기지 않고(무한 반복 막기) 여기에만 적는다.
-- 시험이 끝나면 웹훅을 되돌리고 이 표는 비운다(7일 안). 표는 함수 · SQL 로만(RLS · 정책 없음).

create table if not exists public.talktalk_probe_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  branch text not null,
  event text,
  input_type text,
  user_tail text,           -- 손님 식별값 끝 4자만
  option_keys text[],
  text_head text,           -- echo 일 때만 · 앞 300자
  forwarded boolean not null default false,
  upstream_status int
);
alter table public.talktalk_probe_log enable row level security;
revoke all on public.talktalk_probe_log from anon, authenticated;

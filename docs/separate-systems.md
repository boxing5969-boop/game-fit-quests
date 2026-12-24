# 별도 시스템 (마이복서153 앱과 무관) — 상세

<!-- CLAUDE.md 에서 옮김 (2026-12-24) — 글자 그대로 · 상대 링크만 고침 -->

## 별도 시스템 (마이복서153 앱과 무관)

레포 안에 다음 경로의 파일들은 **네이버 톡톡 자동 상담 봇** — 마이복서153 앱과 별도 시스템이다. 앱 작업 시 절대 같이 commit/push 하지 않는다.

- `external/naver-talktalk/*.js` — 스탠드얼론 스크립트
- `supabase/functions/talktalk-chilgeum/` — 칠금점 봇 Edge Function
- `supabase/functions/talktalk-webhook/` — 톡톡 웹훅 Edge Function
- `supabase/functions/talktalk-ai/` — 톡톡 웹훅·카카오 스킬 앞단(2026-10-27): 지점 봇 서버(Deno Deploy `zippy-monkey-7321`)에 그대로 넘기고, 손님 말에 첫 인사 메뉴만 돌아올 때만 Claude Haiku 5.5 가 153OS `get_bot_config` 안내 자료 안에서 답한다(`ai_usage_log.feature='talktalk_ai'`, 끄기 시크릿 `TALKTALK_AI=off`). 봇을 쓰는 모든 업체(10/27) — 153복싱짐 지점(선릉·잠실·칠금, 첫 인사에 '153복싱')은 오삼코치 · 대표님 규칙, 헬스장 등 다른 업체(153gym 문화동 · 153GYM 용산 · 브이디짐&뮤직스피닝 봉방 · 신연수)는 일반 규칙('담당자', 복싱 문구 없이 · '연결' 단어가 없으면 그 업체 전화). 톡톡·카카오 5초 제한 — supabase-js 없이 REST(콜드 스타트 줄이기) · 단어에 안 걸릴 글이면 봇 답을 기다리는 동안 AI 먼저 시작. 주소: 카카오 칠금 스킬 `…/functions/v1/talktalk-ai/k/chilgeum`(10/27 바꿈) · 톡톡 웹훅 `…/talktalk-ai/n/<지점>`(파트너센터에서 대표님)
- **Deno Deploy 이사 — 2027년 3월** (2026-10-27 대표님 "3월에 예약 걸어놓고, 그때까지 쓰고 그 후에 옮기는 걸로"): Deno Deploy 가 2027년 4월 무렵 끝난다(2026-10-09 발표 "6개월 안"). 상담봇 서버 `zippy-monkey-7321` · PT 상담앱 `quiet-vulture-8998`(`external/pt-consult-app/`) · 사진 서버 `tidy-robin-56` 을 Supabase 로 옮기는 일은 클로드·은미 계정 예약 작업 「상담봇·PT앱 Deno Deploy 이사 (2027-03-02)」(10:00 KST)가 하고, 2027-01-12 에 종료 날짜를 먼저 확인한다(작업판 `ops:schedule:talktalk-deno-migration`). 다른 계정은 같은 이사를 따로 시작하지 않는다. 상담봇 서버 소스는 Deno 에만 있다(저장소에 없음). 네이버 톡톡 7곳 주소 바꾸기도 그때 함께 한다(대표님 10/27 "3월에 전부 이사하자") — 그 전에는 대표님께 톡톡 주소를 바꾸라고 하지 않는다(그때까지 톡톡은 단어 답만, AI 는 카카오 칠금만).

talktalk 변경은 별도 commit 으로 처리하고 prefix 는 `chore(talktalk):` 또는 `feat(talktalk):`.

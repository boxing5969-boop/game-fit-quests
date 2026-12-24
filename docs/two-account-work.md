# 두 계정 동시 작업 — 상세

<!-- CLAUDE.md 에서 옮김 (2026-12-24) — 글자 그대로 · 상대 링크만 고침 -->

CLAUDE.md 에는 매번 지킬 핵심 다섯 줄만 남겼다. 영역 이름표 · DB · Edge Function 배포 · 자동 검사 · 미리보기 · PC 폴더 약속은 아래 원문 그대로다.

## 두 계정 동시 작업 (2026-10-20 대표님: "두 군데에서 작업 중인데 중복 작업이 일어나지 않고 안정적으로")

클로드 계정 두 개가 같은 저장소(main) · 같은 Supabase · 같은 Edge Function 을 함께 고친다. 서로의 대화·기억은 못 보고, 함께 보는 것은 **이 저장소**와 **작업판**(153OS DB `mkt_work` = 앱 「클로드 작업판」)뿐이다. 10/19 에 두 계정이 같은 마이그레이션 번호(20261019200000)를 만든 일이 있었다. 공용 스킬 `153-two-account-work` 7번과 같은 약속이다.

- **내 계정 이름**: 공용 스킬 0번과 같다 — boxing5969 계정은 `클로드·boxing5969`, 다른 한 계정은 작업판에 있는 나머지 이름(`select account from mkt_claude_accounts;`).
- **시작할 때 (매번)**
  1. `git pull --rebase origin main`
  2. 작업판 보기 — Supabase MCP `execute_sql`, project `tbxdrfowanyksgdicryl`(153OS): `select mkt_work_board(24);` (PC 가 연결돼 있으면 `mktwork.sh board` 도 같다). `myboxer:` 로 시작하는 일과 메모를 읽는다.
  3. **같은 일이 이미 있었나 찾기** (2026-10-20 — 같은 요청이 두 창에 가서 설문·리그 배지가 두 번 시작될 뻔했다): 작업판의 최근 끝난 일 + `git log origin/main --since="21 days ago" -i --oneline --grep="<요청 낱말>"` + 관련 파일 grep. 이미 있으면 새로 만들지 않고 대표님께 "○○ 계정이 <커밋> 으로 해 두었어요 — 다른 점은 ○○" 라고 알린 뒤 다른 점만 제안한다.
  4. 일을 잡는다: `select mkt_work_claim('<내 계정>', 'myboxer:<영역>', 'upgrade', '<무엇을>', '어디까지: 시작 · 다음: …');`
     - 결과가 `ok:false, held:true` 면 **다른 계정이 하는 중** — 그 영역은 손대지 않고, 대표님께 알리거나 다른 영역을 고른다.
     - 90분 넘게 소식이 없는 일은 잡으면 이어받는다(`took_over`) — 앞 계정 메모부터 읽고 이어서 한다(처음부터 다시 만들지 않는다).
- **영역 이름(key)** — 같은 일이면 두 계정이 같은 이름을 쓴다:
  `myboxer:tv`(라이브보드·사이니지) · `myboxer:ios`(아이폰 앱·App Store) · `myboxer:android`(플레이스토어) · `myboxer:membership`(수강권·결제·PT·락카) · `myboxer:records`(153 레코드·랭킹·명예의 전당) · `myboxer:community` · `myboxer:ai-coach`(오삼코치·chat-assistant) · `myboxer:home`(홈·메뉴·내 카드) · `myboxer:admin`(관리자·지점장 화면) · `myboxer:training`(훈련·153 PB·마인드셋) · `myboxer:sync`(브로제이·153OS 동기화) · 그 밖은 `myboxer:<페이지·폴더 이름>`
  - 여러 영역이 같이 쓰는 DB 함수는 따로 잡는다: `myboxer:db:<함수 이름>` (예: `myboxer:db:guard_profile_privileged_columns`) · Edge Function 배포는 `myboxer:edge:<함수>`.
- **하는 동안**: 단계마다(30분 안쪽) `select mkt_work_set('<내 계정>', '<key>', 'doing', '어디까지: … · 다음: …');` — 사용량이 찰 것 같으면 `'handoff'` 로 어디까지 · 다음 할 일 · 손댄 파일을 남긴다(다른 계정이 이어받는다).
- **끝낼 때**: 커밋 · 푸시 · 라이브 확인 뒤 `select mkt_work_set('<내 계정>', '<key>', 'done', '<커밋 해시 · 결과>');`
  - **회원 화면에 보이는 기능을 main 에 올리면 `src/data/appUpdates.ts` 맨 위에 한 칸**(공지사항 「앱 업데이트」 — 아래 「앱 업데이트 내역」 · 2026-11-15 회원 제안). 코치진만 보이는 기능은 `audience: "staff"` · 시범 지점만이면 `branches`.
- **git**: 작게 커밋하고 끝나면 바로 푸시. 푸시 직전 `git fetch && git rebase origin/main` → **`bun run build` 한 번 더**(다른 계정 변경과 합친 상태가 빌드되는지 + 마이그레이션 번호 겹침 검사 `scripts/check-migrations.mjs` — 클로드 세션에서는 겹치면 빌드가 멈춘다) → push. force push 금지 · 다른 계정 커밋 되돌리기 금지 · 충돌은 두 쪽을 다 살려서 푼다(판단이 안 서면 대표님께).
- **DB**: `create or replace function` 전에 저장소 파일이 아니라 **DB 의 지금 정의**(`select pg_get_functiondef('public.<함수>'::regproc)`)를 읽고 그 위에 고친다 — 그사이 다른 계정이 바꾼 것을 덮지 않게.
  **저장소(storage.objects) 정책에는 authenticated 가 실행할 수 있는 함수만** 쓴다 — `has_role` · `_strategy_staff` 는 되고 `_strategy_hq` 같은 안쪽 함수는 안 된다. 정책 하나가 실행 권한 없는 함수를 부르면 저장소가 달라도 모든 올리기가 'permission denied for function …' 로 막힌다(넣기 정책은 저장소마다 나뉘지 않고 모두 검사된다 · 2026-11-13 카드 영상 저장소). 새 저장소 정책을 만들면 되돌림 시험에 **다른 저장소 올리기**를 꼭 넣는다.
  마이그레이션 파일 번호는 **지금 시각(KST, 초까지)** 으로 짓는다 — `…200000` 같은 둥근 번호 금지. 만들기 전 `ls supabase/migrations | grep <번호>` 로 겹침 확인.
- **Edge Function**: 최신 main 을 받은 뒤의 파일로만 배포하고, 배포한 코드는 바로 커밋한다. **배포 전에 지금 배포본(Supabase MCP `get_edge_function`)과 저장소 파일을 비교** — 배포본에만 있는 수정이 있으면 먼저 저장소 파일에 살린 뒤 배포한다(그냥 배포하면 그 수정이 사라진다).
  - 2026-10-20 점검(배포 시각 vs 마지막 커밋): 배포가 마지막 커밋보다 늦음(배포본에만 있는 수정이 있을 수 있음) — `coach-build` · 보호 영역 `payssam-inspect` · `qr-token-refresh` / 저장소에 폴더 없음 — `admin-migrate-legacy-assets` · `boxing-library` · `face-kiosk` · `gagyebu-ai`. 이 함수들은 고치기 전에 배포본부터 받는다. (`face-kiosk` 는 2026-11-25 저장소로 옮김 — 배포본 v5 + 153OS 지점 키 인정 = v6 → 출석 · 퇴장 버튼판 v7 → 출석 뒤 자동 승급 검사 v8 · 63번 문서)
  - 같은 날 맞춤: `auto-sync-members` · `bulk-import-members` 는 배포본을 저장소에 그대로 옮김(배포본 = 저장소, PC 에 남아 있던 사본과도 코드가 같음 확인) · `push-send` 는 10-19 아이폰(APNs) 판을 배포(웹 푸시 부분은 그대로).
  - 2026-11-20 배포(한글 AI 티 지우기 `koStyle.ts`): `chat-assistant` v30 · `coach-mind` v3 · `office-summary` v3 · `coach-build` v8 = main 9a368dd. 배포 전에 받은 배포본은 저장소와 같았다(`coach-build` 는 `_shared/claude.ts` 옛 판만 · `office-summary` summary.ts 는 정규식 글자 표기만 다름) — `coach-build` 는 이제 배포본 = 저장소. PC CLI 는 `node_modules\supabase\bin\supabase.exe` 를 바로 부른다 — `npx supabase` 는 `.bin\supabase.exe`(bun 껍데기 → 없는 `dist/supabase.js`)로 가서 멈춘다. `functions download` 는 `_shared` 를 함께 덮어쓰니 함수마다 다른 `--workdir` 로 받는다.
  - 2026-11-27 `chat-assistant` v33 = main fd40de8d **커밋 고정 배포** — 배포본 index.ts 는 한 줄로 `https://raw.githubusercontent.com/boxing5969-boop/game-fit-quests/<커밋>/supabase/functions/chat-assistant/index.ts` 를 가져온다(배포 때 묶임 · 배포본 = 그 커밋). 배포본 비교 = 그 커밋이 main 에 있는지 + `git diff <커밋> origin/main -- supabase/functions/chat-assistant supabase/functions/_shared`. 저장소가 공개라 MCP 로 이 한 줄만 올려도 된다(파일 15만 자를 다시 보내지 않음 · main 에 푸시한 커밋으로만). PC CLI · MCP 전체 파일 배포도 그대로 된다.
- **GitHub 자동 검사** (`.github/workflows/ci.yml` 「앱 자동 검사」): 어느 브랜치든 올리면 마이그레이션 번호 겹침 → 타입 검사 → 테스트 → 빌드. 빨간불이면 GitHub 이 메일로 알린다(배포는 막지 않음). 다음 작업 전에 먼저 고친다 — 다른 계정 커밋이 원인이어도 되돌리지 말고 고쳐서 올린다.
- **DB 어긋남 점검** (`node scripts/check-db-drift.mjs` · GitHub 「DB 어긋남 점검」 매일 07:40 KST + 마이그레이션이 main 에 올라올 때): 운영 DB 함수 본문 지문(`public.repo_drift_fingerprints()`)과 저장소 정의를 비교한다. 기준선(`scripts/db-drift-baseline.json`)에 없는 **새** 어긋남이면 빨간불 — DB 함수를 고친 세션은 푸시 전에 한 번 돌린다. 어긋남을 고쳤으면 `--write-baseline` 으로 기준선을 다시 저장해 같은 커밋에 넣는다. (DO 블록 replace 덧대기는 '덧대기'로 알리기만 한다 — 그런 함수는 저장소 전체 본문이 옛것이니 고칠 때 DB 지금 정의 위에.) 공개 앱 키는 운영 사이트 첫 묶음부터 조각을 따라가며 찾는다(2026-11-21 — TV 가볍게로 첫 묶음이 키 없는 껍데기가 돼 「공개 앱 키를 못 찾음」 빨간불이 났던 것 고침) · 클라우드 작업 공간에서 돌릴 땐 `NODE_USE_ENV_PROXY=1 node scripts/check-db-drift.mjs`(Node fetch 가 프록시를 안 읽는다).
- **큰 기능은 미리보기 먼저**: `preview/<이름>` 브랜치로 올리면 Cloudflare 가 `https://preview-<이름>.game-fit-quests.pages.dev` 를 만든다(자동 검사도 돈다) → 대표님 확인 → main 에 합친다. 미리보기도 **운영 DB · Edge Function 을 같이 쓴다** — 미리보기 단계의 DB 변경은 새 함수·새 칸 추가만(기존 함수 동작 바꾸기 금지) · 실회원 데이터로 쓰기 시험 금지 · 카카오 로그인은 미리보기 주소에서 안 될 수 있다(아이디 로그인으로 확인). 작은 수정·급한 고침은 지금처럼 main 으로.
  - **2026-11-08 확인 — 지금 미리보기는 옛 DB 를 본다**: Cloudflare Pages 「미리보기(Preview)」 환경 변수가 이사 전 Supabase `raoqefkwdpovwlgbibis` 그대로라(운영 = `whnczhxyjmyywhlfbgsd`) 모든 `preview-*.game-fit-quests.pages.dev` 가 옛 DB 로 붙는다 — 미리보기에서는 실데이터 · 새 DB 함수가 안 보인다(404). 고치기 전까지는 화면은 `?demo=1` 같은 예시로 보고, 실데이터는 로컬에서 운영 키(`.env.local`, 커밋 금지)로 확인한다. 고치려면 Cloudflare › game-fit-quests › 설정 › 환경 변수(미리보기)의 `VITE_SUPABASE_URL` · `VITE_SUPABASE_PUBLISHABLE_KEY` · `VITE_SUPABASE_PROJECT_ID` 를 운영 값으로(대표님 확인 뒤).
  - **2026-11-12 확인 — 미리보기 주소는 영상 범위 요청에 206 을 안 준다**: `*.pages.dev`(미리보기 · 기본 주소 모두)는 `Range` 요청에 200(파일 통째)으로 답하고, 운영 주소 `myboxer153.com` 은 206(캐시에 없을 때도)으로 답한다. 아이폰 사파리 · 아이폰 앱은 범위 요청이 안 되면 `<video>` 를 못 튼다 → 영상이 든 화면의 미리보기는 아이폰에서 영상이 안 나올 수 있다(안드로이드 · PC 크롬은 나온다). 운영에서는 나온다 — 미리보기에서 안 나온다고 영상 파일을 고치지 않는다. 확인법: `curl -s -o /dev/null -D - -H "Range: bytes=0-1023" <영상 주소>`.
  - **2026-12-03 확인 — 운영 주소는 없는 `.js` 의 HTML 답도 4시간 캐시**: `myboxer153.com` 은 `.js` 에 `max-age=14400` 을 붙여(pages.dev 는 0), 배포가 퍼지는 사이 HTML 로 받은 화면 파일이 4시간 「잠깐 연결이 끊겼어요」로 남는다(새로고침으로 안 풀림). 12/3부터 앱이 새로고침 전에 그런 파일을 스스로 다시 받는다(`src/lib/chunkCacheRepair.ts` · 화면 · 앱 파일 · index.html). 손으로는 그 파일을 `fetch(…, {cache:'reload'})` 로 덮고 다시 열기 — [문서 43](../docs/features/43-뒤로가기-흰-화면-막기.md).
- **PC 폴더**(`C:\Users\82104\game-fit-quests`)는 bat 으로 푸시하는 통로다. 거기서 파일을 고쳤으면 그날 커밋·푸시까지 끝내고, 커밋 안 된 수정을 남겨 두지 않는다(10/14 수정 10개가 남아 GitHub 과 엇갈렸다 → 2026-10-20 `_backup/pc-wip-20261014/pc-wip.patch` + `git stash`(pc-wip-20261014) 로 보관하고 main 을 최신으로 맞춤).
- 같은 요청을 두 창에 함께 하면 먼저 잡은 계정만 한다. 다른 계정은 "이미 하는 중"이라고 알리고 나눌 수 있는 다른 부분을 제안한다.

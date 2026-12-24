# CLAUDE.md

마이복서153 (153복싱짐) 스포츠 RPG 앱. Lovable 로 초기 생성됐고 이제 GitHub + Claude Code 중심으로 관리한다.

브랜드:
- 앱 이름: **마이복서153**
- 영문 로고: **MY BOXER 153**
- 시스템명: **153 QUEST**
- 공식 훈련 과정명: **마스터 로드** (코드 식별자는 `master_track` 유지 — DB 마이그레이션 회피)
- 시즌/이벤트명: **더 다이어터** (챌린지 페이지)
- 체력 평가: **153 PB** (Personal Best · 내 최고 기록) — 처음 이름 '153 TEST', 2026-10-18 바꿈. 코드 식별자는 `test153` 유지. 이름은 `TEST153_NAME`(src/lib/test153.ts)
  - 세부(시범 영상 · 메시지 · 탭 화면 · 순위 · 레코드): [문서 100](docs/features/100-153-PB-기본.md)
- 레벨업 표현: **「트레이닝 1일차 · 2일차」** — 회원 글(화면 · 앱 업데이트 · 오삼코치 · 마케팅)에 '도장' · '출석하면 레벨업' · 레벨 진행 뜻의 '경험치'(XP 랭킹 점수와 겹침)를 쓰지 않는다 (2026-11-27 대표님 「도장이랑 표현도 너무 유아틱해」 · [문서 70](docs/features/70-레벨업-안내.md)). 운영 화면 · 기술 기록의 '출석'은 그대로.
- 이름 읽기: **153 = '일오삼'** — 정식 명칭은 **'일오삼 복싱짐'** ('백오십삼'·'백오삼' 아님, 2026-10-19 대표님 "꼭 기억해"). 화면 글은 '153' 그대로 쓰고, 소리로 내보내는 글(휴대폰 음성 TTS · 녹음/내레이션 대본)은 `toSpokenKo()`([src/lib/spokenKo.ts](src/lib/spokenKo.ts))를 거치거나 처음부터 '일오삼'으로 쓴다. 휴대폰 음성은 그냥 두면 '백오십삼'이라 읽는다.

---

## 문서 규칙 — CLAUDE.md 는 짧게 (2026-11-23 대표님 「이거 모든 작업에 적용하자」 · 앱 규칙 r_7ae26675e2 · 공용 스킬 boris-masterclass · 2026-12-24 1만 자로 낮춤)

- CLAUDE.md 는 세션마다 통째로 읽힌다(2026-12-24 실측: 3.2만 자 ≈ 2.5만 토큰 = 세션 짐의 19%) → **절대 규칙 · 두 계정 핵심 · 명령 · 주의**만 둔다. **1만 자를 넘기지 않는다.**
- 기능 설명은 `docs/features/<번호>-<이름>.md` 에 쓴다. 있는 기능이면 그 파일에 덧붙이고, 새 기능이면 새 파일 + [docs/features/INDEX.md](docs/features/INDEX.md) 맨 아래에 한 줄. CLAUDE.md 에는 더하지 않는다.
- 일하기 전에 INDEX.md 를 통째로 읽지 말고 낱말로 찾는다: `grep -n "<낱말>" docs/features/INDEX.md` → 나온 문서 **하나만** 읽는다.
- 2026-12-24 옮김(글자 그대로 · 지운 것 없음 · 상대 링크만 고침): 「기능 문서 목록」 → `docs/features/INDEX.md` · 「두 계정 동시 작업」 상세 → `docs/two-account-work.md` · 「별도 시스템」 → `docs/separate-systems.md` · 브랜드 칸 153 PB 세부 → `docs/features/100-153-PB-기본.md`. 옛 판은 `git log -- CLAUDE.md`.
- rebase 중 CLAUDE.md 가 충돌하면: 내 쪽에서 CLAUDE.md 「기능 문서 목록」·「핵심 경로」에 새로 쓴 줄은 `docs/features/INDEX.md`(또는 docs/features 새 파일)로 옮기고 CLAUDE.md 는 짧은 판 그대로 둔다 — 옛 긴 판으로 되돌리지 않는다.

---

## 별도 시스템 (마이복서153 앱과 무관)

네이버 톡톡 자동 상담 봇 파일(`external/naver-talktalk/` · `supabase/functions/talktalk-*`)은 앱과 별도 시스템이다 — 앱 작업과 같이 commit/push 하지 않고, 따로 `chore(talktalk):` / `feat(talktalk):` 로 올린다. 경로 목록 · 톡톡 AI 앞단 · **Deno Deploy 이사(2027년 3월)** 는 [docs/separate-systems.md](docs/separate-systems.md).

---

## 절대 규칙 (Always-On)

1. **기존 UI/레이아웃은 유지.** 새 페이지·새 채팅 박스·새 실험용 컴포넌트를 추가하지 않는다. 무언가 바꿔야 한다면 기존 컴포넌트를 개선한다.
2. **테스트용 AI 박스 추가 금지.** 앱에는 기존 AI 코치봇 (`src/components/ChatAssistant.tsx` → `supabase/functions/chat-assistant`) 하나만 존재한다. 실험 챗, 데모 챗, 다이어트 전용 챗 박스 등을 새로 만들지 않는다.
3. **AI 코치봇 개선은 기존 경로만 손댄다.** messages 조립·시스템 프롬프트·지식 주입 모두 `supabase/functions/chat-assistant/index.ts` + `supabase/functions/_shared/` 에서 처리한다.
4. **최소 수정 우선.** 의도하지 않은 영역 리팩터링 금지. 파일 전체 재작성보다 Edit 로 필요한 라인만 교체.
5. **작업 전 관련 파일 먼저 찾기.** Grep/Glob 으로 기존 패턴·호출부·타입을 확인하고 들어간다. 경로 추측으로 쓰지 않는다.
6. **작업 후 반드시 `bun run build` 로 빌드 확인.** 타입 에러·import 경로 오류가 있으면 여기서 터진다. 푸시 전에 필수.
7. **변경 전후 파일 목록을 짧게 요약한다.** 커밋/설명 시 "무엇이 / 왜 / 어떤 파일" 3줄 이내.
8. **Supabase 운영 프로젝트 권한을 항상 염두에 둔다.** 프로젝트 owner 는 Lovable. `npx supabase login` 계정이 이 프로젝트에 권한이 없을 수 있다 — 403 이 나오면 놀라지 말고 Lovable 채팅 경로로 위임하거나 Supabase Dashboard SQL Editor 수동 실행을 안내한다.

---

## 두 계정 동시 작업 (2026-10-20 대표님: "두 군데에서 작업 중인데 중복 작업이 일어나지 않고 안정적으로")

클로드 계정 두 개가 같은 저장소(main) · Supabase · Edge Function 을 함께 고친다. 함께 보는 것은 이 저장소와 작업판(153OS `mkt_work` = 앱 「클로드 작업판」)뿐 — 공용 스킬 `153-two-account-work` 와 같은 약속이다. 영역 이름표 · DB · Edge Function 배포 · 자동 검사 · 미리보기 · PC 폴더 상세는 [docs/two-account-work.md](docs/two-account-work.md). 아래 다섯 줄은 매번 지킨다.

1. **시작**: `git pull --rebase origin main` → 작업판 `select mkt_work_board(24);`(project `tbxdrfowanyksgdicryl`) → 같은 일이 이미 있었나 찾기(최근 끝난 일 · `git log origin/main --since="21 days ago" -i --oneline --grep="<낱말>"` · 관련 파일 grep). 이미 있으면 새로 만들지 않고 대표님께 알린 뒤 다른 점만 제안한다.
2. **잡기**: `select mkt_work_claim('<내 계정>', 'myboxer:<영역>', 'upgrade', '<무엇을>', '어디까지: 시작 · 다음: …');` — `held:true` 면 그 영역은 손대지 않는다. 영역 이름은 상세 문서의 이름표를 두 계정이 같이 쓴다.
3. **하는 동안** 30분 안쪽마다 `mkt_work_set(…, 'doing', '어디까지 · 다음')` · 사용량이 차면 `'handoff'`(어디까지 · 다음 · 손댄 파일) · 끝나면 `'done'`(커밋 해시). 회원 화면에 보이는 기능을 main 에 올리면 `src/data/appUpdates.ts` 맨 위에 한 칸.
4. **git**: 작게 커밋하고 바로 푸시. 푸시 직전 `git fetch && git rebase origin/main` → `bun run build` 한 번 더(마이그레이션 번호 겹침 검사 포함). force push · 다른 계정 커밋 되돌리기 금지 · 충돌은 두 쪽을 다 살린다(판단이 안 서면 대표님께).
5. **DB · Edge Function**: DB 함수는 저장소 파일이 아니라 DB 의 지금 정의(`pg_get_functiondef`) 위에 고친다 · 마이그레이션 번호는 지금 시각(KST, 초까지) · Edge Function 은 배포 전에 배포본(`get_edge_function`)과 저장소를 비교한다.

---

## Stack

- React 18 + Vite + TypeScript + Tailwind + shadcn/ui + lucide-react
- React Query (서버 상태 캐시), React Router v6 (lazy)
- Supabase: Postgres + RLS + RPC(SECURITY DEFINER) + Storage + Edge Functions (Deno)
- 배포 경로: GitHub `main` push → Lovable 동기화 → Cloudflare Pages (프런트) + Supabase (DB / Edge Functions)
  - 프런트 반영 시간: 커밋 후 2~4분
  - 마이그레이션/Edge Function 자동 반영은 **보장 안 됨** — 수동 실행 필요할 수 있음

---

## 핵심 경로

### AI 코치봇 (유일 경로 — 새로 만들지 말 것)

| 파일 | 역할 |
|---|---|
| [src/components/ChatAssistant.tsx](src/components/ChatAssistant.tsx) | 🥊 플로팅 버튼 UI + 스트리밍 렌더 |
| `{SUPABASE_URL}/functions/v1/chat-assistant` | 요청 엔드포인트 |
| [supabase/functions/chat-assistant/index.ts](supabase/functions/chat-assistant/index.ts) | Deno Edge Function. 0순위 Claude Sonnet 5.5 (`ANTHROPIC_API_KEY`, `_shared/claude.ts`), 실패 시 Groq 예비 스트리밍. `action:"meal-vision"` 으로 식단 사진 칼로리 분기 |
| [supabase/functions/_shared/systemPrompt153.ts](supabase/functions/_shared/systemPrompt153.ts) | 153 시스템 프롬프트 |
| [supabase/functions/_shared/knowledge153.ts](supabase/functions/_shared/knowledge153.ts) | 153 공식 지식 문서 |
| [supabase/functions/_shared/koStyle.ts](supabase/functions/_shared/koStyle.ts) | 한글 AI 티 지우기(im-not-ai 우리 판 · 2026-11-20 대표님 「이거적용하자 … 마이복서 153에도」) — `KO_STYLE` 지시문 덩어리(번역투 · AI 관용구 · 대구 · 연결어미 쉼표 · 줄표 · 같은 끝맺음 — 형식 규칙이 먼저)를 AI 가 글을 쓰는 지시문 모두에 붙였다(채팅 SYSTEM_PROMPT · 지시 다듬기 · 관찰 다듬기 · 코치 성향 카드 셋 · 먼저 말 걸기 COACH_SYSTEM · 회의 요약). `cleanKo()` = 보이지 않는 문자(제로폭 · BOM · 방향 제어 · 태그) 청소 — claude.ts 가 스트림 · `messageText` 에 쓴다(U+200D · U+FE0F 는 둠). **새 AI 경로 · 새 지시문을 만들면 `KO_STYLE` 을 붙인다.** 기준은 153 공용 스킬 im-not-ai(153OS `mkt_skills`)와 같다. 시험 src/lib/koStyle.test.ts |

messages 조립 순서 (Groq 예비): boxing SYSTEM_PROMPT + 개인컨텍스트 → SYSTEM_PROMPT_153 → KNOWLEDGE_153 → dietContext(있으면) → 클라이언트 messages.
Claude(0순위)는 프롬프트 캐시 때문에 바뀌지 않는 글을 앞에: SYSTEM_PROMPT[캐시] → [앱 기능 지도][캐시] → 지식 문서(다이어트·복싱, 마지막에 캐시) → 개인컨텍스트 → [앱 안내] → 범위 밖 안내 → dietContext → 클라이언트 messages. 5분 캐시, 적중은 `ai_usage_log.cache_read_tokens`.

### 기능 문서 목록 → [docs/features/INDEX.md](docs/features/INDEX.md)

기능 문서 99개의 한 줄 목록은 INDEX.md 로 옮겼다(2026-12-24). 찾을 때: `grep -n "<낱말>" docs/features/INDEX.md` → 나온 문서 하나만 연다. 새 기능은 INDEX.md 맨 아래에 한 줄.

### Supabase 연결

| 파일 | 역할 |
|---|---|
| [.env](.env) | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_PROJECT_ID` |
| [src/integrations/supabase/client.ts](src/integrations/supabase/client.ts) | `createClient<Database>` 싱글톤 |
| [src/integrations/supabase/types.ts](src/integrations/supabase/types.ts) | 자동 생성 DB 타입 |
| [supabase/config.toml](supabase/config.toml) | `project_id = whnczhxyjmyywhlfbgsd` (2026-06 raoqefkwdpovwlgbibis→이전 완료, 본인 소유) |
| [supabase/migrations/](supabase/migrations/) | 모든 DB 스키마 변경 — `YYYYMMDDhhmmss_*.sql` 규칙 |
| [supabase/functions/_shared/](supabase/functions/_shared/) | Edge Function 공용 모듈 — Deno `import` 가능한 유일한 공유 위치 |

---

## 작업 워크플로

0. **시작** — `git pull --rebase origin main` → 작업판 보기 → 같은 일이 이미 있었나 찾기 → `myboxer:<영역>` 잡기 (위 「두 계정 동시 작업」 — 다른 계정이 잡은 영역이면 손대지 않는다).
1. **파일 탐색** — Grep 으로 기존 호출부/타입 확인. 새 파일을 만들기 전에 비슷한 게 이미 있는지 훑는다.
2. **최소 편집** — Edit 도구로 필요한 영역만. 전체 재작성은 `Read` 먼저.
3. **타입체크** — `npx tsc --noEmit` (없으면 빌드에서 터짐).
4. **빌드 확인** — `bun run build`. "✓ built in …" 나오면 OK.
5. **커밋/푸시** — 메시지에 "변경 이유 + 영향 파일" 요약. 민감 파일 (.env, .dev.vars, .wrangler/) 스테이징 금지. 푸시 직전 `git fetch && git rebase origin/main` → `bun run build` 한 번 더.
6. **배포 확인** — Cloudflare Pages 빌드 완료 기다림. 마이그레이션·Edge Function 변경은 Lovable 또는 SQL Editor 수동 실행 필요. DB 함수를 고쳤으면 `node scripts/check-db-drift.mjs`. 끝나면 작업판에 `done`(커밋 해시).

---

## Supabase 권한 주의 (Gotcha)

- 프로젝트 owner = Lovable. 로컬 CLI 로그인으로 `functions deploy` 시 **"does not have the necessary privileges"** 403 가능.
- 해결 방법 우선순위:
  1. **Lovable 채팅에 위임** — "아래 마이그레이션/Edge Function 을 프로덕션에 반영해줘"
  2. **Supabase Dashboard SQL Editor** — 마이그레이션 SQL 수동 붙여넣기 → Run
  3. **Personal Access Token** — owner 계정으로 토큰 발급 후 `SUPABASE_ACCESS_TOKEN` 환경변수
- `auth.uid()` 는 SQL Editor 에서 NULL. 테스트 쿼리는 명시적 `user_id = '...'` 사용.

---

## 자주 쓰는 명령

```bash
bun run dev           # 개발 서버
bun run build         # 프로덕션 빌드 (타입체크 포함) — 푸시 전 필수
npx tsc --noEmit      # 타입만 빠르게 확인
npx eslint <path>     # 린트 단일 파일
git log --oneline -5  # 최근 커밋 확인
```

---

## 변경 요약 포맷 (커밋/응답용)

```
[영역] 한 줄 요약

변경 파일:
- path/a.ts — 무엇을 바꿨는지
- path/b.tsx — 무엇을 바꿨는지

이유: 왜 이렇게 했는지 1~2줄
확인: bun run build ✓ / 추가 수동 단계 (있다면)
```

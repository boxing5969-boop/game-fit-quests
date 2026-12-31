/**
 * 🔍 앱 기능 검색 — 검색어 하나로 기능·영상·수업을 바로 찾는다 (2026-10-01 대표님).
 *
 * 예) "타이틀매치미션" → 레벨 10 타이틀매치 영상이 맨 위, 누르면 바로 재생.
 *
 * 찾는 범위
 *   · feature — 앱 기능 바로가기 (아래 FEATURES, 동의어 포함 · 지도진 전용은 staffOnly · 전체관리자 전용은 superAdminOnly)
 *   · video   — 153 레벨·워밍업 영상 (missions + mission_videos). 레벨 10 = 타이틀매치
 *   · lesson  — 일차별 수업 매뉴얼 (level_lesson_days)
 *
 * 맞추는 규칙 (회원이 대충 쳐도 나오게)
 *   · 띄어쓰기·대소문자·기호는 무시한다 — "타이틀 매치 미션" = "타이틀매치미션"
 *   · 여러 낱말이면 모두 들어 있어야 한다 — "잽 영상" 은 잽이 들어간 영상
 *   · 초성만 쳐도 된다 — "ㅌㅇㅌㅁㅊ" → 타이틀매치
 */
import type { MenuGlyphName } from "@/components/icons/menuGlyphs";
import { toGlobalLevel } from "@/lib/rankLabels";
import { adultHidesMenu, kidsHidesMenu } from "@/lib/kids153";

export type SearchGroup = "feature" | "video" | "lesson";

export type SearchAction =
  /** 앱 안 화면으로 이동 */
  | { kind: "route"; to: string }
  /** 앱 밖 정적 페이지(예: /rankup 안내 페이지) — 전체 새로 열기 */
  | { kind: "href"; href: string }
  /** 영상 바로 재생 — variants: 실사 · 애니메이션 같은 버전 (대표 포함, 2개 이상일 때만) */
  | { kind: "video"; url: string; title: string; variants?: ReadonlyArray<{ label: string; url: string }> }
  /** 아이디·비밀번호 바꾸기 창 열기 */
  | { kind: "credentials" };

export interface SearchEntry {
  id: string;
  group: SearchGroup;
  title: string;
  subtitle?: string;
  /** 동의어·관련어 — 화면에는 안 보인다 */
  keywords: string[];
  glyph?: MenuGlyphName;
  /** 영상 썸네일 */
  thumb?: string | null;
  /** 타이틀매치 영상 등 눈에 띄게 할 표시 */
  badge?: string;
  action: SearchAction;
  /** 지도진(코치·지점장·관리자)에게만 */
  staffOnly?: boolean;
  /** 전체관리자(대표님 계정 · super_admin)에게만 — 바로가기 목록에도 넣지 않는다 */
  superAdminOnly?: boolean;
  /** 이 조건이 켜진 회원에게만 — market: 우리 지점 153 마켓이 켜져 있다 */
  requires?: "diet" | "dm" | "market";
  /** 같은 점수면 앞에 — 자주 찾는 것 */
  boost?: number;
}

// ── 글자 다듬기 ─────────────────────────────────────────────

/** 띄어쓰기·기호를 빼고 소문자로 — 한글·영문·숫자·초성만 남긴다 */
export function normalize(s: string): string {
  return (s ?? "")
    .toLowerCase()
    .normalize("NFC")
    .replace(/[^0-9a-zㄱ-ㅎ가-힣]/g, "");
}

const CHO = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];

/** 한글 음절을 초성으로 — "타이틀" → "ㅌㅇㅌ" (영문·숫자는 그대로) */
export function toChosung(s: string): string {
  let out = "";
  for (const ch of s) {
    const code = ch.charCodeAt(0);
    if (code >= 0xac00 && code <= 0xd7a3) out += CHO[Math.floor((code - 0xac00) / 588)];
    else out += ch;
  }
  return out;
}

/** 초성으로만 쓴 검색어인가 ("ㅌㅇㅌ") */
export const isChosungOnly = (q: string): boolean => /^[ㄱ-ㅎ]+$/.test(q);

// ── 점수 ───────────────────────────────────────────────────

/**
 * 너무 흔한 말 — 검색어 "안에" 들어 있다는 이유만으로는 맞다고 하지 않는다.
 * (안 그러면 "타이틀매치 미션 영상" 에 '영상' 이 있어서 모든 영상이 딸려 나온다)
 */
const GENERIC = new Set(["영상", "동영상", "미션", "미션영상", "레벨미션", "수업", "레슨", "일차", "레벨", "보기", "확인"]);

/** 숫자 경계를 지키는 포함 — "레벨10" 안의 "레벨1" 은 맞지 않는다 */
export function includesWord(hay: string, needle: string): boolean {
  if (!needle) return false;
  const digitStart = /\d/.test(needle[0]);
  const digitEnd = /\d/.test(needle[needle.length - 1]);
  for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + 1)) {
    const before = hay[i - 1] ?? "";
    const after = hay[i + needle.length] ?? "";
    if ((!digitStart || !/\d/.test(before)) && (!digitEnd || !/\d/.test(after))) return true;
  }
  return false;
}

/**
 * 검색어 낱말 — 숫자만 있는 낱말은 옆 낱말에 붙인다.
 * "레벨 1" → ["레벨1"] (안 붙이면 '1번' 이 들어간 레벨 10 영상까지 걸린다), "1 일차" → ["1일차"]
 */
export function queryTokens(query: string): string[] {
  const out: string[] = [];
  for (const t of query.split(/\s+/).map(normalize).filter(Boolean)) {
    const last = out[out.length - 1];
    if (last !== undefined && (/^\d+$/.test(t) || /^\d+$/.test(last))) out[out.length - 1] = last + t;
    else out.push(t);
  }
  return out;
}

const startsWithWord = (hay: string, needle: string): boolean =>
  hay.startsWith(needle) && !(/\d/.test(needle[needle.length - 1] ?? "") && /\d/.test(hay[needle.length] ?? ""));

/** 0 = 안 맞음. 클수록 위로 */
export function scoreEntry(e: SearchEntry, query: string): number {
  const q = normalize(query);
  if (!q) return 0;
  const title = normalize(e.title);
  const keys = e.keywords.map(normalize).filter(Boolean);
  const sub = normalize(e.subtitle ?? "");
  const boost = e.boost ?? 0;

  if (isChosungOnly(q)) {
    const ct = toChosung(title);
    if (ct.startsWith(q)) return 45 + boost;
    if (ct.includes(q)) return 35 + boost;
    if (keys.some((k) => toChosung(k).includes(q))) return 25 + boost;
    return 0;
  }

  let best = 0;
  if (title === q) best = 100;
  else if (startsWithWord(title, q)) best = 85;
  else if (includesWord(title, q)) best = 70;
  // 검색어가 제목을 통째로 품은 경우 ("타이틀매치 미션 영상 보기")
  if (best < 75 && title.length >= 3 && includesWord(q, title)) best = 75;
  if (best < 90 && keys.some((k) => k === q)) best = Math.max(best, 90);
  if (best < 65 && keys.some((k) => includesWord(k, q))) best = Math.max(best, 62);
  // 검색어가 관련어를 품은 경우 ("타이틀매치미션" ⊃ "타이틀매치") — 흔한 말·숫자만인 말은 빼고
  if (best < 60 && keys.some((k) => k.length >= 2 && !GENERIC.has(k) && !/^\d+$/.test(k) && includesWord(q, k))) {
    best = Math.max(best, 55);
  }
  if (best < 30 && includesWord(sub, q)) best = 30;

  // 여러 낱말 — 낱말마다 어딘가에 있어야 한다 ("잽 영상", "레벨 10 미션")
  const tokens = queryTokens(query);
  if (best === 0 && tokens.length > 1) {
    const hay = [title, sub, ...keys];
    if (tokens.every((t) => hay.some((h) => includesWord(h, t)))) best = 40;
  }
  return best > 0 ? best + boost : 0;
}

export interface SearchHit {
  entry: SearchEntry;
  score: number;
}

/** 맞는 것만 점수순(같으면 원래 순서). 그룹마다 최대 limit 개 */
export function searchEntries(entries: readonly SearchEntry[], query: string, limitPerGroup = 8): SearchHit[] {
  if (!normalize(query)) return [];
  const hits = entries
    .map((entry, i) => ({ entry, score: scoreEntry(entry, query), i }))
    .filter((h) => h.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i);
  const perGroup: Record<SearchGroup, number> = { feature: 0, video: 0, lesson: 0 };
  const out: SearchHit[] = [];
  for (const h of hits) {
    if (perGroup[h.entry.group] >= limitPerGroup) continue;
    perGroup[h.entry.group] += 1;
    out.push({ entry: h.entry, score: h.score });
  }
  return out;
}

/** 결과를 화면 묶음으로 — 가장 잘 맞는 묶음이 위로 */
export function groupHits(hits: readonly SearchHit[]): { group: SearchGroup; hits: SearchHit[] }[] {
  const order: SearchGroup[] = [];
  const map = new Map<SearchGroup, SearchHit[]>();
  for (const h of hits) {
    if (!map.has(h.entry.group)) {
      map.set(h.entry.group, []);
      order.push(h.entry.group);
    }
    map.get(h.entry.group)!.push(h);
  }
  return order.map((group) => ({ group, hits: map.get(group)! }));
}

export const GROUP_LABEL: Record<SearchGroup, string> = {
  feature: "바로가기",
  video: "영상",
  lesson: "수업",
};

// ── 누가 볼 수 있나 ────────────────────────────────────────

export interface SearchViewer {
  staff: boolean;
  diet: boolean;
  /** 메시지를 쓸 수 없는 계정이면 false */
  dm: boolean;
  /** 우리 지점 153 마켓이 켜져 있다 — 안 넘기면 꺼진 것으로 */
  market?: boolean;
  /** 전체관리자(super_admin) — 안 넘기면 아닌 것으로 */
  superAdmin?: boolean;
  /** 👦 키즈 화면 — 숨긴 칸(kidsHidesMenu)은 빼고 */
  kids?: boolean;
  /** 성인 회원 — 게임 칸(adultHidesMenu)은 빼고 */
  adult?: boolean;
}

export const visibleFor = (e: SearchEntry, v: SearchViewer): boolean =>
  // 👦 키즈 화면 — 전체 메뉴에서 숨긴 주소는 검색에도 안 나온다 (문서 89 · 2026-12-15 검수)
  !(v.kids && e.action.kind === "route" && kidsHidesMenu(e.action.to)) &&
  !(v.adult && e.action.kind === "route" && adultHidesMenu(e.action.to)) &&
  (!e.staffOnly || v.staff) &&
  (!e.superAdminOnly || v.superAdmin === true) &&
  (e.requires !== "diet" || v.diet) &&
  (e.requires !== "dm" || v.dm) &&
  (e.requires !== "market" || v.market === true);

// ── 앱 기능 바로가기 ────────────────────────────────────────
// 회원이 실제로 칠 만한 말을 keywords 에 넣는다. 경로는 App.tsx 라우트와 같아야 한다.

const f = (
  id: string,
  title: string,
  subtitle: string,
  glyph: MenuGlyphName,
  action: SearchAction,
  keywords: string[],
  extra: Partial<SearchEntry> = {},
): SearchEntry => ({ id: `f:${id}`, group: "feature", title, subtitle, glyph, action, keywords, ...extra });

const go = (to: string): SearchAction => ({ kind: "route", to });

export const FEATURES: readonly SearchEntry[] = [
  // 훈련 · 레벨
  // 타이틀매치 메뉴(/title-match) — 네 리그 Lv.10 심사 동작 영상 모음 (2026-10-01)
  f("title-match", "타이틀매치", "레벨 10·20·30·40 심사 동작 영상 모음", "titlematch", go("/title-match"),
    ["타이틀매치", "타이틀 매치", "타이틀매치 미션", "타이틀미션", "타이틀매치 영상", "타이틀 영상", "미션 영상", "심사", "심사 동작", "심사 영상",
      "승급 심사", "레벨10", "레벨 10", "레벨20", "레벨 20", "레벨30", "레벨 30", "레벨40", "레벨 40", "관문", "마지막 관문", "보스",
      "화이트 타이틀매치", "블루 타이틀매치", "레드 타이틀매치", "블랙 타이틀매치"], { boost: 6 }),
  f("practice", "내 레벨 연습하기", "이번 레벨 동작과 영상", "glove", go("/missions?open=practice"),
    ["연습", "레벨 연습", "레벨 영상", "동작", "복습", "집에서", "따라하기"], { boost: 3 }),
  f("course", "오늘의 코스", "훈련 탭 — 출석·영상·연습 1·2·3", "glove", go("/missions"),
    ["훈련", "오늘 할 일", "코스", "오삼 코치", "출석 확인", "오늘 운동"], { boost: 2 }),
  f("scheduler", "스케줄러 · 운동 달력", "출석 도장 · 운동 약속 · 나만의 체크 · 153 일정", "calendar", go("/scheduler"),
    ["스케줄러", "스케줄", "운동 달력", "달력", "캘린더", "운동 약속", "약속", "나만의 체크", "체크리스트", "일정", "출석 달력"], { boost: 3 }),
  f("my-style", "성향 검사", "나의 153 성향 · 마음 지도 — 나에게 맞는 지도법", "style", go("/my-style"),
    ["성향", "성향 검사", "성향검사", "성격", "성격 검사", "MBTI", "엠비티아이", "64유형", "마음 지도", "애착", "에니어그램", "나의 153 성향"], { boost: 3 }),
  f("lesson", "수업 매뉴얼 · 오늘 수업", "레벨마다 1·2·3일차 수업 순서", "clipboard", go("/routines"),
    ["수업", "레슨", "일차", "오늘 수업", "수업 루틴", "커리큘럼", "매뉴얼", "수업 내용", "라운드"], { boost: 3 }),
  // 로드맵 = 랭크업(/rank-up) — 2026-10-30 대표님 "로드맵 검색해도 안 나와" → 이름·관련어에 '로드맵'
  f("rankup", "로드맵 · 레벨업 기준", "40단계 길 · 리그별 레벨업 기준 · 단증 도전", "roadmap", go("/rank-up"),
    ["로드맵", "랭크업 로드맵", "40단계", "40레벨", "레벨 지도", "내 위치", "가치맵", "단증 도전", "레벨업", "승급", "랭크업",
      "리그", "화이트", "블루", "레드", "블랙", "출석 3번", "레벨 올리기", "등급"], { boost: 4 }),
  f("rankup-guide", "타이틀매치 · 직행권 안내", "심사 기준과 관문 직행권 한 장 정리", "medal", { kind: "href", href: "/rankup" },
    ["타이틀매치", "직행권", "관문 직행권", "패스트트랙", "심사 기준", "타이틀매치 미션", "승급 안내"]),
  // 붕대 감기 (/handwrap) — 실제 영상(전체 · 단계별) · 12단계 설명서(코팅 설명서와 같은 순서 · 그림 애니메이션) · 완성 확인 · 집 연습 미션
  //   (2026-10-13, 2026-10-17 그림 단계 지움, 2026-10-20 대표님 영상, 2026-10-27 9단계 설명서, 2026-10-30 12단계 그림 애니메이션, 2026-11-12 실제 영상 되살림)
  f("handwrap", "붕대 감기", "영상 · 12단계 설명서 · 집 연습 미션", "handwrap", go("/handwrap"),
    ["붕대", "붕대 감기", "붕대 감는 법", "붕대 감는 방법", "핸드랩", "핸드 랩", "랩 감기", "밴디지", "손 붕대", "집 연습", "붕대 미션", "붕대 영상", "붕대 사진", "붕대 설명서", "붕대 12단계", "붕대 애니메이션", "붕대 따라 하기"], { boost: 2 }),
  // 영상으로 배우기 — 훈련 탭 세 칸의 ③ (153 콘텐츠 카드 · 2026-11-13 메뉴 '훈련 라이브러리'를 여기로 옮김)
  f("training-library", "영상으로 배우기 · 동작 카드", "동작 영상 · 설명 듣기 · 포인트", "books", go("/missions?learn=1"),
    ["라이브러리", "훈련 라이브러리", "운동 설명", "드릴", "동작 영상", "동작 그림", "운동법", "설명 듣기", "워밍업 영상",
      "스텝 영상", "카드", "동작 카드", "영상으로 배우기"]),
  // 실전 기술 (2026-12-24) — 관장님 시합 · 스파링 기술 영상 · 모음집 PDF
  f("real-tech", "실전 기술", "시합 · 스파링에서 쓴 기술 영상 · PDF 모음집", "glove", go("/missions?learn=1&shelf=real"),
    ["실전 기술", "실전기술", "기술 분석", "스파링 기술", "세계챔피언", "올림픽 메달리스트", "모음집", "기술 모음집", "PDF", "페이크", "카운터", "바디", "백스텝", "로프", "클린치"], { boost: 3 }),
  // 복싱 타이머 (2026-11-22) — 자율 운동용 라운드 타이머 · 큰 공 소리
  f("boxing-timer", "복싱 타이머", "라운드 · 쉬는 시간을 큰 공 소리로", "bell", go("/missions?timer=1"),
    ["타이머", "복싱 타이머", "라운드 타이머", "인터벌", "인터벌 타이머", "공 소리", "벨", "자율 운동", "라운드", "쉬는 시간", "스톱워치", "3분"], { boost: 2 }),
  // 콤보 구령 (2026-12-31 · 문서 110) — 코치 목소리가 콤보를 부르면 듣고 친다
  f("combo-call", "콤보 구령", "코치 목소리가 연타 · 샌드백 · 섀도 콤보를 불러요", "glove", go("/missions?timer=combo"),
    ["콤보", "콤보 구령", "구령", "연타", "연타 연습", "연타 1번", "연타 2번", "연타 3번", "연타 4번", "연타 5번", "샌드백", "샌드백 콤보", "섀도", "섀도복싱", "섀도우", "쉐도우", "쉐도우 복싱",
      "쉐도", "혼자 연습", "혼자 운동", "이어폰", "코치 목소리", "더킹 연습", "피하기 연습", "내 콤보", "레벨 10 미션", "레벨 20 미션"], { boost: 2 }),
  // 내 수업 (2026-11-14 영상으로 배우기 2단계) — 카드를 담아 짠 나만의 수업 · 재생 · 코치님께 보여드리기
  f("my-class", "내 수업", "카드를 담아 나만의 수업 · 이어서 재생", "books", go("/missions?learn=1&shelf=mine"),
    ["내 수업", "나만의 수업", "수업 짜기", "커스텀 수업", "담기", "담은 카드", "내가 짠 수업", "루틴", "운동 루틴", "혼자 운동", "집에서 운동"]),
  // 코치진 — 카드 보기 · 고치기 · 영상 넣기 (고치기는 대표님 · 운영진)
  f("training-library-edit", "훈련 라이브러리 · 카드 고치기", "153 콘텐츠 카드 · 영상 넣기", "books", go("/training-library"),
    ["훈련 라이브러리", "카드 고치기", "카드 영상", "코치용 영상"], { staffOnly: true }),
  f("library", "153플레이", "레벨 미션 영상 모음", "play", go("/library"),
    ["영상", "동영상", "유튜브", "153 플레이", "레벨 영상", "미션 영상"]),
  f("minigame", "복싱 트레이닝", "반응 속도 게임", "glove", go("/minigame"),
    ["게임", "미니게임", "반응속도", "트레이닝 게임"]),
  // 금고 탈출 (2026-12-14) — 키즈 수업 체력훈련 방탈출 · 문서 89
  f("kids-vault", "금고 탈출", "키즈 체력훈련 방탈출 · 틀리면 벌칙 운동", "vault", go("/kids/vault"),
    ["금고", "방탈출", "키즈", "아이", "어린이", "체력훈련", "자물쇠", "비밀번호", "벌칙"]),

  // 이벤트 · 커뮤니티
  f("challenge", "153 챌린지 · 왕좌", "출석왕·앱활동왕·닉네임왕 등 6개 왕좌", "crown", go("/myboxer/quest"),
    ["챌린지", "왕좌", "킹", "출석왕", "앱활동왕", "앱 활동왕", "닉네임왕", "닉네임 좋아요왕", "버피", "버피왕", "체력왕", "순위", "1위"], { boost: 2 }),
  f("launch-event", "런칭 이벤트", "왕좌마다 1위 50,000 마일리지", "crown", go("/myboxer/quest"),
    ["이벤트", "런칭", "런칭 이벤트", "1위 선물", "선물", "상품", "5만 마일리지"], { boost: 3 }),
  f("heart", "하트 보내기", "같은 지점 회원 닉네임에 하트", "crown", go("/myboxer/quest"),
    ["하트", "좋아요", "닉네임 좋아요", "응원", "하트 보내기"]),
  f("community", "153 커뮤니티", "오늘 운동 한 줄 · 153 · 복싱파트너", "chat", go("/myboxer/community"),
    ["커뮤니티", "일기", "챔피언 일기", "한 줄", "153", "피드", "코너맨", "짝꿍", "복싱파트너", "파트너", "장비 나눔", "게시판"]),
  f("notifications", "알림", "공지 · 출석 · 수업 소식 모아 보기", "bell", go("/notifications"),
    ["알림", "알림함", "공지", "소식", "새 소식", "알람", "푸시", "휴대폰 알림"], { boost: 2 }),
  // 153OS 앱 통로 (2026-11-02) — 공지사항 · 우리 지점(소개 · 코치 · 후기) · 1:1 문의. 글은 일일경영리포트(153OS)에서 쓴다
  f("notices", "공지사항", "지점 소식 · 휴관 안내 · 이벤트", "bell", go("/notices"),
    ["공지사항", "공지", "공지글", "휴관", "휴무", "쉬는 날", "이벤트 안내", "지점 소식", "안내문", "운영 안내"], { boost: 3 }),
  // 앱 업데이트 내역 (2026-11-15 선릉역점 봄 회원 제안) — 공지사항 「앱 업데이트」 칸 · 글은 src/data/appUpdates.ts
  f("app-updates", "앱 업데이트 내역", "새로 생긴 기능 · 고친 것 — 공지사항 「앱 업데이트」", "bell", go("/notices?tab=updates"),
    ["앱 업데이트", "업데이트", "업데이트 내역", "새 기능", "새로운 기능", "바뀐 것", "변경 사항", "패치 노트", "릴리즈", "새 버전", "개선 사항"], { boost: 2 }),
  f("branch", "우리 지점", "주소 · 전화 · 운영시간 · 지점 소개", "glove", go("/branch"),
    ["우리 지점", "지점 소개", "주소", "위치", "오시는 길", "길찾기", "지도", "전화번호", "지점 전화", "운영시간", "영업시간", "몇 시", "주차", "가격 안내", "체육관 정보"], { boost: 2 }),
  f("coaches", "코치 소개", "우리 지점 코치님 경력 · 자격", "glove", go("/branch?tab=coaches"),
    ["코치", "코치님", "코치 소개", "트레이너", "선생님", "관장님", "코치 경력"]),
  f("reviews", "회원 후기", "후기 보기 · 후기 쓰기", "medal", go("/branch?tab=reviews"),
    ["후기", "리뷰", "별점", "후기 쓰기", "리뷰 쓰기", "후기 남기기"]),
  f("inquiries", "1:1 문의", "이용권 · 수업 · 시설 · 환불 — 지점 운영진에게", "dm", go("/inquiries"),
    ["문의", "1:1 문의", "일대일 문의", "질문", "상담", "고객센터", "환불 문의", "양도 문의", "운영진에게", "물어보기", "궁금한 점"], { boost: 3 }),
  f("messages", "메시지", "회원·코치님과 1:1 대화", "dm", go("/messages"),
    ["메시지", "dm", "디엠", "쪽지", "대화", "채팅", "코치님께 연락", "문의"], { requires: "dm" }),
  f("ranking", "랭킹 · 명예의 전당", "지점 순위", "medal", go("/halloffame"),
    ["랭킹", "순위", "등수", "명예의 전당", "명예의전당"]),
  f("records153", "153 레코드", "153복싱짐의 최초 기록", "medal", go("/halloffame?tab=records"),
    ["153 레코드", "레코드", "최초", "기록", "신기록", "최초 가입자"]),
  // 153 PB (Personal Best · 내 최고 기록) — 코치가 재는 153 체력 평가 내 기록·순위 (2026-10-15 '153 TEST' → 2026-10-18 이름 바꿈)
  f("test153", "153 PB", "Personal Best · 내 최고 기록 — 153 체력 평가 · 다음 목표 · 순위", "medal", go("/halloffame?tab=test153"),
    ["153 PB", "153pb", "PB", "Personal Best", "내 최고 기록", "개인 최고 기록", "153 TEST", "153테스트", "체력테스트",
      "체력 테스트", "체력 평가", "셀트런", "하이록스", "기록 측정"]),

  // 내 정보 · 혜택
  f("myboxer", "MY복서 · 내 라이센스", "내 레벨 카드 · 오늘의 할 일", "myboxer", go("/myboxer"),
    ["라이센스", "내 카드", "내 레벨", "마이복서", "my복서", "오늘의 할 일"], { boost: 1 }),
  f("mileage", "마일리지", "출석 +300 · 레벨업 +300 · 타이틀매치 +2,500", "myboxer", go("/myboxer"),
    ["마일리지", "포인트", "적립", "현금", "마일리지 확인", "내 마일리지"], { boost: 3 }),
  f("membership", "수강권", "결제 · 양도 · 환불 · 홀딩 · 남은 기간", "membership", go("/membership"),
    ["수강권", "이용권", "회원권", "기간", "만료", "남은 기간", "남은 횟수", "pt", "결제", "수강권 결제", "양도", "환불", "홀딩", "일시정지", "정지", "연장 신청"], { boost: 2 }),
  // 153 마켓 (2026-11-17) — 복싱 용품 회원가 · 주문 → 데스크 결제 → 체육관 수령. 우리 지점 마켓이 켜져 있을 때만
  f("market", "153 마켓", "복싱 용품 회원가 · 주문하고 체육관에서 받기", "market", go("/market"),
    ["마켓", "153 마켓", "용품", "복싱 용품", "쇼핑", "글러브", "글러브 사기", "핸드랩", "복싱화", "헤드기어", "마우스피스", "미트",
      "최저가", "회원가", "구매", "주문", "용품 사기"], { requires: "market", boost: 3 }),
  f("market-orders", "마켓 내 주문", "주문한 용품 · 결제 · 도착", "market", go("/market?orders=1"),
    ["내 주문", "주문 내역", "주문 확인", "용품 주문", "도착", "주문 취소"], { requires: "market" }),
  // 코치진 — 주문함(결제 확인 · 발주 · 전달) · 상품
  f("market-admin", "마켓 주문함", "결제 확인 · 발주 · 전달 · 상품", "market", go("/manager?tab=market"),
    ["마켓 주문함", "용품 주문함", "발주", "상품 관리", "마켓 관리"], { staffOnly: true, requires: "market" }),
  f("membership-plans", "멤버십 상품", "재등록 · 연장", "idcard", go("/membership-plans"),
    ["멤버십", "재등록", "연장", "가격", "상품"]),
  f("rewards", "리워드", "젬과 보상", "medal", go("/rewards"),
    ["리워드", "젬", "보석", "보상", "상점"]),
  f("character", "캐릭터 꾸미기", "내 복서 캐릭터", "avatar", go("/character-studio"),
    ["캐릭터", "아바타", "꾸미기", "옷", "스타일"]),
  f("mindset", "153마인드셋", "눈 감고 듣는 시각화 · 박스 호흡 · 153 PB 리허설", "mind", go("/myboxer/visualization"),
    ["마인드셋", "마인드", "명상", "스토리", "이미지 트레이닝", "시각화", "박스 호흡", "호흡", "원투 리허설", "스파링 전"]),
  f("cert", "단증혜택", "단증과 혜택 안내", "medal", go("/cert-benefits"),
    ["단증", "협회", "자격증", "단증 혜택"]),
  f("diet", "153다이어트", "식단 · 체중 관리", "bowl", go("/diet"),
    ["다이어트", "식단", "체중", "감량", "몸무게"], { requires: "diet" }),
  f("mypage", "내 정보", "프로필 · 지점 · 연락처 · 출석 기록", "idcard", go("/mypage"),
    ["내 정보", "프로필", "전화번호", "지점", "사진", "마이페이지", "출석 축하"]),
  // 내 출석 기록 전체 — 월별 · 요일별 그래프 · 날짜별 목록 (2026-10-21)
  f("my-attendance", "내 출석 기록", "총 출석 · 월별 · 요일별 · 날짜별 출석", "clipboard", go("/mypage/attendance"),
    ["출석 기록", "출석 횟수", "출석 수", "총 출석", "이번 달 출석", "지난달 출석", "출석 날짜", "언제 왔는지", "출석 그래프", "이룬 것", "잽 몇 번", "운동 칼로리", "신체 정보", "키 몸무게", "운동한 시간", "운동 시간"]),

  // 마음 능력치 — 자신감 · 힘(활력) · 운동 습관, 4주마다 2분 체크 (2026-11-14)
  f("mind-stats", "마음 능력치", "자신감 · 힘(활력) · 운동 습관 — 검증된 검사로 4주마다", "mind", go("/mypage/attendance?mind=1"),
    ["마음 능력치", "마음 체크", "마음 점수", "자신감", "자존감", "자존감 검사", "활력", "운동 습관", "정신적인 향상", "멘탈", "66일 습관", "심리 검사"]),

  // 설정 · 계정
  // 2026-11-28: 내정보에서 바로 여는 창으로 (/mypage?nick=1 — 앱 카드 · 체육관 TV 이름)
  f("nickname", "닉네임 바꾸기", "앱 카드 · 체육관 TV에 보이는 이름", "gear", go("/mypage?nick=1"),
    ["닉네임", "별명", "이름 숨기기", "실명", "닉네임 변경", "이름 바꾸기", "이름 변경", "카드 이름", "TV 이름", "사이니지 이름"], { boost: 2 }),
  f("credentials", "아이디 · 비밀번호 바꾸기", "처음 받은 계정 정보를 내 것으로", "gear", { kind: "credentials" },
    ["비밀번호", "비번", "아이디", "계정", "로그인 정보", "비밀번호 변경", "아이디 변경"]),
  f("passkey", "지문 · 얼굴 로그인", "다음부터 지문이나 얼굴로 바로 로그인", "gear", go("/settings"),
    ["지문", "얼굴 로그인", "패스키", "간편 로그인", "생체 인증"]),
  f("theme", "밝은 화면 · 어두운 화면", "화면 테마 바꾸기", "gear", go("/settings"),
    ["다크모드", "다크 모드", "테마", "밝게", "어둡게", "화면 색"]),
  f("settings", "설정", "알림 · 계정 · 화면", "gear", go("/settings"),
    ["설정", "환경설정", "알림"]),
  // 설정 맨 위 '마이복서153 공유하기' 카드 (2026-11-12)
  f("share-app", "마이복서153 공유하기", "카톡 · 문자 · QR로 앱 링크 보내기", "gear", go("/settings"),
    ["공유", "앱 공유", "공유하기", "앱 링크", "링크 보내기", "카톡 공유", "친구 초대", "친구에게", "앱 추천", "추천하기", "앱 주소", "앱 설치", "설치 링크", "다운로드", "qr 공유"]),
  f("attendance", "출석 방법", "입구 얼굴 인식이면 자동 출석 — 훈련 탭에서 확인", "glove", go("/missions"),
    ["출석", "출석 방법", "얼굴 인식", "체크인", "qr", "출석 체크"], { boost: 1 }),
  f("guide", "가이드 · 사용법", "처음 쓰는 분을 위한 안내", "compass", go("/guide"),
    ["가이드", "사용법", "도움말", "처음", "안내", "설명서"]),
  f("faq", "자주 묻는 질문", "궁금한 점 모음", "compass", go("/guide/faq"),
    ["faq", "질문", "자주 묻는", "문의", "궁금"]),
  f("safety", "안전 수칙", "부상 없이 운동하기", "compass", go("/guide/safety"),
    ["안전", "부상", "통증", "다쳤", "주의"]),
  f("about", "153이란?", "153복싱짐 이야기", "fish", go("/about/153"),
    ["153", "소개", "153 뜻", "브랜드"]),

  // 지도진 전용
  f("coach", "코치 화면", "회원 승인 · 심사 · 오늘 출석", "clipboard", go("/coach"),
    ["코치", "코치 화면", "회원 관리", "승인", "레벨 승인", "심사 승인"], { staffOnly: true }),
  f("manager", "관리자 화면", "지점 관리", "gear", go("/manager"),
    ["관리자", "관리", "지점 관리", "매니저"], { staffOnly: true }),
  f("live-board", "라이브보드 · TV", "지점 TV 화면 고르기", "play", go("/manager/live-board"),
    ["tv", "티비", "사이니지", "라이브보드", "전광판"], { staffOnly: true }),
  // 전체관리자 「키오스크 키」 칸 — 대표님 계정에서만 찾힌다 (2026-11-30 대표님 「여기서도 검색 가능하게 해줘 내아이디로 했을때」)
  f("kiosk-keys", "키오스크 키 · 얼굴 출석", "전체 관리 — 지점별 키 보기 · 복사 · 새로 발급", "idcard", go("/admin?tab=kiosk_keys"),
    ["키오스크", "키오스크 키", "얼굴 출석", "얼굴 인식", "안면 인식", "패드", "태블릿", "출석 키", "키 발급", "키 확인", "kiosk"],
    { staffOnly: true, superAdminOnly: true }),
  // 관리자 대시보드 「앱 현황」 칸(예전 「앱 결제」) — 앱 결제 · 홀딩 · 환불 신청 → 승인 → 브로제이 반영까지 · 그 자리에서 승인
  //   (2026-12-02 「결제한 회원정보와 언제 결제했는지 … 관리자가」 → 2026-12-16 「브로제이까지 완료된 사람들 … 대시보드 … 승인도」)
  f("app-pays", "앱 현황 · 결제 · 홀딩 · 환불 신청", "전체 관리 — 누가 무엇을 했고 브로제이까지 됐는지 · 승인", "ledger", go("/admin?tab=app_pays"),
    ["앱 현황", "앱 결제", "결제 내역", "결제한 회원", "결제 회원", "결제 기록", "앱 매출", "카드 결제", "결제 확인", "결제선생",
      "홀딩 현황", "홀딩한 회원", "환불 신청", "양도 신청", "신청 승인", "브로제이 반영", "브로제이 완료", "대시보드"],
    { staffOnly: true, superAdminOnly: true }),
  // 옛 「루틴 만들기」는 접음(2026-11-14) — 코치님 내 수업 = 전략 회의 「153 콘텐츠 카드」의 내 수업 칸 · 회원님이 보여 준 수업
  f("routine-builder", "내 수업 · 회원님이 보여준 수업", "153 콘텐츠 카드로 짠 수업 · 코치 한마디", "clipboard", go("/office?tab=strategy&s=video&shelf=mine"),
    ["루틴 만들기", "루틴 빌더", "수업 만들기", "내 수업", "회원 수업", "보여준 수업", "한마디"], { staffOnly: true }),
  // 153운영본부 「일정」 탭 (2026-11-02 대표님 "팀원들 스스로 스케줄 관리 · 내가 팀원들의 스케줄을 한눈에")
  f("team-plan", "팀 일정 · 내 일정", "153운영본부 — 코치님 스케줄", "clipboard", go("/office?tab=plan"),
    ["일정", "스케줄", "팀 일정", "내 일정", "코치 일정", "코치 스케줄", "직원 일정", "153운영본부", "운영본부"], { staffOnly: true }),
  // 153운영본부 「근무」 탭 — 근무 시간 · 계약서 (2026-11-03 대표님 "코치님들 계약서 작성 기능")
  f("work-contract", "근무 · 계약서", "153운영본부 — 근무 시간 · 근로계약서 서명", "clipboard", go("/office?tab=work"),
    ["근무", "근무 시간", "계약서", "근로계약서", "위탁 계약서", "업무위탁", "서명", "시급", "대타", "연장 근무"], { staffOnly: true }),
];

/** 처음 들어왔을 때 보여 줄 추천 검색어 */
export const SUGGESTED_QUERIES: readonly string[] = [
  "타이틀매치 미션",
  "오늘 수업",
  "마일리지",
  "런칭 이벤트",
  "닉네임",
  "비밀번호",
  "레벨업 기준",
  "출석",
];

// ── 영상 · 수업 → 검색 항목 ────────────────────────────────

export interface VideoSource {
  id: string;
  title: string;
  description?: string | null;
  keyPoints: string[];
  videoUrl: string;
  thumb?: string | null;
  category?: string | null;
  rank?: string | null;
  level?: number | null;
  /** 대표 영상을 포함한 모든 버전 (실사 · 애니메이션) */
  variants?: ReadonlyArray<{ label: string; url: string }>;
}

const RANK_KO: Record<string, string> = { white: "화이트", blue: "블루", red: "레드", black: "블랙" };

/** "[복싱/잽] 4스텝 잽ㅣ설명" → { tag, name, sub } (useLevelVideos 의 parseVideoTitle 과 같은 규칙) */
export const splitVideoTitle = (raw: string) => {
  const tagMatch = raw.match(/^\[[^/\]]*\/?([^\]]*)\]\s*/);
  const tag = tagMatch ? tagMatch[1].trim() : "";
  const rest = raw.replace(/^\[[^\]]*\]\s*/, "");
  const [name, ...subParts] = rest.split("ㅣ");
  return { tag, name: name.trim(), sub: subParts.join("ㅣ").trim() };
};

export function videoEntry(v: VideoSource): SearchEntry {
  const { tag, name, sub } = splitVideoTitle(v.title);
  const isTitle = v.level === 10 && v.category !== "warmup";
  const isWarmup = v.category === "warmup";
  const rankKo = v.rank ? RANK_KO[v.rank] ?? v.rank : "";
  const where = isWarmup ? "워밍업 영상" : rankKo && v.level ? `${rankKo} L${toGlobalLevel(v.rank, v.level)}` : "153 영상";
  // 화면은 누적 레벨(블루 L3 → L13) — 보이는 숫자로 찾아도 나오게 누적 레벨 검색어도 넣는다
  const gLevel = v.level ? toGlobalLevel(v.rank, v.level) : 0;
  const versions = v.variants && v.variants.length > 1 ? v.variants : null;
  // 대표 말고 다른 버전 이름 — "애니메이션"으로 찾아도 이 동작이 나온다
  const extraLabels = versions ? versions.slice(1).map((x) => x.label) : [];
  const keywords = [
    tag, sub, v.description ?? "", ...v.keyPoints, ...extraLabels,
    rankKo, v.level ? `레벨${v.level}` : "", v.level ? `레벨 ${v.level}` : "",
    gLevel && gLevel !== v.level ? `레벨${gLevel}` : "", gLevel && gLevel !== v.level ? `레벨 ${gLevel}` : "",
    "영상", "동영상",
    ...(isTitle ? ["타이틀매치", "타이틀 매치", "타이틀매치 미션", "타이틀미션", "미션", "심사", "심사 동작", "승급 심사", "관문"] : []),
    ...(isWarmup ? ["워밍업", "몸풀기", "준비운동", "줄넘기"] : ["레벨 미션", "미션 영상"]),
  ].filter(Boolean) as string[];
  return {
    id: `v:${v.id}`,
    group: "video",
    title: name || v.title,
    subtitle: [where, isTitle ? "타이틀매치" : "", tag].filter(Boolean).join(" · "),
    keywords,
    thumb: v.thumb ?? null,
    badge: isTitle ? "타이틀매치" : undefined,
    action: versions
      ? { kind: "video", url: v.videoUrl, title: v.title, variants: versions }
      : { kind: "video", url: v.videoUrl, title: v.title },
    // 타이틀매치 영상은 같은 점수면 위로
    boost: isTitle ? 8 : 0,
  };
}

export interface LessonSource {
  dayNo: number;
  level: number;
  title: string;
  goal: string;
  stepNames: string[];
  levelLabel: string;
}

export function lessonEntry(d: LessonSource): SearchEntry {
  return {
    id: `l:${d.dayNo}`,
    group: "lesson",
    title: `${d.dayNo}일차 · ${d.title}`,
    subtitle: `${d.levelLabel}${d.goal ? ` · ${d.goal}` : ""}`,
    keywords: [`${d.dayNo}일차`, `${d.dayNo}일`, `레벨${d.level}`, `레벨 ${d.level}`, "수업", "레슨", "일차", ...d.stepNames],
    action: { kind: "route", to: `/routines?day=${d.dayNo}` },
  };
}

// ── 최근 검색 (이 기기에만) ─────────────────────────────────

const RECENT_KEY = "153search:recent";
const RECENT_MAX = 8;

export function loadRecent(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string").slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

export function pushRecent(q: string): string[] {
  const t = q.trim().slice(0, 40);
  if (!t) return loadRecent();
  const next = [t, ...loadRecent().filter((x) => normalize(x) !== normalize(t))].slice(0, RECENT_MAX);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* 저장이 막힌 브라우저 — 무시 */
  }
  return next;
}

export function clearRecent(): void {
  try {
    localStorage.removeItem(RECENT_KEY);
  } catch {
    /* 무시 */
  }
}

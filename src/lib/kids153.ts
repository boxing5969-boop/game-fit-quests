/**
 * 👦 마이복서153 키즈 — 같은 앱 안의 「키즈 모드」 (2026-12-14 대표님 「마이복서 153 키즈복싱 전용 앱 · 새로 만드는 게 아니라
 * 기존 마이복서 153의 키즈복싱 버전 · 키즈복싱에 최적화」 · 문서 89).
 *
 * 누가: 생년월일로 만 13세 이하 회원(지도진 · 보호자 계정 빼고). 같은 로그인 · 레벨 · 캐릭터 · 출석 · 보호자 연결을 그대로 쓴다.
 * 무엇이 달라지나(1차 · DB 변경 없음):
 *   · 홈 — 내 카드 바로 아래 「오늘의 미션 스티커」(출석 · 금고 탈출 · 엄마 아빠에게 보여 주기) + 큰 타일 9개
 *   · 숨김 — 다이어트 · 마켓 · 메시지 · 커뮤니티 · 마인드셋 · 리뷰 미션 · 링 영상 · 설문 · 결제 칸(보호자 계정이 결제)
 *   · 설정 「키즈 화면」 스위치 — 아이가 끌 수 있다(이 기기에 저장)
 *   · 운영진 미리 보기 — 주소 끝에 ?kids=1 (이번 창만) · ?kids=0 끄기
 */

export const KIDS_MAX_AGE = 13;
export type KidsPref = "on" | "off";

/** 만 나이(한국 시간) — "YYYY-MM-DD" · "YYYYMMDD" · 이상한 값은 null */
export function kidsAgeOf(birth: string | null | undefined, now: number = Date.now()): number | null {
  const raw = (birth ?? "").trim();
  const m = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(raw);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1920 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const today = new Date(now + 9 * 3_600_000); // KST 날짜
  const ty = today.getUTCFullYear();
  const tm = today.getUTCMonth() + 1;
  const td = today.getUTCDate();
  let age = ty - y;
  if (tm < mo || (tm === mo && td < d)) age -= 1;
  return age >= 0 && age < 120 ? age : null;
}

export interface KidsInput {
  age: number | null;
  staff: boolean;
  guardianOnly: boolean;
  /** 설정 스위치(이 기기) */
  pref: KidsPref | null;
  /** 주소 ?kids=1 · 0 (이번 창) */
  force: KidsPref | null;
  /** 운영진 「키즈 화면으로 보기」(설정 › 관리자 · 이 기기) — 내 계정에서 아이 회원 홈을 본다 (2026-12-15) */
  preview?: boolean;
}

/** 아이 나이인가(설정 스위치를 보여 줄지) */
export const kidsEligible = (i: Pick<KidsInput, "age" | "staff" | "guardianOnly">) =>
  !i.staff && !i.guardianOnly && i.age != null && i.age <= KIDS_MAX_AGE;

export function kidsModeOn(i: KidsInput): boolean {
  if (i.force) return i.force === "on";
  if (i.preview) return true;
  if (i.guardianOnly) return false;
  if (!kidsEligible(i)) return false;
  return i.pref !== "off";
}

// ── 이 기기 저장 ─────────────────────────────────────────
const PREF_KEY = (uid: string) => `153kids:pref:${uid}`;
const PREVIEW_KEY = (uid: string) => `153kids:preview:${uid}`;
const FORCE_KEY = "153kids:force";

/** 운영진 「키즈 화면으로 보기」 — 이 기기 · 이 계정만 (회원으로 보기처럼) */
export function readKidsPreview(uid: string | null | undefined): boolean {
  if (!uid) return false;
  try {
    return window.localStorage.getItem(PREVIEW_KEY(uid)) === "on";
  } catch {
    return false;
  }
}
export function saveKidsPreview(uid: string, on: boolean): void {
  try {
    if (on) window.localStorage.setItem(PREVIEW_KEY(uid), "on");
    else window.localStorage.removeItem(PREVIEW_KEY(uid));
  } catch {
    /* 저장이 막힌 기기 — 이번 화면만 */
  }
}

export function readKidsPref(uid: string | null | undefined): KidsPref | null {
  if (!uid) return null;
  try {
    const v = window.localStorage.getItem(PREF_KEY(uid));
    return v === "on" || v === "off" ? v : null;
  } catch {
    return null;
  }
}
export function saveKidsPref(uid: string, pref: KidsPref | null): void {
  try {
    if (pref) window.localStorage.setItem(PREF_KEY(uid), pref);
    else window.localStorage.removeItem(PREF_KEY(uid));
  } catch {
    /* 저장이 막힌 기기 — 이번 화면만 */
  }
}

/** 주소의 ?kids=1 · ?kids=0 을 이번 창에 기억(다른 화면으로 가도 유지) */
export function captureKidsForce(search: string): KidsPref | null {
  const v = new URLSearchParams(search).get("kids");
  try {
    if (v === "1") window.sessionStorage.setItem(FORCE_KEY, "on");
    else if (v === "0") window.sessionStorage.setItem(FORCE_KEY, "off");
    const s = window.sessionStorage.getItem(FORCE_KEY);
    return s === "on" || s === "off" ? s : null;
  } catch {
    return v === "1" ? "on" : v === "0" ? "off" : null;
  }
}
export function clearKidsForce(): void {
  try {
    window.sessionStorage.removeItem(FORCE_KEY);
  } catch {
    /* 없음 */
  }
}

// ── 숨길 메뉴(전체 메뉴 칸 주소) ─────────────────────────
export const KIDS_HIDDEN_MENU: ReadonlySet<string> = new Set([
  "/diet",
  "/market",
  "/messages",
  "/myboxer/community",
  "/myboxer/visualization",
  "/missions?selfrec=live",
  "/missions?sparvid=mine",
  "/missions?sparvid=1",
  "/missions?ringcam=1",
  "/survey",
  "/inquiries",
  "/membership",
]);
export const kidsHidesMenu = (path: string) => KIDS_HIDDEN_MENU.has(path);

// ── 키즈 홈 타일 ─────────────────────────────────────────
export type KidsTileGlyph = "vault" | "glove" | "bell" | "roadmap" | "avatar" | "handwrap" | "idcard" | "calendar" | "play";
export interface KidsTile {
  path: string;
  label: string;
  sub: string;
  glyph: KidsTileGlyph;
}
export const KIDS_TILES: readonly KidsTile[] = [
  { path: "/kids/vault", label: "금고 탈출", sub: "자물쇠를 풀어라!", glyph: "vault" },
  { path: "/missions", label: "오늘 배울 기술", sub: "트레이닝 영상", glyph: "play" },
  { path: "/minigame", label: "복싱 게임", sub: "반응속도 · 미트", glyph: "glove" },
  { path: "/missions?timer=1", label: "복싱 타이머", sub: "라운드 3분", glyph: "bell" },
  { path: "/rank-up", label: "레벨 지도", sub: "다음 레벨은?", glyph: "roadmap" },
  { path: "/character-studio", label: "내 캐릭터", sub: "꾸미기", glyph: "avatar" },
  { path: "/handwrap", label: "붕대 감기", sub: "혼자 감아 봐요", glyph: "handwrap" },
  { path: "/settings?guardian=1", label: "엄마 · 아빠 연결", sub: "운동 소식 보내기", glyph: "idcard" },
  { path: "/scheduler", label: "운동 달력", sub: "이번 달 기록", glyph: "calendar" },
];

// ── 오늘의 미션 스티커 ───────────────────────────────────
export type KidsMissionId = "checkin" | "vault" | "show";
export interface KidsMission {
  id: KidsMissionId;
  label: string;
  sub: string;
  /** 자동으로 채워지는 칸(출석 · 금고 탈출) — 손으로 누를 수 없다 */
  auto: boolean;
  path?: string;
}
export const KIDS_MISSIONS: readonly KidsMission[] = [
  { id: "checkin", label: "체육관에 와서 운동하기", sub: "출석하면 저절로 붙어요", auto: true },
  { id: "vault", label: "금고 탈출 한 판", sub: "혼자 해도 OK · 탈출하면 저절로", auto: true, path: "/kids/vault" },
  { id: "show", label: "오늘 배운 기술 보여 주기", sub: "엄마 · 아빠에게 보여 줬으면 눌러요", auto: false },
];

/** 한국 시간 날짜 YYYY-MM-DD */
export const kstDate = (t: number = Date.now()) => new Date(t + 9 * 3_600_000).toISOString().slice(0, 10);

const STICKER_KEY = (uid: string) => `153kids:stickers:${uid}`;
/** 날짜 → 그날 붙인 손 스티커(show) · 하루 완료 여부 */
export type StickerBook = Record<string, { show?: boolean; full?: boolean }>;

export function readStickers(uid: string): StickerBook {
  try {
    const raw = window.localStorage.getItem(STICKER_KEY(uid));
    const v = raw ? JSON.parse(raw) : {};
    return v && typeof v === "object" && !Array.isArray(v) ? (v as StickerBook) : {};
  } catch {
    return {};
  }
}
export function saveStickers(uid: string, book: StickerBook): void {
  // 40일 넘은 날은 버린다
  const keep = Object.keys(book)
    .sort()
    .slice(-40)
    .reduce<StickerBook>((a, k) => ((a[k] = book[k]), a), {});
  try {
    window.localStorage.setItem(STICKER_KEY(uid), JSON.stringify(keep));
  } catch {
    /* 이번 화면만 */
  }
}

/** 이번 주(월~일) 날짜 7개 — 한국 시간 */
export function weekDates(now: number = Date.now()): string[] {
  const d = new Date(now + 9 * 3_600_000);
  const dow = (d.getUTCDay() + 6) % 7; // 월 = 0
  const monday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow);
  return Array.from({ length: 7 }, (_, i) => new Date(monday + i * 86_400_000).toISOString().slice(0, 10));
}
export const WEEK_KO = ["월", "화", "수", "목", "금", "토", "일"] as const;

export function kidsGreeting(name: string, now: number = Date.now()): string {
  const h = new Date(now + 9 * 3_600_000).getUTCHours();
  const when = h >= 5 && h < 11 ? "좋은 아침" : h >= 11 && h < 17 ? "반가워요" : "오늘도 수고했어요";
  return `${name} 복서, ${when}!`;
}

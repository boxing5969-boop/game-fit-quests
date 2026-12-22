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
/** 이보다 어리게 계산되면 생년 입력 실수로 본다 — 운영 DB 0~3세 8계정(로그인 0) · 실제 아이 회원은 8세부터 (2026-12-15 검수) */
export const KIDS_MIN_AGE = 5;
export type KidsPref = "on" | "off";

/**
 * 만 나이(한국 시간). 가입 칸이 형식을 검사하지 않아 서버(_birth_mmdd)가 읽는 모양을 다 읽는다 (2026-12-15 검수):
 * "2014-03-05" · "20140305" · "2014.3.5" · "2014/03/05" · "2014 3 5" · 뒤에 시각이 붙은 값 · "140305"(YYMMDD). 못 읽으면 null.
 */
export function kidsAgeOf(birth: string | null | undefined, now: number = Date.now()): number | null {
  const raw = (birth ?? "").trim();
  const today = new Date(now + 9 * 3_600_000); // KST 날짜
  const ty = today.getUTCFullYear();
  let y = 0;
  let mo = 0;
  let d = 0;
  const sep = /^(\d{4})[-./\s]+(\d{1,2})[-./\s]+(\d{1,2})\.?(?:[T\s].*)?$/.exec(raw);
  const compact = /^(\d{4})(\d{2})(\d{2})(?:[T\s].*)?$/.exec(raw);
  const short = /^(\d{2})(\d{2})(\d{2})$/.exec(raw);
  if (sep) [y, mo, d] = [Number(sep[1]), Number(sep[2]), Number(sep[3])];
  else if (compact) [y, mo, d] = [Number(compact[1]), Number(compact[2]), Number(compact[3])];
  else if (short) {
    const yy = Number(short[1]);
    y = yy <= ty % 100 ? 2000 + yy : 1900 + yy;
    [mo, d] = [Number(short[2]), Number(short[3])];
  } else return null;
  if (y < 1920 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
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
  !i.staff && !i.guardianOnly && i.age != null && i.age >= KIDS_MIN_AGE && i.age <= KIDS_MAX_AGE;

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
/** 메뉴 칸은 아니지만 검색 · 다른 화면에서 들어가는 숨길 주소 — 멤버십 상품(결제는 보호자 계정) */
const KIDS_HIDDEN_EXTRA: readonly string[] = ["/membership-plans"];
/**
 * 키즈 화면에서 숨길 주소인가 — 쿼리까지 정해 둔 칸("/missions?…")은 정확히 같을 때만,
 * 나머지는 그 주소와 아래 주소까지("/messages/…" · "/myboxer/community?received=1" — 검색 · 알림 링크도 같은 답, 2026-12-15 검수)
 */
export const kidsHidesMenu = (path: string): boolean => {
  if (KIDS_HIDDEN_MENU.has(path)) return true;
  const base = path.split(/[?#]/)[0];
  for (const h of [...KIDS_HIDDEN_MENU, ...KIDS_HIDDEN_EXTRA]) {
    if (h.includes("?")) continue;
    if (base === h || base.startsWith(`${h}/`)) return true;
  }
  return false;
};

/**
 * 게임 요소 칸 — 153키즈에만 (2026-12-22 대표님 「게임같은 요소는 모두빼자 … 153키즈마이복서에만 게임요소를 넣고 성인들에게는 모두빼」).
 * 성인 회원의 전체 메뉴 · 기능 검색에서 숨긴다. 코치진은 수업에 쓰므로 그대로 보인다. 주소로 바로 열면 열린다(기록은 지우지 않았다).
 */
const GAME_MENU: readonly string[] = ["/character-studio", "/minigame", "/kids/vault", "/myboxer/quest"];
export const adultHidesMenu = (path: string): boolean => {
  const base = path.split(/[?#]/)[0];
  return GAME_MENU.some((h) => base === h || base.startsWith(`${h}/`));
};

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
  /**
   * 저절로 채워지는 칸(서버 출석 · 이 폰의 금고 탈출). 안 채워졌으면 손으로도 붙인다 —
   * 출석 기록이 앱에 안 들어오는 지점(칠금: 다짐매니저) · 체육관 태블릿에서 깬 금고도 스티커를 받게 (2026-12-15 검수)
   */
  auto: boolean;
}
export const KIDS_MISSIONS: readonly KidsMission[] = [
  { id: "checkin", label: "체육관에 와서 운동하기", sub: "출석하면 저절로 · 안 붙으면 눌러요", auto: true },
  { id: "vault", label: "금고 탈출 한 판", sub: "탈출하면 저절로 · 수업에서 했으면 눌러요", auto: true },
  { id: "show", label: "오늘 배운 기술 보여 주기", sub: "엄마 · 아빠에게 보여 줬으면 눌러요", auto: false },
];

/** 한국 시간 날짜 YYYY-MM-DD */
export const kstDate = (t: number = Date.now()) => new Date(t + 9 * 3_600_000).toISOString().slice(0, 10);

const STICKER_KEY = (uid: string) => `153kids:stickers:${uid}`;
/** 날짜 → 그날 손으로 붙인 스티커(show · 저절로 안 붙은 checkin · vault) · 하루 완료 여부 */
export type StickerBook = Record<string, { show?: boolean; checkin?: boolean; vault?: boolean; full?: boolean }>;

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

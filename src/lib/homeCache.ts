/**
 * 🏠 지난번 홈 내용 — 다시 켰을 때 칸이 찬 채로 뜨고 바뀐 것만 뒤에서 새로 받는다 (2026-12-22 대표님 「혁신적인 방법없을까」 · 문서 96)
 *
 *   React Query 가 받은 답 중 아래 목록에 있는 것만 이 기기에 남긴다(회원마다 · 로그아웃하면 지움).
 *   받은 때를 그대로 넣어 두므로 오래된 답은 화면에 보이는 동안 뒤에서 새로 받는다 — 기다림을 없앤다.
 *   거의 안 바뀌는 답(레벨 표 · 규칙 · 메달 · 명예의 전당 · 설문 주소 · 마켓 켜짐 …)은 각 훅의 staleTime 을 1~12시간으로 두어 다시 열어도 묻지 않는다 (2026-12-29 · 문서 85)
 *   남기지 않는 것: 결제 · 마일리지 잔액 · 수강권 · QR · 운동 시작/끝 · 알림 · 쪽지 · 신체 정보 · 이용 동의 · 팝업을 띄우는 값.
 *   새로 넣을 땐 답이 순수한 값(JSON)인지, 어제 것이 보여도 되는지(any) 오늘 것만인지(sameDay) 정한다.
 *
 *   (2026-12-30 대표님 「기다림도 없어야되」 · 문서 96 6단계) 아래 메뉴 화면(훈련 · 랭킹 · 내정보)도 같은 방식 — TABS.
 *   홈으로 켰을 땐 홈이 뜬 뒤 한가할 때 채운다(켜는 시간에 끼지 않게). 화면이 다듬은 모양(shaped)은 앱이 바뀌면 쓰지 않는다 —
 *   새 화면이 옛 모양을 받아 깨지지 않게. 표 · 서버 함수의 답 그대로인 것만 앱이 바뀌어도 쓴다.
 */
import type { QueryClient } from "@tanstack/react-query";
import { hasStoredSession, readStoredUser } from "@/lib/firstLoad";

const MAX_AGE_MS = 14 * 24 * 60 * 60_000;
const SAVE_WAIT_MS = 2500;

export interface Shelf {
  /** 기기에 남기는 이름 */
  key: string;
  /** 며칠 지난 것이 먼저 보여도 되는 답 */
  any: string[];
  /** 오늘 받은 것만 */
  sameDay: string[];
  /** any 가운데 화면이 다듬은 모양 — 같은 판의 앱에서만 다시 쓴다 */
  shaped: string[];
  maxChars: number;
}

export const HOME: Shelf = {
  key: "153home:last",
  any: [
    "levels", "levelup-rules", "level-videos", "character-assignment", "member-license", "153deco/me", "member-medals",
    "is-hall-of-fame", "division-ranking", "survey-links", "153mileage/rules", "153team/me", "153guardian/state",
    "153market/on", "ringcam/rec", "goods-campaign", "os/notices",
  ],
  sameDay: ["153attendance/stats", "153attendance/history", "level-cycle", "my-level-status", "today-birthdays", "community-home-strip", "affirm153"],
  shaped: [],
  maxChars: 300_000,
};

/** 아래 메뉴 화면 — 남의 글 · 응원 · 영상 주소(서명) · 오늘 출석 여부는 넣지 않는다 */
export const TABS: Shelf = {
  key: "153tabs:last",
  any: [
    "missions", "my-mission-submissions", "lesson-days", "training-library/cards", "training-library/layout", "153learn/programs",
    "branches-list", "weekly-activity-ranking", "monthly-risers", "streak-ranking", "boss-conquerors", "my-ranking-positions", "records-153",
    "xp-logs", "badges", "my-badges", "153hub/time-crew",
  ],
  sameDay: [],
  shaped: ["lesson-days", "training-library/cards", "training-library/layout", "branches-list", "records-153", "153hub/time-crew"],
  maxChars: 600_000,
};
const SHELVES = [HOME, TABS];
/** 다른 화면에 있다 와도 채워 둔 답이 남아 있게 — 보통은 5분이면 지워져 「홈」을 누르면 빈 칸부터 떴다 (홈도 같이 · 2026-12-30 검수) */
const KEEP_MS = 60 * 60_000;

/** 지금 앱의 판 — 배포하면 파일 이름이 바뀐다 */
const BUILD = import.meta.url;

type Item = { k: readonly unknown[]; d: unknown; t: number; /** 받은 앱의 판 */ b?: string };
type Saved = { uid: string; at: number; items: Item[] };

const matches = (list: string[], key: readonly unknown[]) => list.includes(String(key[0])) || list.includes(`${key[0]}/${key[1]}`);
const kstDay = (ms: number) => Math.floor((ms + 9 * 3600_000) / 86_400_000);

/** JSON 으로 남겼다 읽어도 같은 값인가 — Map · Set · 날짜 객체 · 함수가 있으면 남기지 않는다 */
export function isPlain(v: unknown, depth = 0): boolean {
  if (v === null || typeof v === "string" || typeof v === "number" || typeof v === "boolean") return true;
  if (v === undefined) return depth > 0;
  if (typeof v !== "object" || depth > 12) return false;
  if (Array.isArray(v)) return v.every((x) => x !== undefined && isPlain(x, depth + 1));
  const proto = Object.getPrototypeOf(v);
  return (proto === Object.prototype || proto === null) && Object.values(v).every((x) => isPlain(x, depth + 1));
}

const isEmpty = (v: unknown) => v == null || (Array.isArray(v) && !v.length);
/** 있을 수 없는 빈 답 — 레벨 표는 늘 40줄이다. 로그인 표 없이 물으면 빈 목록이 왔다 (lib/keepLogin · 2026-12-31 검수) */
const isBroken = (key: readonly unknown[], v: unknown) => key[0] === "levels" && isEmpty(v);

export function clearHomeCache(): void {
  try {
    SHELVES.forEach((s) => window.localStorage.removeItem(s.key));
  } catch {
    /* noop */
  }
}

function read(shelf: Shelf, uid: string, now: number): Item[] {
  try {
    const s = JSON.parse(window.localStorage.getItem(shelf.key) ?? "null") as Saved | null;
    if (!s || s.uid !== uid || !(now - s.at < MAX_AGE_MS)) return [];
    return s.items.filter(
      ({ k, d, t, b }) =>
        Array.isArray(k) &&
        !isBroken(k, d) &&
        (matches(shelf.any, k) || (matches(shelf.sameDay, k) && kstDay(t) === kstDay(now))) &&
        (b === BUILD || !matches(shelf.shaped, k)) &&
        now - t <= MAX_AGE_MS &&
        t <= now,
    );
  } catch {
    return [];
  }
}

export function saveHomeCache(qc: QueryClient, uid: string, now = Date.now(), shelf: Shelf = HOME): void {
  try {
    if (readStoredUser()?.id !== uid) return;
    const items: Item[] = [];
    let size = 0;
    const add = (item: Item) => {
      const n = JSON.stringify(item).length;
      if (size + n > shelf.maxChars) return;
      size += n;
      items.push(item);
    };
    for (const q of qc.getQueryCache().getAll()) {
      const key = q.queryKey;
      if (q.state.status !== "success" || !(matches(shelf.any, key) || matches(shelf.sameDay, key)) || !isPlain(q.state.data)) continue;
      if ((shelf === TABS && isEmpty(q.state.data)) || isBroken(key, q.state.data)) continue; // 못 읽어 빈 칸이 된 답은 남기지 않는다
      add({ k: key, d: q.state.data, t: q.state.dataUpdatedAt, ...(shelf.shaped.length ? { b: BUILD } : {}) });
    }
    if (!items.length) return;
    // 이번에 안 연 화면의 답은 지난번 것을 그대로 둔다 — 훈련만 열어도 랭킹 것이 지워지지 않게
    const have = new Set(items.map((i) => JSON.stringify(i.k)));
    read(shelf, uid, now).forEach((old) => !have.has(JSON.stringify(old.k)) && add(old));
    window.localStorage.setItem(shelf.key, JSON.stringify({ uid, at: now, items } satisfies Saved));
  } catch {
    /* 저장 공간이 없으면 다음에도 서버를 기다린다 */
  }
}

/** 채우는 동안에는 다시 남기지 않는다 */
let filling = false;

export function restoreHomeCache(qc: QueryClient, uid: string, now = Date.now(), shelf: Shelf = HOME): number {
  try {
    // 켠 뒤 나중에 채운다 — 그사이 로그아웃 · 다른 계정으로 바뀌었으면 쓰지 않는다
    if (shelf === TABS && readStoredUser()?.id !== uid) return 0;
    filling = true;
    let n = 0;
    for (const { k, d, t } of read(shelf, uid, now)) {
      if ((qc.getQueryState(k)?.dataUpdatedAt ?? 0) >= t) continue; // 벌써 새로 받았다
      qc.setQueryData(k, d, { updatedAt: t });
      n++;
    }
    return n;
  } catch {
    return 0;
  } finally {
    filling = false;
  }
}

/** 새로 받은 답이 잠잠해지면 한 번 남긴다 */
export function startHomeCache(qc: QueryClient): void {
  for (const s of SHELVES) [...s.any, ...s.sameDay].forEach((k) => qc.setQueryDefaults(k.split("/"), { gcTime: KEEP_MS }));
  const timers = new Map<Shelf, ReturnType<typeof setTimeout>>();
  qc.getQueryCache().subscribe((e) => {
    if (filling || e.type !== "updated" || e.action.type !== "success") return;
    const shelf = SHELVES.find((s) => matches(s.any, e.query.queryKey) || matches(s.sameDay, e.query.queryKey));
    if (!shelf || !hasStoredSession()) return;
    clearTimeout(timers.get(shelf));
    timers.set(
      shelf,
      setTimeout(() => {
        const uid = readStoredUser()?.id;
        if (uid) saveHomeCache(qc, uid, Date.now(), shelf);
      }, SAVE_WAIT_MS),
    );
  });
}

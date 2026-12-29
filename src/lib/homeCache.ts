/**
 * 🏠 지난번 홈 내용 — 다시 켰을 때 칸이 찬 채로 뜨고 바뀐 것만 뒤에서 새로 받는다 (2026-12-22 대표님 「혁신적인 방법없을까」 · 문서 96)
 *
 *   React Query 가 받은 답 중 아래 목록에 있는 것만 이 기기에 남긴다(회원마다 · 로그아웃하면 지움).
 *   받은 때를 그대로 넣어 두므로 오래된 답은 화면에 보이는 동안 뒤에서 새로 받는다 — 기다림을 없앤다.
 *   거의 안 바뀌는 답(레벨 표 · 규칙 · 메달 · 명예의 전당 · 설문 주소 · 마켓 켜짐 …)은 각 훅의 staleTime 을 1~12시간으로 두어 다시 열어도 묻지 않는다 (2026-12-29 · 문서 85)
 *   남기지 않는 것: 결제 · 마일리지 잔액 · 수강권 · QR · 운동 시작/끝 · 알림 · 쪽지 · 신체 정보 · 이용 동의 · 팝업을 띄우는 값.
 *   새로 넣을 땐 답이 순수한 값(JSON)인지, 어제 것이 보여도 되는지(ANY_DAY) 오늘 것만인지(SAME_DAY) 정한다.
 */
import type { QueryClient } from "@tanstack/react-query";
import { hasStoredSession, readStoredUser } from "@/lib/firstLoad";

const KEY = "153home:last";
const MAX_AGE_MS = 14 * 24 * 60 * 60_000;
const MAX_CHARS = 300_000;
const SAVE_WAIT_MS = 2500;

const ANY_DAY = [
  "levels", "levelup-rules", "level-videos", "character-assignment", "member-license", "153deco/me", "member-medals",
  "is-hall-of-fame", "division-ranking", "survey-links", "153mileage/rules", "153team/me", "153guardian/state",
  "153market/on", "ringcam/rec", "goods-campaign",
];
const SAME_DAY = ["153attendance/stats", "153attendance/history", "level-cycle", "my-level-status", "today-birthdays", "community-home-strip", "affirm153"];

type Item = { k: readonly unknown[]; d: unknown; t: number };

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

export function clearHomeCache(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* noop */
  }
}

export function saveHomeCache(qc: QueryClient, uid: string, now = Date.now()): void {
  try {
    if (readStoredUser()?.id !== uid) return;
    const items: Item[] = [];
    let size = 0;
    for (const q of qc.getQueryCache().getAll()) {
      const key = q.queryKey;
      if (q.state.status !== "success" || !(matches(ANY_DAY, key) || matches(SAME_DAY, key)) || !isPlain(q.state.data)) continue;
      const item: Item = { k: key, d: q.state.data, t: q.state.dataUpdatedAt };
      const n = JSON.stringify(item).length;
      if (size + n > MAX_CHARS) continue;
      size += n;
      items.push(item);
    }
    if (items.length) window.localStorage.setItem(KEY, JSON.stringify({ uid, at: now, items }));
  } catch {
    /* 저장 공간이 없으면 다음에도 서버를 기다린다 */
  }
}

export function restoreHomeCache(qc: QueryClient, uid: string, now = Date.now()): number {
  try {
    const s = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as { uid: string; at: number; items: Item[] } | null;
    if (!s || s.uid !== uid || !(now - s.at < MAX_AGE_MS)) return 0;
    let n = 0;
    for (const { k, d, t } of s.items) {
      if (!Array.isArray(k) || !(matches(ANY_DAY, k) || (matches(SAME_DAY, k) && kstDay(t) === kstDay(now)))) continue;
      if (now - t > MAX_AGE_MS || t > now) continue;
      qc.setQueryData(k, d, { updatedAt: t });
      n++;
    }
    return n;
  } catch {
    return 0;
  }
}

/** 새로 받은 답이 잠잠해지면 한 번 남긴다 */
export function startHomeCache(qc: QueryClient): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  qc.getQueryCache().subscribe((e) => {
    if (e.type !== "updated" || e.action.type !== "success") return;
    if (!matches(ANY_DAY, e.query.queryKey) && !matches(SAME_DAY, e.query.queryKey)) return;
    if (!hasStoredSession()) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const uid = readStoredUser()?.id;
      if (uid) saveHomeCache(qc, uid);
    }, SAVE_WAIT_MS);
  });
}

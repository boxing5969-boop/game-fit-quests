/**
 * 🧭 64문항 검사 중간 저장 (2026-12-08 — 「64문항 → 64유형」) — 이 기기에만 · 30일 지나면 버린다
 *   회원 성향 검사(84문항)와 코치 성향 카드 64문항이 같이 쓴다. 답을 고를 때마다 저장 → 다시 열면 「이어서 하기」.
 *   시작 시각(startedAt)은 이어서 해도 그대로 — 쓴 시간은 '시작 ~ 끝'이 아니라 고를 때마다 더한 시간(activeMs)으로 잰다.
 */
export interface T64Draft {
  answers: Record<string, number | string>;
  i: number;
  startedAt: number;
  savedAt: number;
  /** 실제로 고르는 데 쓴 시간(ms) — 한 문항에 2분 넘게 머문 시간은 2분까지만 센다 */
  activeMs: number;
}

const MAX_AGE = 30 * 24 * 60 * 60 * 1000;
export const STEP_CAP_MS = 120_000;

export const t64DraftKey = (scope: "member" | "coach", uid?: string | null): string => `153t64_${scope}_${uid ?? "anon"}`;

export function loadT64Draft(key: string): T64Draft | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const d = JSON.parse(raw) as T64Draft;
    if (!d || typeof d !== "object" || typeof d.i !== "number" || !d.answers || Date.now() - (d.savedAt ?? 0) > MAX_AGE) return null;
    return { ...d, activeMs: typeof d.activeMs === "number" ? d.activeMs : 0 };
  } catch {
    return null;
  }
}

export function saveT64Draft(key: string, d: T64Draft): void {
  try {
    localStorage.setItem(key, JSON.stringify({ ...d, savedAt: Date.now() }));
  } catch {
    /* 저장 실패(사생활 보호 창 등)는 무시 — 검사는 그대로 이어진다 */
  }
}

export function clearT64Draft(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* noop */
  }
}

/** 고를 때마다 쓴 시간 더하기 — 오래 자리를 비운 시간은 2분까지만 */
export const addActive = (prevMs: number, lastAt: number, now = Date.now()): number => prevMs + Math.min(STEP_CAP_MS, Math.max(0, now - lastAt));

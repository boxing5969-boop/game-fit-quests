/**
 * 웰니스 월드 → 지도진 화면 (문서 107 · 2026-12-30)
 *   오늘 온다고 한 회원(월드 「몇 시에 갈게요」) · 7일 넘게 쉰 회원(수강권이 남은 회원만) — 서버 ops_world_today.
 *   회원이 월드에서 적은 몸 · 마음 기록은 여기에 오지 않는다. 회원 화면에는 쉰 날 수를 탓하는 말을 쓰지 않는다.
 */
export interface WorldComing {
  userId: string;
  name: string;
  hour: number;
  came: boolean;
}
export interface WorldResting {
  userId: string;
  name: string;
  realName: string;
  days: number;
  left: number;
}
export interface WorldToday {
  coming: WorldComing[];
  resting: WorldResting[];
}
export const WORLD_TODAY_OFF: WorldToday = { coming: [], resting: [] };

const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object") : []);
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const int = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);

export function normalizeWorldToday(raw: unknown): WorldToday {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    coming: list(o.coming).flatMap((x) => {
      const hour = int(x.hour);
      return text(x.user_id) && hour !== null ? [{ userId: text(x.user_id), name: text(x.name) || "회원", hour, came: x.came === true }] : [];
    }),
    resting: list(o.resting).flatMap((x) => {
      const days = int(x.days);
      return text(x.user_id) && days !== null
        ? [{ userId: text(x.user_id), name: text(x.name) || "회원", realName: text(x.real_name) || text(x.name) || "회원", days, left: int(x.left) ?? 0 }]
        : [];
    }),
  };
}

/** 안부 글 — 코치님이 복사해서 보낸다. 며칠 안 왔는지는 적지 않는다 */
export function careMessage(realName: string, branch: string | null): string {
  const where = (branch ?? "").trim() || "153복싱짐";
  return `${realName}님, ${where}이에요. 요즘 바쁘셨죠? 생각나서 연락드렸어요. 오시는 날은 가볍게 몸부터 풀어 드릴게요. 이번 주 편한 시간 하나만 알려 주세요.`;
}

/**
 * 🟢 다시 시작 21일 건강습관 수강권 (2026-12-12 대표님 「안효철님처럼 등록후 1번에서 3번정도 밖에 못나왔는데 종료가 된분들은
 *    습관을 만드는 21일 건강습관 수강권을 무료로 선물해서 다시 체육관을 다닐수있도록 하자」 → 「앱에 붙여줘」 · 문서 88)
 *
 *   선물(데스크 「선물 보내기」) → 회원이 수강권 탭에서 첫 운동 날을 골라 「받기」 → 데스크가 브로제이에 0원 수강권 →
 *   21일 트레이닝 기록(나온 날 · 목표 10일) → 끝 3일 전 재등록 제안. 숫자는 관리 카드 설정(winback_settings).
 *   회원 글에 '도장'을 쓰지 않는다 → 「트레이닝 ○일차」 · 「나온 날」.
 */
export const WINBACK_TITLE = "다시 시작 21일 건강습관 수강권";

export type WinbackGift = {
  id: string;
  status: "offered" | "claimed" | "expired" | "cancelled";
  branch_name: string;
  offered_at: string;
  claim_until: string;
  claimed_at: string | null;
  start_on: string | null;
  end_on: string | null;
  broj_done_at: string | null;
  visit_days: string[];
  today: string;
  pass_days: number;
  goal_visits: number;
  renew_benefit: string | null;
};

export type WinbackSettings = {
  auto_offer: boolean;
  steps_on: boolean;
  branches: string[];
  min_visits: number;
  max_visits: number;
  lookback_days: number;
  ended_min_days: number;
  ended_max_days: number;
  claim_days: number;
  pass_days: number;
  goal_visits: number;
  remind_after_days: number;
  renew_benefit: string | null;
  optout_line: string;
  updated_at?: string;
};

export type WinbackCandidate = {
  user_id: string;
  name: string | null;
  nickname: string | null;
  branch_name: string;
  pass_end: string;
  visits: number;
  last_visit: string | null;
  phone_tail: string | null;
};

export type WinbackAdminGift = Omit<WinbackGift, "today" | "pass_days" | "goal_visits" | "renew_benefit"> & {
  user_id: string;
  pass_end: string;
  visits_before: number;
  sent: Record<string, { at?: string; how?: string; note?: string; msg_id?: string }>;
  name: string | null;
  nickname: string | null;
  membership_end: string | null;
};

export type WinbackAdmin = { settings: WinbackSettings; can_edit: boolean; gifts: WinbackAdminGift[] };

/** YYYY-MM-DD 더하기 */
export function addDaysIso(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 두 날 사이 날 수(b - a) */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** 12월 26일 */
export function mdText(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${Number(m[2])}월 ${Number(m[3])}일` : "";
}

/** 받기에서 고를 수 있는 첫 운동 날 — 오늘부터 받기 기한까지 */
export function startChoices(today: string, claimUntil: string, max = 14): string[] {
  const out: string[] = [];
  const n = Math.min(daysBetween(today, claimUntil), max - 1);
  for (let i = 0; i <= n; i++) out.push(addDaysIso(today, i));
  return out;
}

export type TrackCell = { date: string; day: number; state: "went" | "missed" | "today" | "future" };

/** 21칸 기록판 — 나온 날 · 지난 날 · 오늘 · 앞으로 */
export function trackCells(g: Pick<WinbackGift, "start_on" | "end_on" | "visit_days" | "today">): TrackCell[] {
  if (!g.start_on || !g.end_on) return [];
  const went = new Set(g.visit_days);
  const total = daysBetween(g.start_on, g.end_on) + 1;
  return Array.from({ length: total }, (_, i) => {
    const date = addDaysIso(g.start_on as string, i);
    const state = went.has(date) ? "went" : date < g.today ? "missed" : date === g.today ? "today" : "future";
    return { date, day: i + 1, state };
  });
}

/** 카드 한 줄 상태 */
export function winbackPhase(g: WinbackGift): "offer" | "before" | "running" | "ended" {
  if (g.status === "offered") return "offer";
  if (!g.start_on || !g.end_on) return "offer";
  if (g.today < g.start_on) return "before";
  if (g.today > g.end_on) return "ended";
  return "running";
}

/** 받기 오류 → 회원 글 */
export function claimError(msg: string): string {
  if (msg.includes("EXPIRED")) return "받을 수 있는 날이 지났어요. 데스크에 물어봐 주세요.";
  if (msg.includes("BAD_DATE")) return "첫 운동 날을 다시 골라 주세요.";
  if (msg.includes("NO_GIFT")) return "이미 받으셨어요. 화면을 새로 볼게요.";
  return "받지 못했어요. 잠시 뒤 다시 해 주세요.";
}

/** 단계 기록 → 짧은 글 */
export function sentText(sent: Record<string, { how?: string; note?: string }> | null | undefined, step: string): string {
  const s = sent?.[step];
  if (!s) return "";
  if (s.how === "sms") return "문자";
  if (s.how === "pending") return "보내는 중";
  if (s.note === "no_consent") return "앱 알림만(광고 수신 동의 없음)";
  if (s.note === "no_os_member") return "앱 알림만(153OS 회원 못 찾음)";
  if (s.note?.startsWith("sms_failed")) return "문자 실패 · 앱 알림만";
  return "앱 알림";
}

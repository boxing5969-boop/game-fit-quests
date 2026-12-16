/**
 * ⏸ 홀딩 기간 고르기 — 시작일 ~ 끝나는 날 (2026-12-16 대표님 22:27 「홀딩 신청할때 기간을 입력할수있도록하자 몇일 부터 몇일까지
 *   대신 오늘이전날짜는 안되고 오늘부터 가능하도록 … 승원이처럼 화요일부터 해달라고하면 지나간 날짜는 홀딩이 어렵다고 안내하고
 *   신청 자체가 안되게」 → 고름: 승인이 늦어 시작일이 지났으면 「승인한 날부터」 같은 일수 · 시작일 범위는 「기존 홀딩 규정대로」
 *   = 153OS 셀프 홀딩 app_request_hold 와 같게 오늘 이후 · 수강권 끝나는 날까지 · 횟수 · 일수 한도는 고른 기간의 일수로).
 * 서버도 같은 규칙: 넣을 때 트리거 _membership_request_hold_dates · 승인할 때 process_membership_request(지난 시작일 → 승인한 날).
 * 날짜는 모두 한국 날짜 "YYYY-MM-DD".
 */

const DAY = 86_400_000;
const ymdMs = (ymd: string) => Date.parse(`${ymd.slice(0, 10)}T00:00:00Z`);

export const isYmd = (s: string | null | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(ymdMs(s));
/** YYYY-MM-DD + n일 */
export const addDaysYmd = (ymd: string, n: number): string => new Date(ymdMs(ymd) + n * DAY).toISOString().slice(0, 10);
/** 시작 ~ 끝(둘 다 포함) 일수 — 12/17~12/23 = 7 */
export const holdDaysOf = (start: string, end: string): number => Math.round((ymdMs(end) - ymdMs(start)) / DAY) + 1;
/** 한국 오늘 */
export const kstToday = (nowMs: number = Date.now()): string => new Date(nowMs + 9 * 3600_000).toISOString().slice(0, 10);

const WEEK = ["일", "월", "화", "수", "목", "금", "토"];
/** "12/17(목)" */
export function dayLabel(ymd: string): string {
  const d = new Date(ymdMs(ymd));
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${WEEK[d.getUTCDay()]})`;
}
/** "12/17(목)~12/23(수)" */
export const rangeLabel = (start: string, end: string): string => `${dayLabel(start)}~${dayLabel(end)}`;

export interface HoldRangeRules {
  /** 한국 오늘 */
  today: string;
  /** 수강권 끝나는 날 — 시작일은 이 날까지(모르면 제한 없음) */
  membershipEnd: string | null | undefined;
  /** 한 번 일수 — 일반 1 ~ 이번 최대 · 서류 홀딩 7~30 */
  minDays: number;
  maxDays: number;
}

/** 시작일로 고를 수 있는 날 — 오늘부터 수강권 끝나는 날까지(끝을 모르면 max 없음) */
export function startBounds(r: Pick<HoldRangeRules, "today" | "membershipEnd">): { min: string; max: string | null } {
  const end = r.membershipEnd?.slice(0, 10);
  return { min: r.today, max: isYmd(end) ? end : null };
}

/** 고른 기간이 규칙에 맞나 — 틀리면 회원에게 보일 한 줄(맞으면 null) */
export function holdRangeError(start: string, end: string, r: HoldRangeRules): string | null {
  if (!isYmd(start)) return "시작일을 골라 주세요";
  if (start < r.today) return `지나간 날짜는 홀딩할 수 없어요 · 오늘(${dayLabel(r.today)})부터 고를 수 있어요`;
  const { max } = startBounds(r);
  if (max && start > max) {
    return max < r.today
      ? "수강권이 끝나 홀딩을 신청할 수 없어요"
      : `홀딩은 수강권이 끝나는 날(${dayLabel(max)})까지 시작해야 해요`;
  }
  if (!isYmd(end)) return "끝나는 날을 골라 주세요";
  if (end < start) return "끝나는 날이 시작일보다 빨라요";
  const days = holdDaysOf(start, end);
  if (days < r.minDays || days > r.maxDays) {
    return r.minDays === r.maxDays
      ? `이번 홀딩은 ${r.minDays}일로 골라 주세요(지금 ${days}일)`
      : `홀딩은 ${r.minDays}~${r.maxDays}일 사이로 골라 주세요(지금 ${days}일)`;
  }
  return null;
}

/**
 * 승인할 때 들어갈 기간 — 고른 시작일이 승인하는 날보다 앞이면 승인한 날부터 같은 일수(대표님 12/16 「승인한 날부터」).
 * DB process_membership_request 와 같은 셈.
 */
export function approvedRange(start: string, days: number, today: string): { start: string; end: string; shifted: boolean } {
  const n = Math.max(1, days | 0);
  return start < today
    ? { start: today, end: addDaysYmd(today, n - 1), shifted: true }
    : { start, end: addDaysYmd(start, n - 1), shifted: false };
}

/** 신청 서버 오류 → 회원에게 보일 말 (트리거가 「HOLD_…: 말」로 보낸다) */
export function holdServerMessage(message: string | null | undefined): string | null {
  const m = /^HOLD_[A-Z_]+:\s*(.+)$/.exec((message ?? "").trim());
  return m ? m[1] : null;
}

/**
 * ⏸ 홀딩 기간 — 며칠부터 며칠까지 (2026-12-16 대표님 「홀딩 신청할때 기간을 입력할수있도록하자 몇일 부터 몇일까지 대신
 *   오늘이전날짜는 안되고 오늘부터 가능하도록 … 지나간 날짜는 홀딩이 어렵다고 안내하고 신청 자체가 안되게」).
 *   · 시작하는 날: 오늘 ~ 수강권이 끝나는 날. 일수 한도는 예전 그대로(일반은 화면의 횟수 · 일수 표, 서류 홀딩 7~30일).
 *   · 승인이 시작하는 날보다 늦으면 승인한 날부터 같은 일수(대표님이 고른 것).
 * 서버도 같은 규칙이다: 넣을 때 _membership_request_hold_dates · 승인할 때 process_membership_request.
 * 날짜는 모두 한국 날짜 "YYYY-MM-DD" · 시작하는 날과 끝나는 날은 둘 다 쉬는 날.
 */
import { addDays, validYmd, weekdayOf } from "@/lib/cartPricing";

/** 쉬는 날이 며칠인가 — 1/2 ~ 1/8 = 7일 */
export const holdDaysOf = (start: string, end: string): number => Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1;
/** 시작하는 날부터 N일 쉬면 끝나는 날 */
export const holdEndOf = (start: string, days: number): string => addDays(start, days - 1);

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
/** "1/2(토)~1/8(금)" — 신청 내역 · 승인함 */
export const holdRangeText = (start: string, end: string): string => `${md(start)}(${weekdayOf(start)})~${md(end)}(${weekdayOf(end)})`;

export interface HoldRules {
  today: string;
  /** 수강권이 끝나는 날 — 모르면(관리자 시험 등) 막지 않는다 */
  memEnd: string | null | undefined;
  /** 한 번에 쉴 수 있는 일수 — 일반 1 ~ 이번 최대 · 서류 홀딩 7 ~ 30 */
  minDays: number;
  maxDays: number;
}

/** 고른 기간으로 신청할 수 없으면 회원에게 보일 한 줄, 되면 null */
export function holdRangeError(start: string, end: string, r: HoldRules): string | null {
  const memEnd = validYmd(r.memEnd);
  if (memEnd && memEnd < r.today) return "수강권이 끝나서 앱으로는 홀딩을 신청할 수 없어요. 데스크에 문의해 주세요";
  if (!validYmd(start)) return "시작하는 날을 골라 주세요";
  if (start < r.today) return "지나간 날짜는 홀딩할 수 없어요. 오늘부터 골라 주세요";
  if (memEnd && start > memEnd) return `홀딩은 수강권이 끝나는 날(${md(memEnd)})까지 시작해야 해요`;
  if (!validYmd(end)) return "끝나는 날을 골라 주세요";
  const days = holdDaysOf(start, end);
  if (days < 1) return "끝나는 날이 시작하는 날보다 빨라요";
  if (days > r.maxDays) return `이번에는 ${r.maxDays}일까지 쉴 수 있어요. 지금 고른 기간은 ${days}일이에요`;
  if (days < r.minDays) return `한 번에 ${r.minDays}일부터 신청할 수 있어요. 지금 고른 기간은 ${days}일이에요`;
  return null;
}

/** 오늘 승인하면 들어갈 기간 — 시작하는 날이 이미 지났으면 오늘부터 같은 일수(DB process_membership_request 와 같은 셈) */
export function approvedHold(start: string, days: number, today: string): { start: string; end: string; late: boolean } {
  const late = start < today;
  const from = late ? today : start;
  return { start: from, end: holdEndOf(from, days), late };
}

/** 서버가 「HOLD_…: 말」로 막은 까닭 — 아니면 null */
export const holdServerMessage = (message: string | null | undefined): string | null =>
  /^HOLD_[A-Z_]+:\s*(.+)$/.exec((message ?? "").trim())?.[1] ?? null;

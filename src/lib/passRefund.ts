/**
 * 환불 예상액에 넣을 「이번 수강권」 고르기 (2026-12-31 결제 검수 · 대표님 「추천대로」 · 문서 21)
 *
 *   계산식 = 결제 금액 − 1개월 정상가(무제한 22만원 · 주3회 18만원) ÷ 30 × 이용일수 − 위약금 10% (lib/refundPolicy).
 *   앱에서 결제한 지 7일 안이고 아직 시작 전이면 위약금은 없다.
 *   넣는 값: 예전엔 누적 결제액(지난 수강권 · PT · 용품까지 더한 값)에서 첫 등록일부터 지난 날을 모두 뺐다.
 *   오래 다닌 회원이 어제 결제한 수강권도 「예상 환불액 0원」으로 보였고, 용품만 산 회원은 용품 값으로 셈했다.
 *   이제 앱에서 결제한 수강권 가운데 아직 끝나지 않은 것만, 그 결제 금액과 시작일로 센다. 앱 결제 기록이 없으면 숫자를 보이지 않는다.
 */
import { addDays, validYmd } from "@/lib/cartPricing";
import { calcRefund, COOLING_OFF_DAYS, normalMonthlyOf, type RefundBreakdown } from "@/lib/refundPolicy";

const DAY = 86_400_000;
const daysBetween = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const kstDay = (ms: number): string => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);

/** 만료일이 앱 결제 기록보다 이만큼 넘게 이르면 데스크에서 정리한 수강권 — 하루 이틀은 셈 차이 */
const END_SLACK_DAYS = 3;
/** 만료일이 앱 결제 기간보다 이만큼 넘게 길면 데스크에서 이어 등록한 기간이 있다 — 그보다 짧으면 서비스 · 홀딩 */
const OTHER_PASS_DAYS = 28;

/** 앱에서 결제한 수강권 하나 */
export interface PaidPass {
  name: string;
  /** 이 수강권에 낸 돈 (마일리지를 뺀 실제 결제 금액) */
  amount: number;
  start: string;
  end: string;
  /** 결제할 때 남아 있던 앞 수강권이 끝나는 날 */
  prevEnd: string | null;
  paidAt: string;
}

export interface PassRequest {
  type: string;
  status: string;
  hold_days: number | null;
  /** 홀딩 시작하는 날 — 기간 없는 옛 신청(2026-12-31 전)은 없음 → 승인한 날부터 쉰 것으로 */
  hold_start?: string | null;
  created_at: string;
  processed_at: string | null;
}

export interface PassRefundLine extends RefundBreakdown {
  name: string;
  /** 시작일 — 시작 전에 쉬기 시작했으면 그만큼 밀린 날 */
  start: string;
  /** 결제한 기간(일) */
  days: number;
  /** 이용일수에서 뺀 홀딩 날 */
  held: number;
  /** 결제한 지 7일 안 · 시작 전 — 위약금 없음 */
  noPenalty: boolean;
}

export interface PassRefund {
  lines: PassRefundLine[];
  paid: number;
  refund: number;
  loss: number;
  /** 앱에서 결제하지 않은 기간도 함께 있다 — 이 금액에는 들어 있지 않다 */
  partial: boolean;
}

/** 이번 수강권의 환불 예상액 · 앱 결제 기록으로 셈할 수 없으면 null */
export function passRefund(p: {
  passes: readonly PaidPass[];
  requests: readonly PassRequest[];
  memEnd: string | null | undefined;
  today: string;
}): PassRefund | null {
  const memEnd = validYmd(p.memEnd);
  if (!memEnd || memEnd < p.today) return null;

  const approved = p.requests
    .filter((r) => r.status === "approved")
    .map((r) => {
      const at = Date.parse(r.processed_at ?? r.created_at);
      return { type: r.type, days: Math.max(0, r.hold_days ?? 0), at, on: r.hold_start ?? kstDay(at) };
    })
    .sort((a, b) => a.on.localeCompare(b.on));
  // 환불 · 양도가 승인됐으면 그 전에 결제한 수강권은 이미 정리된 것
  const settledAt = Math.max(0, ...approved.filter((r) => r.type === "refund" || r.type === "transfer").map((r) => r.at));
  const holds = approved.filter((r) => (r.type === "hold" || r.type === "postpone") && r.days > 0);

  const live: Array<{ line: PassRefundLine; pass: PaidPass; last: string }> = [];
  for (const pass of p.passes) {
    const paidAt = Date.parse(pass.paidAt);
    if (paidAt <= settledAt) continue;
    let start = pass.start;
    let last = pass.end;
    let held = 0;
    for (const h of holds) {
      if (h.at < paidAt || h.on > last) continue; // 앞 수강권의 홀딩 · 이 수강권이 끝난 뒤의 홀딩
      last = addDays(last, h.days);
      if (h.on < start) start = addDays(start, h.days);
      // 이미 지나간 쉰 날만 뺀다 — 앞으로 쉴 날은 아직 안 쓴 날에 들어 있다
      else held += Math.min(h.days, Math.max(0, daysBetween(h.on, p.today)));
    }
    if (last < p.today) continue;
    const days = daysBetween(pass.start, pass.end) + 1;
    const used = Math.min(days, Math.max(0, daysBetween(start, p.today) - held));
    const noPenalty = start > p.today && daysBetween(kstDay(paidAt), p.today) <= COOLING_OFF_DAYS;
    const sum = calcRefund({ paid: pass.amount, normalDaily: normalMonthlyOf(pass.name) / 30, elapsedDays: used, ...(noPenalty ? { penaltyRate: 0 } : {}) });
    live.push({ pass, last, line: { ...sum, name: pass.name, start, days, held, noPenalty } });
  }
  if (!live.length) return null;
  live.sort((a, b) => (a.line.start < b.line.start ? -1 : 1));
  const first = live[0];
  const end = live[live.length - 1];
  if (addDays(memEnd, END_SLACK_DAYS) < end.pass.end) return null;

  const lines = live.map((x) => x.line);
  const sum = (f: (l: PassRefundLine) => number) => lines.reduce((s, l) => s + f(l), 0);
  return {
    lines,
    paid: sum((l) => l.paid),
    refund: sum((l) => l.refund),
    loss: sum((l) => l.loss),
    partial:
      (first.line.start > p.today && !!first.pass.prevEnd && first.pass.prevEnd >= p.today) ||
      daysBetween(end.last, memEnd) >= OTHER_PASS_DAYS,
  };
}

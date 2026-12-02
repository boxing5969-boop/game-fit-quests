// ─────────────────────────────────────────────────────────────
// 환불 정책 — 실제 결제금액 기준 일할 계산 (2026-12-03 대표님 「추천대로」).
//   환불액 = 결제금액 − (결제금액 ÷ 총일수 × 이용일수) − 위약금(결제금액의 10%) − 무료로 받은 장비(글러브 · 붕대, 있을 때)
//   = 대표님 2026-12-02 확정 환불 안내 멘트와 같은 식.
//   예전(~12/02)은 「정상가 재산정(할인 회수)」 — 이용분을 할인 전 정상가로 다시 계산했다. 체육시설법 시행령 [별표 3의2](2024 개정)는
//   이용료(= 실제 결제금액) 기준 일할 + 위약금 10% 를 정하고, 공정위도 2026-07 요가 · 필라테스 표준약관에서 실제 결제금액 기준을 못 박아
//   소비자원 조정에서 지기 쉬운 식이라 바꿨다. 할인 회수는 상품 구조(보너스 기간은 다 채운 뒤에 붙이기)로 한다 — 상품 설계 몫.
//   최초 결제 화면 · 환불 신청 화면 · 약관(gymPolicies) · 오삼코치(osamiFaq) 가 이 식을 함께 쓴다.
//   ⚠️ 실제 환불액을 정하는 경영리포트 환불계산기 · 회원 이용계약서 제2조도 같은 식으로 맞춰야 한다(저장소 밖).
// ─────────────────────────────────────────────────────────────

export const PENALTY_RATE = 0.1; // 위약금 10%
// 정상 1개월 이용요금 = 선릉역점 1개월권 실판매가(무제한·주5회 220,000원). 상품 정상가 미상 시 기준.
// 경영리포트 환불계산기(REGULAR_MONTHLY_PRICES)·회원 이용계약서 제2조와 같은 값 — 바꾸면 함께.
export const NORMAL_MONTHLY_DEFAULT = 220000;

export interface RefundBreakdown {
  paid: number; // 결제금액
  dailyRate: number; // 하루 값 = 결제금액 ÷ 총일수
  elapsedDays: number; // 이용일수
  usedAmount: number; // 이용분 = 하루 값 × 이용일수
  penalty: number; // 위약금
  gift: number; // 무료로 받은 장비
  refund: number; // 최종 환불액
  loss: number; // 결제금액 − 환불액
}

// 할인 전 정상가 하루 값 — 예전 정상가 재산정 식에서 쓰던 값. 지금은 화면 설명용으로만 남긴다.
export function normalDailyRate(normalPrice: number | null | undefined, durationDays: number): number {
  if (normalPrice && normalPrice > 0 && durationDays > 0) {
    const months = Math.max(1, Math.round(durationDays / 30));
    return normalPrice / months / 30;
  }
  return NORMAL_MONTHLY_DEFAULT / 30;
}

// 실제 결제금액 일할 환불: 결제금액 − 결제금액 ÷ 총일수 × 이용일수 − 위약금 − 증정품.
//   증정품 공제 = 대표님 환불 안내 「글러브 · 붕대」(무료로 받은 장비) — 수험생 할인 3개월+1개월(2026-11-30).
export function calcRefund(opts: {
  paid: number;
  totalDays: number;
  elapsedDays: number;
  penaltyRate?: number;
  giftDeduct?: number;
}): RefundBreakdown {
  const paid = Math.max(0, Math.round(opts.paid || 0));
  const total = Math.max(0, Math.round(opts.totalDays || 0));
  const rate = Math.max(0, opts.penaltyRate ?? PENALTY_RATE);
  const elapsed = Math.min(total || Infinity, Math.max(0, Math.round(opts.elapsedDays || 0)));
  const dailyRate = total > 0 ? paid / total : 0;
  const usedAmount = total > 0 ? Math.round(dailyRate * elapsed) : 0;
  const penalty = Math.round(paid * rate);
  const gift = Math.max(0, Math.round(opts.giftDeduct || 0));
  const refund = Math.max(0, paid - usedAmount - penalty - gift);
  return { paid, dailyRate, elapsedDays: elapsed, usedAmount, penalty, gift, refund, loss: paid - refund };
}

// 결제 전 시뮬레이션용 시점(개월). 약정 기간 안에서만 노출.
export const SIM_MONTHS = [1, 3, 6] as const;

export const wonKR = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;

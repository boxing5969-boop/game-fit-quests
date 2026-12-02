import { describe, expect, it } from "vitest";
import { calcRefund } from "./refundPolicy";

describe("환불 — 실제 결제금액 일할 (2026-12-03)", () => {
  it("대표님 확정 멘트 식: 결제금액 − 결제금액÷총일수×이용일수 − 10% − 장비", () => {
    // 수험생 3+1개월 540,000원 · 120일 · 30일 이용 · 장비 60,000원
    const r = calcRefund({ paid: 540_000, totalDays: 120, elapsedDays: 30, giftDeduct: 60_000 });
    expect(r.usedAmount).toBe(135_000);
    expect(r.penalty).toBe(54_000);
    expect(r.refund).toBe(291_000);
    expect(r.loss).toBe(249_000);
  });
  it("경계 — 0일 · 다 씀 · 총일수 넘김 · 0원 · 음수 위약률", () => {
    expect(calcRefund({ paid: 300_000, totalDays: 90, elapsedDays: 0 }).refund).toBe(270_000);
    expect(calcRefund({ paid: 300_000, totalDays: 90, elapsedDays: 90 }).refund).toBe(0);
    expect(calcRefund({ paid: 300_000, totalDays: 90, elapsedDays: 200 }).usedAmount).toBe(300_000);
    expect(calcRefund({ paid: 0, totalDays: 30, elapsedDays: 3 }).refund).toBe(0);
    expect(calcRefund({ paid: 1_000, totalDays: 30, elapsedDays: 0, penaltyRate: -0.5 }).refund).toBe(1_000);
  });
});

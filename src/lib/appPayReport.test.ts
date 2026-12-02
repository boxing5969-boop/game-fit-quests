import { describe, expect, it } from "vitest";
import { appPayFrom, appPayTo, appPayWhen, itemLine, phoneTail, sumAppPay, type AppPayRow } from "./appPayReport";

const NOW = Date.parse("2026-12-02T14:00:00Z"); // 한국 12/2 23:00

const row = (p: Partial<AppPayRow>): AppPayRow => ({
  id: "o", userId: "u1", memberName: "가", phoneTail: null, branch: "153복싱짐 선릉역점", productName: "3개월",
  amount: 100, listPrice: 100, mileageUsed: 0, status: "paid", at: "2026-12-01T00:00:00Z", paidAt: null, card: null,
  approval: null, paidByOther: false, items: [], ...p,
});

describe("앱 결제 모아 보기", () => {
  it("기간 — 한국 날짜 기준", () => {
    expect(appPayFrom("today", NOW)).toBe("2026-12-01T15:00:00.000Z");
    expect(appPayFrom("month", NOW)).toBe("2026-11-30T15:00:00.000Z");
    expect(appPayFrom("last_month", NOW)).toBe("2026-10-31T15:00:00.000Z");
    expect(appPayTo("last_month", NOW)).toBe("2026-11-30T15:00:00.000Z");
    expect(appPayFrom("all", NOW)).toBeNull();
    expect(appPayFrom("last_month", Date.parse("2026-01-10T00:00:00Z"))).toBe("2025-11-30T15:00:00.000Z");
  });

  it("합계 — 결제 완료만 금액 · 회원 수는 사람 수", () => {
    const s = sumAppPay([
      row({ amount: 300, mileageUsed: 10 }),
      row({ id: "b", amount: 200 }),
      row({ id: "c", userId: "u2", amount: 50 }),
      row({ id: "d", status: "canceled", amount: 70 }),
      row({ id: "e", status: "sent", amount: 999 }),
    ]);
    expect(s).toEqual({ paidCount: 3, paidAmount: 550, mileage: 10, members: 2, canceledCount: 1, canceledAmount: 70, pendingCount: 1 });
  });

  it("글 — 시각 · 전화 뒷자리 · 항목", () => {
    expect(appPayWhen("2026-12-02T06:05:00Z")).toBe("12/2(수) 오후 3:05");
    expect(appPayWhen("2026-12-01T15:30:00Z")).toBe("12/2(수) 오전 12:30");
    expect(phoneTail("010-1234-5678")).toBe("5678");
    expect(phoneTail("")).toBeNull();
    expect(itemLine({ kind: "membership", productName: "x", months: 3, amount: 1, startDate: "2026-12-03", endDate: "2027-03-02", reverted: false })).toBe("수강권 3개월 · 12/3~3/2");
    expect(itemLine({ kind: "locker", productName: "x", months: 1, amount: 1, startDate: null, endDate: null, reverted: true })).toBe("락카 1개월 (되돌림)");
  });
});

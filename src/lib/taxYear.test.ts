import { describe, expect, it } from "vitest";
import type { BizEntry } from "./bizLedger";
import type { SaleMark, TaxReceipt, TaxSaleRow } from "./taxReceipts";
import { cashState, prepYear, summarizeYear, yearMonths, yearSheets, yearText } from "./taxYear";

const row = (day: string, amount: number, method = "카드", src?: string): TaxSaleRow => ({ day, amount, method, src, member: "박비밀", product: "수강권" });
const cost = (month: string, cat: string, amount: number, o: Partial<BizEntry> = {}): BizEntry => ({
  id: month + cat, day: `${month}-05`, month, kind: "out", cat, amount, n: 1, party: "김비밀", memo: "", account: "", staff_id: null, staff_name: null, wht: null, source: "manual", ...o,
});
const M = ["2026-01", "2026-02", "2026-03", "2026-04"];
const raw = {
  sales: [
    { month: M[0], rows: [row("2026-01-02", 500_000), row("2026-01-23", 2_000_000, "이체"), row("2026-01-30", -100_000)] },
    { month: M[1], rows: [row("2026-02-02", 90_000, "", "app"), row("2026-02-03", 50_000, "현금")] },
    { month: M[2], rows: [] },
    { month: M[3], rows: [row("2026-04-02", 10_000)] },
  ],
  costs: [
    { month: M[0], entries: [cost(M[0], "bpay", 100), cost(M[0], "brent", 30), cost(M[0], "brent", 5, { kind: "back", id: "b" })] },
    { month: M[1], entries: [cost(M[1], "bpay", 100), cost(M[1], "brent", 30), cost(M[1], "subsidy", 7, { kind: "in" }), cost(M[1], "move", 999, { kind: "move" })] },
    { month: M[2], entries: [cost(M[2], "brent", 30, { memo: "확인 필요" })] },
    { month: M[3], entries: [] },
  ],
};
const mark = (note: string, o: Partial<SaleMark> = {}): SaleMark => ({ key: "2026-01-23|박비밀", state: "skip", amount: 2_000_000, receipt_id: null, note, ...o });
const rec: TaxReceipt = {
  id: "r", kind: "cash_biz", issued_on: "2026-12-28", amount: 70, buyer_name: "단체", buyer_no: "", approval_no: "Z1", memo: "", status: "issued", canceled_on: null, cancel_no: "", covered: 100, covered_n: 1,
};

describe("신고 준비", () => {
  it("준비할 해 — 5월까지는 지난해 · 오지 않은 달은 뺀다", () => {
    expect([prepYear("2026-12-29"), prepYear("2027-01-05"), prepYear("2027-05-31"), prepYear("2027-06-01")]).toEqual([2026, 2026, 2026, 2027]);
    expect(yearMonths(2026, "2027-01-05")).toHaveLength(12);
    expect(yearMonths(2026, "2026-03-05")).toEqual(M.slice(0, 3));
  });
  it("매출 합계 — 갈래를 더하면 합계 · 환불은 이미 뺀 금액", () => {
    const y = summarizeYear(2026, raw, new Map(), []);
    expect(y.sum).toMatchObject({ card: 410_000, app: 90_000, cash: 2_050_000, refund: -100_000, total: 2_550_000 });
    expect(y.sum.card + y.sum.app + y.sum.cash + y.sum.other).toBe(y.sum.total);
  });
  it("비용 — 돌려받음 빼고 · 이동과 수입은 넣지 않는다", () => {
    const y = summarizeYear(2026, raw, new Map(), []);
    expect(y.cost).toBe(285);
    expect(y.subsidy).toBe(7);
    expect(Object.values(y.costBy).reduce((a, b) => a + b, 0)).toBe(y.cost);
  });
  it("빠진 자료", () => {
    const t = summarizeYear(2026, raw, new Map(), [rec]).missing.join("\n");
    expect(t).toContain("3월 매출이 비어");
    expect(t).toContain("4월 비용이 비어");
    expect(t).toContain("3월 인건비가 안 보여요");
    expect(t).toContain("줄이 1개");
    expect(t).toContain("확인할 매출이 1건"); // 5만 원은 빼고
    expect(t).toContain("안 받은 30원");
    expect(summarizeYear(2026, { ...raw, costs: null }, new Map(), []).missing.join()).toContain("이어져 있지 않아");
  });
  it("현금 매출 표시", () => {
    const g = summarizeYear(2026, raw, new Map(), []).cash[0].g;
    expect([cashState(g, undefined), cashState(g, mark("끊었음")), cashState(g, mark("안 끊었음")), cashState(g, mark("확인 중")), cashState(g, mark("계약금"))]).toEqual(["none", "done", "no", "wait", "skip"]);
    expect(cashState(g, mark("", { state: "receipt", receipt_id: "r" }))).toBe("receipt");
    expect(cashState(g, mark("끊었음", { amount: 1 }))).toBe("none");
  });
  it("엑셀 · 글에 사람 이름이 없다 · 표 합계가 맞다", () => {
    const y = summarizeYear(2026, raw, new Map(), [rec]);
    const sh = yearSheets("점", y, [rec], "2026-12-29");
    expect(sh.map((s) => s.name)).toEqual(["매출", "비용", "현금 매출 · 영수증", "확인할 것"]);
    expect(JSON.stringify(sh) + yearText("점", y)).not.toMatch(/비밀/);
    const s = sh[0].rows;
    expect(s[s.length - 1][5]).toBe(s.slice(4, -1).reduce((t, r) => t + Number(r[5]), 0));
  });
});

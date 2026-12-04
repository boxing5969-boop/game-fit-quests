import { describe, expect, it } from "vitest";

import { buildPayStatement } from "./opsPayroll";
import {
  EMPLOYER_RATES_2026,
  employerInsurance,
  laborCostOf,
  profitBar,
  profitView,
  pt33,
  severanceAccrual,
  type LaborLine,
} from "./opsProfit";

// 지어낸 숫자만 (저장소는 공개)
const ALL_INS = { employment: true, pension: true, health: true };

describe("사업주 4대보험", () => {
  it("국민연금 · 건강 · 장기요양은 근로자 몫과 같고, 고용보험은 0.9% + 0.25%, 산재 · 임금채권은 모두", () => {
    const st = buildPayStatement({ basePay: 2_000_000, holidayPay: 0, freelance: false, insurance: ALL_INS, month: "2026-11", startDate: null });
    const e = employerInsurance(st, ALL_INS, "2026-11", null);
    expect(e.pension).toBe(st.insurance.pension);
    expect(e.health).toBe(st.insurance.health);
    expect(e.ltc).toBe(st.insurance.ltc);
    expect(e.employment).toBe(23_000); // 2,000,000 × 1.15%
    const r = EMPLOYER_RATES_2026;
    expect(e.accident).toBe(Math.floor((2_000_000 * (r.accident + r.commute + r.wageClaim)) / 10) * 10);
    expect(e.total).toBe(e.pension + e.health + e.ltc + e.employment + e.accident);
  });

  it("단시간(4대보험 미가입)도 산재 · 임금채권은 낸다 · 업무위탁은 없다", () => {
    const none = { employment: false, pension: false, health: false };
    const st = buildPayStatement({ basePay: 500_000, holidayPay: 0, freelance: false, insurance: none, month: "2026-11", startDate: null });
    const e = employerInsurance(st, none, "2026-11", null);
    expect(e.pension + e.health + e.employment).toBe(0);
    expect(e.accident).toBeGreaterThan(0);
    const fl = buildPayStatement({ basePay: 500_000, holidayPay: 0, freelance: true, insurance: none, month: "2026-11", startDate: null });
    expect(employerInsurance(fl, none, "2026-11", null).total).toBe(0);
  });

  it("입사한 달(1일 아님)은 국민연금 · 건강보험 없음", () => {
    const st = buildPayStatement({ basePay: 1_800_000, holidayPay: 0, freelance: false, insurance: ALL_INS, month: "2026-11", startDate: "2026-11-10" });
    const e = employerInsurance(st, ALL_INS, "2026-11", "2026-11-10");
    expect(e.pension).toBe(0);
    expect(e.health).toBe(0);
    expect(e.employment).toBeGreaterThan(0);
  });
});

describe("사업주 4대보험 — 두루누리", () => {
  it("국민연금 · 실업급여만 20% · 고용안정 0.25% 와 산재는 그대로", () => {
    const off = buildPayStatement({ basePay: 2_000_000, holidayPay: 0, freelance: false, insurance: ALL_INS, month: "2026-12-01", startDate: null });
    const on = buildPayStatement({ basePay: 2_000_000, holidayPay: 0, freelance: false, insurance: ALL_INS, month: "2026-12-01", startDate: null, durunuri: true });
    const a = employerInsurance(off, ALL_INS, "2026-12-01", null);
    const b = employerInsurance(on, ALL_INS, "2026-12-01", null);
    expect(b.pension).toBe(on.insurance.pension);
    expect(b.health).toBe(a.health);
    expect(b.accident).toBe(a.accident);
    expect(b.employment).toBe(3_600 + 5_000); // 실업급여 18,000 → 3,600 + 고용안정 5,000
    expect(a.employment).toBe(23_000);
  });
});

describe("퇴직금 적립", () => {
  it("주 15시간 이상 근로자만 세전의 1/12", () => {
    expect(severanceAccrual(1_200_000, 15 * 60, false)).toBe(100_000);
    expect(severanceAccrual(1_200_000, 10 * 60, false)).toBe(0);
    expect(severanceAccrual(1_200_000, 40 * 60, true)).toBe(0);
  });
});

const line = (p: Partial<LaborLine>): LaborLine => ({
  id: "x",
  name: "가",
  basePay: 0,
  holidayPay: 0,
  ptPay: 0,
  employer: { pension: 0, health: 0, ltc: 0, employment: 0, accident: 0, total: 0 },
  severance: 0,
  withheldTax: 0,
  ...p,
});

describe("인건비 합계", () => {
  it("세전 + 사업주 4대보험 + 퇴직금 — 대신 내는 세금은 더하지 않는다", () => {
    const l = laborCostOf([
      line({ id: "a", basePay: 1_000_000, holidayPay: 100_000, employer: { pension: 1, health: 2, ltc: 3, employment: 4, accident: 10, total: 20 }, severance: 50_000, withheldTax: 30_000 }),
      line({ id: "b", ptPay: 400_000, withheldTax: pt33(400_000) }),
    ]);
    expect(l.wages).toBe(1_500_000);
    expect(l.total).toBe(1_500_000 + 20 + 50_000);
    expect(l.withheldTax).toBe(30_000 + 13_200);
    expect(l.people).toBe(2);
  });
  it("PT 3.3%", () => {
    expect(pt33(400_000)).toBe(13_200);
    expect(pt33(123_456)).toBe(3_700 + 370);
  });
});

describe("매출 100원 중", () => {
  const rows = [
    { k: "bpay", label: "인건비", amount: 3_000_000 },
    { k: "brent", label: "임대료", amount: 2_000_000 },
    { k: "bad", label: "광고", amount: 500_000 },
    { k: "bfee", label: "세무 · 수수료", amount: 100_000 },
    { k: "bins", label: "4대보험", amount: 50_000 },
  ];

  it("근무 탭 인건비가 있으면 가계부 인건비 · 4대보험 줄을 빼고 '인건비' 한 칸으로", () => {
    const labor = laborCostOf([line({ basePay: 2_500_000, severance: 100_000 })]);
    const v = profitView({ sales: 10_000_000, rows, labor });
    expect(v.ledgerPayReplaced).toBe(3_050_000);
    expect(v.slices.map((s) => s.k)).toEqual(["labor", "brent", "bad", "bfee"]);
    expect(v.slices[0]).toMatchObject({ amount: 2_600_000, pct: 26 });
    expect(v.costTotal).toBe(2_600_000 + 2_000_000 + 500_000 + 100_000);
    expect(v.profit).toBe(10_000_000 - v.costTotal);
    expect(v.profitPct).toBe(48);
  });

  it("인건비 자료가 없는 달은 가계부 그대로", () => {
    const v = profitView({ sales: 10_000_000, rows, labor: null });
    expect(v.ledgerPayReplaced).toBe(0);
    expect(v.slices[0].k).toBe("bpay");
    expect(v.profit).toBe(4_350_000);
  });

  it("막대 — 작은 칸은 '그 밖'으로 · 남는 돈 칸 · 적자면 비용 합계가 100", () => {
    const v = profitView({ sales: 10_000_000, rows, labor: null });
    const b = profitBar(v);
    expect(b.segs.map((s) => s.k)).toEqual(["bpay", "brent", "bad", "rest"]);
    expect(b.profitWidth).toBeCloseTo(43.5);
    expect(b.segs.reduce((t, s) => t + s.width, 0) + b.profitWidth).toBeCloseTo(100);
    const loss = profitBar(profitView({ sales: 4_000_000, rows, labor: null }));
    expect(loss.loss).toBe(true);
    expect(loss.profitWidth).toBe(0);
    expect(loss.segs.reduce((t, s) => t + s.width, 0)).toBeCloseTo(100);
  });

  it("매출이 0 이면 % 없음", () => {
    const v = profitView({ sales: 0, rows, labor: null });
    expect(v.profitPct).toBeNull();
    expect(v.slices.every((s) => s.pct === null)).toBe(true);
  });
});

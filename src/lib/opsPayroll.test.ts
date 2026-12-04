import { describe, expect, it } from "vitest";
import { afterDurunuri, buildPayStatement, durunuriActive, durunuriEnd, estimateIncomeTax, floor10, holidayPayTotal, holidayWeeks, insuranceDeduction } from "./opsPayroll";

// 11월 2026 — 11/2(월) 입사 · 월~금 하루 6시간(주 30시간) · 시급 15,000원 (대표님 12/4 유현동 님 화면)
const novDays = () => {
  const out: { date: string; status: "ok" | "missing" | "none"; scheduledMin: number }[] = [];
  for (let d = 1; d <= 30; d++) {
    const date = `2026-11-${String(d).padStart(2, "0")}`;
    const wd = new Date(`${date}T00:00:00Z`).getUTCDay();
    const work = wd >= 1 && wd <= 5 && d >= 2;
    out.push({ date, status: work ? "ok" : "none", scheduledMin: work ? 360 : 0 });
  }
  return out;
};
const base = {
  month: "2026-11-01",
  today: "2026-12-04",
  holidayWeekday: 0,
  hourly: 15000,
  startDate: "2026-11-02",
  endDate: null,
  weeklyScheduledMinAt: () => 30 * 60,
};

describe("주휴수당", () => {
  it("주 30시간 · 개근 — 일요일 주휴 4주(11/8 · 15 · 22 · 29) × 90,000원 = 360,000원 · 11/1 주는 입사 전", () => {
    const w = holidayWeeks({ ...base, days: novDays() });
    expect(w.map((x) => x.holiday)).toEqual(["2026-11-01", "2026-11-08", "2026-11-15", "2026-11-22", "2026-11-29"]);
    expect(w[0].state).toBe("before_start");
    expect(w.slice(1).every((x) => x.state === "paid" && x.pay === 90000)).toBe(true);
    expect(holidayPayTotal(w)).toEqual({ earned: 360000, upcoming: 0 });
  });
  it("결근한 주는 주휴 없음", () => {
    const days = novDays().map((d) => (d.date === "2026-11-12" ? { ...d, status: "missing" as const } : d));
    const w = holidayWeeks({ ...base, days });
    const wk = w.find((x) => x.holiday === "2026-11-15")!;
    expect(wk.state).toBe("absent");
    expect(wk.absentDays).toEqual(["2026-11-12"]);
    expect(holidayPayTotal(w).earned).toBe(270000);
  });
  it("주 15시간 미만은 대상 아님 · 아직 안 온 주는 예정", () => {
    expect(holidayWeeks({ ...base, days: novDays(), weeklyScheduledMinAt: () => 14 * 60 }).every((x) => x.pay === 0)).toBe(true);
    const w = holidayWeeks({ ...base, today: "2026-11-20", days: novDays() });
    expect(holidayPayTotal(w)).toEqual({ earned: 180000, upcoming: 180000 });
  });
  it("토요일 주휴 — 한 주가 일~금으로 끊긴다(금액은 같음)", () => {
    const w = holidayWeeks({ ...base, holidayWeekday: 6, days: novDays() });
    expect(w[0]).toMatchObject({ holiday: "2026-11-07", from: "2026-11-01", to: "2026-11-06" });
    expect(w[0].state).toBe("before_start"); // 11/1(일)이 입사 전
  });
});

describe("4대보험", () => {
  const all = { employment: true, pension: true, health: true };
  it("213만 원 · 입사 다음 달 — 2026년 요율 · 10원 미만 버림", () => {
    const d = insuranceDeduction(2_130_000, all, "2026-12-01", "2026-11-02");
    expect(d).toMatchObject({ pension: 101170, health: 76570, ltc: 10060, employment: 19170, total: 206970, firstMonthSkip: false });
  });
  it("입사한 달(1일 아님)은 고용보험만", () => {
    const d = insuranceDeduction(2_130_000, all, "2026-11-01", "2026-11-02");
    expect(d).toMatchObject({ pension: 0, health: 0, ltc: 0, employment: 19170, firstMonthSkip: true });
  });
  it("1일 입사면 그 달부터 · 가입 안 한 보험은 0", () => {
    expect(insuranceDeduction(2_130_000, all, "2026-11-01", "2026-11-01").pension).toBe(101170);
    expect(insuranceDeduction(2_130_000, { employment: false, pension: false, health: false }, "2026-12-01", null).total).toBe(0);
  });
});

describe("소득세 예상 · 명세", () => {
  it("간이세액표 계산식 — 월 213만 · 1명이면 2만 원대 · 지방소득세 10%", () => {
    const t = estimateIncomeTax(2_130_000, 1);
    expect(t.income).toBeGreaterThan(15000);
    expect(t.income).toBeLessThan(30000);
    expect(t.local).toBe(floor10(t.income * 0.1));
    expect(estimateIncomeTax(1_000_000, 1).income).toBe(0);
    expect(estimateIncomeTax(2_130_000, 3).income).toBeLessThan(t.income);
  });
  it("11월 명세 — 세전 2,130,000 · 고용보험 + 소득세만", () => {
    const s = buildPayStatement({
      basePay: 1_770_000,
      holidayPay: 360_000,
      freelance: false,
      insurance: { employment: true, pension: true, health: true },
      month: "2026-11-01",
      startDate: "2026-11-02",
    });
    expect(s.gross).toBe(2_130_000);
    expect(s.insurance.total).toBe(19170);
    expect(s.net).toBe(2_130_000 - 19170 - s.incomeTax - s.localTax);
    expect(s.taxConfirmed).toBe(false);
  });
  it("확정한 달은 확정 금액 · 프리랜서는 3.3%", () => {
    const s = buildPayStatement({
      basePay: 1_770_000,
      holidayPay: 360_000,
      freelance: false,
      insurance: { employment: true, pension: true, health: true },
      month: "2026-11-01",
      startDate: "2026-11-02",
      confirm: { staff_id: "a", month: "2026-11-01", income_tax: 21000, local_tax: 2100, dependents: 1, note: null, confirmed_at: "x" },
    });
    expect(s).toMatchObject({ incomeTax: 21000, localTax: 2100, taxConfirmed: true, net: 2_130_000 - 19170 - 23100 });
    const f = buildPayStatement({ basePay: 1_000_000, holidayPay: 0, freelance: true, insurance: { employment: false, pension: false, health: false }, month: "2026-11-01", startDate: null });
    expect(f).toMatchObject({ incomeTax: 30000, localTax: 3000, net: 967000 });
  });
});

describe("두루누리 (2026-12-04 대표님 「체크하면 적용 · 안 하면 적용 안 함」)", () => {
  const all = { employment: true, pension: true, health: true };
  it("체크한 달부터 36개월만", () => {
    expect(durunuriActive("2026-12-01", "2026-12-01")).toBe(true);
    expect(durunuriActive("2026-11-01", "2026-12-01")).toBe(false);
    expect(durunuriActive("2029-11-01", "2026-12-01")).toBe(true);
    expect(durunuriActive("2029-12-01", "2026-12-01")).toBe(false);
    expect(durunuriActive("2026-12-01", null)).toBe(false);
    expect(durunuriEnd("2026-12-01")).toBe("2029-11");
  });
  it("국민연금 · 고용보험만 20% — 건강보험 · 장기요양은 그대로", () => {
    const off = insuranceDeduction(2_130_000, all, "2026-12-01", "2026-11-02");
    const on = insuranceDeduction(2_130_000, all, "2026-12-01", "2026-11-02", true);
    expect(on.pension).toBe(afterDurunuri(off.pension));
    expect(on.employment).toBe(afterDurunuri(off.employment));
    expect(on.health).toBe(off.health);
    expect(on.ltc).toBe(off.ltc);
    expect(on.durunuri).toBe(true);
    expect(on.durunuriSaved).toBe(off.total - on.total);
    expect(off.durunuriSaved).toBe(0);
    expect(afterDurunuri(101_170)).toBe(101_170 - 80_930);
  });
  it("명세 — 체크 안 하면 예전 그대로 · 체크하면 실수령이 는다", () => {
    const a = { basePay: 2_000_000, holidayPay: 0, freelance: false, insurance: all, month: "2026-12-01", startDate: "2026-10-01" };
    const off = buildPayStatement(a);
    const on = buildPayStatement({ ...a, durunuri: true });
    expect(on.net - off.net).toBe(on.insurance.durunuriSaved);
    expect(buildPayStatement({ ...a, durunuri: false }).net).toBe(off.net);
    // 업무위탁은 두루누리와 상관없음
    expect(buildPayStatement({ ...a, freelance: true, durunuri: true }).insurance.durunuri).toBe(false);
  });
});

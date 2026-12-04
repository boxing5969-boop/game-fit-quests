import { describe, expect, it } from "vitest";
import { buildPayTaxText, PAY_TAX_MAX_CHARS, type PayTaxInput } from "./opsPayTax";
import type { OpsRule, OpsStaff } from "./opsWork";

// 합성 데이터 — 실제 근무자 아님
const staff = (id: string, name: string, over: Partial<OpsStaff> = {}): OpsStaff => ({
  id, user_id: null, name, kind: "parttime", pay_type: "hourly", hourly_wage: 15000, monthly_salary: null,
  pt_freelancer: false, checkin_required: false, start_date: "2026-10-01", end_date: null, active: true, ...over,
});
const weekRules = (sid: string): OpsRule[] =>
  [1, 2, 3, 4, 5].map((wd) => ({ id: `${sid}-${wd}`, staff_id: sid, weekday: wd, start_time: "10:00", end_time: "16:00", valid_from: "2026-10-01", valid_to: null }));

const input = (n: number): PayTaxInput => {
  const list = Array.from({ length: n }, (_, i) => staff(`s${i}`, `가나${i}`));
  return { branch: "153복싱짐 시험점", month: "2026-11-01", today: "2026-12-04", staff: list, rules: list.flatMap((s) => weekRules(s.id)), entries: [], checkins: [], terms: [], confirms: [] };
};

describe("세무 담당자 급여 카톡 글", () => {
  it("두 명 — 이름 · 세전 · 실수령 · 합계 · PT 별도 안내", () => {
    const r = buildPayTaxText(input(2), "draft")!;
    expect(r.people).toBe(2);
    expect(r.text).toContain("11월 급여 내역 (초안)");
    expect(r.text).toContain("■ 가나0");
    expect(r.text).toContain("합계 2명");
    expect(r.text).toContain("PT 수당은 별도");
    expect(r.text.length).toBeLessThanOrEqual(PAY_TAX_MAX_CHARS);
    expect(r.gross).toBeGreaterThan(r.net);
  });
  it("확정 글은 제목에 (확정)", () => {
    expect(buildPayTaxText(input(1), "final")!.text).toContain("(확정)");
  });
  it("사람이 많아도 1,200자 안", () => {
    const r = buildPayTaxText(input(40), "draft")!;
    expect(r.text.length).toBeLessThanOrEqual(PAY_TAX_MAX_CHARS);
    expect(r.text).toContain("합계 40명");
  });
  it("근무자가 없으면 null", () => {
    expect(buildPayTaxText(input(0), "draft")).toBeNull();
  });
});

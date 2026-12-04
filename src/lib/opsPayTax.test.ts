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
    const r = buildPayTaxText(input(2))!;
    expect(r.people).toBe(2);
    expect(r.text).toContain("11월 급여 지급 내역");
    expect(r.text).toContain("입금 ");
    expect(r.text).toContain("■ 가나0");
    expect(r.text).toContain("합계 2명");
    expect(r.text).not.toContain("PT 수당");
    expect(r.text.length).toBeLessThanOrEqual(PAY_TAX_MAX_CHARS);
    expect(r.gross).toBeGreaterThan(r.net);
  });
  it("두루누리 체크한 사람 — 4대보험 줄에 (두루누리) · 체크 안 하면 그대로", () => {
    const ins = { employment: true, pension: true, health: true };
    const base = input(2);
    const withTerms = { ...base, terms: base.staff.map((s) => ({ staff_id: s.id, weekly_holiday: 0, insurance: ins })) };
    const plain = buildPayTaxText(withTerms)!;
    expect(plain.text).not.toContain("두루누리");
    const r = buildPayTaxText({ ...withTerms, durunuri: [{ staff_id: "s0", from_month: "2026-11-01" }] })!;
    expect(r.text).toContain("(두루누리)");
    expect(r.net).toBeGreaterThan(plain.net);
    // 지원 기간 전 달이면 적용 안 함
    const later = buildPayTaxText({ ...withTerms, durunuri: [{ staff_id: "s0", from_month: "2026-12-01" }] })!;
    expect(later.text).not.toContain("두루누리");
  });
  it("사람이 많아도 1,200자 안", () => {
    const r = buildPayTaxText(input(40))!;
    expect(r.text.length).toBeLessThanOrEqual(PAY_TAX_MAX_CHARS);
    expect(r.text).toContain("합계 40명");
  });
  it("PT 위탁 코치는 PT 수당 칸 · 3.3% · 총 입금", () => {
    const base = input(1);
    const coach = staff("c1", "마바", { kind: "freelancer", pay_type: "none", hourly_wage: null, pt_freelancer: true });
    const ev = (id: string) => ({ id, member_user_id: "u1", member_name: "합성회원", ticket_name: "PT 10회", before: 10, after: 9, used: 1, kind: "use", status: "auto", coach_staff_id: "c1", work_date: "2026-11-10", detected_at: "2026-11-10T10:00:00Z", note: null });
    const r = buildPayTaxText(
      {
        ...base,
        staff: [...base.staff, coach],
        pt: {
          events: [ev("e1"), ev("e2")] as never,
          members: [{ user_id: "u1", name: "합성회원", ticket: "PT 10회", remaining: 8, end_date: null, checked_at: null }] as never,
          rates: [{ team_size: 1, sessions: 10, session_rate: 30000, valid_from: "2026-01-01" }] as never,
        },
      },
      { revised: true },
    )!;
    expect(r.text).toContain("(수정본)");
    expect(r.text).toContain("[PT 수당 · 프리랜서 3.3%]");
    expect(r.text).toContain("■ 마바 PT 2회");
    expect(r.text).toContain("총 입금");
  });
  it("근무자가 없으면 null", () => {
    expect(buildPayTaxText(input(0))).toBeNull();
  });
});

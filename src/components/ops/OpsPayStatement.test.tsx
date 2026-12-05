import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import OpsPayStatement from "./OpsPayStatement";
import { buildPayStatement, type StaffPay } from "@/lib/opsPayroll";

vi.mock("@/services/opsPayService", () => ({
  useOpsPayConfirm: () => ({ mutate: vi.fn(), isPending: false }),
  useOpsDurunuriSet: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

// 지어낸 숫자만 (저장소는 공개)
const INS = { employment: true, pension: true, health: true };
const MONTH = "2026-12-01";

const payOf = (durunuri: boolean): StaffPay => ({
  fromContract: true,
  holidayWeekday: null,
  insurance: INS,
  weeks: [],
  statement: buildPayStatement({ basePay: 2_000_000, holidayPay: 0, freelance: false, insurance: INS, month: MONTH, startDate: null, durunuri }),
  durunuriFrom: durunuri ? MONTH : null,
});

const view = (pay: StaffPay, canConfirm: boolean) =>
  render(
    <OpsPayStatement pay={pay} staffId="s1" month={MONTH} today="2027-01-10" creditedHours={0} hourlyWage={null} canConfirm={canConfirm} />,
  );

describe("급여 명세 — 두루누리는 대표님 · 회계매니저에게만 (2026-12-05)", () => {
  it("코치님 화면 — '두루누리' 글자가 없고, 공제는 줄어든 실제 금액 · 요율 % 도 붙이지 않는다", () => {
    const pay = payOf(true);
    const { container } = view(pay, false);
    expect(container.textContent).not.toMatch(/두루누리|80%/);
    expect(screen.queryByText("국민연금 4.75%")).toBeNull();
    expect(screen.queryByText("고용보험 0.9%")).toBeNull();
    expect(screen.getByText("국민연금")).toBeInTheDocument();
    expect(screen.getByText("고용보험")).toBeInTheDocument();
    // 실수령은 두루누리를 넣은 실제 금액
    expect(pay.statement.net).toBeGreaterThan(payOf(false).statement.net);
    expect(container.textContent).toContain(pay.statement.net.toLocaleString("ko-KR"));
  });

  it("대표님 · 회계매니저 화면 — 체크 칸 · '두루누리 80% 지원' · 줄어든 금액 안내", () => {
    const { container } = view(payOf(true), true);
    expect(screen.getByRole("checkbox", { name: /두루누리 지원/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getAllByText("두루누리 80% 지원")).toHaveLength(2);
    expect(screen.getByText("국민연금 4.75%")).toBeInTheDocument();
    expect(container.textContent).toMatch(/근로자 공제 .* 줄었어요/);
  });

  it("두루누리가 없는 코치님은 요율 % 그대로", () => {
    view(payOf(false), false);
    expect(screen.getByText("국민연금 4.75%")).toBeInTheDocument();
    expect(screen.getByText("고용보험 0.9%")).toBeInTheDocument();
  });
});

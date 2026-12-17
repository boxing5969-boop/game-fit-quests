import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import RentalAddOns from "./RentalAddOns";

// 2026-12-17 대표님 「5개월 등록한 사람들은 운동복결재 하려고하면 … 결제하지않으셔도 이용가능하다고 안내」 → 안내 + 결제 막기
describe("RentalAddOns — 서비스 줄", () => {
  const base = {
    maxMonths: 5,
    unitPrice: { sportswear: 10000, locker: 10000 },
    currentEnd: { sportswear: null, locker: null },
    today: "2026-12-17",
  };

  it("수강권 결제 창: 서비스 줄(운동복)은 담기 단추 없이 안내만 · 락카는 그대로 고를 수 있다", () => {
    const onChange = vi.fn();
    render(
      <RentalAddOns
        {...base}
        mode="addon"
        value={{ sportswear: 0, locker: 0 }}
        onChange={onChange}
        membership={{ months: 5, days: 150 }}
        gifts={{ sportswear: "5개월 등록 혜택 · 결제 없이 5개월 이용해요" }}
      />,
    );
    expect(screen.getByText("5개월 등록 혜택 · 결제 없이 5개월 이용해요")).toBeTruthy();
    expect(screen.getByText("무료")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "운동복 쓰기" })).toBeNull();
    // 락카는 「쓸게요」로 5개월 — 운동복은 0 그대로
    fireEvent.click(screen.getAllByRole("button", { name: "쓸게요" })[0]);
    expect(onChange).toHaveBeenLastCalledWith({ sportswear: 0, locker: 5 });
  });

  it("렌탈 탭: 서비스 기간이 남은 줄은 개월 고르기 없이 안내만", () => {
    render(
      <RentalAddOns
        {...base}
        mode="standalone"
        maxMonths={12}
        value={{ sportswear: 0, locker: 0 }}
        onChange={vi.fn()}
        gifts={{ sportswear: "5개월 등록 혜택으로 5월 21일까지 결제 없이 이용 중이에요" }}
      />,
    );
    expect(screen.getByText("5개월 등록 혜택으로 5월 21일까지 결제 없이 이용 중이에요")).toBeTruthy();
    expect(screen.queryByLabelText("운동복 1개월 더하기")).toBeNull();
    expect(screen.getByLabelText("락카 1개월 더하기")).toBeTruthy();
  });

  it("서비스가 없으면 예전처럼 운동복도 고른다", () => {
    render(
      <RentalAddOns {...base} mode="addon" value={{ sportswear: 0, locker: 0 }} onChange={vi.fn()} membership={{ months: 5, days: 150 }} />,
    );
    expect(screen.getByRole("group", { name: "운동복 쓰기" })).toBeTruthy();
    expect(screen.queryByText("무료")).toBeNull();
  });
});

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import FeedbackShots from "./FeedbackShots";

const SHOTS = [
  { path: "u/fb_1_1.jpg", url: "https://example.test/1.jpg" },
  { path: "u/fb_1_2.jpg", url: "https://example.test/2.jpg" },
];

describe("오류 신고 사진 보기 (2026-12-05)", () => {
  it("사진이 없으면 아무것도 안 그린다", () => {
    const { container } = render(<FeedbackShots shots={undefined} />);
    expect(container.innerHTML).toBe("");
  });

  it("작게 보이고 누르면 크게 · 다음 · 닫기", () => {
    render(<FeedbackShots shots={SHOTS} />);
    expect(screen.getByRole("list", { name: "신고 사진 2장" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "신고 사진 2 크게 보기" }));
    const dlg = screen.getByRole("dialog", { name: "신고 사진 크게 보기" });
    expect(dlg).toHaveTextContent("2 / 2");
    expect(screen.getByAltText("신고 사진 2")).toHaveAttribute("src", SHOTS[1].url);
    fireEvent.click(screen.getByRole("button", { name: "다음 사진" }));
    expect(screen.getByAltText("신고 사진 1")).toHaveAttribute("src", SHOTS[0].url);
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

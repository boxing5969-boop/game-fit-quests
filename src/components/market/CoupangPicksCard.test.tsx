import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import CoupangPicksCard from "./CoupangPicksCard";
import { COUPANG_COPY, COUPANG_PICKS, coupangPriceFresh } from "@/data/coupangPicks";

describe("쿠팡 추천 칸", () => {
  it("링크 — 파트너스 짧은 주소 · 겹침 없음", () => {
    for (const p of COUPANG_PICKS) expect(p.url, p.id).toMatch(/^https:\/\/link\.coupang\.com\/a\/[A-Za-z0-9]+$/);
    expect(new Set(COUPANG_PICKS.map((p) => p.url)).size).toBe(COUPANG_PICKS.length);
    expect(new Set(COUPANG_PICKS.map((p) => p.id)).size).toBe(COUPANG_PICKS.length);
  });

  it("글 — 광고 · 수수료를 밝히고 최저가라고 쓰지 않는다", () => {
    expect(COUPANG_COPY.ad).toMatch(/^광고/);
    expect(COUPANG_COPY.ad).toContain("수수료를 받아요");
    const all = [...Object.values(COUPANG_COPY), ...COUPANG_PICKS.flatMap((p) => [p.name, p.use])].join(" ");
    expect(all).not.toMatch(/최저가|최고|압도적|무조건|—|–/);
  });

  it("화면 — 광고 표시가 상품보다 먼저 · 새 창 · sponsored · 7일 안에만 가격", () => {
    const { unmount } = render(<CoupangPicksCard today="2026-12-31" />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(COUPANG_PICKS.length);
    const ad = screen.getByText(COUPANG_COPY.ad);
    expect(ad.compareDocumentPosition(links[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const a of links) {
      expect(a).toHaveAttribute("target", "_blank");
      expect(a.getAttribute("rel")).toContain("sponsored");
    }
    expect(screen.getByText("3,960원")).toBeInTheDocument();
    unmount();
    render(<CoupangPicksCard today="2027-01-01" />);
    expect(screen.queryByText("3,960원")).toBeNull();
    expect(coupangPriceFresh("2026-12-23")).toBe(false);
    expect(coupangPriceFresh("")).toBe(false);
  });
});

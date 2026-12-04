import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { writeFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// 🎥 홈 「링 영상」 — 우리 지점에 링 카메라가 있으면 「● 지금 찍기」 · 「끝나고 받기」 (2026-12-03 밤 · 문서 64)

const state = vi.hoisted(() => ({ on: true }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/services/ringcamOn", () => ({ useRingRecOn: () => state.on }));

import HomeRingRecCard from "./HomeRingRecCard";

const Where = () => {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{`${pathname}${search}`}</p>;
};

const renderCard = () =>
  render(
    <MemoryRouter initialEntries={["/home"]}>
      <Routes>
        <Route path="/home" element={<HomeRingRecCard />} />
        <Route path="/missions" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

describe("HomeRingRecCard", () => {
  beforeEach(() => {
    state.on = true;
  });

  it("링 카메라 지점이면 큰 단추 두 개 · 「지금 찍기」 → 훈련 탭 지금 찍기 칸", () => {
    renderCard();
    const dir = process.env.SNAP_DIR;
    if (dir) writeFileSync(`${dir}/home-card.html`, document.body.innerHTML);
    expect(screen.getByText(/찍고 3~7분 뒤에 봐요/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /지금 찍기/ }));
    expect(screen.getByTestId("where")).toHaveTextContent("/missions?selfrec=live");
  });

  it("오른쪽 위 「내 영상 ›」 → 훈련 영상 창 「내 영상」 칸 (12-04)", () => {
    renderCard();
    fireEvent.click(screen.getByRole("button", { name: "내 영상" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/missions?sparvid=mine");
  });

  it("「끝나고 받기」 → 받기 칸", () => {
    renderCard();
    fireEvent.click(screen.getByRole("button", { name: "끝나고 받기" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/missions?selfrec=after");
  });

  it("링 카메라가 없는 지점은 아무것도 안 그린다", () => {
    state.on = false;
    const { container } = renderCard();
    expect(container).toBeEmptyDOMElement();
  });
});

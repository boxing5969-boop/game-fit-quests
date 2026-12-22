import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { writeFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// 🎥 홈 「링 영상」 — 우리 지점에 링 카메라가 있으면 「● 지금 찍기」 · 「끝나고 받기」 (2026-12-03 밤 · 문서 64)

const state = vi.hoisted(() => ({ power: false, on: true, ready: true }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/services/ringcamOn", () => ({ useRingRecOn: () => state.on, useRingReady: () => state.ready, useRingCanPower: (off: boolean) => off && state.power }));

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
    state.ready = true;
    state.power = false;
  });

  it("링 카메라 지점이면 「찍기」 → 훈련 탭 찍기 창", () => {
    renderCard();
    const dir = process.env.SNAP_DIR;
    if (dir) writeFileSync(`${dir}/home-card.html`, document.body.innerHTML);
    expect(screen.getByText(/찍고 3~7분 뒤에 봐요/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "찍기" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/missions?selfrec=live");
  });

  it("「내 영상 보기」 → 훈련 영상 창 「내 영상」 칸 (12-04)", () => {
    renderCard();
    fireEvent.click(screen.getByRole("button", { name: "내 영상 보기" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/missions?sparvid=mine");
  });

  it("링 카메라가 꺼져 있으면 「찍기」 → 휴대폰 카메라", () => {
    state.ready = false;
    renderCard();
    expect(screen.getByText(/지금은 휴대폰으로 찍어요/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "찍기" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/missions?selfrec=phone");
  });

  it("꺼져 있어도 켤 수 있는 코치님은 「링 카메라 켜기」가 있는 찍기 창으로 (12/22)", () => {
    state.ready = false;
    state.power = true;
    renderCard();
    expect(screen.getByText(/링 카메라가 꺼져 있어요/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "찍기" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/missions?selfrec=live");
  });

  it("링 카메라가 없는 지점은 아무것도 안 그린다", () => {
    state.on = false;
    const { container } = renderCard();
    expect(container).toBeEmptyDOMElement();
  });
});

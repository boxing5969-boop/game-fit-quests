import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// 전체 메뉴 「링 카메라」 칸 → `/missions?ringcam=1` → 링 카메라 창 (2026-12-02 · 타이머에서 옮김)

const state = vi.hoisted(() => ({ user: { id: "u1" } as { id: string } | null }));

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock("./RingCameraCard", () => ({ default: () => <div>카메라 카드</div> }));
vi.mock("./MittSoundRow", () => ({ default: ({ who }: { who?: string }) => <div>소리 동의 {who}</div> }));

import RingCameraEntry from "./RingCameraEntry";

const Where = () => {
  const { search } = useLocation();
  return <p data-testid="where">{search}</p>;
};

const renderAt = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <RingCameraEntry />
      <Where />
    </MemoryRouter>,
  );

describe("RingCameraEntry", () => {
  beforeEach(() => {
    state.user = { id: "u1" };
  });

  it("주소에 ringcam 이 없으면 아무것도 안 그린다", () => {
    renderAt("/missions");
    expect(screen.queryByRole("dialog", { name: "링 카메라" })).toBeNull();
  });

  it("?ringcam=1 이면 창을 열고 주소에서 지운다", async () => {
    renderAt("/missions?ringcam=1");
    expect(await screen.findByRole("dialog", { name: "링 카메라" })).toBeInTheDocument();
    expect(screen.getByText("카메라 카드")).toBeInTheDocument();
    expect(screen.getByText("소리 동의 coach")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("where").textContent).not.toContain("ringcam"));
  });

  it("닫기를 누르면 창이 닫힌다", async () => {
    renderAt("/missions?ringcam=1");
    fireEvent.click(await screen.findByRole("button", { name: "닫기" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "링 카메라" })).toBeNull());
  });

  it("[경기 영상 보기]는 창을 닫고 스파링 기록 › 오늘 경기(?timer=spar)로 넘긴다", async () => {
    renderAt("/missions?ringcam=1");
    fireEvent.click(await screen.findByRole("button", { name: /경기 영상 보기/ }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "링 카메라" })).toBeNull());
    expect(screen.getByTestId("where").textContent).toContain("timer=spar");
  });

  it("로그인 전이면 열지 않는다", () => {
    state.user = null;
    renderAt("/missions?ringcam=1");
    expect(screen.queryByRole("dialog", { name: "링 카메라" })).toBeNull();
  });
});

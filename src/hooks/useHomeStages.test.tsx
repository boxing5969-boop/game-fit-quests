import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetHomeStages, useHomeStages, WATCH_AFTER_MS } from "./useHomeStages";

let hit: (() => void) | null = null;
class IO {
  constructor(cb: (e: { isIntersecting: boolean }[]) => void) {
    hit = () => cb([{ isIntersecting: true }]);
  }
  observe() {}
  disconnect() {}
}

const Home = ({ all = false, back = true }: { all?: boolean; back?: boolean }) => {
  const { below, far, farRef } = useHomeStages(all, back);
  return (
    <div>
      <p>첫 화면</p>
      {below && <p>아래 칸</p>}
      {below && !far && <div ref={farRef} />}
      {far && <p>먼 칸</p>}
    </div>
  );
};

describe("홈 나눠 그리기 (2026-12-23)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("IntersectionObserver", IO);
    hit = null;
    resetHomeStages();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("첫 화면 → 아래 칸 → 근처로 내려오면 먼 칸", () => {
    render(<Home />);
    expect(screen.queryByText("아래 칸")).toBeNull();
    act(() => void vi.advanceTimersByTime(400));
    expect(screen.getByText("아래 칸")).toBeTruthy();
    expect(screen.queryByText("먼 칸")).toBeNull();
    act(() => void vi.advanceTimersByTime(WATCH_AFTER_MS));
    expect(screen.queryByText("먼 칸")).toBeNull();
    act(() => hit?.());
    expect(screen.getByText("먼 칸")).toBeTruthy();
  });

  it("손을 대면 기다리지 않고 재기 시작한다", () => {
    render(<Home />);
    act(() => void vi.advanceTimersByTime(400));
    expect(hit).toBeNull();
    act(() => void window.dispatchEvent(new Event("scroll")));
    expect(hit).not.toBeNull();
  });

  it("알림 링크로 오거나, 이 창에서 이미 다 그린 뒤 뒤로 가기로 오면 처음부터 다 그린다", () => {
    const a = render(<Home all />);
    expect(screen.getByText("먼 칸")).toBeTruthy();
    a.unmount();
    render(<Home />);
    expect(screen.getByText("먼 칸")).toBeTruthy();
  });

  it("이미 다 그렸어도 메뉴로 오면(맨 위부터) 다시 나눠 그린다 — 누른 뒤 바로 바뀌게 (2026-12-30)", () => {
    render(<Home all />).unmount();
    render(<Home back={false} />);
    expect(screen.getByText("첫 화면")).toBeTruthy();
    expect(screen.queryByText("아래 칸")).toBeNull();
    act(() => void vi.advanceTimersByTime(400));
    expect(screen.getByText("아래 칸")).toBeTruthy();
    expect(screen.queryByText("먼 칸")).toBeNull();
    act(() => void window.dispatchEvent(new Event("scroll")));
    act(() => hit?.());
    expect(screen.getByText("먼 칸")).toBeTruthy();
  });

  it("IntersectionObserver 가 없으면 기다리지 않는다", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    render(<Home />);
    act(() => void vi.advanceTimersByTime(400));
    expect(screen.getByText("먼 칸")).toBeTruthy();
  });
});

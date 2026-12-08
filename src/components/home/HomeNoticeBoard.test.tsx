import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OsNotice } from "@/lib/osContent";
import HomeNoticeBoard from "./HomeNoticeBoard";

const { state, navigate } = vi.hoisted(() => ({
  state: { data: undefined as OsNotice[] | undefined },
  navigate: vi.fn(),
}));
vi.mock("@/services/osContentService", () => ({ useOsNotices: () => ({ data: state.data }) }));
vi.mock("react-router-dom", async (orig) => ({ ...(await orig<typeof import("react-router-dom")>()), useNavigate: () => navigate }));

const notice = (id: string, title: string, extra: Partial<OsNotice> = {}): OsNotice => ({
  id,
  branch_id: null,
  title,
  body: "본문",
  pinned: false,
  publish_at: new Date(Date.now() - 60_000).toISOString(),
  end_at: null,
  updated_at: new Date().toISOString(),
  scope: "branch",
  ...extra,
});
const show = () =>
  render(
    <MemoryRouter initialEntries={["/home"]}>
      <HomeNoticeBoard />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.useFakeTimers();
  navigate.mockClear();
  state.data = undefined;
});
afterEach(() => {
  vi.useRealTimers();
});

describe("홈 공지 광고판 (2026-12-08 대표님 「카카오톡처럼 광고판을 만들어 공지사항을 전달하자」)", () => {
  it("고정 공지가 먼저 · 4초마다 다음 공지 · 몇 번째인지", () => {
    state.data = [
      notice("a", "샤워실 온수, 이제 끊기지 않아요"),
      notice("b", "1월 23일 대회, 153복싱짐 전 지점이 같이 나가요", { pinned: true, scope: "all" }),
    ];
    show();
    const region = screen.getByRole("region", { name: "공지 광고판" });
    expect(region).toHaveTextContent("고정 공지");
    expect(region).toHaveTextContent("전 지점");
    expect(region).toHaveTextContent("1월 23일 대회, 153복싱짐 전 지점이 같이 나가요");
    expect(region).toHaveTextContent("1/2");
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(region).toHaveTextContent("샤워실 온수, 이제 끊기지 않아요");
    expect(region).toHaveTextContent("2/2");
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(region).toHaveTextContent("1월 23일 대회");
  });

  it("누르면 그 공지가 열린다", () => {
    state.data = [notice("n-1", "휴관 안내")];
    show();
    fireEvent.click(screen.getByRole("button", { name: "공지 열기: 휴관 안내" }));
    expect(navigate).toHaveBeenCalledWith("/notices/n-1");
  });

  it("옆으로 밀면 다음 공지 — 민 뒤에는 열리지 않는다", () => {
    state.data = [notice("x", "첫째 공지", { pinned: true }), notice("y", "둘째 공지")];
    show();
    const btn = screen.getByRole("button", { name: "공지 열기: 첫째 공지" });
    fireEvent.touchStart(btn, { touches: [{ clientX: 200 }] });
    fireEvent.touchEnd(btn, { changedTouches: [{ clientX: 120 }] });
    fireEvent.click(btn);
    expect(navigate).not.toHaveBeenCalled();
    expect(screen.getByRole("region", { name: "공지 광고판" })).toHaveTextContent("둘째 공지");
  });

  it("띄울 공지가 없거나(빈 목록 · 불러오지 못함) 하나뿐이면 — 없으면 아무것도 · 하나면 넘김 표시 없이", () => {
    state.data = [];
    const { unmount } = show();
    expect(screen.queryByRole("region", { name: "공지 광고판" })).toBeNull();
    unmount();
    state.data = undefined;
    const second = show();
    expect(screen.queryByRole("region", { name: "공지 광고판" })).toBeNull();
    second.unmount();
    state.data = [notice("only", "하나뿐인 공지")];
    show();
    const region = screen.getByRole("region", { name: "공지 광고판" });
    expect(region).toHaveTextContent("하나뿐인 공지");
    expect(region.textContent).not.toMatch(/\d\/\d/);
  });
});

import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { writeFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// 🎥 훈련 영상 줄 — 12-03 밤 대표님 「간편하게 … 직관적이고」: 작은 [찍기·받기] 대신 큰 단추 「● 지금 찍기」 · 「끝나고 받기」
//    → 링 영상 창을 그 칸으로 바로 연다 (docs/features/64-스파링-영상.md)

const state = vi.hoisted(() => ({ self: { available: true, checked_in: true } as Record<string, unknown> | null }));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, role: "member", profile: { name: "이용희", nickname: "" } }),
}));
vi.mock("@/services/sparringVideoService", () => {
  const empty = () => ({ data: [], isFetched: true, isSuccess: true, refetch: vi.fn() });
  return {
    useMySparringVideos: empty,
    useSharedVideos: empty,
    useReported: () => ({ data: [], isFetched: true, isSuccess: false }),
    useFeedbackRequests: () => ({ data: [], isFetched: true, isSuccess: false }),
    usePosterUrls: () => ({ data: {} }),
    useSelfStatus: () => ({ data: state.self, isLoading: false, isError: false, error: null, refetch: vi.fn() }),
  };
});
vi.mock("./SelfRecordSheet", () => ({
  default: ({ open, initialMode }: { open: boolean; initialMode: string | null }) =>
    open ? <div data-testid="rec-sheet">{initialMode ?? "none"}</div> : null,
}));
vi.mock("./YoutubeKeepRow", () => ({ default: () => null }));
vi.mock("./MittSoundRow", () => ({ default: () => null }));
vi.mock("./SparringVideoSheet", () => ({ default: () => null }));
vi.mock("./VideoUploadSheet", () => ({ default: () => null }));

import SparringVideoEntry from "./SparringVideoEntry";

const snap = (name: string) => {
  const dir = process.env.SNAP_DIR;
  if (dir) writeFileSync(`${dir}/${name}.html`, document.body.innerHTML);
};

const renderEntry = (url = "/missions") =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <SparringVideoEntry />
    </MemoryRouter>,
  );

describe("SparringVideoEntry — 큰 단추 두 개", () => {
  beforeEach(() => {
    state.self = { available: true, checked_in: true };
  });

  it("링 카메라 지점이면 「● 지금 찍기」 · 「끝나고 받기」 — 누르면 그 칸으로 연다", () => {
    renderEntry();
    snap("entry");
    fireEvent.click(screen.getByRole("button", { name: /지금 찍기/ }));
    expect(screen.getByTestId("rec-sheet")).toHaveTextContent("live");
  });

  it("「끝나고 받기」는 받기 칸으로", () => {
    renderEntry();
    fireEvent.click(screen.getByRole("button", { name: /끝나고 받기/ }));
    expect(screen.getByTestId("rec-sheet")).toHaveTextContent("after");
  });

  it("목록 창 위에도 같은 단추", () => {
    renderEntry();
    fireEvent.click(screen.getByRole("button", { name: /훈련 영상/ }));
    const dialog = screen.getByRole("dialog", { name: "훈련 영상" });
    snap("entry-list");
    fireEvent.click(within(dialog).getByRole("button", { name: /지금 찍기/ }));
    expect(screen.getByTestId("rec-sheet")).toHaveTextContent("live");
  });

  it("홈 · 전체 메뉴 「영상 찍기」 주소(?selfrec=live · after)로 들어오면 그 칸으로 바로 연다", () => {
    const { unmount } = renderEntry("/missions?selfrec=live");
    expect(screen.getByTestId("rec-sheet")).toHaveTextContent("live");
    unmount();
    renderEntry("/missions?selfrec=after");
    expect(screen.getByTestId("rec-sheet")).toHaveTextContent("after");
  });

  it("알림 주소(?selfrec=<요청 id>)는 칸을 정하지 않는다", () => {
    renderEntry("/missions?selfrec=r9");
    expect(screen.getByTestId("rec-sheet")).toHaveTextContent("none");
  });

  it("링 카메라가 없는 지점은 큰 단추 없이 「+ 올리기」만", () => {
    state.self = { available: false };
    renderEntry();
    expect(screen.queryByRole("button", { name: /지금 찍기/ })).toBeNull();
    expect(screen.getByRole("button", { name: /올리기/ })).toBeInTheDocument();
  });
});

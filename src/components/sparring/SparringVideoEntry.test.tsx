import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { writeFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// 🎥 훈련 영상 줄 — 12-03 밤 대표님 「간편하게 … 직관적이고」: 작은 [찍기·받기] 대신 큰 단추 「● 지금 찍기」 · 「끝나고 받기」
//    → 링 영상 창을 그 칸으로 바로 연다 (docs/features/64-스파링-영상.md)

const state = vi.hoisted(() => ({
  ready: true, power: false,
  self: { available: true, checked_in: true } as Record<string, unknown> | null,
  mine: [] as Record<string, unknown>[],
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, role: "member", profile: { name: "이용희", nickname: "" } }),
}));
vi.mock("@/services/sparringVideoService", () => {
  const empty = () => ({ data: [], isFetched: true, isSuccess: true, refetch: vi.fn() });
  return {
    useMySparringVideos: () => ({ data: state.mine, isFetched: true, isSuccess: true, refetch: vi.fn() }),
    useSharedVideos: empty,
    useReported: () => ({ data: [], isFetched: true, isSuccess: false }),
    useFeedbackRequests: () => ({ data: [], isFetched: true, isSuccess: false }),
    usePosterUrls: () => ({ data: {} }),
    useSelfStatus: () => ({ data: state.self, isLoading: false, isError: false, error: null, refetch: vi.fn() }),
  };
});
vi.mock("@/services/ringcamOn", () => ({ useRingReady: () => state.ready, useRingCanPower: (off: boolean) => off && state.power }));
vi.mock("./SelfRecordSheet", () => ({
  default: ({ open, initialMode }: { open: boolean; initialMode: string | null }) =>
    open ? <div data-testid="rec-sheet">{initialMode ?? "none"}</div> : null,
}));
vi.mock("./YoutubeKeepRow", () => ({ default: () => null }));
vi.mock("./MittSoundRow", () => ({ default: () => null }));
vi.mock("./SparringVideoSheet", () => ({ default: () => null }));
vi.mock("./VideoUploadSheet", () => ({
  default: ({ open, camera }: { open: boolean; camera?: boolean }) => (open ? <div data-testid="upload">{camera ? "camera" : "pick"}</div> : null),
}));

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

describe("SparringVideoEntry — 단추 하나", () => {
  beforeEach(() => {
    state.self = { available: true, checked_in: true };
    state.mine = [];
    state.ready = true;
  });

  it("링 카메라 지점이면 「영상 찍기」 하나 — 누르면 찍기 창", () => {
    renderEntry();
    snap("entry");
    fireEvent.click(screen.getByRole("button", { name: "영상 찍기" }));
    expect(screen.getByTestId("rec-sheet")).toHaveTextContent("live");
  });

  it("링 카메라가 꺼져 있으면 「휴대폰으로 찍기」 → 휴대폰 카메라 창", () => {
    state.ready = false;
    renderEntry();
    fireEvent.click(screen.getByRole("button", { name: "휴대폰으로 찍기" }));
    expect(screen.getByTestId("upload")).toHaveTextContent("camera");
  });

  it("꺼져 있어도 켤 수 있는 코치님은 찍기 창(「링 카메라 켜기」)으로 (12/22)", () => {
    state.ready = false;
    state.power = true;
    renderEntry();
    expect(screen.queryByRole("button", { name: "휴대폰으로 찍기" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /영상 찍기/ }));
    expect(screen.getByTestId("rec-sheet")).toHaveTextContent("live");
    state.power = false;
  });

  it("홈에서 ?selfrec=phone 으로 들어오면 휴대폰 카메라 창", () => {
    renderEntry("/missions?selfrec=phone");
    expect(screen.getByTestId("upload")).toHaveTextContent("camera");
  });

  it("목록 창 위에도 같은 단추 · 찍은 것은 「만드는 중」으로 바로 보인다", () => {
    const row = { kind: "mitt", start_at: "2026-12-22T17:00:00+09:00", end_at: "", status: "accepted", mine: true, other_name: null, holder_name: null, created_at: "", expires_at: "", film_ok: true, match_status: "done", audio: null };
    state.self = { available: true, checked_in: true, after: [
      { ...row, id: "a1", video_id: null },
      { ...row, id: "a2", video_id: "v1" },
      { ...row, id: "a3", video_id: null, film_ok: false },
    ] };
    renderEntry();
    fireEvent.click(screen.getByRole("button", { name: /훈련 영상/ }));
    const dialog = screen.getByRole("dialog", { name: "훈련 영상" });
    snap("entry-list");
    expect(within(dialog).getAllByText(/영상을 만들고 있어요/)).toHaveLength(1);
    fireEvent.click(within(dialog).getByRole("button", { name: "영상 찍기" }));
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

  it("전체 메뉴 「내 영상」(?sparvid=mine)으로 들어오면 목록이 「내 영상」 칸으로 열린다 (12-04)", () => {
    renderEntry("/missions?sparvid=mine");
    const dialog = screen.getByRole("dialog", { name: "훈련 영상" });
    expect(within(dialog).getByRole("tab", { name: /내 영상/ })).toHaveAttribute("aria-selected", "true");
    expect(within(dialog).getByText(/위 단추로 찍으면 여기에 모여요/)).toBeInTheDocument();
  });

  it("내 영상이 있으면 그 목록 — 링 영상 · 피드백 수가 보인다", () => {
    const base = { provider: "storage", external_id: "x", title: null, branch: "153복싱짐 선릉역점", match_code: null, rounds: null,
      my_share_ok: false, others_share_ok: null, poster_path: null, status: "ready" };
    state.mine = [
      { ...base, video_id: "v1", kind: "mitt", recorded_at: "2026-12-04T09:31:00+09:00", opponent_name: null, comment_count: 0 },
      { ...base, video_id: "v2", kind: "sparring", recorded_at: "2026-12-03T21:40:00+09:00", opponent_name: "김민수", comment_count: 2 },
    ];
    renderEntry("/missions?sparvid=mine");
    const dialog = screen.getByRole("dialog", { name: "훈련 영상" });
    snap("entry-mine");
    expect(within(dialog).getByRole("tab", { name: "내 영상 2" })).toHaveAttribute("aria-selected", "true");
    expect(within(dialog).getByText("이용희 vs 김민수")).toBeInTheDocument();
    expect(within(dialog).getByText("코치 피드백 2")).toBeInTheDocument();
  });

  it("링 카메라가 없는 지점도 「휴대폰으로 찍기」", () => {
    state.self = { available: false };
    renderEntry();
    fireEvent.click(screen.getByRole("button", { name: "휴대폰으로 찍기" }));
    expect(screen.getByTestId("upload")).toHaveTextContent("camera");
  });
});

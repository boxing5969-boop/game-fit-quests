import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RingCamera } from "@/services/sparringVideoService";

// 스파링 기록 칸 맨 위 「링 카메라」 카드 (2026-12-01) — 상태 · 사진 · [지금 화면 보기] · [10초 영상 보기]

const state = vi.hoisted(() => ({
  cameras: [] as unknown[],
  isError: false,
  snapshot: null as string | null,
  clipUrl: null as string | null,
  asked: [] as string[],
  askedClip: [] as string[],
  askedRec: [] as string[],
  yt: null as unknown,
  ytTested: 0,
  watched: 0,
}));

vi.mock("@/services/sparringVideoService", () => ({
  SPARVID_KEY: ["153sparvid"],
  useRingCameras: () => ({ data: { cameras: state.cameras, now: new Date().toISOString() }, isError: state.isError }),
  useRingPower: () => ({ data: { cameras: state.cameras, now: new Date().toISOString() } }),
  useRingSnapshot: () => ({ data: state.snapshot, isLoading: false }),
  useRingClipUrl: () => ({ data: state.clipUrl, isError: false, refetch: vi.fn() }),
  // 「지금 보는 중」 알리기(2026-12-09 문서 85) — 카드가 열리면 바로 한 번
  watchRingCameras: async () => {
    state.watched += 1;
  },
  requestRingSnapshot: async (branch: string) => {
    state.asked.push(branch);
    return { id: 9, status: "pending", requested_at: new Date().toISOString(), reused: false };
  },
  requestRingClip: async (branch: string) => {
    state.askedClip.push(branch);
    return { id: 10, kind: "clip", status: "pending", requested_at: new Date().toISOString(), reused: false };
  },
  requestRingRecord: async (branch: string) => {
    state.askedRec.push(branch);
    return { id: 11, kind: "record_on", status: "pending", requested_at: new Date().toISOString(), reused: false };
  },
  // 유튜브 자동 보관(2026-12-02) — 카드 맨 아래 · 전체관리자만
  useYtAdminStatus: () => ({ data: state.yt }),
  ytConnectUrl: async () => "https://accounts.google.com/o/oauth2/v2/auth?x=1",
  ytTest: async () => {
    state.ytTested += 1;
    return { ok: true, processing: "processed", deleted: true, ms: 21_000 };
  },
  ytDisconnect: async () => undefined,
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import RingCameraCard from "./RingCameraCard";

const cam = (over: Partial<RingCamera> = {}): RingCamera => ({
  branch: "153복싱짐 선릉역점",
  branch_code: "sunreung",
  agent: "1.1",
  seen_at: new Date(Date.now() - 3_000).toISOString(),
  recording: false,
  info: { disk_free_gb: 99.7, camera: { zoom: "1 (manual)", exposure: "-8 (auto)" }, camera_app_open: false },
  snapshot_at: new Date(Date.now() - 60_000).toISOString(),
  snapshot_source: "카메라",
  snapshot_width: 1280,
  request: null,
  ...over,
});

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <RingCameraCard />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("링 카메라 카드", () => {
  beforeEach(() => {
    state.cameras = [];
    state.isError = false;
    state.snapshot = null;
    state.clipUrl = null;
    state.asked = [];
    state.askedClip = [];
    state.askedRec = [];
    state.yt = null;
    state.ytTested = 0;
  });

  it("볼 카메라가 없거나 오류면 아무것도 안 그린다", () => {
    const { container } = show();
    expect(container).toBeEmptyDOMElement();
    state.cameras = [cam()];
    state.isError = true;
    const r = show();
    expect(r.container).toBeEmptyDOMElement();
  });

  it("켜진 도우미 · 사진 · 아래 한 줄 · 단추", () => {
    state.cameras = [cam()];
    state.snapshot = "AAAA";
    show();
    expect(screen.getByText("링 카메라 · 선릉역점")).toBeInTheDocument();
    expect(screen.getByText("녹화 꺼짐")).toBeInTheDocument();
    expect(screen.getByAltText("링 카메라 지금 화면")).toHaveAttribute("src", "data:image/jpeg;base64,AAAA");
    expect(screen.getByText("남은 디스크 100GB · 줌 1 · 노출 자동")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "지금 화면 보기" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "10초 영상 보기" })).toBeEnabled();
    expect(screen.getByText(/사진과 영상은 최신 1개씩만 남고/)).toBeInTheDocument();
  });

  it("녹화 중이면 빨간 표시", () => {
    state.cameras = [cam({ recording: true })];
    show();
    expect(screen.getByText("● 녹화 중")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "링 카메라 켜기" })).toBeNull();
  });

  it("녹화가 꺼져 있으면 「링 카메라 켜기」 → 요청하고 기다린다 (12/22)", async () => {
    state.cameras = [cam()];
    show();
    fireEvent.click(screen.getByRole("button", { name: "링 카메라 켜기" }));
    await waitFor(() => expect(state.askedRec).toEqual(["153복싱짐 선릉역점"]));
    expect(await screen.findByText("켜는 중…")).toBeInTheDocument();
  });

  it("카메라가 노트북에 안 잡히면 USB 안내 · 노트북이 꺼져 있으면 단추 막힘", () => {
    state.cameras = [cam({ info: { devices: { camera: false, mic: false } } })];
    show();
    expect(screen.getByText(/카메라 USB를 다시 꽂아 주세요/)).toBeInTheDocument();
    state.cameras = [cam({ seen_at: null })];
    show();
    expect(screen.getAllByRole("button", { name: "링 카메라 켜기" })[1]).toBeDisabled();
  });

  it("꺼진 도우미는 얼마 전 · 단추 막힘 · 안내", () => {
    state.cameras = [cam({ seen_at: new Date(Date.now() - 5 * 60_000).toISOString() })];
    show();
    expect(screen.getByText("도우미 꺼짐 · 5분 전")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "지금 화면 보기" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "10초 영상 보기" })).toBeDisabled();
    expect(screen.getByText(/노트북이 꺼져 있어요/)).toBeInTheDocument();
  });

  it("사진이 없으면 안내 · 누르면 요청하고 기다린다", async () => {
    state.cameras = [cam({ snapshot_at: null })];
    show();
    expect(screen.getByText("아직 사진이 없어요 · 아래 단추를 눌러 주세요")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "지금 화면 보기" }));
    await waitFor(() => expect(state.asked).toEqual(["153복싱짐 선릉역점"]));
    expect(await screen.findByText("사진 찍는 중…")).toBeInTheDocument();
    expect(screen.getByText("노트북에서 찍어서 올려요")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "10초 영상 보기" })).toBeDisabled();
  });

  it("10초 영상 보기를 누르면 영상을 요청하고 기다린다", async () => {
    state.cameras = [cam()];
    show();
    fireEvent.click(screen.getByRole("button", { name: "10초 영상 보기" }));
    await waitFor(() => expect(state.askedClip).toEqual(["153복싱짐 선릉역점"]));
    expect(state.asked).toEqual([]);
    expect(await screen.findByText("영상 만드는 중…")).toBeInTheDocument();
    expect(screen.getByText("노트북이 10초를 찍어서 올려요 · 20초쯤 걸려요")).toBeInTheDocument();
  });

  it("사진보다 새 영상이 있으면 영상을 먼저 · 사진 보기로 바꿀 수 있다", () => {
    state.cameras = [
      cam({
        snapshot_at: new Date(Date.now() - 120_000).toISOString(),
        clip: { at: new Date(Date.now() - 30_000).toISOString(), source: "녹화 파일", seconds: 10, bytes: 600000, width: 1280, height: 720 },
      }),
    ];
    state.snapshot = "AAAA";
    state.clipUrl = "https://example.test/clip.mp4?token=x";
    const { container } = show();
    const video = container.querySelector("video");
    expect(video).not.toBeNull();
    expect(video).toHaveAttribute("src", "https://example.test/clip.mp4?token=x");
    expect(video).toHaveAttribute("poster", "data:image/jpeg;base64,AAAA");
    expect(screen.getByText(/10초 영상 · 녹화 파일에서/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "사진 보기" }));
    expect(container.querySelector("video")).toBeNull();
    expect(screen.getByAltText("링 카메라 지금 화면")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "영상 다시 보기" }));
    expect(container.querySelector("video")).not.toBeNull();
  });

  it("영상보다 새 사진이면 사진을 먼저 · 영상 주소를 받는 중이면 안내", () => {
    state.cameras = [
      cam({
        snapshot_at: new Date(Date.now() - 10_000).toISOString(),
        clip: { at: new Date(Date.now() - 90_000).toISOString(), source: "카메라", seconds: 10, bytes: 600000, width: 1280, height: 720 },
      }),
    ];
    state.snapshot = "AAAA";
    const { container } = show();
    expect(container.querySelector("video")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "영상 다시 보기" }));
    expect(screen.getByText("영상을 불러오는 중…")).toBeInTheDocument();
  });

  it("카드를 열면 도우미에게 「보는 중」을 알린다(보는 동안만 4초마다 연락 · 12/09)", () => {
    state.watched = 0;
    show();
    expect(state.watched).toBe(1);
  });

  it("영상을 찍는 동안(가져간 요청)은 연락이 늦어도 켜진 것으로 본다", () => {
    const picked = new Date(Date.now() - 40_000).toISOString();
    state.cameras = [
      cam({
        // 켜짐 기준(75초)을 넘긴 마지막 연락 — 가져간 요청(90초 안) 때문에 켜진 것으로 본다
        seen_at: new Date(Date.now() - 100_000).toISOString(),
        request: { id: 10, kind: "clip", status: "working", requested_at: picked, picked_at: picked, done_at: null, note: null },
      }),
    ];
    show();
    expect(screen.getByText("녹화 꺼짐")).toBeInTheDocument();
  });

  it("유튜브 자동 보관 — 전체관리자만 · 카메라가 없어도 · 시험 올리기", async () => {
    state.yt = { can: false };
    const hidden = show();
    expect(hidden.container).toBeEmptyDOMElement();
    hidden.unmount();

    state.yt = { can: true, status: "off" };
    const off = show();
    expect(screen.getByText("유튜브 자동 보관")).toBeInTheDocument();
    expect(screen.getByText("연결 안 됨")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "153 채널 연결하기" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "시험 올리기" })).toBeNull();
    off.unmount();

    state.yt = {
      can: true,
      status: "ok",
      channel_title: "153복싱",
      waiting: 2,
      today: 3,
      consented: 4,
      jobs: { uploading: 0, processing: 1, done: 5, failed: 0, deleted: 0 },
    };
    show();
    expect(screen.getByText("연결됨 · 153복싱")).toBeInTheDocument();
    expect(screen.getByText(/올릴 영상 2 · 처리 중 1 · 보관 중 5 · 실패 0/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "시험 올리기" }));
    await waitFor(() => expect(screen.getByText(/시험 통과/)).toBeInTheDocument());
    expect(state.ytTested).toBe(1);
  });
});

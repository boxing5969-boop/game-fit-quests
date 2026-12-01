import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RingCamera } from "@/services/sparringVideoService";

// 스파링 기록 칸 맨 위 「링 카메라」 카드 (2026-12-01) — 상태 · 사진 · [지금 화면 보기]

const state = vi.hoisted(() => ({
  cameras: [] as unknown[],
  isError: false,
  snapshot: null as string | null,
  asked: [] as string[],
}));

vi.mock("@/services/sparringVideoService", () => ({
  SPARVID_KEY: ["153sparvid"],
  useRingCameras: () => ({ data: { cameras: state.cameras, now: new Date().toISOString() }, isError: state.isError }),
  useRingSnapshot: () => ({ data: state.snapshot, isLoading: false }),
  requestRingSnapshot: async (branch: string) => {
    state.asked.push(branch);
    return { id: 9, status: "pending", requested_at: new Date().toISOString(), reused: false };
  },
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
      <RingCameraCard />
    </QueryClientProvider>,
  );

describe("링 카메라 카드", () => {
  beforeEach(() => {
    state.cameras = [];
    state.isError = false;
    state.snapshot = null;
    state.asked = [];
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
    expect(screen.getByText("도우미 켜짐")).toBeInTheDocument();
    expect(screen.getByAltText("링 카메라 지금 화면")).toHaveAttribute("src", "data:image/jpeg;base64,AAAA");
    expect(screen.getByText("남은 디스크 100GB · 줌 1 · 노출 자동")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "지금 화면 보기" })).toBeEnabled();
  });

  it("녹화 중이면 빨간 표시", () => {
    state.cameras = [cam({ recording: true })];
    show();
    expect(screen.getByText("● 녹화 중")).toBeInTheDocument();
  });

  it("꺼진 도우미는 얼마 전 · 단추 막힘 · 안내", () => {
    state.cameras = [cam({ seen_at: new Date(Date.now() - 5 * 60_000).toISOString() })];
    show();
    expect(screen.getByText("도우미 꺼짐 · 5분 전")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "지금 화면 보기" })).toBeDisabled();
    expect(screen.getByText(/노트북 도우미가 꺼져 있어요/)).toBeInTheDocument();
  });

  it("사진이 없으면 안내 · 누르면 요청하고 기다린다", async () => {
    state.cameras = [cam({ snapshot_at: null })];
    show();
    expect(screen.getByText("아직 사진이 없어요 · 아래 단추를 눌러 주세요")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "지금 화면 보기" }));
    await waitFor(() => expect(state.asked).toEqual(["153복싱짐 선릉역점"]));
    expect(await screen.findByText("노트북에서 찍는 중…")).toBeInTheDocument();
  });
});

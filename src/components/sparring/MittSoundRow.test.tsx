import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

// 🔊 영상 소리 동의 줄 — 12-04 링 소리 스위치(app_settings sparvid_ring_audio)가 꺼진 지점은 숨긴다 (docs/features/64-스파링-영상.md)

const state = vi.hoisted(() => ({ data: null as Record<string, unknown> | null }));
vi.mock("@/services/sparringVideoService", () => ({
  SPARVID_KEY: ["153sparvid"],
  setAudioConsent: vi.fn(),
  useAudioMy: () => ({ data: state.data }),
}));

import MittSoundRow from "./MittSoundRow";

const renderRow = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MittSoundRow />
    </QueryClientProvider>,
  );

describe("MittSoundRow", () => {
  beforeEach(() => {
    state.data = null;
  });

  it("링 소리 스위치가 꺼진 지점은 아무것도 안 그린다(동의가 켜져 있어도)", () => {
    state.data = { on: true, sparring: true, can: true, staff: false, ring_audio: false };
    const { container } = renderRow();
    expect(container).toBeEmptyDOMElement();
  });

  it("켜진 지점은 동의 줄이 보인다", () => {
    state.data = { on: false, sparring: false, can: true, staff: false, ring_audio: true };
    renderRow();
    expect(screen.getByText("영상 소리도 담기")).toBeInTheDocument();
  });

  it("옛 서버(ring_audio 없음)는 예전처럼 보인다", () => {
    state.data = { on: false, sparring: false, can: true, staff: false };
    renderRow();
    expect(screen.getByText("영상 소리도 담기")).toBeInTheDocument();
  });
});

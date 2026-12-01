import { describe, expect, it } from "vitest";
import { agentOnline, agoLabel, cameraLine, ringWaitResult, secondsSince, shortBranch, sourceLabel } from "./ringCamera";
import type { RingCamera } from "@/services/sparringVideoService";

const cam = (over: Partial<RingCamera> = {}): RingCamera => ({
  branch: "153복싱짐 선릉역점",
  branch_code: "sunreung",
  agent: "1.1",
  seen_at: null,
  recording: false,
  info: null,
  snapshot_at: null,
  snapshot_source: null,
  snapshot_width: null,
  request: null,
  ...over,
});

describe("링 카메라 카드", () => {
  const now = new Date("2026-12-01T07:00:00Z").getTime();

  it("지점 이름을 짧게", () => {
    expect(shortBranch("153복싱짐 선릉역점")).toBe("선릉역점");
    expect(shortBranch("칠금점")).toBe("칠금점");
  });

  it("도우미 켜짐 = 30초 안 연락", () => {
    expect(agentOnline("2026-12-01T06:59:40Z", now)).toBe(true);
    expect(agentOnline("2026-12-01T06:59:20Z", now)).toBe(false);
    expect(agentOnline(null, now)).toBe(false);
    expect(secondsSince("2026-12-01T06:58:00Z", now)).toBe(120);
  });

  it("얼마 전", () => {
    expect(agoLabel(null)).toBe("연결된 적 없음");
    expect(agoLabel(42)).toBe("42초 전");
    expect(agoLabel(600)).toBe("10분 전");
    expect(agoLabel(7200)).toBe("2시간 전");
    expect(agoLabel(172800)).toBe("2일 전");
  });

  it("아래 한 줄 — 디스크 · 줌 · 노출 · 카메라 앱", () => {
    expect(
      cameraLine({ disk_free_gb: 53.6, camera: { zoom: "1 (manual)", exposure: "-8 (auto)" }, camera_app_open: true }),
    ).toBe("남은 디스크 54GB · 줌 1 · 노출 자동 · 카메라 앱 열림(녹화 · 사진 때 닫힘)");
    expect(cameraLine({ camera: { exposure: "-7 (manual)" } })).toBe("노출 -7");
    expect(cameraLine({ camera: { error: "x" } })).toBe("");
    expect(cameraLine(null)).toBe("");
  });

  it("사진 출처", () => {
    expect(sourceLabel("녹화 파일")).toBe("녹화 파일에서");
    expect(sourceLabel("카메라")).toBe("카메라에서");
    expect(sourceLabel(null)).toBe("");
  });

  it("지금 화면 기다리기 — done · 새 사진 · 실패 · 30초", () => {
    const w = { branch: "153복싱짐 선릉역점", id: 7, requestedAt: "2026-12-01T06:59:55Z", startedMs: now - 5_000 };
    expect(ringWaitResult(cam({ request: { id: 7, status: "working", requested_at: w.requestedAt, done_at: null, note: null } }), w, now).kind).toBe("waiting");
    expect(ringWaitResult(cam({ request: { id: 7, status: "done", requested_at: w.requestedAt, done_at: null, note: null } }), w, now).kind).toBe("done");
    expect(ringWaitResult(cam({ snapshot_at: "2026-12-01T06:59:58Z" }), w, now).kind).toBe("done");
    expect(ringWaitResult(cam({ snapshot_at: "2026-12-01T06:50:00Z" }), w, now).kind).toBe("waiting");
    const f = ringWaitResult(cam({ request: { id: 7, status: "fail", requested_at: w.requestedAt, done_at: null, note: "카메라를 다른 프로그램이 쓰는 중이에요" } }), w, now);
    expect(f).toEqual({ kind: "fail", note: "카메라를 다른 프로그램이 쓰는 중이에요" });
    expect(ringWaitResult(cam({ request: { id: 6, status: "expired", requested_at: w.requestedAt, done_at: null, note: null } }), w, now).kind).toBe("waiting");
    expect(ringWaitResult(cam(), { ...w, startedMs: now - 31_000 }, now).kind).toBe("timeout");
  });
});

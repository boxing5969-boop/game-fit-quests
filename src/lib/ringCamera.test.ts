import { describe, expect, it } from "vitest";
import {
  agentOnline,
  agentWorking,
  agoLabel,
  cameraLine,
  clipIsNewer,
  clipLabel,
  ringWaitResult,
  secondsSince,
  shortBranch,
  sourceLabel,
} from "./ringCamera";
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

  it("도우미 켜짐 = 75초 안 연락(평소 30초마다 · 12/09)", () => {
    expect(agentOnline("2026-12-01T06:59:00Z", now)).toBe(true);
    expect(agentOnline("2026-12-01T06:58:40Z", now)).toBe(false);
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
    expect(ringWaitResult(cam(), { ...w, startedMs: now - 45_000 }, now).kind).toBe("waiting");
    expect(ringWaitResult(cam(), { ...w, startedMs: now - 51_000 }, now).kind).toBe("timeout");
  });

  it("10초 영상 기다리기 — 요청 목록에서 내 번호 · 새 영상 · 실패 기본 글 · 75초", () => {
    const w = { branch: "153복싱짐 선릉역점", id: 10, requestedAt: "2026-12-01T06:59:50Z", startedMs: now - 10_000, what: "clip" as const };
    const snap = { id: 11, kind: "snapshot" as const, status: "done" as const, requested_at: "2026-12-01T06:59:55Z", done_at: null, note: null };
    const mine = { id: 10, kind: "clip" as const, status: "working" as const, requested_at: w.requestedAt, done_at: null, note: null };
    // 사진 요청이 마지막이어도 내 영상 요청을 찾는다 · 새 사진은 영상 끝이 아니다
    expect(ringWaitResult(cam({ request: snap, requests: [snap, mine], snapshot_at: "2026-12-01T06:59:58Z" }), w, now).kind).toBe("waiting");
    expect(ringWaitResult(cam({ request: snap, requests: [snap, { ...mine, status: "done" }] }), w, now).kind).toBe("done");
    expect(
      ringWaitResult(cam({ clip: { at: "2026-12-01T06:59:59Z", source: "카메라", seconds: 10, bytes: 1, width: 1280, height: 720 } }), w, now).kind,
    ).toBe("done");
    expect(ringWaitResult(cam({ requests: [{ ...mine, status: "fail" }] }), w, now)).toEqual({ kind: "fail", note: "노트북에서 영상을 만들지 못했어요" });
    expect(ringWaitResult(cam(), { ...w, startedMs: now - 40_000 }, now).kind).toBe("waiting");
    expect(ringWaitResult(cam(), { ...w, startedMs: now - 100_000 }, now).kind).toBe("waiting");
    expect(ringWaitResult(cam(), { ...w, startedMs: now - 106_000 }, now).kind).toBe("timeout");
  });

  it("영상을 찍는 중이면 켜진 것으로 · 영상 한 줄 · 더 새것", () => {
    const working = { id: 10, kind: "clip" as const, status: "working" as const, requested_at: "2026-12-01T06:59:00Z", picked_at: "2026-12-01T06:59:20Z", done_at: null, note: null };
    expect(agentWorking(cam({ request: working }), now)).toBe(true);
    expect(agentWorking(cam({ request: { ...working, picked_at: "2026-12-01T06:57:00Z" } }), now)).toBe(false);
    expect(agentWorking(cam({ request: { ...working, status: "done" } }), now)).toBe(false);
    expect(agentWorking(cam(), now)).toBe(false);
    expect(clipLabel({ at: "x", source: "녹화 파일", seconds: 10, bytes: null, width: null, height: null })).toBe("10초 영상 · 녹화 파일에서");
    expect(clipLabel({ at: "x", source: null, seconds: null, bytes: null, width: null, height: null })).toBe("10초 영상");
    expect(clipLabel(null)).toBe("");
    const clip = { at: "2026-12-01T06:59:00Z", source: null, seconds: 10, bytes: null, width: null, height: null };
    expect(clipIsNewer({ clip, snapshot_at: "2026-12-01T06:58:00Z" })).toBe(true);
    expect(clipIsNewer({ clip, snapshot_at: "2026-12-01T06:59:30Z" })).toBe(false);
    expect(clipIsNewer({ clip, snapshot_at: null })).toBe(true);
    expect(clipIsNewer({ clip: null, snapshot_at: null })).toBe(false);
  });
});

describe("녹화 켜기 기다림 (12/22)", () => {
  const at = new Date(1_000_000).toISOString();
  const w = { branch: "b", id: 7, requestedAt: at, startedMs: 1_000_000, what: "record" as const };
  const c = (o: object) => ({ recording: false, snapshot_at: new Date(1_005_000).toISOString(), requests: [], ...o }) as never;
  it("새 사진이 와도 끝나지 않고 · 녹화 중이 되면 끝 · 실패 이유 · 시간 넘김", () => {
    expect(ringWaitResult(c({}), w, 1_010_000).kind).toBe("waiting");
    expect(ringWaitResult(c({ recording: true }), w, 1_010_000).kind).toBe("done");
    expect(ringWaitResult(c({ requests: [{ id: 7, status: "fail", note: "USB" }] }), w, 1_010_000)).toEqual({ kind: "fail", note: "USB" });
    expect(ringWaitResult(c({}), w, 1_200_000).kind).toBe("timeout");
  });
});

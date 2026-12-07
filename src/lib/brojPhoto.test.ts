import { describe, expect, it } from "vitest";
import {
  BROJ_CONSENT_LINES,
  BROJ_PHOTO_CONSENT_VERSION,
  BROJ_PHOTO_MAX,
  BROJ_STATE_TEXT,
  brojState,
  brojSubmitError,
  outputSize,
  squareCrop,
} from "./brojPhoto";

describe("출입문(브로제이) 얼굴 사진 — 자르기", () => {
  it("얼굴이 가운데면 얼굴 상자의 2.2배 정사각형", () => {
    const c = squareCrop({ x: 1180, y: 600, width: 200, height: 200 }, 2560, 1920);
    expect(c.size).toBe(440);
    expect(c.sx).toBe(1060);
    // 가운데 y = 700 - 20(조금 위) - 220
    expect(c.sy).toBe(460);
  });

  it("화면 가장자리 얼굴은 화면 안으로 밀어 넣는다", () => {
    const c = squareCrop({ x: 0, y: 0, width: 150, height: 150 }, 640, 480);
    expect(c.sx).toBe(0);
    expect(c.sy).toBe(0);
    const r = squareCrop({ x: 560, y: 420, width: 80, height: 60 }, 640, 480);
    expect(r.sx + r.size).toBeLessThanOrEqual(640);
    expect(r.sy + r.size).toBeLessThanOrEqual(480);
  });

  it("얼굴이 아주 크면 한 변은 화면의 짧은 쪽까지", () => {
    const c = squareCrop({ x: 100, y: 40, width: 400, height: 420 }, 640, 480);
    expect(c.size).toBe(480);
    expect(c.sy).toBe(0);
  });

  it("내보낼 크기는 줄이기만 한다", () => {
    expect(outputSize(1200)).toBe(BROJ_PHOTO_MAX);
    expect(outputSize(440)).toBe(440);
  });
});

describe("출입문 사진 — 상태 · 글", () => {
  it("상태 고르기", () => {
    expect(brojState(null)).toBe("none");
    expect(brojState({ eligible: true, sent_at: null, pending: false, uploaded_at: null, withdraw_requested: false })).toBe("none");
    expect(brojState({ eligible: true, sent_at: "x", pending: true, uploaded_at: null, withdraw_requested: false })).toBe("pending");
    expect(brojState({ eligible: true, sent_at: "x", pending: false, uploaded_at: "y", withdraw_requested: false })).toBe("done");
    expect(brojState({ eligible: true, sent_at: "x", pending: false, uploaded_at: "y", withdraw_requested: true })).toBe("withdraw");
  });

  it("동의 줄 네 칸(항목 · 쓰는 곳 · 보관 · 거부) · 판 이름", () => {
    expect(BROJ_CONSENT_LINES.map((l) => l.label)).toEqual(["수집 항목", "쓰는 곳", "보관", "거부"]);
    expect(BROJ_PHOTO_CONSENT_VERSION).toBe("broj-photo-2026-12-07");
    expect(Object.keys(BROJ_STATE_TEXT)).toHaveLength(4);
  });

  it("서버 오류 코드 → 회원 글", () => {
    expect(brojSubmitError("NOT_ELIGIBLE")).toContain("명단");
    expect(brojSubmitError("ERROR: TOO_MANY")).toContain("내일");
    expect(brojSubmitError("PHOTO_FORMAT")).toContain("다시 찍어");
    expect(brojSubmitError(undefined)).toContain("보내지 못했어요");
  });
});

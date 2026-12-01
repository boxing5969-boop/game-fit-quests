import { describe, expect, it } from "vitest";
import {
  FACE_CONSENT_LINES,
  FACE_CONSENT_VERSION,
  FACE_BURST,
  FACE_GUIDE,
  FRAME_HINT,
  averageDescriptor,
  cameraErrorText,
  descriptorDistance,
  enrolledDayText,
  frameCheck,
  poseHint,
  poseMatches,
  shotsConsistent,
  showFaceCard,
  yawOf,
} from "./faceEnroll";

const vec = (seed: number, n = 128) => Array.from({ length: n }, (_, i) => Math.sin(seed * 13 + i) * 0.1);
const near = (base: number[], d: number) => base.map((v, i) => (i === 0 ? v + d : v));

describe("faceEnroll — 거리 · 같은 사람", () => {
  it("거리 계산", () => {
    expect(descriptorDistance([0, 0], [3, 4])).toBe(5);
    expect(descriptorDistance([0], [0, 1])).toBe(Number.POSITIVE_INFINITY);
  });
  it("가까운 세 장은 같은 사람 · 멀리 떨어진 장이 섞이면 아님", () => {
    const a = vec(1);
    expect(shotsConsistent([a, near(a, 0.2), near(a, 0.3)])).toBe(true);
    expect(shotsConsistent([a, near(a, 0.2), near(a, 0.7)])).toBe(false);
  });
});

describe("faceEnroll — 한 장을 찍는 순간의 평균", () => {
  it("화면 여러 개의 평균 하나", () => {
    expect(averageDescriptor([[0, 2], [2, 4]])).toEqual([1, 3]);
    expect(averageDescriptor([[1, 1, 1]])).toEqual([1, 1, 1]);
    expect(averageDescriptor([])).toBeNull();
    expect(averageDescriptor([[1, 2], [1]])).toBeNull();
  });
});

describe("faceEnroll — 화면 안 얼굴", () => {
  const W = 640, H = 480;
  it("없음 · 여럿 · 멀다 · 가깝다 · 비켜남 · 좋음", () => {
    expect(frameCheck([], W, H)).toBe("none");
    expect(frameCheck([{ x: 0, y: 0, width: 200, height: 200 }, { x: 300, y: 0, width: 200, height: 200 }], W, H)).toBe("many");
    expect(frameCheck([{ x: 300, y: 220, width: 60, height: 60 }], W, H)).toBe("far");
    expect(frameCheck([{ x: 50, y: 0, width: 520, height: 480 }], W, H)).toBe("near");
    expect(frameCheck([{ x: 10, y: 150, width: 200, height: 200 }], W, H)).toBe("off");
    expect(frameCheck([{ x: 220, y: 140, width: 200, height: 200 }], W, H)).toBe("ok");
    expect(FRAME_HINT.ok).toBeTruthy();
  });
});

describe("faceEnroll — 고개 돌림", () => {
  // 카메라 원본 좌표: 왼눈(화면 왼쪽) x=100, 오른눈 x=200, 눈 사이 100
  const L = [{ x: 95, y: 100 }, { x: 105, y: 100 }];
  const R = [{ x: 195, y: 100 }, { x: 205, y: 100 }];
  const nose = (tipX: number) => [{ x: 150, y: 110 }, { x: 150, y: 120 }, { x: 150, y: 130 }, { x: tipX, y: 140 }];
  it("정면 0 · 본인 왼쪽으로 돌리면 + · 오른쪽 −", () => {
    expect(yawOf(L, R, nose(150))).toBeCloseTo(0);
    expect(yawOf(L, R, nose(175))!).toBeGreaterThan(0.2);
    expect(yawOf(L, R, nose(125))!).toBeLessThan(-0.2);
    expect(yawOf([], R, nose(150))).toBeNull();
  });
  it("장마다 맞는 자세", () => {
    expect(poseMatches("front", 0.05)).toBe(true);
    expect(poseMatches("front", 0.3)).toBe(false);
    expect(poseMatches("left", 0.25)).toBe(true);
    expect(poseMatches("left", -0.25)).toBe(false);
    expect(poseMatches("right", -0.25)).toBe(true);
    expect(poseMatches("right", null)).toBe(false);
    expect(poseHint("left", 0)).toContain("왼쪽");
    expect(poseHint("right", 0)).toContain("오른쪽");
    expect(poseHint("front", 0.01)).toContain("그대로");
  });
});

describe("faceEnroll — 카드 · 글", () => {
  it("키오스크 있는 지점 · 준비됨 · 연결된 회원만 카드", () => {
    expect(showFaceCard(null)).toBe(false);
    expect(showFaceCard({ linked: false, enrolled: false })).toBe(false);
    expect(showFaceCard({ linked: true, kiosk: false, ready: true, enrolled: false })).toBe(false);
    expect(showFaceCard({ linked: true, kiosk: true, ready: false, enrolled: false })).toBe(false);
    expect(showFaceCard({ linked: true, kiosk: true, ready: false, enrolled: true })).toBe(true);
    expect(showFaceCard({ linked: true, kiosk: true, ready: true, enrolled: false })).toBe(true);
  });
  it("등록한 날은 한국 시각", () => {
    expect(enrolledDayText("2026-11-30T16:30:00Z")).toBe("12월 1일");
    expect(enrolledDayText(null)).toBeNull();
    expect(enrolledDayText("x")).toBeNull();
  });
  it("카메라 오류 글", () => {
    expect(cameraErrorText("NotAllowedError")).toContain("권한");
    expect(cameraErrorText("Other")).toContain("키오스크");
  });
  it("동의 글 · 사진 한 장 · 판 이름(서버와 같아야 함)", () => {
    expect(FACE_GUIDE).toContain("정면");
    expect(FACE_BURST).toBeGreaterThanOrEqual(1);
    expect(FACE_CONSENT_VERSION).toBe("face-2026-12-01");
    const all = FACE_CONSENT_LINES.map((l) => l.text).join(" ");
    expect(all).toContain("사진은 저장하지 않아요");
    expect(all).toContain("1년");
    expect(all).toContain("QR");
  });
  it("회원 글에 줄표(—) 없음", () => {
    const texts = [...FACE_CONSENT_LINES.map((l) => l.text), FACE_GUIDE, ...Object.values(FRAME_HINT)];
    expect(texts.some((t) => t.includes("—"))).toBe(false);
  });
});

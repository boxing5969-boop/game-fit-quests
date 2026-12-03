import { describe, expect, it } from "vitest";
import {
  AFTER_MAX_SEC,
  afterBestSpan,
  afterDayLabel,
  afterSpanCheck,
  afterSpanMove,
  afterSpanRange,
  afterStatusText,
  afterTakenSpans,
  afterWhen,
  blockLenSec,
  minutesText,
  sparAudioPreview,
  type AfterBlock,
  type AfterItem,
  type AfterMine,
} from "./sparvidAfter";

// 2026-12-03 19:40:00 KST = 10:40:00Z
const T0 = Date.parse("2026-12-03T10:40:00Z") / 1000;
const block = (lvs: number[]): AfterBlock => ({
  start: new Date(T0 * 1000).toISOString(),
  end: new Date((T0 + lvs.length * 120) * 1000).toISOString(),
  segs: lvs.map((lv, i) => [T0 + i * 120, 120, lv] as [number, number, number]),
});
const got = (a: number, b: number, state: AfterMine["state"] = "making"): AfterMine => ({
  start: new Date((T0 + a) * 1000).toISOString(),
  end: new Date((T0 + b) * 1000).toISOString(),
  kind: "mitt",
  state,
});

describe("운동 끝나고 받기 — 시간 막대(손잡이 두 개)", () => {
  // 20분 덩어리 — 2분 조각 세기
  const b20 = block([2, 3, 3, 0, 3, 1, 3, 3, 2, 3]);

  it("덩어리 길이 · 구간 → 시각", () => {
    expect(blockLenSec(b20)).toBe(1200);
    expect(afterSpanRange(b20, { a: 480, b: 1080 })).toEqual({ start: (T0 + 480) * 1000, end: (T0 + 1080) * 1000, sec: 600 });
    expect(afterSpanRange(b20, null)).toBeNull();
    expect(afterSpanRange(b20, { a: 300, b: 300 })).toBeNull();
  });

  it("처음 구간 = 가장 많이 움직인 10분(같으면 앞쪽) · 10분 안 덩어리는 전체", () => {
    expect(afterBestSpan(b20)).toEqual({ a: 480, b: 1080 });
    expect(afterBestSpan(block([3, 3, 3]))).toEqual({ a: 0, b: 360 });
    expect(afterBestSpan(block([]))).toBeNull();
  });

  it("받은 구간은 피한다 · 빈 곳이 짧으면 그만큼 · 다 받았으면 null", () => {
    expect(afterBestSpan(b20, [got(600, 900)])).toEqual({ a: 0, b: 600 });
    expect(afterBestSpan(b20, [got(0, 300), got(500, 1200)])).toEqual({ a: 300, b: 500 });
    expect(afterBestSpan(b20, [got(0, 1200)])).toBeNull();
    expect(afterTakenSpans(b20, [got(-60, 120), got(1100, 1500)])).toEqual([
      { a: 0, b: 120, state: "making" },
      { a: 1100, b: 1200, state: "making" },
    ]);
  });

  it("받을 수 있나 — 30초 ~ 30분 · 받은 구간과 절반 넘게 겹치면 막기", () => {
    expect(afterSpanCheck(b20, [], { a: 0, b: 600 }).ok).toBe(true);
    expect(afterSpanCheck(b20, [], { a: 0, b: 20 }).reason).toContain("30초");
    expect(afterSpanCheck(block(Array(20).fill(3)), [], { a: 0, b: 1830 }).reason).toContain("30분까지");
    expect(afterSpanCheck(b20, [got(0, 400)], { a: 0, b: 600 }).reason).toContain("이미 받은");
    expect(afterSpanCheck(b20, [got(0, 200)], { a: 0, b: 600 }).ok).toBe(true); // 1/3 만 겹침
    expect(afterSpanCheck(b20, [], null).ok).toBe(false);
    expect(AFTER_MAX_SEC).toBe(1800);
  });

  it("손잡이 — 30분 넘으면 다른 손잡이를 같이 · 30초보다 좁아지지 않게", () => {
    const len = 3600;
    expect(afterSpanMove({ a: 600, b: 1200 }, [600, 3000], len)).toEqual({ a: 1200, b: 3000 }); // 끝을 늘림 → 처음이 따라옴
    expect(afterSpanMove({ a: 1200, b: 3000 }, [0, 3000], len)).toEqual({ a: 0, b: 1800 }); // 처음을 당김 → 끝이 따라옴
    expect(afterSpanMove({ a: 600, b: 1200 }, [1200, 1200], len)).toEqual({ a: 1170, b: 1200 }); // 처음을 끝에 붙임
    expect(afterSpanMove({ a: 600, b: 1200 }, [600, 600], len)).toEqual({ a: 600, b: 630 });
    expect(afterSpanMove(null, [0, 600], len)).toEqual({ a: 0, b: 600 });
  });
});

describe("운동 끝나고 받기 — 글", () => {
  const now = Date.parse("2026-12-03T12:00:00Z"); // 21:00 KST
  it("오늘 · 어제 · 날짜", () => {
    expect(afterDayLabel(Date.parse("2026-12-03T10:40:00Z"), now)).toBe("오늘");
    expect(afterDayLabel(Date.parse("2026-12-02T10:40:00Z"), now)).toBe("어제");
    expect(afterDayLabel(Date.parse("2026-12-01T10:40:00Z"), now)).toBe("12월 1일");
    // KST 자정 넘김 — 12/3 00:30 KST 는 12/2 15:30Z
    expect(afterDayLabel(Date.parse("2026-12-02T15:30:00Z"), now)).toBe("오늘");
  });
  it("「오늘 19:42~19:56」", () => {
    expect(afterWhen("2026-12-03T10:42:00Z", "2026-12-03T10:56:00Z", now)).toBe("오늘 19:42~19:56");
    expect(afterWhen("bad", "2026-12-03T10:56:00Z", now)).toBe("");
  });
  it("분 글", () => {
    expect(minutesText(840)).toBe("14분");
    expect(minutesText(90)).toBe("1분 30초");
    expect(minutesText(45)).toBe("1분");
    expect(minutesText(20)).toBe("20초");
  });

  const item = (p: Partial<AfterItem>): AfterItem => ({
    id: "r1", kind: "sparring", start_at: "2026-12-03T10:42:00Z", end_at: "2026-12-03T10:56:00Z", status: "accepted", mine: true,
    other_name: "함은미", holder_name: null, created_at: "", expires_at: "", film_ok: true, match_status: "done", video_id: null, audio: null, ...p,
  });
  it("받은 영상 상태", () => {
    expect(afterStatusText(item({ status: "pending" })).text).toBe("함은미 님 확인 기다리는 중");
    expect(afterStatusText(item({ status: "declined" })).text).toBe("함은미 님이 이번 영상은 넘겼어요");
    expect(afterStatusText(item({ status: "declined", other_name: null })).text).toBe("상대가 이번 영상은 넘겼어요");
    expect(afterStatusText(item({ status: "expired" })).tone).toBe("off");
    expect(afterStatusText(item({ video_id: "v1", audio: true })).text).toContain("소리 있음");
    expect(afterStatusText(item({ film_ok: false })).text).toContain("동의가 없어");
    expect(afterStatusText(item({})).tone).toBe("wait");
  });

  it("스파링 소리 — 두 분 모두 동의해야", () => {
    expect(sparAudioPreview(false, { name: "함은미", audio_all: true }).on).toBe(false);
    expect(sparAudioPreview(true, null).on).toBe(false);
    const r = sparAudioPreview(true, { name: "함은미", audio_all: false });
    expect(r.on).toBe(false);
    expect(r.text).toContain("함은미 님");
    expect(sparAudioPreview(true, { name: "함은미", audio_all: true }).on).toBe(true);
  });
});

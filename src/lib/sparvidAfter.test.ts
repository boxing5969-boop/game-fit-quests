import { describe, expect, it } from "vitest";
import {
  AFTER_MAX_SEC,
  afterChips,
  afterDayLabel,
  afterDefaultSel,
  afterPick,
  afterRange,
  afterSelCheck,
  afterStatusText,
  afterWhen,
  minutesText,
  sparAudioPreview,
  type AfterBlock,
  type AfterItem,
} from "./sparvidAfter";

// 2026-12-03 19:40:00 KST = 10:40:00Z
const T0 = Date.parse("2026-12-03T10:40:00Z") / 1000;
const block = (n: number, lv = 3): AfterBlock => ({
  start: new Date(T0 * 1000).toISOString(),
  end: new Date((T0 + n * 120) * 1000).toISOString(),
  segs: Array.from({ length: n }, (_, i) => [T0 + i * 120, 120, i === 2 ? 0 : lv] as [number, number, number]),
});

describe("운동 끝나고 받기 — 2분 칸", () => {
  it("덩어리 → 칸(시각 · 세기)", () => {
    const c = afterChips(block(4));
    expect(c).toHaveLength(4);
    expect(c[0].label).toBe("19:40");
    expect(c[3].label).toBe("19:46");
    expect(c[2].lv).toBe(0);
    expect(c[0].taken).toBeNull();
  });

  it("이미 받은 구간이 칸의 절반 넘게 덮으면 그 칸은 받음", () => {
    const mine = [{ start: new Date((T0 + 100) * 1000).toISOString(), end: new Date((T0 + 300) * 1000).toISOString(), kind: "mitt" as const, state: "making" as const }];
    const c = afterChips(block(4), mine);
    expect(c[0].taken).toBeNull(); // 20초만 겹침
    expect(c[1].taken?.kind).toBe("mitt"); // 120~240 다 겹침
    expect(c[2].taken).toBeNull(); // 240~300 60초 = 절반이면 아님
  });

  it("칸 누르기 — 처음 · 끝 · 다시 누르면 새로 · 한 칸 다시 누르면 풀기", () => {
    let s = afterPick(null, 3);
    expect(s).toEqual({ a: 3, b: 3 });
    s = afterPick(s, 1);
    expect(s).toEqual({ a: 1, b: 3 });
    s = afterPick(s, 5);
    expect(s).toEqual({ a: 5, b: 5 });
    expect(afterPick(s, 5)).toBeNull();
  });

  it("고른 구간 · 30분 넘으면 막기 · 받은 칸 막기", () => {
    const c = afterChips(block(20));
    expect(afterRange(c, { a: 0, b: 4 })).toEqual({ start: T0 * 1000, end: (T0 + 600) * 1000, sec: 600 });
    expect(afterSelCheck(c, { a: 0, b: 14 }).ok).toBe(true); // 30분
    expect(afterSelCheck(c, { a: 0, b: 15 }).reason).toContain("30분까지");
    expect(afterSelCheck(c, null).ok).toBe(false);
    const mine = [{ start: new Date((T0 + 240) * 1000).toISOString(), end: new Date((T0 + 360) * 1000).toISOString(), kind: "sparring" as const, state: "pending" as const }];
    const c2 = afterChips(block(6), mine);
    expect(afterSelCheck(c2, { a: 0, b: 5 }).reason).toContain("이미 받은 칸");
    expect(afterSelCheck(c2, { a: 3, b: 5 }).ok).toBe(true);
  });

  it("열었을 때 — 30분 안이면 전체 · 넘으면 안 고름", () => {
    expect(afterDefaultSel(afterChips(block(10)))).toEqual({ a: 0, b: 9 });
    expect(afterDefaultSel(afterChips(block(16)))).toBeNull();
    expect(afterDefaultSel([])).toBeNull();
    expect(AFTER_MAX_SEC).toBe(1800);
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

import { describe, expect, it } from "vitest";

import { XMAS_SKIN, kstDayOf, xmasSkinOn } from "./xmasSkin";

const kst = (s: string) => new Date(`${s}+09:00`);

describe("라이브보드 크리스마스 옷 — 기간 · 주소 · 지점", () => {
  it("12월 23일 0시 ~ 12월 31일 23시 59분(한국 시각)만 켜진다", () => {
    expect(XMAS_SKIN.from).toBe("2026-12-23");
    expect(XMAS_SKIN.until).toBe("2026-12-31");
    expect(xmasSkinOn(kst("2026-12-22T23:59:59"))).toBe(false);
    expect(xmasSkinOn(kst("2026-12-23T00:00:00"))).toBe(true);
    expect(xmasSkinOn(kst("2026-12-25T12:00:00"))).toBe(true);
    expect(xmasSkinOn(kst("2026-12-31T23:59:59"))).toBe(true);
    expect(xmasSkinOn(kst("2027-01-01T00:00:00"))).toBe(false);
  });

  it("TV 기기 표준시가 달라도 한국 날짜로 본다(UTC 12/22 15:30 = 한국 12/23 0:30)", () => {
    expect(kstDayOf(new Date("2026-12-22T15:30:00Z"))).toBe("2026-12-23");
    expect(xmasSkinOn(new Date("2026-12-22T15:30:00Z"))).toBe(true);
    expect(xmasSkinOn(new Date("2026-12-31T15:00:00Z"))).toBe(false);
  });

  it("주소가 먼저 — ?xmas=1 은 기간 밖에서도 켜고(시안) · ?xmas=0 은 끈다", () => {
    expect(xmasSkinOn(kst("2026-11-01T10:00:00"), "?xmas=1")).toBe(true);
    expect(xmasSkinOn(kst("2026-12-24T10:00:00"), "?pb=0&xmas=0")).toBe(false);
  });

  it("지점을 정하면 그 지점만 — 비어 있으면 모든 지점", () => {
    const day = kst("2026-12-24T10:00:00");
    expect(XMAS_SKIN.branches).toEqual([]);
    expect(xmasSkinOn(day, "", "153복싱짐 잠실점")).toBe(true);
    const onlySun = { ...XMAS_SKIN, branches: ["153복싱짐 선릉역점"] };
    expect(xmasSkinOn(day, "", " 153복싱짐 선릉역점 ", onlySun)).toBe(true);
    expect(xmasSkinOn(day, "", "153복싱짐 잠실점", onlySun)).toBe(false);
  });
});

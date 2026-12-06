import { describe, expect, it } from "vitest";
import {
  ALL_GROWTH_LINES,
  GROWTH_STAGES,
  asGrowthLeague,
  growthLine,
  growthStage,
  kstDateKey,
  nextStageText,
  streakFlame,
} from "@/lib/characterGrowth";

describe("성장하는 캐릭터", () => {
  it("리그 안 레벨 → 4단계 (1~3 핸드랩 · 4~6 글러브 · 7~9 스트랩 · 10 오라)", () => {
    expect([1, 3, 4, 6, 7, 9, 10].map((lv) => growthStage(lv).key)).toEqual(["wrap", "wrap", "glove", "glove", "strap", "strap", "aura"]);
    expect(growthStage(0).no).toBe(1);
    expect(growthStage(25).no).toBe(4);
    expect(growthStage(undefined).no).toBe(1);
    // 레벨 1~10 이 빈틈없이 한 단계씩
    for (let lv = 1; lv <= 10; lv++) expect(GROWTH_STAGES.filter((s) => lv >= s.from && lv <= s.to)).toHaveLength(1);
  });

  it("다음 단계 안내", () => {
    expect(nextStageText("white", 2)).toBe("레벨 4부터 글러브 단계예요");
    expect(nextStageText("blue", 8)).toBe("레벨 10부터 오라 단계예요");
    expect(nextStageText("red", 10)).toContain("다음 리그");
    expect(nextStageText("black", 10)).toContain("명예의 전당");
    expect(asGrowthLeague("purple")).toBe("white");
  });

  it("불꽃 — 연속 2주부터 · 4주부터 큰 불꽃", () => {
    expect(streakFlame(0).on).toBe(false);
    expect(streakFlame(1).on).toBe(false);
    expect(streakFlame(2)).toEqual({ on: true, big: false, text: "2주 연속" });
    expect(streakFlame(5).big).toBe(true);
    expect(streakFlame(null).on).toBe(false);
  });

  it("그날 한마디 — 같은 날 · 같은 회원은 같은 말, 날이 바뀌면 바뀔 수 있다", () => {
    const a = growthLine({ levelInLeague: 3, weekStreak: 3, dateKey: "2026-12-07", seed: "u1" });
    expect(growthLine({ levelInLeague: 3, weekStreak: 3, dateKey: "2026-12-07", seed: "u1" })).toBe(a);
    const week = new Set(
      ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10"].map((d) =>
        growthLine({ levelInLeague: 3, weekStreak: 3, dateKey: `2026-12-${d}`, seed: "u1" }),
      ),
    );
    expect(week.size).toBeGreaterThan(3);
    // 불꽃이 없으면 연속 이야기를 하지 않는다
    for (let d = 1; d <= 28; d++) {
      const line = growthLine({ levelInLeague: 5, weekStreak: 0, dateKey: `2026-11-${String(d).padStart(2, "0")}`, seed: "u2" });
      expect(line).not.toContain("주 연속");
      expect(line).not.toContain("주째");
    }
  });

  it("회원 글 규칙 — '도장' · '출석하면 레벨업' · '경험치' 없음 · 한 줄 길이", () => {
    for (const line of ALL_GROWTH_LINES) {
      expect(line).not.toMatch(/도장|출석하면 레벨업|경험치|—/);
      expect(line.length).toBeLessThanOrEqual(26);
    }
  });

  it("한국 날짜", () => {
    expect(kstDateKey(new Date("2026-12-06T15:30:00Z"))).toBe("2026-12-07");
    expect(kstDateKey(new Date("2026-12-06T14:59:00Z"))).toBe("2026-12-06");
  });
});

import { describe, expect, it } from "vitest";
import { DAILY_GOALS, dailyGoalOf } from "./dailyGoal";

describe("오늘의 목표 (라이브보드 TV)", () => {
  it("한국 시각 자정에 다음 요일 목표로 바뀐다", () => {
    expect(dailyGoalOf(Date.parse("2026-12-22T00:00:00+09:00"))).toEqual({ title: "파트너와 미트 트레이닝", rounds: 5 });
    expect(dailyGoalOf(Date.parse("2026-12-21T23:59:59+09:00")).title).toBe("샌드백 트레이닝");
  });
  it("일곱 요일 모두 있고 게임 말을 쓰지 않는다", () => {
    expect(DAILY_GOALS).toHaveLength(7);
    for (const g of DAILY_GOALS) {
      expect(g.title).not.toMatch(/보스|칭호|체력|XP|퀘스트/);
      expect(g.rounds).toBeGreaterThan(0);
    }
  });
});

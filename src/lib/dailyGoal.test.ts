import { describe, expect, it } from "vitest";
import { CUSTOM_GOAL_MAX, DAILY_GOALS, GOAL_CHOICES, cleanGoal, dailyGoalOf, goalForToday } from "./dailyGoal";

const TUE = Date.parse("2026-12-22T12:00:00+09:00");

describe("오늘의 목표 (TV · 앱 홈)", () => {
  it("한국 시각 자정에 다음 요일 목표로 바뀐다", () => {
    expect(dailyGoalOf(Date.parse("2026-12-22T00:00:00+09:00"))).toMatchObject({ title: "파트너와 미트 트레이닝", rounds: 5 });
    expect(dailyGoalOf(Date.parse("2026-12-21T23:59:59+09:00")).id).toBe("bagPair");
  });
  it("일곱 요일 모두 있고, 글의 라운드 수가 맞고, 게임 말을 쓰지 않는다", () => {
    expect(DAILY_GOALS).toHaveLength(7);
    for (const g of GOAL_CHOICES) {
      expect(`${g.title} ${g.text}`).not.toMatch(/보스|칭호|체력|XP|퀘스트|보상/);
      expect(g.text).toContain(`${g.rounds}라운드`);
    }
  });
  it("대표님이 주신 목표 두 가지가 그대로 있다", () => {
    const texts = GOAL_CHOICES.map((g) => g.text);
    expect(texts).toContain("파트너와 미트 5라운드 연습하기");
    expect(texts).toContain("파트너와 샌드백 1라운드씩 번갈아 5라운드 연습하기");
  });
  it("앱 — 오늘 것만 이어지고, 어제 것 · 깨진 값은 오늘 기본 목표로", () => {
    const saved = JSON.stringify({ day: "2026-12-22", text: "스텝만 3라운드 연습하기", done: true });
    expect(goalForToday(saved, "2026-12-22", TUE)).toEqual({ day: "2026-12-22", text: "스텝만 3라운드 연습하기", done: true });
    const base = { day: "2026-12-22", text: "파트너와 미트 5라운드 연습하기", done: false };
    expect(goalForToday(saved.replace("12-22", "12-21"), "2026-12-22", TUE)).toEqual(base);
    expect(goalForToday("{깨짐", "2026-12-22", TUE)).toEqual(base);
    expect(goalForToday(null, "2026-12-22", TUE)).toEqual(base);
  });
  it("직접 적은 목표는 빈칸을 정리하고 30자까지", () => {
    expect(cleanGoal("  원투   100번 \n 치기 ")).toBe("원투 100번 치기");
    expect([...cleanGoal("가".repeat(50))]).toHaveLength(CUSTOM_GOAL_MAX);
  });
});

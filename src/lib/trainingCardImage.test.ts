import { describe, expect, it } from "vitest";
import { trainingCardModel } from "@/lib/trainingCardImage";

const now = new Date("2026-12-06T11:00:00Z"); // 한국 20시

describe("운동 끝 인증 카드 모델", () => {
  it("트레이닝 N일차 · 리그 · 오늘 시간 · 연속 주 · 이름 · 지점", () => {
    const m = trainingCardModel({
      dayNo: 12,
      name: " 하늘 ",
      league: "blue",
      level: 2,
      minutes: 75,
      weekStreak: 3,
      characterUrl: "/c.png",
      branch: "153복싱짐 선릉역점",
      now,
    });
    expect(m.big).toBe("12일차");
    expect(m.rankText).toBe("블루 리그 · 레벨 12");
    expect(m.chips).toEqual(["오늘 1시간 15분", "🔥 3주 연속"]);
    expect(m.nameLine).toBe("하늘님의 153 트레이닝");
    expect(m.branchShort).toBe("선릉역점");
    expect(m.dateText).toBe("2026.12.06");
    expect(m.fileName).toBe("153-training-12-20261206.png");
    expect(m.sign).toBe("153 건강과 행복. 153복싱짐");
  });

  it("일차 · 시간 · 연속 주가 없으면 빼고 그린다 (빠진 것은 말하지 않는다)", () => {
    const m = trainingCardModel({ dayNo: null, name: "", league: "x", level: 0, minutes: 0, weekStreak: 1, characterUrl: null, branch: null, now });
    expect(m.big).toBe("오늘도 완료");
    expect(m.chips).toEqual([]);
    expect(m.nameLine).toBeNull();
    expect(m.rankText).toBe("화이트 리그 · 레벨 1");
    expect(m.fileName).toContain("today");
  });
});

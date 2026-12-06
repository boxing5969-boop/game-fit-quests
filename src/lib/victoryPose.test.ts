import { describe, expect, it } from "vitest";
import { baselineOf, decideVictory, parseBaseline, victoryCardModel, victoryHeadline } from "@/lib/victoryPose";

describe("승리 포즈 — 언제 띄우나", () => {
  it("처음 보는 계정은 띄우지 않는다(기준만 적는다)", () => {
    expect(decideVictory(null, baselineOf("blue", 3), 3)).toBeNull();
  });

  it("같은 리그에서 레벨이 오르면 레벨업", () => {
    const m = decideVictory(baselineOf("white", 4), baselineOf("white", 5), 5);
    expect(m).toEqual({ kind: "level", league: "white", levelInLeague: 5, level: 5 });
  });

  it("리그가 바뀌면 승급 · 전체 레벨로 센다", () => {
    const m = decideVictory(baselineOf("white", 10), baselineOf("blue", 1), 1);
    expect(m?.kind).toBe("league");
    expect(m?.level).toBe(11);
    expect(m && victoryHeadline(m)).toBe("블루 리그 승급!");
  });

  it("같거나 내려가면 안 띄운다", () => {
    expect(decideVictory(baselineOf("red", 2), baselineOf("red", 2), 2)).toBeNull();
    expect(decideVictory(baselineOf("red", 2), baselineOf("blue", 9), 9)).toBeNull();
  });

  it("기억 값 읽기", () => {
    expect(parseBaseline(JSON.stringify({ league: "blue", level: 13 }))).toEqual({ league: "blue", level: 13 });
    expect(parseBaseline("망가짐")).toBeNull();
    expect(parseBaseline(null)).toBeNull();
    expect(baselineOf("모름", 99)).toEqual({ league: "white", level: 10 });
  });
});

describe("자랑 이미지 모양", () => {
  it("레벨업", () => {
    const m = victoryCardModel({
      moment: { kind: "level", league: "blue", levelInLeague: 2, level: 12 },
      name: "보라",
      characterUrl: null,
      branch: "153복싱짐 선릉역점",
      now: new Date("2026-12-06T12:00:00Z"),
    });
    expect(m.headline).toBe("LEVEL UP");
    expect(m.big).toBe("레벨 12");
    expect(m.nameLine).toBe("보라님의 153 승리 포즈");
    expect(m.fileName).toBe("153-victory-12-20261206.png");
    expect(m.branchShort).toBe("선릉역점");
  });

  it("리그 승급", () => {
    const m = victoryCardModel({ moment: { kind: "league", league: "red", levelInLeague: 1, level: 21 }, name: "", characterUrl: null, branch: null });
    expect(m.headline).toBe("레드 리그 승급");
    expect(m.chips[0]).toContain("타이틀매치 통과");
    expect(m.nameLine).toBeNull();
  });
});

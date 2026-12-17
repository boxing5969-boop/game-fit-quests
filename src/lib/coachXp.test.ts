import { describe, expect, it } from "vitest";
import {
  COACH_XP_DEMO,
  XP_OFF,
  fmtXp,
  levelPct,
  normalizeCoachXp,
  toNextLevel,
  xpItemLine,
  xpKindShort,
  xpRuleLines,
} from "./coachXp";

describe("normalizeCoachXp", () => {
  it("꺼짐 · 이상한 값은 XP_OFF", () => {
    expect(normalizeCoachXp(null)).toBe(XP_OFF);
    expect(normalizeCoachXp({ on: false, preview: true })).toBe(XP_OFF);
    expect(normalizeCoachXp("x")).toBe(XP_OFF);
  });

  it("본사 화면 — 코치님별 카드 · 마지막 계산", () => {
    const d = normalizeCoachXp({
      on: true,
      role: "admin",
      branch: "153복싱짐 선릉역점",
      preview: true,
      open_date: "2027-01-01",
      built: true,
      me: null,
      team: [
        { coach: "c1", name: "가", total: "3967", level: 6, level_from: 3000, level_to: 4200, yesterday: { xp: 151, worked: true, items: [{ kind: "attend", xp: 151, info: { visitors: 30, usual: 21.5 } }] } },
        { coach: null, name: "빈칸" },
      ],
      rules: { attend: 100, attend_max: "300", bad: "x" },
      last_run: { ran_at: "2026-12-16T21:44:00Z", day: "2026-12-16", error: false },
    });
    expect(d.role).toBe("admin");
    expect(d.preview).toBe(true);
    expect(d.me).toBeNull();
    expect(d.team).toHaveLength(1);
    expect(d.team?.[0].total).toBe(3967);
    expect(d.team?.[0].grade.name).toBe("잽");
    expect(d.team?.[0].yesterday.items[0].kind).toBe("attend");
    expect(d.rules).toEqual({ attend: 100, attend_max: 300 });
    expect(d.lastRun?.day).toBe("2026-12-16");
  });

  it("예시 화면은 코치님 카드", () => {
    expect(COACH_XP_DEMO.on).toBe(true);
    expect(COACH_XP_DEMO.role).toBe("coach");
    expect(COACH_XP_DEMO.me?.level).toBe(6);
    expect(COACH_XP_DEMO.me?.days).toHaveLength(14);
  });
});

describe("레벨 막대", () => {
  it("이번 레벨 안에서 몇 %", () => {
    expect(levelPct({ total: 3967, levelFrom: 3000, levelTo: 4200 })).toBe(81);
    expect(levelPct({ total: 3000, levelFrom: 3000, levelTo: 4200 })).toBe(0);
    expect(levelPct({ total: 5000, levelFrom: 3000, levelTo: 4200 })).toBe(100);
    expect(levelPct({ total: 10, levelFrom: 0, levelTo: 0 })).toBe(0);
  });

  it("다음 레벨까지", () => {
    expect(toNextLevel({ total: 3967, levelTo: 4200 })).toBe(233);
    expect(toNextLevel({ total: 5000, levelTo: 4200 })).toBe(0);
  });

  it("숫자는 천 단위 쉼표", () => {
    expect(fmtXp(38000)).toBe("38,000");
  });
});

describe("경험치 줄 글", () => {
  it("내 시간 출석 · 평소", () => {
    expect(xpItemLine({ kind: "attend", xp: 109, member: null, name: null, info: { visitors: 21, usual: 19 } })).toBe("내 시간에 21명 왔어요 · 평소 19명");
    expect(xpItemLine({ kind: "attend", xp: 100, member: null, name: null, info: { visitors: 5 } })).toBe("내 시간에 5명 왔어요");
    expect(xpItemLine({ kind: "attend", xp: 111, member: null, name: null, info: { visitors: 26, usual: 23.2 } })).toBe("내 시간에 26명 왔어요 · 평소 23명");
  });

  it("회원 줄은 이름 + 님", () => {
    expect(xpItemLine({ kind: "comeback", xp: 30, member: "m", name: "김○○", info: { gap: 16 } })).toBe("김○○님 16일 만에 다시 왔어요");
    expect(xpItemLine({ kind: "renew_first", xp: 200, member: "m", name: null, info: {} })).toBe("회원님 첫 재등록");
  });

  it("주간 — 4주 평균 · 8주 최고", () => {
    expect(xpItemLine({ kind: "week_best", xp: 200, member: null, name: null, info: { avg: 14.2 } })).toBe("지난주 내 시간 하루 평균 14.2명 · 8주 중 최고");
    expect(xpItemLine({ kind: "week_up", xp: 100, member: null, name: null, info: {} })).toBe("지난주 내 시간 출석 · 4주 평균보다 많아요");
  });

  it("모르는 종류는 이름 그대로", () => {
    expect(xpKindShort("new_kind")).toBe("new_kind");
  });
});

describe("받는 법", () => {
  it("서버 값이 없으면 처음 값", () => {
    const lines = xpRuleLines({});
    expect(lines[0].xp).toBe("+100 ~ 300");
    expect(lines).toHaveLength(9);
  });

  it("서버 값으로 바뀐다", () => {
    expect(xpRuleLines({ attend: 80, attend_max: 240 })[0].xp).toBe("+80 ~ 240");
  });
});

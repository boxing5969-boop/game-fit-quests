import { describe, expect, it } from "vitest";
import {
  COACH_GOAL_DEMO,
  GOAL_OFF,
  fmtGoalNum,
  goalDone,
  goalLeftLine,
  goalPct,
  goalSummary,
  goalTargets,
  goalWindowLine,
  last4Of,
  lastMonthLine,
  monthDays,
  normalizeCoachGoal,
  streakLine,
  teamGoalLine,
  trialCounts,
  trialDayChoices,
  trialStatusLine,
  weekCheckLine,
  weekPlan,
  type CoachGoal,
} from "@/lib/coachGoal";
import {
  GRADE_RULES_DEFAULT,
  gradeMetricRow,
  gradeNote,
  normalizeCoachXp,
  xpItemLine,
  xpKindShort,
  xpRuleLines,
} from "@/lib/coachXp";

const g = (over: Partial<CoachGoal>): CoachGoal => ({
  id: "g",
  kind: "renew",
  target: 3,
  coachTarget: 3,
  suggested: 3,
  base: 2.3,
  how: "",
  cheer: null,
  confirmed: true,
  value: 1,
  achieved: null,
  judged: false,
  ...over,
});

describe("coachGoal 정리", () => {
  it("꺼져 있으면 GOAL_OFF", () => {
    expect(normalizeCoachGoal(null)).toBe(GOAL_OFF);
    expect(normalizeCoachGoal({ on: false, preview: true, open_date: "2027-01-01" })).toBe(GOAL_OFF);
  });

  it("서버 모양(coach_goal_me)을 읽는다 — 숫자 글 · 모르는 종류는 버림", () => {
    const d = normalizeCoachGoal({
      on: true,
      role: "admin",
      branch: "153복싱짐 선릉역점",
      today: "2026-12-17",
      preview: true,
      open_date: "2027-01-01",
      month: "2026-12-01",
      next_month: "2027-01-01",
      goal_start: "2027-01-01",
      can_set: { this: false, next: true },
      rules: { max: 3, set_from: 25, lock_day: 7, trial_xp: 150 },
      coaches: [{ id: "c1", name: "코치일" }, { name: "이름만" }],
      me: null,
      team: [
        {
          coach: "c1",
          name: "코치일",
          base: { renew: 1.9, trial: 5.6, attend: 100, manual: 0.0, starter: 0.0, days: 16, from: "2026-12-01" },
          suggest: { renew: 2, trial: 6, attend: 105, manual: 4, starter: 1 },
          this: {
            month: "2026-12-01",
            goals: [
              { id: "x1", kind: "renew", target: "1.0", value: 2.0, judged: true, achieved: true, confirmed: false, how: "끝나기 2주 전 상담" },
              { id: "x2", kind: "jump", target: 1 },
            ],
          },
          next: { month: "2027-01-01", goals: [] },
          last: { month: "2026-11-01", goals: [] },
          streak: 2,
        },
      ],
      team_goal: { month: "2026-12-01", target: 3, value: 2, last_value: 1, suggest: 1, suggest_next: 2, next: { month: "2027-01-01", target: 20, note: "함께 20명" }, last: null },
      trials: [
        { id: "t1", kind: "consult", name: "홍길동", last4: "5678", day: "2026-12-15", coach: "c1", coach_name: "코치일", status: "joined", paid_on: "2026-12-16", member: "m1", xp: 75, mine: true },
        { id: "t2", name: "빈칸" },
      ],
      goal_error: null,
    });
    expect(d.on).toBe(true);
    expect(d.role).toBe("admin");
    expect(d.canSet).toEqual({ thisMonth: false, nextMonth: true });
    expect(d.rules.max).toBe(3);
    expect(d.rules.trialDays).toBe(14);
    expect(d.coaches).toEqual([{ id: "c1", name: "코치일" }]);
    const c = d.team?.[0];
    expect(c?.baseDays).toBe(16);
    expect(c?.base.trial).toBe(5.6);
    expect(c?.suggest.attend).toBe(105);
    expect(c?.thisMonth.goals).toHaveLength(1);
    expect(c?.thisMonth.goals[0]).toMatchObject({ kind: "renew", target: 1, value: 2, judged: true, achieved: true, coachTarget: null });
    expect(c?.streak).toBe(2);
    expect(d.teamGoal?.next).toEqual({ month: "2027-01-01", target: 20, note: "함께 20명" });
    expect(d.trials).toHaveLength(1);
    expect(d.trials[0]).toMatchObject({ kind: "consult", status: "joined", paidOn: "2026-12-16", xp: 75, mine: true, coachName: "코치일" });
  });

  it("예시 — 코치님 칸 + 대표님 칸", () => {
    expect(COACH_GOAL_DEMO.on).toBe(true);
    expect(COACH_GOAL_DEMO.me?.thisMonth.goals).toHaveLength(3);
    expect(COACH_GOAL_DEMO.team).toHaveLength(3);
    expect(COACH_GOAL_DEMO.trials).toHaveLength(5);
    expect(COACH_GOAL_DEMO.me?.thisMonth.goals[1]).toMatchObject({ kind: "trial", target: 4, coachTarget: 3 });
  });
});

describe("coachGoal 글", () => {
  it("숫자 · 막대 · 이룸", () => {
    expect(fmtGoalNum("renew", 3)).toBe("3명");
    expect(fmtGoalNum("trial", 2.5)).toBe("2.5명");
    expect(fmtGoalNum("attend", 103.2)).toBe("103%");
    expect(fmtGoalNum("manual", 4)).toBe("4장");
    expect(fmtGoalNum("renew", null)).toBe("-");
    expect(goalPct(g({ value: 1, target: 3 }))).toBe(33);
    expect(goalPct(g({ value: 5, target: 3 }))).toBe(100);
    expect(goalPct(g({ value: null }))).toBe(0);
    expect(goalDone(g({ value: 3 }))).toBe(true);
    expect(goalDone(g({ value: 3, judged: true, achieved: false }))).toBe(false);
  });

  it("그달 날 수 — 어제까지 지난 날 · 오늘부터 남은 날", () => {
    expect(monthDays("2027-01-05")).toEqual({ passed: 4, left: 27, total: 31 });
    expect(monthDays("2027-02-01")).toEqual({ passed: 0, left: 28, total: 28 });
    expect(monthDays("2028-02-29")).toEqual({ passed: 28, left: 1, total: 29 });
  });

  it("목표 아래 줄", () => {
    expect(goalLeftLine(g({}), "2027-01-05")).toBe("2명 더 · 27일 남음");
    expect(goalLeftLine(g({ value: 3 }), "2027-01-05")).toBe("이뤘어요 · 더 쌓아도 좋아요");
    expect(goalLeftLine(g({ kind: "attend", target: 105, value: 103.2 }), "2027-01-05")).toBe("2% 더 올리기 · 27일 남음");
    expect(goalLeftLine(g({ kind: "attend", target: 105, value: null }), null)).toBe("아직 출석 숫자가 없어요");
    expect(goalLeftLine(g({ judged: true, achieved: true }), null)).toBe("이뤘어요");
    expect(goalLeftLine(g({ judged: true, achieved: false }), null)).toBe("아쉽게 못 이뤘어요");
  });

  it("이번 주 할 일 — 남은 숫자를 남은 주로 나눔", () => {
    expect(weekPlan(g({}), "2027-01-05")).toBe("재등록 1명");
    expect(weekPlan(g({ target: 8, value: 0 }), "2027-01-25")).toBe("재등록 8명");
    expect(weekPlan(g({ kind: "attend", target: 105, value: 103 }), "2027-01-05")).toBe("출석 평소 대비 105% 넘기기");
    expect(weekPlan(g({ kind: "attend", target: 105, value: 106 }), "2027-01-05")).toBeNull();
    expect(weekPlan(g({ value: 3 }), "2027-01-05")).toBeNull();
  });

  it("월요일 점검 — 가장 늦은 목표 + 어떻게", () => {
    const goals = [
      g({ id: "a", kind: "renew", target: 3, value: 1, how: "만료 2주 전 이야기" }),
      g({ id: "b", kind: "trial", target: 4, value: 0, how: "체험 끝나면 다음 날짜" }),
    ];
    // 1/18(월) — 17일 지남 · 재등록은 예정 1.6 중 1 · 체험은 예정 2.2 중 0(더 늦음) · 남은 2주에 4명 → 이번 주 2명
    expect(weekCheckLine(goals, "2027-01-18")).toBe("월요일 점검 · 체험 · 상담 뒤 등록 2명 · 「체험 끝나면 다음 날짜」");
    expect(weekCheckLine(goals, "2027-01-19")?.startsWith("이번 주 · ")).toBe(true);
    expect(weekCheckLine([g({ value: 3 })], "2027-01-19")).toBe("이번 주 · 목표를 모두 이뤘어요 · 말일까지 지켜요");
    expect(weekCheckLine([], "2027-01-19")).toBeNull();
  });

  it("언제 고르나", () => {
    const base = { rules: { ...normalizeCoachGoal({ on: true }).rules }, goalStart: "2027-01-01" };
    expect(goalWindowLine({ ...base, role: "coach", month: "2027-01-01", nextMonth: "2027-02-01", canSet: { thisMonth: true, nextMonth: false } })).toBe(
      "1월 목표는 7일까지 고를 수 있어요",
    );
    expect(goalWindowLine({ ...base, role: "coach", month: "2027-01-01", nextMonth: "2027-02-01", canSet: { thisMonth: false, nextMonth: true } })).toBe(
      "2월 목표를 골라요 · 말일까지",
    );
    expect(goalWindowLine({ ...base, role: "coach", month: "2027-01-01", nextMonth: "2027-02-01", canSet: { thisMonth: false, nextMonth: false } })).toBe(
      "1월 목표는 7일에 정해졌어요 · 2월 목표는 25일부터 골라요",
    );
    expect(goalWindowLine({ ...base, role: "admin", month: "2026-12-01", nextMonth: "2027-01-01", canSet: { thisMonth: false, nextMonth: true } })).toContain(
      "대표님은",
    );
    expect(goalWindowLine({ ...base, goalStart: "2027-03-01", role: "admin", month: "2026-12-01", nextMonth: "2027-01-01", canSet: { thisMonth: false, nextMonth: false } })).toBe(
      "3월부터 목표를 골라요",
    );
  });

  it("이어진 달 · 지난달 결과 · 요약", () => {
    const rules = { streak: 3, streakXp: 200 };
    expect(streakLine({ streak: 0 }, rules)).toBeNull();
    expect(streakLine({ streak: 1 }, rules)).toBe("1달 이어서 모두 이뤘어요 · 3달째부터 +200");
    expect(streakLine({ streak: 2 }, rules)).toBe("2달 이어서 모두 이뤘어요 · 이번 달도 모두 이루면 +200");
    expect(streakLine({ streak: 5 }, rules)).toBe("5달 이어서 모두 이뤘어요 · 이번 달도 모두 이루면 +200");
    expect(
      lastMonthLine({ lastMonth: { month: "2026-12-01", goals: [g({ judged: true, achieved: true }), g({ id: "b", judged: true, achieved: false })] } }),
    ).toBe("12월 결과 · 2개 중 1개 이룸");
    expect(lastMonthLine({ lastMonth: { month: "2026-12-01", goals: [] } })).toBeNull();
    expect(goalSummary([g({}), g({ id: "b", kind: "attend", target: 105, value: 103.2 })])).toBe("재등록 1/3명 · 출석 103/105%");
    expect(goalTargets([g({}), g({ id: "b", kind: "trial", target: 4 })])).toBe("재등록 3명 · 체험 · 상담 4명");
    expect(goalSummary([])).toBe("목표 없음");
    expect(teamGoalLine({ month: null, target: 20, note: null, value: 4, lastValue: 17, suggest: 19, suggestNext: 19, next: null, last: null })).toBe(
      "지점 재등록 4/20명",
    );
  });
});

describe("체험 · 상담 기록", () => {
  const row = {
    id: "t",
    kind: "trial" as const,
    name: "홍길동",
    last4: "5678",
    day: "2027-01-04",
    note: null,
    coach: "c",
    coachName: "코치",
    mine: true,
    made: "2027-01-04",
    status: "waiting" as const,
    paidOn: null,
    member: null,
    left: 13,
    xp: null,
  };
  it("상태 글", () => {
    expect(trialStatusLine(row, { trialDays: 14 })).toEqual({ text: "13일 남음", tone: "wait" });
    expect(trialStatusLine({ ...row, left: 0 }, { trialDays: 14 }).text).toBe("등록 확인 중");
    expect(trialStatusLine({ ...row, status: "expired", left: null }, { trialDays: 14 })).toEqual({ text: "14일 지남", tone: "mute" });
    expect(trialStatusLine({ ...row, status: "joined", paidOn: "2027-01-06", xp: 75 }, { trialDays: 14 })).toEqual({ text: "등록 1/6 · +75", tone: "good" });
    expect(trialCounts([row, { ...row, id: "b", status: "joined" }])).toEqual({ all: 2, joined: 1, waiting: 1, expired: 0 });
  });
  it("번호는 뒤 4자리 · 날짜 칸", () => {
    expect(last4Of("010-1234-5678")).toBe("5678");
    expect(last4Of("5678")).toBe("5678");
    expect(last4Of("123")).toBeNull();
    expect(last4Of("")).toBeNull();
    const days = trialDayChoices("2027-01-05", 7);
    expect(days).toHaveLength(8);
    expect(days.slice(0, 3)).toEqual([
      { day: "2027-01-05", label: "오늘" },
      { day: "2027-01-04", label: "어제" },
      { day: "2027-01-03", label: "1/3" },
    ]);
    expect(days[7].day).toBe("2026-12-29");
    expect(trialDayChoices(null, 7)).toEqual([]);
  });
});

describe("경험치 줄 · 등급(목표 · 기록 더함)", () => {
  it("새 경험치 줄", () => {
    expect(xpKindShort("trial_join")).toBe("체험 · 상담 뒤 등록");
    expect(xpItemLine({ kind: "trial_join", xp: 150, member: "m", name: "김○○", info: { paid_on: "2027-01-04" } })).toBe("김○○님 체험 · 상담 뒤 등록");
    expect(xpItemLine({ kind: "trial_join", xp: 75, member: "m", name: "김○○", info: { split: 2 } })).toBe("김○○님 체험 · 상담 뒤 등록 · 코치님 2명이 나눔");
    expect(xpItemLine({ kind: "goal", xp: 100, member: null, name: null, info: { goal: "renew", target: 3, value: 4, month: "2027-01-01" } })).toBe(
      "1월 목표 이룸 · 재등록 4/3명",
    );
    expect(xpItemLine({ kind: "goal", xp: 100, member: null, name: null, info: { goal: "attend", target: 105, value: 107.3, month: "2027-01-01" } })).toBe(
      "1월 목표 이룸 · 출석 평소 대비 107.3% · 목표 105%",
    );
    expect(xpItemLine({ kind: "goal_streak", xp: 200, member: null, name: null, info: { months: 3 } })).toBe("목표를 3달 이어서 모두 이뤘어요");
    expect(xpItemLine({ kind: "team_goal", xp: 200, member: null, name: null, info: { target: 20, value: 21 } })).toBe("팀 목표 이룸 · 지점 재등록 21/20명");
  });

  it("받는 법 — 서버 설정에 점수가 있을 때만 목표 · 기록 줄", () => {
    expect(xpRuleLines({})).toHaveLength(9);
    const lines = xpRuleLines({ trial_join: 150, goal: 100, goal_streak: 200, team_goal: 200 });
    expect(lines).toHaveLength(12);
    expect(lines[9].xp).toBe("+150");
    expect(lines[10].xp).toBe("+100 · +200");
  });

  it("등급 다섯째 비율 — 지점 기록이 모이기 전에는 무게 0", () => {
    const d = normalizeCoachXp({
      on: true,
      me: {
        coach: "c",
        grade: {
          key: "jab",
          name: "잽",
          metrics: {
            weeks: 12,
            trial: { rate: 0.4, raw: 0.5, n: 4, joined: 2, base: 0.4, weight: 0, active: false, closed: 9, min: 20 },
          },
        },
      },
    });
    const m = d.me?.grade.metrics.find((x) => x.key === "trial");
    expect(m).toMatchObject({ active: false, closed: 9, min: 20, joined: 2 });
    const row = gradeMetricRow(m!, GRADE_RULES_DEFAULT);
    expect(row.sub).toBe("지점 기록 9/20건 · 모이면 점수에 넣어요 · 내 기록 4명 중 2명");
    expect(gradeMetricRow({ ...m!, active: true, weight: 0.15 }, GRADE_RULES_DEFAULT).sub).toBe("지점 40% · 내 기록 4명 중 2명");
    // 옛 판(4가지)에는 trial 줄이 없다 → active 를 안 주면 넣는 것으로
    expect(gradeMetricRow({ key: "renew", raw: 0.5, rate: 0.5, n: 2, usual: null, base: 0.45, weight: 0.3 }, GRADE_RULES_DEFAULT).value).toBe("50%");
    expect(gradeNote({ ...GRADE_RULES_DEFAULT, weight: { attend: 0.4, renew: 0.3, settle: 0.2, first_back: 0.1, trial: 0.15 } })).toContain(
      "지점 기록이 모이면 15% 더해요",
    );
  });
});

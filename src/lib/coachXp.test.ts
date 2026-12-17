import { describe, expect, it } from "vitest";
import {
  COACH_XP_DEMO,
  GRADE_JAB,
  GRADE_RULES_DEFAULT,
  XP_OFF,
  fmtGradeScore,
  fmtHours,
  fmtMult,
  fmtXp,
  gradeChip,
  gradeLiveLine,
  gradeMetricRow,
  gradeNextLine,
  gradeNote,
  gradeNowLine,
  gradeRuleLines,
  gradeShown,
  gradeTeaser,
  levelPct,
  monthLabel,
  normalizeCoachXp,
  toNextLevel,
  xpItemLine,
  xpKindShort,
  xpPerHour,
  xpRecentLabel,
  xpRuleLines,
  type XpGrade,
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
        { coach: "c1", name: "가", total: "3967", level: 6, level_from: 3000, level_to: 4200, recent: { from: "2026-12-01", worked: 12, hours: "61.0", visitors: 260, xp: 2806 }, yesterday: { xp: 151, worked: true, items: [{ kind: "attend", xp: 151, info: { visitors: 30, usual: 21.5 } }] } },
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
    expect(d.team?.[0].recent).toEqual({ from: "2026-12-01", worked: 12, hours: 61, visitors: 260, xp: 2806 });
    expect(d.rules).toEqual({ attend: 100, attend_max: 300 });
    expect(d.lastRun?.day).toBe("2026-12-16");
  });

  it("예시 화면은 코치님 카드", () => {
    expect(COACH_XP_DEMO.on).toBe(true);
    expect(COACH_XP_DEMO.role).toBe("coach");
    expect(COACH_XP_DEMO.me?.level).toBe(6);
    expect(COACH_XP_DEMO.me?.days).toHaveLength(14);
    expect(COACH_XP_DEMO.me?.yesterday.xp).toBe(COACH_XP_DEMO.me?.yesterday.items.reduce((a, i) => a + i.xp, 0));
    expect(COACH_XP_DEMO.me?.days[13].day).toBe("2027-01-04");
    expect(COACH_XP_DEMO.me?.grade.applies).toBe(true);
    expect(COACH_XP_DEMO.me?.gradeLive?.month).toBe("2027-02-01");
    expect(COACH_XP_DEMO.gradeRules.levels).toHaveLength(5);
  });

  it("등급 · 다음 달 미리보기 · 등급 표", () => {
    const d = normalizeCoachXp({
      on: true,
      role: "admin",
      team: [
        {
          coach: "c1",
          name: "가",
          grade: { key: "jab", name: "잽", mult: 1, applies: false, measuring: false },
          grade_live: {
            key: "onetwo",
            name: "원투",
            mult: "1.10",
            measuring: false,
            members: 126,
            score: "1.066",
            month: "2027-01-01",
            asof: "2026-12-17",
            next: { name: "콤비네이션", min: 1.07, mult: 1.2 },
            metrics: {
              weeks: 12,
              attend: { raw: 0.972, rate: 0.974, visitors: 758, usual: 779.5, base: 1, weight: 0.4 },
              renew: { raw: 0.739, rate: 0.545, n: 4.9, base: 0.45, weight: 0.3 },
              settle: { raw: null, rate: 0.48, n: 0, base: 0.48, weight: 0.2 },
              bad: { raw: 1 },
            },
          },
        },
      ],
      grade_rules: { start: "2027-01-01", weeks: 12, min_members: 60, weight: { attend: 0.4, renew: "0.3" }, levels: [{ key: "onetwo", name: "원투", mult: 1.1, min: 1.03 }, { key: "jab", name: "잽", mult: 1, min: 0 }] },
    });
    const c = d.team![0];
    expect(c.grade.applies).toBe(false);
    expect(c.gradeLive?.score).toBe(1.066);
    expect(c.gradeLive?.mult).toBe(1.1);
    expect(c.gradeLive?.weeks).toBe(12);
    expect(c.gradeLive?.metrics.map((m) => m.key)).toEqual(["attend", "renew", "settle"]);
    expect(c.gradeLive?.metrics[0]).toMatchObject({ n: 758, usual: 779.5, raw: 0.972 });
    expect(c.gradeLive?.next).toEqual({ name: "콤비네이션", min: 1.07, mult: 1.2 });
    expect(d.gradeRules.levels.map((l) => l.key)).toEqual(["jab", "onetwo"]);
    expect(d.gradeRules.weight).toEqual({ attend: 0.4, renew: 0.3 });
    expect(gradeShown(c).name).toBe("원투");
  });

  it("등급이 없으면 잽 · 등급 표는 처음 값", () => {
    const d = normalizeCoachXp({ on: true, role: "coach", me: { coach: "c", name: "가" } });
    expect(d.me?.grade).toEqual(GRADE_JAB);
    expect(d.me?.gradeLive).toBeNull();
    expect(d.gradeRules.levels.map((l) => l.name)).toEqual(["잽", "원투", "콤비네이션", "카운터", "챔피언"]);
    expect(d.gradeRules.minMembers).toBe(60);
  });

  it("최근 4주가 없으면 null", () => {
    const d = normalizeCoachXp({ on: true, role: "coach", me: { coach: "c", name: "가" } });
    expect(d.me?.recent).toBeNull();
  });
});

describe("근무 시간 · 시간당", () => {
  it("시간 글", () => {
    expect(fmtHours(61)).toBe("61시간");
    expect(fmtHours(4.5)).toBe("4.5시간");
    expect(fmtHours(187.04)).toBe("187시간");
  });

  it("시간당 — 1시간 미만이면 없음", () => {
    expect(xpPerHour({ hours: 61, xp: 2806 })).toBe(46);
    expect(xpPerHour({ hours: 4, xp: 151 })).toBe(38);
    expect(xpPerHour({ hours: 0.5, xp: 40 })).toBeNull();
    expect(xpPerHour(null)).toBeNull();
  });

  it("본 기간 — 4주가 다 차면 최근 4주", () => {
    expect(xpRecentLabel("2026-12-01", "2026-12-17")).toBe("12/1부터");
    expect(xpRecentLabel("2026-12-20", "2027-01-17")).toBe("최근 4주");
    expect(xpRecentLabel(null, "2026-12-17")).toBe("최근 4주");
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
    expect(xpItemLine({ kind: "attend", xp: 63, member: null, name: null, info: { visitors: 12, usual: 11.25, hours: 2.5 } })).toBe("내 시간에 12명 왔어요 · 평소 11명 · 2.5시간");
  });

  it("같은 시간 코치님끼리 나눔 · 내 시간 몫", () => {
    expect(xpItemLine({ kind: "first", xp: 10, member: "m", name: "이○○", info: { split: 2 } })).toBe("이○○님 첫 방문 · 코치님 2명이 나눔");
    expect(xpItemLine({ kind: "comeback", xp: 15, member: "m", name: "박○○", info: { gap: 20, split: 2 } })).toBe("박○○님 20일 만에 다시 왔어요 · 코치님 2명이 나눔");
    expect(xpItemLine({ kind: "first", xp: 20, member: "m", name: "이○○", info: {} })).toBe("이○○님 첫 방문");
    expect(xpItemLine({ kind: "renew", xp: 60, member: "m", name: "김○○", info: { share: 0.4 } })).toBe("김○○님 재등록 · 내 몫 40%");
    expect(xpItemLine({ kind: "stay12", xp: 150, member: "m", name: "김○○", info: { share: 1 } })).toBe("김○○님 1년 계속 다녀요");
    expect(xpItemLine({ kind: "starter", xp: 1, member: "m", name: "김○○", info: { share: 0.003 } })).toBe("김○○님 첫 4주 8번 정착 · 내 몫 1%");
  });

  it("회원 줄은 이름 + 님", () => {
    expect(xpItemLine({ kind: "comeback", xp: 30, member: "m", name: "김○○", info: { gap: 16 } })).toBe("김○○님 16일 만에 다시 왔어요");
    expect(xpItemLine({ kind: "renew_first", xp: 200, member: "m", name: null, info: {} })).toBe("회원님 첫 재등록");
  });

  it("주간 — 평소보다 많음 · 8주 최고", () => {
    expect(xpItemLine({ kind: "week_up", xp: 100, member: null, name: null, info: { visitors: 28, usual: 24.3 } })).toBe("지난주 내 시간 28명 · 평소 24명 · 평소보다 많아요");
    expect(xpItemLine({ kind: "week_best", xp: 200, member: null, name: null, info: { visitors: 9, usual: 6 } })).toBe("지난주 내 시간 9명 · 평소 6명 · 8주 중 최고");
    expect(xpItemLine({ kind: "week_best", xp: 200, member: null, name: null, info: { avg: 14.2 } })).toBe("지난주 내 시간 하루 평균 14.2명 · 8주 중 최고");
    expect(xpItemLine({ kind: "week_up", xp: 100, member: null, name: null, info: {} })).toBe("지난주 내 시간 출석 · 평소보다 많아요");
  });

  it("모르는 종류는 이름 그대로", () => {
    expect(xpKindShort("new_kind")).toBe("new_kind");
  });
});

describe("받는 법", () => {
  it("서버 값이 없으면 처음 값", () => {
    const lines = xpRuleLines({});
    expect(lines[0].xp).toBe("+25 ~ 75");
    expect(lines[0].label).toContain("1시간마다");
    expect(lines).toHaveLength(9);
  });

  it("서버 값으로 바뀐다", () => {
    expect(xpRuleLines({ attend_hour: 20, attend_hour_max: 60 })[0].xp).toBe("+20 ~ 60");
  });
});

const G = (o: Partial<XpGrade>): XpGrade => ({ ...GRADE_JAB, ...o });

describe("등급(실력) 글", () => {
  it("점수 · 배수 · 달", () => {
    expect(fmtGradeScore(1.066)).toBe("106.6");
    expect(fmtGradeScore(1.03)).toBe("103");
    expect(fmtGradeScore(0.968)).toBe("96.8");
    expect(fmtMult(1.1)).toBe("×1.1");
    expect(fmtMult(1)).toBe("×1.0");
    expect(monthLabel("2027-01-01")).toBe("1월");
    expect(monthLabel(null)).toBe("");
  });

  it("등급 칸 — 배수 · 측정 중", () => {
    expect(gradeChip(G({ name: "원투", mult: 1.1 }))).toBe("원투 ×1.1");
    expect(gradeChip(G({}))).toBe("잽");
    expect(gradeChip(G({ measuring: true }))).toBe("측정 중");
  });

  it("목록 등급 — 1/1 전에는 미리보기, 뒤에는 확정", () => {
    const live = G({ name: "원투", mult: 1.1, month: "2027-01-01" });
    expect(gradeShown({ grade: G({ applies: false }), gradeLive: live }).name).toBe("원투");
    expect(gradeShown({ grade: G({ applies: true, name: "잽" }), gradeLive: live }).name).toBe("잽");
    expect(gradeShown({ grade: G({}), gradeLive: null }).name).toBe("잽");
  });

  it("지금 곱하는 등급 한 줄", () => {
    const r = { ...GRADE_RULES_DEFAULT, start: "2027-01-01" };
    expect(gradeNowLine({ grade: G({ applies: false }) }, r)).toBe("1/1부터 등급 배수를 경험치에 곱해요");
    expect(gradeNowLine({ grade: G({ applies: true, name: "원투", mult: 1.1, month: "2027-01-01" }) }, r)).toBe("1월 등급 원투 · 이번 달 경험치 ×1.1");
    expect(gradeNowLine({ grade: G({ applies: true, measuring: true, month: "2027-02-01" }) }, r)).toBe("2월 등급 측정 중 · 이번 달 경험치 ×1.0");
    expect(gradeNowLine({ grade: G({ applies: true }) }, r)).toBe("이번 달 등급 잽 · 이번 달 경험치 ×1.0");
    expect(gradeNowLine({ grade: G({}) }, GRADE_RULES_DEFAULT)).toBe("등급 배수는 아직 경험치에 곱하지 않아요");
  });

  it("다음 달 미리보기 — 1주 지나면 1일 숫자와 견줌", () => {
    const r = GRADE_RULES_DEFAULT;
    const official = G({ applies: true, name: "원투", mult: 1.1, score: 1.052, asof: "2027-01-01", month: "2027-01-01" });
    expect(gradeLiveLine({ grade: official, gradeLive: null }, r)).toBeNull();
    expect(gradeLiveLine({ grade: official, gradeLive: G({ name: "원투", score: 1.061, asof: "2027-01-05", month: "2027-02-01" }) }, r)).toBe("지금 숫자로는 2월 원투");
    expect(gradeLiveLine({ grade: official, gradeLive: G({ name: "콤비네이션", score: 1.071, asof: "2027-01-20", month: "2027-02-01" }) }, r)).toBe(
      "지금 숫자로는 2월 콤비네이션 · 1/1 숫자보다 +1.9점",
    );
    expect(gradeLiveLine({ grade: official, gradeLive: G({ score: 1.044, asof: "2027-01-20", month: "2027-02-01" }) }, r)).toBe("지금 숫자로는 2월 잽 · 1/1 숫자보다 -0.8점");
    expect(gradeLiveLine({ grade: official, gradeLive: G({ name: "원투", score: 1.052, asof: "2027-01-20", month: "2027-02-01" }) }, r)).toBe("지금 숫자로는 2월 원투 · 1/1 숫자와 같아요");
    expect(gradeLiveLine({ grade: G({}), gradeLive: G({ measuring: true, members: 25, month: "2027-01-01" }) }, r)).toBe("지금 숫자로는 1월 측정 중 · 내 시간 회원 25명 · 60명부터 등급");
  });

  it("다음 등급까지", () => {
    expect(gradeNextLine(G({ score: 1.066, next: { name: "콤비네이션", min: 1.07, mult: 1.2 } }))).toBe("콤비네이션(×1.2)까지 0.4점");
    expect(gradeNextLine(G({ score: 1.02, next: { name: "원투", min: 1.03, mult: 1.1 } }))).toBe("원투(×1.1)까지 1점");
    expect(gradeNextLine(G({ score: 1.2, next: null }))).toBe("가장 높은 등급이에요");
    expect(gradeNextLine(G({ measuring: true, score: 1 }))).toBeNull();
    expect(gradeNextLine(G({ score: null }))).toBeNull();
    expect(gradeNextLine(G({ score: 1.066, next: { name: "콤비네이션", min: 1.07, mult: 1.2 } }), false)).toBe("콤비네이션까지 0.4점");
  });

  it("비율 줄", () => {
    const r = GRADE_RULES_DEFAULT;
    expect(gradeMetricRow({ key: "attend", raw: 1.041, rate: 1.038, n: 750, usual: 721, base: 1, weight: 0.4 }, r)).toEqual({ label: "출석 · 평소 대비", value: "104%", sub: "750명 · 평소 721명" });
    expect(gradeMetricRow({ key: "renew", raw: 0.739, rate: 0.545, n: 4.94, usual: null, base: 0.45, weight: 0.3 }, r)).toEqual({ label: "재등록", value: "74%", sub: "지점 45% · 내 몫 4.9명" });
    expect(gradeMetricRow({ key: "settle", raw: null, rate: 0.48, n: 0, usual: null, base: 0.48, weight: 0.2 }, r)).toEqual({ label: "정착 · 첫 4주 8번", value: "-", sub: "아직 없음 · 지점 48%로 봐요" });
    expect(gradeMetricRow({ key: "first_back", raw: 0.863, rate: 0.85, n: 7.9, usual: null, base: 0.84, weight: 0.1 }, r).label).toBe("첫 방문 뒤 14일 안에 다시");
    expect(gradeMetricRow({ key: "attend", raw: null, rate: 1, n: 0, usual: null, base: 1, weight: 0.4 }, r).value).toBe("-");
  });

  it("등급 표 · 정하는 법", () => {
    const lines = gradeRuleLines(GRADE_RULES_DEFAULT);
    expect(lines.map((l) => l.xp)).toEqual(["×1.0", "×1.1", "×1.2", "×1.3", "×1.5"]);
    expect(lines[0].label).toBe("잽 · 처음");
    expect(lines[1].label).toBe("원투 · 실력 점수 103부터");
    const note = gradeNote({ ...GRADE_RULES_DEFAULT, weight: { attend: 0.4, renew: 0.3, settle: 0.2, first_back: 0.1 } });
    expect(note).toContain("출석 40% · 재등록 30% · 정착 20% · 첫 방문 뒤 다시 10%");
    expect(note).toContain("12주에 60명");
    expect(note).not.toContain("—");
    expect(gradeNote(GRADE_RULES_DEFAULT)).toContain("최근 12주 비율 4가지");
  });

  it("코치님 접힌 줄 — 다음 달 미리보기로 다음 등급까지", () => {
    expect(gradeTeaser({ gradeLive: G({ name: "원투", score: 1.061, month: "2027-02-01", next: { name: "콤비네이션", min: 1.07, mult: 1.2 } }) })).toBe(
      "2월 등급 미리보기 원투 · 콤비네이션까지 0.9점",
    );
    expect(gradeTeaser({ gradeLive: G({ measuring: true, score: 1 }) })).toBeNull();
    expect(gradeTeaser({ gradeLive: null })).toBeNull();
  });
});

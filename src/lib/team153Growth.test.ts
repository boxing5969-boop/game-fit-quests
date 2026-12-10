import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  COACH_TECH_COPY,
  COACH_TECH_LIMITS,
  GOAL_LEN,
  GOAL_MAX,
  GOAL_SUGGESTIONS,
  JOURNEY_COPY,
  TEAM153_INTERVIEW_SOON,
  TEAM153_TECHNIQUES,
  TEAM153_TECH_LEAD,
  TEAM153_TECH_NOTE,
} from "@/data/team153Growth";
import {
  cleanGoal,
  goalsToSave,
  growthErrorText,
  journeyProgress,
  liveTechs,
  normalizeTeam153Journey,
  normalizeTeam153Techs,
  team153DemoJourney,
  team153DemoTechs,
} from "@/lib/team153Growth";
import { nextTask, team153Demo, team153ErrorText } from "@/lib/team153";

const SQL = readFileSync("supabase/migrations/20261210164551_team153_growth_step1.sql", "utf8");

describe("기술 탭 글 (2차 1단계 · im-not-ai)", () => {
  it("시합 기술은 7가지 · 칸이 모두 차 있다", () => {
    expect(TEAM153_TECHNIQUES).toHaveLength(7);
    expect(new Set(TEAM153_TECHNIQUES.map((t) => t.id)).size).toBe(7);
    for (const t of TEAM153_TECHNIQUES) {
      for (const v of [t.name, t.short, t.why, t.drill, t.check]) expect(v.trim().length, t.id).toBeGreaterThan(0);
    }
  });

  it("회원 글에 긴 줄표 · 이모지 · 금지 표현 · 겁주는 문구가 없다", () => {
    const texts = [
      TEAM153_TECH_LEAD,
      TEAM153_TECH_NOTE,
      TEAM153_INTERVIEW_SOON.title,
      TEAM153_INTERVIEW_SOON.body,
      ...TEAM153_TECHNIQUES.flatMap((t) => [t.name, t.short, t.why, t.drill, t.check]),
      ...Object.values(JOURNEY_COPY),
      ...Object.values(COACH_TECH_COPY),
      ...GOAL_SUGGESTIONS,
    ];
    for (const t of texts) {
      expect(t, t).not.toMatch(/[—–]/);
      expect(t, t).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
      expect(t, t).not.toMatch(/도장|결론적으로|벨트|계급/);
      expect(t, t).not.toMatch(/보험|책임지지|책임을 지지/);
    }
  });

  it("고를 수 있는 목표는 결과가 아니라 과정 · 30자 안", () => {
    for (const g of GOAL_SUGGESTIONS) {
      expect(g.length).toBeLessThanOrEqual(GOAL_LEN);
      expect(g, g).not.toMatch(/이기|우승|입상|1등|금메달/);
    }
  });
});

describe("나의 목표 셋 — 서버와 같은 규칙", () => {
  it("다듬기 · 같은 목표 한 번 · 세 개까지 · 30자", () => {
    expect(cleanGoal("  잽 먼저 내기 \n")).toBe("잽 먼저 내기");
    expect(cleanGoal("가".repeat(40))).toHaveLength(GOAL_LEN);
    expect(goalsToSave([" 잽 먼저 내기 ", "잽 먼저 내기", "", "가드 내리지 않기", "끝까지", "넷째"])).toEqual([
      "잽 먼저 내기",
      "가드 내리지 않기",
      "끝까지",
    ]);
  });

  it("서버 마이그레이션도 세 개 · 30자 · 코치님 기술 글자 수가 같다", () => {
    expect(GOAL_MAX).toBe(3);
    expect(SQL).toContain("cardinality(goals) <= 3");
    expect(SQL).toContain(`_team153_clean(x, ${GOAL_LEN})`);
    expect(SQL).toContain(`char_length(title) between 1 and ${COACH_TECH_LIMITS.title}`);
    expect(SQL).toContain(`char_length(why) between 1 and ${COACH_TECH_LIMITS.why}`);
    expect(SQL).toContain(`char_length(drill) between 1 and ${COACH_TECH_LIMITS.drill}`);
    expect(SQL).toContain(`char_length(check_text) <= ${COACH_TECH_LIMITS.check}`);
  });

  it("서버가 돌려주는 오류마다 회원 말이 있다", () => {
    const codes = [...new Set([...SQL.matchAll(/'error', '([A-Z_]+)'/g)].map((m) => m[1]))];
    expect(codes.length).toBeGreaterThan(5);
    const fallback = team153ErrorText("__none__");
    for (const c of codes) expect(growthErrorText(c), c).not.toBe(fallback);
  });
});

describe("서버 읽기", () => {
  it("성장 여정 — 꺼짐 · 목표 세 개까지 · 마음 체크 1~5만", () => {
    expect(normalizeTeam153Journey({ ok: true, on: false }).on).toBe(false);
    expect(normalizeTeam153Journey(null).on).toBe(false);
    const j = normalizeTeam153Journey({
      ok: true,
      on: true,
      can_edit: true,
      open: true,
      goals: ["a", "", "b", "c", "d"],
      baseline: { conf: 3, worry: 9, at: null },
    });
    expect(j.goals).toEqual(["a", "b", "c"]);
    expect(j.baseline).toBeNull();
    const k = normalizeTeam153Journey({ ok: true, on: true, can_edit: true, goals: [], baseline: { conf: 2, worry: 4, at: "2026-12-10T08:00:00Z" } });
    expect(k.baseline).toEqual({ conf: 2, worry: 4, at: "2026-12-10T08:00:00Z", updated: null });
    expect(k.open).toBe(true);
    expect(journeyProgress(k)).toEqual({ done: 1, total: 2 });
    expect(journeyProgress({ goals: ["a"], baseline: k.baseline })).toEqual({ done: 2, total: 2 });
  });

  it("코치님 기술 — 상태 · 이름 없는 칸 빼기 · 회원에겐 켜진 것만", () => {
    const t = normalizeTeam153Techs({
      ok: true,
      on: true,
      can_write: true,
      can_approve: false,
      techs: [
        { id: "1", title: "잽", why: "w", drill: "d", status: "live", author_name: "김" },
        { id: "2", title: "훅", why: "w", drill: "d", status: "draft", mine: true },
        { id: "3", title: "", why: "w", drill: "d", status: "live" },
        { id: "4", title: "숨김", why: "w", drill: "d", status: "hidden" },
      ],
    });
    expect(t.techs.map((x) => x.id)).toEqual(["1", "2", "4"]);
    expect(t.techs.find((x) => x.id === "2")?.authorName).toBe("코치님");
    expect(liveTechs(t).map((x) => x.id)).toEqual(["1"]);
    expect(normalizeTeam153Techs({ ok: false }).on).toBe(false);
  });

  it("예시 자료 — 대표선수는 여정이 차 있고 · 회원 예시에는 확인 대기 기술이 없다", () => {
    expect(team153DemoJourney("rep").goals.length).toBeGreaterThan(0);
    expect(team153DemoJourney("fan").canEdit).toBe(false);
    expect(team153DemoTechs(false).techs.every((x) => x.status === "live")).toBe(true);
    expect(team153DemoTechs(true).techs.some((x) => x.status === "draft")).toBe(true);
  });
});

describe("다음 할 일 — 목표 셋이 준비물보다 먼저", () => {
  const now = new Date("2026-12-11T03:00:00Z");
  it("목표를 안 적었으면 「나의 목표 셋 정하기」 · 우리 팀 안 성장 여정 칸으로", () => {
    const t = nextTask(team153Demo("rep"), now, { canEdit: true, goals: [] });
    expect(t?.title).toBe("나의 목표 셋 정하기");
    expect(t?.tab).toBe("team");
    expect(t?.anchor).toBe("journey");
  });
  it("목표를 적었으면 준비물 · 여정 정보가 없으면 예전과 같다", () => {
    const a = nextTask(team153Demo("rep"), now, { canEdit: true, goals: ["잽 먼저 내기"] });
    const b = nextTask(team153Demo("rep"), now);
    expect(a?.anchor).toBe("gear");
    expect(b?.title).toBe(a?.title);
  });
});

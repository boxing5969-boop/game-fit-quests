import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { AFFIRM_TIME_OPTIONS, affirmCandidates, affirmListOf, affirmMindSession, affirmTimeLabel, nextAffirm, parseAffirmState } from "./affirm153";

const RAW = {
  day: "2026-12-06",
  items: [
    { id: "c01", cat: "confidence", text: "가" },
    { id: "c02", cat: "confidence", text: "나" },
    { id: "d01", cat: "diet", text: "다" },
    { id: "t01", cat: "thanks", text: "라" },
    { id: 7, cat: "x", text: "버림" },
  ],
  settings: { push_on: true, times: [1260, 450, 455, 300, 1320], cats: ["confidence", "thanks", "nope"] },
  favs: ["c02"],
  hidden: ["t01"],
  mine: [{ id: "m:00000000-0000-4000-8000-000000000001", text: "나만의 말", kind: "goal" }],
  today: { id: "c02", cat: "confidence", text: "나" },
};

describe("153 확언 (2026-12-05 · 예씨처럼)", () => {
  it("서버 응답을 화면 모양으로 — 모르는 값은 버린다", () => {
    const st = parseAffirmState(RAW);
    expect(st.items).toHaveLength(4);
    // 알림 시간 — 30분 단위 · 6:00~21:30 만 · 순서대로
    expect(st.settings).toEqual({ push_on: true, times: [450, 1260], cats: ["confidence", "thanks"] });
    expect(st.mine[0].kind).toBe("goal");
    expect(st.today?.id).toBe("c02");
    expect(parseAffirmState(null).settings.cats).toHaveLength(6);
    expect(parseAffirmState({ settings: { cats: [] } }).settings.cats).toHaveLength(6);
  });

  it("후보 = 고른 카테고리(숨긴 것 빼고) + 나만의 확언 · 오늘의 확언이 맨 앞", () => {
    const list = affirmCandidates(parseAffirmState(RAW));
    expect(list.map((x) => x.id)).toEqual(["c02", "c01", "m:00000000-0000-4000-8000-000000000001"]);
    expect(list[2].cat).toBe("mine");
  });

  it("「다른 확언」은 다음 것 · 끝이면 처음", () => {
    const list = affirmCandidates(parseAffirmState(RAW));
    expect(nextAffirm(list, "c02")?.id).toBe("c01");
    expect(nextAffirm(list, list[2].id)?.id).toBe("c02");
    expect(nextAffirm([], null)).toBeNull();
  });

  it("카테고리 카드 · 즐겨찾기 · 나만의 문구 목록 · 이전으로 넘기기", () => {
    const st = parseAffirmState(RAW);
    expect(affirmListOf(st, "confidence").map((x) => x.id)).toEqual(["c01", "c02"]);
    expect(affirmListOf(st, "thanks")).toHaveLength(0); // 숨김
    expect(affirmListOf(st, "favs").map((x) => x.id)).toEqual(["c02"]);
    expect(affirmListOf(st, "mine")[0]).toMatchObject({ cat: "mine", kind: "goal" });
    const list = affirmCandidates(st);
    expect(nextAffirm(list, "c02", -1)?.id).toBe(list[list.length - 1].id);
  });

  it("알림 시간 — 6:00~21:30 30분 단위 · 이름", () => {
    expect(AFFIRM_TIME_OPTIONS[0]).toBe(360);
    expect(AFFIRM_TIME_OPTIONS[AFFIRM_TIME_OPTIONS.length - 1]).toBe(1290);
    expect(AFFIRM_TIME_OPTIONS).toHaveLength(32);
    expect(affirmTimeLabel(450)).toBe("아침 7:30");
    expect(affirmTimeLabel(750)).toBe("점심 12:30");
    expect(affirmTimeLabel(1260)).toBe("밤 9:00");
    expect(affirmTimeLabel(1110)).toBe("저녁 6:30");
  });

  it("1분 명상 — 확언을 세 번 말하고 중괄호는 지운다", () => {
    const s = affirmMindSession("나는 {goal} 해낸다");
    const says = s.cues.filter((c) => c.k === "say" && c.text === "나는 goal 해낸다");
    expect(says).toHaveLength(3);
    expect(s.id).toBe("affirm-1m");
    expect(s.closing).toBe("나는 goal 해낸다");
  });
});

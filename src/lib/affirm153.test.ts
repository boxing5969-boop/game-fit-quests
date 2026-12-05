import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { affirmCandidates, affirmMindSession, nextAffirm, parseAffirmState } from "./affirm153";

const RAW = {
  day: "2026-12-06",
  items: [
    { id: "c01", cat: "confidence", text: "가" },
    { id: "c02", cat: "confidence", text: "나" },
    { id: "d01", cat: "diet", text: "다" },
    { id: "t01", cat: "thanks", text: "라" },
    { id: 7, cat: "x", text: "버림" },
  ],
  settings: { push_on: true, slots: [1, 3, 9], cats: ["confidence", "thanks", "nope"] },
  favs: ["c02"],
  hidden: ["t01"],
  mine: [{ id: "m:00000000-0000-4000-8000-000000000001", text: "나만의 말" }],
  today: { id: "c02", cat: "confidence", text: "나" },
};

describe("153 확언 (2026-12-05 · 예씨처럼)", () => {
  it("서버 응답을 화면 모양으로 — 모르는 값은 버린다", () => {
    const st = parseAffirmState(RAW);
    expect(st.items).toHaveLength(4);
    expect(st.settings).toEqual({ push_on: true, slots: [1, 3], cats: ["confidence", "thanks"] });
    expect(st.today?.id).toBe("c02");
    expect(parseAffirmState(null).settings.cats).toHaveLength(5);
    expect(parseAffirmState({ settings: { cats: [] } }).settings.cats).toHaveLength(5);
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

  it("1분 명상 — 확언을 세 번 말하고 중괄호는 지운다", () => {
    const s = affirmMindSession("나는 {goal} 해낸다");
    const says = s.cues.filter((c) => c.k === "say" && c.text === "나는 goal 해낸다");
    expect(says).toHaveLength(3);
    expect(s.id).toBe("affirm-1m");
    expect(s.closing).toBe("나는 goal 해낸다");
  });
});

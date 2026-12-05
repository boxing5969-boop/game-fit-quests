import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import {
  AFFIRM_CATS,
  AFFIRM_MINE_KINDS,
  AFFIRM_THEMES,
  AFFIRM_TIME_OPTIONS,
  affirmCandidates,
  affirmItemTitle,
  affirmListOf,
  affirmMindSession,
  affirmTimeLabel,
  journalGroups,
  nextAffirm,
  parseAffirmState,
} from "./affirm153";
import { readFileSync } from "node:fs";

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
    expect(parseAffirmState(null).settings.cats).toHaveLength(11);
    expect(parseAffirmState({ settings: { cats: [] } }).settings.cats).toHaveLength(11);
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

  it("2차(12/6) — 감사 일기 · 새 종류 · 서버 테마 · 오늘의 확언 종류", () => {
    const st = parseAffirmState({
      ...RAW,
      mine: [
        { id: "m:a", text: "할 일 하나", kind: "todo" },
        { id: "m:b", text: "명언 하나", kind: "quote" },
        { id: "m:c", text: "옛 화면 감사", kind: "thanks" }, // 감사는 감사 일기로만
        { id: "m:d", text: "모르는 종류", kind: "zzz" },
      ],
      journal: [
        { id: "m:j1", text: "오늘 감사", day: "2026-12-06" },
        { id: "m:j2", text: "어제 감사", day: "2026-12-05" },
        { id: "m:j3", text: "그제 감사", day: "2026-12-04" },
        { id: "m:j4", text: "날짜 틀림", day: "12/4" },
      ],
      journal_days: 3,
      journal_streak: "2",
      theme: "puppy",
      today: { id: "m:j1", cat: "mine", text: "오늘 감사", kind: "thanks" },
    });
    expect(st.mine.map((m) => m.kind)).toEqual(["todo", "quote", "affirm"]);
    expect(st.journal).toHaveLength(3);
    expect(st.journalStreak).toBe(2);
    expect(st.theme).toBe("puppy");
    expect(st.today).toMatchObject({ cat: "mine", kind: "thanks" });
    expect(affirmItemTitle(st.today!)).toBe("감사 일기");
    expect(affirmItemTitle({ cat: "mine", kind: "todo" })).toBe("할 일");
    expect(affirmItemTitle({ cat: "love" })).toBe("사랑");
    // 후보에 감사 일기가 섞이고 · 감사 일기 목록은 따로
    expect(affirmCandidates(st).some((x) => x.id === "m:j2")).toBe(true);
    expect(affirmListOf(st, "journal").map((x) => x.id)).toEqual(["m:j1", "m:j2", "m:j3"]);
    expect(parseAffirmState({ theme: "zzz" }).theme).toBeNull();
  });

  it("감사 일기 날짜 묶음 — 오늘 · 어제 · 12월 3일 (목)", () => {
    const g = journalGroups(
      [
        { id: "1", text: "a", day: "2026-12-06" },
        { id: "2", text: "b", day: "2026-12-06" },
        { id: "3", text: "c", day: "2026-12-05" },
        { id: "4", text: "d", day: "2026-12-03" },
      ],
      "2026-12-06",
    );
    expect(g.map((x) => x.label)).toEqual(["오늘", "어제", "12월 3일 (목)"]);
    expect(g[0].entries).toHaveLength(2);
  });

  it("화면 목록 = DB 목록 (카테고리 · 문구 종류 · 테마)", () => {
    const sql = readFileSync("supabase/migrations/20261206032826_affirm153_yessi_all.sql", "utf8");
    const cats = sql.match(/_affirm_all_cats\(\)[\s\S]*?select array\[([^\]]+)\]/)![1];
    expect(cats.replace(/[\s']/g, "").split(",")).toEqual([...AFFIRM_CATS]);
    const themes = sql.match(/_affirm_themes\(\)[\s\S]*?select array\[([^\]]+)\]/)![1];
    expect(themes.replace(/[\s']/g, "").split(",")).toEqual(AFFIRM_THEMES.map((t) => t.key));
    const kinds = sql.match(/affirm_mine_kind_check\s+check \(kind in \(([^)]+)\)/)![1];
    expect(kinds.replace(/[\s']/g, "").split(",").sort()).toEqual([...AFFIRM_MINE_KINDS.map((k) => k.kind), "thanks"].sort());
    // 새 확언 100개 — 카테고리마다 20개 · 같은 글 없음
    const rows = [...sql.matchAll(/\('([a-z]\d{2})', '(\w+)', '([^']+)', (\d+)\)/g)];
    expect(rows).toHaveLength(100);
    const old = readFileSync("supabase/migrations/20261205175521_affirm153.sql", "utf8");
    const oldTexts = [...old.matchAll(/\('[a-z]\d{2}', '\w+', '([^']+)', \d+\)/g)].map((m) => m[1]);
    const texts = rows.map((r) => r[3]);
    expect(new Set([...texts, ...oldTexts]).size).toBe(texts.length + oldTexts.length);
    expect(texts.every((t) => !t.includes("—"))).toBe(true);
  });
});

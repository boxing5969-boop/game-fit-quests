import { beforeEach, describe, expect, it, vi } from "vitest";
import { activeCombos, mineCombo } from "./comboCall";
import { totalMs } from "./boxingTimer";
import { QUICK_ROUTINES, ROUTINE_MAX, loadCombo, loadComboTimer, loadRoutines, normalizeRoutines, routineKey, saveRoutines } from "./comboStore";

beforeEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

describe("콤보 저장 루틴", () => {
  it("내 콤보를 포함해 저장했다가 같은 설정으로 불러온다", () => {
    const r = { ...QUICK_ROUTINES[0], id: "mine", name: "미트", o: { ...QUICK_ROUTINES[0].o, menu: "mine" as const }, mine: [mineCombo("JTH")] };
    expect(saveRoutines([r])).toBe(true);
    const [loaded] = loadRoutines();
    expect(loaded).toEqual(r);
    expect(activeCombos(loaded.o, loaded.mine).map((x) => x.moves.join(""))).toEqual(["JTH"]);
  });
  it("손상된 JSON과 동작이 없는 내 콤보 루틴은 빈 목록으로 복구한다", () => {
    localStorage.setItem("153combo:routines", "broken");
    expect(loadRoutines()).toEqual([]);
    expect(normalizeRoutines([null, {}, { ...QUICK_ROUTINES[0], o: { menu: "mine" }, mine: ["?", ""] }])).toEqual([]);
  });
  it("불러올 때 과도한 시간·개수와 같은 ID를 다듬는다", () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({ ...QUICK_ROUTINES[0], id: `r${i}`, s: { roundSec: Infinity, rounds: 999 }, mine: [] }));
    const got = normalizeRoutines([rows[0], rows[0], ...rows]);
    expect(got).toHaveLength(ROUTINE_MAX);
    expect(new Set(got.map((x) => x.id)).size).toBe(ROUTINE_MAX);
    expect(got[0].s.rounds).toBe(20);
    expect(Number.isFinite(totalMs(got[0].s))).toBe(true);
  });
  it("보관함의 사용하지 않는 콤보가 늘어도 같은 루틴으로 판단한다", () => {
    const r = QUICK_ROUTINES[0];
    const mine = [mineCombo("JTH")];
    const o = { ...r.o, menu: "mine" as const };
    expect(routineKey(o, r.s, mine)).toBe(routineKey({ ...o, off: ["m-TT"] }, r.s, [...mine, mineCombo("TT")]));
  });
  it("저장 공간 오류를 성공으로 표시하지 않는다", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    expect(saveRoutines([QUICK_ROUTINES[0]])).toBe(false);
  });
  it("빠른 루틴의 안내 시간은 준비와 마지막을 제외한 휴식을 포함한다", () => {
    expect(QUICK_ROUTINES.map((r) => totalMs(r.s))).toEqual([70000, 610000, 280000]);
  });
  it("처음에는 1분 맛보기로 열고 기존 회원의 설정은 유지한다", () => {
    expect(loadCombo()).toEqual(QUICK_ROUTINES[0].o);
    expect(loadComboTimer()).toEqual(QUICK_ROUTINES[0].s);
    localStorage.setItem("153combo:settings", JSON.stringify({ ...QUICK_ROUTINES[1].o, pace: "fast" }));
    expect(loadCombo().pace).toBe("fast");
    expect(loadComboTimer().roundSec).toBe(180);
    localStorage.setItem("153combo:timer", JSON.stringify({ ...QUICK_ROUTINES[1].s, roundSec: 240 }));
    expect(loadComboTimer().roundSec).toBe(240);
  });
});

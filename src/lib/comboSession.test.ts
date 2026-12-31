import { describe, expect, it } from "vitest";
import { cuesBetween, totalMs, type TimerSettings } from "@/lib/boxingTimer";
import { BAG_STEPS, DEFAULT_COMBO, MOVES, SHADOW_STEPS, SONGS, dashSec, type ComboOptions } from "@/lib/comboCall";
import { menuVoice, newSession, normalizeLog, planOf, roundAt, saysBetween, todayKey, weekSum } from "@/lib/comboSession";
import { coachLen } from "@/lib/coachVoice";

const T: TimerSettings = { roundSec: 180, restSec: 30, rounds: 3, prepSec: 10, warn10: true };
const opt = (p: Partial<ComboOptions>): ComboOptions => ({ ...DEFAULT_COMBO, ...p });
const session = (o: ComboOptions, s = T) => newSession(o, [], s, coachLen, 9);

describe("목소리 묶음", () => {
  it("표에 적힌 말은 모두 파일에 있다", () => {
    const need = new Set<string>(["one", "ppak", "again", "next", "slowly", "atonce", "last30", "dash", "faster", "more", "tensec", "dontstop", "end", "lastlap", "lastround", "letsgo", "breathe", "water", "well", "ready"]);
    for (const m of Object.values(MOVES)) need.add(m.voice);
    for (const s of [...BAG_STEPS, ...SHADOW_STEPS]) for (const x of s.combos) need.add(x.call!);
    for (const s of SONGS) {
      need.add(s.voice);
      for (const g of s.groups) need.add(g.call!);
    }
    for (const menu of ["yeonta", "bag", "shadow", "mine"] as const) need.add(menuVoice(opt({ menu })));
    need.add(menuVoice(opt({ menu: "shadow", shadowStep: "dodge" })));
    for (const v of ["good", "handsup", "yes", "relax", "heel", "chin"]) need.add(v);
    expect([...need].filter((v) => !coachLen(v))).toEqual([]);
  });
  it("한 마디는 짧고(0.6초 안), 통째로 부르는 콤보는 2초 안", () => {
    for (const m of Object.values(MOVES)) expect(coachLen(m.voice)).toBeLessThan(0.6);
    for (const s of [...BAG_STEPS, ...SHADOW_STEPS]) for (const x of s.combos) expect(coachLen(x.call!)).toBeLessThan(2);
  });
});

describe("한 판의 말", () => {
  it("준비 → 라운드 → 쉬는 시간 → 마지막 라운드", () => {
    const x = session(opt({ menu: "bag", bagStep: "basic" }));
    const all = saysBetween(x, -1, totalMs(T)!);
    expect(all[0]).toEqual({ v: "mbag", at: 300 });
    expect(all[1].v).toBe("ready");
    expect(all[1].at).toBeLessThan(7_000);
    const rest1 = all.filter((q) => q.at > 190_000 && q.at < 220_000).map((q) => q.v);
    expect(rest1).toEqual(["breathe", "water", "letsgo"]);
    expect(all.filter((q) => q.at > 400_000 && q.at < 430_000).map((q) => q.v)).toEqual(["breathe", "water", "lastround"]);
  });
  it("나눠서 물어도 한 번에 물은 것과 같다(빠지거나 두 번 나오지 않는다)", () => {
    for (const o of [opt({}), opt({ menu: "bag", bagStep: "pro", order: "mix" }), opt({ menu: "shadow", shadowStep: "dodge" })]) {
      const x = session(o);
      const all = saysBetween(x, -1, totalMs(T)!);
      const got = [];
      for (let t = -1; t < totalMs(T)!; t += 137) got.push(...saysBetween(x, t, Math.min(totalMs(T)!, t + 137)));
      expect(got).toEqual(all);
    }
  });
  it("진짜 목소리 길이로도 말이 겹치지 않고, 쉬는 시간 공 소리 · 삐 소리와도 떨어져 있다", () => {
    const bad: string[] = [];
    const timers: TimerSettings[] = [T, { ...T, roundSec: 60, restSec: 10, rounds: 4, prepSec: 5 }, { ...T, roundSec: 120, restSec: 60, rounds: 2, prepSec: 10 }, { ...T, roundSec: 30, restSec: 10, rounds: 3, prepSec: 0 }];
    for (const s of timers)
      for (const pace of ["slow", "normal", "fast"] as const) {
        const list: ComboOptions[] = [
          ...SONGS.flatMap((q) => (["all", "fade", "number"] as const).map((guide) => opt({ menu: "yeonta", song: q.id, guide, pace }))),
          ...BAG_STEPS.flatMap((q) => (["each", "mix"] as const).flatMap((order) => [true, false].map((dash) => opt({ menu: "bag", bagStep: q.id, order, pace, dash })))),
          ...SHADOW_STEPS.flatMap((q) => (["each", "mix"] as const).map((order) => opt({ menu: "shadow", shadowStep: q.id, order, pace }))),
        ];
        for (const o of list) {
          const x = session(o, s);
          const all = saysBetween(x, -1, totalMs(s)!);
          const name = `${o.menu} ${o.song}/${o.bagStep}/${o.shadowStep} ${o.guide} ${o.order} ${pace} ${s.roundSec}초`;
          for (let i = 1; i < all.length; i++) {
            const over = all[i - 1].at + coachLen(all[i - 1].v) * 1000 - all[i].at;
            if (over > 130) bad.push(`${name}: ${all[i - 1].v}→${all[i].v} ${Math.round(over)}ms`);
          }
          /* 쉬는 시간 끝 삐 · 삐 · 삐 위에 말이 얹히지 않게 */
          for (const q of cuesBetween(s, -1, totalMs(s)!).filter((q) => q.kind === "tick"))
            for (const w of all) if (w.at < q.at && w.at + coachLen(w.v) * 1000 > q.at + 60) bad.push(`${name}: ${w.v} 이 삐 소리에 걸림`);
        }
      }
    expect(bad.slice(0, 12)).toEqual([]);
  });
  it("무제한 라운드도 멀리까지 부른다", () => {
    const x = session(opt({ menu: "bag" }), { ...T, rounds: 0 });
    const from = 10_000 + 40 * 210_000;
    expect(saysBetween(x, from, from + 20_000).length).toBeGreaterThan(2);
    expect(x.plans.size).toBeLessThan(4);
  });
  it("라운드 안에서만 묶음을 준다", () => {
    const x = session(opt({ menu: "bag" }));
    expect(roundAt(x, 5_000)).toBeNull();
    expect(roundAt(x, 200_000)).toBeNull();
    const r = roundAt(x, 230_000)!;
    expect(r.round).toBe(2);
    expect(r.t).toBe(10_000);
    expect(r.blocks).toBe(planOf(x, 2));
    expect(dashSec(x.o, T.roundSec)).toBe(30);
  });
});

describe("이 기기에 남기는 것", () => {
  it("모르는 모양은 버린다", () => {
    expect(normalizeLog([{ d: "2026-12-31", n: "연타 3번", r: 3, c: 20, p: 100 }, { d: "어제" }, 3, null, { d: "2026-12-30", c: -1 }])).toEqual([
      { d: "2026-12-31", n: "연타 3번", r: 3, c: 20, p: 100 },
      { d: "2026-12-30", n: "", r: 0, c: 0, p: 0 },
    ]);
    expect(normalizeLog("x")).toEqual([]);
  });
  it("이번 주는 월요일부터", () => {
    const thu = new Date(2026, 11, 31, 9, 0);
    expect(todayKey(thu)).toBe("2026-12-31");
    const log = normalizeLog([
      { d: "2026-12-27", p: 50 },
      { d: "2026-12-28", p: 60 },
      { d: "2026-12-31", p: 70 },
    ]);
    expect(weekSum(log, thu)).toEqual({ times: 2, punches: 130 });
  });
});

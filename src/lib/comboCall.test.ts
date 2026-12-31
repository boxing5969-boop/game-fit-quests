import { describe, expect, it } from "vitest";
import {
  BAG_STEPS,
  DEFAULT_COMBO,
  MOVES,
  PACES,
  SHADOW_STEPS,
  SONGS,
  activeCombos,
  blockAt,
  comboLine,
  dashSec,
  guideAt,
  isPunch,
  litAt,
  mineCombo,
  nameOf,
  normalizeCombo,
  normalizeMine,
  planRound,
  songBeats,
  songLine,
  songOf,
  tallyAt,
  wordsOf,
  type Block,
  type ComboOptions,
  type MoveKey,
} from "@/lib/comboCall";

const mv = (s: string) => [...s] as MoveKey[];
/** 시험용 목소리 길이 — 낱말은 0.33초, 통째로 부르는 말은 동작마다 0.3초쯤 */
const len = (v: string) => (v === "one" || v === "ppak" || Object.values(MOVES).some((m) => m.voice === v) ? 0.33 : v === "last30" ? 1 : v === "slowly" ? 1.3 : 0.8);
const opt = (p: Partial<ComboOptions>): ComboOptions => ({ ...DEFAULT_COMBO, ...p });
const says = (b: Block[]) => b.flatMap((x) => x.says).sort((x, y) => x.at - y.at);

describe("말 — 우리 구령", () => {
  it("투 앞의 잽은 「원」, 혼자거나 거듭하면 「잽」", () => {
    expect(wordsOf(mv("JT")).map((w) => w.t)).toEqual(["원", "투"]);
    expect(wordsOf(mv("JQ")).map((w) => w.t)).toEqual(["잽", "빽"]);
    expect(wordsOf(mv("JJT")).map((w) => w.t)).toEqual(["잽", "잽", "투"]);
  });
  it("쓱 다음 뒷손 카운터는 「빡」, 혼자면 「카운터」", () => {
    expect(nameOf(mv("JTSX"))).toBe("원투 쓱빡");
    expect(nameOf(mv("QX"))).toBe("빽 카운터");
  });
  it("훅은 늘 「훅」 — 「쓰리」는 앞손을 한 번 더 곧게 칠 때만", () => {
    expect(nameOf(mv("JTH"))).toBe("원투 훅");
    expect(nameOf(mv("JTK"))).toBe("원투쓰리");
    for (const s of [...BAG_STEPS, ...SHADOW_STEPS]) for (const x of s.combos) expect(nameOf(x.moves).includes("쓰리")).toBe(x.moves.includes("K"));
  });
});

describe("연타 1~5번 · 리그 미션 — 대표님이 정한 순서", () => {
  it("1번 잽잽 원투 → 5번 = 3번 + 원투쓱투원투 (묶음마다 빽, 4 · 5번 마지막만 없음)", () => {
    expect(songLine(songOf(1))).toBe("잽 빽 · 잽 빽 · 원투 빽");
    expect(songLine(songOf(2))).toBe("잽 빽 · 잽 빽 · 원투 빽 · 원투쓰리 빽");
    expect(songLine(songOf(3))).toBe("잽 빽 · 잽 빽 · 원투 빽 · 원투쓰리 빽 · 원투 빽");
    expect(songLine(songOf(4))).toBe("잽 빽 · 잽 빽 · 원투 빽 · 원투쓰리 빽 · 원투 빽 · 원투 쓱빡");
    expect(songLine(songOf(5))).toBe("잽 빽 · 잽 빽 · 원투 빽 · 원투쓰리 빽 · 원투 빽 · 원투 쓱 투 원투");
  });
  it("5번은 여섯 묶음 · 주먹 14방", () => {
    const s = songOf(5);
    expect(s.groups).toHaveLength(6);
    expect(s.groups.flatMap((x) => x.moves).filter(isPunch)).toHaveLength(14);
  });
  it("레벨 10 = 잽 잽 원투 → 빽 카운터 → 돌고 원투 → 빽 카운터 (원투를 하나로 세면 9동작)", () => {
    expect(songLine(songOf(10))).toBe("잽 잽 · 원투 · 빽 카운터 · 돌고 원투 · 빽 카운터");
    const all = songOf(10).groups.flatMap((x) => wordsOf(x.moves).map((w) => w.t));
    expect(all.length - all.filter((t) => t === "원").length).toBe(9);
  });
  it("레벨 20 = 콤보 드릴 18동작 (원투를 하나로)", () => {
    const all = songOf(20).groups.flatMap((x) => wordsOf(x.moves).map((w) => w.t));
    expect(all.join(" ")).toBe("원 투 훅 더킹 훅 더킹 훅 더킹 위빙 투 훅 훅 더킹 카운터 훅 어퍼 더킹 카운터 훅");
    expect(all.length - all.filter((t) => t === "원").length).toBe(18);
  });
  it("박자는 시범에서 잰 것 — 이어 치기 0.36 · 빠지기 0.54 · 다음 묶음 0.8", () => {
    const { hits } = songBeats(songOf(2));
    expect(hits[0][1] - hits[0][0]).toBeCloseTo(0.54);
    expect(hits[1][0] - hits[0][1]).toBeCloseTo(0.8);
    expect(hits[3][1] - hits[3][0]).toBeCloseTo(0.36);
    expect(hits[3][2] - hits[3][1]).toBeCloseTo(0.36);
  });
});

describe("콤보 표", () => {
  it("id 는 겹치지 않고, 처음 단계 샌드백에는 훅 · 어퍼가 없다", () => {
    const ids = [...BAG_STEPS, ...SHADOW_STEPS].flatMap((s) => s.combos.map((x) => x.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const x of BAG_STEPS[0].combos) expect(x.moves.some((k) => "HRUVB".includes(k))).toBe(false);
    for (const x of SHADOW_STEPS[0].combos) expect(x.moves.some((k) => "HRUVBDWS".includes(k))).toBe(false);
  });
  it("빼 둔 콤보는 부르지 않고, 다 빼 두면 모두 부른다", () => {
    const o = opt({ menu: "bag", bagStep: "first", off: ["b-jj"] });
    expect(activeCombos(o).map((x) => x.id)).not.toContain("b-jj");
    const all = BAG_STEPS[0].combos.map((x) => x.id);
    expect(activeCombos({ ...o, off: all })).toHaveLength(all.length);
  });
});

/** 고를 수 있는 모든 것 × 빠르기 × 순서 × 라운드 길이 */
const CASES: [string, ComboOptions, number, number][] = [];
for (const pace of ["slow", "normal", "fast"] as const)
  for (const roundSec of [30, 60, 120, 180, 300])
    for (const round of [1, 2, 4]) {
      for (const s of SONGS) for (const guide of ["all", "fade", "number"] as const) CASES.push([`연타 ${s.id} ${guide} ${pace} ${roundSec}초 ${round}R`, opt({ menu: "yeonta", song: s.id, guide, pace }), roundSec, round]);
      for (const order of ["each", "mix"] as const) {
        for (const s of BAG_STEPS) for (const dash of [true, false]) CASES.push([`샌드백 ${s.id} ${order} ${pace} ${roundSec}초 ${round}R 대시${dash}`, opt({ menu: "bag", bagStep: s.id, order, pace, dash }), roundSec, round]);
        for (const s of SHADOW_STEPS) CASES.push([`섀도 ${s.id} ${order} ${pace} ${roundSec}초 ${round}R`, opt({ menu: "shadow", shadowStep: s.id, order, pace }), roundSec, round]);
      }
    }

describe("한 라운드 — 고를 수 있는 모든 경우", () => {
  it("부르는 말이 서로 겹치지 않고, 공이 울리기 전에 다 친다", () => {
    const bad: string[] = [];
    for (const [name, o, roundSec, round] of CASES) {
      const b = planRound({ o, round, roundSec, seed: 7, len });
      if (!b.length) {
        bad.push(`${name}: 비었음`);
        continue;
      }
      const s = says(b);
      for (let i = 1; i < s.length; i++) {
        const over = s[i - 1].at + len(s[i - 1].v) * 1000 - s[i].at;
        /* 빠른 연타에서 낱말 끝이 살짝 물리는 것(0.15초)까지는 앞말을 줄여 이어 부른다 */
        if (over > 150) bad.push(`${name}: ${s[i - 1].v}→${s[i].v} ${over}ms 겹침 @${s[i].at}`);
      }
      for (const x of b) {
        if (x.kind !== "dash" && x.hits[x.hits.length - 1] > roundSec * 1000 - 600) bad.push(`${name}: 공 울린 뒤에 침 ${x.id}`);
        if (x.hits.some((h, i) => i > 0 && h <= x.hits[i - 1])) bad.push(`${name}: 차례 뒤바뀜 ${x.id}`);
        if (x.kind !== "dash" && (x.hits.length !== x.moves.length || x.lit.length !== x.moves.length)) bad.push(`${name}: 글자 수 다름 ${x.id}`);
        if (x.says.some((q) => q.at < 0 || q.at > roundSec * 1000)) bad.push(`${name}: 라운드 밖 구령 ${x.id}`);
      }
      for (let i = 1; i < b.length; i++) if (b[i].at < b[i - 1].at) bad.push(`${name}: 묶음 차례`);
    }
    expect(bad.slice(0, 12)).toEqual([]);
  });

  it("보통 빠르기 샌드백 3분 — 처음 한 번 천천히, 그다음은 듣고 치기 · 마지막 30초는 대시", () => {
    const o = opt({ menu: "bag", bagStep: "basic" });
    const b = planRound({ o, round: 1, roundSec: 180, seed: 1, len });
    expect(b[0].together).toBe(true);
    expect(b[1].together).toBe(false);
    expect(b[0].says.map((x) => x.v)[0]).toBe("slowly");
    expect(b[1].says[0].v).toBe("atonce");
    const dash = b[b.length - 1];
    expect(dash.kind).toBe("dash");
    expect(dash.at).toBe(150_000);
    expect(dash.says.map((x) => x.v)).toContain("tensec");
    /* 하나씩 — 6번 하고 다음 콤보로 */
    const six = b.filter((x) => x.id === "b-jth");
    expect(six).toHaveLength(PACES.normal.reps);
    expect(six.map((x) => x.rep?.n)).toEqual([1, 2, 3, 4, 5, 6]);
    const next = b[PACES.normal.reps];
    expect(next.id).toBe("b-jh");
    expect(next.says[0].v).toBe("next");
    /* 1분에 열 번에서 스무 번 */
    const n = tallyAt(b, 150_000).combos;
    expect(n).toBeGreaterThan(24);
    expect(n).toBeLessThan(55);
  });

  it("하나씩 익히기는 다음 라운드에 다음 콤보부터 이어 간다", () => {
    const o = opt({ menu: "bag", bagStep: "basic", dash: false });
    const r1 = planRound({ o, round: 1, roundSec: 60, seed: 3, len });
    const r2 = planRound({ o, round: 2, roundSec: 60, seed: 3, len });
    const last1 = r1[r1.length - 1].id;
    const order = BAG_STEPS[1].combos.map((x) => x.id);
    expect([0, 1]).toContain((order.indexOf(r2[0].id) - order.indexOf(last1) + order.length) % order.length);
    expect(r2[0].rep?.n).toBe(1);
  });

  it("섞어 부르기는 모두 나오고, 같은 콤보는 「다시!」로만 두 번 이어진다", () => {
    const o = opt({ menu: "bag", bagStep: "basic", order: "mix", dash: false });
    const b = planRound({ o, round: 1, roundSec: 300, seed: 11, len });
    expect(new Set(b.map((x) => x.id)).size).toBe(BAG_STEPS[1].combos.length);
    for (let i = 1; i < b.length; i++) if (b[i].id === b[i - 1].id) expect(b[i].says[0].v).toBe("again");
    for (let i = 2; i < b.length; i++) expect(b[i].id === b[i - 1].id && b[i].id === b[i - 2].id).toBe(false);
  });

  it("같은 씨앗이면 같은 판, 라운드가 다르면 다른 판", () => {
    const o = opt({ menu: "shadow", shadowStep: "basic", order: "mix" });
    const a = planRound({ o, round: 1, roundSec: 180, seed: 5, len });
    expect(planRound({ o, round: 1, roundSec: 180, seed: 5, len })).toEqual(a);
    expect(planRound({ o, round: 2, roundSec: 180, seed: 5, len }).map((x) => x.id)).not.toEqual(a.map((x) => x.id));
  });

  it("피하기는 부르는 사이가 들쭉날쭉하다", () => {
    const b = planRound({ o: opt({ menu: "shadow", shadowStep: "dodge" }), round: 1, roundSec: 180, seed: 2, len });
    const gap = b.slice(1).map((x, i) => x.at - b[i].hits[b[i].hits.length - 1]);
    expect(Math.max(...gap) - Math.min(...gap)).toBeGreaterThan(900);
  });

  it("10초 전 딱딱이 자리에는 콤보를 부르지 않고 「십 초!」만", () => {
    for (const menu of ["bag", "shadow"] as const) {
      const b = planRound({ o: opt({ menu, dash: false, order: "mix" }), round: 1, roundSec: 180, seed: 4, len });
      const inWin = says(b).filter((x) => x.at + len(x.v) * 1000 > 169_900 && x.at < 171_250);
      expect(inWin.map((x) => x.v)).toEqual(["tensec"]);
    }
  });
});

describe("갈수록 줄이기", () => {
  it("전부 → 묶음만 → 마지막은 혼자", () => {
    const m = Array.from({ length: 12 }, (_, i) => guideAt("fade", i + 1, 12, 1));
    expect(m[0]).toBe("all");
    expect(m[11]).toBe("none");
    expect(m).toContain("group");
    expect(m).toEqual([...m].sort((a, b) => ["all", "group", "none"].indexOf(a) - ["all", "group", "none"].indexOf(b)));
  });
  it("혼자 하는 바퀴는 번호만 부른다", () => {
    const b = planRound({ o: opt({ guide: "number", song: 3 }), round: 1, roundSec: 60, seed: 1, len });
    const lap1 = b.filter((x) => x.lap?.n === 1).flatMap((x) => x.says.map((q) => q.v));
    expect(lap1[0]).toBe("n3");
    expect(lap1.filter((v) => ["jab", "one", "cross", "back"].includes(v))).toEqual([]);
    /* 글자는 친 다음에 보여 준다 — 번호만 부르는 바퀴에만 표시가 붙는다 */
    expect(b.every((x) => x.quiet)).toBe(true);
    const f = planRound({ o: opt({ guide: "fade", song: 1 }), round: 1, roundSec: 120, seed: 1, len });
    const quiet = [...new Set(f.filter((x) => x.quiet).map((x) => x.lap!.n))];
    expect(quiet.length).toBeGreaterThan(0);
    expect(Math.max(...quiet)).toBe(f[f.length - 1].lap!.laps);
    expect(f[0].quiet).toBeUndefined();
  });
  it("레벨 20 미션은 앞손 · 뒷손 색을 쓰지 않는다(어느 손 훅인지 설명에 없다)", () => {
    const b = planRound({ o: opt({ song: 20 }), round: 1, roundSec: 60, seed: 1, len });
    expect(b.every((x) => x.plain)).toBe(true);
    expect(planRound({ o: opt({ song: 5 }), round: 1, roundSec: 60, seed: 1, len }).some((x) => x.plain)).toBe(false);
  });
});

describe("화면이 묻는 것", () => {
  const b = planRound({ o: opt({ menu: "yeonta", song: 1 }), round: 1, roundSec: 60, seed: 1, len });
  it("때마다 떠 있는 묶음 · 불이 들어온 글자", () => {
    expect(blockAt(b, 0)).toBe(-1);
    for (const x of b) {
      const k = blockAt(b, x.hits[0]);
      expect(b[k]).toBe(x);
      expect(litAt(x, x.lit[0] - 1)).toBe(-1);
      expect(litAt(x, x.lit[x.lit.length - 1])).toBe(x.lit.length - 1);
    }
  });
  it("연타는 바퀴로, 콤보는 콤보로 센다", () => {
    const laps = Math.max(...b.map((x) => x.lap?.n ?? 0));
    const t = tallyAt(b, 60_000);
    expect(t.combos).toBe(laps);
    expect(t.punches).toBe(laps * 4);
    expect(tallyAt(b, 0)).toEqual({ combos: 0, punches: 0 });
  });
  it("이름 한 줄", () => {
    expect(comboLine(opt({ menu: "yeonta", song: 3 }))).toBe("연타 3번 · 보통");
    expect(comboLine(opt({ menu: "yeonta", song: 20 }))).toBe("레벨 20 미션 · 보통");
    expect(comboLine(opt({ menu: "bag", bagStep: "pro", pace: "fast" }))).toBe("샌드백 숙련 · 빠르게");
    expect(comboLine(opt({ menu: "mine" }))).toBe("내 콤보 · 보통");
  });
});

describe("저장해 둔 값", () => {
  it("모르는 값은 기본으로", () => {
    expect(normalizeCombo(null)).toEqual(DEFAULT_COMBO);
    expect(normalizeCombo({ menu: "x", song: 9, pace: 3, off: ["b-jj", "없는것", 3], dash: "예" })).toEqual({ ...DEFAULT_COMBO, off: ["b-jj"] });
    const o = opt({ menu: "shadow", shadowStep: "dodge", pace: "fast", order: "mix", dash: false, song: 20, guide: "fade" });
    expect(normalizeCombo(JSON.parse(JSON.stringify(o)))).toEqual(o);
  });
  it("내 콤보 — 모르는 글자 · 긴 것 · 겹친 것은 버리고 스무 개까지", () => {
    expect(normalizeMine(["JTH", "JTH", "JZ", "", "JTJTJTJTJ", 5, "WH"]).map((x) => x.moves.join(""))).toEqual(["JTH", "WH"]);
    const many = Array.from({ length: 30 }, (_, i) => "J".repeat(1 + (i % 5)) + "T".repeat(1 + Math.floor(i / 10)));
    expect(normalizeMine(many).length).toBeLessThanOrEqual(20);
    expect(normalizeMine("JTH")).toEqual([]);
  });
  it("같은 순서가 우리 콤보에 있으면 그 목소리를 쓴다", () => {
    expect(mineCombo("JTH").call).toBe("jth");
    expect(mineCombo("WWHR").call).toBeUndefined();
    expect(mineCombo("JJJJ").call).toBeUndefined();
  });
  it("내 콤보도 부른다 · 없으면 빈 라운드", () => {
    const mine = normalizeMine(["JTH", "JJDH"]);
    const b = planRound({ o: opt({ menu: "mine", order: "mix" }), mine, round: 1, roundSec: 60, seed: 1, len });
    expect(new Set(b.filter((x) => x.kind === "combo").map((x) => x.id))).toEqual(new Set(["m-JTH", "m-JJDH"]));
    expect(planRound({ o: opt({ menu: "mine" }), mine: [], round: 1, roundSec: 60, seed: 1, len })).toEqual([]);
  });
  it("대시는 샌드백 · 내 콤보에서 1분 넘는 라운드만", () => {
    expect(dashSec(opt({ menu: "bag" }), 180)).toBe(30);
    expect(dashSec(opt({ menu: "bag" }), 60)).toBe(15);
    expect(dashSec(opt({ menu: "bag" }), 30)).toBe(0);
    expect(dashSec(opt({ menu: "shadow" }), 180)).toBe(0);
    expect(dashSec(opt({ menu: "bag", dash: false }), 180)).toBe(0);
  });
});

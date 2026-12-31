/**
 * 🥊 콤보 구령 — 콤보 표 · 박자 셈 한 곳 (2026-12-31 대표님 「이앱처럼 우리에게 마이복서153 과 웰니스에 기능 만들자 ·
 *   우리연타도 연습할수있게 하고 샌드백 콤보 쉐도우 연습 등등도 할수있게 만들어줘」 · 문서 110)
 *
 *   · 코치 목소리가 콤보를 부르면 듣고 친다. 무엇을 몇 초에 부르고 언제 치는지는 모두 여기서 셈한다 — 화면 · 소리는 이 표를 읽기만 한다.
 *   · 웰니스 월드(153world)도 이 파일을 그대로 묶어 쓴다 → 다른 파일을 불러오지 않는다(import 없음).
 *   · 연타 1~5번 순서 = 앱 규칙 「스트레이트 연타 1번~5번」(대표님 2026-12-30) · 리그 미션 순서 = lib/titleMissionGuide.ts
 *   · 박자(이어 치기 0.36초 · 빠지기 0.54초 · 다음 묶음 0.8초)는 대표님 시범 영상에서 잰 것 — 월드 songs.js 와 같은 숫자.
 *   · 말: 「쓰리」는 앞손을 한 번 더 곧게(연타 뜻)로만 쓰고, 훅은 늘 「훅」이라고 부른다 — 「원투쓰리」의 두 뜻이 섞이지 않게.
 *     「쓱」 = 뒷손 쪽으로 피하기 · 「빡」 = 뒷손 카운터 (연타 4번과 같은 뜻).
 */

/** 앞손 · 뒷손 · 몸(피하기 · 발) */
export type Hand = "l" | "r" | "b";

/** 잽 J · 투 T · 쓰리 K · 훅 H · 뒷손훅 R · 앞손어퍼 U · 뒷손어퍼 V · 바디 B · 카운터 X · 더킹 D · 위빙 W · 쓱 S · 빽 Q · 가드 G · 앞으로 F · 왼쪽 L · 오른쪽 M · 돌고 P */
export type MoveKey = "J" | "T" | "K" | "H" | "R" | "U" | "V" | "B" | "X" | "D" | "W" | "S" | "Q" | "G" | "F" | "L" | "M" | "P";

export interface Move {
  /** 화면 글자 */
  say: string;
  /** 목소리 조각 이름 */
  voice: string;
  hand: Hand;
  /** 앞 동작이 닿은 뒤 이 동작이 닿기까지(초 · 보통 빠르기) */
  beat: number;
  /** 고르는 단추에 쓰는 설명 */
  help: string;
}

export const MOVES: Readonly<Record<MoveKey, Move>> = {
  J: { say: "잽", voice: "jab", hand: "l", beat: 0.36, help: "앞손 곧게" },
  T: { say: "투", voice: "cross", hand: "r", beat: 0.36, help: "뒷손 곧게" },
  K: { say: "쓰리", voice: "three", hand: "l", beat: 0.36, help: "앞손 한 번 더 곧게" },
  H: { say: "훅", voice: "hook", hand: "l", beat: 0.42, help: "앞손 훅" },
  R: { say: "훅", voice: "hook", hand: "r", beat: 0.42, help: "뒷손 훅" },
  U: { say: "어퍼", voice: "upper", hand: "l", beat: 0.46, help: "앞손 어퍼" },
  V: { say: "어퍼", voice: "upper", hand: "r", beat: 0.46, help: "뒷손 어퍼" },
  B: { say: "바디", voice: "body", hand: "l", beat: 0.46, help: "앞손 몸통" },
  X: { say: "카운터", voice: "counter", hand: "r", beat: 0.46, help: "뒷손 되받기" },
  D: { say: "더킹", voice: "duck", hand: "b", beat: 0.5, help: "무릎으로 숙이기" },
  W: { say: "위빙", voice: "weave", hand: "b", beat: 0.66, help: "U자로 지나가기" },
  S: { say: "쓱", voice: "slip", hand: "b", beat: 0.5, help: "뒷손 쪽으로 피하기" },
  Q: { say: "빽", voice: "back", hand: "b", beat: 0.54, help: "뒷발부터 한 발 뒤로" },
  G: { say: "가드", voice: "guardup", hand: "b", beat: 0.5, help: "두 손으로 막기" },
  F: { say: "앞으로", voice: "forward", hand: "b", beat: 0.5, help: "앞발부터 한 발 앞으로" },
  L: { say: "왼쪽", voice: "left", hand: "b", beat: 0.52, help: "왼쪽으로 한 발" },
  M: { say: "오른쪽", voice: "right", hand: "b", beat: 0.52, help: "오른쪽으로 한 발" },
  P: { say: "돌고", voice: "pivot", hand: "b", beat: 0.62, help: "앞발을 축으로 돌기" },
};

export const isMove = (k: unknown): k is MoveKey => typeof k === "string" && k.length === 1 && Object.prototype.hasOwnProperty.call(MOVES, k);
export const isPunch = (k: MoveKey): boolean => MOVES[k].hand !== "b";

export interface Word {
  t: string;
  hand: Hand;
}

/** 동작마다 부르는 말 — 뒤에 투가 오는 잽은 「원」, 쓱 다음 뒷손 카운터는 「빡」 */
export function wordsOf(moves: readonly MoveKey[]): Word[] {
  return moves.map((k, i) => {
    const m = MOVES[k];
    if (k === "J" && moves[i + 1] === "T" && moves[i - 1] !== "J") return { t: "원", hand: m.hand };
    if (k === "X" && moves[i - 1] === "S") return { t: "빡", hand: m.hand };
    return { t: m.say, hand: m.hand };
  });
}

/** 한 마디씩 부를 때 쓰는 목소리 — 글자와 같은 말 */
function wordVoice(k: MoveKey, w: Word): string {
  if (w.t === "원") return "one";
  if (w.t === "빡") return "ppak";
  return MOVES[k].voice;
}

/** 앞 글자에 붙여 쓰는 말 — 원투 · 원투쓰리 · 쓱빡 */
export function glued(w: readonly Word[], i: number): boolean {
  const [a, b] = [w[i - 1]?.t, w[i]?.t];
  return (a === "원" && b === "투") || (a === "투" && b === "쓰리" && w[i - 2]?.t === "원") || (a === "쓱" && b === "빡");
}

/** 콤보 이름 한 줄 — '원투 훅 더킹' 처럼 읽는 대로 */
export function nameOf(moves: readonly MoveKey[]): string {
  const w = wordsOf(moves);
  return w.map((x, i) => (i && !glued(w, i) ? " " : "") + x.t).join("");
}

export interface Combo {
  id: string;
  moves: MoveKey[];
  /** 통째로 부른 목소리 이름 — 목소리 묶음에 없으면 한 마디씩 이어 부른다 */
  call?: string;
  /** 동작 이름 대신 부르는 우리 구령 (예: 어이!) */
  title?: string;
}

const c = (id: string, moves: string, call?: string, title?: string): Combo => ({
  id,
  moves: [...moves] as MoveKey[],
  ...(call ? { call } : {}),
  ...(title ? { title } : {}),
});

export type Menu = "yeonta" | "bag" | "shadow" | "mine";
export type StepId = "first" | "basic" | "pro" | "dodge";

export interface ComboStep {
  id: StepId;
  name: string;
  sub: string;
  combos: readonly Combo[];
}

/** 샌드백 — 듣고 바로 세게. 아래로 갈수록 뒤 리그 동작 (앱 동작 카드 · 레벨 미션에 있는 콤보에서 골랐다) */
export const BAG_STEPS: readonly ComboStep[] = [
  {
    id: "first",
    name: "처음",
    sub: "잽 · 투",
    combos: [c("b-jj", "JJ", "jj"), c("b-jt", "JT", "onetwo"), c("b-jjt", "JJT", "jjt"), c("b-jtk", "JTK", "onetwothree"), c("b-jtjt", "JTJT", "jtjt"), c("b-jtsx", "JTSX", "jtsx")],
  },
  {
    id: "basic",
    name: "기본",
    sub: "훅 · 어퍼",
    combos: [
      c("b-jth", "JTH", "jth"),
      c("b-jh", "JH", "jh"),
      c("b-tht", "THT", "tht"),
      c("b-jtht", "JTHT", "jtht"),
      c("b-jjth", "JJTH", "jjth"),
      c("b-jv", "JV", "jv"),
      c("b-jtu", "JTU", "jtu"),
      c("b-jthd", "JTHD", "jthd"),
      c("b-ui", "WWHR", "ui", "어이!"),
    ],
  },
  {
    id: "pro",
    name: "숙련",
    sub: "바디 · 피하고 치기",
    combos: [
      c("b-jtbh", "JTBH", "jtbh"),
      c("b-jthtjt", "JTHTJT", "jthtjt"),
      c("b-jtdht", "JTDHT", "jtdht"),
      c("b-jtuht", "JTUHT", "jtuht"),
      c("b-wht", "WHT", "wht"),
      c("b-jthdht", "JTHDHT", "jthdht"),
      c("b-tjthdd", "TJTHDD", "tjthdd"),
    ],
  },
];

/** 섀도 — 발과 피하기까지. 피하기는 언제 부를지 모르게 */
export const SHADOW_STEPS: readonly ComboStep[] = [
  {
    id: "first",
    name: "처음",
    sub: "치고 빠지기",
    combos: [c("s-fj", "FJ", "fj"), c("s-jq", "JQ", "jabback"), c("s-jtq", "JTQ", "jtq"), c("s-fjt", "FJT", "fjt"), c("s-jqj", "JQJ", "jqj"), c("s-jtkq", "JTKQ", "jtkq"), c("s-g", "G", "guardup")],
  },
  {
    id: "basic",
    name: "기본",
    sub: "훅 · 더킹 · 돌기",
    combos: [
      c("s-jthq", "JTHQ", "jthq"),
      c("s-jtd", "JTD", "jtd"),
      c("s-dh", "DH", "dh"),
      c("s-st", "ST", "st"),
      c("s-pjt", "PJT", "pjt"),
      c("s-qx", "QX", "qx"),
      c("s-jthd", "JTHD", "jthd"),
    ],
  },
  {
    id: "pro",
    name: "숙련",
    sub: "피하고 이어 치기",
    combos: [
      c("s-jtdht", "JTDHT", "jtdht"),
      c("s-wht", "WHT", "wht"),
      c("s-sthq", "STHQ", "sthq"),
      c("s-jthdh", "JTHDH", "jthdh"),
      c("s-qth", "QTH", "qth"),
      c("s-pjth", "PJTH", "pjth"),
    ],
  },
  {
    id: "dodge",
    name: "피하기",
    sub: "부르면 바로 반응",
    combos: [
      c("d-s", "S", "slip"),
      c("d-d", "D", "duck"),
      c("d-w", "W", "weave"),
      c("d-q", "Q", "back"),
      c("d-g", "G", "guardup"),
      c("d-l", "L", "left"),
      c("d-m", "M", "right"),
      c("d-st", "ST", "st"),
      c("d-dh", "DH", "dh"),
      c("d-wh", "WH", "wh"),
      c("d-qt", "QT", "qt"),
    ],
  },
];

export const stepsOf = (menu: Menu): readonly ComboStep[] => (menu === "bag" ? BAG_STEPS : menu === "shadow" ? SHADOW_STEPS : []);

// ── 연타 · 리그 미션 (순서가 정해진 것) ─────────────────────────────

export interface SongGroup {
  moves: MoveKey[];
  /** 묶음째 부르는 목소리 */
  call?: string;
}
export interface Song {
  id: number;
  name: string;
  /** 새로 배우는 것 · 한 줄 설명 */
  sub: string;
  groups: readonly SongGroup[];
  /** 묶음 사이(초) */
  gap: number;
  /** 번호를 부르는 목소리 */
  voice: string;
  /** 앞손 · 뒷손 색을 쓰지 않는다 — 어느 손 훅인지 미션 설명에 적혀 있지 않은 순서(레벨 20) */
  plain?: boolean;
}

const g = (moves: string, call?: string): SongGroup => ({ moves: [...moves] as MoveKey[], ...(call ? { call } : {}) });
const JQ = g("JQ", "jabback");
const JTQ = g("JTQ", "jtq");
const JTKQ = g("JTKQ", "jtkq");

export const SONGS: readonly Song[] = [
  { id: 1, name: "1번", sub: "치면 빠지기", groups: [JQ, JQ, JTQ], gap: 0.8, voice: "n1" },
  { id: 2, name: "2번", sub: "앞손 한 번 더", groups: [JQ, JQ, JTQ, JTKQ], gap: 0.8, voice: "n2" },
  { id: 3, name: "3번", sub: "길이 바꾸기", groups: [JQ, JQ, JTQ, JTKQ, JTQ], gap: 0.8, voice: "n3" },
  { id: 4, name: "4번", sub: "피하고 받아치기", groups: [JQ, JQ, JTQ, JTKQ, JTQ, g("JTSX", "jtsx")], gap: 0.8, voice: "n4" },
  { id: 5, name: "5번", sub: "받아치고 이어 치기", groups: [JQ, JQ, JTQ, JTKQ, JTQ, g("JTSTJT", "jtstjt")], gap: 0.8, voice: "n5" },
  {
    id: 10,
    name: "레벨 10 미션",
    sub: "화이트 리그 타이틀매치 순서",
    groups: [g("JJ", "jj"), g("JT", "onetwo"), g("QX", "qx"), g("PJT", "pjt"), g("QX", "qx")],
    gap: 0.5,
    voice: "lv10",
  },
  {
    id: 20,
    name: "레벨 20 미션",
    sub: "블루 리그 타이틀매치 18동작",
    groups: [g("JTH", "jth"), g("DH", "dh"), g("DH", "dh"), g("DW", "dw"), g("THH", "thh"), g("DXH", "dxh"), g("U", "upper"), g("DXH", "dxh")],
    gap: 0.46,
    voice: "lv20",
    plain: true,
  },
];
export const songOf = (id: number): Song => SONGS.find((s) => s.id === id) ?? SONGS[0];
export const songLine = (s: Song): string => s.groups.map((x) => nameOf(x.moves)).join(" · ");

// ── 고른 것 ───────────────────────────────────────────────

export type Pace = "slow" | "normal" | "fast";
/** 연타 부르는 법 — 전부 · 갈수록 줄이기 · 번호만 */
export type Guide = "all" | "fade" | "number";
/** 하나씩 익히기 · 섞어 부르기 */
export type Order = "each" | "mix";

export interface ComboOptions {
  menu: Menu;
  /** 연타 번호 1~5 · 리그 미션 10 · 20 */
  song: number;
  guide: Guide;
  bagStep: StepId;
  shadowStep: StepId;
  order: Order;
  pace: Pace;
  /** 라운드 끝 대시 (샌드백 · 내 콤보) */
  dash: boolean;
  /** 빼 둔 콤보 */
  off: string[];
}

export const DEFAULT_COMBO: ComboOptions = {
  menu: "yeonta",
  song: 1,
  guide: "all",
  bagStep: "first",
  shadowStep: "first",
  order: "each",
  pace: "normal",
  dash: true,
  off: [],
};

export const MINE_MAX = 20;
export const MOVES_MAX = 8;

/** 저장해 둔 값을 믿지 않고 다듬는다 */
export function normalizeCombo(v: unknown): ComboOptions {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const one = <T extends string>(x: unknown, list: readonly T[], d: T): T => (list.includes(x as T) ? (x as T) : d);
  const ids = new Set([...BAG_STEPS, ...SHADOW_STEPS].flatMap((s) => s.combos.map((x) => x.id)));
  return {
    menu: one(o.menu, ["yeonta", "bag", "shadow", "mine"] as const, DEFAULT_COMBO.menu),
    song: SONGS.some((s) => s.id === o.song) ? (o.song as number) : DEFAULT_COMBO.song,
    guide: one(o.guide, ["all", "fade", "number"] as const, DEFAULT_COMBO.guide),
    bagStep: one(o.bagStep, ["first", "basic", "pro"] as const, "first"),
    shadowStep: one(o.shadowStep, ["first", "basic", "pro", "dodge"] as const, "first"),
    order: one(o.order, ["each", "mix"] as const, DEFAULT_COMBO.order),
    pace: one(o.pace, ["slow", "normal", "fast"] as const, DEFAULT_COMBO.pace),
    dash: typeof o.dash === "boolean" ? o.dash : DEFAULT_COMBO.dash,
    off: Array.isArray(o.off) ? [...new Set(o.off.filter((x): x is string => typeof x === "string" && (ids.has(x) || /^m-/.test(x))))].slice(0, 80) : [],
  };
}

/** 내가 짠 콤보 — 저장은 동작 글자만('JTH'). 모르는 글자 · 긴 것 · 겹친 것은 버린다 */
export function normalizeMine(v: unknown): Combo[] {
  if (!Array.isArray(v)) return [];
  const out: Combo[] = [];
  const seen = new Set<string>();
  for (const x of v) {
    if (typeof x !== "string" || !x || x.length > MOVES_MAX || ![...x].every(isMove) || seen.has(x)) continue;
    seen.add(x);
    out.push(mineCombo(x));
    if (out.length >= MINE_MAX) break;
  }
  return out;
}
/** 같은 순서가 우리 콤보에 있으면 그 목소리를 빌려 쓴다 */
export function mineCombo(moves: string): Combo {
  const have = [...BAG_STEPS, ...SHADOW_STEPS].flatMap((s) => s.combos).find((x) => !x.title && x.moves.join("") === moves);
  return { id: `m-${moves}`, moves: [...moves] as MoveKey[], ...(have?.call ? { call: have.call } : {}) };
}

/** 지금 고른 것에서 부를 콤보들(빼 둔 것 빼고 — 다 빼 두었으면 모두) */
export function activeCombos(o: ComboOptions, mine: readonly Combo[] = []): readonly Combo[] {
  const all = o.menu === "mine" ? mine : (stepsOf(o.menu).find((s) => s.id === (o.menu === "bag" ? o.bagStep : o.shadowStep))?.combos ?? []);
  const on = all.filter((x) => !o.off.includes(x.id));
  return on.length ? on : all;
}

// ── 박자 셈 ───────────────────────────────────────────────

export interface Say {
  /** 목소리 이름 */
  v: string;
  /** 라운드 시작부터(ms) */
  at: number;
}

export interface Block {
  /** combo 콤보 하나 · song 연타의 한 묶음 · dash 라운드 끝 대시 */
  kind: "combo" | "song" | "dash";
  /** 화면에 떠 있는 동안(라운드 시작부터 ms) */
  at: number;
  end: number;
  id: string;
  title?: string;
  moves: MoveKey[];
  words: Word[];
  /** 글자에 불이 들어오는 때 = 부르는 때 */
  lit: number[];
  /** 주먹이 닿는 때 — 박자에 맞춰 같이 칠 때는 lit 보다 조금 뒤 */
  hits: number[];
  says: Say[];
  /** 부르는 박자에 맞춰 같이 치나 (아니면 다 듣고 친다) */
  together: boolean;
  /** 같은 콤보 n번째 / of번 (of 0 = 계속) */
  rep?: { n: number; of: number };
  /** 연타 바퀴 · 묶음 · 모두 몇 바퀴 */
  lap?: { n: number; g: number; of: number; laps: number };
  /** 번호만 부르는 바퀴 — 글자는 친 다음에 보여 준다(외운 순서와 맞춰 보게) */
  quiet?: boolean;
  /** 앞손 · 뒷손 색 없이 */
  plain?: boolean;
}

interface PaceSet {
  /** 한 마디씩 부르고 같이 치나 */
  together: boolean;
  /** 동작 사이 늘이기 */
  k: number;
  /** 다 듣고 움직이기까지(초) */
  react: number;
  /** 치고 나서 다음 콤보까지(초) */
  rest: number;
  /** 하나씩 익힐 때 몇 번 */
  reps: number;
  /** 연타 빠르기 */
  song: number;
}
export const PACES: Readonly<Record<Pace, PaceSet>> = {
  slow: { together: true, k: 1.7, react: 0, rest: 1.5, reps: 5, song: 0.7 },
  normal: { together: false, k: 1.12, react: 0.24, rest: 1.35, reps: 6, song: 0.85 },
  fast: { together: false, k: 0.95, react: 0.16, rest: 0.75, reps: 8, song: 1 },
};

/** 박자에 맞춰 부를 때 — 주먹보다 조금 앞서 부른다(듣고 움직일 틈) */
const LEAD = 0.16;
/** 첫 주먹이 나가서 닿기까지 */
const REACH = 0.2;
/** 공 소리가 가라앉고 첫 구령 */
const FIRST = 1.3;
/** 끝나기 10초 전 딱딱이 · 「십 초!」 자리(라운드 끝에서 초) */
const WARN_FROM = 10.1;
const WARN_TO = 8.7;
/** 콤보 사이사이 코치 한마디 */
const TIPS: Readonly<Record<"bag" | "shadow", readonly string[]>> = {
  bag: ["good", "handsup", "yes", "relax", "heel"],
  shadow: ["handsup", "good", "chin", "relax", "yes", "breathe"],
};

/** 씨앗이 같으면 늘 같은 차례 — 시험 · 월드에서 같은 판을 다시 만들 수 있게 */
export function seeded(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 앞 동작 뒤 이 동작까지 — 피하거나 움직인 뒤의 주먹은 조금 더 걸린다 */
function stepSec(prev: MoveKey, k: MoveKey): number {
  const base = MOVES[k].beat;
  return isPunch(k) && !isPunch(prev) ? Math.max(base, 0.46) : base;
}

const ms = (s: number) => Math.round(s * 1000);

export interface PlanInput {
  o: ComboOptions;
  mine?: readonly Combo[];
  /** 1부터 */
  round: number;
  roundSec: number;
  seed: number;
  /** 목소리 길이(초) — 묶음에 없는 이름이면 0 */
  len: (v: string) => number;
}

/** 콤보 하나 — at(초)에 시작 */
function comboBlock(x: Combo, at: number, p: PaceSet, together: boolean, len: PlanInput["len"], rest: number, again = false): Block {
  const words = wordsOf(x.moves);
  const says: Say[] = [];
  const lit: number[] = [];
  const hits: number[] = [];
  const add = (v: string, t: number) => says.push({ v, at: ms(t) });
  if (together) {
    /* 한 마디씩 — 부르는 박자에 맞춰 같이 친다. 우리 구령(어이!)은 구령을 먼저 부르고 풀어 준다 */
    let t = at + 0.3;
    if (x.title && x.call && len(x.call)) {
      add(x.call, at);
      t = at + len(x.call) + 0.5;
    }
    x.moves.forEach((k, i) => {
      if (i) t += stepSec(x.moves[i - 1], k) * p.k;
      add(wordVoice(k, words[i]), t - LEAD);
      lit.push(ms(t - LEAD));
      hits.push(ms(t));
    });
    return { kind: "combo", at: ms(at), end: ms(t + rest), id: x.id, title: x.title, moves: x.moves, words, lit, hits, says, together: true };
  }
  /* 한 번에 부르고, 듣고 나서 친다 */
  let t = at;
  const whole = x.call ? len(x.call) : 0;
  if (again && len("again")) {
    add("again", t);
    const d = len("again");
    x.moves.forEach((_, i) => lit.push(ms(t + (d * i) / x.moves.length)));
    t += d;
  } else if (whole) {
    add(x.call as string, t);
    x.moves.forEach((_, i) => lit.push(ms(t + (whole * i) / x.moves.length)));
    t += whole;
  } else {
    x.moves.forEach((k, i) => {
      const v = wordVoice(k, words[i]);
      add(v, t);
      lit.push(ms(t));
      t += Math.max(0.27, len(v) - 0.03);
    });
  }
  t += p.react + REACH;
  x.moves.forEach((m, i) => {
    if (i) t += stepSec(x.moves[i - 1], m) * p.k;
    hits.push(ms(t));
  });
  return { kind: "combo", at: ms(at), end: ms(t + rest), id: x.id, title: x.title, moves: x.moves, words, lit, hits, says, together: false };
}

/** 라운드 끝 대시 길이(초) — 1분이 안 되는 라운드는 없음 */
export function dashSec(o: ComboOptions, roundSec: number): number {
  if (!o.dash || (o.menu !== "bag" && o.menu !== "mine") || roundSec < 60) return 0;
  return roundSec >= 120 ? 30 : 15;
}

/** 한 라운드 동안 부를 것 모두 */
export function planRound(i: PlanInput): Block[] {
  return i.o.menu === "yeonta" ? planSong(i) : planCombos(i);
}

function planCombos({ o, mine = [], round, roundSec, seed, len }: PlanInput): Block[] {
  const list = activeCombos(o, mine);
  if (!list.length) return [];
  const p = PACES[o.pace];
  const dodge = o.menu === "shadow" && o.shadowStep === "dodge";
  const dash = dashSec(o, roundSec);
  const stop = roundSec - (dash || 0.7);
  const tips = TIPS[o.menu === "shadow" ? "shadow" : "bag"];
  const each = o.order === "each" && !dodge;
  /* 하나씩 익히기는 라운드가 바뀌어도 다음 콤보로 이어 간다 */
  let idx = 0;
  let rep = 0;
  let blocks: Block[] = [];
  for (let r = 1; r <= round; r++) {
    const rnd = seeded(seed + r * 7919);
    blocks = [];
    if (r > 1) {
      if (rep * 2 >= p.reps) idx = (idx + 1) % list.length;
      rep = 0;
    }
    let deck: Combo[] = [];
    let last: Combo | null = null;
    let sinceTip = 0;
    let tip = Math.floor(rnd() * tips.length);
    let t = FIRST;
    for (let guardN = 0; guardN < 400; guardN++) {
      let x: Combo;
      let together = p.together;
      let again = false;
      let intro = false;
      if (each) {
        x = list[idx];
        intro = rep === 0 && blocks.length > 0 && list.length > 1;
        if (rep === 0) together = true; /* 새 콤보는 처음 한 번 천천히 */
      } else {
        again = !dodge && !p.together && !!last && last.id !== blocks[blocks.length - 2]?.id && rnd() < 0.2 && list.length > 1;
        if (again && last) x = last;
        else {
          if (!deck.length) {
            deck = shuffle(list, rnd);
            if (list.length > 1 && last && deck[deck.length - 1].id === last.id) deck.unshift(deck.pop() as Combo);
          }
          x = deck.pop() as Combo;
        }
      }
      let start = t;
      const pre: Say[] = [];
      /* 새 콤보 앞 「다음 콤보!」 · 맨 처음엔 「천천히, 하나씩!」 → 「이제 한 번에!」 로 어떻게 부르는지 알려 준다 */
      const first = each && r === 1 && !p.together;
      const lead = intro ? "next" : first && blocks.length === 0 ? "slowly" : first && blocks.length === 1 ? "atonce" : "";
      if (lead && len(lead)) {
        pre.push({ v: lead, at: ms(start) });
        start += len(lead) + 0.22;
      }
      const slowK = together && !p.together ? { ...p, k: PACES.slow.k } : p;
      const rest = dodge ? 0.7 + rnd() * 1.5 : p.rest * (0.92 + rnd() * 0.16);
      let b = comboBlock(x, start, slowK, together, len, rest, again);
      /* 10초 전 딱딱이와 「십 초!」 위에는 부르지 않는다 */
      const from = (roundSec - WARN_FROM) * 1000;
      const to = (roundSec - WARN_TO) * 1000;
      const voiceEnd = endOfSays(b.says, len);
      if (!dash && (pre[0]?.at ?? b.says[0].at) < to && voiceEnd > from) {
        t = roundSec - WARN_TO + 0.05;
        if (pre.length) pre.length = 0;
        b = comboBlock(x, t, slowK, together, len, rest, again);
      }
      if (b.hits[b.hits.length - 1] > stop * 1000) break;
      b.at = pre.length ? pre[0].at : b.at;
      b.says = [...pre, ...b.says];
      if (each) b.rep = { n: rep + 1, of: list.length > 1 ? p.reps : 0 };
      /* 코치 한마디 — 다섯 · 여섯 번에 한 번, 치고 난 틈에 */
      sinceTip += 1;
      if (!dodge && sinceTip >= 5 && rnd() < 0.5) {
        const v = tips[tip % tips.length];
        const d = len(v);
        const at = b.hits[b.hits.length - 1] / 1000 + 0.28;
        if (d && at + d < stop && (dash || at + d < roundSec - WARN_FROM || at > roundSec - WARN_TO)) {
          b.says.push({ v, at: ms(at) });
          b.end = Math.max(b.end, ms(at + d + 0.35));
          tip += 1;
          sinceTip = 0;
        }
      }
      blocks.push(b);
      last = x;
      t = b.end / 1000;
      if (t > stop) break;
      if (each) {
        rep += 1;
        if (list.length > 1 && rep >= p.reps) {
          rep = 0;
          idx = (idx + 1) % list.length;
        }
      }
    }
    if (dash) blocks.push(dashBlock(roundSec, dash, last ?? list[0], len));
    else tenSeconds(blocks, roundSec, len);
  }
  return blocks;
}

/** 딱딱이 바로 뒤 「십 초!」 — 그 자리에는 콤보를 부르지 않는다 */
function tenSeconds(blocks: Block[], roundSec: number, len: PlanInput["len"]): void {
  const at = roundSec - 9.45;
  if (!len("tensec") || at < 8) return;
  let host: Block | null = null;
  for (const b of blocks) if (b.at < at * 1000) host = b;
  if (host) host.says.push({ v: "tensec", at: ms(at) });
}

function endOfSays(says: readonly Say[], len: PlanInput["len"]): number {
  const s = says[says.length - 1];
  return s ? s.at + len(s.v) * 1000 : 0;
}

/** 마지막 30초 — 방금 콤보를 쉬지 않고 빠르게 (153 샌드백 구령 「마지막 30초는 구령 동작을 빠르게 반복」) */
function dashBlock(roundSec: number, dash: number, x: Combo, len: PlanInput["len"]): Block {
  const from = roundSec - dash;
  const says: Say[] = [];
  const add = (v: string, t: number) => len(v) && says.push({ v, at: ms(from + t) });
  if (dash >= 30) {
    add("last30", 0.05);
    add("dash", 0.1 + len("last30") + 0.12);
    add("faster", 8);
    add("more", 14.5);
    add("tensec", dash - 9.6);
    add("dontstop", dash - 6.2);
    add("end", dash - 2.6);
  } else {
    add("dash", 0.05);
    add("tensec", dash - 9.6);
    add("more", dash - 5.6);
    add("end", dash - 2.6);
  }
  return { kind: "dash", at: ms(from), end: ms(roundSec), id: x.id, title: x.title, moves: x.moves, words: wordsOf(x.moves), lit: [], hits: [], says, together: false };
}

function shuffle<T>(a: readonly T[], rnd: () => number): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

/** 연타 한 바퀴의 때(초 · 보통 빠르기 1배) — 묶음마다 동작이 닿는 때 */
export function songBeats(s: Song): { hits: number[][]; len: number } {
  let t = 0;
  const hits = s.groups.map((x, n) => {
    if (n) t += s.gap + (n && isPunch(x.moves[0]) ? 0 : 0.1);
    return x.moves.map((k, i) => {
      if (i) t += stepSec(x.moves[i - 1], k);
      return t;
    });
  });
  return { hits, len: t };
}

const SONG_TIPS: readonly string[] = ["good", "handsup", "chin", "relax", "yes"];

function planSong({ o, round, roundSec, len }: PlanInput): Block[] {
  const s = songOf(o.song);
  const sp = PACES[o.pace].song;
  const { hits, len: L } = songBeats(s);
  /* 바퀴 사이: 빠지고 끝나면 2.2초, 주먹으로 끝나면 제자리로 돌아올 몫까지 2.8초 (월드 songs.js 의 한 바퀴와 같은 길이) */
  const ends = s.groups[s.groups.length - 1].moves;
  const tail = (ends[ends.length - 1] === "Q" ? 2.2 : 2.8) / sp;
  const lapSec = L / sp;
  const blocks: Block[] = [];
  let t = FIRST + (o.guide === "number" ? 1.1 : 0.2);
  const total = Math.max(1, Math.floor((roundSec - 0.7 - t + tail) / (lapSec + tail)));
  for (let lap = 1; lap <= total; lap++) {
    /* 10초 전 「십 초!」 는 소리만 얹힌다 — 바퀴는 끊지 않는다 */
    const mode = guideAt(o.guide, lap, total, round);
    s.groups.forEach((x, n) => {
      const words = wordsOf(x.moves);
      const at = hits[n].map((h) => t + h / sp);
      const says: Say[] = [];
      if (mode === "all") x.moves.forEach((k, i) => says.push({ v: wordVoice(k, words[i]), at: ms(at[i] - LEAD) }));
      else if (mode === "group") {
        if (x.call && len(x.call)) says.push({ v: x.call, at: ms(at[0] - LEAD) });
        else x.moves.forEach((k, i) => says.push({ v: wordVoice(k, words[i]), at: ms(at[i] - LEAD) }));
      } else if (n === 0 && len(s.voice)) says.push({ v: s.voice, at: ms(at[0] - LEAD - len(s.voice) - 0.3) });
      const next = n + 1 < hits.length ? t + hits[n + 1][0] / sp - LEAD : at[at.length - 1] + tail;
      const last = n === hits.length - 1;
      if (last && lap < total) {
        /* 바퀴 사이 한마디 — 다음 바퀴 번호를 부를 자리는 남긴다 */
        const v = lap === total - 1 ? "lastlap" : SONG_TIPS[(lap - 1) % SONG_TIPS.length];
        const w = at[at.length - 1] + 0.42;
        const room = mode === "none" || guideAt(o.guide, lap + 1, total, round) === "none" ? len(s.voice) + 0.5 : 0.25;
        if (len(v) && w + len(v) + room < next) says.push({ v, at: ms(w) });
      }
      blocks.push({
        kind: "song",
        at: ms(n === 0 ? Math.max(0, at[0] - 0.9) : at[0] - LEAD),
        end: ms(next),
        id: `y${s.id}`,
        moves: x.moves,
        words,
        lit: at.map((h) => ms(h - LEAD)),
        hits: at.map(ms),
        says,
        together: true,
        lap: { n: lap, g: n, of: s.groups.length, laps: total },
        ...(mode === "none" ? { quiet: true } : {}),
        ...(s.plain ? { plain: true } : {}),
      });
    });
    t += lapSec + tail;
  }
  return blocks;
}

/** 이 바퀴를 어떻게 부르나 — 갈수록 줄이기: 앞 절반은 전부 → 묶음만 → 마지막은 번호만(혼자) */
export function guideAt(guide: Guide, lap: number, total: number, round: number): "all" | "group" | "none" {
  if (guide === "all") return "all";
  if (guide === "number") return "none";
  /* 두 번째 라운드부터는 묶음만으로 시작 */
  const a = round > 1 ? Math.min(1, total - 1) : Math.max(1, Math.round(total * 0.45));
  const none = total >= 4 ? Math.max(1, Math.round(total * 0.25)) : total >= 2 ? 1 : 0;
  return lap <= a ? "all" : lap > total - none ? "none" : "group";
}

// ── 화면이 묻는 것 ─────────────────────────────────────────

/** t(라운드 시작부터 ms)에 떠 있는 묶음 — 없으면 -1 */
export function blockAt(blocks: readonly Block[], t: number): number {
  let lo = 0;
  let hi = blocks.length - 1;
  let k = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (blocks[m].at <= t) {
      k = m;
      lo = m + 1;
    } else hi = m - 1;
  }
  return k >= 0 && t < blocks[k].end ? k : -1;
}

/** 불이 들어온 마지막 글자(-1 = 아직) */
export function litAt(b: Block, t: number): number {
  let k = -1;
  while (k + 1 < b.lit.length && b.lit[k + 1] <= t) k++;
  return k;
}

export interface Tally {
  /** 친 콤보(연타는 바퀴) */
  combos: number;
  punches: number;
}
/** 여기까지 친 것 — 연타는 한 바퀴를 하나로 센다. 대시는 세지 않는다 */
export function tallyAt(blocks: readonly Block[], t: number): Tally {
  let combos = 0;
  let punches = 0;
  for (const b of blocks) {
    if (b.kind === "dash") continue;
    b.moves.forEach((k, i) => {
      if (isPunch(k) && b.hits[i] <= t) punches += 1;
    });
    if (b.hits[b.hits.length - 1] <= t && (b.kind === "combo" || (b.lap && b.lap.g === b.lap.of - 1))) combos += 1;
  }
  return { combos, punches };
}

export const MENU_NAMES: Readonly<Record<Menu, string>> = { yeonta: "연타", bag: "샌드백", shadow: "섀도", mine: "내 콤보" };
export const PACE_NAMES: Readonly<Record<Pace, string>> = { slow: "천천히", normal: "보통", fast: "빠르게" };

/** 고른 것 한 줄 — '샌드백 기본 · 보통' */
export function comboLine(o: ComboOptions): string {
  const what =
    o.menu === "yeonta"
      ? songOf(o.song).id >= 10
        ? songOf(o.song).name
        : `연타 ${songOf(o.song).name}`
      : o.menu === "mine"
        ? "내 콤보"
        : `${MENU_NAMES[o.menu]} ${stepsOf(o.menu).find((x) => x.id === (o.menu === "bag" ? o.bagStep : o.shadowStep))?.name ?? ""}`;
  return `${what} · ${PACE_NAMES[o.pace]}`;
}

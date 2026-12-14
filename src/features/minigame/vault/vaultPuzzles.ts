/**
 * 🔐 153 금고 탈출 — 문제 만들기 (2026-12-14 대표님 「금고 비밀번호를 맞추는 게임 · 체력훈련할 때 · 틀리면 체력훈련 ·
 * 힌트를 주고 · 아이들이 방탈출 게임 하는 느낌으로」).
 *
 * 미션 하나 = 방 2~4개 + 마지막 금고. 방마다 자물쇠 하나 → 열면 열쇠 카드(리그 색 + 숫자 하나).
 * 마지막 금고 비밀번호 = 모은 열쇠 숫자를 리그 순서(화이트 → 블루 → 레드 → 블랙)대로 놓은 것.
 *
 * 모든 문제는 미션 번호(seed)로 정해진다 — 같은 번호면 같은 문제(코치님이 같은 미션을 다시 열 수 있다).
 * 여기는 화면 없이 계산만 한다(시험: vault.test.ts — 시드 수천 개로 답 · 힌트 · 길 찾기 유일성 점검).
 *
 * 펀치 번호는 1~3만 쓴다(원 = 잽 · 투 = 스트레이트 · 쓰리 = 훅 — 153 수업 「원투 쓰리」). 4~6번은 체육관마다
 * 부르는 법이 달라 아이들이 헷갈리지 않게 뺐다.
 */

export type VaultLevel = "sprout" | "champ";
export type League = "white" | "blue" | "red" | "black";
export type Dir = "U" | "D" | "L" | "R";

export const LEAGUE_ORDER: readonly League[] = ["white", "blue", "red", "black"];
export const LEAGUE_KO: Record<League, string> = { white: "화이트", blue: "블루", red: "레드", black: "블랙" };
export const DIR_ARROW: Record<Dir, string> = { U: "↑", D: "↓", L: "←", R: "→" };
export const DIR_KO: Record<Dir, string> = { U: "위", D: "아래", L: "왼쪽", R: "오른쪽" };
export const DIRS: readonly Dir[] = ["U", "D", "L", "R"];

export const LEVEL_KO: Record<VaultLevel, string> = { sprout: "새싹", champ: "챔피언" };
export const LEVEL_AGE: Record<VaultLevel, string> = { sprout: "7~9세", champ: "10~13세" };

/** 방 이름 — 체육관 안 방탈출 (1번 방부터) */
export const ROOM_NAMES = ["탈의실", "샌드백 존", "링 위", "코치님 방"] as const;
export const ROOM_STORY = [
  "귀차몬이 탈의실 사물함에 자물쇠를 걸어 놨어요!",
  "샌드백 뒤에 숨겨 둔 상자가 잠겨 있어요!",
  "링 한가운데 수상한 상자가 놓여 있어요!",
  "코치님 방 서랍에 마지막 열쇠가 있대요!",
] as const;

export type LockKind = "quiz" | "combo" | "path" | "league" | "final";
/** 입력 모양 — wheel: 숫자 바퀴(자물쇠) · digits: 금고 숫자판 · dirs: 화살표 · leagues: 리그 색 */
export type InputStyle = "wheel" | "digits" | "dirs" | "leagues";

export interface LockBase {
  kind: LockKind;
  title: string;
  subtitle: string;
  /** 정답 — 숫자는 "0"~"9", 화살표는 Dir, 색은 League */
  answer: string[];
  /** 힌트 4단계 — 1: 푸는 법 · 2: 앞 몇 칸 · 3: 마지막 한 칸만 빼고 · 4: 정답 */
  hints: [string, string, string, string];
}

export type QuizVisual = { icon: "glove" | "mitt"; count: number };
export interface QuizQuestion {
  text: string;
  answer: number;
  visual?: QuizVisual[];
}
export interface QuizLock extends LockBase {
  kind: "quiz";
  questions: QuizQuestion[];
}
export interface ComboLock extends LockBase {
  kind: "combo";
  /** 화면에 보이는 콤보 — 펀치 이름(더블 잽 포함) */
  tokens: string[];
  /** 거꾸로 입력(챔피언) — 마지막 펀치부터 */
  reversed: boolean;
}
export type Cell = readonly [number, number]; // [행, 열]
export interface PathLock extends LockBase {
  kind: "path";
  size: number;
  start: Cell;
  /** 출발 다음 칸부터 끝(트로피)까지 — 길이 = 정답 길이 */
  steps: Cell[];
  /** 새싹: 발자국에 번호 · 챔피언: 번호 없이(한 줄로만 이어져 답이 하나) */
  numbered: boolean;
}
export interface LeagueLock extends LockBase {
  kind: "league";
  mode: "count" | "level";
  /** count: 화면에 흩어 놓을 글러브 색(섞은 순서) */
  gloves: League[];
  /** level: 칸마다 레벨 숫자 */
  levels: number[];
}
export interface KeyCard {
  league: League;
  digit: string;
  room: number;
}
export interface FinalLock extends LockBase {
  kind: "final";
  cards: KeyCard[];
}
export type VaultLock = QuizLock | ComboLock | PathLock | LeagueLock | FinalLock;

export interface VaultRoom {
  index: number;
  name: string;
  story: string;
  lock: VaultLock;
  key: KeyCard;
}
export interface VaultMission {
  seed: number;
  level: VaultLevel;
  rooms: VaultRoom[];
  final: FinalLock;
}

// ───────────────────────── 난수(미션 번호로 정해짐) ─────────────────────────
export type Rng = () => number;

/** mulberry32 — 같은 seed 면 같은 수열 */
export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const randInt = (r: Rng, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
export const pickOne = <T>(r: Rng, arr: readonly T[]): T => arr[Math.floor(r() * arr.length)];
export function shuffled<T>(r: Rng, arr: readonly T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 미션 번호 — 4자리(1000~9999). 화면에 「미션 #4821」로 보여 주고 같은 번호로 다시 열 수 있다 */
export const newMissionSeed = (rand: () => number = Math.random) => 1000 + Math.floor(rand() * 9000);
export const isMissionSeed = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1000 && (v as number) <= 9999;

// ───────────────────────── 한국어 조사 ─────────────────────────
const hasBatchim = (word: string) => {
  const c = word.charCodeAt(word.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return false;
  return (c - 0xac00) % 28 !== 0;
};
/** 은/는 — 낱말 끝 글자로 고른다 (「」 같은 기호는 빼고 넘길 것) */
export const eunNeun = (w: string) => (hasBatchim(w) ? "은" : "는");

// ───────────────────────── 힌트 공통 ─────────────────────────
/** 2단계 · 3단계 힌트에서 보여 줄 앞 칸 수 — 3칸: 1·2 · 4칸: 2·3 · 5칸: 2·4 */
export const revealCounts = (n: number): [number, number] => [Math.max(1, Math.ceil(n / 3)), Math.max(1, n - 1)];

export const symbolText = (kind: InputStyle, s: string): string => {
  if (kind === "dirs") return DIR_ARROW[s as Dir] ?? s;
  if (kind === "leagues") return LEAGUE_KO[s as League] ?? s;
  return s;
};

/** 앞 k칸 보여 주기 — "3 4 _ _" · "↑ ← _ _" · "블루 · _ · _" */
export function partialText(style: InputStyle, answer: readonly string[], k: number): string {
  const sep = style === "leagues" ? " · " : " ";
  return answer.map((s, i) => (i < k ? symbolText(style, s) : "_")).join(sep);
}

function ladder(style: InputStyle, answer: string[], first: string): [string, string, string, string] {
  const [a, b] = revealCounts(answer.length);
  const unit = style === "digits" || style === "wheel" ? "숫자" : style === "dirs" ? "화살표" : "색";
  return [
    first,
    `앞 ${a}칸 ${unit}: ${partialText(style, answer, a)}`,
    `마지막 한 칸만 남았어요: ${partialText(style, answer, b)}`,
    `정답 공개: ${partialText(style, answer, answer.length)}. 맞춰서 열어 봐요!`,
  ];
}

export function inputStyleOf(lock: Pick<VaultLock, "kind">): InputStyle {
  switch (lock.kind) {
    case "quiz":
    case "combo":
      return "wheel";
    case "final":
      return "digits";
    case "path":
      return "dirs";
    case "league":
      return "leagues";
  }
}

/** 문제(자물쇠)의 처음 입력 — 숫자 바퀴는 0000, 나머지는 빈 칸 */
export const initialInput = (lock: VaultLock): string[] => (inputStyleOf(lock) === "wheel" ? lock.answer.map(() => "0") : []);

export const isComplete = (lock: VaultLock, input: readonly string[]) => input.length === lock.answer.length;
export const checkAnswer = (lock: VaultLock, input: readonly string[]) =>
  input.length === lock.answer.length && input.every((s, i) => s === lock.answer[i]);

// ───────────────────────── 1. 숫자 자물쇠(문제마다 숫자 하나) ─────────────────────────
const PUNCHES: readonly { name: string; no: number }[] = [
  { name: "잽", no: 1 },
  { name: "스트레이트", no: 2 },
  { name: "훅", no: 3 },
];
export const PUNCH_TABLE = "펀치 번호: 원(1) = 잽 · 투(2) = 스트레이트 · 쓰리(3) = 훅";

type QKind = "punch" | "add" | "fact" | "jump" | "seq" | "onetwo" | "sub" | "mul3" | "round" | "count";
type QGen = (r: Rng) => QuizQuestion;

const FACTS_SPROUT: readonly [string, number][] = [
  ["복싱 링의 코너는 몇 개일까요?", 4],
  ["「153복싱짐」 이름의 가운데 숫자는?", 5],
  ["「153복싱짐」 이름의 마지막 숫자는?", 3],
  ["한 손의 손가락은 몇 개일까요?", 5],
  ["복싱 글러브는 한 사람이 몇 짝을 낄까요?", 2],
  ["리그 색 화이트 · 블루 · 레드 · 블랙은 모두 몇 가지?", 4],
];
const FACTS_CHAMP: readonly [string, number][] = [
  ...FACTS_SPROUT,
  ["1 + 5 + 3, 「153」 숫자를 모두 더하면?", 9],
  ["복싱 링 코너 수 + 글러브 두 짝 = ?", 6],
];

const Q: Record<QKind, (lv: VaultLevel) => QGen> = {
  punch: () => (r) => {
    const p = pickOne(r, PUNCHES);
    return { text: `복싱 번호로 「${p.name}」${eunNeun(p.name)} 몇 번 펀치일까요?`, answer: p.no };
  },
  add: (lv) => (r) => {
    const a = randInt(r, 1, lv === "sprout" ? 4 : 5);
    const b = randInt(r, 1, Math.min(lv === "sprout" ? 4 : 5, 9 - a));
    return {
      text: `글러브 ${a}개와 미트 ${b}개가 있어요. 모두 몇 개일까요?`,
      answer: a + b,
      visual: [
        { icon: "glove", count: a },
        { icon: "mitt", count: b },
      ],
    };
  },
  fact: (lv) => (r) => {
    const [text, answer] = pickOne(r, lv === "sprout" ? FACTS_SPROUT : FACTS_CHAMP);
    return { text, answer };
  },
  jump: () => (r) => {
    const a = randInt(r, 2, 6);
    const b = randInt(r, 1, 9 - a);
    return { text: `점핑잭을 ${a}번 하고 ${b}번 더 했어요. 모두 몇 번일까요?`, answer: a + b };
  },
  seq: (lv) => (r) => {
    const down = lv === "champ" && r() < 0.4;
    const step = lv === "sprout" ? randInt(r, 1, 2) : randInt(r, 2, 3);
    if (down) {
      const next = randInt(r, 0, 9 - step * 3); // 마지막(답)도 0 이상
      const s = [next + step * 3, next + step * 2, next + step];
      return { text: `${s.join(" · ")} · ? 다음에 올 숫자는?`, answer: next };
    }
    const start = randInt(r, 0, 9 - step * 3);
    const s = [start, start + step, start + step * 2];
    return { text: `${s.join(" · ")} · ? 다음에 올 숫자는?`, answer: start + step * 3 };
  },
  onetwo: (lv) => (r) => {
    const a = randInt(r, 1, lv === "sprout" ? 3 : 4);
    return { text: `원투(펀치 2번)를 ${a}번 하면 펀치는 모두 몇 번일까요?`, answer: a * 2 };
  },
  sub: () => (r) => {
    const a = randInt(r, 10, 15);
    const left = randInt(r, 1, 9);
    return { text: `스쿼트 ${a}개 중에 ${a - left}개를 했어요. 몇 개 남았을까요?`, answer: left };
  },
  mul3: () => (r) => {
    const a = randInt(r, 1, 3);
    return { text: `원투쓰리(펀치 3번)를 ${a}번 하면 펀치는 모두 몇 번일까요?`, answer: a * 3 };
  },
  round: () => (r) => {
    const k = randInt(r, 2, 3);
    const m = k === 3 ? randInt(r, 1, 2) : randInt(r, 1, 3);
    return {
      text: `한 라운드 ${m}분, 라운드 사이 휴식 1분. ${k}라운드를 하면 모두 몇 분일까요?`,
      answer: k * m + (k - 1),
    };
  },
  count: () => (r) => {
    const n = randInt(r, 3, 6);
    const combo = Array.from({ length: n }, () => pickOne(r, PUNCHES).name);
    return { text: `「${combo.join(" · ")}」 콤보에서 펀치는 모두 몇 번일까요?`, answer: n };
  },
};

const QUIZ_KINDS: Record<VaultLevel, readonly QKind[]> = {
  sprout: ["punch", "add", "fact", "jump", "seq", "onetwo"],
  champ: ["punch", "fact", "seq", "onetwo", "sub", "mul3", "round", "count", "add"],
};

function quizFirstHint(kinds: QKind[]): string {
  const lines: string[] = [];
  if (kinds.some((k) => k === "punch")) lines.push(PUNCH_TABLE);
  if (kinds.some((k) => k === "add" || k === "jump" || k === "onetwo" || k === "mul3" || k === "count"))
    lines.push("세는 문제는 손가락이나 그림으로 하나씩 세어 봐요.");
  if (kinds.some((k) => k === "seq")) lines.push("숫자가 몇씩 커지는지(작아지는지) 먼저 찾아봐요.");
  if (kinds.some((k) => k === "sub")) lines.push("남은 개수 = 전체 − 한 개수");
  if (kinds.some((k) => k === "round")) lines.push("라운드 시간을 모두 더하고 라운드 사이 휴식도 더해요(마지막 휴식은 없어요).");
  if (lines.length === 0) lines.push("문제마다 숫자가 하나예요. 1번 문제 답이 첫 번째 숫자!");
  return lines.slice(0, 2).join("\n");
}

export function makeQuizLock(r: Rng, level: VaultLevel, n: number): QuizLock {
  const kinds = shuffled(r, QUIZ_KINDS[level]).slice(0, n);
  const questions: QuizQuestion[] = [];
  const seen = new Set<string>();
  for (const k of kinds) {
    let q = Q[k](level)(r);
    for (let t = 0; t < 8 && seen.has(q.text); t++) q = Q[k](level)(r);
    seen.add(q.text);
    questions.push(q);
  }
  const answer = questions.map((q) => String(q.answer));
  return {
    kind: "quiz",
    title: "숫자 자물쇠",
    subtitle: "문제마다 숫자 하나! 1번 답이 첫 번째 숫자",
    questions,
    answer,
    hints: ladder("wheel", answer, quizFirstHint(kinds)),
  };
}

// ───────────────────────── 2. 콤보 자물쇠(펀치 이름 → 번호) ─────────────────────────
export function makeComboLock(r: Rng, level: VaultLevel, n: number): ComboLock {
  const digits = Array.from({ length: n }, () => randInt(r, 1, 3));
  // 같은 번호만 계속 나오면 재미없다 — 적어도 두 가지 번호
  if (digits.every((d) => d === digits[0])) digits[n - 1] = (digits[0] % 3) + 1;
  const tokens: string[] = [];
  let usedDouble = false;
  for (let i = 0; i < digits.length; i++) {
    if (level === "champ" && digits[i] === 1 && digits[i + 1] === 1) {
      tokens.push("더블 잽");
      usedDouble = true;
      i++;
      continue;
    }
    tokens.push(PUNCHES[digits[i] - 1].name);
  }
  const reversed = level === "champ" && r() < 0.4;
  const answer = (reversed ? [...digits].reverse() : digits).map(String);
  const first = [
    PUNCH_TABLE,
    usedDouble ? "더블 잽 = 잽 두 번 = 1 1" : "",
    reversed ? "거꾸로! 마지막 펀치 번호부터 입력해요." : "",
  ]
    .filter(Boolean)
    .join("\n");
  return {
    kind: "combo",
    title: "콤보 자물쇠",
    subtitle: reversed ? "귀차몬이 콤보를 거꾸로 숨겼어요!" : "펀치 콤보를 번호로 바꿔요",
    tokens,
    reversed,
    answer,
    hints: ladder("wheel", answer, first),
  };
}

// ───────────────────────── 3. 스텝 자물쇠(발자국 길 찾기) ─────────────────────────
const STEP: Record<Dir, Cell> = { U: [-1, 0], D: [1, 0], L: [0, -1], R: [0, 1] };
const key = (c: Cell) => `${c[0]},${c[1]}`;
export const dirBetween = (a: Cell, b: Cell): Dir | null => {
  const dr = b[0] - a[0];
  const dc = b[1] - a[1];
  return (Object.keys(STEP) as Dir[]).find((d) => STEP[d][0] === dr && STEP[d][1] === dc) ?? null;
};
const neighbors = (c: Cell): Cell[] => DIRS.map((d) => [c[0] + STEP[d][0], c[1] + STEP[d][1]] as const);

/**
 * 출발 칸에서 len 걸음 — 지나온 칸 옆(바로 앞 칸 빼고)에는 가지 않는다 → 발자국이 한 줄로만 이어져
 * 번호가 없어도 길이 하나뿐이다(챔피언). 실패하면 다른 출발 칸으로 다시.
 */
export function makePath(r: Rng, size: number, len: number): { start: Cell; steps: Cell[] } {
  const inside = (c: Cell) => c[0] >= 0 && c[1] >= 0 && c[0] < size && c[1] < size;
  for (let attempt = 0; attempt < 400; attempt++) {
    const start: Cell = [randInt(r, 0, size - 1), randInt(r, 0, size - 1)];
    const path: Cell[] = [start];
    const used = new Set([key(start)]);
    let ok = true;
    for (let s = 0; s < len; s++) {
      const cur = path[path.length - 1];
      const options = shuffled(r, neighbors(cur)).filter((n) => {
        if (!inside(n) || used.has(key(n))) return false;
        // 새 칸의 이웃 중 이미 지나온 칸은 지금 칸뿐이어야 한다
        return neighbors(n).every((m) => !used.has(key(m)) || (m[0] === cur[0] && m[1] === cur[1]));
      });
      if (options.length === 0) {
        ok = false;
        break;
      }
      const next = options[0];
      path.push(next);
      used.add(key(next));
    }
    if (ok) return { start, steps: path.slice(1) };
  }
  // 여기까지 올 일은 없다(5×5 · 5걸음) — 안전하게 오른쪽 · 아래 지그재그
  const start: Cell = [0, 0];
  const steps: Cell[] = [];
  let c: Cell = start;
  for (let i = 0; i < len; i++) {
    c = i % 2 === 0 ? [c[0], c[1] + 1] : [c[0] + 1, c[1]];
    steps.push(c);
  }
  return { start, steps };
}

export function makePathLock(r: Rng, level: VaultLevel): PathLock {
  const size = 5;
  const len = level === "sprout" ? 4 : 5;
  const { start, steps } = makePath(r, size, len);
  const cells = [start, ...steps];
  const answer = steps.map((c, i) => dirBetween(cells[i], c) as Dir);
  const numbered = level === "sprout";
  const first = numbered
    ? "글러브에서 발자국 1번으로 가는 쪽이 첫 번째 화살표예요. 1 → 2 → 3 차례대로!"
    : "발자국은 한 줄로 이어져 있어요. 글러브 바로 옆 발자국부터 한 칸씩 따라가요.";
  return {
    kind: "path",
    title: "스텝 자물쇠",
    subtitle: "복서 스텝! 발자국을 따라 트로피까지",
    size,
    start,
    steps,
    numbered,
    answer,
    hints: ladder("dirs", answer, first),
  };
}

// ───────────────────────── 4. 색깔 · 리그 자물쇠 ─────────────────────────
export const leagueOfLevel = (lv: number): League => LEAGUE_ORDER[Math.min(3, Math.max(0, Math.floor((lv - 1) / 10)))];
export const LEAGUE_TABLE = "리그는 10레벨마다 바뀌어요: 1~10 화이트 → 11~20 블루 → 21~30 레드 → 31~40 블랙";

export function makeLeagueLock(r: Rng, level: VaultLevel): LeagueLock {
  if (level === "sprout") {
    // 글러브 색 세기 — 세 색, 개수는 모두 달라야 답이 하나
    const colors = shuffled(r, LEAGUE_ORDER).slice(0, 3);
    const counts = shuffled(r, [1, 2, 3, 4, 5]).slice(0, 3);
    const gloves = shuffled(
      r,
      colors.flatMap((c, i) => Array.from({ length: counts[i] }, () => c)),
    );
    const answer = colors
      .map((c, i) => ({ c, n: counts[i] }))
      .sort((a, b) => b.n - a.n)
      .map((x) => x.c as string);
    return {
      kind: "league",
      title: "색깔 자물쇠",
      subtitle: "글러브 색을 세어 봐요! 가장 많은 색부터",
      mode: "count",
      gloves,
      levels: [],
      answer,
      hints: ladder("leagues", answer, "색깔별로 손가락을 하나씩 접으며 세어 봐요. 가장 많은 색 → 가장 적은 색 순서!"),
    };
  }
  const levels: number[] = [];
  for (let i = 0; i < 4; i++) levels.push(randInt(r, 1, 40));
  // 모두 같은 리그면 너무 쉽다 — 마지막 칸을 다른 리그로
  if (levels.every((lv) => leagueOfLevel(lv) === leagueOfLevel(levels[0])))
    levels[3] = ((Math.floor((levels[0] - 1) / 10) + 1 + randInt(r, 0, 2)) % 4) * 10 + randInt(r, 1, 10);
  const answer = levels.map((lv) => leagueOfLevel(lv) as string);
  return {
    kind: "league",
    title: "리그 자물쇠",
    subtitle: "레벨에 맞는 리그 색을 차례대로!",
    mode: "level",
    gloves: [],
    levels,
    answer,
    hints: ladder("leagues", answer, LEAGUE_TABLE),
  };
}

// ───────────────────────── 5. 마지막 금고 ─────────────────────────
export function makeFinalLock(cards: KeyCard[]): FinalLock {
  const ordered = [...cards].sort((a, b) => LEAGUE_ORDER.indexOf(a.league) - LEAGUE_ORDER.indexOf(b.league));
  const answer = ordered.map((c) => c.digit);
  const used = ordered.map((c) => LEAGUE_KO[c.league]).join(" → ");
  return {
    kind: "final",
    title: "마지막 금고",
    subtitle: "열쇠 카드 숫자를 리그 순서대로!",
    cards,
    answer,
    hints: ladder("digits", answer, `리그 순서: 화이트 → 블루 → 레드 → 블랙\n이번 카드는 ${used} 순서로 놓아요.`),
  };
}

// ───────────────────────── 미션 만들기 ─────────────────────────
const ROOM_KINDS: Record<VaultLevel, readonly Exclude<LockKind, "final">[]> = {
  sprout: ["quiz", "path", "league", "combo"],
  champ: ["combo", "path", "league", "quiz"],
};
export const DEFAULT_ROOMS: Record<VaultLevel, number> = { sprout: 3, champ: 4 };
export const clampRooms = (n: number) => Math.min(4, Math.max(2, Math.round(n) || 3));

export function makeMission(seed: number, level: VaultLevel, roomCount: number = DEFAULT_ROOMS[level]): VaultMission {
  const n = clampRooms(roomCount);
  const r = makeRng(seed * 7919 + (level === "sprout" ? 11 : 23) + n * 101);
  const digitLen = level === "sprout" ? 3 : 4;
  const kinds = ROOM_KINDS[level].slice(0, n);
  // 열쇠 카드 — 방마다 다른 리그 색 · 숫자는 서로 다르게(순서가 답을 바꾸도록)
  const keyLeagues = shuffled(r, LEAGUE_ORDER).slice(0, n);
  const keyDigits = shuffled(r, ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]).slice(0, n);
  const rooms: VaultRoom[] = kinds.map((k, i) => {
    const lock =
      k === "quiz"
        ? makeQuizLock(r, level, digitLen)
        : k === "combo"
          ? makeComboLock(r, level, digitLen)
          : k === "path"
            ? makePathLock(r, level)
            : makeLeagueLock(r, level);
    return {
      index: i,
      name: ROOM_NAMES[i],
      story: ROOM_STORY[i],
      lock,
      key: { league: keyLeagues[i], digit: keyDigits[i], room: i },
    };
  });
  return { seed, level, rooms, final: makeFinalLock(rooms.map((x) => x.key)) };
}

/** 방 번호(0부터) → 그 방 자물쇠 · rooms.length 면 마지막 금고 */
export const lockAt = (m: VaultMission, room: number): VaultLock => (room >= m.rooms.length ? m.final : m.rooms[room].lock);

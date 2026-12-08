// 🧭 153 성향 64유형 — 64문항 · 7칸 · 채점 · 답 믿음 정도 한 곳 (2026-12-08 대표님 「Mbti 최근나온 64가지 문항 최대한 정확하게」
//    → 「64문항 → 64유형」 · 「회원 + 코치님 카드」 · 「7칸」)
//
//   · 요즘 유행하는 64유형 = 16유형(E/I · S/N · T/F · J/P) 뒤에 두 글자: A/T(흔들림 적음 / 스스로 점검) · C/S(함께 맞춤 / 내 방식대로).
//     예: ENTP-A-C. 공식 MBTI® 검사가 아니다 — 153 자체 문항(MBTI 방식). 화면에도 그렇게 적는다.
//   · 정확도를 올린 것: 네 축 12문항씩(옛 판 4문항) · A/T · C/S 8문항씩 = 64 · 축마다 절반은 거꾸로 문항(무조건 「그렇다」 습관 상쇄)
//     · 축이 돌아가며 섞이는 순서 · 7칸 · 축마다 % · 45~55% 는 「반반」 · 같은 뜻 반대 문항 짝 5개로 어긋남 · 한 칸만 누름 · 반반만 누름 · 너무 빠름 표시.
//   · 일상 행동 문항이 먼저, 체육관 상황은 일부만 — 운동 취향(복싱 지도 선호)은 회원 검사의 다른 묶음이 따로 묻는다.
//   · 쓰는 곳: 회원 성향 검사(memberStyle.ts · 판 2) · 코치 성향 카드(MBTI 를 검사로 · coach_mind_set_ext).
//   Deno 를 쓰지 않는 순수 TS — 앱 테스트가 그대로 불러 검사한다.

export type T64Axis = "EI" | "SN" | "TF" | "JP" | "AT" | "CS";
export const T64_AXES: T64Axis[] = ["EI", "SN", "TF", "JP", "AT", "CS"];

export interface T64Item {
  id: string;
  axis: T64Axis;
  /** 동의할수록 앞 글자(E · S · T · J · A · C) 쪽이면 +1, 뒤 글자 쪽이면 -1 */
  dir: 1 | -1;
  text: string;
}

/** 7칸 — 1 전혀 아니에요 · 4 반반 · 7 정말 그래요 */
export const T64_SCALE = ["전혀 아니에요", "아닌 편", "조금 아닌 편", "반반", "조금 그런 편", "그런 편", "정말 그래요"] as const;
export const T64_MID = 4;

export const T64_LETTERS: Record<T64Axis, [string, string]> = {
  EI: ["E", "I"], SN: ["S", "N"], TF: ["T", "F"], JP: ["J", "P"], AT: ["A", "T"], CS: ["C", "S"],
};

/** 글자마다 한 줄 풀이 — 사람을 규정하지 않게 '편'으로만 */
export const T64_MEANING: Record<T64Axis, [string, string]> = {
  EI: ["사람 속에서 힘이 나는 편", "혼자일 때 힘이 차는 편"],
  SN: ["직접 보고 해 보며 익히는 편", "원리와 큰 그림이 먼저인 편"],
  TF: ["논리와 기준으로 판단하는 편", "사람과 마음을 먼저 살피는 편"],
  JP: ["계획대로 정리하며 가는 편", "그때그때 유연하게 가는 편"],
  AT: ["실수에도 흔들림이 적은 편", "스스로를 꼼꼼히 점검하는 편"],
  CS: ["함께 맞춰 가는 게 편한 편", "내 방식대로 해내는 편"],
};

export const T64_AXIS_NAME: Record<T64Axis, string> = {
  EI: "힘을 얻는 곳", SN: "배우는 방식", TF: "판단 기준", JP: "생활 방식", AT: "마음의 단단함", CS: "함께 · 혼자",
};

/** 축마다 문항 — 앞 절반 +1(앞 글자), 뒤 절반 -1(뒤 글자). 화면 순서는 T64_ITEMS(섞음) */
const BANK: Record<T64Axis, string[]> = {
  EI: [
    "사람들과 어울리고 나면 오히려 힘이 나요",
    "처음 보는 사람에게도 먼저 말을 거는 편이에요",
    "생각은 말로 꺼내면서 정리되는 편이에요",
    "약속 없는 주말이 이어지면 누군가를 찾게 돼요",
    "여럿이 함께 운동할 때 더 신이 나요",
    "모임에서 분위기를 띄우는 쪽이에요",
    "혼자 있는 시간이 있어야 힘이 다시 차요",
    "말하기 전에 속으로 충분히 생각해 보는 편이에요",
    "여럿보다 한두 사람과 깊게 이야기하는 게 편해요",
    "사람 많은 자리에 오래 있으면 쉽게 지쳐요",
    "운동할 땐 혼자 집중하는 시간이 좋아요",
    "내 이야기는 아주 가까운 사람에게만 하는 편이에요",
  ],
  SN: [
    "설명을 듣기보다 직접 해 보면서 익히는 게 빨라요",
    "지금 눈앞에 있는 일과 사실에 집중하는 편이에요",
    "검증된 방법을 그대로 따라 하는 게 마음 편해요",
    "말할 때 구체적인 예와 숫자를 드는 편이에요",
    "새 동작은 순서대로 한 단계씩 배우는 게 좋아요",
    "상상보다는 현실적인 계획을 세우는 편이에요",
    "왜 그렇게 되는지 원리를 알아야 몸이 따라와요",
    "앞으로 일어날 일을 이것저것 상상하는 게 즐거워요",
    "같은 걸 반복하기보다 새로운 방식을 시도해 보고 싶어요",
    "이야기를 들으면 숨은 뜻이나 큰 흐름이 먼저 보여요",
    "머릿속에 아이디어가 자주 떠올라요",
    "비유나 그림으로 설명해 주면 더 잘 이해돼요",
  ],
  TF: [
    "결정할 때는 감정보다 논리와 사실을 먼저 봐요",
    "잘못된 점은 돌려 말하지 말고 바로 짚어 주는 게 좋아요",
    "친한 사이라도 틀린 건 틀렸다고 말하는 편이에요",
    "고민을 들으면 위로보다 해결 방법이 먼저 떠올라요",
    "기록과 숫자로 내가 늘었는지 확인하는 게 좋아요",
    "사람 사이의 정보다 공정한 기준이 더 중요해요",
    "결정할 때 그 일로 누가 상처받을지 먼저 생각해요",
    "상대가 서운해할까 봐 하고 싶은 말을 삼킬 때가 있어요",
    "칭찬과 응원을 들으면 훨씬 더 열심히 하게 돼요",
    "다른 사람의 기분이 바뀌면 금방 알아채요",
    "함께하는 사람들과 분위기가 좋은 게 가장 중요해요",
    "맞는 말이라도 차갑게 들리면 마음이 상해요",
  ],
  JP: [
    "할 일은 미리 계획을 세우고 그대로 하는 편이에요",
    "마감보다 일찍 끝내 두어야 마음이 편해요",
    "운동하는 요일과 시간을 정해 두고 지켜요",
    "정리가 안 된 곳에 있으면 신경이 쓰여요",
    "결정이 빨리 나야 마음이 놓여요",
    "수업 순서가 미리 정해져 있으면 편해요",
    "계획 없이 그때그때 정하는 게 더 자연스러워요",
    "마감이 가까워져야 집중이 잘 돼요",
    "갑자기 바뀐 일정도 오히려 재밌게 느껴져요",
    "여러 가능성을 열어 두고 결정을 미루는 편이에요",
    "그날 기분과 컨디션에 따라 운동을 정해요",
    "같은 루틴을 계속하면 금방 지루해져요",
  ],
  AT: [
    "실수를 해도 금방 털고 다음으로 넘어가요",
    "나는 대체로 내 결정에 자신이 있어요",
    "남들이 나를 어떻게 볼지 크게 신경 쓰지 않아요",
    "압박이 큰 상황에서도 침착한 편이에요",
    "작은 실수도 오래 마음에 남아요",
    "잘하고 있는지 자주 불안해져요",
    "다른 사람과 나를 자주 비교하게 돼요",
    "결과가 좋아도 더 잘할 수 있었다는 생각이 먼저 들어요",
  ],
  CS: [
    "혼자 앞서가기보다 함께 맞춰 가는 게 좋아요",
    "팀이 정한 방법이면 내 생각과 달라도 따르는 편이에요",
    "도움이 필요하면 망설이지 않고 부탁해요",
    "여러 사람 의견을 모으면 더 좋은 답이 나온다고 믿어요",
    "내 방식대로 혼자 해내는 게 편해요",
    "남의 도움 없이 끝까지 해결해야 뿌듯해요",
    "남에게 맞추느라 내 속도가 늦춰지면 답답해요",
    "결정은 남의 의견보다 내 판단을 믿고 내려요",
  ],
};

const BY_AXIS: Record<T64Axis, T64Item[]> = Object.fromEntries(
  T64_AXES.map((ax) => {
    const list = BANK[ax];
    const half = list.length / 2;
    return [ax, list.map((text, k) => ({ id: `${ax.toLowerCase()}${k + 1}`, axis: ax, dir: (k < half ? 1 : -1) as 1 | -1, text }))];
  }),
) as Record<T64Axis, T64Item[]>;

/** 축 안 순서 — +1, -마지막, +2, -마지막 전 … (같은 뜻 반대 짝이 멀리 떨어지게) */
function withinAxis(items: T64Item[]): T64Item[] {
  const plus = items.filter((i) => i.dir === 1);
  const minus = items.filter((i) => i.dir === -1).reverse();
  const out: T64Item[] = [];
  for (let k = 0; k < Math.max(plus.length, minus.length); k++) {
    if (plus[k]) out.push(plus[k]);
    if (minus[k]) out.push(minus[k]);
  }
  return out;
}

/** 화면 순서 — 여섯 축을 돌아가며 하나씩(바퀴마다 시작 축을 한 칸씩 민다) */
export const T64_ITEMS: T64Item[] = (() => {
  const queues = T64_AXES.map((ax) => withinAxis(BY_AXIS[ax]));
  const out: T64Item[] = [];
  for (let round = 0; out.length < 64; round++) {
    for (let k = 0; k < T64_AXES.length; k++) {
      const q = queues[(k + round) % T64_AXES.length];
      const it = q.shift();
      if (it) out.push(it);
    }
  }
  return out;
})();

export const T64_IDS = new Set(T64_ITEMS.map((i) => i.id));

/** 같은 뜻 반대 짝 — 축마다 첫 바른 문항 ↔ 첫 거꾸로 문항(화면에서 멀리 떨어짐). 둘 다 「그래요」(또는 둘 다 「아니에요」)면 어긋남 */
export const T64_PAIRS: Array<[string, string]> = [
  ["ei1", "ei7"],
  ["sn1", "sn7"],
  ["tf1", "tf7"],
  ["jp1", "jp7"],
  ["at1", "at5"],
];

export type T64Flag = "mismatch" | "flat" | "middle" | "fast";
export const T64_FLAG_TEXT: Record<T64Flag, string> = {
  mismatch: "같은 뜻을 반대로 물은 문항에 서로 어긋난 답이 있어요",
  flat: "거의 같은 칸만 눌렀어요",
  middle: "「반반」이 아주 많아요",
  fast: "아주 빨리 끝났어요",
};

export interface T64Result {
  /** 축마다 -100 ~ +100 (+ = 앞 글자) */
  axes: Record<T64Axis, number>;
  /** 앞 글자 쪽 % (0 ~ 100) */
  pct: Record<T64Axis, number>;
  type16: string;
  /** 예: ENTP-A-C */
  type64: string;
  /** A/T · C/S 두 글자 — 예: "AC" */
  ext: string;
  /** 45~55% — 두 글자 다 보여 준다 */
  borderline: T64Axis[];
  flags: T64Flag[];
  answered: number;
}

/** 답(키 = 문항 id, 값 1~7)을 다듬는다 — 모르는 키 · 범위 밖 값은 버린다 */
export function cleanT64(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  for (const it of T64_ITEMS) {
    const v = Number(r[it.id]);
    if (Number.isInteger(v) && v >= 1 && v <= 7) out[it.id] = v;
  }
  return out;
}

export function t64Missing(a: Record<string, unknown>): string[] {
  return T64_ITEMS.map((i) => i.id).filter((id) => typeof a[id] !== "number");
}

/** 채점 — seconds 는 64문항에 쓴 시간(모르면 생략) */
export function scoreT64(raw: Record<string, unknown>, opts: { seconds?: number | null; minSeconds?: number } = {}): T64Result {
  const a = cleanT64(raw);
  const axes = {} as Record<T64Axis, number>;
  const pct = {} as Record<T64Axis, number>;
  for (const ax of T64_AXES) {
    const items = BY_AXIS[ax].filter((i) => typeof a[i.id] === "number");
    const mean = items.length ? items.reduce((s, i) => s + (a[i.id] - T64_MID) * i.dir, 0) / items.length : 0;
    axes[ax] = Math.round((mean / 3) * 100);
    pct[ax] = Math.round(50 + axes[ax] / 2);
  }
  const letter = (ax: T64Axis) => T64_LETTERS[ax][axes[ax] >= 0 ? 0 : 1];
  const type16 = (["EI", "SN", "TF", "JP"] as T64Axis[]).map(letter).join("");
  const ext = letter("AT") + letter("CS");
  const borderline = T64_AXES.filter((ax) => Math.abs(axes[ax]) < 10);

  const vals = Object.values(a);
  const n = vals.length;
  const flags: T64Flag[] = [];
  const bad = T64_PAIRS.filter(([x, y]) => typeof a[x] === "number" && typeof a[y] === "number" && Math.abs(a[x] + a[y] - 8) >= 5).length;
  if (bad >= 2) flags.push("mismatch");
  if (n >= 16) {
    const counts = new Map<number, number>();
    for (const v of vals) counts.set(v, (counts.get(v) ?? 0) + 1);
    const top = Math.max(...counts.values());
    if (top >= n * 0.75) flags.push("flat");
    else if ((counts.get(T64_MID) ?? 0) >= n * 0.5) flags.push("middle");
  }
  const min = opts.minSeconds ?? 110;
  if (typeof opts.seconds === "number" && opts.seconds > 0 && opts.seconds < min) flags.push("fast");

  return { axes, pct, type16, type64: `${type16}-${ext[0]}-${ext[1]}`, ext, borderline, flags, answered: n };
}

/** 「E 68% · I 32%」 */
export function t64PctLine(r: Pick<T64Result, "pct">, ax: T64Axis): string {
  const [x, y] = T64_LETTERS[ax];
  return `${x} ${r.pct[ax]}% · ${y} ${100 - r.pct[ax]}%`;
}

export const T64_EXT_RE = /^[AT][CS]$/;

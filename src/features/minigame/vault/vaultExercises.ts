/**
 * 🔐 금고 탈출 — 벌칙 운동 (틀리면 경보 → 귀차몬의 벌칙 운동 → 다 하면 힌트).
 *
 * 아이들이 체육관 바닥에서 바로 할 수 있는 맨몸 운동만 — 도구 없이, 넘어질 위험이 적은 것.
 * 같은 자물쇠에서 또 틀리면 1.5배 · 2배(더 늘지 않음), 종목은 매번 바뀐다(미션 번호로 섞은 순서).
 * 개수 운동은 「리듬 세기」(beat 초마다 숫자가 올라가고 소리) — 다 같이 박자에 맞춰 한다.
 * 시간 운동은 10~45초 안, 개수 운동은 40개 안.
 */
import type { Icon3DName } from "../components/Icon3D";
import { makeRng, shuffled, type VaultLevel } from "./vaultPuzzles";

export type ExerciseUnit = "reps" | "sec";
export type Intensity = "easy" | "normal" | "hard";

export interface VaultExercise {
  id: string;
  name: string;
  unit: ExerciseUnit;
  base: Record<VaultLevel, number>;
  /** 자세 한 줄 */
  cue: string;
  /** 리듬 세기 — 한 번에 몇 초 (개수 운동만) */
  beat?: number;
  /** 세는 법이 헷갈리는 운동 — 「왼발 · 오른발 합쳐서」 같은 덧말 */
  countNote?: string;
  /** 넓은 자리가 필요한 운동 */
  space?: boolean;
  /** 복싱 동작 */
  boxing?: boolean;
  icon: Icon3DName;
}

export const VAULT_EXERCISES: readonly VaultExercise[] = [
  { id: "squat", name: "스쿼트", unit: "reps", base: { sprout: 10, champ: 15 }, cue: "엉덩이는 뒤로, 무릎은 발끝 방향으로!", beat: 1.6, icon: "fire" },
  { id: "jack", name: "점핑잭", unit: "reps", base: { sprout: 12, champ: 20 }, cue: "팔은 머리 위로 쭉, 다리는 쫙!", beat: 1.0, icon: "bolt" },
  { id: "burpee", name: "버피", unit: "reps", base: { sprout: 5, champ: 8 }, cue: "엎드렸다 일어나서 점프! 팔굽혀펴기는 빼도 돼요", beat: 3.2, icon: "fire" },
  { id: "climber", name: "마운틴 클라이머", unit: "reps", base: { sprout: 16, champ: 24 }, cue: "엉덩이는 낮게, 무릎을 가슴 쪽으로 번갈아!", countNote: "왼발 · 오른발 한 번씩이 1개", beat: 0.6, icon: "bolt" },
  { id: "highknee", name: "제자리 하이니", unit: "sec", base: { sprout: 20, champ: 30 }, cue: "무릎을 배꼽 높이까지 빠르게!", icon: "stopwatch" },
  { id: "plank", name: "플랭크", unit: "sec", base: { sprout: 15, champ: 25 }, cue: "머리부터 발끝까지 일자로! 숨은 계속 쉬어요", icon: "shield" },
  { id: "shadow12", name: "섀도 원투", unit: "reps", base: { sprout: 20, champ: 30 }, cue: "가드 올리고 원투! 주먹은 다시 얼굴 앞으로", countNote: "원투 한 번이 1개", beat: 0.9, boxing: true, icon: "glove_red" },
  { id: "rope", name: "줄넘기", unit: "sec", base: { sprout: 20, champ: 30 }, cue: "줄이 없으면 흉내만 내도 OK! 발끝으로 통통", icon: "stopwatch" },
  { id: "lunge", name: "런지", unit: "reps", base: { sprout: 10, champ: 14 }, cue: "뒷무릎이 바닥에 닿지 않게 천천히", countNote: "왼발 · 오른발 합쳐서", beat: 2.0, icon: "fire" },
  { id: "frog", name: "개구리 점프", unit: "reps", base: { sprout: 6, champ: 10 }, cue: "쪼그려 앉았다가 점프! 착지는 사뿐히", beat: 2.2, space: true, icon: "bolt" },
  { id: "bear", name: "곰 걷기", unit: "sec", base: { sprout: 15, champ: 20 }, cue: "손과 발로 걸어요! 엉덩이는 높이", space: true, icon: "shield" },
  { id: "shuffle", name: "사이드 스텝", unit: "sec", base: { sprout: 20, champ: 30 }, cue: "복서 스텝! 발이 붙지 않게 옆으로 통통", boxing: true, space: true, icon: "stopwatch" },
  { id: "situp", name: "싯업", unit: "reps", base: { sprout: 10, champ: 15 }, cue: "무릎 세우고 배꼽을 보며 올라와요", beat: 2.0, icon: "star" },
  { id: "pushup", name: "무릎 팔굽혀펴기", unit: "reps", base: { sprout: 6, champ: 10 }, cue: "무릎을 대고 가슴을 바닥 가까이!", beat: 2.2, icon: "shield" },
  { id: "weave", name: "위빙", unit: "reps", base: { sprout: 10, champ: 16 }, cue: "가드 올리고 무릎으로 U자를 그려요", countNote: "왼쪽 · 오른쪽 한 번씩이 1개", beat: 1.6, boxing: true, icon: "glove_mint" },
  { id: "duck", name: "더킹 스쿼트", unit: "reps", base: { sprout: 10, champ: 15 }, cue: "가드 올리고 쏙! 상체는 세운 채로", beat: 1.6, boxing: true, icon: "headgear" },
];

export const exerciseById = (id: string): VaultExercise | undefined => VAULT_EXERCISES.find((e) => e.id === id);

export const INTENSITY_MUL: Record<Intensity, number> = { easy: 0.7, normal: 1, hard: 1.3 };
export const INTENSITY_KO: Record<Intensity, string> = { easy: "가볍게", normal: "보통", hard: "세게" };
/** 같은 자물쇠에서 틀린 횟수(1번째 · 2번째 · 3번째부터) */
export const STRIKE_MUL = [1, 1.5, 2] as const;
/** 마지막 금고에서 틀리면 보스 벌칙 */
export const BOSS_MUL = 1.25;
/** 시간이 다 됐을 때 연장 미션 */
export const OVERTIME_MUL = 1.5;
export const OVERTIME_ADD_MS = 2 * 60_000;
export const WATER_BREAK_SEC = 30;

export const MAX_REPS = 40;
export const MIN_REPS = 3;
export const MIN_SEC = 10;
export const MAX_SEC = 45;

/** 보기 좋은 숫자 — 10개 넘으면 5 단위 · 초는 5초 단위 */
export function friendlyAmount(unit: ExerciseUnit, v: number): number {
  if (unit === "sec") return Math.min(MAX_SEC, Math.max(MIN_SEC, Math.round(v / 5) * 5));
  const n = v >= 10 ? Math.round(v / 5) * 5 : Math.round(v);
  return Math.min(MAX_REPS, Math.max(MIN_REPS, n));
}

export const strikeMul = (strike: number) => STRIKE_MUL[Math.min(STRIKE_MUL.length, Math.max(1, strike)) - 1];

export function penaltyAmount(
  ex: VaultExercise,
  level: VaultLevel,
  intensity: Intensity,
  strike: number,
  extra: "none" | "boss" | "overtime" = "none",
): number {
  const mul =
    INTENSITY_MUL[intensity] * strikeMul(strike) * (extra === "boss" ? BOSS_MUL : extra === "overtime" ? OVERTIME_MUL : 1);
  return friendlyAmount(ex.unit, ex.base[level] * mul);
}

/** 쓸 수 있는 운동을 미션 번호로 섞은 순서 — 뺀 운동은 넣지 않는다(다 빼면 스쿼트 · 점핑잭) */
export function exerciseOrder(seed: number, excluded: readonly string[] = []): string[] {
  const allowed = VAULT_EXERCISES.filter((e) => !excluded.includes(e.id)).map((e) => e.id);
  const list = allowed.length > 0 ? allowed : ["squat", "jack"];
  return shuffled(makeRng(seed * 31 + 7), list);
}

export const amountText = (unit: ExerciseUnit, n: number) => (unit === "sec" ? `${n}초` : `${n}개`);

export interface DoneExercise {
  exId: string;
  amount: number;
  unit: ExerciseUnit;
}
export interface ExerciseTotal {
  exId: string;
  name: string;
  unit: ExerciseUnit;
  total: number;
  times: number;
}

/** 오늘 함께 한 운동 — 처음 나온 순서대로 종목마다 합계 */
export function exerciseTotals(done: readonly DoneExercise[]): ExerciseTotal[] {
  const out: ExerciseTotal[] = [];
  for (const d of done) {
    const ex = exerciseById(d.exId);
    const row = out.find((o) => o.exId === d.exId);
    if (row) {
      row.total += d.amount;
      row.times += 1;
    } else out.push({ exId: d.exId, name: ex?.name ?? d.exId, unit: d.unit, total: d.amount, times: 1 });
  }
  return out;
}

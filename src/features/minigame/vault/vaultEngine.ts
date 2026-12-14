/**
 * 🔐 금고 탈출 — 진행 상태(순수 함수 reducer). 화면은 이 상태를 그리기만 한다.
 *
 * 흐름: setup(코치 설정) → story(이야기) → room-intro → solve(자물쇠 풀기)
 *   맞음 → unlocked(철컥! 열쇠 카드) → 다음 방 … → final-intro → solve(마지막 금고) → escaped(탈출!)
 *   틀림 → alarm(경보) → exercise(벌칙 운동) → hint(힌트 한 단계 열림) → solve(다시 도전)
 * 시간: 미션 중에는 계속 흐른다(운동하는 동안도 — 빨리 해야 시간이 남는다). 일시정지 · 물 마시기는 멈춘다.
 * 시간이 다 되면(solve 단계에서) timeup → 연장 미션(벌칙 운동 1.5배) → 2분 연장 → 이어서. 아이들은 「지지」 않는다.
 */
import {
  checkAnswer,
  initialInput,
  inputStyleOf,
  isComplete,
  lockAt,
  makeMission,
  newMissionSeed,
  type KeyCard,
  type VaultLevel,
  type VaultLock,
  type VaultMission,
} from "./vaultPuzzles";
import {
  exerciseById,
  exerciseOrder,
  OVERTIME_ADD_MS,
  penaltyAmount,
  WATER_BREAK_SEC,
  type DoneExercise,
  type ExerciseUnit,
  type Intensity,
} from "./vaultExercises";

export type VaultPhase =
  | "setup"
  | "story"
  | "room-intro"
  | "solve"
  | "alarm"
  | "exercise"
  | "hint"
  | "unlocked"
  | "final-intro"
  | "timeup"
  | "water"
  | "escaped";

export interface VaultSettings {
  level: VaultLevel;
  /** 방 개수 2~4 (마지막 금고는 따로) */
  rooms: number;
  /** 제한 시간(분) · 0 = 없음 */
  minutes: number;
  intensity: Intensity;
  /** 뺄 운동 id */
  excluded: string[];
  /** 개수 운동 리듬 세기(박자에 맞춰 숫자가 올라감) */
  rhythm: boolean;
  sound: boolean;
  /** 깜빡임 줄이기 — 경보를 번쩍임 대신 붉은 색만 */
  calm: boolean;
  seed: number;
}

export const DEFAULT_SETTINGS: VaultSettings = {
  level: "sprout",
  rooms: 3,
  minutes: 12,
  intensity: "normal",
  excluded: [],
  rhythm: true,
  sound: true,
  calm: false,
  seed: 1000,
};
export const MINUTE_OPTIONS = [0, 8, 12, 15, 20] as const;

export type PenaltyReason = "wrong" | "boss" | "overtime";
export interface PendingExercise {
  exId: string;
  amount: number;
  unit: ExerciseUnit;
  /** 이 자물쇠에서 몇 번째 틀림(연장 미션은 0) */
  strike: number;
  reason: PenaltyReason;
}

export interface VaultState {
  phase: VaultPhase;
  settings: VaultSettings;
  mission: VaultMission | null;
  /** 지금 방(0부터) · rooms.length = 마지막 금고 */
  room: number;
  input: string[];
  /** 지금 자물쇠에서 틀린 횟수 */
  strikes: number;
  /** 지금 자물쇠에서 열린 힌트 수 0~4 */
  hintsOpen: number;
  keys: KeyCard[];
  pending: PendingExercise | null;
  done: DoneExercise[];
  order: string[];
  cursor: number;
  wrongTotal: number;
  hintsTotal: number;
  extensions: number;
  /** 시간이 다 된 순간까지 넘친 시간(경보 · 벌칙 운동 · 힌트 · 방 소개 중에 다 쓴 몫)을 봐준 합 — 연장 미션 뒤 늘 2분이 온전히 남게 */
  graceMs: number;
  revealed: number;
  skipped: number;
  elapsedMs: number;
  running: boolean;
  lastTick: number | null;
  paused: boolean;
  resumeTo: VaultPhase | null;
  waterUntil: number | null;
  /** 틀릴 때마다 1씩 — 화면 흔들기 다시 틀기 열쇠 */
  shake: number;
}

export function initialVaultState(settings: Partial<VaultSettings> = {}): VaultState {
  return {
    phase: "setup",
    settings: { ...DEFAULT_SETTINGS, seed: newMissionSeed(), ...settings },
    mission: null,
    room: 0,
    input: [],
    strikes: 0,
    hintsOpen: 0,
    keys: [],
    pending: null,
    done: [],
    order: [],
    cursor: 0,
    wrongTotal: 0,
    hintsTotal: 0,
    extensions: 0,
    graceMs: 0,
    revealed: 0,
    skipped: 0,
    elapsedMs: 0,
    running: false,
    lastTick: null,
    paused: false,
    resumeTo: null,
    waterUntil: null,
    shake: 0,
  };
}

export type VaultAction =
  | { type: "configure"; patch: Partial<VaultSettings> }
  /** 미션 중에도 바꿀 수 있는 것 — 소리 · 깜빡임 줄이기 · 리듬 세기 */
  | { type: "prefs"; patch: Partial<Pick<VaultSettings, "sound" | "calm" | "rhythm">> }
  | { type: "begin" }
  | { type: "start"; now: number }
  | { type: "enter" }
  | { type: "wheel"; index: number; delta: number }
  | { type: "push"; sym: string }
  | { type: "pop" }
  | { type: "clear" }
  | { type: "submit"; now: number }
  | { type: "alarmDone" }
  | { type: "swap" }
  | { type: "exerciseDone"; now: number }
  | { type: "hintSeen" }
  | { type: "next" }
  | { type: "tick"; now: number }
  | { type: "pause"; now: number }
  | { type: "resume"; now: number }
  | { type: "water"; now: number }
  | { type: "waterDone"; now: number }
  | { type: "reveal" }
  | { type: "skip"; now: number }
  | { type: "again"; seed: number };

export const currentLock = (s: VaultState): VaultLock | null => (s.mission ? lockAt(s.mission, s.room) : null);
export const isFinalRoom = (s: VaultState) => !!s.mission && s.room >= s.mission.rooms.length;
export const limitMs = (s: VaultState) =>
  s.settings.minutes > 0 ? s.settings.minutes * 60_000 + s.extensions * OVERTIME_ADD_MS + s.graceMs : Infinity;
export const remainingMs = (s: VaultState) => limitMs(s) - s.elapsedMs;
const MISSION_PHASES: ReadonlySet<VaultPhase> = new Set([
  "room-intro",
  "solve",
  "alarm",
  "exercise",
  "hint",
  "unlocked",
  "final-intro",
  "timeup",
]);
export const inMission = (s: VaultState) => MISSION_PHASES.has(s.phase) || s.phase === "water";

/** 시계를 now 까지 흘려 둔다(멈춰 있으면 그대로) */
function accrue(s: VaultState, now: number): VaultState {
  if (!s.running || s.lastTick == null) return { ...s, lastTick: s.running ? now : s.lastTick };
  const dt = Math.max(0, Math.min(now - s.lastTick, 5_000)); // 탭이 잠들었다 깨어나도 한 번에 5초까지만
  return { ...s, elapsedMs: s.elapsedMs + dt, lastTick: now };
}

function makePending(s: VaultState, strike: number, reason: PenaltyReason, cursor = s.cursor) {
  const exId = s.order[cursor % s.order.length] ?? "squat";
  const ex = exerciseById(exId) ?? exerciseById("squat")!;
  const extra = reason === "boss" ? "boss" : reason === "overtime" ? "overtime" : "none";
  const amount = penaltyAmount(ex, s.settings.level, s.settings.intensity, reason === "overtime" ? 1 : strike, extra);
  return { pending: { exId: ex.id, amount, unit: ex.unit, strike, reason } as PendingExercise, cursor: cursor + 1 };
}

function openRoom(s: VaultState, room: number): VaultState {
  const mission = s.mission!;
  const lock = lockAt(mission, room);
  return {
    ...s,
    room,
    phase: room >= mission.rooms.length ? "final-intro" : "room-intro",
    input: initialInput(lock),
    strikes: 0,
    hintsOpen: 0,
    // 흔들림(틀림 표시)은 자물쇠마다 새로 — 남아 있으면 다음 자물쇠가 처음부터 틀린 것처럼 흔들린다
    shake: 0,
  };
}

function solved(s: VaultState): VaultState {
  const mission = s.mission!;
  if (s.room >= mission.rooms.length) return { ...s, phase: "escaped", running: false };
  const key = mission.rooms[s.room].key;
  return { ...s, phase: "unlocked", keys: s.keys.some((k) => k.room === key.room) ? s.keys : [...s.keys, key] };
}

export function vaultReducer(s: VaultState, a: VaultAction): VaultState {
  switch (a.type) {
    case "configure":
      if (s.phase !== "setup") return s;
      return { ...s, settings: { ...s.settings, ...a.patch } };

    case "prefs": {
      const { sound, calm, rhythm } = a.patch;
      return {
        ...s,
        settings: {
          ...s.settings,
          ...(typeof sound === "boolean" ? { sound } : {}),
          ...(typeof calm === "boolean" ? { calm } : {}),
          ...(typeof rhythm === "boolean" ? { rhythm } : {}),
        },
      };
    }

    case "begin": {
      if (s.phase !== "setup") return s;
      const { level, rooms, seed, excluded } = s.settings;
      const mission = makeMission(seed, level, rooms);
      return {
        ...initialVaultState(s.settings),
        settings: { ...s.settings, rooms: mission.rooms.length },
        phase: "story",
        mission,
        order: exerciseOrder(seed, excluded),
      };
    }

    case "start":
      if (s.phase !== "story" || !s.mission) return s;
      return { ...openRoom(s, 0), running: true, lastTick: a.now, paused: false };

    case "enter":
      if (s.phase !== "room-intro" && s.phase !== "final-intro") return s;
      return { ...s, phase: "solve" };

    case "wheel": {
      const lock = currentLock(s);
      if (s.phase !== "solve" || s.paused || !lock || inputStyleOf(lock) !== "wheel") return s;
      if (a.index < 0 || a.index >= s.input.length) return s;
      // 한 칸씩 정수로만 — 이상한 값(null · 0.5)이 들어와도 바퀴에 'NaN' · '0.5' 가 찍히지 않게 (2026-12-15 검수 퍼징)
      const step = Math.trunc(Number(a.delta));
      if (!Number.isFinite(step) || step === 0) return s;
      const input = [...s.input];
      input[a.index] = String((((Number(input[a.index]) || 0) + step) % 10 + 10) % 10);
      return { ...s, input };
    }

    case "push": {
      const lock = currentLock(s);
      if (s.phase !== "solve" || s.paused || !lock || inputStyleOf(lock) === "wheel") return s;
      if (s.input.length >= lock.answer.length) return s;
      return { ...s, input: [...s.input, a.sym] };
    }

    case "pop": {
      const lock = currentLock(s);
      if (s.phase !== "solve" || s.paused || !lock || inputStyleOf(lock) === "wheel") return s;
      return { ...s, input: s.input.slice(0, -1) };
    }

    case "clear": {
      const lock = currentLock(s);
      if (s.phase !== "solve" || !lock) return s;
      return { ...s, input: initialInput(lock) };
    }

    case "submit": {
      const lock = currentLock(s);
      // 일시정지 중(덮개 밑으로 키보드 Enter 가 새는 경우)에는 받지 않는다
      if (s.phase !== "solve" || s.paused || !lock || !isComplete(lock, s.input)) return s;
      const t = accrue(s, a.now);
      if (checkAnswer(lock, t.input)) return solved(t);
      const strikes = t.strikes + 1;
      const { pending, cursor } = makePending(t, strikes, lock.kind === "final" ? "boss" : "wrong");
      return {
        ...t,
        phase: "alarm",
        strikes,
        wrongTotal: t.wrongTotal + 1,
        pending,
        cursor,
        // 숫자 바퀴는 돌려 둔 그대로(진짜 자물쇠처럼) · 나머지는 비운다
        input: inputStyleOf(lock) === "wheel" ? t.input : [],
        shake: t.shake + 1,
      };
    }

    case "alarmDone":
      if (s.phase !== "alarm") return s;
      return { ...s, phase: "exercise" };

    case "swap": {
      if ((s.phase !== "exercise" && s.phase !== "timeup") || !s.pending) return s;
      // 다음 종목 — 같은 종목이 다시 나오면 한 칸 더
      let cursor = s.cursor;
      for (let i = 0; i < s.order.length && s.order[cursor % s.order.length] === s.pending.exId; i++) cursor++;
      const { pending } = makePending(s, s.pending.strike, s.pending.reason, cursor);
      return { ...s, pending, cursor: cursor + 1 };
    }

    case "exerciseDone": {
      if (!s.pending) return s;
      const entry = { exId: s.pending.exId, amount: s.pending.amount, unit: s.pending.unit };
      if (s.phase === "timeup") {
        // 연장 미션 동안은 시계가 멈춰 있다 — 끝나면 2분이 온전히 더해진 채로 다시 흐른다
        return {
          ...s,
          done: [...s.done, entry],
          pending: null,
          extensions: s.extensions + 1,
          phase: s.resumeTo ?? "solve",
          resumeTo: null,
          running: !s.paused,
          lastTick: a.now,
        };
      }
      if (s.phase !== "exercise") return s;
      const t = accrue(s, a.now);
      const done = [...t.done, entry];
      const hintsOpen = Math.min(4, t.hintsOpen + 1);
      return {
        ...t,
        done,
        pending: null,
        phase: "hint",
        hintsOpen,
        hintsTotal: t.hintsTotal + (hintsOpen > t.hintsOpen ? 1 : 0),
      };
    }

    case "hintSeen":
      if (s.phase !== "hint") return s;
      return { ...s, phase: "solve" };

    case "next":
      if (s.phase !== "unlocked" || !s.mission) return s;
      return openRoom(s, s.room + 1);

    case "tick": {
      if (!inMission(s)) return s;
      if (s.phase === "water") {
        if (s.waterUntil != null && a.now >= s.waterUntil) return vaultReducer(s, { type: "waterDone", now: a.now });
        return s;
      }
      if (s.phase === "timeup") return s;
      const t = accrue(s, a.now);
      if (t.phase === "solve" && t.settings.minutes > 0 && remainingMs(t) <= 0) {
        const { pending, cursor } = makePending(t, 0, "overtime");
        // 시계는 벌칙 운동 · 힌트 · 방 소개 중에도 흘러 solve 로 돌아온 순간엔 이미 넘쳐 있을 수 있다 — 넘친 몫은 봐준다.
        // 그래야 연장 미션이 끝나면 화면 말(「끝내면 2분 더」)대로 늘 2:00 이 남고, 연장이 연달아 나오지 않는다 (2026-12-15 검수)
        const graceMs = t.graceMs + Math.max(0, -remainingMs(t));
        return { ...t, graceMs, phase: "timeup", resumeTo: "solve", pending, cursor, running: false };
      }
      return t;
    }

    case "pause": {
      if (!inMission(s) || s.paused || s.phase === "water") return s;
      const t = accrue(s, a.now);
      return { ...t, paused: true, running: false };
    }

    case "resume":
      if (!s.paused) return s;
      return { ...s, paused: false, running: inMission(s) && s.phase !== "timeup", lastTick: a.now };

    case "water": {
      if (!MISSION_PHASES.has(s.phase)) return s;
      const t = accrue(s, a.now);
      return {
        ...t,
        resumeTo: t.phase,
        phase: "water",
        running: false,
        paused: false,
        waterUntil: a.now + WATER_BREAK_SEC * 1000,
      };
    }

    case "waterDone":
      if (s.phase !== "water") return s;
      return {
        ...s,
        phase: s.resumeTo ?? "solve",
        resumeTo: null,
        waterUntil: null,
        running: s.resumeTo !== "timeup",
        lastTick: a.now,
      };

    case "reveal": {
      const lock = currentLock(s);
      if (s.phase !== "solve" || !lock) return s;
      return { ...s, input: [...lock.answer], revealed: s.revealed + 1 };
    }

    case "skip": {
      if (s.phase !== "solve" || !s.mission) return s;
      return solved({ ...accrue(s, a.now), skipped: s.skipped + 1 });
    }

    case "again":
      return initialVaultState({ ...s.settings, seed: a.seed });

    default:
      return s;
  }
}

// ───────────────────────── 결과 ─────────────────────────
export type Stars = 1 | 2 | 3;
export function starsOf(s: VaultState): Stars {
  const clean = s.revealed === 0 && s.skipped === 0;
  if (s.extensions === 0 && clean && s.wrongTotal <= 2) return 3;
  if (s.extensions === 0 && clean) return 2;
  return 1;
}

export const clockText = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return `${m}:${String(sec).padStart(2, "0")}`;
};

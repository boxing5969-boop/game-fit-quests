/** 콤보 구령 — 이 기기에 기억하는 것 (`153combo:*` · 2026-12-31 문서 110). 서버로는 보내지 않는다 */
import { normalizeTimer, type TimerSettings } from "@/lib/boxingTimer";
import { DEFAULT_COMBO, activeCombos, normalizeCombo, normalizeMine, type Combo, type ComboOptions } from "@/lib/comboCall";
import { LOG_MAX, normalizeLog, type ComboLog } from "@/lib/comboSession";

const K = { o: "153combo:settings", mine: "153combo:mine", timer: "153combo:timer", log: "153combo:log", routines: "153combo:routines" } as const;

/** 기존 사용자의 기본 시간. 신규 사용자는 아래 1분 맛보기부터 — 일반 타이머와 따로 기억한다 */
export const COMBO_TIMER: TimerSettings = { roundSec: 180, restSec: 30, rounds: 3, prepSec: 10, warn10: true };

function read(k: string): unknown {
  try {
    const raw = localStorage.getItem(k);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function write(k: string, v: unknown): void {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* 저장 못 하는 기기 */
  }
}

export const loadCombo = (): ComboOptions => normalizeCombo(read(K.o) ?? QUICK_ROUTINES[0].o);
export const saveCombo = (o: ComboOptions): void => write(K.o, o);

export const loadMine = (): Combo[] => normalizeMine(read(K.mine));
export const saveMine = (m: readonly Combo[]): void => write(K.mine, m.map((x) => x.moves.join("")));

export function loadComboTimer(): TimerSettings {
  const v = read(K.timer);
  return v ? normalizeTimer(v) : read(K.o) ? { ...COMBO_TIMER } : { ...QUICK_ROUTINES[0].s };
}
export const saveComboTimer = (s: TimerSettings): void => write(K.timer, s);

export const loadLog = (): ComboLog[] => normalizeLog(read(K.log));
export function addLog(x: ComboLog): ComboLog[] {
  const l = [...loadLog(), x].slice(-LOG_MAX);
  write(K.log, l);
  return l;
}

export const ROUTINE_MAX = 5;
export interface ComboRoutine {
  id: string;
  name: string;
  o: ComboOptions;
  s: TimerSettings;
  /** 내 콤보 루틴에 실제로 포함된 동작의 사본 */
  mine: Combo[];
}

/** 기존 153 동작만 쓰는 시작 설정. 누른 뒤 자유롭게 바꾸고 시작한다. */
export const QUICK_ROUTINES: readonly ComboRoutine[] = [
  { id: "learn", name: "1분 맛보기", o: { ...DEFAULT_COMBO, pace: "slow", dash: false }, s: { ...COMBO_TIMER, roundSec: 60, rounds: 1 }, mine: [] },
  { id: "bag", name: "샌드백 집중", o: { ...DEFAULT_COMBO, menu: "bag", bagStep: "basic", order: "mix" }, s: { ...COMBO_TIMER }, mine: [] },
  { id: "shadow", name: "가볍게 섀도", o: { ...DEFAULT_COMBO, menu: "shadow", pace: "slow", dash: false }, s: { ...COMBO_TIMER, roundSec: 120, rounds: 2 }, mine: [] },
];

export function normalizeRoutines(value: unknown): ComboRoutine[] {
  if (!Array.isArray(value)) return [];
  const out: ComboRoutine[] = [];
  for (const row of value) {
    if (!row || typeof row !== "object" || typeof row.id !== "string" || !row.id || typeof row.name !== "string" || !row.name.trim() || !row.o || typeof row.o !== "object" || !row.s || typeof row.s !== "object") continue;
    const o = normalizeCombo(row.o);
    const mine = normalizeMine(row.mine);
    if (o.menu === "mine" && !mine.length) continue;
    const id = row.id.slice(0, 80);
    if (out.some((x) => x.id === id)) continue;
    out.push({ id, name: row.name.trim().slice(0, 24), o, s: normalizeTimer(row.s), mine });
    if (out.length === ROUTINE_MAX) break;
  }
  return out;
}

export const loadRoutines = (): ComboRoutine[] => normalizeRoutines(read(K.routines));
/** 저장 실패를 화면에 알려, 저장되지 않은 루틴을 저장됐다고 보이지 않게 한다. */
export function saveRoutines(routines: readonly ComboRoutine[]): boolean {
  try {
    localStorage.setItem(K.routines, JSON.stringify(routines.map((r) => ({ ...r, mine: r.mine.map((c) => c.moves.join("")) }))));
    return true;
  } catch {
    return false;
  }
}

export function routineKey(o: ComboOptions, s: TimerSettings, mine: readonly Combo[]): string {
  const options = normalizeCombo(o);
  return JSON.stringify({
    o: { ...options, off: options.menu === "mine" ? [] : [...options.off].sort() },
    s: normalizeTimer(s),
    mine: options.menu === "mine" ? activeCombos(options, mine).map((c) => c.moves.join("")) : [],
  });
}

/** 콤보 구령 — 이 기기에 기억하는 것 (`153combo:*` · 2026-12-31 문서 110). 서버로는 보내지 않는다 */
import { normalizeTimer, type TimerSettings } from "@/lib/boxingTimer";
import { normalizeCombo, normalizeMine, type Combo, type ComboOptions } from "@/lib/comboCall";
import { LOG_MAX, normalizeLog, type ComboLog } from "@/lib/comboSession";

const K = { o: "153combo:settings", mine: "153combo:mine", timer: "153combo:timer", log: "153combo:log" } as const;

/** 콤보는 3라운드부터 — 타이머 설정과 따로 기억한다 */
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

export const loadCombo = (): ComboOptions => normalizeCombo(read(K.o));
export const saveCombo = (o: ComboOptions): void => write(K.o, o);

export const loadMine = (): Combo[] => normalizeMine(read(K.mine));
export const saveMine = (m: readonly Combo[]): void => write(K.mine, m.map((x) => x.moves.join("")));

export function loadComboTimer(): TimerSettings {
  const v = read(K.timer);
  return v ? normalizeTimer(v) : COMBO_TIMER;
}
export const saveComboTimer = (s: TimerSettings): void => write(K.timer, s);

export const loadLog = (): ComboLog[] => normalizeLog(read(K.log));
export function addLog(x: ComboLog): ComboLog[] {
  const l = [...loadLog(), x].slice(-LOG_MAX);
  write(K.log, l);
  return l;
}

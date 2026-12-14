/**
 * 🔐 금고 탈출 — 이 기기에만 남기는 기록 · 마지막 설정 (1차: 서버 저장 없음 · DB 변경 없음).
 * 코치님 태블릿이면 그 태블릿에, 아이 폰이면 그 폰에 남는다. 다음 단계에서 서버(보호자 화면)로.
 */
import type { Intensity } from "./vaultExercises";
// 타입만 가져온다 — 키즈 홈(HomePage)이 기록 읽기로 이 파일을 부르므로, 엔진 값을 가져오면 문제 생성 · 엔진 묶음이 홈과 함께 내려간다 (2026-12-15 검수)
import type { Stars, VaultSettings } from "./vaultEngine";
import type { VaultLevel } from "./vaultPuzzles";

const HISTORY_KEY = "153vault:v1:history";
const SETTINGS_KEY = "153vault:v1:settings";
const MAX_RECORDS = 40;

export interface VaultRecord {
  at: number;
  seed: number;
  level: VaultLevel;
  rooms: number;
  ms: number;
  wrongs: number;
  hints: number;
  extensions: number;
  revealed: number;
  skipped: number;
  stars: Stars;
  /** 개수 운동 합 · 시간 운동 합(초) */
  reps: number;
  secs: number;
}

const read = <T>(key: string, fallback: T): T => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};
const write = (key: string, value: unknown) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 저장이 막힌 기기(사생활 보호 모드 등)는 기록 없이 */
  }
};

export function loadHistory(): VaultRecord[] {
  const list = read<unknown>(HISTORY_KEY, []);
  // at · ms 가 숫자가 아닌 기록(깨진 저장)은 버린다 — 날짜 계산이 RangeError 로 키즈 홈 전체를 멈추지 않게
  return Array.isArray(list)
    ? (list.filter(
        (r) => r && typeof r === "object" && Number.isFinite((r as VaultRecord).ms) && Number.isFinite((r as VaultRecord).at),
      ) as VaultRecord[])
    : [];
}

export function saveRecord(r: VaultRecord): VaultRecord[] {
  const next = [r, ...loadHistory()].slice(0, MAX_RECORDS);
  write(HISTORY_KEY, next);
  return next;
}

/** 같은 난이도 · 같은 방 개수에서 도움(정답 보기 · 건너뛰기) 없이 탈출한 가장 빠른 기록 */
export function bestMs(history: readonly VaultRecord[], level: VaultLevel, rooms: number): number | null {
  const ok = history.filter((h) => h.level === level && h.rooms === rooms && h.revealed === 0 && h.skipped === 0);
  return ok.length ? Math.min(...ok.map((h) => h.ms)) : null;
}

/** 한국 시간 날짜(YYYY-MM-DD) */
export const kstDay = (t: number) => new Date(t + 9 * 3_600_000).toISOString().slice(0, 10);

export const todayEscapes = (history: readonly VaultRecord[], now: number = Date.now()) =>
  history.filter((h) => kstDay(h.at) === kstDay(now)).length;

const LEVELS: VaultLevel[] = ["sprout", "champ"];
const INTENSITIES: Intensity[] = ["easy", "normal", "hard"];

/** 지난번 설정 — 이상한 값은 버리고 아는 칸만 */
export function loadSettings(): Partial<VaultSettings> {
  const raw = read<Record<string, unknown> | null>(SETTINGS_KEY, null);
  if (!raw || typeof raw !== "object") return {};
  const out: Partial<VaultSettings> = {};
  if (LEVELS.includes(raw.level as VaultLevel)) out.level = raw.level as VaultLevel;
  if (typeof raw.rooms === "number" && raw.rooms >= 2 && raw.rooms <= 4) out.rooms = Math.round(raw.rooms);
  if (typeof raw.minutes === "number" && raw.minutes >= 0 && raw.minutes <= 30) out.minutes = Math.round(raw.minutes);
  if (INTENSITIES.includes(raw.intensity as Intensity)) out.intensity = raw.intensity as Intensity;
  if (Array.isArray(raw.excluded)) out.excluded = raw.excluded.filter((x): x is string => typeof x === "string").slice(0, 30);
  for (const k of ["rhythm", "sound", "calm"] as const) if (typeof raw[k] === "boolean") out[k] = raw[k] as boolean;
  return out;
}

/** 미션 번호(seed)는 남기지 않는다 — 다음엔 새 미션 */
export function saveSettings(s: VaultSettings) {
  const { level, rooms, minutes, intensity, excluded, rhythm, sound, calm } = s;
  write(SETTINGS_KEY, { level, rooms, minutes, intensity, excluded, rhythm, sound, calm });
}

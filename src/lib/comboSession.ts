/**
 * 🥊 콤보 구령 한 판 — 준비 → 라운드(콤보) → 쉬는 시간 → … 을 하나의 시계로 (2026-12-31 · 문서 110)
 *
 *   · 라운드 · 쉬는 시간 · 공 소리는 복싱 타이머(lib/boxingTimer)가 그대로 맡고, 여기서는 「몇 ms 에 무슨 말」만 더한다.
 *   · 라운드마다 부를 것은 lib/comboCall planRound. 같은 씨앗이면 같은 판이라 멈췄다 이어 해도 어긋나지 않는다.
 */
import { phaseAt, type TimerSettings } from "@/lib/boxingTimer";
import { planRound, songOf, type Block, type Combo, type ComboOptions, type Say } from "@/lib/comboCall";

export interface ComboSession {
  o: ComboOptions;
  mine: readonly Combo[];
  s: TimerSettings;
  seed: number;
  len: (v: string) => number;
  /** 라운드마다 한 번만 셈한다 */
  plans: Map<number, Block[]>;
}

export const newSession = (o: ComboOptions, mine: readonly Combo[], s: TimerSettings, len: (v: string) => number, seed: number): ComboSession => ({
  o,
  mine,
  s,
  seed,
  len,
  plans: new Map(),
});

export function planOf(x: ComboSession, round: number): Block[] {
  let p = x.plans.get(round);
  if (!p) {
    p = planRound({ o: x.o, mine: x.mine, round, roundSec: x.s.roundSec, seed: x.seed, len: x.len });
    x.plans.set(round, p);
  }
  return p;
}

/** 시작 전에 무엇을 하는지 부르는 말 */
export function menuVoice(o: ComboOptions): string {
  if (o.menu === "yeonta") return songOf(o.song).voice;
  if (o.menu === "bag") return "mbag";
  if (o.menu === "shadow") return o.shadowStep === "dodge" ? "mdodge" : "mshadow";
  return "mmine";
}

const S = 1000;

/** (from, to] 사이에 할 말 — 때는 판 전체 시계(ms). 시작 순간은 from 을 -1 로 */
export function saysBetween(x: ComboSession, from: number, to: number): Say[] {
  if (to <= from) return [];
  const out: Say[] = [];
  const add = (v: string, at: number) => {
    if (at > from && at <= to && x.len(v) > 0) out.push({ v, at });
  };
  const { s } = x;
  const prep = s.prepSec * S;
  const round = s.roundSec * S;
  const rest = s.restSec * S;
  /* 준비 — 무엇을 할지 부르고 「준비!」 (마지막 3초는 삐 소리 자리) */
  if (from < prep && s.prepSec >= 5) {
    const m = menuVoice(x.o);
    add(m, 300);
    add("ready", Math.max(300 + x.len(m) * S + 250, prep - 4400));
  }
  const cycle = round + rest;
  const first = Math.max(0, Math.floor((from - prep - round) / cycle));
  const n = s.rounds > 0 ? s.rounds : Number.MAX_SAFE_INTEGER;
  for (let r = first + 1; r <= n; r++) {
    const start = prep + (r - 1) * cycle;
    if (start > to) break;
    if (to > start && from < start + round) for (const b of planOf(x, r)) for (const q of b.says) add(q.v, start + q.at);
    if (r < n) {
      /* 쉬는 시간 — 공 세 번이 끝나고 숨 고르기 · 6초 전에 다음 라운드 */
      const e = start + round;
      const call = r + 1 === s.rounds ? "lastround" : "letsgo";
      if (s.restSec >= 20) {
        add("breathe", e + 2300);
        add("water", e + 2300 + x.len("breathe") * S + 500);
      }
      add(call, e + rest - 5600);
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** 지금 라운드의 묶음들과 라운드 안 시각 — 라운드가 아니면 null */
export function roundAt(x: ComboSession, elapsedMs: number): { round: number; t: number; blocks: Block[] } | null {
  const p = phaseAt(x.s, elapsedMs);
  if (p.kind !== "round") return null;
  return { round: p.round, t: Math.max(0, elapsedMs) - p.startMs, blocks: planOf(x, p.round) };
}

// ── 이 기기에 남기는 것 ─────────────────────────────────────

export interface ComboLog {
  /** 날짜 YYYY-MM-DD */
  d: string;
  /** 무엇을 — '샌드백 기본' */
  n: string;
  /** 라운드 · 콤보(연타는 바퀴) · 주먹 */
  r: number;
  c: number;
  p: number;
}
export const LOG_MAX = 60;

export function normalizeLog(v: unknown): ComboLog[] {
  if (!Array.isArray(v)) return [];
  const num = (q: unknown) => (typeof q === "number" && Number.isFinite(q) && q >= 0 ? Math.floor(q) : 0);
  return v
    .filter((q): q is Record<string, unknown> => !!q && typeof q === "object" && /^\d{4}-\d{2}-\d{2}$/.test(String((q as { d?: unknown }).d)))
    .map((q) => ({ d: String(q.d), n: String(q.n ?? "").slice(0, 30), r: num(q.r), c: num(q.c), p: num(q.p) }))
    .slice(-LOG_MAX);
}

const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const todayKey = (now = new Date()): string => day(now);

/** 월요일부터 오늘까지 */
export function weekSum(log: readonly ComboLog[], now = new Date()): { times: number; punches: number } {
  const m = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const from = day(m);
  const to = day(now);
  const w = log.filter((x) => x.d >= from && x.d <= to);
  return { times: w.length, punches: w.reduce((a, x) => a + x.p, 0) };
}

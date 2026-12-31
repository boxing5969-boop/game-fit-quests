/**
 * 🎙 콤보 구령 목소리 — 받아서 풀고, 정한 때에 튼다 (2026-12-31 · 문서 110)
 *
 *   · 파일 하나(mp3)에 모든 말이 들어 있다. 표 = data/coachCalls.ts, 만드는 법 = scripts/make-coach-calls.py.
 *   · 콤보 구령을 여는 사람만 받는다(약 1MB). 푼 목소리는 21MB쯤이라, 화면을 닫고 1분 반이 지나면 내려놓는다.
 *   · 때는 기기의 소리 시계로 미리 잡는다 — 화면이 잠깐 버벅여도 박자가 밀리지 않는다.
 *   · 공 소리와 같은 길(loudBell — 압축 · 키우기)로 나가서 샌드백 소리 위로 들린다. 목소리는 늘 하나 — 새 말이 시작하면 앞말은 줄어든다.
 */
import { COACH_CALLS, COACH_FILE } from "@/data/coachCalls";
import { loudOut } from "@/lib/loudBell";

const TAKES: Map<string, string[]> = new Map();
for (const k of Object.keys(COACH_CALLS)) {
  const n = k.slice(0, k.lastIndexOf("."));
  const l = TAKES.get(n);
  if (l) l.push(k);
  else TAKES.set(n, [k]);
}

/** 말 길이(초) — 여러 벌이면 긴 쪽. 없는 말이면 0 */
export function coachLen(name: string): number {
  let m = 0;
  for (const k of TAKES.get(name) ?? []) m = Math.max(m, COACH_CALLS[k][1] - COACH_CALLS[k][2]);
  return m;
}

let buf: AudioBuffer | null = null;
/** 기기마다 mp3 를 푸는 시작 자리가 조금 다르다 — 파일 맨 앞 표시음으로 잰 어긋난 만큼(초) */
let shift = 0;
let wait: Promise<boolean> | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;

const MARK = 0.03;
/** 앞 0.11초에서 가장 큰 자리 = 표시음 */
export function markShift(d: Float32Array, sampleRate: number): number {
  let k = 0;
  let x = 0;
  const n = Math.min(d.length, Math.floor(sampleRate * 0.11));
  for (let i = 0; i < n; i++) {
    const v = Math.abs(d[i]);
    if (v > x) {
      x = v;
      k = i;
    }
  }
  const s = k / sampleRate - MARK;
  return x > 0.1 && Math.abs(s) <= 0.08 ? s : 0;
}

async function decode(b: ArrayBuffer): Promise<AudioBuffer> {
  const OAC: typeof OfflineAudioContext | undefined =
    window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!OAC) throw new Error("no audio");
  let c: OfflineAudioContext;
  try {
    c = new OAC(1, 1, 32000);
  } catch {
    c = new OAC(1, 1, 44100); /* 옛 사파리 */
  }
  return await new Promise<AudioBuffer>((ok, no) => {
    /* 옛 사파리는 약속(Promise)을 돌려주지 않는다 */
    const p = c.decodeAudioData(b, ok, no) as Promise<AudioBuffer> | undefined;
    if (p && typeof p.then === "function") p.then(ok, no);
  });
}

/** 목소리 받기 — 여러 번 불러도 한 번만 받는다. 못 받으면 false(다음에 부르면 다시 받는다) */
export function loadCoach(): Promise<boolean> {
  clearTimeout(idle);
  if (buf) return Promise.resolve(true);
  wait ??= (async () => {
    try {
      const r = await fetch(COACH_FILE);
      if (!r.ok) throw new Error(String(r.status));
      const b = await decode(await r.arrayBuffer());
      shift = markShift(b.getChannelData(0), b.sampleRate);
      buf = b;
      return true;
    } catch {
      wait = null;
      return false;
    }
  })();
  return wait;
}
export const coachReady = (): boolean => !!buf;

/** 콤보 구령 화면을 닫을 때 — 1분 반 안에 다시 열면 그대로 쓰고, 지나면 내려놓는다(다시 열면 담아 둔 파일에서 푼다) */
export function restCoach(): void {
  clearTimeout(idle);
  idle = setTimeout(() => {
    buf = null;
    wait = null;
  }, 90_000);
}

interface Live {
  s: AudioBufferSourceNode;
  g: GainNode;
  from: number;
  to: number;
}
let live: Live[] = [];
const lastTake: Record<string, string> = {};

/** 여러 벌 가운데 방금 쓴 것은 피한다 */
export function pickTake(name: string, rnd: () => number = Math.random): string | null {
  const l = TAKES.get(name);
  if (!l) return null;
  const m = l.length > 1 ? l.filter((k) => k !== lastTake[name]) : l;
  const k = m[Math.floor(rnd() * m.length)] ?? l[0];
  lastTake[name] = k;
  return k;
}

/** 소리 시계(초) — 소리를 못 여는 기기면 null */
export function coachNow(): number | null {
  return loudOut()?.c.currentTime ?? null;
}
/** 소리가 스피커(블루투스 이어폰)에서 나오기까지 걸리는 때(초) — 화면 글자를 그만큼 늦춘다 */
export function coachLag(): number {
  const c = loudOut()?.c as (AudioContext & { outputLatency?: number }) | undefined;
  const v = c?.outputLatency;
  return typeof v === "number" && Number.isFinite(v) ? Math.min(0.35, Math.max(0, v)) : 0;
}

/** 말 하나를 소리 시계 when(초)에 — 지났으면 지금 */
export function sayAt(name: string, when: number, gain = 0.95): boolean {
  const o = loudOut();
  const k = buf && o ? pickTake(name) : null;
  if (!buf || !o || !k) return false;
  const { c, out } = o;
  const [a, d, on] = COACH_CALLS[k];
  const t = Math.max(c.currentTime + 0.005, when);
  const dur = d - on;
  try {
    const s = c.createBufferSource();
    const g = c.createGain();
    s.buffer = buf;
    g.gain.value = gain;
    s.connect(g).connect(out);
    /* 앞말이 아직 남아 있으면 0.03초 만에 줄인다 */
    for (const x of live) {
      if (x.to > t && x.from < t) {
        x.g.gain.setValueAtTime(gain, t);
        x.g.gain.linearRampToValueAtTime(0, t + 0.03);
      }
    }
    s.start(t, Math.max(0, a + shift + on), dur);
    const me: Live = { s, g, from: t, to: t + dur };
    live.push(me);
    s.onended = () => {
      live = live.filter((x) => x !== me);
    };
    return true;
  } catch {
    return false;
  }
}

/** 지금 나오는 말 · 잡아 둔 말 모두 그치기 (멈춤 · 건너뛰기 · 닫기) */
export function hushCoach(): void {
  for (const x of live) {
    try {
      x.s.onended = null;
      x.s.stop();
    } catch {
      /* 아직 시작 전이거나 이미 끝남 */
    }
  }
  live = [];
}

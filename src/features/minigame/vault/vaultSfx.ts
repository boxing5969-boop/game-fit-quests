/**
 * 🔐 금고 탈출 효과음 — 복싱 트레이닝 소리 엔진(audio)에 없는 소리만 여기서 합성한다.
 *   경보(삐뽀) · 자물쇠 철컥 · 바퀴 딸깍 · 금고 숫자판 · 힌트 딩동 · 금고 문 끼익 · 열쇠 반짝.
 * 벨 · 환호 · 팡파르 · 배경음악은 audio(공용)를 그대로 쓴다. 켜고 끄기는 둘을 함께(setVaultSound).
 * 브라우저는 첫 터치 뒤에만 소리를 낸다 — 모든 소리는 단추를 누른 뒤에 처음 난다.
 */
import { audio } from "../lib/audio";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let enabled = true;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.9;
      master.connect(ctx.destination);
    } catch {
      ctx = null;
      return null;
    }
  }
  if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
  return ctx;
}

type Wave = OscillatorType;
function tone(freq: number, start: number, dur: number, opts: { type?: Wave; gain?: number; to?: number } = {}) {
  const c = getCtx();
  if (!c || !master || !enabled) return;
  const t0 = c.currentTime + start;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = opts.type ?? "sine";
  o.frequency.setValueAtTime(freq, t0);
  if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, t0 + dur);
  const peak = opts.gain ?? 0.3;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + Math.min(0.02, dur / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function noise(start: number, dur: number, opts: { gain?: number; lowpass?: number } = {}) {
  const c = getCtx();
  if (!c || !master || !enabled) return;
  const t0 = c.currentTime + start;
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = opts.lowpass ?? 1200;
  const g = c.createGain();
  g.gain.value = opts.gain ?? 0.4;
  src.connect(f).connect(g).connect(master);
  src.start(t0);
}

export const vaultSfx = {
  /** 바퀴 한 칸 · 화살표 · 색 단추 */
  tick() {
    tone(1500, 0, 0.03, { type: "square", gain: 0.08 });
  },
  /** 금고 숫자판 */
  key() {
    tone(880, 0, 0.07, { type: "triangle", gain: 0.18 });
  },
  /** 경보 — 삐뽀삐뽀 (1.2초) */
  siren() {
    for (let i = 0; i < 4; i++) {
      tone(i % 2 === 0 ? 880 : 660, i * 0.3, 0.28, { type: "triangle", gain: 0.32 });
    }
    noise(0, 0.12, { gain: 0.25, lowpass: 600 });
  },
  /** 자물쇠 철컥 */
  clunk() {
    noise(0, 0.08, { gain: 0.5, lowpass: 2400 });
    tone(140, 0, 0.22, { type: "sine", gain: 0.5, to: 60 });
    tone(2200, 0.05, 0.05, { type: "square", gain: 0.06 });
  },
  /** 열쇠 카드 반짝 — 도 미 솔 도 */
  sparkle() {
    [1046.5, 1318.5, 1568, 2093].forEach((f, i) => tone(f, 0.12 + i * 0.08, 0.22, { type: "sine", gain: 0.18 }));
  },
  /** 힌트 열림 — 딩동 */
  ding() {
    tone(1318.5, 0, 0.5, { type: "sine", gain: 0.25 });
    tone(1046.5, 0.18, 0.6, { type: "sine", gain: 0.22 });
  },
  /** 금고 문 끼익 */
  creak() {
    tone(90, 0, 1.0, { type: "sawtooth", gain: 0.08, to: 140 });
    noise(0.05, 0.6, { gain: 0.12, lowpass: 500 });
  },
  /** 3 · 2 · 1 */
  count(last = false) {
    tone(last ? 1320 : 880, 0, last ? 0.35 : 0.12, { type: "triangle", gain: 0.3 });
  },
  /** 리듬 세기 한 번 */
  beat() {
    tone(1000, 0, 0.05, { type: "square", gain: 0.1 });
  },
};

export function setVaultSound(on: boolean) {
  enabled = on;
  audio.setEnabled(on);
}
export const vaultSoundOn = () => enabled;
/** 첫 터치 때 한 번 — 소리 길을 열고 공용 음원을 받아 둔다 */
export function unlockVaultSound() {
  getCtx();
  audio.preload();
}

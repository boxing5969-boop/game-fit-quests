/**
 * 🔔 체육관 TV 입장음 (2026-12-06 대표님 「다음단계도가자」 · 캐릭터 업그레이드 2단계)
 *   파일 없이 기기에서 Web Audio 로 만드는 2초 안쪽 소리 6가지 — 링 벨 · 원투 펀치 · 관중 함성 · 드럼 롤 · 에어혼 · 챔피언 팡파르.
 *   모두 여기서 새로 만든 소리다(남의 음원 · 녹음 아님). 꾸미기 「입장음」 칸(customization.sound)이 고르고,
 *   TV(LiveBoardPage)는 그 지점 TV 소리를 켰을 때(branch_display_settings.sound_enabled) 입장 화면과 함께 울린다.
 *   브라우저는 사람이 화면을 한 번 눌러야 소리를 연다 — 누른 순간에 unlockEntranceSound() 를 부른다.
 */

export const ENTRANCE_SOUND_KEYS = [
  "sound_bell",
  "sound_combo",
  "sound_crowd",
  "sound_drum",
  "sound_horn",
  "sound_fanfare",
] as const;
export type EntranceSoundKey = (typeof ENTRANCE_SOUND_KEYS)[number];
export const DEFAULT_ENTRANCE_SOUND: EntranceSoundKey = "sound_bell";

/** 모르는 값 · 비어 있음 → 기본 링 벨 */
export function entranceSoundOf(key: unknown): EntranceSoundKey {
  return typeof key === "string" && (ENTRANCE_SOUND_KEYS as readonly string[]).includes(key)
    ? (key as EntranceSoundKey)
    : DEFAULT_ENTRANCE_SOUND;
}

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;

function build(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (ctx) return ctx;
  const AC: typeof AudioContext | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  try {
    const c = new AC();
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 6;
    comp.ratio.value = 8;
    comp.attack.value = 0.002;
    comp.release.value = 0.25;
    const g = c.createGain();
    g.gain.value = 0.9;
    g.connect(comp).connect(c.destination);
    ctx = c;
    out = g;
    return c;
  } catch {
    ctx = null;
    out = null;
    return null;
  }
}

/** 화면을 누른 순간에 부른다. 돌아가면 true */
export function unlockEntranceSound(): boolean {
  const c = build();
  if (!c) return false;
  if (c.state !== "running") void c.resume().catch(() => undefined);
  try {
    // 아주 짧은 무음 — 사파리가 오디오를 확실히 연다
    const b = c.createBuffer(1, 1, c.sampleRate);
    const s = c.createBufferSource();
    s.buffer = b;
    s.connect(c.destination);
    s.start();
  } catch {
    /* 지원하지 않는 기기 */
  }
  return c.state === "running";
}

/** 지금 소리를 낼 수 있나 (TV 「한 번 눌러 소리 켜기」 안내에 쓴다) */
export function entranceSoundReady(): boolean {
  return !!ctx && ctx.state === "running";
}

/** 사람 손 없이 열어 보기 — 키오스크 · 소리 허용 기기면 바로 돌아간다 */
export async function tryResumeEntranceSound(): Promise<boolean> {
  const c = build();
  if (!c) return false;
  try {
    if (c.state !== "running") await c.resume();
  } catch {
    /* 허락 전 */
  }
  return c.state === "running";
}

function noise(c: AudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === c.sampleRate) return noiseBuf;
  const len = Math.floor(c.sampleRate * 2);
  const b = c.createBuffer(1, len, c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  noiseBuf = b;
  return b;
}

/** 소리 크기 곡선 — 빠르게 올라가 지수로 줄어든다 */
function env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

function tone(c: AudioContext, dest: AudioNode, type: OscillatorType, freq: number, t: number, peak: number, attack: number, decay: number, detune = 0) {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (detune) o.detune.setValueAtTime(detune, t);
  const g = c.createGain();
  env(g, t, peak, attack, decay);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + attack + decay + 0.05);
  return o;
}

function noiseHit(c: AudioContext, dest: AudioNode, t: number, peak: number, decay: number, filter: BiquadFilterType, freq: number, q = 1) {
  const s = c.createBufferSource();
  s.buffer = noise(c);
  const f = c.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(freq, t);
  f.Q.setValueAtTime(q, t);
  const g = c.createGain();
  env(g, t, peak, 0.004, decay);
  s.connect(f).connect(g).connect(dest);
  s.start(t, Math.random() * 1.5);
  s.stop(t + decay + 0.06);
}

/** 링 벨 땡땡땡 — 금속 공의 어긋난 배음 4개 */
function bell(c: AudioContext, d: AudioNode, t0: number) {
  const f0 = 820;
  const partials: [number, number][] = [[1, 0.42], [2.76, 0.22], [5.4, 0.12], [8.93, 0.06]];
  for (let i = 0; i < 3; i++) {
    const t = t0 + i * 0.3;
    for (const [m, a] of partials) tone(c, d, "sine", f0 * m, t, a, 0.003, i === 2 ? 1.3 : 0.55);
  }
}

/** 원투 펀치 — 낮은 쿵 + 짝 소리 셋(원 · 투 · 훅) */
function combo(c: AudioContext, d: AudioNode, t0: number) {
  [0, 0.17, 0.44].forEach((dt, i) => {
    const t = t0 + dt;
    const o = c.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(170, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.13);
    const g = c.createGain();
    env(g, t, i === 2 ? 0.95 : 0.75, 0.003, 0.16);
    o.connect(g).connect(d);
    o.start(t);
    o.stop(t + 0.22);
    noiseHit(c, d, t, i === 2 ? 0.55 : 0.4, 0.07, "highpass", 1800, 0.7);
  });
}

/** 관중 함성 — 두 대역의 잡음이 부풀었다 가라앉는다 */
function crowd(c: AudioContext, d: AudioNode, t0: number) {
  const dur = 1.9;
  for (const [freq, q, peak] of [[900, 0.7, 0.55], [2300, 1.1, 0.3]] as const) {
    const s = c.createBufferSource();
    s.buffer = noise(c);
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(freq, t0);
    f.Q.setValueAtTime(q, t0);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.45);
    g.gain.setValueAtTime(peak, t0 + 0.9);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    // 여러 사람 목소리처럼 살짝 출렁이게
    const lfo = c.createOscillator();
    lfo.frequency.setValueAtTime(5.5, t0);
    const lg = c.createGain();
    lg.gain.setValueAtTime(peak * 0.25, t0);
    lfo.connect(lg).connect(g.gain);
    s.connect(f).connect(g).connect(d);
    s.start(t0);
    lfo.start(t0);
    s.stop(t0 + dur + 0.05);
    lfo.stop(t0 + dur + 0.05);
  }
}

/** 드럼 롤 → 쿵 + 심벌 */
function drum(c: AudioContext, d: AudioNode, t0: number) {
  const n = 20;
  for (let i = 0; i < n; i++) {
    noiseHit(c, d, t0 + i * 0.045, 0.12 + (0.45 * i) / n, 0.05, "bandpass", 1900, 0.9);
  }
  const t = t0 + n * 0.045 + 0.02;
  const o = c.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(120, t);
  o.frequency.exponentialRampToValueAtTime(55, t + 0.25);
  const g = c.createGain();
  env(g, t, 0.9, 0.003, 0.3);
  o.connect(g).connect(d);
  o.start(t);
  o.stop(t + 0.35);
  noiseHit(c, d, t, 0.42, 1.1, "highpass", 5200, 0.5);
}

/** 에어혼 빠앙 빠앙 — 톱니파 화음 */
function horn(c: AudioContext, d: AudioNode, t0: number) {
  const f = c.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.setValueAtTime(2600, t0);
  f.connect(d);
  [0, 0.55].forEach((dt, i) => {
    const t = t0 + dt;
    const len = i === 0 ? 0.42 : 0.75;
    for (const [freq, det] of [[233, -6], [294, 4], [349, -3], [466, 7]] as const) {
      const o = c.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(freq * 0.94, t);
      o.frequency.exponentialRampToValueAtTime(freq, t + 0.06);
      o.detune.setValueAtTime(det, t);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.13, t + 0.03);
      g.gain.setValueAtTime(0.13, t + len - 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(f);
      o.start(t);
      o.stop(t + len + 0.05);
    }
  });
}

/** 챔피언 팡파르 빰빰빰 빠암 — 금관 느낌(톱니파 두 개 + 필터) */
function fanfare(c: AudioContext, d: AudioNode, t0: number) {
  const notes: [number[], number, number][] = [
    [[392], 0, 0.13],
    [[392], 0.16, 0.13],
    [[392], 0.32, 0.13],
    [[523.25, 659.25, 783.99], 0.5, 1.0],
  ];
  for (const [freqs, dt, len] of notes) {
    const t = t0 + dt;
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(2600, t + 0.06);
    f.frequency.exponentialRampToValueAtTime(1500, t + len);
    f.connect(d);
    for (const freq of freqs) {
      for (const det of [-7, 7]) {
        const o = c.createOscillator();
        o.type = "sawtooth";
        o.frequency.setValueAtTime(freq, t);
        o.detune.setValueAtTime(det, t);
        const g = c.createGain();
        const peak = 0.12 / freqs.length;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(peak, t + 0.025);
        g.gain.setValueAtTime(peak, t + len * 0.7);
        g.gain.exponentialRampToValueAtTime(0.0001, t + len);
        o.connect(g).connect(f);
        o.start(t);
        o.stop(t + len + 0.05);
      }
    }
  }
}

const PLAYERS: Record<EntranceSoundKey, (c: AudioContext, d: AudioNode, t0: number) => void> = {
  sound_bell: bell,
  sound_combo: combo,
  sound_crowd: crowd,
  sound_drum: drum,
  sound_horn: horn,
  sound_fanfare: fanfare,
};

/**
 * 울리기 — 바로 울렸으면 true. 소리가 막혀 있으면 false(TV 는 「한 번 눌러 소리 켜기」 안내).
 * 막혀 있을 때는 열리는 대로 울리되 1.5초가 넘으면 버린다 — 늦게 열린 TV 가 지난 입장음을 몰아 울리지 않게.
 */
export function playEntranceSound(key: unknown): boolean {
  const c = build();
  const dest = out;
  if (!c || !dest) return false;
  const k = entranceSoundOf(key);
  const go = () => {
    try {
      PLAYERS[k](c, dest, c.currentTime + 0.03);
    } catch {
      /* 그 기기에서 못 내는 소리 */
    }
  };
  if (c.state === "running") {
    go();
    return true;
  }
  const asked = Date.now();
  void c
    .resume()
    .then(() => {
      if (c.state === "running" && Date.now() - asked < 1500) go();
    })
    .catch(() => undefined);
  return false;
}

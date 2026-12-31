/**
 * ⏱ 라운드 시계 — 복싱 타이머와 콤보 구령이 같이 쓴다 (2026-12-31 BoxingTimerSheet 의 Runner 에서 옮김 · 문서 110)
 *   · 시계로 세서 화면을 껐다 켜도 맞다 · 공/딱딱이/삐 소리는 여기서 울린다 · 화면 꺼짐 막기 · 멈춤 · 처음부터 · 건너뛰기
 *   · onTick(t) = 달리는 동안 틱마다(공 소리 뒤) · onJump(t) = 멈춤 · 계속 · 처음부터 · 건너뛰기로 시각이 바뀐 때(여기부터 다시)
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { buzz, keepScreenOn } from "@/features/myboxer-visualization/mindAudio";
import { loudBeep, loudBell, loudClapper, resumeLoud, unlockLoud } from "@/lib/loudBell";
import { cuesToPlay, nextPhaseStart, phaseAt, totalMs, type Cue, type TimerPhase, type TimerSettings } from "@/lib/boxingTimer";

function playCue(c: Cue): void {
  if (c.kind === "roundStart") {
    loudBell(1);
    buzz(500);
  } else if (c.kind === "roundEnd") {
    loudBell(3);
    buzz([300, 120, 300, 120, 300]);
  } else if (c.kind === "finish") {
    loudBell(3, true);
    buzz([400, 150, 400, 150, 600]);
  } else if (c.kind === "warn") {
    loudClapper();
    buzz([90, 70, 90, 70, 90]);
  } else {
    loudBeep();
    buzz(120);
  }
}

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

export interface RoundClock {
  /** 시작부터 지난 시간(ms) */
  elapsed: number;
  running: boolean;
  phase: TimerPhase;
  done: boolean;
  toggle: () => void;
  restart: () => void;
  skip: () => void;
}

export function useRoundClock(
  s: TimerSettings,
  {
    tickMs = 100,
    onTick,
    onJump,
    onDone,
  }: {
    tickMs?: number;
    onTick?: (t: number) => void;
    onJump?: (t: number) => void;
    /** 마지막 라운드가 끝났을 때 한 번 */
    onDone?: () => void;
  } = {},
): RoundClock {
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(true);
  const accRef = useRef(0);
  const startRef = useRef(now());
  const lastRef = useRef(-1);
  const cb = useRef({ onTick, onJump, onDone });
  cb.current = { onTick, onJump, onDone };

  const read = useCallback(() => accRef.current + (running ? now() - startRef.current : 0), [running]);

  const fire = useCallback(
    (to: number) => {
      const cues = cuesToPlay(s, lastRef.current, to);
      lastRef.current = to;
      cues.forEach(playCue);
    },
    [s],
  );

  // 시계 — 틱마다
  useEffect(() => {
    if (!running) return;
    const tick = () => {
      const t = read();
      fire(t);
      cb.current.onTick?.(t);
      setElapsed(t);
      const total = totalMs(s);
      if (total != null && t >= total) {
        accRef.current = total;
        setRunning(false);
      }
    };
    tick();
    const iv = window.setInterval(tick, tickMs);
    return () => window.clearInterval(iv);
  }, [running, read, fire, s, tickMs]);

  // 화면 꺼짐 막기 · 다른 앱에 다녀오면 소리 다시 깨우기
  useEffect(() => {
    void keepScreenOn(true);
    const onVis = () => {
      if (document.visibilityState === "visible") {
        resumeLoud();
        void keepScreenOn(true);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      void keepScreenOn(false);
    };
  }, []);

  const phase = phaseAt(s, elapsed);
  const done = phase.kind === "done";
  useEffect(() => {
    if (done) cb.current.onDone?.();
  }, [done]);

  const toggle = () => {
    unlockLoud();
    if (done) return;
    if (running) {
      accRef.current = read();
      setRunning(false);
      cb.current.onJump?.(accRef.current);
    } else {
      cb.current.onJump?.(accRef.current);
      startRef.current = now();
      setRunning(true);
    }
  };
  const restart = () => {
    unlockLoud();
    accRef.current = 0;
    lastRef.current = -1;
    startRef.current = now();
    cb.current.onJump?.(0);
    setElapsed(0);
    setRunning(true);
  };
  const skip = () => {
    unlockLoud();
    if (done) return;
    const to = nextPhaseStart(s, read());
    accRef.current = to;
    startRef.current = now();
    // 건너뛴 구간의 신호는 울리지 않고, 새 구간의 시작 신호만
    lastRef.current = to - 1;
    cb.current.onJump?.(to);
    fire(to);
    setElapsed(to);
  };

  return { elapsed, running, phase, done, toggle, restart, skip };
}

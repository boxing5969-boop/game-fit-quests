/**
 * 🥊 콤보 구령 — 달리는 화면 (2026-12-31 · 문서 110)
 *   휴대폰을 세워 두고 멀리서 보는 화면이다 → 콤보 글자가 주인공(칸에 들어가는 가장 큰 크기), 부르는 대로 한 글자씩 진해지고 주먹이 닿을 때 한 번 튄다.
 *   라운드 · 쉬는 시간 · 공 소리는 복싱 타이머와 같은 시계(useRoundClock). 말은 소리 시계로 조금 앞서 잡아 둔다(lib/coachVoice).
 *   휴대폰을 눕히면(높이 500px 아래) 글자는 왼쪽 가득, 시계와 단추는 오른쪽 한 줄로.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { hushCoach, coachLag, coachLen, coachNow, coachReady, loadCoach, sayAt } from "@/lib/coachVoice";
import { blockAt, comboLine, litAt, nameOf, songOf, tallyAt, type Block, type Combo, type ComboOptions } from "@/lib/comboCall";
import { newSession, planOf, roundAt, saysBetween, todayKey, type ComboLog } from "@/lib/comboSession";
import { fitWords } from "@/lib/comboFit";
import { ROUNDS_MAX, WARN_AT_SEC, clockText, phaseLabel, type TimerSettings } from "@/lib/boxingTimer";
import { HAND_CLS } from "./comboHand";
import ComboWords from "./ComboWords";
import RoundControls from "./RoundControls";
import { useRoundClock } from "./useRoundClock";

/** 말을 미리 잡아 두는 폭(ms) — 화면이 가려져 있으면 틱이 1초에 한 번으로 느려진다 */
const AHEAD = 700;
const AHEAD_HIDDEN = 2200;
/** 이만큼 지난 말은 부르지 않는다 */
const STALE = 250;
/** 주먹이 닿을 때 글자가 튀는 동안 */
const POP = 150;

/** 눕힌 휴대폰 — 글자 칸은 왼쪽 가득 */
const LEFT = "[@media(max-height:500px)]:col-start-1 [@media(max-height:500px)]:row-span-2 [@media(max-height:500px)]:row-start-1";

/** 칸 크기를 재서 글자를 가장 크게 */
function useBox() {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setBox((b) => (b.w === el.clientWidth && b.h === el.clientHeight ? b : { w: el.clientWidth, h: el.clientHeight }));
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, box] as const;
}

const BigWords = ({ b, t, wait, paused }: { b: Block; t: number; /** 번호만 부르는 바퀴 — 첫 동작 전까지 번호를 띄운다 */ wait?: string; paused?: boolean }) => {
  const [ref, box] = useBox();
  const dash = b.kind === "dash";
  const lit = litAt(b, t);
  /** 글자 하나로 띄우는 것 — 우리 구령(어이!) · 번호 */
  const one = b.title ?? (b.quiet && b.lap?.g === 0 && lit < 0 ? wait : undefined);
  const texts = useMemo(() => (one ? [one] : b.words.map((w) => w.t)), [b, one]);
  const fit = useMemo(() => fitWords(texts, box.w, box.h, 400), [texts, box]);
  return (
    <div ref={ref} className="flex min-h-0 w-full flex-1 flex-col items-center justify-center overflow-hidden" aria-hidden>
      {fit.rows.map((row, r) => (
        <div
          key={`${b.at}-${one ?? ""}-${r}`} /* 묶음이 바뀌면 새 글자로 — 앞 묶음의 진하기가 남아 번지지 않게 */
          className="flex justify-center font-black leading-none"
          style={{ fontSize: fit.size, height: fit.size * 1.16, alignItems: "center", columnGap: fit.size * 0.32 }} /* 글씨예외 — 세워 둔 휴대폰을 멀리서 보는 콤보 글자 */
        >
          {row.map((i) => {
            const on = dash || (one ? t >= b.at : i <= lit);
            const hit = one ? b.hits.some((h) => t >= h && t < h + POP) : t >= b.hits[i] && t < b.hits[i] + POP;
            return (
              <span
                key={i}
                className={cn(
                  "whitespace-nowrap transition-[transform,opacity] duration-100",
                  one || b.plain ? "text-foreground" : HAND_CLS[b.words[i].hand],
                  on || (paused && !b.quiet) ? "opacity-100" : b.quiet && !one ? "opacity-0" : "opacity-20",
                  hit && !paused && "scale-110",
                )}
              >
                {texts[i]}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
};

/** 글자 위 한 줄 — 몇 번째인지 · 어떻게 치는지 */
function topLine(b: Block): string {
  if (b.kind === "dash") return "대시! 쉬지 않고 빠르게";
  if (b.lap) return b.quiet ? `${b.lap.n}바퀴 · 외운 대로 쳐요` : `${b.lap.n}바퀴 · 같이 쳐요`;
  if (b.says.some((q) => q.v === "again")) return "한 번 더!";
  if (b.together) return b.rep?.n === 1 && b.rep.of ? "새 콤보 · 천천히 같이 쳐요" : "같이 쳐요";
  return b.rep?.of ? `${b.rep.n} / ${b.rep.of}번` : "듣고 바로 쳐요";
}

const ComboCallRunner = ({ o, mine, s, seed, onEdit, onSave, onLog }: { o: ComboOptions; mine: readonly Combo[]; s: TimerSettings; seed: number; onEdit: () => void; onSave: () => void; onLog: (x: ComboLog) => void }) => {
  const [focus, setFocus] = useState(false);
  const [interrupted, setInterrupted] = useState(false);
  const [restartAsk, setRestartAsk] = useState<{ resume: boolean } | null>(null);
  const [x] = useState(() => newSession(o, mine, s, coachLen, seed));
  const [voice, setVoice] = useState<"wait" | "ok" | "fail">(coachReady() ? "ok" : "wait");
  const voiceRequest = useRef(0);
  const voiceTimer = useRef<number | undefined>(undefined);
  const load = useCallback(() => {
    const request = ++voiceRequest.current;
    window.clearTimeout(voiceTimer.current);
    setVoice(coachReady() ? "ok" : "wait");
    voiceTimer.current = window.setTimeout(() => { if (request === voiceRequest.current) setVoice("fail"); }, 8000);
    void loadCoach().then((ok) => {
      if (request !== voiceRequest.current) return;
      window.clearTimeout(voiceTimer.current);
      setVoice(ok ? "ok" : "fail");
    });
  }, []);
  useEffect(() => {
    load();
    return () => { voiceRequest.current += 1; window.clearTimeout(voiceTimer.current); };
  }, [load]);

  /** 어디까지 말을 잡아 두었나 · 어디까지 세었나 · 소리가 귀에 닿기까지 */
  const said = useRef(-1);
  const seen = useRef(0);
  const lag = useRef(0);
  const sum = useRef({ combos: 0, punches: 0, rounds: 0 });

  const onTick = (t: number) => {
    // 말 — 앞으로 0.7초 안에 할 것을 소리 시계에 잡아 둔다
    const to = t + (document.visibilityState === "hidden" ? AHEAD_HIDDEN : AHEAD);
    const at = coachNow();
    if (at != null) {
      for (const q of saysBetween(x, said.current, to)) if (q.at >= t - STALE) sayAt(q.v, at + (q.at - t) / 1000);
      lag.current = coachLag() * 1000;
    }
    said.current = Math.max(said.current, to);
    // 부른 것 세기 — 건너뛴 자리는 세지 않는다
    const a = roundAt(x, seen.current);
    const b = roundAt(x, t);
    if (b && t - seen.current < 3000) {
      const now = tallyAt(b.blocks, b.t);
      const was = a && a.round === b.round ? tallyAt(b.blocks, a.t) : { combos: 0, punches: 0 };
      sum.current.combos += now.combos - was.combos;
      sum.current.punches += now.punches - was.punches;
    }
    if (a && (!b || b.round !== a.round) && t - seen.current < 3000) sum.current.rounds += 1;
    seen.current = t;
  };
  const onJump = (t: number) => {
    hushCoach();
    said.current = t - 1;
    seen.current = t;
    if (t === 0) flush();
  };

  // 기록 — 끝났을 때 · 처음부터 다시 할 때 · 나갈 때 한 번씩(콤보 다섯 번부터)
  const logRef = useRef(onLog);
  logRef.current = onLog;
  const flush = useCallback(() => {
    const { combos, punches, rounds } = sum.current;
    sum.current = { combos: 0, punches: 0, rounds: 0 };
    if (combos >= 5 || punches >= 20) logRef.current({ d: todayKey(), n: comboLine(o), r: rounds, c: combos, p: punches });
  }, [o]);
  const [end, setEnd] = useState<{ combos: number; punches: number } | null>(null);
  const clock = useRoundClock(s, {
    tickMs: 50,
    onTick,
    onJump,
    onDone: () => {
      setEnd({ combos: sum.current.combos, punches: sum.current.punches });
      flush();
    },
  });
  useEffect(
    () => () => {
      hushCoach();
      flush();
    },
    [flush],
  );

  const { phase, running, done } = clock;
  const clockRef = useRef(clock);
  clockRef.current = clock;
  // 웹의 잠금/백그라운드 음성을 보장할 수 없으므로, 놓친 구령이 쌓이지 않게 멈춘다.
  useEffect(() => {
    const pauseAway = () => {
      const c = clockRef.current;
      if (c.running && !c.done) {
        // visibilitychange와 pagehide가 같은 프레임에 와도 한 번만 멈춘다.
        clockRef.current = { ...c, running: false };
        c.toggle();
        setInterrupted(true);
      }
    };
    const onVisibility = () => { if (document.visibilityState === "hidden") pauseAway(); };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", pauseAway);
    return () => { document.removeEventListener("visibilitychange", onVisibility); window.removeEventListener("pagehide", pauseAway); };
  }, []);
  const toggle = () => { setInterrupted(false); clock.toggle(); };
  const pauseText = interrupted ? "다른 화면을 열어 잠깐 멈췄어요" : "잠깐 쉬어요 · 화면을 누르면 계속";
  // 블루투스 이어폰은 소리가 늦게 나온다 → 글자도 그만큼 늦춘다
  const r = roundAt(x, Math.max(0, clock.elapsed - (running ? lag.current : 0)));
  const round = phase.kind === "round" ? r ?? { round: phase.round, t: 0, blocks: planOf(x, phase.round) } : null;
  let b: Block | null = null;
  if (round) {
    const i = blockAt(round.blocks, round.t);
    b = i >= 0 ? round.blocks[i] : round.blocks.find((q) => q.at > round.t) ?? null;
  }

  const last10 = phase.kind === "round" && phase.remainingMs <= WARN_AT_SEC * 1000;
  const tone = phase.kind === "rest" ? "text-amber-600" : last10 ? "text-destructive" : phase.kind === "prep" ? "text-muted-foreground" : "text-foreground";
  const bar = phase.kind === "rest" ? "bg-amber-500" : last10 ? "bg-destructive" : "bg-primary";
  const progress = phase.lengthMs > 0 ? 1 - phase.remainingMs / phase.lengthMs : 1;
  const doneRounds = done ? s.rounds : phase.kind === "prep" ? 0 : phase.round - 1;
  const song = o.menu === "yeonta" ? songOf(o.song) : null;
  const upNext = phase.kind === "prep" || phase.kind === "rest" ? planOf(x, phase.round)[0] : null;
  const nextCombo = round && b && !song && o.order === "each" ? round.blocks.find((q) => q.at > b!.at && q.moves.join("") !== b!.moves.join("")) : null;
  const tapLabel = running ? "운동 화면 눌러 멈추기" : "운동 화면 눌러 계속하기";

  if (done) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-5 text-center">
          <p className="text-display text-foreground">수고했어요!</p>
          <p className="mt-2 text-body text-muted-foreground">
            {comboLine(o)} · {s.rounds}라운드
          </p>
          {end && end.punches > 0 && (
            <div className="mt-6 grid w-full max-w-sm grid-cols-2 gap-2">
              {(
                [
                  [song ? "바퀴" : "콤보", end.combos],
                  ["주먹", end.punches],
                ] as const
              ).map(([label, n]) => (
                <div key={label} className="rounded-2xl border border-border bg-card py-4">
                  <p className="number-font text-display text-foreground">{n.toLocaleString()}</p>
                  <p className="text-label text-muted-foreground">부른 {label}</p>
                </div>
              ))}
            </div>
          )}
          <p className="mt-4 text-label text-muted-foreground">코치가 안내한 횟수예요. 실제 타격 수를 측정하지 않아요.</p>
          <button type="button" onClick={onSave} className="mt-3 min-h-[44px] rounded-full border border-border px-5 text-label font-bold text-foreground">이 설정을 내 루틴에 저장</button>
        </div>
        <div className="grid grid-cols-2 gap-2 px-5 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-2">
          <button type="button" onClick={onEdit} className="h-14 rounded-2xl border border-border bg-card text-body font-bold text-foreground active:scale-[0.99]">
            콤보 바꾸기
          </button>
          <button
            type="button"
            onClick={() => {
              setEnd(null);
              clock.restart();
            }}
            className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-primary text-body font-bold text-primary-foreground active:scale-[0.99]"
          >
            <RotateCcw className="h-5 w-5" /> 다시 하기
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] [@media(max-height:500px)]:grid-cols-[minmax(0,1fr)_200px] [@media(max-height:500px)]:grid-rows-[minmax(0,1fr)_auto]">
      <div className="px-5 [@media(max-height:500px)]:col-start-2 [@media(max-height:500px)]:pl-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className={cn("text-heading", tone)} aria-live="polite">
            {phaseLabel(phase, s)}
          </p>
          <button type="button" aria-pressed={focus} onClick={() => setFocus((v) => !v)} className="min-h-[44px] rounded-full border border-border bg-card px-3 text-label font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">{focus ? "전체 보기" : "집중 보기"}</button>
          {round && (
            <p className={cn("number-font text-display font-black leading-none tabular-nums", tone, !running && "opacity-50")} role="timer" aria-label={`남은 시간 ${clockText(phase.remainingMs)}`}>
              {clockText(phase.remainingMs)}
            </p>
          )}
        </div>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-foreground/10">
          <div className={cn("h-full rounded-full transition-[width] duration-100", bar)} style={{ width: `${Math.min(100, progress * 100)}%` }} />
        </div>
        {!focus && s.rounds > 1 && s.rounds <= ROUNDS_MAX && (
          <div className="mt-2 flex flex-wrap gap-1.5" aria-label={`${s.rounds}라운드 중 ${doneRounds}라운드 끝`}>
            {Array.from({ length: s.rounds }, (_, i) => (
              <span
                key={i}
                className={cn("h-2.5 w-2.5 rounded-full", i < doneRounds ? "bg-foreground" : phase.kind === "round" && phase.round === i + 1 ? "bg-primary ring-2 ring-primary/30" : "bg-foreground/15")}
              />
            ))}
          </div>
        )}
        {voice !== "ok" && (
          <div className="mt-3 flex items-center gap-2 rounded-2xl border border-border bg-secondary px-4 py-2" role="status">
            <p className="min-w-0 flex-1 text-label text-foreground">{voice === "wait" ? "목소리 연결 중이에요. 먼저 글자를 보고 쳐 주세요." : "목소리를 받지 못했어요. 글자를 보고 쳐 주세요."}</p>
            {voice === "fail" && <button type="button" onClick={load} className="h-10 shrink-0 rounded-full bg-card px-4 text-label font-bold text-foreground active:scale-95">
              다시 받기
            </button>}
          </div>
        )}
      </div>

      {round && b ? (
        <div className={cn("relative mx-3 my-2 flex min-h-0 min-w-0 flex-col rounded-2xl border border-border bg-card px-4 py-3", LEFT)}>
          <button type="button" onClick={toggle} disabled={!!restartAsk} aria-label={tapLabel} className="absolute inset-0 z-10 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" />
          <p className={cn("text-center text-heading", b.kind === "dash" ? "text-destructive" : "text-muted-foreground")}>{running ? topLine(b) : pauseText}</p>
          <BigWords b={b} t={round.t} wait={song?.name} paused={!running} />
          {!focus && <p className="min-h-[28px] text-center text-body text-muted-foreground">
            {b.title ? (
              <ComboWords moves={b.moves} className="font-bold" />
            ) : song && b.lap && !b.quiet ? (
              song.groups.map((g, i) => (
                <span key={i} className={cn("whitespace-nowrap px-1.5", i === b.lap?.g ? "font-bold text-foreground" : "opacity-60")}>
                  {nameOf(g.moves)}
                </span>
              ))
            ) : null}
          </p>}
          {!focus && nextCombo && <p className="mt-1 truncate text-center text-label text-muted-foreground">다음 콤보 · {nameOf(nextCombo.moves)}</p>}
          <p className="mt-2 text-center text-label text-muted-foreground">{running ? "화면을 누르면 잠깐 멈춰요" : "준비되면 화면을 눌러 주세요"}</p>
        </div>
      ) : (
        <div className={cn("relative mx-3 my-2 flex min-h-0 min-w-0 flex-col items-center justify-center rounded-2xl border border-border bg-card px-5 text-center", LEFT)}>
          <button type="button" onClick={toggle} disabled={!!restartAsk} aria-label={tapLabel} className="absolute inset-0 z-10 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" />
          <p className={cn("number-font font-black leading-none tabular-nums", tone, !running && "opacity-50")} style={{ fontSize: "min(34vw, 26vh)" }} /* 글씨예외 — 멀리서도 보이는 큰 시계 */ role="timer" aria-label={`남은 시간 ${clockText(phase.remainingMs)}`}>
            {phase.kind === "prep" ? Math.ceil(phase.remainingMs / 1000) : clockText(phase.remainingMs)}
          </p>
          {running ? (
            <>
              <p className="mt-4 text-label text-muted-foreground">{phase.kind === "prep" ? "첫 콤보" : `다음 · ${s.rounds > 0 && phase.round === s.rounds ? "마지막 라운드" : `${phase.round}라운드`}`}</p>
              {!focus && upNext && !(song && o.guide === "number") && (
                <p className="mt-1 text-title">
                  <ComboWords moves={upNext.moves} plain={upNext.plain} />
                </p>
              )}
              {!focus && phase.kind === "prep" && !upNext?.plain && (
                <p className="mt-5 text-label [@media(max-height:500px)]:mt-2 text-muted-foreground">
                  <span className="font-bold text-primary">앞손</span> · <span className="font-bold text-red-600">뒷손</span> · <span className="font-bold text-foreground">피하기와 발</span>
                </p>
              )}
            </>
          ) : (
            <p className="mt-4 text-body font-bold text-muted-foreground">{pauseText}</p>
          )}
          {running && <p className="mt-3 text-label text-muted-foreground">화면을 누르면 잠깐 멈춰요</p>}
        </div>
      )}

      <div className="px-5 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-2 [@media(max-height:500px)]:col-start-2 [@media(max-height:500px)]:pl-0">
        {restartAsk ? <div role="group" aria-label="처음부터 다시 시작 확인" className="rounded-2xl border border-border bg-card p-3">
          <p className="mb-2 text-center text-label font-bold text-foreground">처음부터 다시 할까요?</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => { const resume = restartAsk.resume; setRestartAsk(null); if (resume) toggle(); }} className="min-h-[44px] rounded-xl bg-secondary px-2 text-label font-bold text-foreground">돌아가기</button>
            <button type="button" onClick={() => { setRestartAsk(null); setInterrupted(false); clock.restart(); }} className="min-h-[44px] rounded-xl bg-foreground px-2 text-label font-bold text-background">처음부터 다시</button>
          </div>
        </div> : <RoundControls labels clock={{ ...clock, toggle, restart: () => { setRestartAsk({ resume: running }); if (running) clock.toggle(); } }} />}
      </div>
    </div>
  );
};

export default ComboCallRunner;

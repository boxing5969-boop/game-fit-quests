/**
 * 🥊 복싱 타이머 — 회원님 자율 운동용 라운드 타이머 (2026-11-22 대표님 「회원님들 자율운동할때 사용할수있는 타이머 · 소리는 최대한 크게」)
 *
 *   · 여는 곳: 훈련 탭 「오늘 할 것」 「복싱 타이머」 줄(BoxingTimerEntry) · 전체 메뉴 훈련 도구 › 복싱 타이머 · 기능 검색 — 주소 `/missions?timer=1`
 *   · 고르기 화면: 자주 쓰는 틀 4개 · 라운드 시간 · 쉬는 시간 · 라운드 수(무제한) · 준비 · 10초 전 딱딱이 · 소리 시험 → 「시작」
 *     고른 값은 이 기기에 기억(`153timer:settings`).
 *   · 달리는 화면: 아주 큰 남은 시간 · 지금 구간(준비 · n라운드 · 마지막 라운드 · 쉬는 시간) · 라운드 점 · 멈춤/계속 · 처음부터 · 건너뛰기
 *     라운드 마지막 10초는 빨간 숫자 · 쉬는 시간은 주황.
 *   · 소리는 lib/loudBell(압축 + 키우기 — 최대한 크게) · 진동(안드로이드) · 화면 꺼짐 막기 · 시계로 세서 화면을 껐다 켜도 맞음(useRoundClock).
 *   · 「콤보 구령」 칸 (2026-12-31 · 문서 110) — 라운드 동안 코치 목소리가 콤보를 부른다. 화면은 ComboCallPanel(여는 사람만 받는다). 주소 `?timer=combo`
 *   흰 바탕 · 글씨 6단계 이름만(큰 시계 숫자만 예외).
 */
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Bell, Play, RotateCcw, Volume2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import { loudBell, releaseLoud, unlockLoud } from "@/lib/loudBell";
import {
  DEFAULT_TIMER,
  PREP_CHOICES,
  REST_MAX,
  REST_MIN,
  REST_STEP,
  ROUNDS_MAX,
  ROUND_MAX,
  ROUND_MIN,
  ROUND_STEP,
  TIMER_PRESETS,
  WARN_AT_SEC,
  clockText,
  durationText,
  normalizeTimer,
  phaseLabel,
  presetOf,
  roundsText,
  settingsLine,
  type TimerSettings,
} from "@/lib/boxingTimer";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { isManagerRole } from "@/lib/rankLabels";
import { isStaffProfile } from "@/lib/staffDisplay";
import { SPARRING_CAMERA_ON, seqLabel } from "@/lib/sparringVideo";
import { SPARVID_KEY, endMatch, type MatchStarted } from "@/services/sparringVideoService";
import SparringRecorderPanel, { COACH_MATCH_MAX_MIN } from "@/components/sparring/SparringRecorderPanel";
import { lazyWithRetry } from "@/lib/lazyWithRetry";
import RoundControls from "./RoundControls";
import TimerStepper from "./TimerStepper";
import { useRoundClock } from "./useRoundClock";

const ComboCallPanel = lazyWithRetry(() => import("./ComboCallPanel"));

/** 타이머 화면의 칸 — 타이머 · 콤보 구령 · 스파링 기록(코치) */
export type TimerMode = "timer" | "combo" | "spar";

const STORE_KEY = "153timer:settings";

function loadSettings(): TimerSettings {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    return raw ? normalizeTimer(JSON.parse(raw)) : DEFAULT_TIMER;
  } catch {
    return DEFAULT_TIMER;
  }
}
function saveSettings(s: TimerSettings): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(s));
  } catch {
    /* 저장 못 하는 기기 */
  }
}

// ─────────────────────────────────────────────────────────────
// 고르기 화면
// ─────────────────────────────────────────────────────────────

const Setup = ({ s, set, onStart }: { s: TimerSettings; set: (s: TimerSettings) => void; onStart: () => void }) => {
  const active = presetOf(s);
  const patch = (p: Partial<TimerSettings>) => set(normalizeTimer({ ...s, ...p }));
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-4">
        <div className="grid grid-cols-2 gap-2">
          {TIMER_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => patch(p.s)}
              aria-pressed={active === p.id}
              className={cn(
                "rounded-2xl border px-3 py-3 text-left transition-all active:scale-[0.98]",
                active === p.id ? "border-primary bg-primary/10" : "border-border bg-card",
              )}
            >
              <p className="text-body font-bold text-foreground">{p.name}</p>
              <p className="text-label text-muted-foreground">{p.sub}</p>
            </button>
          ))}
        </div>

        <div className="space-y-2">
          <TimerStepper
            label="라운드 시간"
            value={durationText(s.roundSec)}
            onMinus={() => patch({ roundSec: s.roundSec - ROUND_STEP })}
            onPlus={() => patch({ roundSec: s.roundSec + ROUND_STEP })}
            minusOff={s.roundSec <= ROUND_MIN}
            plusOff={s.roundSec >= ROUND_MAX}
          />
          <TimerStepper
            label="쉬는 시간"
            value={durationText(s.restSec)}
            onMinus={() => patch({ restSec: s.restSec - REST_STEP })}
            onPlus={() => patch({ restSec: s.restSec + REST_STEP })}
            minusOff={s.restSec <= REST_MIN}
            plusOff={s.restSec >= REST_MAX}
          />
          <TimerStepper
            label="라운드 수"
            value={roundsText(s.rounds)}
            onMinus={() => patch({ rounds: s.rounds <= 0 ? ROUNDS_MAX : s.rounds - 1 })}
            onPlus={() => patch({ rounds: s.rounds <= 0 ? 1 : s.rounds >= ROUNDS_MAX ? 0 : s.rounds + 1 })}
            minusOff={s.rounds === 1}
            plusOff={s.rounds === 0}
          />
        </div>

        <div className="rounded-2xl border border-border bg-card px-4 py-3">
          <p className="mb-2 text-body font-bold text-foreground">시작 전 준비</p>
          <div className="grid grid-cols-3 gap-2">
            {PREP_CHOICES.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => patch({ prepSec: sec })}
                aria-pressed={s.prepSec === sec}
                className={cn(
                  "h-11 rounded-xl text-body font-bold transition-all active:scale-95",
                  s.prepSec === sec ? "bg-foreground text-background" : "bg-secondary text-foreground",
                )}
              >
                {sec === 0 ? "바로" : `${sec}초`}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => patch({ warn10: !s.warn10 })}
          aria-pressed={s.warn10}
          className="flex w-full items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-left"
        >
          <span>
            <span className="block text-body font-bold text-foreground">라운드 {WARN_AT_SEC}초 전 「딱딱」</span>
            <span className="block text-label text-muted-foreground">끝나기 전에 마지막 힘을 내요</span>
          </span>
          <span
            className={cn(
              "relative h-7 w-12 shrink-0 rounded-full transition-colors",
              s.warn10 ? "bg-primary" : "bg-muted",
            )}
          >
            <span
              className={cn(
                "absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all",
                s.warn10 ? "left-[1.375rem]" : "left-0.5",
              )}
            />
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            unlockLoud();
            loudBell(1);
          }}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-border bg-card text-body font-bold text-foreground transition-all active:scale-[0.99]"
        >
          <Volume2 className="h-5 w-5" /> 소리 시험 「땡」
        </button>

        <p className="text-label text-muted-foreground">
          휴대폰 볼륨을 끝까지 올리고 화면을 켜 둔 채로 써 주세요. 무음 모드여도 울려요 · 듣던 음악은 잠깐 멈출 수 있어요.
        </p>
      </div>

      <div className="border-t border-border bg-background px-5 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-3">
        <p className="mb-2 text-center text-label text-muted-foreground">{settingsLine(s)}</p>
        <button
          type="button"
          onClick={onStart}
          className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-heading text-primary-foreground transition-all active:scale-[0.99]"
        >
          <Play className="h-5 w-5 fill-current" /> 시작
        </button>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
// 달리는 화면
// ─────────────────────────────────────────────────────────────

const Runner = ({
  s,
  onEdit,
  onDone,
  banner,
}: {
  s: TimerSettings;
  onEdit: () => void;
  /** 마지막 라운드가 끝났을 때 한 번 (스파링 기록 — 경기 끝) */
  onDone?: () => void;
  /** 맨 위 띠 (스파링 기록 — 경기 번호 · 두 사람 · 끝/취소) */
  banner?: ReactNode;
}) => {
  const clock = useRoundClock(s, { onDone });
  const { running, phase, done, restart } = clock;

  const last10 = phase.kind === "round" && phase.remainingMs <= WARN_AT_SEC * 1000;
  const tone =
    phase.kind === "rest"
      ? "text-amber-600"
      : last10
        ? "text-destructive"
        : phase.kind === "prep"
          ? "text-muted-foreground"
          : "text-foreground";
  const bar = phase.kind === "rest" ? "bg-amber-500" : last10 ? "bg-destructive" : "bg-primary";
  const progress = phase.lengthMs > 0 ? 1 - phase.remainingMs / phase.lengthMs : 1;
  const next =
    phase.kind === "prep"
      ? `곧 1라운드 · ${durationText(s.roundSec)}`
      : phase.kind === "round"
        ? s.rounds > 0 && phase.round >= s.rounds
          ? "이번 라운드가 마지막이에요"
          : `다음 · 쉬는 시간 ${durationText(s.restSec)}`
        : phase.kind === "rest"
          ? `다음 · ${s.rounds > 0 && phase.round === s.rounds ? "마지막 라운드" : `${phase.round}라운드`}`
          : "";
  const doneRounds = phase.kind === "round" ? phase.round - 1 : phase.kind === "rest" ? phase.round - 1 : done ? s.rounds : 0;
  const dots = s.rounds > 0 ? s.rounds : 0;
  const totalMin = done ? Math.round((s.rounds * s.roundSec) / 60) : 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {banner}
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-5">
        <p className={cn("text-title", done ? "text-primary" : tone)} aria-live="polite">
          {phaseLabel(phase, s)}
        </p>
        {!done ? (
          <>
            <p
              className={cn("number-font my-2 font-black leading-none tabular-nums", tone, !running && "opacity-50")}
              style={{ fontSize: "min(30vw, 34vh)" }} /* 글씨예외 — 멀리서도 보이는 큰 시계 */
              role="timer"
              aria-label={`남은 시간 ${clockText(phase.remainingMs)}`}
            >
              {clockText(phase.remainingMs)}
            </p>
            <div className="h-3 w-full max-w-md overflow-hidden rounded-full bg-foreground/10">
              <div className={cn("h-full rounded-full transition-[width] duration-100", bar)} style={{ width: `${Math.min(100, progress * 100)}%` }} />
            </div>
            <p className="mt-3 text-body font-bold text-muted-foreground">{running ? next : "멈춤 — ▶ 를 누르면 이어서"}</p>
          </>
        ) : (
          <div className="my-6 text-center">
            <p className="text-display text-foreground">수고했어요!</p>
            <p className="mt-2 text-body text-muted-foreground">
              {s.rounds}라운드 · 운동 {totalMin}분 다 했어요
            </p>
          </div>
        )}
        {dots > 0 && dots <= ROUNDS_MAX && (
          <div className="mt-5 flex max-w-md flex-wrap justify-center gap-1.5" aria-label={`${s.rounds}라운드 중 ${doneRounds}라운드 끝`}>
            {Array.from({ length: dots }, (_, i) => {
              const cur = phase.kind === "round" && phase.round === i + 1;
              return (
                <span
                  key={i}
                  className={cn(
                    "h-3 w-3 rounded-full",
                    i < doneRounds ? "bg-foreground" : cur ? "bg-primary ring-2 ring-primary/30" : "bg-foreground/15",
                  )}
                />
              );
            })}
          </div>
        )}
        {s.rounds === 0 && phase.kind !== "prep" && (
          <p className="mt-4 text-label text-muted-foreground">무제한 · {Math.max(0, doneRounds)}라운드 끝</p>
        )}
      </div>

      <div className="px-5 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-2">
        {done ? (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onEdit}
              className="h-14 rounded-2xl border border-border bg-card text-body font-bold text-foreground active:scale-[0.99]"
            >
              설정 바꾸기
            </button>
            <button
              type="button"
              onClick={restart}
              className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-primary text-body font-bold text-primary-foreground active:scale-[0.99]"
            >
              <RotateCcw className="h-5 w-5" /> 다시 하기
            </button>
          </div>
        ) : (
          <RoundControls clock={clock} />
        )}
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────

const Body = ({ onClose, startMode }: { onClose: () => void; startMode: TimerMode }) => {
  const [s, setS] = useState<TimerSettings>(() => loadSettings());
  const [runKey, setRunKey] = useState<number | null>(null);
  // 🥊 스파링 기록 (2026-11-25 스파링 영상 1차) — 코치 · 지점장만 칸이 보인다(권한은 서버가 다시 본다)
  const { role, profile } = useAuth();
  const isStaff = isManagerRole(role) || (!!profile && isStaffProfile(profile));
  // 노트북 · 카메라가 준비될 때까지 칸을 숨긴다 (2026-11-26 대표님 「노트북 카메라 등등 준비되면 시작하자」 · SPARRING_CAMERA_ON)
  const sparOn = SPARRING_CAMERA_ON && isStaff;
  const [mode, setMode] = useState<TimerMode>(startMode === "spar" && !sparOn ? "timer" : startMode);
  // 알림으로 바로 열면 역할을 읽기 전일 수 있다 — 코치로 확인되면 그때 스파링 칸으로
  useEffect(() => {
    if (startMode === "spar" && sparOn) setMode("spar");
  }, [startMode, sparOn]);
  const [match, setMatch] = useState<MatchStarted | null>(null);
  // 🎙 콤보 구령 — 고른 것은 ComboCallPanel 이 들고, 여기서는 제목 밑 한 줄만 받는다
  const isCombo = mode === "combo" && !match;
  const [comboLine, setComboLine] = useState("");
  const qc = useQueryClient();
  const set = (v: TimerSettings) => {
    setS(v);
    saveSettings(v);
  };
  // 경기 중에 타이머를 닫으면(X · 뒤로가기 · Esc) 그 경기를 「끝」으로 기록한다 — 안 그러면 경기가 촬영 중으로 남아
  //   회원 셀프 촬영이 막히고 「● 촬영 중」 띠가 계속 보였다 (2026-12-03 검수 · 서버 자동 닫기는 회원 셀프 경기만 닫음)
  const matchRef = useRef<MatchStarted | null>(null);
  matchRef.current = match;
  const close = useCallback(() => {
    releaseLoud();
    const m = matchRef.current;
    if (m) {
      matchRef.current = null;
      void endMatch(m.id, false)
        .then(() => toast.success(`${seqLabel(m.seq)} 경기를 끝으로 기록했어요`))
        .catch(() => undefined)
        .finally(() => void qc.invalidateQueries({ queryKey: SPARVID_KEY }));
    }
    onClose();
  }, [onClose, qc]);
  useModalDismiss(true, close, { back: true });
  useEffect(() => () => releaseLoud(), []);

  const start = () => {
    unlockLoud();
    setRunKey(Date.now());
  };
  const line = useMemo(() => settingsLine(match ? { ...s, rounds: 0 } : s), [s, match]);

  // 경기 끝 · 취소 → 기록하고 다음 두 사람 고르기로
  const finishMatch = useCallback(
    async (cancel: boolean) => {
      const m = match;
      if (!m) return;
      setMatch(null);
      setRunKey(null);
      try {
        await endMatch(m.id, cancel);
        toast.success(cancel ? `${seqLabel(m.seq)} 경기를 취소했어요` : `${seqLabel(m.seq)} 경기 끝 · 다음 두 명을 골라 주세요`);
      } catch (e) {
        toast.error((e as Error).message);
      }
      void qc.invalidateQueries({ queryKey: SPARVID_KEY });
    },
    [match, qc],
  );

  // 코치 기록은 라운드 없이 「경기 끝」까지(2026-12-03) — 깜빡해도 30분이 지나면 끝으로 기록한다
  useEffect(() => {
    if (!match) return;
    const t = window.setTimeout(() => {
      toast.message(`${COACH_MATCH_MAX_MIN}분이 지나 경기를 끝으로 기록했어요`);
      void finishMatch(false);
    }, COACH_MATCH_MAX_MIN * 60_000);
    return () => window.clearTimeout(t);
  }, [match, finishMatch]);

  const sparBanner = match ? (
    <div className="mx-5 mb-2 flex items-center gap-2 rounded-2xl border border-border bg-card px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-body font-bold text-foreground">
          {seqLabel(match.seq)} {match.b_name ? `${match.a_name} vs ${match.b_name}` : `${match.a_name} · 미트`}
        </p>
        <p className={cn("truncate text-micro", match.film_ok ? "text-emerald-700" : "text-muted-foreground")}>
          {match.film_ok ? "🎥 촬영 중" : "촬영 안 함"} · {match.match_code}
        </p>
      </div>
      <button
        type="button"
        onClick={() => void finishMatch(true)}
        className="h-9 shrink-0 rounded-full bg-secondary px-3 text-micro font-bold text-foreground active:scale-95"
      >
        취소
      </button>
      <button
        type="button"
        onClick={() => void finishMatch(false)}
        className="h-9 shrink-0 rounded-full bg-foreground px-3 text-micro font-bold text-background active:scale-95"
      >
        경기 끝
      </button>
    </div>
  ) : null;

  return (
    <div role="dialog" aria-modal="true" aria-label={isCombo ? "콤보 구령" : "복싱 타이머"} className="fixed inset-0 z-[115] flex flex-col bg-background">
      <div className="flex items-center gap-2 px-4 pb-2 pt-[calc(env(safe-area-inset-top)+12px)]">
        <Bell className="h-5 w-5 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-heading text-foreground">{mode === "spar" ? "스파링 기록" : isCombo ? "콤보 구령" : "복싱 타이머"}</p>
          {runKey != null && <p className="truncate text-label text-muted-foreground">{isCombo ? comboLine : line}</p>}
        </div>
        {runKey != null && !match && (
          <button
            type="button"
            onClick={() => setRunKey(null)}
            className="h-10 rounded-full bg-secondary px-4 text-label font-bold text-foreground active:scale-95"
          >
            {isCombo ? "운동 끝내기" : "설정"}
          </button>
        )}
        <button
          type="button"
          onClick={close}
          aria-label="타이머 닫기"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary text-foreground active:scale-95"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      {runKey == null && (
        <div className={cn("mx-5 mb-3 grid gap-1 rounded-full bg-secondary p-1", sparOn ? "grid-cols-3" : "grid-cols-2")} role="tablist" aria-label="타이머 고르기">
          {(
            [
              ["timer", "타이머"],
              ["combo", "콤보 구령"],
              ...(sparOn ? [["spar", "스파링 기록"] as const] : []),
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={mode === k}
              onClick={() => setMode(k)}
              className={cn(
                "h-9 rounded-full text-label font-bold transition-all",
                mode === k ? "bg-card text-foreground shadow-elev-1" : "text-muted-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {isCombo ? (
        <Suspense fallback={<div className="flex-1" aria-busy="true" />}>
          <ComboCallPanel runKey={runKey} onStart={start} onEdit={() => setRunKey(null)} onLine={setComboLine} />
        </Suspense>
      ) : runKey != null ? (
        <Runner
          key={runKey}
          s={match ? { ...s, rounds: 0 } : s}
          onEdit={() => setRunKey(null)}
          onDone={match ? () => void finishMatch(false) : undefined}
          banner={sparBanner}
        />
      ) : mode === "spar" && sparOn ? (
        <SparringRecorderPanel
          onStartMatch={(m) => {
            setMatch(m);
            start();
          }}
        />
      ) : (
        <Setup s={s} set={set} onStart={start} />
      )}
    </div>
  );
};

const BoxingTimerSheet = ({
  open,
  onClose,
  startMode = "timer",
}: {
  open: boolean;
  onClose: () => void;
  /** "combo" = 콤보 구령 칸 · "spar" = 코치 스파링 기록 칸으로 열기 (밤 11시 「오늘의 스파링」 알림 `/missions?timer=spar`) */
  startMode?: TimerMode;
}) => {
  if (!open || typeof document === "undefined") return null;
  return createPortal(<Body onClose={onClose} startMode={startMode} />, document.body);
};

export default BoxingTimerSheet;

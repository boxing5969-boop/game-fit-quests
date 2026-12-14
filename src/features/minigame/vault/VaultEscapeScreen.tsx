/**
 * 🔐 153 금고 탈출 — 키즈 체력훈련 방탈출 (2026-12-14 대표님 「금고 비밀번호를 맞추는 게임 · 체력훈련할 때 ·
 * 틀리면 체력훈련 · 힌트를 주고 · 아이들이 방탈출 게임 하는 느낌으로」).
 *
 * 코치님이 태블릿(또는 TV에 연결한 폰)을 아이들에게 보여 주고, 아이들이 외친 답을 코치님이 넣는다.
 * 틀리면 경보 → 다 같이 벌칙 운동(리듬 세기) → 힌트 한 단계 → 다시 도전. 혼자 폰으로 해도 된다.
 * 진행은 vaultEngine(순수 함수) · 문제는 vaultPuzzles · 운동은 vaultExercises · 기록은 이 기기(vaultStore).
 */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type Dispatch, type ReactNode } from "react";
import {
  Check,
  Dices,
  Droplets,
  Ellipsis,
  Eye,
  Lightbulb,
  Maximize,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  Siren,
  SkipForward,
  Star,
  Timer,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import Icon3D from "../components/Icon3D";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import { audio } from "../lib/audio";
import {
  clockText,
  currentLock,
  inMission,
  isFinalRoom,
  MINUTE_OPTIONS,
  remainingMs,
  starsOf,
  vaultReducer,
  initialVaultState,
  type VaultAction,
  type VaultSettings,
  type VaultState,
} from "./vaultEngine";
import {
  amountText,
  exerciseById,
  exerciseTotals,
  INTENSITY_KO,
  STRIKE_MUL,
  VAULT_EXERCISES,
  WATER_BREAK_SEC,
  type Intensity,
} from "./vaultExercises";
import {
  DEFAULT_ROOMS,
  isMissionSeed,
  LEAGUE_KO,
  LEVEL_AGE,
  LEVEL_KO,
  newMissionSeed,
  type VaultLevel,
} from "./vaultPuzzles";
import { HintList, KeyBag, LockClue, LockInput } from "./VaultLocks";
import { ALARM, Confetti, GOLD, Gwichamon, KeyCardView, MINT, Padlock, VAULT_KEYFRAMES, VaultDoor } from "./VaultArt";
import { setVaultSound, unlockVaultSound, vaultSfx } from "./vaultSfx";
import { bestMs, loadHistory, loadSettings, saveRecord, saveSettings, type VaultRecord } from "./vaultStore";

// overflow-x-clip: hidden 이면 세로가 auto 로 바뀌어 이 칸이 스크롤 상자가 되고 머리줄(시계 · ⋯) · 「미션 시작!」의 sticky 가 풀린다 (2026-12-15 검수)
const PAGE = "vault-app relative min-h-[100dvh] w-full overflow-x-clip bg-[#F4F6F8] text-slate-900";
const CARD = "rounded-3xl bg-white shadow-sm ring-1 ring-slate-200";
const PRIMARY =
  "flex items-center justify-center gap-2 rounded-2xl bg-[#16C79A] font-black text-white shadow-lg shadow-emerald-200 transition-transform active:scale-[0.98] disabled:opacity-40";
const SECONDARY =
  "flex items-center justify-center gap-2 rounded-2xl bg-white font-bold text-slate-700 ring-1 ring-slate-300 transition-transform active:scale-[0.98]";
const H1 = "text-[clamp(28px,4.4vw,56px)] font-black leading-tight tracking-tight";
const BODY = "text-[clamp(16px,2vw,22px)] font-semibold leading-relaxed text-slate-600";

export default function VaultEscapeScreen({ onExit, seed }: { onExit: () => void; seed?: number }) {
  const [s, dispatch] = useReducer(vaultReducer, undefined, () =>
    initialVaultState({ ...loadSettings(), ...(isMissionSeed(seed) ? { seed } : {}) }),
  );
  const [history, setHistory] = useState<VaultRecord[]>(loadHistory);
  const [menuOpen, setMenuOpen] = useState(false);
  const savedFor = useRef<string | null>(null);
  const lock = currentLock(s);

  // 🔊 소리 켜기/끄기 · 첫 터치에 소리 길 열기
  // 공용 소리(복싱 트레이닝과 같이 씀)의 원래 켜짐 — 금고를 나가면 되돌린다 (2026-12-15 검수)
  const audioWasOn = useRef(audio.isEnabled());
  useEffect(() => setVaultSound(s.settings.sound), [s.settings.sound]);
  useEffect(() => {
    const unlock = () => {
      unlockVaultSound();
      window.removeEventListener("pointerdown", unlock);
    };
    window.addEventListener("pointerdown", unlock);
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);
  useEffect(
    () => () => {
      audio.stopBgm();
      audio.stopLobby();
      audio.setEnabled(audioWasOn.current);
      // 코치님 메뉴 「전체 화면」을 켠 채 나가면 앱 전체가 전체 화면으로 남는다 — 나갈 때 푼다 (2026-12-15 검수)
      if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined);
    },
    [],
  );

  // ⏱ 시계 — 미션 중에만 0.25초마다
  const ticking = inMission(s) && !s.paused;
  useEffect(() => {
    if (!ticking) return;
    const id = window.setInterval(() => dispatch({ type: "tick", now: Date.now() }), 250);
    return () => window.clearInterval(id);
  }, [ticking]);

  // 🚨 경보는 1.7초 뒤 벌칙 운동으로
  useEffect(() => {
    if (s.phase !== "alarm") return;
    const id = window.setTimeout(() => dispatch({ type: "alarmDone" }), 1700);
    return () => window.clearTimeout(id);
  }, [s.phase, s.shake]);

  // 단계가 바뀔 때 소리
  const prevPhase = useRef(s.phase);
  useEffect(() => {
    const prev = prevPhase.current;
    prevPhase.current = s.phase;
    if (prev === s.phase) return;
    // 물 마시기에서 돌아온 것 — 사이렌 · 철컥 · 딩동을 다시 내지 않는다
    if (prev === "water") return;
    if (s.phase === "alarm" || s.phase === "timeup") vaultSfx.siren();
    else if (s.phase === "unlocked") {
      vaultSfx.clunk();
      vaultSfx.sparkle();
    } else if (s.phase === "hint") vaultSfx.ding();
    else if (s.phase === "room-intro" || s.phase === "final-intro") audio.whoosh();
    else if (s.phase === "escaped") {
      vaultSfx.clunk();
      vaultSfx.creak();
      audio.fanfare();
      const id = window.setTimeout(() => audio.cheer(), 900);
      return () => window.clearTimeout(id);
    }
  }, [s.phase]);

  // 🎵 배경음악 — 설정 · 이야기는 로비, 미션은 긴장감(남은 시간이 적을수록 · 운동 중엔 최고)
  const remain = remainingMs(s);
  const bgm: "lobby" | "off" | 1 | 2 | 3 =
    s.phase === "setup" || s.phase === "story"
      ? "lobby"
      : s.phase === "escaped" || s.paused || s.phase === "water"
        ? "off"
        : s.phase === "exercise" || s.phase === "timeup" || remain < 60_000
          ? 3
          : remain < 180_000
            ? 2
            : 1;
  useEffect(() => {
    if (bgm === "lobby") {
      audio.stopBgm();
      audio.startLobby();
    } else if (bgm === "off") {
      audio.stopLobby();
      audio.stopBgm();
    } else {
      audio.stopLobby();
      audio.startBgm(bgm);
    }
  }, [bgm]);

  // 📱 미션 중에는 화면이 꺼지지 않게
  const missionOn = inMission(s);
  useEffect(() => {
    if (!missionOn) return;
    type WL = { release: () => Promise<void> };
    const nav = navigator as unknown as { wakeLock?: { request: (t: "screen") => Promise<WL> } };
    let lockRef: WL | null = null;
    let gone = false;
    const acquire = () => {
      if (gone || !nav.wakeLock || document.visibilityState !== "visible") return;
      nav.wakeLock
        .request("screen")
        .then((l) => {
          if (gone) void l.release().catch(() => undefined);
          else {
            void lockRef?.release().catch(() => undefined);
            lockRef = l;
          }
        })
        .catch(() => undefined);
    };
    acquire();
    // 탭을 바꾸거나 화면을 잠갔다 돌아오면 브라우저가 잠금을 풀어 버린다 — 다시 보일 때 다시 잡는다 (2026-12-15 검수)
    const onVisible = () => {
      if (document.visibilityState === "visible") acquire();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", onVisible);
      void lockRef?.release().catch(() => undefined);
    };
  }, [missionOn]);

  // 🏆 탈출하면 이 기기에 기록 한 번
  useEffect(() => {
    if (s.phase !== "escaped" || !s.mission) return;
    const id = `${s.mission.seed}:${s.elapsedMs}`;
    if (savedFor.current === id) return;
    savedFor.current = id;
    const totals = exerciseTotals(s.done);
    setHistory(
      saveRecord({
        at: Date.now(),
        seed: s.mission.seed,
        level: s.settings.level,
        rooms: s.mission.rooms.length,
        ms: s.elapsedMs,
        wrongs: s.wrongTotal,
        hints: s.hintsTotal,
        extensions: s.extensions,
        revealed: s.revealed,
        skipped: s.skipped,
        stars: starsOf(s),
        reps: totals.filter((t) => t.unit === "reps").reduce((a, t) => a + t.total, 0),
        secs: totals.filter((t) => t.unit === "sec").reduce((a, t) => a + t.total, 0),
      }),
    );
  }, [s]);

  // ⌨️ TV · 태블릿 키보드 — 숫자 · 화살표 · Enter · 지우기
  const submit = useCallback(() => dispatch({ type: "submit", now: Date.now() }), []);
  useEffect(() => {
    if (s.phase !== "solve" || !lock || s.paused) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      // 단추(숫자 바퀴 ▲▼ 등)에 포커스가 있으면 Enter 는 그 단추를 누르는 것 — 리모컨 OK 로 바퀴를 돌리다 바로 제출(오답 · 벌칙)되지 않게 (2026-12-15 검수)
      if (e.key === "Enter" && e.target instanceof Element && e.target.closest("button, a, [role='button']")) return;
      const map: Record<string, string> = { ArrowUp: "U", ArrowDown: "D", ArrowLeft: "L", ArrowRight: "R" };
      if (e.key === "Enter") submit();
      else if (e.key === "Backspace") dispatch({ type: "pop" });
      else if (lock.kind === "final" && /^\d$/.test(e.key)) dispatch({ type: "push", sym: e.key });
      else if (lock.kind === "path" && map[e.key]) {
        e.preventDefault();
        dispatch({ type: "push", sym: map[e.key] });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [s.phase, s.paused, lock, submit]);

  const now = () => Date.now();
  // 코치님 메뉴 — Esc 로 닫고 뒤 페이지 스크롤을 잠근다 (2026-12-15 검수)
  useModalDismiss(menuOpen && inMission(s), () => setMenuOpen(false));
  const best = s.mission ? bestMs(history, s.settings.level, s.mission.rooms.length) : null;

  // ───────────────────────── 화면 ─────────────────────────
  let body: ReactNode = null;
  switch (s.phase) {
    case "setup":
      body = (
        <SetupPanel
          settings={s.settings}
          history={history}
          onChange={(patch) => dispatch({ type: "configure", patch })}
          onStart={() => {
            saveSettings(s.settings);
            vaultSfx.tick();
            dispatch({ type: "begin" });
          }}
          onExit={onExit}
        />
      );
      break;
    case "story":
      body = (
        <StoryPanel
          state={s}
          onStart={() => {
            audio.bell();
            dispatch({ type: "start", now: now() });
          }}
          onBack={() => dispatch({ type: "again", seed: s.settings.seed })}
        />
      );
      break;
    case "escaped":
      body = (
        <ResultPanel
          state={s}
          best={best}
          calm={s.settings.calm}
          onNew={() => {
            dispatch({ type: "again", seed: newMissionSeed() });
            dispatch({ type: "begin" });
          }}
          onSame={() => {
            dispatch({ type: "again", seed: s.settings.seed });
            dispatch({ type: "begin" });
          }}
          onSetup={() => dispatch({ type: "again", seed: newMissionSeed() })}
          onExit={onExit}
        />
      );
      break;
    default:
      body = (
        <MissionView state={s} dispatch={dispatch} onSubmit={submit} onMenu={() => setMenuOpen(true)} />
      );
  }

  return (
    <div className={PAGE}>
      <style>{VAULT_KEYFRAMES}</style>
      {body}
      {menuOpen && inMission(s) && (
        <CoachMenu
          state={s}
          onClose={() => setMenuOpen(false)}
          onPause={() => {
            dispatch(s.paused ? { type: "resume", now: now() } : { type: "pause", now: now() });
            setMenuOpen(false);
          }}
          onWater={() => {
            dispatch({ type: "water", now: now() });
            setMenuOpen(false);
          }}
          onReveal={() => {
            dispatch({ type: "reveal" });
            setMenuOpen(false);
          }}
          onSkip={() => {
            dispatch({ type: "skip", now: now() });
            setMenuOpen(false);
          }}
          onToggleSound={() => {
            const sound = !s.settings.sound;
            dispatch({ type: "prefs", patch: { sound } });
            saveSettings({ ...s.settings, sound });
          }}
          onQuit={onExit}
        />
      )}
      {s.paused && inMission(s) && (
        <Overlay>
          <Pause className="h-16 w-16 text-slate-400" aria-hidden />
          <p className={H1}>잠깐 멈춤</p>
          <p className={BODY}>시계도 멈춰 있어요.</p>
          <button type="button" onClick={() => dispatch({ type: "resume", now: now() })} className={`${PRIMARY} mt-4 h-16 px-10 text-[22px]`}>
            <Play className="h-6 w-6" aria-hidden /> 계속하기
          </button>
        </Overlay>
      )}
    </div>
  );
}

// ───────────────────────── 공용 조각 ─────────────────────────
function Overlay({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-2 bg-white/95 px-6 text-center backdrop-blur-sm">
      {children}
    </div>
  );
}

function Segment<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string; sub?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            onClick={() => {
              vaultSfx.tick();
              onChange(o.value);
            }}
            aria-pressed={on}
            className={`flex min-h-[56px] flex-col items-center justify-center rounded-2xl px-2 py-2 text-[17px] font-black transition-transform active:scale-95 ${
              on ? "bg-slate-900 text-white shadow" : "bg-white text-slate-700 ring-1 ring-slate-300"
            }`}
          >
            {o.label}
            {o.sub && <span className={`text-[12px] font-bold ${on ? "text-white/70" : "text-slate-400"}`}>{o.sub}</span>}
          </button>
        );
      })}
    </div>
  );
}

function Toggle({ on, label, onChange }: { on: boolean; label: string; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="flex min-h-[52px] items-center justify-between gap-3 rounded-2xl bg-white px-4 text-left ring-1 ring-slate-200"
    >
      <span className="text-[16px] font-bold text-slate-700">{label}</span>
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-[#16C79A]" : "bg-slate-300"}`}>
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-6" : "left-1"}`} />
      </span>
    </button>
  );
}

function goFullscreen() {
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
  if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined);
  else if (el.requestFullscreen) void el.requestFullscreen().catch(() => undefined);
  else el.webkitRequestFullscreen?.();
}

// ───────────────────────── 1. 코치님 설정 ─────────────────────────
function SetupPanel({
  settings,
  history,
  onChange,
  onStart,
  onExit,
}: {
  settings: VaultSettings;
  history: VaultRecord[];
  onChange: (p: Partial<VaultSettings>) => void;
  onStart: () => void;
  onExit: () => void;
}) {
  const [seedText, setSeedText] = useState(String(settings.seed));
  const [showHow, setShowHow] = useState(false);
  const best = bestMs(history, settings.level, settings.rooms);
  const excluded = new Set(settings.excluded);
  const toggleEx = (id: string) => {
    const next = new Set(excluded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange({ excluded: [...next] });
  };
  const setLevel = (level: VaultLevel) =>
    onChange({ level, rooms: DEFAULT_ROOMS[level], minutes: level === "sprout" ? 12 : 15 });

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-[calc(env(safe-area-inset-bottom)+2rem)] pt-[calc(env(safe-area-inset-top)+1rem)]">
      <div className="flex items-center justify-between">
        <button type="button" onClick={onExit} className={`${SECONDARY} h-11 px-4 text-[15px]`} aria-label="나가기">
          <X className="h-5 w-5" aria-hidden /> 나가기
        </button>
        <button type="button" onClick={goFullscreen} className={`${SECONDARY} h-11 px-4 text-[15px]`}>
          <Maximize className="h-5 w-5" aria-hidden /> 전체 화면
        </button>
      </div>

      <div className="mt-4 flex flex-col items-center text-center">
        <VaultDoor size={150} />
        <p className="mt-2 text-[15px] font-black tracking-[0.3em] text-[#0E9F7E]">153 KIDS BOXING</p>
        <h1 className={H1}>금고 탈출</h1>
        <p className={BODY}>자물쇠를 풀고 챔피언 트로피를 되찾아요. 틀리면 다 같이 벌칙 운동!</p>
        <button type="button" onClick={() => setShowHow((v) => !v)} className="mt-2 text-[15px] font-bold text-[#0E9F7E] underline underline-offset-4">
          {showHow ? "설명 접기" : "코치님, 이렇게 해요"}
        </button>
        {showHow && (
          <ol className={`${CARD} mt-3 w-full space-y-2 p-4 text-left text-[16px] font-semibold leading-relaxed text-slate-700`}>
            <li>1. 태블릿을 세워 두거나 TV에 연결해서 아이들이 다 같이 보게 해요.</li>
            <li>2. 문제를 읽어 주면 아이들이 외친 답을 코치님이 넣어요(「열기!」).</li>
            <li>3. 틀리면 경보 → 화면의 벌칙 운동을 다 같이(박자 소리에 맞춰 숫자가 올라가요) → 「다 했어요」 → 힌트가 하나 열려요.</li>
            <li>4. 방을 열 때마다 열쇠 카드를 모아요. 마지막 금고는 열쇠 숫자를 리그 순서대로!</li>
            <li>5. 막히면 왼쪽 위 ⋯ 에서 물 마시기 · 정답 넣기(길게 누르기) · 건너뛰기.</li>
          </ol>
        )}
      </div>

      <div className="mt-6 space-y-5">
        <section className="space-y-2">
          <h2 className="text-[18px] font-black">난이도</h2>
          <Segment
            value={settings.level}
            onChange={setLevel}
            options={[
              { value: "sprout", label: `${LEVEL_KO.sprout}`, sub: LEVEL_AGE.sprout },
              { value: "champ", label: `${LEVEL_KO.champ}`, sub: LEVEL_AGE.champ },
            ]}
          />
        </section>
        <section className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <h2 className="text-[18px] font-black">방 개수</h2>
            <Segment
              value={settings.rooms}
              onChange={(rooms) => onChange({ rooms })}
              options={[2, 3, 4].map((n) => ({ value: n, label: `${n}개` }))}
            />
          </div>
          <div className="space-y-2">
            <h2 className="text-[18px] font-black">벌칙 강도</h2>
            <Segment
              value={settings.intensity}
              onChange={(intensity: Intensity) => onChange({ intensity })}
              options={(["easy", "normal", "hard"] as Intensity[]).map((k) => ({ value: k, label: INTENSITY_KO[k] }))}
            />
          </div>
        </section>
        <section className="space-y-2">
          <h2 className="text-[18px] font-black">제한 시간</h2>
          <Segment
            value={settings.minutes}
            onChange={(minutes) => onChange({ minutes })}
            options={MINUTE_OPTIONS.map((m) => ({ value: m, label: m === 0 ? "없음" : `${m}분` }))}
          />
          <p className="text-[14px] font-semibold text-slate-500">시간이 다 되면 연장 미션(벌칙 운동)을 하고 2분을 더 받아요. 아이들은 지지 않아요.</p>
        </section>
        <section className="space-y-2">
          <div className="flex items-end justify-between">
            <h2 className="text-[18px] font-black">벌칙 운동 고르기</h2>
            <span className="text-[14px] font-bold text-slate-500">눌러서 빼기 · {VAULT_EXERCISES.length > excluded.size ? `${VAULT_EXERCISES.length - excluded.size}개 사용` : "다 빼면 스쿼트 · 점핑잭"}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {VAULT_EXERCISES.map((ex) => {
              const off = excluded.has(ex.id);
              return (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => toggleEx(ex.id)}
                  aria-pressed={!off}
                  className={`rounded-full px-3.5 py-2 text-[15px] font-bold transition-transform active:scale-95 ${
                    off ? "bg-slate-100 text-slate-400 line-through" : "bg-white text-slate-800 ring-1 ring-slate-300"
                  }`}
                >
                  {ex.name}
                  {ex.space ? " · 넓은 곳" : ""}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onChange({ excluded: VAULT_EXERCISES.filter((e) => e.space).map((e) => e.id) })}
              className={`${SECONDARY} h-10 px-3 text-[14px]`}
            >
              좁은 곳: 넓은 곳 운동 빼기
            </button>
            <button
              type="button"
              onClick={() => onChange({ excluded: VAULT_EXERCISES.filter((e) => !e.boxing).map((e) => e.id) })}
              className={`${SECONDARY} h-10 px-3 text-[14px]`}
            >
              복싱 동작만
            </button>
            <button type="button" onClick={() => onChange({ excluded: [] })} className={`${SECONDARY} h-10 px-3 text-[14px]`}>
              모두 쓰기
            </button>
          </div>
        </section>
        <section className="grid gap-2 sm:grid-cols-3">
          <Toggle on={settings.rhythm} label="리듬 세기(박자 소리)" onChange={(rhythm) => onChange({ rhythm })} />
          <Toggle on={settings.sound} label="소리" onChange={(sound) => onChange({ sound })} />
          <Toggle on={settings.calm} label="깜빡임 줄이기" onChange={(calm) => onChange({ calm })} />
        </section>
        <section className={`${CARD} flex flex-wrap items-center gap-3 p-4`}>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-bold text-slate-500">미션 번호: 같은 번호면 같은 문제</p>
            <input
              value={seedText}
              inputMode="numeric"
              maxLength={4}
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, "").slice(0, 4);
                setSeedText(v);
                const n = Number(v);
                if (isMissionSeed(n)) onChange({ seed: n });
              }}
              className="mt-1 w-32 rounded-xl bg-slate-100 px-3 py-2 font-number text-[26px] font-black tracking-widest text-slate-900 outline-none focus:ring-2 focus:ring-[#16C79A]"
              aria-label="미션 번호"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              const n = newMissionSeed();
              setSeedText(String(n));
              onChange({ seed: n });
            }}
            className={`${SECONDARY} h-12 px-4 text-[15px]`}
          >
            <Dices className="h-5 w-5" aria-hidden /> 새 번호
          </button>
          {best != null && (
            <p className="w-full text-[15px] font-bold text-slate-600">
              이 기기 최고 기록({LEVEL_KO[settings.level]} · 방 {settings.rooms}개): <span className="font-number text-slate-900">{clockText(best)}</span>
            </p>
          )}
        </section>
      </div>

      <button
        type="button"
        onClick={onStart}
        disabled={!isMissionSeed(settings.seed) || seedText !== String(settings.seed)}
        className={`${PRIMARY} sticky bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] mt-6 h-[72px] w-full text-[26px]`}
      >
        미션 시작!
      </button>
    </div>
  );
}

// ───────────────────────── 2. 이야기 ─────────────────────────
function StoryPanel({ state, onStart, onBack }: { state: VaultState; onStart: () => void; onBack: () => void }) {
  const n = state.mission?.rooms.length ?? 3;
  const m = state.settings.minutes;
  return (
    <div className="mx-auto flex min-h-[100dvh] w-full max-w-3xl flex-col items-center justify-center px-5 py-8 text-center">
      <div className="flex items-end gap-4">
        <Gwichamon size={130} />
        <VaultDoor size={150} />
      </div>
      <p className="mt-4 flex items-center gap-2 text-[18px] font-black text-[#EF4444]">
        <Siren className="h-6 w-6" aria-hidden /> 긴급 상황!
      </p>
      <h1 className={H1}>귀차몬이 트로피를 가뒀어요!</h1>
      <div className={`${CARD} mt-4 w-full space-y-2 p-5 text-left`}>
        <p className={BODY}>게으름 몬스터 <b className="text-slate-900">귀차몬</b>이 153 챔피언 트로피를 금고에 넣고 잠가 버렸어요.</p>
        <p className={BODY}>
          방 <b className="text-slate-900">{n}개</b>의 자물쇠를 풀어 <b className="text-slate-900">열쇠 카드</b>를 모으면 금고가 열려요.
        </p>
        <p className={BODY}>
          틀리면? <b className="text-[#EF4444]">경보</b>가 울리고 귀차몬의 <b className="text-slate-900">벌칙 운동</b>! 운동을 끝내면 힌트가 하나씩 열려요.
        </p>
        <p className={BODY}>{m > 0 ? `제한 시간 ${m}분 · 준비됐나요?` : "시간 제한 없음 · 준비됐나요?"}</p>
      </div>
      <p className="mt-3 text-[15px] font-bold text-slate-500">
        미션 #{state.settings.seed} · {LEVEL_KO[state.settings.level]} · 벌칙 {INTENSITY_KO[state.settings.intensity]}
      </p>
      <div className="mt-5 flex w-full gap-3">
        <button type="button" onClick={onBack} className={`${SECONDARY} h-16 flex-1 text-[18px]`}>
          설정으로
        </button>
        <button type="button" onClick={onStart} className={`${PRIMARY} h-16 flex-[2] text-[24px]`}>
          미션 시작!
        </button>
      </div>
    </div>
  );
}

// ───────────────────────── 3. 미션(머리줄 + 단계별) ─────────────────────────
function MissionView({
  state: s,
  dispatch,
  onSubmit,
  onMenu,
}: {
  state: VaultState;
  dispatch: Dispatch<VaultAction>;
  onSubmit: () => void;
  onMenu: () => void;
}) {
  const mission = s.mission!;
  const lock = currentLock(s)!;
  // 물 마시기 중이면 돌아갈 단계 — 벌칙 운동 칸을 숨겨 둔 채 살려 둔다(돌아오면 세던 자리부터)
  const exPhase = s.phase === "water" ? s.resumeTo : s.phase;
  const total = mission.rooms.length;
  const final = isFinalRoom(s);
  const remain = remainingMs(s);
  const timed = s.settings.minutes > 0;
  const low = timed && remain < 60_000;
  const roomName = final ? "마지막 금고" : mission.rooms[s.room].name;

  return (
    <div className="flex min-h-[100dvh] flex-col">
      {/* 머리줄 */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 px-3 pb-2 pt-[calc(env(safe-area-inset-top)+0.5rem)] backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-2">
          <button type="button" onClick={onMenu} aria-label="코치님 메뉴" className={`${SECONDARY} h-11 w-11 shrink-0`}>
            <Ellipsis className="h-6 w-6" aria-hidden />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-bold text-slate-500">
              미션 #{mission.seed} · {LEVEL_KO[s.settings.level]}
            </p>
            <p className="truncate text-[17px] font-black">
              {final ? "마지막 금고" : `방 ${s.room + 1}/${total} · ${roomName}`}
            </p>
          </div>
          <div
            className={`flex h-11 shrink-0 items-center gap-1.5 rounded-2xl px-3 font-number text-[22px] font-black ${
              low ? "bg-red-50 text-[#EF4444] ring-2 ring-red-300" : "bg-slate-900 text-white"
            }`}
            aria-label={timed ? `남은 시간 ${clockText(remain)}` : `걸린 시간 ${clockText(s.elapsedMs)}`}
          >
            <Timer className="h-5 w-5" aria-hidden />
            {timed ? clockText(remain) : clockText(s.elapsedMs)}
          </div>
        </div>
        {/* 방 진행 + 열쇠 가방 */}
        <div className="mx-auto mt-2 flex max-w-6xl items-center justify-between gap-2">
          <div className="flex items-center gap-1" aria-label="방 진행">
            {mission.rooms.map((r, i) => {
              const done = s.keys.some((k) => k.room === i);
              const now = i === s.room && !final;
              return (
                <span
                  key={i}
                  className={`h-2.5 rounded-full transition-all ${done ? "w-8 bg-[#16C79A]" : now ? "w-8 bg-slate-900" : "w-4 bg-slate-300"}`}
                  title={r.name}
                />
              );
            })}
            <span className={`ml-1 h-2.5 rounded-full ${final ? "w-8 bg-[#E6B84C]" : "w-4 bg-slate-300"}`} title="마지막 금고" />
          </div>
          <KeyBag keys={s.keys} total={total} />
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-3 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-3">
        {(s.phase === "room-intro" || s.phase === "final-intro") && (
          <RoomIntro state={s} onEnter={() => dispatch({ type: "enter" })} />
        )}

        {(s.phase === "solve" || s.phase === "alarm") && (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start">
            <section className="space-y-3">
              <div>
                <p className="text-[14px] font-black tracking-wider text-[#0E9F7E]">{lock.title}</p>
                <p className="text-[clamp(20px,2.6vw,30px)] font-black leading-tight">{lock.subtitle}</p>
              </div>
              <LockClue lock={lock} />
              <div className="hidden lg:block">
                <HintList lock={lock} open={s.hintsOpen} />
              </div>
            </section>
            <section className={`${CARD} p-4`}>
              <LockInput lock={lock} input={s.input} dispatch={dispatch} onOpen={onSubmit} shake={s.shake} calm={s.settings.calm} />
              {s.strikes > 0 && (
                <p className="mt-3 text-center text-[15px] font-bold text-slate-500">
                  이 자물쇠에서 {s.strikes}번 틀렸어요 · 다음 벌칙 ×{STRIKE_MUL[Math.min(2, s.strikes)]}
                </p>
              )}
            </section>
            <div className="lg:hidden">
              <HintList lock={lock} open={s.hintsOpen} />
            </div>
          </div>
        )}

        {(exPhase === "exercise" || exPhase === "timeup") && s.pending && (
          <ExercisePanel
            key={`${s.pending.exId}:${s.done.length}:${exPhase}`}
            state={s}
            hold={s.phase === "water"}
            onDone={() => dispatch({ type: "exerciseDone", now: Date.now() })}
            onSwap={() => dispatch({ type: "swap" })}
          />
        )}

        {s.phase === "hint" && <HintReveal state={s} onAgain={() => dispatch({ type: "hintSeen" })} />}

        {s.phase === "unlocked" && <UnlockedPanel state={s} onNext={() => dispatch({ type: "next" })} />}

        {s.phase === "water" && <WaterPanel state={s} onDone={() => dispatch({ type: "waterDone", now: Date.now() })} />}
      </main>

      {s.phase === "alarm" && <AlarmOverlay calm={s.settings.calm} final={final} />}
    </div>
  );
}

function RoomIntro({ state: s, onEnter }: { state: VaultState; onEnter: () => void }) {
  const mission = s.mission!;
  const final = isFinalRoom(s);
  const lock = currentLock(s)!;
  const room = final ? null : mission.rooms[s.room];
  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center py-6 text-center animate-[vault-rise_400ms_ease-out]">
      {final ? <VaultDoor size={190} /> : <Padlock size={150} />}
      <p className="mt-3 text-[18px] font-black text-[#0E9F7E]">
        {final ? `열쇠 카드 ${s.keys.length}장 모음!` : `방 ${s.room + 1} · ${room!.name}`}
      </p>
      <h2 className={H1}>{final ? "마지막 금고!" : lock.title}</h2>
      <p className={`${BODY} mt-2`}>{final ? "열쇠 카드 숫자를 리그 순서대로 넣으면 트로피를 되찾아요." : room!.story}</p>
      {!final && <p className={`${BODY} mt-1`}>{lock.subtitle}</p>}
      {final && (
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          {s.keys.map((k) => (
            <KeyCardView key={k.room} league={k.league} digit={k.digit} />
          ))}
        </div>
      )}
      <button type="button" onClick={onEnter} className={`${PRIMARY} mt-6 h-[68px] w-full max-w-md text-[24px]`}>
        {final ? "금고 앞으로!" : "자물쇠 보기"}
      </button>
    </div>
  );
}

function AlarmOverlay({ calm, final }: { calm: boolean; final: boolean }) {
  return (
    <div className="fixed inset-0 z-[60] flex flex-col items-center justify-center px-6 text-center" role="alert">
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(circle, ${ALARM}55 0%, ${ALARM}cc 100%)`,
          animation: calm ? undefined : "vault-alarm 620ms ease-in-out infinite",
          opacity: calm ? 0.35 : undefined,
        }}
      />
      <div className="relative flex flex-col items-center rounded-[32px] bg-white/95 px-8 py-7 shadow-2xl">
        <Siren className={`h-20 w-20 text-[#EF4444] ${calm ? "" : "animate-[vault-breathe_620ms_ease-in-out_infinite]"}`} aria-hidden />
        <p className="mt-2 text-[clamp(30px,5vw,60px)] font-black text-[#EF4444]">삐뽀삐뽀! 틀렸어요</p>
        <p className="text-[clamp(18px,2.4vw,28px)] font-black text-slate-800">{final ? "귀차몬의 보스 벌칙!" : "귀차몬의 벌칙 운동!"}</p>
      </div>
    </div>
  );
}

// ───────────────────────── 벌칙 운동(리듬 세기) ─────────────────────────
const READY_MS = 3000;
function ExercisePanel({
  state: s,
  hold = false,
  onDone,
  onSwap,
}: {
  state: VaultState;
  /** 물 마시기 중 — 숨겨 두고 세기를 멈춘다(돌아오면 그 자리부터) */
  hold?: boolean;
  onDone: () => void;
  onSwap: () => void;
}) {
  const p = s.pending!;
  const ex = exerciseById(p.exId)!;
  const rhythm = s.settings.rhythm && (ex.unit === "sec" || !!ex.beat);
  const [t, setT] = useState(0);
  const paused = s.paused || hold;
  const lastCue = useRef<string>("");

  useEffect(() => {
    if (paused || !rhythm) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const n = performance.now();
      setT((x) => x + Math.min(400, n - last));
      last = n;
    }, 80);
    return () => window.clearInterval(id);
  }, [paused, rhythm]);

  const ready = rhythm && t < READY_MS;
  const goMs = Math.max(0, t - READY_MS);
  const beatMs = (ex.beat ?? 1) * 1000;
  const count = ex.unit === "reps" ? Math.min(p.amount, Math.floor(goMs / beatMs)) : 0;
  const left = ex.unit === "sec" ? Math.max(0, p.amount - Math.floor(goMs / 1000)) : 0;
  const finished = !rhythm ? false : ex.unit === "sec" ? !ready && left === 0 : count >= p.amount;
  const progress = !rhythm ? 0 : ex.unit === "sec" ? 1 - left / p.amount : count / p.amount;

  // 소리 — 3 · 2 · 1 · 시작 · 박자 · 끝 벨
  useEffect(() => {
    if (!rhythm) return;
    let cue = "";
    if (ready) cue = `r${3 - Math.floor(t / 1000)}`;
    else if (finished) cue = "end";
    else if (ex.unit === "sec") cue = left <= 3 ? `s${left}` : "go";
    else cue = `c${count}`;
    if (cue === lastCue.current) return;
    lastCue.current = cue;
    if (cue.startsWith("r")) vaultSfx.count(false);
    else if (cue === "end") audio.bell();
    else if (cue === "go") vaultSfx.count(true);
    else if (cue.startsWith("s")) vaultSfx.count(false);
    else if (cue.startsWith("c")) {
      if (count === 0) vaultSfx.count(true);
      else vaultSfx.beat();
    }
  }, [rhythm, ready, finished, left, count, t, ex.unit]);

  const label =
    p.reason === "overtime"
      ? "연장 미션! 끝내면 2분 더"
      : p.reason === "boss"
        ? `보스 벌칙 ${p.strike}단계`
        : `벌칙 ${p.strike}단계${p.strike > 1 ? ` · ×${STRIKE_MUL[Math.min(2, p.strike - 1)]}` : ""}`;

  const R = 92;
  const C = 2 * Math.PI * R;
  return (
    <div className={`mx-auto flex max-w-3xl flex-col items-center py-3 text-center${hold ? " hidden" : ""}`}>
      {s.phase === "timeup" && (
        <p className="mb-2 flex items-center gap-2 text-[20px] font-black text-[#EF4444]">
          <Siren className="h-6 w-6" aria-hidden /> 시간이 다 됐어요! 귀차몬이 도망가려고 해요
        </p>
      )}
      <span className="rounded-full bg-orange-100 px-4 py-1.5 text-[16px] font-black text-orange-700">{label}</span>
      <div className="mt-3 flex items-center gap-3">
        <Icon3D name={ex.icon} size={72} />
        <h2 className="text-[clamp(36px,6vw,72px)] font-black leading-none tracking-tight">{ex.name}</h2>
      </div>
      <p className="mt-2 text-[clamp(17px,2.2vw,24px)] font-bold text-slate-600">{ex.cue}</p>
      {ex.countNote && <p className="text-[15px] font-bold text-slate-500">{ex.countNote}</p>}

      <div className="relative mt-4 flex h-[clamp(220px,36vh,380px)] w-[clamp(220px,36vh,380px)] items-center justify-center">
        <svg width="100%" height="100%" viewBox="0 0 220 220" className="absolute inset-0 -rotate-90" aria-hidden>
          <circle cx="110" cy="110" r={R} fill="none" stroke="#E2E8F0" strokeWidth="16" />
          <circle
            cx="110"
            cy="110"
            r={R}
            fill="none"
            stroke={finished ? GOLD : MINT}
            strokeWidth="16"
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={C * (1 - Math.min(1, Math.max(0, progress)))}
            style={{ transition: "stroke-dashoffset 200ms linear" }}
          />
        </svg>
        <div className="relative flex flex-col items-center">
          {ready ? (
            <>
              <span className="text-[18px] font-black text-slate-500">준비</span>
              <span className="font-number text-[clamp(88px,14vh,168px)] font-black leading-none">{3 - Math.floor(t / 1000)}</span>
            </>
          ) : !rhythm ? (
            <>
              <span className="font-number text-[clamp(88px,14vh,168px)] font-black leading-none">{p.amount}</span>
              <span className="text-[22px] font-black text-slate-500">{ex.unit === "sec" ? "초" : "개"}</span>
            </>
          ) : ex.unit === "sec" ? (
            <>
              <span className="font-number text-[clamp(88px,14vh,168px)] font-black leading-none">{left}</span>
              <span className="text-[20px] font-black text-slate-500">초 남았어요</span>
            </>
          ) : (
            <>
              <span className="font-number text-[clamp(88px,14vh,168px)] font-black leading-none">{count}</span>
              <span className="text-[20px] font-black text-slate-500">/ {p.amount}개</span>
            </>
          )}
        </div>
      </div>

      {finished && <p className="mt-2 text-[24px] font-black text-[#B7791F]">잘했어요! 다 같이 「다 했어요」</p>}

      <div className="mt-4 grid w-full max-w-xl grid-cols-[1fr_auto] gap-3">
        <button
          type="button"
          onClick={onDone}
          className={`${PRIMARY} h-[72px] text-[26px] ${finished ? "animate-[vault-breathe_900ms_ease-in-out_infinite]" : ""}`}
        >
          <Check className="h-8 w-8" aria-hidden /> 다 했어요
        </button>
        <button type="button" onClick={onSwap} className={`${SECONDARY} h-[72px] px-4 text-[16px]`} aria-label="다른 운동으로 바꾸기">
          <Shuffle className="h-5 w-5" aria-hidden /> 바꾸기
        </button>
      </div>
      <p className="mt-2 text-[14px] font-semibold text-slate-500">
        {amountText(p.unit, p.amount)} · {p.reason === "overtime" ? "끝내면 시간이 2분 늘어나요" : "끝내면 힌트가 하나 열려요"}
      </p>
    </div>
  );
}

function HintReveal({ state: s, onAgain }: { state: VaultState; onAgain: () => void }) {
  const lock = currentLock(s)!;
  const i = Math.max(0, s.hintsOpen - 1);
  const full = s.hintsOpen >= 4;
  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center py-6 text-center animate-[vault-rise_400ms_ease-out]">
      <span className="flex h-24 w-24 items-center justify-center rounded-full bg-amber-100">
        <Lightbulb className="h-14 w-14 text-amber-500" aria-hidden />
      </span>
      <p className="mt-3 text-[18px] font-black text-amber-600">{full ? "정답 공개!" : `힌트 ${i + 1} 열림!`}</p>
      <p className="mt-2 whitespace-pre-line text-[clamp(22px,3.2vw,38px)] font-black leading-snug text-slate-900">{lock.hints[i]}</p>
      <button type="button" onClick={onAgain} className={`${PRIMARY} mt-6 h-[68px] w-full max-w-md text-[24px]`}>
        다시 도전!
      </button>
    </div>
  );
}

function UnlockedPanel({ state: s, onNext }: { state: VaultState; onNext: () => void }) {
  const mission = s.mission!;
  const room = mission.rooms[s.room];
  const lastRoom = s.room + 1 >= mission.rooms.length;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setOpen(true), 60);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center py-6 text-center">
      {!s.settings.calm && <Confetti count={18} />}
      <Padlock open={open} size={150} />
      <p className="mt-1 text-[clamp(36px,6vw,64px)] font-black text-[#0E9F7E]">철컥!</p>
      <p className={BODY}>{room.name} 자물쇠를 열었어요</p>
      <div className="mt-4 flex flex-col items-center gap-2">
        <KeyCardView league={room.key.league} digit={room.key.digit} size="lg" pop />
        <p className="text-[clamp(18px,2.4vw,26px)] font-black">
          {LEAGUE_KO[room.key.league]} 열쇠 카드 · 숫자 {room.key.digit}
        </p>
      </div>
      <button type="button" onClick={onNext} className={`${PRIMARY} mt-6 h-[68px] w-full max-w-md text-[24px]`}>
        {lastRoom ? "마지막 금고로!" : "다음 방으로 →"}
      </button>
    </div>
  );
}

function WaterPanel({ state: s, onDone }: { state: VaultState; onDone: () => void }) {
  const [left, setLeft] = useState(WATER_BREAK_SEC);
  useEffect(() => {
    const until = s.waterUntil ?? Date.now() + WATER_BREAK_SEC * 1000;
    const id = window.setInterval(() => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000))), 250);
    return () => window.clearInterval(id);
  }, [s.waterUntil]);
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center py-10 text-center">
      <Droplets className="h-20 w-20 text-sky-500" aria-hidden />
      <h2 className={H1}>물 마시기 시간!</h2>
      <p className={BODY}>시계도 멈췄어요. 천천히 숨 쉬어요.</p>
      <p className="mt-3 font-number text-[clamp(88px,14vh,168px)] font-black leading-none">{left}</p>
      <button type="button" onClick={onDone} className={`${PRIMARY} mt-6 h-16 w-full max-w-sm text-[22px]`}>
        다 마셨어요
      </button>
    </div>
  );
}

// ───────────────────────── 4. 탈출 성공 ─────────────────────────
function ResultPanel({
  state: s,
  best,
  calm,
  onNew,
  onSame,
  onSetup,
  onExit,
}: {
  state: VaultState;
  best: number | null;
  calm: boolean;
  onNew: () => void;
  onSame: () => void;
  onSetup: () => void;
  onExit: () => void;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setOpen(true), 120);
    return () => window.clearTimeout(id);
  }, []);
  const stars = starsOf(s);
  const totals = useMemo(() => exerciseTotals(s.done), [s.done]);
  const isBest = best != null && s.elapsedMs <= best && s.revealed === 0 && s.skipped === 0;
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col items-center px-4 py-8 text-center">
      {!calm && <Confetti />}
      <div className="relative flex items-center justify-center">
        <VaultDoor size={200} open={open} glow />
        <div
          className="absolute"
          style={{ opacity: open ? 1 : 0, transform: open ? "scale(1)" : "scale(.4)", transition: "all 600ms cubic-bezier(.34,1.56,.64,1) 900ms" }}
        >
          <Icon3D name="trophy" size={130} />
        </div>
      </div>
      <h1 className={`${H1} mt-2`}>탈출 성공!</h1>
      <p className={BODY}>귀차몬을 물리치고 153 챔피언 트로피를 되찾았어요!</p>
      <div className="mt-3 flex gap-1" aria-label={`별 ${stars}개`}>
        {[1, 2, 3].map((i) => (
          <Star key={i} className="h-12 w-12" fill={i <= stars ? GOLD : "#E2E8F0"} stroke={i <= stars ? "#B7791F" : "#CBD5E1"} aria-hidden />
        ))}
      </div>

      <div className="mt-5 grid w-full grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="걸린 시간" value={clockText(s.elapsedMs)} hi={isBest ? "최고 기록!" : undefined} />
        <Stat label="벌칙 운동" value={`${s.done.length - s.extensions}번`} />
        <Stat label="힌트" value={`${s.hintsTotal}개`} />
        <Stat label="연장" value={`${s.extensions}번`} />
      </div>

      <section className={`${CARD} mt-4 w-full p-4 text-left`}>
        <h2 className="text-[18px] font-black">오늘 함께 한 운동</h2>
        {totals.length === 0 ? (
          <p className="mt-1 text-[16px] font-semibold text-slate-500">한 번도 안 틀렸어요! 대단해요. 마무리 운동으로 스쿼트 10개만 해요.</p>
        ) : (
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {totals.map((t) => (
              <li key={t.exId} className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3">
                <span className="text-[18px] font-black">{t.name}</span>
                <span className="font-number text-[22px] font-black text-[#0E9F7E]">{amountText(t.unit, t.total)}</span>
              </li>
            ))}
          </ul>
        )}
        {(s.revealed > 0 || s.skipped > 0) && (
          <p className="mt-2 text-[14px] font-semibold text-slate-500">
            코치님 도움 {s.revealed + s.skipped}번(정답 넣기 · 건너뛰기)은 최고 기록에 안 들어가요.
          </p>
        )}
        {best != null && !isBest && (
          <p className="mt-2 text-[14px] font-semibold text-slate-500">이 기기 최고 기록 {clockText(best)}</p>
        )}
      </section>

      <p className="mt-3 text-[14px] font-bold text-slate-500">미션 #{s.mission?.seed} · {LEVEL_KO[s.settings.level]}</p>
      <div className="mt-4 grid w-full gap-2 sm:grid-cols-3">
        <button type="button" onClick={onNew} className={`${PRIMARY} h-16 text-[20px]`}>
          <Dices className="h-6 w-6" aria-hidden /> 새 미션
        </button>
        <button type="button" onClick={onSame} className={`${SECONDARY} h-16 text-[17px]`}>
          <RotateCcw className="h-5 w-5" aria-hidden /> 같은 미션 다시
        </button>
        <button type="button" onClick={onSetup} className={`${SECONDARY} h-16 text-[17px]`}>
          설정 바꾸기
        </button>
      </div>
      <button type="button" onClick={onExit} className="mt-4 text-[16px] font-bold text-slate-500 underline underline-offset-4">
        나가기
      </button>
    </div>
  );
}

function Stat({ label, value, hi }: { label: string; value: string; hi?: string }) {
  return (
    <div className={`${CARD} relative px-3 py-3`}>
      {hi && (
        <span className="absolute -top-2 left-1/2 -translate-x-1/2 rounded-full bg-[#E6B84C] px-2 py-0.5 text-[12px] font-black text-slate-900">
          {hi}
        </span>
      )}
      <p className="text-[14px] font-bold text-slate-500">{label}</p>
      <p className="font-number text-[28px] font-black">{value}</p>
    </div>
  );
}

// ───────────────────────── 코치님 메뉴 ─────────────────────────
function HoldButton({ onHold, children, className }: { onHold: () => void; children: ReactNode; className: string }) {
  const [p, setP] = useState(0);
  const timer = useRef<number | null>(null);
  const start = () => {
    const t0 = Date.now();
    stop();
    timer.current = window.setInterval(() => {
      const v = Math.min(1, (Date.now() - t0) / 900);
      setP(v);
      if (v >= 1) {
        stop();
        onHold();
      }
    }, 30);
  };
  const stop = () => {
    if (timer.current != null) window.clearInterval(timer.current);
    timer.current = null;
    setP(0);
  };
  useEffect(() => stop, []);
  return (
    <button
      type="button"
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      className={`${className} relative overflow-hidden select-none`}
    >
      <span className="absolute inset-y-0 left-0 bg-amber-200" style={{ width: `${p * 100}%` }} aria-hidden />
      <span className="relative flex items-center gap-2">{children}</span>
    </button>
  );
}

function CoachMenu({
  state: s,
  onClose,
  onPause,
  onWater,
  onReveal,
  onSkip,
  onToggleSound,
  onQuit,
}: {
  state: VaultState;
  onClose: () => void;
  onPause: () => void;
  onWater: () => void;
  onReveal: () => void;
  onSkip: () => void;
  onToggleSound: () => void;
  onQuit: () => void;
}) {
  const [confirmQuit, setConfirmQuit] = useState(false);
  const solving = s.phase === "solve";
  const row = "flex h-14 w-full items-center gap-3 rounded-2xl bg-white px-4 text-left text-[17px] font-bold text-slate-800 ring-1 ring-slate-200";
  return (
    <div className="fixed inset-0 z-[75] flex items-end justify-center bg-slate-900/40 sm:items-center" onClick={onClose}>
      <div
        className="w-full max-w-md space-y-2 rounded-t-3xl bg-[#F4F6F8] p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="코치님 메뉴"
      >
        <div className="flex items-center justify-between pb-1">
          <p className="text-[18px] font-black">코치님 메뉴</p>
          <button type="button" onClick={onClose} aria-label="닫기" className="flex h-10 w-10 items-center justify-center rounded-full bg-white ring-1 ring-slate-200">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <button type="button" onClick={onPause} className={row}>
          {s.paused ? <Play className="h-5 w-5" aria-hidden /> : <Pause className="h-5 w-5" aria-hidden />}
          {s.paused ? "계속하기" : "잠깐 멈춤(시계도 멈춰요)"}
        </button>
        <button type="button" onClick={onWater} disabled={s.phase === "water"} className={`${row} disabled:opacity-40`}>
          <Droplets className="h-5 w-5 text-sky-500" aria-hidden /> 물 마시기 {WATER_BREAK_SEC}초
        </button>
        <HoldButton onHold={onReveal} className={`${row} ${solving ? "" : "pointer-events-none opacity-40"}`}>
          <Eye className="h-5 w-5" aria-hidden /> 정답 넣기 (길게 누르기)
        </HoldButton>
        <HoldButton onHold={onSkip} className={`${row} ${solving ? "" : "pointer-events-none opacity-40"}`}>
          <SkipForward className="h-5 w-5" aria-hidden /> 이 자물쇠 건너뛰기 (길게 누르기)
        </HoldButton>
        <button type="button" onClick={onToggleSound} className={row}>
          {s.settings.sound ? <Volume2 className="h-5 w-5" aria-hidden /> : <VolumeX className="h-5 w-5" aria-hidden />}
          소리 {s.settings.sound ? "끄기" : "켜기"}
        </button>
        <button type="button" onClick={goFullscreen} className={row}>
          <Maximize className="h-5 w-5" aria-hidden /> 전체 화면
        </button>
        {confirmQuit ? (
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setConfirmQuit(false)} className={`${SECONDARY} h-14 text-[16px]`}>
              계속할래요
            </button>
            <button type="button" onClick={onQuit} className="h-14 rounded-2xl bg-[#EF4444] text-[16px] font-black text-white">
              미션 그만하기
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirmQuit(true)} className={`${row} text-[#EF4444]`}>
            <X className="h-5 w-5" aria-hidden /> 미션 그만하기
          </button>
        )}
      </div>
    </div>
  );
}

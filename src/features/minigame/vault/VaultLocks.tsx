/**
 * 🔐 금고 탈출 — 자물쇠마다 「문제 그림(단서)」과 「입력판」.
 * 큰 화면(태블릿 · TV)에서 아이들이 멀리서도 읽게 글씨 · 단추를 크게 — 크기는 화면 폭에 맞춰(clamp).
 */
import { Fragment, useRef, type Dispatch } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronDown, ChevronUp, Delete, KeyRound, Lightbulb, Lock } from "lucide-react";
import Icon3D from "../components/Icon3D";
import type { VaultAction } from "./vaultEngine";
import {
  DIR_ARROW,
  inputStyleOf,
  LEAGUE_KO,
  LEAGUE_ORDER,
  symbolText,
  type Dir,
  type KeyCard,
  type League,
  type VaultLock,
} from "./vaultPuzzles";
import { Footprint, GloveSvg, KeyCardView, LEAGUE_STYLE, Padlock, VaultDoor } from "./VaultArt";
import { vaultSfx } from "./vaultSfx";

const Q_TEXT = "text-[clamp(18px,2.3vw,28px)] font-extrabold leading-snug text-slate-900";

// ───────────────────────── 단서 ─────────────────────────
export function LockClue({ lock }: { lock: VaultLock }) {
  switch (lock.kind) {
    case "quiz":
      return (
        <ol className="space-y-2.5">
          {lock.questions.map((q, i) => (
            <li key={i} className="flex gap-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-900 font-number text-[20px] font-black text-white">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className={Q_TEXT}>{q.text}</p>
                {q.visual && (
                  <div className="mt-2 flex flex-wrap items-center gap-1">
                    {q.visual.map((v, vi) => (
                      <Fragment key={vi}>
                        {vi > 0 && <span className="mx-1 text-[22px] font-black text-slate-400">+</span>}
                        {Array.from({ length: v.count }, (_, k) => (
                          <Icon3D key={k} name={v.icon === "glove" ? "glove_red" : "mitt"} size={34} />
                        ))}
                      </Fragment>
                    ))}
                  </div>
                )}
                <p className="mt-1 text-[13px] font-semibold text-slate-500">→ {i + 1}번째 숫자</p>
              </div>
            </li>
          ))}
        </ol>
      );

    case "combo":
      return (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-center gap-2 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            {lock.tokens.map((t, i) => (
              <Fragment key={i}>
                {i > 0 && <ArrowRight className="h-6 w-6 text-slate-400" aria-hidden />}
                <span className="rounded-2xl bg-slate-900 px-4 py-3 text-[clamp(20px,2.8vw,34px)] font-black text-white shadow">
                  {t}
                </span>
              </Fragment>
            ))}
          </div>
          <p className="text-center text-[clamp(15px,1.8vw,20px)] font-bold text-slate-600">
            {lock.reversed ? "↩ 거꾸로! 마지막 펀치 번호부터 넣어요" : "콤보의 펀치 번호를 차례대로 넣어요"}
          </p>
        </div>
      );

    case "path": {
      const cells = [lock.start, ...lock.steps];
      const at = (r: number, c: number) => cells.findIndex((x) => x[0] === r && x[1] === c);
      return (
        <div className="flex flex-col items-center gap-2">
          <div
            className="grid gap-1.5 rounded-3xl bg-white p-3 shadow-sm ring-1 ring-slate-200"
            style={{ gridTemplateColumns: `repeat(${lock.size}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: lock.size * lock.size }, (_, k) => {
              const r = Math.floor(k / lock.size);
              const c = k % lock.size;
              const idx = at(r, c);
              const last = idx === cells.length - 1;
              return (
                <div
                  key={k}
                  className={`relative flex h-[clamp(46px,7.2vw,76px)] w-[clamp(46px,7.2vw,76px)] items-center justify-center rounded-xl ${
                    idx === 0 ? "bg-emerald-50 ring-2 ring-emerald-400" : last ? "bg-amber-50 ring-2 ring-amber-400" : "bg-slate-100"
                  }`}
                >
                  {idx === 0 && <Icon3D name="glove_mint" size={40} />}
                  {idx > 0 && !last && (
                    <div className="h-[74%] w-[74%]">
                      <Footprint n={lock.numbered ? idx : undefined} flip={idx % 2 === 0} />
                    </div>
                  )}
                  {last && (
                    <>
                      <Icon3D name="trophy" size={40} />
                      {lock.numbered && (
                        <span className="absolute -right-1 -top-1 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-[13px] font-black text-white">
                          {idx}
                        </span>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
          <p className="text-center text-[clamp(15px,1.8vw,20px)] font-bold text-slate-600">
            글러브에서 트로피까지 한 걸음에 화살표 하나씩
          </p>
        </div>
      );
    }

    case "league":
      if (lock.mode === "count")
        return (
          <div className="space-y-3">
            <div className="flex flex-wrap justify-center gap-1.5 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              {lock.gloves.map((g, i) => (
                <GloveSvg key={i} league={g} size={54} />
              ))}
            </div>
            <p className="text-center text-[clamp(15px,1.8vw,20px)] font-bold text-slate-600">
              가장 많은 색 → 가장 적은 색, 차례대로 눌러요
            </p>
          </div>
        );
      return (
        <div className="space-y-3">
          <div className="grid grid-cols-4 gap-2">
            {lock.levels.map((lv, i) => (
              <div key={i} className="flex flex-col items-center gap-1 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
                <span className="text-[13px] font-bold text-slate-500">{i + 1}번</span>
                <span className="font-number text-[clamp(22px,3vw,36px)] font-black text-slate-900">레벨 {lv}</span>
              </div>
            ))}
          </div>
          <p className="text-center text-[clamp(15px,1.8vw,20px)] font-bold text-slate-600">레벨마다 어느 리그 색일까요?</p>
        </div>
      );

    case "final":
      return (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-center gap-3 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            {lock.cards.map((c) => (
              <KeyCardView key={c.room} league={c.league} digit={c.digit} />
            ))}
          </div>
          <p className="text-center text-[clamp(15px,1.8vw,20px)] font-bold text-slate-600">
            열쇠 카드 숫자를 <b className="text-slate-900">리그 순서대로</b> 놓으면 비밀번호!
          </p>
        </div>
      );
  }
}

// ───────────────────────── 힌트 목록 ─────────────────────────
export function HintList({ lock, open }: { lock: VaultLock; open: number }) {
  const rows = lock.hints.slice(0, Math.min(4, open + 1));
  return (
    <ul className="space-y-1.5" aria-label="힌트">
      {rows.map((h, i) =>
        i < open ? (
          <li key={i} className="flex gap-2 rounded-2xl bg-amber-50 px-3 py-2 ring-1 ring-amber-200">
            <Lightbulb className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" aria-hidden />
            <p className="whitespace-pre-line text-[clamp(15px,1.8vw,20px)] font-bold leading-snug text-slate-800">
              <span className="mr-1 text-amber-600">힌트 {i + 1}</span>
              {h}
            </p>
          </li>
        ) : (
          <li key={i} className="flex items-center gap-2 rounded-2xl bg-slate-100 px-3 py-2 text-slate-500">
            <Lock className="h-4 w-4 shrink-0" aria-hidden />
            <p className="text-[14px] font-semibold">힌트 {i + 1}: 틀리면 벌칙 운동을 하고 열려요</p>
          </li>
        ),
      )}
    </ul>
  );
}

// ───────────────────────── 입력판 ─────────────────────────
const BIG_BTN =
  "flex items-center justify-center rounded-2xl font-black shadow-sm transition-transform active:scale-95 disabled:opacity-40";

function OpenButton({ ready, onOpen, label = "열기!" }: { ready: boolean; onOpen: () => void; label?: string }) {
  return (
    <button
      type="button"
      disabled={!ready}
      onClick={onOpen}
      className={`${BIG_BTN} mt-3 h-[clamp(56px,8vw,76px)] w-full gap-2 bg-[#16C79A] text-[clamp(20px,2.6vw,30px)] text-white shadow-lg shadow-emerald-200`}
    >
      <KeyRound className="h-7 w-7" aria-hidden />
      {label}
    </button>
  );
}

function Wheel({ value, index, dispatch }: { value: string; index: number; dispatch: Dispatch<VaultAction> }) {
  const startY = useRef<number | null>(null);
  const turn = (delta: number) => {
    vaultSfx.tick();
    dispatch({ type: "wheel", index, delta });
  };
  return (
    <div className="flex flex-col items-center">
      <button
        type="button"
        aria-label={`${index + 1}번째 숫자 올리기`}
        onClick={() => turn(1)}
        className={`${BIG_BTN} h-[clamp(44px,6vw,60px)] w-[clamp(60px,9vw,92px)] rounded-b-none bg-slate-200 text-slate-700`}
      >
        <ChevronUp className="h-8 w-8" aria-hidden />
      </button>
      <div
        role="spinbutton"
        aria-valuenow={Number(value)}
        aria-valuemin={0}
        aria-valuemax={9}
        aria-label={`${index + 1}번째 숫자`}
        className="flex h-[clamp(84px,12vw,124px)] w-[clamp(60px,9vw,92px)] touch-none select-none items-center justify-center bg-gradient-to-b from-slate-200 via-white to-slate-200 font-number text-[clamp(52px,8vw,84px)] font-black text-slate-900 ring-2 ring-inset ring-slate-300"
        onPointerDown={(e) => {
          startY.current = e.clientY;
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (startY.current == null) return;
          const dy = e.clientY - startY.current;
          if (Math.abs(dy) >= 28) {
            turn(dy < 0 ? 1 : -1);
            startY.current = e.clientY;
          }
        }}
        onPointerUp={() => (startY.current = null)}
        onPointerCancel={() => (startY.current = null)}
      >
        {value}
      </div>
      <button
        type="button"
        aria-label={`${index + 1}번째 숫자 내리기`}
        onClick={() => turn(-1)}
        className={`${BIG_BTN} h-[clamp(44px,6vw,60px)] w-[clamp(60px,9vw,92px)] rounded-t-none bg-slate-200 text-slate-700`}
      >
        <ChevronDown className="h-8 w-8" aria-hidden />
      </button>
      <span className="mt-1 text-[13px] font-bold text-slate-500">{index + 1}번째</span>
    </div>
  );
}

function Slots({ lock, input }: { lock: VaultLock; input: readonly string[] }) {
  const style = inputStyleOf(lock);
  return (
    <div className="flex flex-wrap justify-center gap-2" aria-label="넣은 답">
      {lock.answer.map((_, i) => {
        const v = input[i];
        if (style === "leagues")
          return (
            <span
              key={i}
              className="flex h-[clamp(56px,8vw,76px)] min-w-[clamp(56px,8vw,76px)] items-center justify-center rounded-2xl border-[3px] border-dashed px-2 text-[15px] font-black"
              style={
                v
                  ? { background: LEAGUE_STYLE[v as League].bg, color: LEAGUE_STYLE[v as League].fg, borderStyle: "solid", borderColor: LEAGUE_STYLE[v as League].ring }
                  : { borderColor: "#CBD5E1", color: "#94A3B8" }
              }
            >
              {v ? LEAGUE_KO[v as League] : i + 1}
            </span>
          );
        return (
          <span
            key={i}
            className={`flex h-[clamp(60px,9vw,88px)] w-[clamp(52px,7.5vw,76px)] items-center justify-center rounded-2xl font-number text-[clamp(36px,5.5vw,56px)] font-black ${
              v ? "bg-slate-900 text-white" : "border-[3px] border-dashed border-slate-300 text-slate-300"
            }`}
          >
            {v ? symbolText(style, v) : "_"}
          </span>
        );
      })}
    </div>
  );
}

export function LockInput({
  lock,
  input,
  dispatch,
  onOpen,
  shake,
  calm,
}: {
  lock: VaultLock;
  input: readonly string[];
  dispatch: Dispatch<VaultAction>;
  onOpen: () => void;
  shake: number;
  calm: boolean;
}) {
  const style = inputStyleOf(lock);
  const ready = input.length === lock.answer.length;
  const push = (sym: string) => {
    if (style === "digits") vaultSfx.key();
    else vaultSfx.tick();
    dispatch({ type: "push", sym });
  };
  const pop = () => {
    vaultSfx.tick();
    dispatch({ type: "pop" });
  };
  const shakeCls = shake > 0 && !calm ? "animate-[vault-shake_420ms_ease-in-out]" : "";

  return (
    <div key={shake} className={`flex flex-col items-center ${shakeCls}`}>
      {style === "wheel" && (
        <>
          <Padlock size={92} />
          <div className="-mt-3 flex gap-2 rounded-3xl bg-slate-800 p-3 shadow-xl">
            {input.map((d, i) => (
              <Wheel key={i} value={d} index={i} dispatch={dispatch} />
            ))}
          </div>
          <OpenButton ready={ready} onOpen={onOpen} />
        </>
      )}

      {style === "digits" && (
        <>
          <VaultDoor size={120} />
          <div className="mt-2 w-full max-w-[420px] rounded-3xl bg-slate-800 p-3 shadow-xl">
            <Slots lock={lock} input={input} />
            <div className="mt-3 grid grid-cols-3 gap-2">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => push(d)}
                  disabled={ready}
                  className={`${BIG_BTN} h-[clamp(54px,7.5vw,72px)] bg-slate-100 font-number text-[clamp(26px,3.6vw,38px)] text-slate-900`}
                >
                  {d}
                </button>
              ))}
              <button type="button" onClick={pop} aria-label="지우기" className={`${BIG_BTN} h-[clamp(54px,7.5vw,72px)] bg-slate-600 text-white`}>
                <Delete className="h-7 w-7" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => push("0")}
                disabled={ready}
                className={`${BIG_BTN} h-[clamp(54px,7.5vw,72px)] bg-slate-100 font-number text-[clamp(26px,3.6vw,38px)] text-slate-900`}
              >
                0
              </button>
              <button
                type="button"
                onClick={onOpen}
                disabled={!ready}
                aria-label="금고 열기"
                className={`${BIG_BTN} h-[clamp(54px,7.5vw,72px)] bg-[#16C79A] text-white`}
              >
                <KeyRound className="h-7 w-7" aria-hidden />
              </button>
            </div>
          </div>
        </>
      )}

      {style === "dirs" && (
        <>
          <Slots lock={lock} input={input} />
          <div className="mt-3 grid grid-cols-3 gap-2" style={{ width: "min(100%, 330px)" }}>
            <span />
            <DirBtn dir="U" onPress={push} disabled={ready} />
            <span />
            <DirBtn dir="L" onPress={push} disabled={ready} />
            <button type="button" onClick={pop} aria-label="지우기" className={`${BIG_BTN} aspect-square bg-slate-200 text-slate-700`}>
              <Delete className="h-8 w-8" aria-hidden />
            </button>
            <DirBtn dir="R" onPress={push} disabled={ready} />
            <span />
            <DirBtn dir="D" onPress={push} disabled={ready} />
            <span />
          </div>
          <OpenButton ready={ready} onOpen={onOpen} />
        </>
      )}

      {style === "leagues" && (
        <>
          <Slots lock={lock} input={input} />
          <div className="mt-3 grid w-full max-w-[480px] grid-cols-4 gap-2">
            {LEAGUE_ORDER.map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => push(l)}
                disabled={ready}
                className={`${BIG_BTN} h-[clamp(64px,9vw,88px)] flex-col text-[clamp(14px,1.8vw,19px)]`}
                style={{ background: LEAGUE_STYLE[l].bg, color: LEAGUE_STYLE[l].fg, border: `3px solid ${LEAGUE_STYLE[l].ring}` }}
              >
                {LEAGUE_KO[l]}
              </button>
            ))}
          </div>
          <button type="button" onClick={pop} className={`${BIG_BTN} mt-2 h-12 gap-1 bg-slate-200 px-5 text-[16px] text-slate-700`}>
            <Delete className="h-5 w-5" aria-hidden /> 하나 지우기
          </button>
          <OpenButton ready={ready} onOpen={onOpen} />
        </>
      )}
    </div>
  );
}

const DIR_ICON: Record<Dir, typeof ArrowUp> = { U: ArrowUp, D: ArrowDown, L: ArrowLeft, R: ArrowRight };
function DirBtn({ dir, onPress, disabled }: { dir: Dir; onPress: (d: string) => void; disabled: boolean }) {
  const I = DIR_ICON[dir];
  return (
    <button
      type="button"
      onClick={() => onPress(dir)}
      disabled={disabled}
      aria-label={`${DIR_ARROW[dir]} 방향`}
      className={`${BIG_BTN} aspect-square bg-slate-900 text-white`}
    >
      <I className="h-10 w-10" strokeWidth={3} aria-hidden />
    </button>
  );
}

/** 위 줄 — 모은 열쇠 카드(작게) */
export function KeyBag({ keys, total }: { keys: readonly KeyCard[]; total: number }) {
  return (
    <div className="flex items-center gap-1" aria-label={`열쇠 카드 ${keys.length}/${total}`}>
      {Array.from({ length: total }, (_, i) => {
        const k = keys[i];
        return k ? (
          <KeyCardView key={i} league={k.league} digit={k.digit} size="sm" />
        ) : (
          <span key={i} className="flex h-12 w-9 items-center justify-center rounded-xl border-2 border-dashed border-slate-300 text-slate-300">
            <KeyRound className="h-4 w-4" aria-hidden />
          </span>
        );
      })}
    </div>
  );
}

/**
 * 🎙 콤보 구령 — 고르는 화면 (2026-12-31 · 문서 110)
 *   연타(1~5번 · 레벨 미션) · 샌드백 · 섀도 · 내 콤보 → 빠르기 → 라운드 → 시작. 고른 값은 이 기기에 기억한다(lib/comboStore).
 *   콤보마다 「들어 보기」 — 어떤 말로 부르는지 먼저 듣고 고른다. 안 배운 콤보는 눌러서 빼 둔다.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Play, Square, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { unlockLoud } from "@/lib/loudBell";
import { coachLen, coachNow, coachReady, hushCoach, loadCoach, sayAt } from "@/lib/coachVoice";
import {
  MINE_MAX,
  MOVES,
  SONGS,
  activeCombos,
  comboLine,
  dashSec,
  mineCombo,
  nameOf,
  planRound,
  songOf,
  stepsOf,
  wordsOf,
  type Combo,
  type ComboOptions,
  type Guide,
  type Menu,
  type MoveKey,
  type Order,
  type Pace,
  type Say,
} from "@/lib/comboCall";
import { weekSum, type ComboLog } from "@/lib/comboSession";
import { PREP_CHOICES, REST_MAX, REST_MIN, REST_STEP, ROUNDS_MAX, ROUND_MAX, ROUND_MIN, ROUND_STEP, durationText, normalizeTimer, roundsText, settingsLine, type TimerSettings } from "@/lib/boxingTimer";
import ComboMaker from "./ComboMaker";
import ComboWords from "./ComboWords";
import TimerStepper from "./TimerStepper";

const MENUS: readonly [Menu, string, string][] = [
  ["yeonta", "연타", "우리 순서"],
  ["bag", "샌드백", "듣고 치기"],
  ["shadow", "섀도", "발도 같이"],
  ["mine", "내 콤보", "직접 짜기"],
];
const GUIDES: readonly [Guide, string][] = [
  ["all", "전부"],
  ["fade", "갈수록 줄이기"],
  ["number", "번호만"],
];
const GUIDE_HELP: Readonly<Record<Guide, string>> = {
  all: "동작을 하나하나 불러요. 박자에 맞춰 같이 쳐요",
  fade: "처음엔 다 부르고 점점 줄여요. 마지막 바퀴는 번호만",
  number: "번호만 불러요. 순서는 외워서 이어 가요",
};
const ORDERS: readonly [Order, string][] = [
  ["each", "하나씩 익히기"],
  ["mix", "섞어 부르기"],
];
const ORDER_HELP: Readonly<Record<Order, string>> = {
  each: "한 콤보를 여러 번 치고 다음 콤보로 넘어가요",
  mix: "어떤 콤보가 나올지 몰라요. 듣고 바로 쳐요",
};
const PACE_LIST: readonly [Pace, string][] = [
  ["slow", "천천히"],
  ["normal", "보통"],
  ["fast", "빠르게"],
];
const paceHelp = (o: ComboOptions): string => {
  if (o.menu === "yeonta") return o.pace === "slow" ? "동작을 하나씩 익히는 빠르기예요" : o.pace === "normal" ? "시범보다 조금 느려요" : "시범과 같은 빠르기예요";
  return o.pace === "slow" ? "한 마디씩 불러요. 듣는 대로 같이 쳐요" : o.pace === "normal" ? "콤보를 한 번에 불러요. 다 듣고 쳐요" : "쉴 틈 없이 바로 다음 콤보를 불러요";
};

const Segment = <T extends string>({ label, value, list, help, onPick }: { label: string; value: T; list: readonly (readonly [T, string])[]; help?: string; onPick: (v: T) => void }) => (
  <div>
    <p className="mb-2 text-body font-bold text-foreground">{label}</p>
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-2xl bg-secondary p-1">
      {list.map(([v, t]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onPick(v)}
          className={cn(
            "h-11 flex-auto whitespace-nowrap rounded-xl px-2 text-label font-bold transition-all active:scale-[0.98]",
            value === v ? "bg-card text-foreground shadow-elev-1" : "text-muted-foreground",
          )}
        >
          {t}
        </button>
      ))}
    </div>
    {help && <p className="mt-1.5 text-label text-muted-foreground">{help}</p>}
  </div>
);

const Pick = ({ on, onClick, children, className }: { on: boolean; onClick: () => void; children: ReactNode; className?: string }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={on}
    className={cn("rounded-2xl border transition-all active:scale-[0.98]", on ? "border-primary bg-primary/10" : "border-border bg-card", className)}
  >
    {children}
  </button>
);

/** 이 콤보들에 나오는 말의 뜻 — 처음 듣는 말이 있으면 펼쳐 본다 */
const Meanings = ({ lists }: { lists: readonly (readonly MoveKey[])[] }) => {
  const rows = useMemo(() => {
    const m = new Map<string, string>();
    for (const l of lists) wordsOf(l).forEach((w, i) => m.set(`${w.t}|${MOVES[l[i]].help}`, w.t));
    return [...m.keys()].map((k) => k.split("|"));
  }, [lists]);
  return (
    <details className="group rounded-2xl border border-border bg-card px-4">
      <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between text-body font-bold text-foreground [&::-webkit-details-marker]:hidden">
        말 뜻 보기
        <ChevronDown className="h-5 w-5 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 pb-3">
        {rows.map(([t, help]) => (
          <div key={t + help} className="flex gap-1.5 text-label">
            <dt className="shrink-0 font-bold text-foreground">{t}</dt>
            <dd className="text-muted-foreground">{help}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
};

const ComboCallSetup = ({
  o,
  setO,
  mine,
  setMine,
  s,
  setS,
  log,
  onStart,
}: {
  o: ComboOptions;
  setO: (o: ComboOptions) => void;
  mine: readonly Combo[];
  setMine: (m: Combo[]) => void;
  s: TimerSettings;
  setS: (s: TimerSettings) => void;
  log: readonly ComboLog[];
  onStart: () => void;
}) => {
  const patch = (p: Partial<ComboOptions>) => setO({ ...o, ...p });
  const time = (p: Partial<TimerSettings>) => setS(normalizeTimer({ ...s, ...p }));
  const [more, setMore] = useState(false);

  // 목소리 — 이 칸을 여는 순간 받아 둔다
  useEffect(() => {
    void loadCoach();
  }, []);

  // 들어 보기 — 누른 콤보 하나만
  const [playing, setPlaying] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const stop = useCallback(() => {
    window.clearTimeout(timer.current);
    hushCoach();
    setPlaying(null);
  }, []);
  useEffect(() => () => {
    window.clearTimeout(timer.current);
    hushCoach();
  }, []);
  const play = async (id: string, says: () => Say[]) => {
    if (playing === id) return stop();
    unlockLoud();
    stop();
    setPlaying(id);
    if (!coachReady() && !(await loadCoach())) {
      setPlaying(null);
      toast.error("목소리를 받지 못했어요. 인터넷을 확인하고 다시 눌러 주세요");
      return;
    }
    const at = coachNow();
    const list = says();
    if (at == null || !list.length) return setPlaying(null);
    const from = list[0].at;
    for (const q of list) sayAt(q.v, at + 0.08 + (q.at - from) / 1000);
    const last = list[list.length - 1];
    timer.current = window.setTimeout(() => setPlaying(null), last.at - from + coachLen(last.v) * 1000 + 250);
  };
  const hear = (x: Combo) =>
    void play(x.id, () => {
      /* 고른 빠르기로 한 번 — 「내 콤보」 한 판에서 부르는 그대로 */
      const b = planRound({ o: { ...o, menu: "mine", order: "mix", off: [], dash: false }, mine: [x], round: 1, roundSec: 30, seed: 1, len: coachLen });
      return b[0]?.says ?? [];
    });
  const hearSong = () =>
    void play(`y${o.song}`, () =>
      planRound({ o: { ...o, guide: "all" }, round: 1, roundSec: 120, seed: 1, len: coachLen })
        .filter((b) => b.lap?.n === 1)
        .flatMap((b) => b.says.slice(0, b.moves.length)),
    );

  const song = songOf(o.song);
  const step = stepsOf(o.menu).find((x) => x.id === (o.menu === "bag" ? o.bagStep : o.shadowStep));
  const on = activeCombos(o, mine);
  const dodge = o.menu === "shadow" && o.shadowStep === "dodge";
  const empty = o.menu === "mine" && !mine.length;
  const week = weekSum(log);
  const dash = dashSec({ ...o, dash: true }, s.roundSec);
  const flip = (id: string) => {
    if (o.off.includes(id)) return patch({ off: o.off.filter((x) => x !== id) });
    if (on.length === 1) return void toast.message("콤보 하나는 남겨 주세요");
    patch({ off: [...o.off, id] });
  };
  const meanings = useMemo(() => (o.menu === "yeonta" ? song.groups.map((x) => x.moves) : (step?.combos ?? []).map((x) => x.moves)), [o.menu, song, step]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pb-5">
        <div>
          <p className="text-body text-foreground">코치 목소리가 콤보를 불러요. 듣고 바로 쳐요.</p>
          {week.times > 0 && (
            <p className="mt-0.5 text-label text-muted-foreground">
              이번 주 {week.times}번 · 주먹 {week.punches.toLocaleString()}번
            </p>
          )}
        </div>

        <div className="grid grid-cols-4 gap-2">
          {MENUS.map(([v, t, sub]) => (
            <Pick key={v} on={o.menu === v} onClick={() => patch({ menu: v })} className="px-1 py-3 text-center">
              <span className="block text-body font-bold text-foreground">{t}</span>
              <span className="block text-micro text-muted-foreground">{sub}</span>
            </Pick>
          ))}
        </div>

        {o.menu === "yeonta" && (
          <>
            <div className="space-y-2">
              <div className="grid grid-cols-5 gap-2">
                {SONGS.filter((x) => x.id < 10).map((x) => (
                  <Pick key={x.id} on={o.song === x.id} onClick={() => patch({ song: x.id })} className="h-12 text-heading text-foreground">
                    {x.name}
                  </Pick>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {SONGS.filter((x) => x.id >= 10).map((x) => (
                  <Pick key={x.id} on={o.song === x.id} onClick={() => patch({ song: x.id })} className="h-12 text-body font-bold text-foreground">
                    {x.name}
                  </Pick>
                ))}
              </div>
              <div className="flex items-center gap-2 rounded-2xl bg-secondary py-3 pl-4 pr-1">
                <div className="min-w-0 flex-1">
                  <p className="text-label text-muted-foreground">{song.sub}</p>
                  <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-heading">
                    {song.groups.map((x, i) => (
                      <ComboWords key={i} moves={x.moves} plain={song.plain} className="whitespace-nowrap" />
                    ))}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={hearSong}
                  aria-label={playing === `y${o.song}` ? "그만 듣기" : `${song.name} 들어 보기`}
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-foreground active:scale-95"
                >
                  {playing === `y${o.song}` ? <Square className="h-5 w-5 fill-current" /> : <Volume2 className="h-6 w-6" />}
                </button>
              </div>
            </div>
            <Segment label="부르는 법" value={o.guide} list={GUIDES} help={GUIDE_HELP[o.guide]} onPick={(guide) => patch({ guide })} />
          </>
        )}

        {(o.menu === "bag" || o.menu === "shadow") && step && (
          <>
            <div className={cn("grid gap-2", o.menu === "bag" ? "grid-cols-3" : "grid-cols-4")}>
              {stepsOf(o.menu).map((x) => (
                <Pick
                  key={x.id}
                  on={step.id === x.id}
                  onClick={() => patch(o.menu === "bag" ? { bagStep: x.id } : { shadowStep: x.id })}
                  className="h-12 text-body font-bold text-foreground"
                >
                  {x.name}
                </Pick>
              ))}
            </div>
            <div>
              <p className="mb-2 text-body font-bold text-foreground">
                부를 콤보 {on.length}개 <span className="text-label font-normal text-muted-foreground">{step.sub}</span>
              </p>
              <div className="divide-y divide-border rounded-2xl border border-border bg-card">
                {step.combos.map((x) => {
                  const use = !o.off.includes(x.id);
                  return (
                    <div key={x.id} className="flex items-center pl-3 pr-1">
                      <button type="button" onClick={() => flip(x.id)} aria-pressed={use} className="flex min-h-[48px] min-w-0 flex-1 items-center gap-3 text-left">
                        <span
                          className={cn(
                            "flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2",
                            use ? "border-primary bg-primary text-primary-foreground" : "border-border",
                          )}
                        >
                          {use && <Check className="h-4 w-4" strokeWidth={3} />}
                        </span>
                        <span className={cn("min-w-0 truncate text-body font-bold", !use && "opacity-40")}>
                          {x.title && <span className="mr-2 text-foreground">{x.title}</span>}
                          <ComboWords moves={x.moves} />
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => hear(x)}
                        aria-label={`${nameOf(x.moves)} 들어 보기`}
                        className={cn("flex h-12 w-12 shrink-0 items-center justify-center active:scale-95", playing === x.id ? "text-primary" : "text-muted-foreground")}
                      >
                        <Volume2 className="h-5 w-5" />
                      </button>
                    </div>
                  );
                })}
              </div>
              <p className="mt-1.5 text-label text-muted-foreground">안 배운 콤보는 눌러서 빼 두세요. 하나만 남기면 그 콤보만 불러요.</p>
            </div>
            {!dodge && <Segment label="순서" value={o.order} list={ORDERS} help={ORDER_HELP[o.order]} onPick={(order) => patch({ order })} />}
          </>
        )}

        {o.menu === "mine" && (
          <>
            <div>
              <p className="mb-2 text-body font-bold text-foreground">
                콤보 만들기 <span className="text-label font-normal text-muted-foreground">{mine.length ? `${mine.length}/${MINE_MAX}개` : "코치님이 알려 준 콤보를 넣어요"}</span>
              </p>
              <ComboMaker mine={mine} setMine={setMine} onHear={hear} />
            </div>
            {mine.length > 1 && <Segment label="순서" value={o.order} list={ORDERS} help={ORDER_HELP[o.order]} onPick={(order) => patch({ order })} />}
          </>
        )}

        <Segment label="빠르기" value={o.pace} list={PACE_LIST} help={paceHelp(o)} onPick={(pace) => patch({ pace })} />

        {(o.menu === "bag" || o.menu === "mine") && dash > 0 && (
          <button
            type="button"
            onClick={() => patch({ dash: !o.dash })}
            aria-pressed={o.dash}
            className="flex w-full items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-left"
          >
            <span>
              <span className="block text-body font-bold text-foreground">마지막 {dash}초 대시</span>
              <span className="block text-label text-muted-foreground">방금 친 콤보를 쉬지 않고 빠르게 이어 쳐요</span>
            </span>
            <span className={cn("relative h-7 w-12 shrink-0 rounded-full transition-colors", o.dash ? "bg-primary" : "bg-muted")}>
              <span className={cn("absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all", o.dash ? "left-[1.375rem]" : "left-0.5")} />
            </span>
          </button>
        )}

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setMore((v) => !v)}
            aria-expanded={more}
            className="flex min-h-[52px] w-full items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 text-left"
          >
            <span className="text-body font-bold text-foreground">라운드</span>
            <span className="flex items-center gap-1 text-label text-muted-foreground">
              {settingsLine(s)}
              <ChevronDown className={cn("h-5 w-5 transition-transform", more && "rotate-180")} />
            </span>
          </button>
          {more && (
            <>
              <TimerStepper
                label="라운드 시간"
                value={durationText(s.roundSec)}
                onMinus={() => time({ roundSec: s.roundSec - ROUND_STEP })}
                onPlus={() => time({ roundSec: s.roundSec + ROUND_STEP })}
                minusOff={s.roundSec <= ROUND_MIN}
                plusOff={s.roundSec >= ROUND_MAX}
              />
              <TimerStepper
                label="쉬는 시간"
                value={durationText(s.restSec)}
                onMinus={() => time({ restSec: s.restSec - REST_STEP })}
                onPlus={() => time({ restSec: s.restSec + REST_STEP })}
                minusOff={s.restSec <= REST_MIN}
                plusOff={s.restSec >= REST_MAX}
              />
              <TimerStepper
                label="라운드 수"
                value={roundsText(s.rounds)}
                onMinus={() => time({ rounds: s.rounds <= 0 ? ROUNDS_MAX : s.rounds - 1 })}
                onPlus={() => time({ rounds: s.rounds <= 0 ? 1 : s.rounds >= ROUNDS_MAX ? 0 : s.rounds + 1 })}
                minusOff={s.rounds === 1}
                plusOff={s.rounds === 0}
              />
              <Segment
                label="시작 전 준비"
                value={String(s.prepSec)}
                list={PREP_CHOICES.map((x) => [String(x), x === 0 ? "바로" : `${x}초`] as const)}
                onPick={(v) => time({ prepSec: Number(v) })}
              />
            </>
          )}
        </div>

        {!empty && o.menu !== "mine" && <Meanings lists={meanings} />}

        <p className="text-label text-muted-foreground">
          이어폰을 끼거나 볼륨을 끝까지 올려 주세요. 화면은 켜 둔 채로 써요. 듣던 음악은 잠깐 멈출 수 있어요.
          {o.menu === "bag" && " 붕대를 감고 글러브를 끼고 쳐요."}
        </p>
      </div>

      <div className="border-t border-border bg-background px-5 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-3">
        <p className="mb-2 truncate text-center text-label text-muted-foreground">
          {comboLine(o)} · {settingsLine(s)}
        </p>
        <button
          type="button"
          onClick={() => {
            stop();
            onStart();
          }}
          disabled={empty}
          className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-heading text-primary-foreground transition-all active:scale-[0.99] disabled:opacity-40"
        >
          {empty ? (
            "콤보를 먼저 만들어 주세요"
          ) : (
            <>
              <Play className="h-5 w-5 fill-current" /> 시작
            </>
          )}
        </button>
      </div>
    </div>
  );
};

export default ComboCallSetup;

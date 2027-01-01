/**
 * 🎙 콤보 구령 — 고르는 화면 (2026-12-31 · 문서 110)
 *   연타(1~5번 · 레벨 미션) · 샌드백 · 섀도 · 내 콤보 → 빠르기 → 라운드 → 시작. 고른 값은 이 기기에 기억한다(lib/comboStore).
 *   콤보마다 「들어 보기」 — 어떤 말로 부르는지 먼저 듣고 고른다. 안 배운 콤보는 눌러서 빼 둔다.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Activity, Bookmark, Check, ChevronDown, Headphones, Play, Square, Target, Timer, Trash2, Volume2, Zap } from "lucide-react";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { QUICK_ROUTINES, ROUTINE_MAX, loadRoutines, routineKey, saveRoutines, type ComboRoutine } from "@/lib/comboStore";
import { PREP_CHOICES, REST_MAX, REST_MIN, REST_STEP, ROUNDS_MAX, ROUND_MAX, ROUND_MIN, ROUND_STEP, durationText, normalizeTimer, roundsText, settingsLine, totalMs, type TimerSettings } from "@/lib/boxingTimer";
import ComboMaker from "./ComboMaker";
import ComboWords from "./ComboWords";
import TimerStepper from "./TimerStepper";

const MENUS: readonly [Menu, string, string][] = [
  ["yeonta", "연타", "우리 순서"],
  ["bag", "샌드백", "듣고 치기"],
  ["shadow", "섀도", "발도 같이"],
  ["mine", "내 콤보", "직접 짜기"],
];
const MENU_ICONS = { yeonta: Zap, bag: Target, shadow: Activity, mine: Bookmark };
const ROUTINE_HELP: Record<string, string> = {
  learn: "처음이라면 · 장비 없이 제자리에서",
  bag: "체육관에서 · 샌드백과 글러브 준비",
  shadow: "장비 없이 · 움직일 공간이 있을 때",
};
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
            "h-11 flex-auto whitespace-nowrap rounded-xl px-2 text-label font-bold transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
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
    className={cn("rounded-2xl border transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary", on ? "border-foreground bg-secondary" : "border-border bg-card", className)}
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
  initialTab = "quick",
  onRoutine,
  onStart,
}: {
  o: ComboOptions;
  setO: (o: ComboOptions) => void;
  mine: readonly Combo[];
  setMine: (m: Combo[]) => void;
  s: TimerSettings;
  setS: (s: TimerSettings) => void;
  log: readonly ComboLog[];
  initialTab?: "quick" | "custom" | "saved";
  onRoutine: (routine: ComboRoutine) => void;
  onStart: () => void;
}) => {
  const patch = (p: Partial<ComboOptions>) => setO({ ...o, ...p });
  const time = (p: Partial<TimerSettings>) => setS(normalizeTimer({ ...s, ...p }));
  const [more, setMore] = useState(false);
  const [tab, setTab] = useState<string>(initialTab);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [routines, setRoutines] = useState(loadRoutines);
  const [routineName, setRoutineName] = useState("");
  const [voice, setVoice] = useState<"wait" | "ok" | "fail">(coachReady() ? "ok" : "wait");
  const mounted = useRef(false);
  const voiceRequest = useRef(0);
  const voiceTimer = useRef<number | undefined>(undefined);
  const refreshVoice = useCallback(async () => {
    const request = ++voiceRequest.current;
    window.clearTimeout(voiceTimer.current);
    setVoice(coachReady() ? "ok" : "wait");
    // 연결이 끝없이 기다려져도 회원이 다음 행동을 고를 수 있게 한다.
    voiceTimer.current = window.setTimeout(() => {
      if (mounted.current && request === voiceRequest.current) setVoice("fail");
    }, 8000);
    const ok = await loadCoach();
    if (mounted.current && request === voiceRequest.current) {
      window.clearTimeout(voiceTimer.current);
      setVoice(ok ? "ok" : "fail");
    }
    return ok;
  }, []);

  // 목소리 — 이 칸을 여는 순간 받아 둔다
  useEffect(() => {
    mounted.current = true;
    void refreshVoice();
    return () => { mounted.current = false; voiceRequest.current += 1; window.clearTimeout(voiceTimer.current); };
  }, [refreshVoice]);

  // 들어 보기 — 누른 콤보 하나만
  const [playing, setPlaying] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const previewRequest = useRef(0);
  const stop = useCallback(() => {
    previewRequest.current += 1;
    window.clearTimeout(timer.current);
    hushCoach();
    setPlaying(null);
  }, []);
  useEffect(() => () => {
    previewRequest.current += 1;
    window.clearTimeout(timer.current);
    hushCoach();
  }, []);
  useEffect(() => { stop(); }, [o, s, mine, stop]);
  useEffect(() => { if (voice === "fail") stop(); }, [voice, stop]);
  const pickTab = (value: string) => {
    stop();
    setTab(value);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  };
  const play = async (id: string, says: () => Say[]) => {
    if (playing === id) return stop();
    unlockLoud();
    stop();
    const request = previewRequest.current;
    setPlaying(id);
    const ready = coachReady() || await refreshVoice();
    // 기다리는 사이 닫기·시작·다른 콤보 선택을 했으면 이전 미리듣기를 재생하지 않는다.
    if (!mounted.current || request !== previewRequest.current) return;
    if (!ready) {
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
  const total = totalMs(s);
  const selectedKey = routineKey(o, s, mine);
  const selectedRoutine = [...QUICK_ROUTINES, ...routines].find((r) => routineKey(r.o, r.s, r.mine) === selectedKey);
  const selectionName = selectedRoutine?.name ?? comboLine(o);
  const savedAlready = routines.some((r) => routineKey(r.o, r.s, r.mine) === selectedKey);
  const storeRoutines = (next: ComboRoutine[]) => {
    if (!saveRoutines(next)) {
      toast.error("이 기기에 저장하지 못했어요. 저장 공간과 브라우저 설정을 확인해 주세요");
      return false;
    }
    setRoutines(next);
    return true;
  };
  const saveCurrent = () => {
    if (empty || savedAlready || routines.length >= ROUTINE_MAX) return;
    const routine: ComboRoutine = {
      id: `routine-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: (routineName.trim() || comboLine(o)).slice(0, 24),
      o: { ...o, off: o.menu === "mine" ? [] : [...o.off] },
      s: { ...s },
      mine: o.menu === "mine" ? [...activeCombos(o, mine)] : [],
    };
    if (storeRoutines([...routines, routine])) {
      setRoutineName("");
      toast.success("내 루틴에 저장했어요");
    }
  };
  const dash = dashSec({ ...o, dash: true }, s.roundSec);
  const flip = (id: string) => {
    if (o.off.includes(id)) return patch({ off: o.off.filter((x) => x !== id) });
    if (on.length === 1) return void toast.message("콤보 하나는 남겨 주세요");
    patch({ off: [...o.off, id] });
  };
  const meanings = useMemo(() => (o.menu === "yeonta" ? song.groups.map((x) => x.moves) : (step?.combos ?? []).map((x) => x.moves)), [o.menu, song, step]);

  return (
    <Tabs value={tab} onValueChange={pickTab} className="flex min-h-0 flex-1 flex-col">
      <div className="w-full max-w-3xl self-center px-5 pb-3">
        <TabsList aria-label="콤보 연습 메뉴" className="grid h-12 w-full grid-cols-3 rounded-none border-b border-border bg-transparent p-0">
          {[["quick", "바로 시작"], ["custom", "맞춤 연습"], ["saved", "내 루틴"]].map(([value, label]) => (
            <TabsTrigger key={value} value={value} className="h-12 rounded-none border-b-2 border-transparent px-1 text-label font-bold data-[state=active]:border-foreground data-[state=active]:bg-transparent data-[state=active]:shadow-none">{label}</TabsTrigger>
          ))}
        </TabsList>
      </div>
      <div ref={scrollRef} className="min-h-0 w-full max-w-3xl flex-1 self-center overflow-y-auto px-5 pb-5">
        <TabsContent value="quick" className="mt-0 space-y-4">
          <div>
            <h2 className="text-title text-foreground">오늘도 한 라운드.</h2>
            <p className="mt-1 text-label text-muted-foreground">운동을 고르고, 소리를 확인한 뒤 시작해요.</p>
          </div>
          <div className="space-y-2">
            {QUICK_ROUTINES.map((r) => {
              const selected = selectedKey === routineKey(r.o, r.s, []);
              const Icon = MENU_ICONS[r.o.menu];
              return (
                <button key={r.id} type="button" onClick={() => { stop(); onRoutine(r); }} aria-pressed={selected} className={cn("flex min-h-[84px] w-full items-center gap-3 rounded-2xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary", selected ? "border-foreground bg-foreground text-background" : "border-border bg-card text-foreground hover:bg-secondary")}>
                  <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full", selected ? "bg-background/10 text-primary" : "bg-secondary")}><Icon className="h-5 w-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-body font-bold">{r.name}{selected && <Check className="h-4 w-4 shrink-0" />}</span>
                    <span className={cn("mt-1 block text-micro", selected ? "opacity-80" : "text-muted-foreground")}>{ROUTINE_HELP[r.id]}</span>
                    <span className={cn("mt-1 block text-label tabular-nums", selected ? "opacity-80" : "text-muted-foreground")}>총 {durationText(totalMs(r.s)! / 1000)} · {r.s.rounds}라운드</span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-secondary px-4 py-3">
            <p className="min-w-0 text-label text-muted-foreground">{empty ? "내 콤보가 비어 있어요. 추천 운동을 골라 보세요." : <>지금 설정 · {comboLine(o)}<br />{settingsLine(s)}</>}</p>
            <button type="button" onClick={() => pickTab("custom")} className="min-h-[44px] shrink-0 px-1 text-label font-bold text-foreground">설정 바꾸기</button>
          </div>
          <details className="group border-t border-border pt-1">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between text-label font-bold text-foreground [&::-webkit-details-marker]:hidden">처음 사용하시나요?<ChevronDown className="h-4 w-4 group-open:rotate-180" /></summary>
            <div className="space-y-2 pb-2 text-label text-muted-foreground">
              <p>코치에게 배운 동작을 혼자 복습하는 도구예요. 처음엔 1분 맛보기로 구령을 익혀 보세요.</p>
              <p>휴대폰은 잘 보이는 곳에 두세요. 운동 화면을 누르면 멈추고, 다시 누르면 이어 가요.</p>
              <p>화면을 켜 두고 사용해요. 다른 앱으로 이동하면 자동으로 멈춰요.</p>
              <p>소리가 안 들리면 미디어 음량과 블루투스 연결을 확인해 주세요.</p>
            </div>
          </details>
        </TabsContent>
        <TabsContent value="custom" className="mt-0 space-y-5">
        <div>
          <p className="mb-2 text-body font-bold text-foreground">오늘은 어떤 연습을 할까요?</p>
          <div className="grid grid-cols-4 gap-2">
            {MENUS.map(([v, t, sub]) => {
              const Icon = MENU_ICONS[v];
              return (
                <Pick key={v} on={o.menu === v} onClick={() => patch({ menu: v })} className="px-1 py-3 text-center">
                  <Icon className={cn("mx-auto mb-2 h-5 w-5", o.menu === v ? "text-primary" : "text-muted-foreground")} />
                  <span className="block text-body font-bold text-foreground">{t}</span>
                  <span className="block text-micro text-muted-foreground">{sub}</span>
                </Pick>
              );
            })}
          </div>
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
          </>
        )}

        {o.menu === "mine" && (
          <>
            <div>
              <p className="mb-2 text-body font-bold text-foreground">
                콤보 만들기 <span className="text-label font-normal text-muted-foreground">{mine.length ? `${mine.length}/${MINE_MAX}개` : "코치님이 알려 준 콤보를 넣어요"}</span>
              </p>
            {empty && <button type="button" onClick={() => setMine([mineCombo("JT")])} className="mb-3 min-h-[48px] w-full rounded-xl bg-secondary px-3 text-label font-bold text-foreground">원투부터 넣기</button>}
            <ComboMaker mine={mine} setMine={setMine} onHear={hear} selected={on.map((c) => c.id)} onToggle={flip} />
            {mine.length > 0 && <p className="text-label text-muted-foreground">부를 콤보 {on.length}개 · 체크한 콤보만 연습해요</p>}
            </div>
          </>
        )}

        <Segment label="빠르기" value={o.pace} list={PACE_LIST} help={paceHelp(o)} onPick={(pace) => patch({ pace })} />

        <details className="group rounded-2xl border border-border px-4">
          <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between text-body font-bold text-foreground [&::-webkit-details-marker]:hidden">구령 세부 설정<ChevronDown className="h-4 w-4 group-open:rotate-180" /></summary>
          <div className="space-y-4 pb-4">
            {o.menu === "yeonta" ? <Segment label="부르는 법" value={o.guide} list={GUIDES} help={GUIDE_HELP[o.guide]} onPick={(guide) => patch({ guide })} /> : !dodge && <Segment label="순서" value={o.order} list={ORDERS} help={ORDER_HELP[o.order]} onPick={(order) => patch({ order })} />}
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
          </div>
        </details>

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
        <button type="button" onClick={() => pickTab("saved")} className="min-h-[48px] w-full rounded-xl bg-secondary px-3 text-label font-bold text-foreground">이 설정을 내 루틴에 저장</button>
        </TabsContent>

        <TabsContent value="saved" className="mt-0 space-y-4">
          <div>
            <h2 className="text-title text-foreground">다시 하고 싶은 연습</h2>
            <p className="mt-1 text-label text-muted-foreground">{routines.length ? `저장한 루틴 ${routines.length}/${ROUTINE_MAX}개 · 불러온 뒤 시작을 눌러요.` : "아직 저장한 루틴이 없어요. 마음에 든 설정을 저장하면 다음에 바로 찾을 수 있어요."}</p>
          </div>
          <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
            <p className="text-label text-muted-foreground">콤보·속도·라운드를 이 기기에 저장해요. 이름을 비우면 지금 연습 이름으로 저장해요.</p>
            <label className="block text-label font-bold text-foreground">루틴 이름
              <input value={routineName} onChange={(e) => setRoutineName(e.target.value)} maxLength={24} placeholder={comboLine(o)} className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 font-normal focus:outline-none focus:ring-2 focus:ring-primary" />
            </label>
            <button type="button" onClick={saveCurrent} disabled={empty || savedAlready || routines.length >= ROUTINE_MAX} className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-secondary px-3 text-label font-bold text-foreground disabled:opacity-50">
              <Bookmark className="h-4 w-4" /> {savedAlready ? "이미 저장한 설정이에요" : routines.length >= ROUTINE_MAX ? "5개까지 저장할 수 있어요" : "지금 설정 저장"}
            </button>
            {routines.map((r) => (
              <div key={r.id} className="flex items-center gap-2 border-t border-border pt-2">
                <button type="button" aria-label={`${r.name} 불러오기`} onClick={() => { stop(); onRoutine(r); }} className="min-h-[48px] min-w-0 flex-1 text-left">
                  <span className="block truncate text-body font-bold text-foreground">{r.name}</span>
                  <span className="block text-label text-muted-foreground">{routineKey(r.o, r.s, r.mine) === selectedKey ? "선택됨 · " : ""}{settingsLine(r.s)}</span>
                </button>
                <button type="button" aria-label={`${r.name} 루틴 삭제`} onClick={() => {
                  if (storeRoutines(routines.filter((x) => x.id !== r.id))) toast.message("루틴을 지웠어요", { action: { label: "되돌리기", onClick: () => {
                    const latest = loadRoutines();
                    if (latest.some((x) => x.id === r.id)) return;
                    if (latest.length >= ROUTINE_MAX) { toast.message("루틴이 가득 찼어요. 하나를 뺀 뒤 다시 저장해 주세요"); return; }
                    storeRoutines([...latest, r]);
                  } } });
                }} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-secondary"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
          </div>

        {week.times > 0 && (
          <div className="rounded-2xl bg-secondary px-4 py-3">
            <p className="text-body font-bold text-foreground">이번 주 {week.times}번 함께했어요</p>
            <p className="mt-1 text-label text-muted-foreground">안내한 주먹 {week.punches.toLocaleString()}번 · 실제 타격 수를 측정한 기록은 아니에요</p>
          </div>
        )}

        </TabsContent>
      </div>

      <div className="w-full max-w-3xl self-center border-t border-border bg-background px-5 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-3">
        <div className="flex items-center justify-between gap-2 text-label">
          <p className="min-w-0 truncate font-bold text-foreground">{selectionName}</p>
          <span className="flex shrink-0 items-center gap-1 text-muted-foreground"><Timer className="h-4 w-4" />{total == null ? "멈출 때까지" : `총 ${durationText(total / 1000)}`}</span>
        </div>
        <div className="mb-1 flex min-h-[44px] items-center justify-between gap-2 text-label">
          <p className="min-w-0 text-muted-foreground" role="status">{voice === "ok" ? "준비·휴식 포함 시간이에요" : voice === "wait" ? "코치 목소리 준비 중…" : "목소리 연결이 늦어져요"}</p>
          {voice === "fail" ? <button type="button" onClick={() => void refreshVoice()} className="min-h-[44px] shrink-0 px-2 font-bold text-foreground">다시 받기</button> : <button type="button" disabled={empty} onClick={() => playing ? stop() : o.menu === "yeonta" ? hearSong() : on[0] && hear(on[0])} className="flex min-h-[44px] shrink-0 items-center gap-1.5 px-1 font-bold text-foreground disabled:opacity-40">{playing ? <Square className="h-4 w-4" /> : <Headphones className="h-4 w-4" />}{playing ? "그만 듣기" : "소리 확인"}</button>}
        </div>
        {voice === "fail" && <p className="mb-2 text-label text-muted-foreground">인터넷·미디어 음량을 확인해 주세요. 먼저 시작하면 글자로 안내하고, 목소리는 연결되면 나와요.</p>}
        <button
          type="button"
          onClick={() => {
            stop();
            onStart();
          }}
          disabled={empty || voice === "wait"}
          className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-foreground text-heading text-background transition-all active:scale-[0.99] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          {empty ? (
            "콤보를 먼저 만들어 주세요"
          ) : (
            <>
              <Play className="h-5 w-5 fill-current" /> {voice === "wait" ? "목소리 준비 중" : voice === "fail" ? "기다리지 않고 시작" : "시작"}
            </>
          )}
        </button>
      </div>
    </Tabs>
  );
};

export default ComboCallSetup;

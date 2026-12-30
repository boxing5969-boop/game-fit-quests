/**
 * 🌅 153마인드셋 「확언」 칸 — 예씨(Yessi)처럼 (2026-12-05 대표님 「예씨처럼 … 마이복서 153에 예씨의 모든 기능 삽입하자」)
 *   오늘의 확언(서버가 고른 그날의 한 줄 · 그날 첫 알림과 같은 글) · 다른 확언 · ♥ 즐겨찾기 · 그만 보기(숨기기) ·
 *   ▶ 1분 명상(153마인드셋 재생기) · 🖼 잠금화면 배경 만들기 · 📱 잠금화면처럼 보기(AffirmFullscreen) ·
 *   카테고리 카드(누르면 그 확언들을 넘겨 보기 · ✓ 는 오늘의 확언 · 알림에 섞기) · 확언 알림(시간 고르기 · 5개까지 · 기본 꺼짐) ·
 *   나만의 문구(확언 · 목표 · 감사 · 20개) · 숨긴 확언 되돌리기. 데이터 = lib/affirm153 · DB 20261205175521_affirm153.sql
 *   2026-12-06 대표님 「Craft Anything 방식으로 예씨 마이복서153 버전 복제」 — 공개 스토어 화면 8장(겉모습만)과 나란히 놓고
 *     빈 칸(잠금화면 보기 · 카테고리 카드 · 알림 시간 · 문구 종류 · 테마)을 채웠다. 예씨의 글 · 그림 · 테마 이름은 쓰지 않는다.
 *   153마인드셋 화면 안의 칸이라 같은 밤하늘 · 금빛 모양. 알림을 누르면 /myboxer/visualization?affirm=1 → 이 칸으로.
 *   2026-12-06 대표님 「예씨의 모든 기능이 다 들어가야 돼」 — 카테고리 11개(사랑 · 행복 · 건강 · 성공 · 동기부여 더함) ·
 *     나만의 문구 5종(확언 · 목표 · 명언 · 할 일 · 아이디어) · 감사 일기(하루 5줄 · 날짜별 · 이어 쓴 날) · 동물 테마(잠금화면처럼 보기).
 */
import { Suspense, useEffect, useMemo, useState } from "react";
import { lazyWithRetry } from "@/lib/lazyWithRetry";
import {
  Apple,
  BellRing,
  Brain,
  Check,
  EyeOff,
  Flame,
  Flower2,
  HandHeart,
  Heart,
  HeartPulse,
  ImageIcon,
  Loader2,
  Maximize2,
  NotebookPen,
  PenLine,
  Play,
  Plus,
  Repeat,
  RotateCw,
  ScrollText,
  Smile,
  Smartphone,
  Trophy,
  X,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { deniedHelp, usePushNotifications } from "@/hooks/usePushNotifications";
import { isIosApp } from "@/lib/iosApp";
import { isInAndroidApp } from "@/lib/androidApp";
import { affirmPublishableKey, androidAffirmIntent, getAffirmWidgetToken, showAndroidAffirm, syncAffirmWidget, type AffirmWidgetSync } from "@/lib/affirmWidget";
import type { MindSession } from "@/features/myboxer-visualization/visualizationContent";
import {
  AFFIRM_CATS,
  AFFIRM_CAT_LABEL,
  AFFIRM_DEFAULT_TIMES,
  AFFIRM_JOURNAL_DAY_MAX,
  AFFIRM_MINE_KINDS,
  AFFIRM_MINE_LEN,
  AFFIRM_MINE_MAX,
  AFFIRM_TIME_MAX,
  AFFIRM_TIME_OPTIONS,
  adoptServerTheme,
  affirmCandidates,
  affirmItemTitle,
  affirmListOf,
  affirmMindSession,
  affirmMineKindLabel,
  affirmTimeLabel,
  journalGroups,
  nextAffirm,
  useAffirmAction,
  useAffirmState,
  type AffirmCat,
  type AffirmItem,
  type AffirmMineKind,
  type AffirmState,
} from "@/lib/affirm153";

const AffirmWallpaperSheet = lazyWithRetry(() => import("./AffirmWallpaperSheet"));
const AffirmFullscreen = lazyWithRetry(() => import("./AffirmFullscreen"));

const CAT_ICON: Record<AffirmCat, LucideIcon> = {
  confidence: Flame,
  love: Flower2,
  happy: Smile,
  health: HeartPulse,
  steady: Repeat,
  diet: Apple,
  mental: Brain,
  thanks: HandHeart,
  success: Trophy,
  motive: Zap,
  proverb: ScrollText,
};

const chip = (on: boolean) =>
  cn(
    "rounded-full border px-3 py-1.5 text-label font-bold transition-colors active:scale-95 disabled:opacity-50",
    on ? "border-amber-300/70 bg-amber-400/15 text-amber-50" : "border-amber-200/10 text-amber-100/60",
  );

type Viewer = { list: AffirmItem[]; startId: string | null };

const AffirmSection = ({ onMeditate }: { onMeditate: (s: MindSession) => void }) => {
  const q = useAffirmState();
  const act = useAffirmAction();
  const push = usePushNotifications();
  const st = q.data;
  const list = useMemo(() => (st ? affirmCandidates(st) : []), [st]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const current: AffirmItem | null = list.find((x) => x.id === currentId) ?? list[0] ?? null;
  const [wpItem, setWpItem] = useState<AffirmItem | null>(null);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [mineText, setMineText] = useState("");
  const [mineKind, setMineKind] = useState<Exclude<AffirmMineKind, "thanks">>("affirm");
  const [showHidden, setShowHidden] = useState(false);

  // 오늘의 확언이 바뀌면(날짜가 넘어감) 처음으로
  useEffect(() => setCurrentId(null), [st?.today?.id]);
  // 새 기기 — 서버에 저장된 테마를 이 기기 테마로
  useEffect(() => adoptServerTheme(st?.theme), [st?.theme]);

  if (q.isLoading)
    return (
      <section id="affirm" className="flex items-center justify-center gap-2 rounded-3xl border border-amber-200/10 bg-black/30 py-10 text-label text-amber-100/60">
        <Loader2 className="h-4 w-4 animate-spin" /> 확언을 불러오는 중…
      </section>
    );
  if (q.isError || !st) return null; // 서버 함수가 아직 없으면 칸을 그리지 않는다

  const run = (a: Parameters<typeof act.mutate>[0], ok?: string) =>
    act.mutate(a, {
      onSuccess: () => ok && toast.success(ok),
      onError: (e) => toast.error((e as Error).message),
    });

  const isItem = !!current && current.cat !== "mine";
  const fav = !!current && st.favs.includes(current.id);
  const today = !!current && current.id === st.today?.id;
  const s = st.settings;
  const times = s.times.length ? s.times : [...AFFIRM_DEFAULT_TIMES];
  const save = (p: Partial<{ push_on: boolean; times: number[]; cats: AffirmCat[] }>, ok?: string) =>
    run({ kind: "settings", push_on: p.push_on ?? s.push_on, times: p.times ?? times, cats: p.cats ?? s.cats }, ok);

  const toggleCat = (c: AffirmCat) => {
    const has = s.cats.includes(c);
    if (has && s.cats.length === 1) return toast("카테고리는 하나 이상 섞어 주세요");
    save({ cats: has ? s.cats.filter((x) => x !== c) : [...s.cats, c] });
  };
  const togglePush = () => {
    const on = !s.push_on;
    // 휴대폰 알림이 아직 꺼져 있으면 같은 누름에서 바로 켠다(아이폰은 await 앞에서 불러야 권한 창이 뜬다)
    if (on && push.state?.kind === "off") push.enable();
    save({ push_on: on }, on ? "확언 알림을 켰어요" : "확언 알림을 껐어요");
  };
  const removeTime = (t: number) => {
    if (times.length === 1) return toast("알림 시간은 하나 이상 있어야 해요");
    save({ times: times.filter((x) => x !== t) });
  };
  const addTime = (t: number) => {
    if (!t || times.includes(t)) return;
    if (times.length >= AFFIRM_TIME_MAX) return toast(`알림 시간은 ${AFFIRM_TIME_MAX}개까지예요`);
    save({ times: [...times, t].sort((a, b) => a - b) }, `${affirmTimeLabel(t)} 알림을 더했어요`);
  };
  const addMine = () => {
    const t = mineText.trim();
    if (t.length < 2) return toast("두 글자 이상 적어 주세요");
    act.mutate(
      { kind: "mineAdd", text: t, mineKind },
      {
        onSuccess: () => {
          setMineText("");
          toast.success(`「${affirmMineKindLabel(mineKind)}」 넣었어요 · 오늘의 확언과 알림에 섞여 나와요`);
        },
        onError: (e) => toast.error((e as Error).message),
      },
    );
  };
  const openViewer = (l: AffirmItem[], startId: string | null) => {
    if (!l.length) return toast("아직 넘겨 볼 확언이 없어요");
    setViewer({ list: l, startId });
  };

  const hiddenItems = st.hidden.map((id) => st.items.find((i) => i.id === id)).filter((i): i is AffirmItem => !!i);
  const countOf = (c: AffirmCat) => affirmListOf(st, c).length;

  return (
    <section id="affirm" className="scroll-mt-4 space-y-3">
      <div className="flex items-baseline justify-between px-1">
        <p className="text-label font-black text-amber-200/60">확언</p>
        <p className="text-micro text-amber-200/45">휴대폰을 볼 때마다 좋은 말 한 줄</p>
      </div>

      {/* 오늘의 확언 */}
      <div
        className="relative overflow-hidden rounded-3xl border border-amber-200/15 p-5"
        style={{ background: "linear-gradient(135deg, rgba(251,191,36,0.16) 0%, rgba(180,83,9,0.12) 55%, rgba(0,0,0,0.35) 100%)" }}
      >
        <div className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full opacity-50 blur-2xl" style={{ background: "radial-gradient(circle, #fbbf24 0%, transparent 70%)" }} aria-hidden />
        <div className="relative flex items-center justify-between gap-2">
          <p className="text-micro font-black tracking-wide text-amber-200/85">
            {today ? "오늘의 확언" : "확언"}
            {current ? ` · ${affirmItemTitle(current)}` : ""}
          </p>
          {current && (
            <button
              type="button"
              onClick={() => openViewer(list, current.id)}
              aria-label="잠금화면처럼 크게 보기"
              className="inline-flex h-8 items-center gap-1 rounded-full bg-black/30 px-2.5 text-micro font-bold text-amber-50 active:scale-95"
            >
              <Maximize2 className="h-3.5 w-3.5" /> 크게 보기
            </button>
          )}
        </div>
        {current ? (
          <p className="relative mt-2 break-keep text-title font-black leading-snug text-amber-50" aria-live="polite">
            {current.text}
          </p>
        ) : (
          <p className="relative mt-2 text-body font-bold text-amber-100/70">보여 줄 확언이 없어요 · 카테고리를 더 섞거나 숨긴 확언을 되돌려 주세요</p>
        )}

        {current && (
          <>
            <div className="relative mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => onMeditate(affirmMindSession(current.text))}
                className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl text-label font-black text-[#1a1206] active:scale-[0.98]"
                style={{ background: "linear-gradient(90deg, #fde68a, #f59e0b)" }}
              >
                <Play className="h-4 w-4" /> 1분 명상
              </button>
              <button
                type="button"
                onClick={() => setWpItem(current)}
                className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-200/25 bg-black/30 text-label font-black text-amber-50 active:scale-[0.98]"
              >
                <ImageIcon className="h-4 w-4" /> 잠금화면 배경
              </button>
            </div>
            <div className="relative mt-2 flex items-center gap-1">
              {isItem && (
                <button
                  type="button"
                  aria-pressed={fav}
                  disabled={act.isPending}
                  onClick={() => run({ kind: "mark", item: current.id, mark: fav ? "none" : "fav" }, fav ? undefined : "즐겨찾기에 넣었어요")}
                  className="inline-flex h-9 items-center gap-1 rounded-full px-3 text-label font-bold text-amber-100/80 active:scale-95 disabled:opacity-50"
                >
                  <Heart className={cn("h-4 w-4", fav && "fill-rose-400 text-rose-400")} /> {fav ? "즐겨찾기 됨" : "즐겨찾기"}
                </button>
              )}
              {isItem && (
                <button
                  type="button"
                  disabled={act.isPending}
                  onClick={() => {
                    const next = nextAffirm(list, current.id);
                    run({ kind: "mark", item: current.id, mark: "hide" }, "이 확언은 이제 안 보여요");
                    if (next && next.id !== current.id) setCurrentId(next.id);
                  }}
                  className="inline-flex h-9 items-center gap-1 rounded-full px-3 text-label font-bold text-amber-100/60 active:scale-95 disabled:opacity-50"
                >
                  <EyeOff className="h-4 w-4" /> 그만 보기
                </button>
              )}
              <button
                type="button"
                onClick={() => setCurrentId(nextAffirm(list, current.id)?.id ?? null)}
                disabled={list.length < 2}
                className="ml-auto inline-flex h-9 items-center gap-1 rounded-full bg-black/30 px-3 text-label font-bold text-amber-50 active:scale-95 disabled:opacity-40"
              >
                <RotateCw className="h-4 w-4" /> 다른 확언
              </button>
            </div>
          </>
        )}
      </div>

      {/* 카테고리 카드 — 누르면 그 확언들을 넘겨 보기 · ✓ = 오늘의 확언 · 알림에 섞기 */}
      <div className="rounded-3xl border border-amber-200/10 bg-black/30 p-4">
        <p className="text-label font-bold text-amber-50">테마별 확언</p>
        <p className="text-micro text-amber-200/55">카드를 누르면 넘겨 보기 · ✓ 는 오늘의 확언과 알림에 섞여요</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => openViewer(affirmListOf(st, "favs"), null)}
            className="flex items-center gap-2.5 rounded-2xl border border-rose-300/20 bg-rose-400/10 p-3 text-left active:scale-[0.98]"
          >
            <Heart className="h-5 w-5 shrink-0 fill-rose-400 text-rose-400" />
            <span className="min-w-0">
              <span className="block text-label font-black text-amber-50">즐겨찾기</span>
              <span className="block text-micro text-amber-200/55">{st.favs.length}개</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => openViewer(affirmListOf(st, "mine"), null)}
            className="flex items-center gap-2.5 rounded-2xl border border-amber-200/15 bg-amber-400/10 p-3 text-left active:scale-[0.98]"
          >
            <PenLine className="h-5 w-5 shrink-0 text-amber-300" />
            <span className="min-w-0">
              <span className="block text-label font-black text-amber-50">나만의 문구</span>
              <span className="block text-micro text-amber-200/55">{st.mine.length}개</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => openViewer(affirmListOf(st, "journal"), null)}
            className="col-span-2 flex items-center gap-2.5 rounded-2xl border border-emerald-300/20 bg-emerald-400/10 p-3 text-left active:scale-[0.98]"
          >
            <NotebookPen className="h-5 w-5 shrink-0 text-emerald-300" />
            <span className="min-w-0">
              <span className="block text-label font-black text-amber-50">감사 일기</span>
              <span className="block text-micro text-amber-200/55">
                {st.journal.length}줄{st.journalStreak > 0 ? ` · ${st.journalStreak}일째 이어 쓰는 중` : ""}
              </span>
            </span>
          </button>
          {AFFIRM_CATS.map((c) => {
            const Icon = CAT_ICON[c];
            const on = s.cats.includes(c);
            return (
              <div key={c} className={cn("relative rounded-2xl border p-3", on ? "border-amber-300/30 bg-amber-400/[0.07]" : "border-amber-200/10 bg-black/20")}>
                <button type="button" onClick={() => openViewer(affirmListOf(st, c), null)} className="flex w-full items-center gap-2.5 pr-8 text-left active:scale-[0.98]">
                  <Icon className={cn("h-5 w-5 shrink-0", on ? "text-amber-300" : "text-amber-100/40")} />
                  <span className="min-w-0">
                    <span className="block text-label font-black text-amber-50">{AFFIRM_CAT_LABEL[c]}</span>
                    <span className="block text-micro text-amber-200/55">{countOf(c)}개</span>
                  </span>
                </button>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  aria-label={`${AFFIRM_CAT_LABEL[c]} 섞기`}
                  disabled={act.isPending}
                  onClick={() => toggleCat(c)}
                  className={cn(
                    "absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full border-2 active:scale-90 disabled:opacity-50",
                    on ? "border-amber-400 bg-amber-400 text-[#1a1206]" : "border-amber-200/30",
                  )}
                >
                  {on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* 확언 알림 — 잠금화면에 뜬다 */}
      <div className="rounded-3xl border border-amber-200/10 bg-black/30 p-4">
        <button type="button" role="switch" aria-checked={s.push_on} disabled={act.isPending} onClick={togglePush} className="flex w-full items-center gap-3 text-left disabled:opacity-60">
          <BellRing className="h-5 w-5 shrink-0 text-amber-300" />
          <span className="min-w-0 flex-1">
            <span className="block text-body font-black text-amber-50">확언 알림</span>
            <span className="block text-micro text-amber-200/60">고른 시간에 휴대폰 알림으로 · 잠금화면에 떠요</span>
          </span>
          <span className={cn("relative h-7 w-12 shrink-0 rounded-full transition-colors", s.push_on ? "bg-amber-400" : "bg-white/15")} aria-hidden>
            <span className={cn("absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform", s.push_on ? "translate-x-[22px]" : "translate-x-0.5")} />
          </span>
        </button>
        {s.push_on && (
          <div className="mt-3 space-y-2">
            <div className="flex flex-wrap gap-2">
              {times.map((t) => (
                <span key={t} className="inline-flex items-center gap-1 rounded-full border border-amber-300/50 bg-amber-400/15 py-1 pl-3 pr-1 text-label font-bold text-amber-50">
                  {affirmTimeLabel(t)}
                  <button
                    type="button"
                    aria-label={`${affirmTimeLabel(t)} 알림 빼기`}
                    disabled={act.isPending}
                    onClick={() => removeTime(t)}
                    className="flex h-6 w-6 items-center justify-center rounded-full text-amber-100/70 active:scale-90"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
            </div>
            {times.length < AFFIRM_TIME_MAX && (
              <label className="flex items-center gap-2 text-micro text-amber-200/60">
                <Plus className="h-4 w-4 text-amber-300" />
                <select
                  aria-label="알림 시간 더하기"
                  value=""
                  disabled={act.isPending}
                  onChange={(e) => addTime(Number(e.target.value))}
                  className="h-9 rounded-xl border border-amber-200/15 bg-black/40 px-2 text-label font-bold text-amber-50 focus:outline-none"
                >
                  <option value="">시간 더하기</option>
                  {AFFIRM_TIME_OPTIONS.filter((t) => !times.includes(t)).map((t) => (
                    <option key={t} value={t}>
                      {affirmTimeLabel(t)}
                    </option>
                  ))}
                </select>
                <span>밤 10시 ~ 아침 6시는 보내지 않아요</span>
              </label>
            )}
          </div>
        )}
        {s.push_on && push.state && push.state.kind !== "on" && (
          <div className="mt-3 rounded-2xl bg-amber-400/10 px-3 py-2.5 text-micro leading-relaxed text-amber-100/85">
            {push.state.kind === "off" ? (
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1">휴대폰 알림이 꺼져 있어서 아직 잠금화면에 안 떠요</span>
                <button type="button" onClick={() => push.enable()} disabled={!!push.busy} className="shrink-0 rounded-full bg-amber-400 px-3 py-1.5 text-label font-black text-[#1a1206] active:scale-95 disabled:opacity-50">
                  알림 켜기
                </button>
              </div>
            ) : push.state.kind === "denied" ? (
              <span>휴대폰 알림이 막혀 있어요. {deniedHelp()}</span>
            ) : push.state.why === "ios-install" ? (
              <span>아이폰은 홈 화면 앱에서 알림을 받아요 · 사파리 공유 버튼 → 홈 화면에 추가 → 그 앱에서 알림 켜기</span>
            ) : (
              <span>이 기기 · 브라우저에서는 휴대폰 알림을 받을 수 없어요 · 안드로이드는 크롬, 아이폰은 마이복서153 앱에서 켜 주세요</span>
            )}
          </div>
        )}
      </div>

      {/* 나만의 문구 — 확언 · 목표 · 명언 · 할 일 · 아이디어 */}
      <div className="rounded-3xl border border-amber-200/10 bg-black/30 p-4">
        <p className="text-label font-bold text-amber-50">나만의 문구</p>
        <p className="text-micro text-amber-200/55">직접 쓴 말도 오늘의 확언 · 알림에 섞여 나와요 ({st.mine.length}/{AFFIRM_MINE_MAX})</p>
        {st.mine.length > 0 && (
          <ul className="mt-2 space-y-1.5">
            {st.mine.map((m) => (
              <li key={m.id} className="flex items-center gap-2 rounded-xl bg-black/30 px-3 py-2">
                <span className="shrink-0 rounded-full bg-amber-400/15 px-2 py-0.5 text-micro font-bold text-amber-200">{affirmMineKindLabel(m.kind)}</span>
                <button type="button" onClick={() => setCurrentId(m.id)} className="min-w-0 flex-1 break-keep text-left text-label font-bold text-amber-50">
                  {m.text}
                </button>
                <button
                  type="button"
                  aria-label="이 문구 지우기"
                  disabled={act.isPending}
                  onClick={() => run({ kind: "mineRemove", id: m.id }, "지웠어요")}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-amber-100/50 active:scale-95"
                >
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {st.mine.length < AFFIRM_MINE_MAX && (
          <>
            <div className="mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label="문구 종류">
              {AFFIRM_MINE_KINDS.map((k) => (
                <button key={k.kind} type="button" role="radio" aria-checked={mineKind === k.kind} onClick={() => setMineKind(k.kind)} className={chip(mineKind === k.kind)}>
                  {k.label}
                </button>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              <input
                value={mineText}
                onChange={(e) => setMineText(e.target.value.slice(0, AFFIRM_MINE_LEN))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) addMine();
                }}
                placeholder={AFFIRM_MINE_KINDS.find((k) => k.kind === mineKind)?.hint}
                aria-label="나만의 문구"
                className="h-11 min-w-0 flex-1 rounded-xl border border-amber-200/15 bg-black/40 px-3 text-label text-amber-50 placeholder:text-amber-200/30 focus:border-amber-300/60 focus:outline-none"
              />
              <button
                type="button"
                onClick={addMine}
                disabled={act.isPending || mineText.trim().length < 2}
                aria-label="나만의 문구 넣기"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-[#1a1206] active:scale-95 disabled:opacity-40"
              >
                <Plus className="h-5 w-5" />
              </button>
            </div>
          </>
        )}
      </div>

      <JournalCard st={st} busy={act.isPending} run={run} onPick={(id) => setCurrentId(id)} />

      {isIosApp() && <WidgetCard />}
      {!isIosApp() && isInAndroidApp() && showAndroidAffirm() && <AndroidAffirmCard />}

      {/* 숨긴 확언 */}
      {hiddenItems.length > 0 && (
        <button type="button" aria-expanded={showHidden} onClick={() => setShowHidden((v) => !v)} className={chip(showHidden)}>
          숨긴 확언 {hiddenItems.length}
        </button>
      )}
      {showHidden && hiddenItems.length > 0 && (
        <ul className="space-y-1.5">
          {hiddenItems.map((i) => (
            <li key={i.id} className="flex items-center gap-2 rounded-xl border border-amber-200/10 bg-black/30 px-3 py-2">
              <span className="min-w-0 flex-1 break-keep text-label text-amber-100/60">{i.text}</span>
              <button
                type="button"
                disabled={act.isPending}
                onClick={() => run({ kind: "mark", item: i.id, mark: "none" }, "다시 보여요")}
                className="shrink-0 rounded-full border border-amber-200/20 px-3 py-1 text-label font-bold text-amber-50 active:scale-95"
              >
                다시 보기
              </button>
            </li>
          ))}
        </ul>
      )}

      {viewer && (
        <Suspense fallback={null}>
          <AffirmFullscreen
            list={viewer.list}
            startId={viewer.startId}
            favs={st.favs}
            onFav={(item, on) => run({ kind: "mark", item: item.id, mark: on ? "fav" : "none" }, on ? "즐겨찾기에 넣었어요" : undefined)}
            onWallpaper={(item) => {
              setViewer(null);
              setWpItem(item);
            }}
            onClose={() => setViewer(null)}
          />
        </Suspense>
      )}
      {wpItem && (
        <Suspense fallback={null}>
          <AffirmWallpaperSheet open={!!wpItem} text={wpItem.text} onClose={() => setWpItem(null)} />
        </Suspense>
      )}
    </section>
  );
};

/** 잠금화면 · 홈 위젯 (아이폰 앱에서만 · 2026-12-06 2단계) — 열쇠를 넘기고 붙이는 법 안내 */
const WidgetCard = () => {
  const [state, setState] = useState<AffirmWidgetSync | "wait">("wait");
  useEffect(() => {
    let alive = true;
    syncAffirmWidget().then((r) => alive && setState(r));
    return () => {
      alive = false;
    };
  }, []);
  return (
    <div className="rounded-3xl border border-amber-200/10 bg-black/30 p-4">
      <div className="flex items-center gap-3">
        <Smartphone className="h-5 w-5 shrink-0 text-amber-300" />
        <span className="min-w-0 flex-1">
          <span className="block text-body font-black text-amber-50">잠금화면 위젯</span>
          <span className="block text-micro text-amber-200/60">휴대폰을 켤 때마다 시계 아래에 오늘의 확언이 보여요</span>
        </span>
      </div>
      {state === "ok" ? (
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-micro leading-relaxed text-amber-100/85">
          <li>잠금화면을 길게 누르기 → 「사용자화」 → 잠금 화면</li>
          <li>시계 아래 「위젯 추가」 → 마이복서153 → 「153 확언」</li>
          <li>홈 화면은 빈 곳을 길게 누르기 → 왼쪽 위 + → 마이복서153</li>
        </ol>
      ) : state === "unsupported" ? (
        <p className="mt-3 text-micro leading-relaxed text-amber-100/80">마이복서153 앱을 새 판으로 업데이트하면 쓸 수 있어요</p>
      ) : state === "error" ? (
        <button type="button" onClick={() => syncAffirmWidget(true).then(setState)} className={cn(chip(false), "mt-3")}>
          위젯 연결 다시 하기
        </button>
      ) : null}
    </div>
  );
};

/**
 * 알림창 확언 · 홈 위젯 (구글 플레이 앱에서만 · 2026-12-06 3단계 · 대표님 「알림창 고정 + 홈 위젯」)
 *   열쇠를 미리 받아 두고, 누르는 순간 앱(AffirmSetupActivity)으로 넘긴다(누름 없이 앱을 열면 크롬이 막는다).
 *   앱이 옛 판이면 구글 플레이로 가서 업데이트. 켰는지는 이 기기에 기억해 단추 글만 바꾼다.
 */
const ANDROID_AFFIRM_KEY = "mb153.affirm.android";
const AndroidAffirmCard = () => {
  const [token, setToken] = useState<string | null>(null);
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(ANDROID_AFFIRM_KEY) === "on";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    let alive = true;
    getAffirmWidgetToken().then((t) => alive && setToken(t));
    return () => {
      alive = false;
    };
  }, []);
  const remember = (v: boolean) => {
    setOn(v);
    try {
      localStorage.setItem(ANDROID_AFFIRM_KEY, v ? "on" : "off");
    } catch {
      /* 저장이 막힌 기기 */
    }
  };
  const key = affirmPublishableKey();
  return (
    <div className="rounded-3xl border border-amber-200/10 bg-black/30 p-4">
      <div className="flex items-center gap-3">
        <Smartphone className="h-5 w-5 shrink-0 text-amber-300" />
        <span className="min-w-0 flex-1">
          <span className="block text-body font-black text-amber-50">알림창 확언 · 홈 위젯</span>
          <span className="block text-micro text-amber-200/60">알림창에 늘 떠 있고 휴대폰을 켜면 잠금화면에 보여요 · 한 시간마다 바뀌어요</span>
        </span>
      </div>
      <div className="mt-3 flex gap-2">
        <a
          href={token && key ? androidAffirmIntent({ token, key }) : undefined}
          aria-disabled={!token || !key}
          onClick={() => token && key && remember(true)}
          className={cn(
            "flex h-11 flex-1 items-center justify-center rounded-xl text-label font-black text-[#1a1206] active:scale-[0.98]",
            !token || !key ? "pointer-events-none opacity-50" : "",
          )}
          style={{ background: "linear-gradient(90deg, #fde68a, #f59e0b)" }}
        >
          {on ? "알림창 확언 다시 연결" : "알림창 확언 켜기"}
        </a>
        {on && (
          <a
            href={androidAffirmIntent("off")}
            onClick={() => remember(false)}
            className="flex h-11 items-center justify-center rounded-xl border border-amber-200/25 bg-black/30 px-4 text-label font-black text-amber-50 active:scale-[0.98]"
          >
            끄기
          </a>
        )}
      </div>
      <p className="mt-2 text-micro leading-relaxed text-amber-100/70">
        홈 위젯은 홈 화면 빈 곳을 길게 누르기 → 위젯 → 마이복서153 「153 확언」 · 구글 플레이에서 앱을 최신 판으로 업데이트해야 보여요
      </p>
    </div>
  );
};

/** 감사 일기 — 예씨의 감사일기 자리: 하루 5줄 · 날짜별로 쌓이고 · 이어 쓴 날 · 최근 20줄은 오늘의 확언 · 알림에 섞인다 */
const JournalCard = ({
  st,
  busy,
  run,
  onPick,
}: {
  st: AffirmState;
  busy: boolean;
  run: (a: { kind: "mineAdd"; text: string; mineKind: AffirmMineKind } | { kind: "mineRemove"; id: string }, ok?: string) => void;
  onPick: (id: string) => void;
}) => {
  const [text, setText] = useState("");
  const [all, setAll] = useState(false);
  const groups = useMemo(() => journalGroups(st.journal, st.day), [st.journal, st.day]);
  const todayCount = st.journal.filter((j) => j.day === st.day).length;
  const shown = all ? groups : groups.slice(0, 4);
  const add = () => {
    const t = text.trim();
    if (t.length < 2) return toast("두 글자 이상 적어 주세요");
    run({ kind: "mineAdd", text: t, mineKind: "thanks" }, "감사 일기에 적었어요");
    setText("");
  };
  return (
    <div className="rounded-3xl border border-emerald-300/15 bg-black/30 p-4">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-label font-bold text-amber-50">감사 일기</p>
        <p className="text-micro font-bold text-emerald-200/80">
          {st.journalStreak > 0 ? `${st.journalStreak}일째 · ` : ""}모두 {st.journalDays}일
        </p>
      </div>
      <p className="text-micro text-amber-200/55">
        오늘 고마웠던 일 한 줄 · 쓴 감사는 오늘의 확언과 알림에도 섞여요 (오늘 {todayCount}/{AFFIRM_JOURNAL_DAY_MAX})
      </p>
      {todayCount < AFFIRM_JOURNAL_DAY_MAX && (
        <div className="mt-2 flex gap-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, AFFIRM_MINE_LEN))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) add();
            }}
            placeholder="예) 오늘 같이 운동한 동료가 있어 고마웠다"
            aria-label="감사 일기 한 줄"
            className="h-11 min-w-0 flex-1 rounded-xl border border-emerald-200/15 bg-black/40 px-3 text-label text-amber-50 placeholder:text-amber-200/30 focus:border-emerald-300/60 focus:outline-none"
          />
          <button
            type="button"
            onClick={add}
            disabled={busy || text.trim().length < 2}
            aria-label="감사 일기 적기"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-400 text-[#06231a] active:scale-95 disabled:opacity-40"
          >
            <Plus className="h-5 w-5" />
          </button>
        </div>
      )}
      {shown.length > 0 && (
        <div className="mt-3 space-y-3">
          {shown.map((g) => (
            <div key={g.day}>
              <p className="text-micro font-black text-emerald-200/80">{g.label}</p>
              <ul className="mt-1 space-y-1.5">
                {g.entries.map((j) => (
                  <li key={j.id} className="flex items-center gap-2 rounded-xl bg-black/30 px-3 py-2">
                    <button type="button" onClick={() => onPick(j.id)} className="min-w-0 flex-1 break-keep text-left text-label font-bold text-amber-50">
                      {j.text}
                    </button>
                    <button
                      type="button"
                      aria-label="이 감사 지우기"
                      disabled={busy}
                      onClick={() => run({ kind: "mineRemove", id: j.id }, "지웠어요")}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-amber-100/50 active:scale-95"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {groups.length > 4 && (
        <button type="button" aria-expanded={all} onClick={() => setAll((v) => !v)} className={cn(chip(all), "mt-3")}>
          {all ? "접기" : `지난 감사 더 보기 (${groups.length - 4}일)`}
        </button>
      )}
    </div>
  );
};

export default AffirmSection;

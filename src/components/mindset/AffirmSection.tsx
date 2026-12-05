/**
 * 🌅 153마인드셋 「확언」 칸 — 예씨(Yessi)처럼 (2026-12-05 대표님 「예씨처럼 … 마이복서 153에 예씨의 모든 기능 삽입하자」)
 *   오늘의 확언(서버가 고른 그날의 한 줄 · 아침 알림과 같은 글) · 다른 확언 · ♥ 즐겨찾기 · 그만 보기(숨기기) ·
 *   ▶ 1분 명상(153마인드셋 재생기) · 🖼 잠금화면 배경 만들기 · 카테고리 · 확언 알림(아침 · 점심 · 밤, 기본 꺼짐) ·
 *   나만의 확언(20개) · 즐겨찾기 · 숨긴 확언 되돌리기. 데이터 = lib/affirm153 · DB 20261206005628_affirm153.sql
 *   153마인드셋 화면 안의 칸이라 같은 밤하늘 · 금빛 모양. 알림을 누르면 /myboxer/visualization?affirm=1 → 이 칸으로.
 */
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { BellRing, EyeOff, Heart, ImageIcon, Loader2, Play, Plus, RotateCw, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { deniedHelp, usePushNotifications } from "@/hooks/usePushNotifications";
import type { MindSession } from "@/features/myboxer-visualization/visualizationContent";
import {
  AFFIRM_CATS,
  AFFIRM_CAT_LABEL,
  AFFIRM_MINE_LEN,
  AFFIRM_MINE_MAX,
  AFFIRM_SLOTS,
  affirmCandidates,
  affirmMindSession,
  nextAffirm,
  useAffirmAction,
  useAffirmState,
  type AffirmCat,
  type AffirmItem,
} from "@/lib/affirm153";

const AffirmWallpaperSheet = lazy(() => import("./AffirmWallpaperSheet"));

const chip = (on: boolean) =>
  cn(
    "rounded-full border px-3 py-1.5 text-label font-bold transition-colors active:scale-95 disabled:opacity-50",
    on ? "border-amber-300/70 bg-amber-400/15 text-amber-50" : "border-amber-200/10 text-amber-100/60",
  );

const AffirmSection = ({ onMeditate }: { onMeditate: (s: MindSession) => void }) => {
  const q = useAffirmState();
  const act = useAffirmAction();
  const push = usePushNotifications();
  const st = q.data;
  const list = useMemo(() => (st ? affirmCandidates(st) : []), [st]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const current: AffirmItem | null = list.find((x) => x.id === currentId) ?? list[0] ?? null;
  const [wpOpen, setWpOpen] = useState(false);
  const [mineText, setMineText] = useState("");
  const [open, setOpen] = useState<"favs" | "hidden" | null>(null);

  // 오늘의 확언이 바뀌면(날짜가 넘어감) 처음으로
  useEffect(() => setCurrentId(null), [st?.today?.id]);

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

  const toggleCat = (c: AffirmCat) => {
    const has = s.cats.includes(c);
    if (has && s.cats.length === 1) return toast("카테고리는 하나 이상 골라 주세요");
    const cats = has ? s.cats.filter((x) => x !== c) : [...s.cats, c];
    run({ kind: "settings", push_on: s.push_on, slots: s.slots, cats });
  };
  const togglePush = () => {
    const on = !s.push_on;
    // 휴대폰 알림이 아직 꺼져 있으면 같은 누름에서 바로 켠다(아이폰은 await 앞에서 불러야 권한 창이 뜬다)
    if (on && push.state?.kind === "off") push.enable();
    run(
      { kind: "settings", push_on: on, slots: s.slots.length ? s.slots : [1, 2, 3], cats: s.cats },
      on ? "확언 알림을 켰어요" : "확언 알림을 껐어요",
    );
  };
  const toggleSlot = (slot: number) => {
    const has = s.slots.includes(slot);
    if (has && s.slots.length === 1) return toast("알림 시간은 하나 이상 골라 주세요");
    const slots = has ? s.slots.filter((x) => x !== slot) : [...s.slots, slot].sort();
    run({ kind: "settings", push_on: s.push_on, slots, cats: s.cats });
  };
  const addMine = () => {
    const t = mineText.trim();
    if (t.length < 2) return toast("두 글자 이상 적어 주세요");
    act.mutate(
      { kind: "mineAdd", text: t },
      {
        onSuccess: () => {
          setMineText("");
          toast.success("나만의 확언을 넣었어요 · 알림에도 섞여 나와요");
        },
        onError: (e) => toast.error((e as Error).message),
      },
    );
  };

  const favItems = st.favs.map((id) => st.items.find((i) => i.id === id)).filter((i): i is AffirmItem => !!i);
  const hiddenItems = st.hidden.map((id) => st.items.find((i) => i.id === id)).filter((i): i is AffirmItem => !!i);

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
        <p className="relative text-micro font-black tracking-wide text-amber-200/85">
          {today ? "오늘의 확언" : "확언"}
          {current ? ` · ${AFFIRM_CAT_LABEL[current.cat]}` : ""}
        </p>
        {current ? (
          <p className="relative mt-2 break-keep text-title font-black leading-snug text-amber-50" aria-live="polite">
            {current.text}
          </p>
        ) : (
          <p className="relative mt-2 text-body font-bold text-amber-100/70">보여 줄 확언이 없어요 · 카테고리를 더 고르거나 숨긴 확언을 되돌려 주세요</p>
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
                onClick={() => setWpOpen(true)}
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

      {/* 카테고리 */}
      <div className="rounded-3xl border border-amber-200/10 bg-black/30 p-4">
        <p className="text-label font-bold text-amber-50">보고 싶은 확언</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {AFFIRM_CATS.map((c) => (
            <button key={c} type="button" aria-pressed={s.cats.includes(c)} disabled={act.isPending} onClick={() => toggleCat(c)} className={chip(s.cats.includes(c))}>
              {AFFIRM_CAT_LABEL[c]}
            </button>
          ))}
        </div>
      </div>

      {/* 확언 알림 — 잠금화면에 뜬다 */}
      <div className="rounded-3xl border border-amber-200/10 bg-black/30 p-4">
        <button type="button" role="switch" aria-checked={s.push_on} disabled={act.isPending} onClick={togglePush} className="flex w-full items-center gap-3 text-left disabled:opacity-60">
          <BellRing className="h-5 w-5 shrink-0 text-amber-300" />
          <span className="min-w-0 flex-1">
            <span className="block text-body font-black text-amber-50">확언 알림</span>
            <span className="block text-micro text-amber-200/60">정한 시간에 휴대폰 알림으로 · 잠금화면에 떠요</span>
          </span>
          <span className={cn("relative h-7 w-12 shrink-0 rounded-full transition-colors", s.push_on ? "bg-amber-400" : "bg-white/15")} aria-hidden>
            <span className={cn("absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform", s.push_on ? "translate-x-[22px]" : "translate-x-0.5")} />
          </span>
        </button>
        {s.push_on && (
          <div className="mt-3 flex flex-wrap gap-2">
            {AFFIRM_SLOTS.map((t) => (
              <button key={t.slot} type="button" aria-pressed={s.slots.includes(t.slot)} disabled={act.isPending} onClick={() => toggleSlot(t.slot)} className={chip(s.slots.includes(t.slot))}>
                {t.label} {t.time}
              </button>
            ))}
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

      {/* 나만의 확언 */}
      <div className="rounded-3xl border border-amber-200/10 bg-black/30 p-4">
        <p className="text-label font-bold text-amber-50">나만의 확언 · 목표</p>
        <p className="text-micro text-amber-200/55">직접 쓴 말도 오늘의 확언 · 알림에 섞여 나와요 ({st.mine.length}/{AFFIRM_MINE_MAX})</p>
        {st.mine.length > 0 && (
          <ul className="mt-2 space-y-1.5">
            {st.mine.map((m) => (
              <li key={m.id} className="flex items-center gap-2 rounded-xl bg-black/30 px-3 py-2">
                <button type="button" onClick={() => setCurrentId(m.id)} className="min-w-0 flex-1 break-keep text-left text-label font-bold text-amber-50">
                  {m.text}
                </button>
                <button
                  type="button"
                  aria-label="이 확언 지우기"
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
          <div className="mt-2 flex gap-2">
            <input
              value={mineText}
              onChange={(e) => setMineText(e.target.value.slice(0, AFFIRM_MINE_LEN))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) addMine();
              }}
              placeholder="예) 나는 올해 블루리그에 간다"
              aria-label="나만의 확언"
              className="h-11 min-w-0 flex-1 rounded-xl border border-amber-200/15 bg-black/40 px-3 text-label text-amber-50 placeholder:text-amber-200/30 focus:border-amber-300/60 focus:outline-none"
            />
            <button
              type="button"
              onClick={addMine}
              disabled={act.isPending || mineText.trim().length < 2}
              aria-label="나만의 확언 넣기"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-[#1a1206] active:scale-95 disabled:opacity-40"
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>
        )}
      </div>

      {/* 즐겨찾기 · 숨긴 확언 */}
      {(favItems.length > 0 || hiddenItems.length > 0) && (
        <div className="flex gap-2">
          {favItems.length > 0 && (
            <button type="button" aria-expanded={open === "favs"} onClick={() => setOpen(open === "favs" ? null : "favs")} className={chip(open === "favs")}>
              ♥ 즐겨찾기 {favItems.length}
            </button>
          )}
          {hiddenItems.length > 0 && (
            <button type="button" aria-expanded={open === "hidden"} onClick={() => setOpen(open === "hidden" ? null : "hidden")} className={chip(open === "hidden")}>
              숨긴 확언 {hiddenItems.length}
            </button>
          )}
        </div>
      )}
      {open === "favs" && favItems.length > 0 && (
        <ul className="space-y-1.5">
          {favItems.map((i) => (
            <li key={i.id} className="flex items-center gap-2 rounded-xl border border-amber-200/10 bg-black/30 px-3 py-2">
              <button type="button" onClick={() => setCurrentId(i.id)} className="min-w-0 flex-1 break-keep text-left text-label font-bold text-amber-50">
                {i.text}
              </button>
              <button
                type="button"
                aria-label="즐겨찾기 빼기"
                disabled={act.isPending}
                onClick={() => run({ kind: "mark", item: i.id, mark: "none" })}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full active:scale-95"
              >
                <Heart className="h-4 w-4 fill-rose-400 text-rose-400" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {open === "hidden" && hiddenItems.length > 0 && (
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

      {wpOpen && current && (
        <Suspense fallback={null}>
          <AffirmWallpaperSheet open={wpOpen} text={current.text} onClose={() => setWpOpen(false)} />
        </Suspense>
      )}
    </section>
  );
};

export default AffirmSection;

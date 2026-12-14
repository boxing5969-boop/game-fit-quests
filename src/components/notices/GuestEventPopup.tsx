/**
 * 🥊 홈 팝업 — 하루 행사 안내 (2026-12-02 대표님 「서민재 선수가 방문해서 … 홍보 문자가 아닌 정보성 문자로 마이복서 153 팝업으로 만들고
 *   공지사항과 사이니지에서 홍보하자 · 폴리스 집업 팝업은 이제 내리자」).
 *
 *   · 대상: 로그인한 분 중 그 지점 회원 · 행사 끝나는 시각 전까지(lib/guestEvents.ts · 글은 data/guestEvents.ts).
 *   · 「오늘 하루 보지 않기」 = 이 기기 · 이 계정에서 한국 날짜가 바뀔 때까지 · 「닫기」(바깥 · Esc) = 이번에 앱을 연 동안만.
 *   · 다른 창(환영 편지 · 타이틀매치 팝업 · 시트)이 떠 있으면 닫힐 때까지 기다린다 — 예전 플리스 집업 팝업(GoodsPopup)과 같은 방법.
 *   · 미리 보기 /home?eventpop=1 — 오늘 닫은 계정 · 다른 지점 계정도 한 번 띄운다(운영진 확인용 · 행사 기간 안일 때만).
 *   · 2026-12-08 대표님 「코치님들 계정과 모든 회원님들 계정에 팝업 뜨게 만들자」 — 대회 참가 신청(kind 'entry'): 밝은 머리 띠 · 신청 단추
 *     (같은 탭에서 정적 신청 페이지로 · leaveApp). 맞는 행사가 여럿이면 하나를 닫은 뒤 다음 것이 뜬다. 신청을 마친 기기는 안 뜬다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import { CalendarDays, Check, Medal, Trophy } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useOnboardingState } from "@/hooks/useOnboardingState";
import { useKidsMode } from "@/hooks/useKidsMode";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import { leaveApp } from "@/lib/docCache";
import { GUEST_EVENTS } from "@/data/guestEvents";
import { GOODS_POPUP_TIMING } from "@/lib/goodsPreorder";
import { eventAppliedKey, guestEventSessionKey, guestEventTodayKey, guestEventsFor, type GuestEvent } from "@/lib/guestEvents";

const closedThisRun = new Set<string>();
const remembered = (kind: "local" | "session", key: string): boolean => {
  if (closedThisRun.has(key)) return true;
  try {
    return (kind === "local" ? window.localStorage : window.sessionStorage).getItem(key) === "1";
  } catch {
    return false;
  }
};
const remember = (kind: "local" | "session", key: string) => {
  closedThisRun.add(key);
  try {
    (kind === "local" ? window.localStorage : window.sessionStorage).setItem(key, "1");
  } catch {
    /* 저장이 막혀도 이번 창은 닫힌다 */
  }
};

/** 다른 창이 떠 있나 — GoodsPopup · TitleMatchInvitePopup 과 같은 기준 */
const otherOverlayOpen = (): boolean => {
  if (document.querySelector('[aria-modal="true"], [role="dialog"], [role="alertdialog"]')) return true;
  for (const el of Array.from(document.querySelectorAll<HTMLElement>(".fixed.inset-0"))) {
    const z = Number.parseInt(window.getComputedStyle(el).zIndex, 10);
    if (!Number.isFinite(z) || z < 50) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return true;
  }
  return false;
};

const GuestEventPopup = () => {
  const { user, profile } = useAuth();
  const { onboardingDone } = useOnboardingState();
  const [params] = useSearchParams();
  const preview = params.get("eventpop") === "1";
  const userId = user?.id ?? null;
  const branch = profile?.branch_name ?? null;
  // 👦 키즈 화면(만 13세 이하) — 참가비가 있는 대회 신청(kind 'entry')은 띄우지 않는다. 신청 · 결제는 보호자 몫 (문서 89 · 2026-12-15 검수)
  const kidsOn = useKidsMode().on;

  // 지금 맞는 행사 모두(미리 보기는 끝나지 않은 행사 모두) — 하나씩 차례로 띄운다
  const events: GuestEvent[] = useMemo(() => {
    const list = preview ? GUEST_EVENTS.filter((e) => Date.now() < Date.parse(e.showUntil)) : guestEventsFor(branch);
    return kidsOn ? list.filter((e) => e.kind !== "entry") : list;
  }, [preview, branch, kidsOn]);
  const [ev, setEv] = useState<GuestEvent | null>(null);
  const [turn, setTurn] = useState(0);
  const shownRef = useRef(new Set<string>());

  useEffect(() => {
    if (!userId || !onboardingDone || ev) return;
    const next = events.find(
      (e) =>
        !shownRef.current.has(e.id) &&
        (preview ||
          !(
            remembered("local", guestEventTodayKey(e.id, userId)) ||
            remembered("session", guestEventSessionKey(e.id, userId)) ||
            (!!e.slug && remembered("local", eventAppliedKey(e.slug)))
          )),
    );
    if (!next) return;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      if (otherOverlayOpen()) {
        tries += 1;
        if (tries < GOODS_POPUP_TIMING.waitTries) timer = setTimeout(tick, GOODS_POPUP_TIMING.waitMs);
        return;
      }
      shownRef.current.add(next.id);
      setEv(next);
    };
    timer = setTimeout(tick, turn === 0 ? GOODS_POPUP_TIMING.firstCheckMs : GOODS_POPUP_TIMING.waitMs);
    return () => clearTimeout(timer);
  }, [userId, onboardingDone, ev, events, preview, turn]);

  const close = useCallback(
    (kind: "local" | "session") => {
      if (userId && ev) remember(kind, kind === "local" ? guestEventTodayKey(ev.id, userId) : guestEventSessionKey(ev.id, userId));
      setEv(null);
      setTurn((n) => n + 1);
    },
    [userId, ev],
  );
  const closeForNow = useCallback(() => close("session"), [close]);
  const hideToday = useCallback(() => close("local"), [close]);
  // 신청 단추 — 오늘은 다시 안 띄우고 같은 탭에서 정적 신청 페이지로(플리스 팝업과 같은 길 · 뒤로가기 흰 화면 막기 docCache)
  const goApply = useCallback(() => {
    const href = ev?.cta?.href;
    if (!href) return;
    if (userId && ev) remember("local", guestEventTodayKey(ev.id, userId));
    void leaveApp(href);
  }, [userId, ev]);
  useModalDismiss(!!ev, closeForNow);

  if (!ev) return null;
  const entry = ev.kind === "entry";
  const wideLabel = ev.facts.some((f) => f.label.length > 2);

  return createPortal(
    <div
      className="fixed inset-0 z-[105] flex items-center justify-center bg-black/60 px-5 py-6 backdrop-blur-[2px]"
      onClick={closeForNow}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="guest-event-heading"
        className="flex max-h-full w-full max-w-sm flex-col overflow-hidden rounded-3xl bg-card shadow-elev-3 animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {entry ? (
            /* 머리 띠 — 대회 참가 신청: 밝은 바탕 · 금빛 트로피 · 대회 이름 */
            <div className="relative flex items-center gap-4 overflow-hidden bg-gradient-to-br from-amber-50 via-white to-emerald-50 px-5 py-5">
              <span aria-hidden className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full bg-amber-300/30 blur-2xl" />
              <span className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gray-900 ring-4 ring-amber-200">
                <Trophy className="h-8 w-8 text-amber-300" strokeWidth={2.25} aria-hidden="true" />
              </span>
              <div className="relative min-w-0">
                <p className="text-micro font-bold text-amber-700">{ev.heroLine}</p>
                <p className="mt-0.5 text-title font-black tracking-tight text-gray-900">{ev.heroName}</p>
              </div>
            </div>
          ) : (
          /* 머리 그림 — 금빛 · 민트 빛 + 선수 사진(허락받은 사진) 또는 메달 엠블럼 */
          <div className="relative flex items-center gap-4 overflow-hidden bg-gradient-to-br from-gray-950 via-gray-900 to-amber-900 px-5 py-5">
            <span aria-hidden className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full bg-amber-400/30 blur-2xl" />
            <span aria-hidden className="pointer-events-none absolute -bottom-10 left-10 h-28 w-28 rounded-full bg-primary/25 blur-2xl" />
            {ev.photo ? (
              <img
                src={ev.photo}
                alt={`${ev.heroName} 선수`}
                className="relative h-20 w-20 shrink-0 rounded-full object-cover object-top ring-4 ring-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.5)]"
              />
            ) : (
              <span className="relative flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-amber-200 to-amber-500 ring-4 ring-amber-100/30 shadow-[0_0_24px_rgba(251,191,36,0.5)]">
                <Medal className="h-10 w-10 text-gray-950" strokeWidth={2.25} aria-hidden="true" />
              </span>
            )}
            <div className="relative min-w-0">
              <p className="text-micro font-bold text-amber-300">{ev.heroLine}</p>
              <p className="mt-0.5 text-title font-black text-white">{ev.heroName} 선수</p>
            </div>
          </div>
          )}
          <div className="px-5 pb-4 pt-4">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-micro font-bold text-primary">
            <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
            {ev.chip}
          </span>
          <h2 id="guest-event-heading" className="mt-2 text-heading font-black leading-snug text-foreground [text-wrap:balance]">
            {ev.title}
          </h2>
          <p className="mt-2 text-label text-muted-foreground [text-wrap:pretty]">{ev.lead}</p>

          <dl className="mt-4 space-y-2 rounded-2xl bg-secondary/60 p-3.5">
            {ev.facts.map((f) => (
              <div key={f.label} className="flex gap-3 text-label">
                <dt className={`${wideLabel ? "w-11" : "w-9"} shrink-0 font-bold text-muted-foreground`}>{f.label}</dt>
                <dd className="min-w-0 font-bold text-foreground">{f.value}</dd>
              </div>
            ))}
          </dl>

          <p className="mt-4 text-label font-black text-foreground">{ev.profileTitle}</p>
          <ul className="mt-2 space-y-1.5">
            {ev.profile.map((p) => (
              <li key={p} className="flex items-start gap-2 text-label text-foreground [text-wrap:pretty]">
                {entry ? (
                  <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground" />
                ) : (
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" strokeWidth={3} aria-hidden="true" />
                )}
                <span className="min-w-0">{p}</span>
              </li>
            ))}
          </ul>

          <p className="mt-4 text-label text-muted-foreground [text-wrap:pretty]">{ev.foot}</p>
          </div>
        </div>

        {ev.cta && (
          <div className="shrink-0 px-5 pb-4 pt-1">
            <button
              type="button"
              onClick={goApply}
              className="h-12 w-full rounded-2xl bg-primary text-label font-black text-primary-foreground transition-transform active:scale-[0.98]"
            >
              {ev.cta.label}
            </button>
          </div>
        )}
        <div className="grid shrink-0 grid-cols-2 border-t border-border">
          <button
            type="button"
            onClick={hideToday}
            className="h-12 text-label font-bold text-muted-foreground transition-colors active:bg-secondary"
          >
            오늘 하루 보지 않기
          </button>
          <button
            type="button"
            onClick={closeForNow}
            className="h-12 border-l border-border text-label font-bold text-foreground transition-colors active:bg-secondary"
          >
            {entry ? "닫기" : "확인"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default GuestEventPopup;

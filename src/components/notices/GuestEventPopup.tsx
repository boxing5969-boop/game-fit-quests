/**
 * 🥊 홈 팝업 — 하루 행사 안내 (2026-12-02 대표님 「서민재 선수가 방문해서 … 홍보 문자가 아닌 정보성 문자로 마이복서 153 팝업으로 만들고
 *   공지사항과 사이니지에서 홍보하자 · 폴리스 집업 팝업은 이제 내리자」).
 *
 *   · 대상: 로그인한 분 중 그 지점 회원 · 행사 끝나는 시각 전까지(lib/guestEvents.ts · 글은 data/guestEvents.ts).
 *   · 「오늘 하루 보지 않기」 = 이 기기 · 이 계정에서 한국 날짜가 바뀔 때까지 · 「닫기」(바깥 · Esc) = 이번에 앱을 연 동안만.
 *   · 다른 창(환영 편지 · 타이틀매치 팝업 · 시트)이 떠 있으면 닫힐 때까지 기다린다 — 예전 플리스 집업 팝업(GoodsPopup)과 같은 방법.
 *   · 미리 보기 /home?eventpop=1 — 오늘 닫은 계정 · 다른 지점 계정도 한 번 띄운다(운영진 확인용 · 행사 기간 안일 때만).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import { CalendarDays, Check, Medal } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useOnboardingState } from "@/hooks/useOnboardingState";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import { GUEST_EVENTS } from "@/data/guestEvents";
import { GOODS_POPUP_TIMING } from "@/lib/goodsPreorder";
import { guestEventFor, guestEventSessionKey, guestEventTodayKey, type GuestEvent } from "@/lib/guestEvents";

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

  const ev: GuestEvent | null = preview
    ? GUEST_EVENTS.find((e) => Date.now() < Date.parse(e.showUntil)) ?? null
    : guestEventFor(profile?.branch_name ?? null);
  const want = !!userId && onboardingDone && !!ev;

  const [open, setOpen] = useState(false);
  const shownRef = useRef(false);

  useEffect(() => {
    if (!want || !userId || !ev || shownRef.current) return;
    if (!preview && (remembered("local", guestEventTodayKey(ev.id, userId)) || remembered("session", guestEventSessionKey(ev.id, userId))))
      return;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      if (otherOverlayOpen()) {
        tries += 1;
        if (tries < GOODS_POPUP_TIMING.waitTries) timer = setTimeout(tick, GOODS_POPUP_TIMING.waitMs);
        return;
      }
      shownRef.current = true;
      setOpen(true);
    };
    timer = setTimeout(tick, GOODS_POPUP_TIMING.firstCheckMs);
    return () => clearTimeout(timer);
  }, [want, userId, ev, preview]);

  const closeForNow = useCallback(() => {
    if (userId && ev) remember("session", guestEventSessionKey(ev.id, userId));
    setOpen(false);
  }, [userId, ev]);
  const hideToday = useCallback(() => {
    if (userId && ev) remember("local", guestEventTodayKey(ev.id, userId));
    setOpen(false);
  }, [userId, ev]);
  useModalDismiss(open, closeForNow);

  if (!open || !ev) return null;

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
          {/* 머리 그림 — 금빛 · 민트 빛 + 선수 사진(허락받은 사진) 또는 메달 엠블럼 */}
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
                <dt className="w-9 shrink-0 font-bold text-muted-foreground">{f.label}</dt>
                <dd className="min-w-0 font-bold text-foreground">{f.value}</dd>
              </div>
            ))}
          </dl>

          <p className="mt-4 text-label font-black text-foreground">{ev.profileTitle}</p>
          <ul className="mt-2 space-y-1.5">
            {ev.profile.map((p) => (
              <li key={p} className="flex items-start gap-2 text-label text-foreground [text-wrap:pretty]">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" strokeWidth={3} aria-hidden="true" />
                <span className="min-w-0">{p}</span>
              </li>
            ))}
          </ul>

          <p className="mt-4 text-label text-muted-foreground [text-wrap:pretty]">{ev.foot}</p>
          </div>
        </div>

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
            확인
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default GuestEventPopup;

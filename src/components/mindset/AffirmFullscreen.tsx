/**
 * 📱 확언 잠금화면처럼 보기 — 예씨(Yessi)의 잠금화면 경험을 앱 안에서 (2026-12-06 대표님 「Craft Anything 방식으로 예씨 마이복서153 버전 복제」)
 *   큰 시계 · 날짜 · 가운데 확언 한 줄 · 테마 배경(이 기기에 기억) · 옆으로 밀거나 눌러서 다음 · ♥ · 공유 · 배경 이미지로 저장.
 *   예씨의 글 · 그림 · 테마는 쓰지 않는다(153 글 · 153 색). 휴대폰 뒤로가기로 닫힌다.
 *   2026-12-06 동물 테마 6종(직접 그린 그림 · lib/affirmAnimals) — 확언 아래에 동물. 고른 테마는 서버에도(위젯이 같은 테마).
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Heart, ImageIcon, Palette, Share2, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import { animalDataUrl } from "@/lib/affirmAnimals";
import {
  AFFIRM_THEMES,
  affirmItemTitle,
  nextAffirm,
  readAffirmTheme,
  saveAffirmTheme,
  type AffirmItem,
  type AffirmTheme,
} from "@/lib/affirm153";

const WEEK = ["일", "월", "화", "수", "목", "금", "토"];
const clockOf = (d: Date) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
const dateOf = (d: Date) => `${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEK[d.getDay()]}요일`;

const AffirmFullscreen = ({
  list,
  startId,
  favs,
  onFav,
  onWallpaper,
  onClose,
}: {
  list: AffirmItem[];
  startId: string | null;
  favs: string[];
  onFav: (item: AffirmItem, on: boolean) => void;
  onWallpaper: (item: AffirmItem) => void;
  onClose: () => void;
}) => {
  useModalDismiss(true, onClose, { back: true });
  const [id, setId] = useState<string | null>(startId ?? list[0]?.id ?? null);
  const [theme, setTheme] = useState<AffirmTheme>(readAffirmTheme);
  const [now, setNow] = useState(() => new Date());
  const [hint, setHint] = useState(list.length > 1);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const cur = list.find((x) => x.id === id) ?? list[0] ?? null;
  const th = AFFIRM_THEMES.find((t) => t.key === theme) ?? AFFIRM_THEMES[0];
  const fav = !!cur && favs.includes(cur.id);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 20_000);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    if (!hint) return;
    const t = window.setTimeout(() => setHint(false), 3500);
    return () => window.clearTimeout(t);
  }, [hint]);

  const go = (step: number) => {
    const n = nextAffirm(list, cur?.id ?? null, step);
    if (n) setId(n.id);
    setHint(false);
  };
  const cycleTheme = () => {
    const i = AFFIRM_THEMES.findIndex((t) => t.key === theme);
    const next = AFFIRM_THEMES[(i + 1) % AFFIRM_THEMES.length].key;
    setTheme(next);
    saveAffirmTheme(next);
  };
  const share = async () => {
    if (!cur) return;
    const text = `${cur.text}\n— 마이복서153 오늘의 확언`;
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      toast.success("글을 복사했어요");
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") toast.error("공유하지 못했어요");
    }
  };

  const ink = th.light ? "text-[#191F28]" : "text-white";
  const sub = th.light ? "text-[#4E5968]" : "text-white/75";
  const btn = th.light ? "bg-black/[0.06] text-[#191F28]" : "bg-white/15 text-white";

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="확언 잠금화면처럼 보기"
      className="fixed inset-0 z-[100] flex select-none flex-col"
      style={{ background: th.css }}
      onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
      onTouchEnd={(e) => {
        const s = touch.current;
        touch.current = null;
        if (!s) return;
        const dx = e.changedTouches[0].clientX - s.x;
        const dy = e.changedTouches[0].clientY - s.y;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
      }}
    >
      {theme === "night" && (
        <div className="pointer-events-none absolute inset-0" aria-hidden style={{ background: "radial-gradient(circle at 50% 56%, rgba(253,184,92,0.28) 0%, transparent 55%)" }} />
      )}
      <div className="relative flex items-center justify-between px-4 pt-[max(env(safe-area-inset-top),12px)]">
        <button type="button" aria-label="배경 테마 바꾸기" onClick={cycleTheme} className={cn("flex h-10 items-center gap-1.5 rounded-full px-3 text-label font-bold active:scale-95", btn)}>
          <Palette className="h-4 w-4" /> {th.label}
        </button>
        <button type="button" aria-label="닫기" onClick={onClose} className={cn("flex h-10 w-10 items-center justify-center rounded-full active:scale-95", btn)}>
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* 시계 · 날짜 — 잠금화면처럼 */}
      <div className={cn("relative mt-6 text-center", ink)}>
        <p className="text-micro font-bold opacity-80">{dateOf(now)}</p>
        <p className="mt-1 font-black leading-none tabular-nums" style={{ fontSize: "clamp(56px, 18vw, 88px)" }}>
          {clockOf(now)}
        </p>
      </div>

      {/* 확언 — 누르면 다음 */}
      <button type="button" onClick={() => go(1)} aria-label="다음 확언" className="relative flex min-h-0 flex-1 flex-col items-center justify-center px-8 text-center">
        {cur ? (
          <>
            <span className={cn("text-label font-bold", th.light ? "text-[#29C39C]" : "text-amber-300")}>
              {affirmItemTitle(cur)}
            </span>
            <span className={cn("mt-3 break-keep text-title font-black leading-snug", ink)} style={{ textShadow: th.light ? "none" : "0 2px 18px rgba(0,0,0,0.35)" }} aria-live="polite">
              {cur.text}
            </span>
            {th.animal && <img src={animalDataUrl(th.animal)} alt="" aria-hidden className="mt-6 w-[46vw] max-w-[200px]" draggable={false} />}
          </>
        ) : (
          <span className={cn("text-body font-bold", sub)}>보여 줄 확언이 없어요</span>
        )}
        {hint && list.length > 1 && <span className={cn("mt-6 text-micro font-bold", sub)}>옆으로 밀거나 눌러서 다음 확언</span>}
      </button>

      {/* 아래 단추 — 이전 · ♥ · 공유 · 배경 저장 · 다음 */}
      {cur && (
        <div className="relative flex items-center justify-center gap-3 px-6 pb-[calc(env(safe-area-inset-bottom)+20px)]">
          <button type="button" aria-label="이전 확언" onClick={() => go(-1)} disabled={list.length < 2} className={cn("flex h-12 w-12 items-center justify-center rounded-full active:scale-95 disabled:opacity-30", btn)}>
            <ChevronLeft className="h-6 w-6" />
          </button>
          {cur.cat !== "mine" && (
            <button type="button" aria-pressed={fav} aria-label={fav ? "즐겨찾기 빼기" : "즐겨찾기"} onClick={() => onFav(cur, !fav)} className={cn("flex h-12 w-12 items-center justify-center rounded-full active:scale-95", btn)}>
              <Heart className={cn("h-5 w-5", fav && "fill-rose-400 text-rose-400")} />
            </button>
          )}
          <button type="button" aria-label="공유" onClick={share} className={cn("flex h-12 w-12 items-center justify-center rounded-full active:scale-95", btn)}>
            <Share2 className="h-5 w-5" />
          </button>
          <button type="button" aria-label="잠금화면 배경으로 저장" onClick={() => onWallpaper(cur)} className={cn("flex h-12 w-12 items-center justify-center rounded-full active:scale-95", btn)}>
            <ImageIcon className="h-5 w-5" />
          </button>
          <button type="button" aria-label="다음 확언" onClick={() => go(1)} disabled={list.length < 2} className={cn("flex h-12 w-12 items-center justify-center rounded-full active:scale-95 disabled:opacity-30", btn)}>
            <ChevronRight className="h-6 w-6" />
          </button>
        </div>
      )}
    </div>,
    document.body,
  );
};

export default AffirmFullscreen;

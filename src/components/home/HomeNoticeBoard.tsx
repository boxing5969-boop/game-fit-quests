/**
 * 📣 홈 공지 광고판 — 카카오톡 채팅 목록 위 광고판처럼 홈 맨 위 한 줄 띠 (2026-12-08 대표님 「마이복서 153 하단이나 상단에
 *   적당한 위치에 카카오톡처럼 광고판을 만들어 공지사항을 전달하자」 → 고른 것: 홈 맨 위 · 고정 · 최근 공지 · 닫기 없이 계속).
 *   · 공지 = 153OS 앱 공지(공지사항 화면과 같은 목록) — 고정 먼저 · 최근 14일 · 5개까지(lib/noticeBoard.ts).
 *   · 4초마다 다음 공지 · 옆으로 밀면 넘어감 · 누르고 있으면 멈춤 · '동작 줄이기'를 켠 폰은 넘어가지 않는다.
 *   · 누르면 그 공지(/notices/:id). 띄울 공지가 없거나 153OS 와 이어지지 않은 계정은 아무것도 그리지 않는다.
 */
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronRight, Megaphone } from "lucide-react";
import { useOsNotices } from "@/services/osContentService";
import { NOTICE_BOARD, noticeBoardItems } from "@/lib/noticeBoard";

const reducedMotion = (): boolean => {
  try {
    return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  } catch {
    return false;
  }
};

const SWIPE_PX = 36;

const HomeNoticeBoard = () => {
  const navigate = useNavigate();
  const { data } = useOsNotices();
  const items = noticeBoardItems(data);
  const count = items.length;
  const [idx, setIdx] = useState(0);
  const [held, setHeld] = useState(false);
  // 손으로 넘기면 4초를 처음부터 다시 센다
  const [restart, setRestart] = useState(0);
  const touchX = useRef<number | null>(null);
  const swiped = useRef(false);

  useEffect(() => {
    if (count < 2 || held || reducedMotion()) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "hidden") setIdx((i) => (i + 1) % count);
    }, NOTICE_BOARD.rotateMs);
    return () => window.clearInterval(timer);
  }, [count, held, restart]);

  if (!count) return null;
  const at = idx % count;
  const cur = items[at];
  const step = (d: number) => {
    setIdx((i) => (((i + d) % count) + count) % count);
    setRestart((n) => n + 1);
  };

  return (
    <section aria-label="공지 광고판">
      <button
        type="button"
        aria-label={`공지 열기: ${cur.title}`}
        onClick={() => {
          if (swiped.current) {
            swiped.current = false;
            return;
          }
          navigate(`/notices/${cur.id}`);
        }}
        onPointerDown={() => setHeld(true)}
        onPointerUp={() => setHeld(false)}
        onPointerLeave={() => setHeld(false)}
        onPointerCancel={() => setHeld(false)}
        onTouchStart={(e) => {
          touchX.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          const from = touchX.current;
          touchX.current = null;
          const to = e.changedTouches[0]?.clientX;
          if (from == null || to == null || count < 2) return;
          const dx = to - from;
          if (Math.abs(dx) < SWIPE_PX) return;
          swiped.current = true;
          step(dx < 0 ? 1 : -1);
        }}
        className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-3.5 py-3 text-left shadow-elev-1 transition-transform active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10">
          <Megaphone className="h-5 w-5 text-primary" aria-hidden="true" />
        </span>
        <span key={cur.id} className="min-w-0 flex-1 animate-slide-up motion-reduce:animate-none">
          <span className="flex items-center gap-1 text-micro font-bold">
            <span className="text-primary">{cur.pinned ? "고정 공지" : "공지"}</span>
            {cur.scope === "all" && <span className="text-muted-foreground">· 전 지점</span>}
          </span>
          <span className="mt-0.5 block truncate text-label font-bold text-foreground">{cur.title}</span>
        </span>
        {count > 1 && (
          <span className="shrink-0 text-micro font-bold tabular-nums text-muted-foreground" aria-hidden="true">
            {at + 1}/{count}
          </span>
        )}
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>
    </section>
  );
};

export default HomeNoticeBoard;

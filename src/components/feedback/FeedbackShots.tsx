/**
 * 📷 오류 신고 사진 보기 — 받은 신고 · 내 신고 카드에 작게, 누르면 크게 (2026-12-05 대표님 「사진으로 업로드해서 제보할수있게하자」)
 *   데이터 = lib/feedbackShots(useFeedbackShots). 크게 보기 창은 휴대폰 뒤로가기로 닫힌다.
 */
import { useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import type { FeedbackShot } from "@/lib/feedbackShots";

const Viewer = ({ shots, start, onClose }: { shots: FeedbackShot[]; start: number; onClose: () => void }) => {
  const [i, setI] = useState(start);
  useModalDismiss(true, onClose, { back: true });
  const many = shots.length > 1;
  const go = (d: number) => setI((v) => (v + d + shots.length) % shots.length);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="신고 사진 크게 보기" className="fixed inset-0 z-[100] flex flex-col bg-black/95" onClick={onClose}>
      <div className="flex items-center justify-between px-4 pt-[max(env(safe-area-inset-top),12px)] pb-2">
        <span className="text-label font-bold tabular-nums text-white/80">{many ? `${i + 1} / ${shots.length}` : "신고 사진"}</span>
        <button
          type="button"
          aria-label="닫기"
          onClick={onClose}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white active:scale-95"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-[max(env(safe-area-inset-bottom),12px)]">
        <img
          src={shots[i].url}
          alt={`신고 사진 ${i + 1}`}
          className="max-h-full max-w-full object-contain"
          onClick={(e) => e.stopPropagation()}
        />
        {many && (
          <>
            <button
              type="button"
              aria-label="이전 사진"
              onClick={(e) => {
                e.stopPropagation();
                go(-1);
              }}
              className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white active:scale-95"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <button
              type="button"
              aria-label="다음 사진"
              onClick={(e) => {
                e.stopPropagation();
                go(1);
              }}
              className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white active:scale-95"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
};

const FeedbackShots = ({ shots, className }: { shots: FeedbackShot[] | undefined; className?: string }) => {
  const [open, setOpen] = useState<number | null>(null);
  if (!shots?.length) return null;
  return (
    <>
      <ul className={cn("mt-3 flex gap-2", className)} aria-label={`신고 사진 ${shots.length}장`}>
        {shots.map((s, idx) => (
          <li key={s.path}>
            <button
              type="button"
              onClick={() => setOpen(idx)}
              aria-label={`신고 사진 ${idx + 1} 크게 보기`}
              className="block h-20 w-20 overflow-hidden rounded-xl bg-secondary ring-1 ring-border/60 active:scale-95"
            >
              <img src={s.url} alt="" loading="lazy" className="h-full w-full object-cover" />
            </button>
          </li>
        ))}
      </ul>
      {open !== null && <Viewer shots={shots} start={open} onClose={() => setOpen(null)} />}
    </>
  );
};

export default FeedbackShots;

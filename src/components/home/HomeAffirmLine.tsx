/**
 * 🌅 홈 「오늘의 확언」 한 줄 (2026-12-05 대표님 「예씨처럼」 · 1단계 ⑤)
 *   서버가 고른 그날의 확언(아침 알림과 같은 글) 한 줄 — 누르면 153마인드셋 「확언」 칸으로.
 *   불러오기 전 · 서버 함수가 없을 때 · 보여 줄 확언이 없을 때는 아무것도 그리지 않는다(홈 자리를 흔들지 않게).
 */
import { useNavigate } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { useAffirmState } from "@/lib/affirm153";

const HomeAffirmLine = () => {
  const navigate = useNavigate();
  const today = useAffirmState().data?.today;
  if (!today) return null;
  return (
    <button
      type="button"
      onClick={() => navigate("/myboxer/visualization?affirm=1")}
      className="flex w-full items-center gap-3 rounded-2xl bg-card px-4 py-3 text-left shadow-elev-1 ring-1 ring-border/60 active:scale-[0.99]"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-400/15 text-body" aria-hidden>
        🌅
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-micro font-black text-amber-600 dark:text-amber-400">오늘의 확언</span>
        <span className="block break-keep text-body font-bold leading-snug text-foreground">{today.text}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
    </button>
  );
};

export default HomeAffirmLine;

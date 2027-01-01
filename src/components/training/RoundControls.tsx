/** 처음부터 · 멈춤/계속 · 건너뛰기 — 복싱 타이머와 콤보 구령이 같이 쓴다 (2026-12-31 BoxingTimerSheet 에서 옮김). 눕힌 휴대폰(높이 500px 아래)에서는 작게 */
import { Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import type { RoundClock } from "./useRoundClock";

const SIDE =
  "flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-foreground active:scale-95 [@media(max-height:500px)]:h-11 [@media(max-height:500px)]:w-11";

const RoundControls = ({ clock, labels = false }: { clock: Pick<RoundClock, "running" | "toggle" | "restart" | "skip">; labels?: boolean }) => (
  <div className="flex items-center justify-center gap-6 [@media(max-height:500px)]:gap-2">
    <button
      type="button"
      onClick={clock.restart}
      aria-label="처음부터"
      className={`${SIDE} ${labels ? "flex-col gap-1" : ""}`}
    >
      <RotateCcw className={`h-6 w-6 ${labels ? "shrink-0 [@media(max-height:500px)]:h-5 [@media(max-height:500px)]:w-5" : ""}`} />
      {labels && <span className="whitespace-nowrap text-micro"><span className="[@media(max-height:500px)]:hidden">처음부터</span><span className="hidden [@media(max-height:500px)]:inline">다시</span></span>}
    </button>
    <button
      type="button"
      onClick={clock.toggle}
      aria-label={clock.running ? "멈추기" : "계속"}
      className="flex h-24 w-24 flex-col items-center justify-center rounded-full bg-foreground text-background shadow-lg active:scale-95 [@media(max-height:500px)]:h-[4.5rem] [@media(max-height:500px)]:w-[4.5rem]"
    >
      {clock.running ? <Pause className="h-10 w-10 fill-current" /> : <Play className="ml-1 h-10 w-10 fill-current" />}
      {labels && <span className="text-label font-bold">{clock.running ? "멈추기" : "계속"}</span>}
    </button>
    <button
      type="button"
      onClick={clock.skip}
      aria-label="다음 구간으로 건너뛰기"
      className={`${SIDE} ${labels ? "flex-col gap-1" : ""}`}
    >
      <SkipForward className={`h-6 w-6 ${labels ? "shrink-0 [@media(max-height:500px)]:h-5 [@media(max-height:500px)]:w-5" : ""}`} />
      {labels && <span className="whitespace-nowrap text-micro"><span className="[@media(max-height:500px)]:hidden">건너뛰기</span><span className="hidden [@media(max-height:500px)]:inline">다음</span></span>}
    </button>
  </div>
);

export default RoundControls;

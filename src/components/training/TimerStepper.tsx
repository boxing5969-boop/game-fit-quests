/** 줄이기 · 늘리기 한 줄 — 복싱 타이머와 콤보 구령 설정이 같이 쓴다 (2026-12-31 BoxingTimerSheet 에서 옮김) */
import { Minus, Plus } from "lucide-react";

const TimerStepper = ({
  label,
  value,
  onMinus,
  onPlus,
  minusOff,
  plusOff,
}: {
  label: string;
  value: string;
  onMinus: () => void;
  onPlus: () => void;
  minusOff: boolean;
  plusOff: boolean;
}) => (
  <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3">
    <span className="text-body font-bold text-foreground">{label}</span>
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onMinus}
        disabled={minusOff}
        aria-label={`${label} 줄이기`}
        className="flex h-11 w-11 items-center justify-center rounded-full bg-secondary text-foreground transition-all active:scale-95 disabled:opacity-30"
      >
        <Minus className="h-5 w-5" />
      </button>
      <span className="number-font min-w-[5.5rem] text-center text-heading text-foreground">{value}</span>
      <button
        type="button"
        onClick={onPlus}
        disabled={plusOff}
        aria-label={`${label} 늘리기`}
        className="flex h-11 w-11 items-center justify-center rounded-full bg-secondary text-foreground transition-all active:scale-95 disabled:opacity-30"
      >
        <Plus className="h-5 w-5" />
      </button>
    </div>
  </div>
);

export default TimerStepper;

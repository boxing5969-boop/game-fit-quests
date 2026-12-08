/**
 * 🧭 7칸 답 고르기 (2026-12-08 — 「7칸」) — 왼쪽 「아니에요」 ~ 가운데 「반반」 ~ 오른쪽 「그래요」
 *   끝으로 갈수록 동그라미가 크다(강하게) · 칸마다 누를 자리 44px 이상 · 고른 칸 이름을 아래에 크게.
 */
import { cn } from "@/lib/utils";
import { T64_SCALE } from "../../../supabase/functions/_shared/type64.ts";

const SIZE = [40, 34, 28, 24, 28, 34, 40];

export default function Scale7({ value, onPick, disabled }: { value: number | undefined; onPick: (v: number) => void; disabled?: boolean }) {
  return (
    <div>
      <div className="flex items-center justify-between" role="radiogroup" aria-label="얼마나 그런가요">
        {SIZE.map((px, k) => {
          const v = k + 1;
          const on = value === v;
          const agree = v > 4;
          const mid = v === 4;
          return (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={T64_SCALE[k]}
              disabled={disabled}
              onClick={() => onPick(v)}
              className="flex h-14 w-11 shrink-0 items-center justify-center rounded-full transition-transform active:scale-95 disabled:opacity-50"
            >
              <span
                className={cn(
                  "block rounded-full border-2 transition-colors",
                  on
                    ? agree
                      ? "border-primary bg-primary"
                      : mid
                        ? "border-foreground/60 bg-foreground/60"
                        : "border-foreground bg-foreground"
                    : agree
                      ? "border-primary/70"
                      : mid
                        ? "border-border"
                        : "border-foreground/40",
                )}
                style={{ width: px, height: px }}
              />
            </button>
          );
        })}
      </div>
      <div className="mt-1 flex justify-between px-1 text-label font-bold text-muted-foreground">
        <span>아니에요</span>
        <span>반반</span>
        <span>그래요</span>
      </div>
      <p className="mt-3 h-6 text-center text-body font-bold text-foreground" aria-live="polite">
        {value ? T64_SCALE[value - 1] : ""}
      </p>
    </div>
  );
}

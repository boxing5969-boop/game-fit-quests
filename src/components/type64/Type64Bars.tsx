/**
 * 🧭 64유형 결과 막대 (2026-12-08) — 여섯 축마다 「E 68% · I 32%」 막대 · 더 큰 쪽 한 줄 풀이 · 45~55% 는 「반반」
 *   답 믿음 표시(어긋남 · 한 칸만 · 반반만 · 빠름)가 있으면 아래에 '다시 하면 더 정확해요'.
 */
import { cn } from "@/lib/utils";
import {
  T64_AXES,
  T64_AXIS_NAME,
  T64_FLAG_TEXT,
  T64_LETTERS,
  T64_MEANING,
  type T64Axis,
  type T64Flag,
} from "../../../supabase/functions/_shared/type64.ts";

export default function Type64Bars({
  pct,
  borderline,
  flags,
  compact,
}: {
  pct: Record<T64Axis, number>;
  borderline: T64Axis[];
  flags?: T64Flag[];
  compact?: boolean;
}) {
  return (
    <div>
      <ul className={cn("space-y-3", compact && "space-y-2")}>
        {T64_AXES.map((ax) => {
          const [a, z] = T64_LETTERS[ax];
          const p = pct[ax];
          const half = borderline.includes(ax);
          const leftWin = p >= 50;
          return (
            <li key={ax}>
              <div className="flex items-baseline justify-between text-label tabular-nums">
                <span className={cn("font-bold", leftWin ? "text-foreground" : "text-muted-foreground")}>
                  {a} {p}%
                </span>
                <span className="text-muted-foreground">{T64_AXIS_NAME[ax]}</span>
                <span className={cn("font-bold", !leftWin ? "text-foreground" : "text-muted-foreground")}>
                  {100 - p}% {z}
                </span>
              </div>
              <div className="mt-1 flex h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div className={cn("h-full", leftWin ? "bg-primary" : "bg-primary/35")} style={{ width: `${p}%` }} />
                <div className={cn("h-full", !leftWin ? "bg-primary" : "bg-transparent")} style={{ width: `${100 - p}%` }} />
              </div>
              {!compact && (
                <p className="mt-1 text-label text-foreground">
                  {half ? (
                    <>
                      <span className="mr-1 rounded-md bg-muted px-1.5 py-0.5 font-bold">반반</span>두 쪽이 다 있어요
                    </>
                  ) : (
                    T64_MEANING[ax][leftWin ? 0 : 1]
                  )}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {flags && flags.length > 0 && (
        <div className="mt-4 rounded-xl bg-amber-50 p-3 text-label leading-relaxed text-amber-900">
          <p className="font-bold">이번 결과는 조금 덜 정확할 수 있어요</p>
          {flags.map((f) => (
            <p key={f}>· {T64_FLAG_TEXT[f]}</p>
          ))}
          <p className="mt-1">천천히 다시 하면 더 정확해요.</p>
        </div>
      )}
    </div>
  );
}

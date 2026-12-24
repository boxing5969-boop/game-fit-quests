import type { ReactNode } from "react";
import { ArrowUp, ArrowDown, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

interface RankingItemProps {
  rank: number;
  name: string;
  /** Image URL, ReactNode (e.g. CharacterSprite), or emoji string. */
  avatar?: ReactNode | string;
  score: string | number;
  /** Positional delta: +2 = moved up 2, -1 = moved down, 0 = same. */
  delta?: number;
  /** Highlight as the current user. */
  isMe?: boolean;
  /** Scoreboard secondary line e.g. "블랙 리그 Lv.8". */
  meta?: string;
  /** 이름 옆 작은 뱃지 (리그 뱃지 등) — 2026-10-15 */
  badge?: ReactNode;
  /** 묶은 목록 안의 한 줄 — 테두리 · 둥근 모서리 없이 (2026-10-28 리디자인: 랭킹 목록을 카드 하나로) */
  flat?: boolean;
  onClick?: () => void;
  className?: string;
}

const rankAccent = (rank: number) =>
  rank === 1
    ? "bg-reward/20 text-reward"
    : rank === 2
      ? "bg-[hsl(220_14%_71%)]/20 text-[hsl(220_14%_85%)]"
      : rank === 3
        ? "bg-[hsl(25_70%_55%)]/25 text-[hsl(25_80%_70%)]"
        : "bg-muted text-muted-foreground";

export const RankingItem = ({
  rank,
  name,
  avatar,
  score,
  delta,
  isMe = false,
  meta,
  badge,
  flat = false,
  onClick,
  className,
}: RankingItemProps) => {
  const Root = onClick ? "button" : "div";

  return (
    <Root
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-3 text-left transition-all",
        flat
          ? cn("px-4 py-3", isMe ? "bg-primary/5" : "bg-card", onClick && "active:bg-muted/60")
          : cn(
              "rounded-card border p-3",
              isMe ? "border-primary/50 bg-primary/5 shadow-glow-soft" : "border-border bg-card",
              onClick && "active:scale-[0.99]",
            ),
        className,
      )}
    >
      {/* Rank pill */}
      <div
        className={cn(
          "flex shrink-0 items-center justify-center",
          // 묶은 목록에서는 숫자만 — 얼굴 동그라미와 나란히 겹쳐 보이지 않게 (2026-12-24)
          flat ? "w-7 text-muted-foreground" : cn("h-10 w-10 rounded-pill", rankAccent(rank)),
        )}
      >
        <span className="number-font text-body font-bold">{rank}</span>
      </div>

      {/* Avatar */}
      {avatar && (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-pill bg-secondary">
          {typeof avatar === "string" && /^https?:\/\//.test(avatar) ? (
            <img
              src={avatar}
              alt={name}
              className="h-full w-full object-cover"
              loading="lazy"
            />
          ) : typeof avatar === "string" ? (
            <span className="text-body font-bold text-secondary-foreground">{avatar}</span>
          ) : (
            avatar
          )}
        </div>
      )}

      {/* Name + meta */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className="truncate text-body font-bold text-foreground">
            {name}
          </p>
          {badge}
          {isMe && (
            <span className="badge-pill bg-primary/20 text-primary">나</span>
          )}
        </div>
        {meta && (
          <p className="text-label truncate text-muted-foreground font-medium">{meta}</p>
        )}
      </div>

      {/* Score + delta */}
      <div className="flex flex-col items-end">
        <span className="number-font text-body font-bold text-foreground">
          {typeof score === "number" ? score.toLocaleString() : score}
        </span>
        {delta !== undefined && (
          <span
            className={cn(
              "mt-0.5 inline-flex items-center gap-0.5 text-micro font-bold",
              // Spec: 상승 #22C55E / 하락 #EF4444 / 유지 #697386
              delta > 0
                ? "text-[#22C55E]"
                : delta < 0
                  ? "text-[#EF4444]"
                  : "text-[#697386]",
            )}
          >
            {delta > 0 ? (
              <ArrowUp className="h-3 w-3" />
            ) : delta < 0 ? (
              <ArrowDown className="h-3 w-3" />
            ) : (
              <Minus className="h-3 w-3" />
            )}
            {delta !== 0 && Math.abs(delta)}
          </span>
        )}
      </div>
    </Root>
  );
};

export default RankingItem;

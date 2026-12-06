/**
 * 🥊 주간 보스 체력 막대 (2026-12-06 캐릭터 2단계) — 지점 목표 'attendance' 한 줄 그림.
 *   회원이 체육관에 온 날마다 한 방(하루 한 번) · 지점이 함께 체력을 다 깎으면 그 주에 온 회원 모두 칭호(저절로).
 *   홈 시즌 카드 · 스튜디오 「시즌」 탭 · 지점 목표 시트(밝은 화면)와 TV 오른쪽 띠(어두운 화면)가 같이 쓴다.
 */
import { motion } from "framer-motion";

export interface WeeklyBossBarProps {
  emoji: string;
  name: string;
  hp: number;
  hit: number;
  defeated: boolean;
  rewardLabel: string;
  /** 내가 친 날 — 모르면(TV) 안 그린다 */
  myHits?: number | null;
  tone?: "light" | "dark";
  /** 홈 카드 한 줄 크기 */
  compact?: boolean;
}

const WeeklyBossBar = ({ emoji, name, hp, hit, defeated, rewardLabel, myHits, tone = "light", compact }: WeeklyBossBarProps) => {
  const left = Math.max(0, hp - hit);
  const pct = hp > 0 ? Math.max(0, Math.min(100, Math.round((left / hp) * 100))) : 0;
  const dark = tone === "dark";
  const face = compact ? "h-12 w-12 text-title" : "h-16 w-16 text-display";

  return (
    <div className="flex items-start gap-3">
      <div className="relative shrink-0 pt-0.5">
        <motion.span
          aria-hidden
          animate={defeated ? { rotate: -12 } : { y: [0, -3, 0] }}
          transition={defeated ? { duration: 0.3 } : { duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
          className={`flex items-center justify-center rounded-2xl ${face} ${
            defeated ? "grayscale" : ""
          } ${dark ? "bg-red-500/15 ring-1 ring-red-400/40" : "bg-red-50 ring-1 ring-red-200"}`}
        >
          {emoji}
        </motion.span>
        {defeated && (
          <span className="absolute -bottom-1 -right-2 rotate-[-10deg] rounded-md bg-amber-400 px-1.5 py-0.5 text-micro font-black leading-none text-[hsl(30_60%_12%)] shadow">
            KO
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className={`text-micro font-black ${dark ? "text-red-300" : "text-red-600"}`}>이번 주 보스</span>
          <span
            className={`shrink-0 text-micro font-black tabular-nums ${
              defeated ? (dark ? "text-amber-300" : "text-amber-600") : dark ? "text-red-200" : "text-red-600"
            }`}
          >
            {defeated ? "쓰러뜨렸어요!" : `체력 ${left.toLocaleString()} / ${hp.toLocaleString()}`}
          </span>
        </div>
        <p className={`truncate font-black leading-snug ${compact ? "text-body" : "text-heading"} ${dark ? "text-white" : "text-foreground"}`}>{name}</p>
        <div className={`mt-1 overflow-hidden rounded-full ${compact ? "h-2" : "h-2.5"} ${dark ? "bg-gray-800" : "bg-red-100"}`}>
          <motion.div
            initial={false}
            animate={{ width: `${defeated ? 0 : pct}%` }}
            transition={{ duration: 0.9, ease: "easeOut" }}
            className="h-full rounded-full bg-gradient-to-r from-red-500 via-orange-500 to-amber-400"
          />
        </div>
        <p className={`mt-1 text-micro leading-snug ${compact ? "line-clamp-2" : ""} ${dark ? "text-gray-400" : "text-muted-foreground"}`}>
          {defeated ? `이번 주에 온 회원 모두 「${rewardLabel}」 칭호 · 저절로 들어가요` : `체육관에 온 날마다 한 방 · 이기면 「${rewardLabel}」 칭호`}
          {typeof myHits === "number" && (
            <span className={`font-bold ${dark ? "text-gray-200" : "text-foreground"}`}> · 내가 친 날 {myHits}번</span>
          )}
        </p>
      </div>
    </div>
  );
};

export default WeeklyBossBar;

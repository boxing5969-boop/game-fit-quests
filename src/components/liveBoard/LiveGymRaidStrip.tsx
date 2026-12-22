/**
 * 153 — 라이브보드 짐 레이드 진척 strip (체육관 분위기).
 *
 * v2 21단계 짐 레이드 데이터를 라이브보드 하단에 표시.
 *
 * 동작:
 *   · branchName 으로 boxing_gym_raids 직접 SELECT
 *   · 회원 SELECT RLS 가 active raid 표시 가능 (정책 §11-① super_admin OR same branch)
 *   · LiveBoardPage 가 anon 인 경우 RLS 통과 못 할 수 있어서 빈 데이터로 silent
 *   · 데이터 없으면 strip 자체 미표시 (return null)
 *
 * 시각효과:
 *   · 진척바 + 퍼센트
 *   · 100% 이상 달성 시 황금 글로우
 *   · 매 30초 재fetch
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { Flag } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";

export interface LiveRaidRow {
  id: string;
  title: string;
  raid_type: string;
  current_value: number;
  target_value: number;
  status: string;
  end_date: string;
  /** 주간 보스(attendance)만 — board_gym_raids 가 준다 (2026-12-06 캐릭터 2단계) */
  metadata?: { boss?: string; boss_name?: string; boss_emoji?: string; reward_title_label?: string } | null;
}
type RaidRow = LiveRaidRow;

const RAID_TYPE_EMOJI: Record<string, string> = {
  quiz_correct: "🧠",
  challenge_clear: "🥊",
  cheer_sent: "👏",
  journal_write: "📖",
  quest_xp: "⭐",
  respect_points: "🎖",
  attendance: "🥊",
};

const RAID_TYPE_LABEL: Record<string, string> = {
  quiz_correct: "복싱 IQ 정답",
  challenge_clear: "챌린지 클리어",
  cheer_sent: "응원 보내기",
  journal_write: "일기 작성",
  quest_xp: "QUEST XP",
  respect_points: "RP",
  attendance: "체육관에 온 날",
};

export interface LiveGymRaidStripProps {
  branchName: string;
  /** "center" = 가로 그리드 (기본), "sidebar" = 세로 스택 (우측 패널용), "hero" = 회원이 적은 시간 가운데 빈 자리를 채우는 큰 판 (2026-12-22) */
  variant?: "center" | "sidebar" | "hero";
  /** 목표가 하나도 없을 때(읽은 뒤) 대신 그릴 것 — hero 자리가 비지 않게 */
  fallback?: ReactNode;
  /**
   * TV 열쇠로 읽기 (board_gym_raids · 2026-12-06) — TV 는 로그인이 없어 표를 바로 읽으면 늘 비어 띠가 안 보였다.
   * null 이면 읽기 실패 — 그전 화면을 그대로 둔다. 없으면 예전처럼 표를 바로 읽는다.
   */
  load?: () => Promise<RaidRow[] | null>;
}

/** TV 주간 보스 — 앱 카드(WeeklyBossBar)는 글씨가 작아 TV 는 따로 그린다 · 계속 움직이는 것 없음 (2026-12-22) */
const TvBoss = ({ raid, completed, hero }: { raid: RaidRow; completed: boolean; hero: boolean }) => {
  const hp = Math.round(raid.target_value);
  const left = Math.max(0, hp - Math.round(raid.current_value));
  const pct = completed || hp <= 0 ? 0 : Math.min(100, (left / hp) * 100);
  const name = raid.metadata?.boss_name || raid.title.replace(/^이번 주 보스\s*·\s*/, "");
  const reward = raid.metadata?.reward_title_label || "보스 칭호";
  const bar = (
    <div className={`overflow-hidden rounded-full bg-white/10 ${hero ? "h-11" : "h-4"}`}>
      <div
        className="h-full rounded-full bg-gradient-to-r from-red-500 via-orange-500 to-amber-400 transition-[width] duration-1000 ease-out"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
  const emoji = (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-3xl bg-red-500/15 ring-1 ring-red-400/40 ${completed ? "grayscale" : ""} ${
        hero ? "h-44 w-44 text-[108px]" : "h-16 w-16 text-[38px]"
      }`}
    >
      {raid.metadata?.boss_emoji || "🥊"}
    </span>
  );

  if (hero) {
    return (
      <div className="flex min-h-0 flex-1 items-center gap-10">
        {emoji}
        <div className="min-w-0 flex-1">
          <div className="flex items-end justify-between gap-6">
            <div className="min-w-0">
              <p className="text-[32px] font-black leading-none text-red-300">이번 주 보스</p>
              <p className="mt-3 truncate pb-1 text-[72px] font-black leading-[1.1] text-white">{name}</p>
            </div>
            <p className="shrink-0 pb-1 text-[32px] font-black leading-none text-white/70">
              {completed ? (
                <span className="text-[44px] text-amber-300">쓰러뜨렸어요!</span>
              ) : (
                <>
                  남은 체력 <span className="text-[88px] leading-none tabular-nums text-amber-300">{left.toLocaleString()}</span>
                  <span className="tabular-nums"> / {hp.toLocaleString()}</span>
                </>
              )}
            </p>
          </div>
          <div className="mt-4">{bar}</div>
          <p className="mt-4 break-keep text-[32px] font-bold leading-snug text-white/80">
            {completed
              ? `이번 주에 온 회원 모두 「${reward}」 칭호를 받아요`
              : `오늘 운동하면 한 방! 다 함께 이기면 「${reward}」 칭호`}
          </p>
        </div>
      </div>
    );
  }
  return (
    <div>
      <div className="flex items-center gap-3">
        {emoji}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[28px] font-black leading-tight text-white">{name}</p>
          <p className="text-[22px] font-black leading-tight tabular-nums text-amber-300">
            {completed ? "쓰러뜨렸어요!" : `남은 체력 ${left.toLocaleString()} / ${hp.toLocaleString()}`}
          </p>
        </div>
      </div>
      <div className="mt-3">{bar}</div>
      <p className="mt-2 truncate text-[20px] font-bold leading-snug text-white/70">
        {completed ? `온 회원 모두 「${reward}」 칭호` : `이기면 모두 「${reward}」 칭호`}
      </p>
    </div>
  );
};

/** 레이드 띠 다시 읽기 간격 */
export const RAID_REFRESH_MS = 2 * 60_000;

const LiveGymRaidStrip = ({ branchName, variant = "center", load: loadProp, fallback }: LiveGymRaidStripProps) => {
  const [raids, setRaids] = useState<RaidRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const loadRef = useRef(loadProp);
  loadRef.current = loadProp;

  useEffect(() => {
    if (!branchName) return;

    const load = async () => {
      if (loadRef.current) {
        const rows = await loadRef.current().catch(() => null);
        if (rows) setRaids(rows);
        return;
      }
      try {
        const { data } = await supabase
          .from("boxing_gym_raids")
          .select("id, title, raid_type, current_value, target_value, status, end_date")
          .eq("branch_name", branchName)
          .in("status", ["active", "completed"])
          .order("end_date", { ascending: true });

        if (data && data.length > 0) {
          setRaids(data as unknown as RaidRow[]);
        } else {
          setRaids([]);
        }
      } catch {
        // anon RLS 거부 등 — silent
        setRaids([]);
      }
    };

    void load().finally(() => setLoaded(true));
    // 2분마다 (2026-12-11 DB 5단계 ① — 예전 30초) · 보스 진행은 5분 예약 작업이 올리므로 30초 읽기는 같은 값만 받았다.
    const t = setInterval(() => void load(), RAID_REFRESH_MS);
    return () => clearInterval(t);
  }, [branchName]);

  if (raids.length === 0) return loaded && fallback ? <>{fallback}</> : null;

  const isSidebar = variant === "sidebar";

  // 회원이 적은 시간의 큰 판 — 보스(없으면 첫 목표) 하나만 크게 (2026-12-22)
  if (variant === "hero") {
    const boss = raids.find((r) => r.raid_type === "attendance");
    if (!boss) return fallback ? <>{fallback}</> : null;
    return (
      <section
        aria-label="이번 주 보스"
        className="flex min-h-0 flex-1 flex-col rounded-3xl border border-red-500/30 bg-gradient-to-br from-red-950/50 via-gray-900/80 to-gray-950 px-10 py-4"
      >
        <TvBoss raid={boss} completed={boss.current_value >= boss.target_value || boss.status === "completed"} hero />
      </section>
    );
  }

  return (
    <div
      className={`rounded-2xl border-2 border-primary/30 bg-gradient-to-r from-primary/10 via-gray-900/80 to-primary/10 ${
        isSidebar ? "px-4 py-3" : "mx-6 mb-4 px-6 py-5"
      }`}
    >
      <div className={`flex items-center gap-2 ${isSidebar ? "mb-3" : "mb-4 gap-3"}`}>
        <Flag className={isSidebar ? "h-5 w-5 text-primary" : "h-7 w-7 text-primary"} />
        <h2
          className={`font-black tracking-wide text-primary ${
            isSidebar ? "text-[24px] leading-none" : "text-2xl"
          }`}
        >
          {isSidebar ? "우리 지점 목표" : "우리 지점 목표 — 함께 채워요"}
        </h2>
        <div className="h-px flex-1 bg-gradient-to-r from-primary/40 to-transparent" />
      </div>

      <div
        className={`grid gap-2.5 ${
          isSidebar ? "grid-cols-1" : "grid-cols-1 lg:grid-cols-3"
        }`}
      >
        {raids.slice(0, 3).map((r) => {
          const percentage = Math.min(
            100,
            r.target_value > 0
              ? Math.round((r.current_value / r.target_value) * 100)
              : 0,
          );
          const completed = percentage >= 100 || r.status === "completed";

          if (r.raid_type === "attendance") {
            return (
              <div
                key={r.id}
                className={`rounded-xl border ${isSidebar ? "px-3 py-2.5" : "px-4 py-3"} ${
                  completed ? "border-yellow-500/50 bg-yellow-500/5" : "border-red-500/40 bg-red-500/5"
                }`}
                style={{ boxShadow: completed ? "0 0 30px hsla(42, 90%, 64%, 0.4)" : undefined }}
              >
                <TvBoss raid={r} completed={completed} hero={false} />
              </div>
            );
          }

          return (
            <div
              key={r.id}
              className={`rounded-xl border ${
                isSidebar ? "px-3 py-2" : "px-4 py-3"
              } ${
                completed
                  ? "border-yellow-500/50 bg-yellow-500/5"
                  : "border-white/10 bg-black/30"
              }`}
              style={{
                boxShadow: completed
                  ? "0 0 30px hsla(42, 90%, 64%, 0.4)"
                  : undefined,
              }}
            >
              <div className={`${isSidebar ? "mb-1.5" : "mb-2"} flex items-center justify-between gap-2`}>
                <p
                  className={`flex items-center gap-1 truncate font-black text-white ${
                    isSidebar ? "text-sm" : "text-base gap-1.5"
                  }`}
                >
                  <span>
                    {RAID_TYPE_EMOJI[r.raid_type] ?? "🎯"}
                  </span>
                  {r.title}
                </p>
                <p
                  className={`shrink-0 font-black tabular-nums ${
                    isSidebar ? "text-sm" : "text-lg"
                  } ${completed ? "text-yellow-400" : "text-primary"}`}
                >
                  {percentage}%
                </p>
              </div>

              {/* 진척바 */}
              <div
                className={`overflow-hidden rounded-full bg-gray-800/80 ${
                  isSidebar ? "h-2" : "h-3"
                }`}
              >
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${percentage}%` }}
                  transition={{ duration: 1.2, ease: "easeOut" }}
                  className={`h-full ${
                    completed
                      ? "bg-gradient-to-r from-yellow-400 to-yellow-500"
                      : "bg-gradient-to-r from-primary via-reward to-primary"
                  }`}
                />
              </div>

              <p
                className={`mt-1 text-gray-400 tabular-nums ${
                  isSidebar ? "text-[10px]" : "mt-1.5 text-xs"
                }`}
              >
                {Math.round(r.current_value).toLocaleString()} /{" "}
                {Math.round(r.target_value).toLocaleString()}{" "}
                <span className="text-gray-600">
                  · {RAID_TYPE_LABEL[r.raid_type] ?? r.raid_type}
                </span>
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default LiveGymRaidStrip;

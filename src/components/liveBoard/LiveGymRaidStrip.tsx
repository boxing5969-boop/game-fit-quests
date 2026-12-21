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

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Flag } from "lucide-react";

import WeeklyBossBar from "@/components/engagement/WeeklyBossBar";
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
  /** "center" = 가로 그리드 (기본), "sidebar" = 세로 스택 (우측 패널용), "inline" = 153 ARENA 「ON THE FLOOR」 제목 줄 오른쪽 한 줄 (2026-12-21) */
  variant?: "center" | "sidebar" | "inline";
  /**
   * TV 열쇠로 읽기 (board_gym_raids · 2026-12-06) — TV 는 로그인이 없어 표를 바로 읽으면 늘 비어 띠가 안 보였다.
   * null 이면 읽기 실패 — 그전 화면을 그대로 둔다. 없으면 예전처럼 표를 바로 읽는다.
   */
  load?: () => Promise<RaidRow[] | null>;
}

/** 레이드 띠 다시 읽기 간격 */
export const RAID_REFRESH_MS = 2 * 60_000;

const LiveGymRaidStrip = ({ branchName, variant = "center", load: loadProp }: LiveGymRaidStripProps) => {
  const [raids, setRaids] = useState<RaidRow[]>([]);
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

    void load();
    // 2분마다 (2026-12-11 DB 5단계 ① — 예전 30초) · 보스 진행은 5분 예약 작업이 올리므로 30초 읽기는 같은 값만 받았다.
    const t = setInterval(() => void load(), RAID_REFRESH_MS);
    return () => clearInterval(t);
  }, [branchName]);

  if (raids.length === 0) return null;

  // 153 ARENA 한 줄 (2026-12-21 · 문서 15) — 주간 보스가 있으면 보스, 없으면 첫 목표 하나
  if (variant === "inline") {
    const r = raids.find((x) => x.raid_type === "attendance") ?? raids[0];
    const hp = Math.max(0, Math.round(r.target_value));
    const hit = Math.max(0, Math.round(r.current_value));
    const done = r.status === "completed" || (hp > 0 && hit >= hp);
    if (r.raid_type === "attendance") {
      const left = Math.max(0, hp - hit);
      const pct = hp > 0 ? Math.round((left / hp) * 100) : 0;
      const name = r.metadata?.boss_name || r.title.replace(/^이번 주 보스\s*·\s*/, "");
      const reward = r.metadata?.reward_title_label || "보스 칭호";
      return (
        <div className="flex items-center gap-4">
          <span
            aria-hidden
            className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-[30px] ring-1 ${
              done ? "bg-amber-400/15 ring-amber-300/50 grayscale" : "bg-red-500/15 ring-red-400/40"
            }`}
          >
            {r.metadata?.boss_emoji || "🥊"}
          </span>
          <div className="min-w-0">
            <p className={`text-[17px] font-bold leading-none ${done ? "text-amber-300" : "text-red-300"}`}>이번 주 보스</p>
            <p className="mt-1.5 truncate text-[26px] font-extrabold leading-none text-white">{name}</p>
          </div>
          <div className="w-[300px] shrink-0">
            <div className="flex items-baseline justify-between">
              <span className="text-[17px] font-semibold text-white/50">{done ? `KO · 「${reward}」 칭호` : "남은 체력 · 온 날마다 한 방"}</span>
              <span className={`tv-num text-[26px] font-bold leading-none ${done ? "text-amber-300" : "text-white"}`}>
                {done ? "KO" : `${left.toLocaleString()} / ${hp.toLocaleString()}`}
              </span>
            </div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-gradient-to-r from-red-500 via-orange-500 to-amber-400" style={{ width: `${done ? 0 : pct}%` }} />
            </div>
          </div>
        </div>
      );
    }
    const pct = Math.min(100, hp > 0 ? Math.round((hit / hp) * 100) : 0);
    return (
      <div className="flex items-center gap-4">
        <span aria-hidden className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#3fe8c0]/10 text-[30px] ring-1 ring-[#3fe8c0]/40">
          {RAID_TYPE_EMOJI[r.raid_type] ?? "🎯"}
        </span>
        <div className="min-w-0">
          <p className="text-[17px] font-bold leading-none text-[#3fe8c0]">우리 지점 목표</p>
          <p className="mt-1.5 truncate text-[26px] font-extrabold leading-none text-white">{r.title}</p>
        </div>
        <div className="w-[300px] shrink-0">
          <div className="flex items-baseline justify-between">
            <span className="text-[17px] font-semibold text-white/50">{RAID_TYPE_LABEL[r.raid_type] ?? r.raid_type}</span>
            <span className={`tv-num text-[26px] font-bold leading-none ${done ? "text-amber-300" : "text-white"}`}>
              {hit.toLocaleString()} / {hp.toLocaleString()}
            </span>
          </div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/10">
            <div className={`h-full rounded-full ${done ? "bg-amber-400" : "bg-gradient-to-r from-[#0fb88f] to-[#3fe8c0]"}`} style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>
    );
  }

  const isSidebar = variant === "sidebar";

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
            isSidebar ? "text-base" : "text-2xl"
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
                <WeeklyBossBar
                  tone="dark"
                  compact={isSidebar}
                  emoji={r.metadata?.boss_emoji || "🥊"}
                  name={r.metadata?.boss_name || r.title.replace(/^이번 주 보스\s*·\s*/, "")}
                  hp={Math.round(r.target_value)}
                  hit={Math.round(r.current_value)}
                  defeated={completed}
                  rewardLabel={r.metadata?.reward_title_label || "보스 칭호"}
                />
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

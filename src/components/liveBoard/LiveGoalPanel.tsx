/** 라이브보드 「오늘의 목표」 — 회원이 1~3명이면 가운데 크게(hero), 그 밖엔 오른쪽 아래 칸(sidebar). 글은 lib/dailyGoal (2026-12-22 · 문서 15) */
import { dailyGoalOf } from "@/lib/dailyGoal";

const LiveGoalPanel = ({ now, variant }: { now: number; variant: "hero" | "sidebar" }) => {
  const goal = dailyGoalOf(now);
  if (variant === "sidebar") {
    return (
      <section aria-label="오늘의 목표" className="rounded-2xl border border-primary/30 bg-gray-950/70 px-6 py-5">
        <p className="text-[26px] font-black leading-none text-primary">오늘의 목표</p>
        <p className="mt-3 break-keep text-[34px] font-black leading-tight text-white">{goal.title}</p>
        <p className="mt-1 text-[52px] font-black leading-none tabular-nums text-white">{goal.rounds}라운드</p>
      </section>
    );
  }
  return (
    <section
      aria-label="오늘의 목표"
      className="flex min-h-0 flex-1 items-center justify-between gap-10 rounded-3xl border border-primary/30 bg-gradient-to-br from-emerald-950/40 via-gray-900/80 to-gray-950 px-14 py-4"
    >
      <div className="min-w-0">
        <p className="text-[38px] font-black leading-none text-primary">오늘의 목표</p>
        <p className="mt-6 break-keep text-[76px] font-black leading-[1.12] text-white">{goal.title}</p>
      </div>
      <p className="flex shrink-0 items-baseline whitespace-nowrap font-black leading-none text-white">
        <span className="text-[200px] tabular-nums">{goal.rounds}</span>
        <span className="ml-3 text-[72px]">라운드</span>
      </p>
    </section>
  );
};

export default LiveGoalPanel;

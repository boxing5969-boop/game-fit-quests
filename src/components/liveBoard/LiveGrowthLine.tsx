/** 「오늘의 1분 성장」 한 줄 — 회원이 3명일 때 보스 판 아래 (2026-12-22 · 문서 15). 켠 지점이 아니면 안 그린다. */
import { useTvGrowth } from "@/components/liveBoard/useTvGrowth";

const LiveGrowthLine = ({ branchName }: { branchName: string }) => {
  const growth = useTvGrowth(branchName);
  if (!growth) return null;
  return (
    <section
      aria-label="오늘의 1분 성장"
      className="mt-3 flex shrink-0 items-center gap-8 rounded-3xl border border-emerald-400/25 bg-gradient-to-r from-emerald-950/60 to-gray-950 px-10 py-3"
    >
      <p className="shrink-0 text-[28px] font-black leading-none text-emerald-300">오늘의 1분 성장</p>
      <p className="min-w-0 truncate text-[36px] font-black leading-snug text-white">{growth.headline}</p>
    </section>
  );
};

export default LiveGrowthLine;

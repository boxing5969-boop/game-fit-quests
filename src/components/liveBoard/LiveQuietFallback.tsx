/** 회원이 적은 시간인데 이번 주 보스가 없는 지점 — 1분 성장(켠 지점) 또는 로고 판 (2026-12-22 · 문서 15) */
import logoWhite from "@/assets/branding/153-logo-white.png";
import { useTvGrowth } from "@/components/liveBoard/useTvGrowth";

const LiveQuietFallback = ({ branchName }: { branchName: string }) => {
  const growth = useTvGrowth(branchName);
  return (
    <section className="flex min-h-0 flex-1 items-center gap-12 rounded-3xl border border-white/10 bg-gradient-to-br from-gray-900 to-gray-950 px-12 py-4">
      <img src={logoWhite} alt="153 BOXING GYM" className="h-36 w-auto shrink-0" draggable={false} />
      <p className="min-w-0 break-keep text-[56px] font-black leading-[1.2] text-white">
        {growth ? growth.headline : "다음 라운드도 함께해요"}
      </p>
    </section>
  );
};

export default LiveQuietFallback;

/**
 * 153 — 라이브보드 빈 상태 (지금 운동 중 0명).
 *   2026-12-22 대표님 「그렇게하자」(회원이 적은 시간에도 꽉 찬 화면): 로고 · 떠다니는 별 대신
 *   첫 라운드 한마디 + 「오늘의 1분 성장」(켠 지점 TV 만 · 번들 글이라 서버를 부르지 않는다) + 처음 오신 분 안내.
 *   1분 성장이 없는 지점은 로고가 그 자리를 채운다. 글자 28px 이상 · 계속 움직이는 것 없음(칠금점 TV).
 */
import logoWhite from "@/assets/branding/153-logo-white.png";
import { useTvGrowth } from "@/components/liveBoard/useTvGrowth";

export interface LiveBoardEmptyStateProps {
  branchName: string;
}

const LiveBoardEmptyState = ({ branchName }: LiveBoardEmptyStateProps) => {
  const growth = useTvGrowth(branchName);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 py-2">
      <p className="shrink-0 text-[44px] font-black leading-tight text-white">
        오늘의 다음 라운드, <span className="text-reward">누가 시작할까요?</span>
      </p>

      {growth ? (
        <section
          aria-label="오늘의 1분 성장"
          className="flex min-h-0 flex-1 flex-col justify-center rounded-3xl border border-emerald-400/25 bg-gradient-to-br from-emerald-950/50 via-gray-900/80 to-gray-950 px-12 py-6"
        >
          <p className="text-[36px] font-black leading-none text-emerald-300">오늘의 1분 성장</p>
          <h2 className="mt-5 break-keep text-[112px] font-black leading-[1.12] text-white">{growth.headline}</h2>
          {growth.sub && <p className="mt-5 break-keep text-[44px] font-bold leading-snug text-gray-300">{growth.sub}</p>}
          {growth.actionTitle && (
            <p className="mt-9 break-keep text-[46px] font-black leading-snug text-white">
              <span className="mr-4 text-emerald-300">오늘 하나</span>
              {growth.actionTitle}
            </p>
          )}
        </section>
      ) : (
        <div className="flex min-h-0 flex-1 items-center justify-center rounded-3xl border border-white/10 bg-gray-900/60">
          <img src={logoWhite} alt="153 BOXING GYM" className="h-56 w-auto" draggable={false} />
        </div>
      )}

      <p className="shrink-0 rounded-2xl bg-white/[0.07] px-8 py-4 text-[30px] font-bold leading-snug text-white">
        처음 오셨나요? 체험이 궁금하면 데스크에 편하게 물어보세요
      </p>
    </div>
  );
};

export default LiveBoardEmptyState;

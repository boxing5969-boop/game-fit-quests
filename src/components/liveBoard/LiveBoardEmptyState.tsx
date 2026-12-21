/**
 * 153 — 라이브보드 빈 상태 (오늘 활동 0명) 시그니처 화면.
 *
 * 체육관 모니터에 항상 떠있는 화면이라 빈 상태도 멋있어야 한다.
 *
 * 요소:
 *   · 마이복서153 로고 + 잔잔한 호흡
 *   · "오늘 첫 라운드를 누가 시작할까요?" 타이포
 *   · 누적 통계 (명예의 전당 수 — 오늘 방문 수는 대표님 요청으로 제거)
 *   · 별 / 입자 잔잔한 떠다님 (배경)
 *   · 시그니처 색감: 153 브랜드 톤
 */

import { motion } from "framer-motion";
import logoWhite from "@/assets/branding/153-logo-white.png";
import { isQrOnlyBranch } from "@/lib/checkinMode";

export interface LiveBoardEmptyStateProps {
  branchName: string;
  hallOfFameCount: number;
  /** arena = 153 ARENA 「ON THE FLOOR」 빈 자리 (2026-12-21 · 문서 15) — 로고 · 인사말은 머리줄 · 왼쪽 기둥이 이미 말한다 */
  variant?: "classic" | "arena";
}

/** 153 ARENA 빈 자리 — 회원 카드가 놓일 자리를 점선 카드 세 장으로 보여 주고, 어떻게 하면 뜨는지 한 줄 (움직임 없음 — TV 가 다시 칠하지 않게) */
const ArenaEmpty = ({ branchName }: { branchName: string }) => (
  <div className="flex h-full w-full flex-col">
    <div className="grid grid-cols-3 gap-4">
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="flex h-[162px] items-center gap-5 rounded-[20px] border-2 border-dashed border-white/[0.12] px-7"
          style={{ opacity: 1 - i * 0.28 }}
        >
          <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl bg-white/[0.04] text-[44px] font-light text-white/25">+</div>
          <div className="flex-1 space-y-3">
            <div className="h-6 w-3/5 rounded-full bg-white/[0.07]" />
            <div className="h-4 w-2/5 rounded-full bg-white/[0.05]" />
          </div>
        </div>
      ))}
    </div>
    <div className="mt-12">
      <p className="text-[52px] font-extrabold leading-tight tracking-[-0.03em] text-white">
        첫 입장을 <span className="text-[#3fe8c0]">기다리는 중</span>
      </p>
      <p className="mt-3 text-[26px] font-semibold text-white/55">
        {isQrOnlyBranch(branchName)
          ? "들어와서 왼쪽 QR을 찍으면 여기에 바로 떠요"
          : "얼굴 인식이나 왼쪽 QR로 출석하면 여기에 바로 떠요"}
      </p>
    </div>
  </div>
);

const LiveBoardEmptyState = ({
  branchName,
  hallOfFameCount,
  variant = "classic",
}: LiveBoardEmptyStateProps) => {
  if (variant === "arena") return <ArenaEmpty branchName={branchName} />;
  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden">
      {/* 배경 — 떠다니는 별/입자 */}
      <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
        {[...Array(20)].map((_, i) => (
          <motion.span
            key={i}
            className="absolute select-none"
            style={{
              left: `${(i * 47) % 100}%`,
              top: `${(i * 31) % 100}%`,
              fontSize: `${10 + (i % 4) * 4}px`,
              color:
                i % 3 === 0 ? "#F6C453" : i % 3 === 1 ? "#FFFFFF" : "#E8553A",
              opacity: 0.15,
            }}
            animate={{
              y: [0, -15, 0],
              opacity: [0.1, 0.35, 0.1],
            }}
            transition={{
              duration: 3 + (i % 3),
              repeat: Infinity,
              delay: i * 0.15,
              ease: "easeInOut",
            }}
          >
            {i % 3 === 0 ? "✨" : i % 3 === 1 ? "⭐" : "·"}
          </motion.span>
        ))}
      </div>

      {/* 중앙 콘텐츠 */}
      <div className="relative z-10 flex flex-col items-center gap-6 px-8 text-center">
        {/* 153 시그니처 로고 + 글러브 (회원이 설정한 캐릭터가 아닌 일반 sprite 표시 안 함) */}
        <motion.div
          animate={{
            y: [0, -8, 0],
            scale: [1, 1.02, 1],
          }}
          transition={{
            duration: 3,
            repeat: Infinity,
            ease: "easeInOut",
          }}
          className="flex flex-col items-center gap-3"
        >
          {/* 153 공식 로고(심볼+워드마크). 원본 비율 그대로.
              로고가 브랜드를 이미 말하고 있어 같은 이름을 글자로 반복하지 않는다. */}
          <img src={logoWhite} alt="153 BOXING GYM" className="h-40 w-auto" draggable={false} />
          <p className="text-lg font-bold text-white/40">{branchName} · 오늘도 복싱 레벨업 중</p>
        </motion.div>

        {/* 시그니처 메시지 */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.4 }}
          className="space-y-3"
        >
          <p className="text-3xl font-black text-white">
            오늘 첫 라운드를{" "}
            <span className="text-reward">누가 시작할까요?</span>
          </p>
          <p className="text-lg font-bold text-white/40">
            출석 체크 후 운동을 시작하면 이곳에 표시됩니다
          </p>
        </motion.div>

        {/* 통계 카드 */}
        {hallOfFameCount > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.7 }}
            className="mt-2 flex items-center gap-4"
          >
            {hallOfFameCount > 0 && (
              <div className="rounded-2xl border border-yellow-500/30 bg-yellow-500/10 px-6 py-3">
                <p className="text-xs font-bold uppercase tracking-wider text-yellow-400">
                  명예의 전당
                </p>
                <p className="number-font mt-0.5 text-3xl font-black text-yellow-300 tabular-nums">
                  {hallOfFameCount}
                  <span className="ml-1 text-base text-yellow-600">명</span>
                </p>
              </div>
            )}
          </motion.div>
        )}
      </div>
    </div>
  );
};

export default LiveBoardEmptyState;

/**
 * 153 QUEST — 홈 화면 몰입 섹션 컨테이너.
 *
 * HomePage 에는 본 컴포넌트 하나만 import 한다.
 * 7단계에서 복싱 IQ 모달은 본 컴포넌트가 자체 관리하도록 연결.
 * 챌린지 아레나/챔피언 일기는 8단계에서 onOpenXxx 콜백으로 교체.
 */

import { useState } from "react";
import { BookOpen, Megaphone } from "lucide-react";

import OsamiDailyBriefingCard from "./OsamiDailyBriefingCard";
import TodayQuestMiniPanel from "./TodayQuestMiniPanel";

/** 리턴 라운드 · 오늘의 라운드 보조 퀘스트 — 잠시 숨김 (2026-10-15 대표님: "복잡하기만 하고, 기존에 하고 있는
 *  챌린지(라이브 보드에 떠 있는 153 챌린지)만 보이게"). 다시 보이려면 true. 튜토리얼 1일차의 해당 단계도 함께 뺐다
 *  (tutorial_global_overrides.step_order["1"]). */
const SHOW_SIDE_QUESTS = false;
import BoxingAcademyQuizModal from "./BoxingAcademyQuizModal";
import FunChallengeArenaSheet from "./FunChallengeArenaSheet";
import ChampionJournalSheet from "./ChampionJournalSheet";
import SecondCheerSheet from "./SecondCheerSheet";
import ReturnRoundBanner from "./ReturnRoundBanner";
import ReturnRoundSheet from "./ReturnRoundSheet";
import CornermanCard from "./CornermanCard";
import CornermanSheet from "./CornermanSheet";
import GymRaidCard from "./GymRaidCard";
import { useKidsMode } from "@/hooks/useKidsMode";
import PartnerCallCard from "./PartnerCallCard";
import TitleMatchFeedCard from "./TitleMatchFeedCard";
import GearShareCard from "./GearShareCard";
import TimeCrewCard from "./TimeCrewCard";

export interface HomeEngagementSectionProps {
  /** 외부에서 복싱 IQ 진입을 가로채고 싶을 때만 지정. 기본은 본 컴포넌트가 모달을 연다. */
  onOpenAcademy?: () => void;
  /** 외부에서 챌린지 아레나 진입을 가로채고 싶을 때만 지정. 기본은 본 컴포넌트가 시트를 연다. */
  onOpenChallengeArena?: () => void;
  /** 외부에서 챔피언 일기 진입을 가로채고 싶을 때만 지정. 기본은 본 컴포넌트가 시트를 연다. */
  onOpenChampionJournal?: () => void;
  /** 외부에서 세컨드 응원 진입을 가로채고 싶을 때만 지정. 기본은 본 컴포넌트가 시트를 연다. */
  onOpenSecondCheer?: () => void;
  /**
   * 64-AS: 카드 렌더 모드.
   *   · 'all' (기본) — 홈 등 모든 카드 (개인 + 커뮤니티)
   *   · 'personal' — 153 QUEST: 리턴 라운드 / 컨디션 / 오삼 브리핑 / 오늘의 퀘스트 미니
   *   · 'community' — 153 커뮤니티: 세컨드 응원 / 코너맨 / 짐 레이드
   */
  mode?: "all" | "personal" | "community";
}

const HomeEngagementSection = ({
  onOpenAcademy,
  onOpenChallengeArena,
  onOpenChampionJournal,
  onOpenSecondCheer,
  mode = "all",
}: HomeEngagementSectionProps) => {
  // 지점 목표(주간 보스)는 153키즈에만 (2026-12-22 대표님)
  const kids = useKidsMode();
  const [showAcademy, setShowAcademy] = useState(false);
  const [showArena, setShowArena] = useState(false);
  const [showJournal, setShowJournal] = useState(false);
  const [showCheer, setShowCheer] = useState(false);
  // v1.5 15단계 — 리턴 라운드
  const [showReturn, setShowReturn] = useState(false);
  // v2 19단계 — 코너맨
  const [showCornerman, setShowCornerman] = useState(false);

  const handleAcademy = onOpenAcademy ?? (() => setShowAcademy(true));
  const handleChallenge = onOpenChallengeArena ?? (() => setShowArena(true));
  const handleJournal = onOpenChampionJournal ?? (() => setShowJournal(true));
  const handleCheer = onOpenSecondCheer ?? (() => setShowCheer(true));

  // 64-AS: mode 별 카드 분리
  const showPersonal = mode === "all" || mode === "personal";
  const showCommunity = mode === "all" || mode === "community";

  return (
    <div className="space-y-4">
      {showPersonal && (
        <>
          {SHOW_SIDE_QUESTS && (
            <div data-tour="return-round-banner">
              <ReturnRoundBanner onOpen={() => setShowReturn(true)} />
            </div>
          )}
          {/* 컨디션 게이지는 챔피언 일기 시트로 통합됨 — 일기 작성 시 함께 기록. */}
          <div data-tour="osami-briefing-card">
            <OsamiDailyBriefingCard />
          </div>
          {SHOW_SIDE_QUESTS && (
            <div data-tour="quest-mini-panel">
              <TodayQuestMiniPanel
                onOpenAcademy={handleAcademy}
                onOpenChallengeArena={handleChallenge}
                onOpenChampionJournal={handleJournal}
              />
            </div>
          )}
        </>
      )}

      {showCommunity && (
        <>
      {/* ─── 챔피언 일기 (153 챌린지에서 153 커뮤니티 로 이관) ───
          data-tour: 7일 캠프 / 커스텀 튜토리얼이 이 카드를 강조·이동 대상으로 잡음. */}
      <button
        type="button"
        onClick={handleJournal}
        data-tour="champion-journal-card"
        className="flex w-full items-center gap-3 rounded-card border border-border bg-card px-3.5 py-3 text-left transition-all active:scale-[0.99] hover:border-primary/40"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <BookOpen className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-label font-bold text-primary">
            오늘 운동 한 줄
          </p>
          <p className="mt-0.5 truncate text-label font-bold text-foreground">
            오늘 컨디션 + 한 줄 + 사진
          </p>
          <p className="mt-0.5 truncate text-label text-muted-foreground">
            커뮤니티에 올라가고 동료들이 153으로 응원해요.
          </p>
        </div>
        {kids.on && (
        <div className="shrink-0 text-right">
          <p className="text-label font-bold text-reward">
            보상
          </p>
          <p className="mt-0.5 text-micro font-bold text-reward">머니 +50</p>
        </div>
        )}
        <span className="ml-1 shrink-0 text-micro font-bold text-primary">
          열기 →
        </span>
      </button>

      {/* ─── 세컨드 응원 (커뮤니티 미션) ─── */}
      <button
        type="button"
        onClick={handleCheer}
        className="flex w-full items-center gap-3 rounded-card border border-border bg-card px-3.5 py-3 text-left transition-all active:scale-[0.99] hover:border-primary/40"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Megaphone className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-label font-bold text-primary">
            응원 보내기
          </p>
          <p className="mt-0.5 truncate text-label font-bold text-foreground">
            오늘 운동한 동료에게 응원을 보내요
          </p>
          <p className="mt-0.5 truncate text-label text-muted-foreground">
            받은 사람에게 응원 알림이 바로 가요.
          </p>
        </div>
        <span className="ml-1 shrink-0 text-micro font-bold text-primary">
          열기 →
        </span>
      </button>

      {/* ─── v2 19단계: 복싱파트너(예전 코너맨) ─── */}
      <CornermanCard onOpen={() => setShowCornerman(true)} />

      {/* ─── v2 21단계: 짐 레이드 (지점 누적 목표) ─── */}
      {kids.on && <GymRaidCard />}

      {/* ─── 153 커뮤니티 확장 ───
           복싱은 짝이 필요한 운동이라 '오늘 파트너'를 맨 앞에 둔다.
           타이틀매치 축하는 회원이 글을 쓰지 않아도 채워지는 유일한 카드다.
           네 카드 모두 시트를 자체 보유한다(부모 state 폭증 방지 — GymRaidCard 방식). */}
      <PartnerCallCard />
      <TitleMatchFeedCard />
      <GearShareCard />
      <TimeCrewCard />
        </>
      )}

      <BoxingAcademyQuizModal
        open={showAcademy}
        onClose={() => setShowAcademy(false)}
      />

      <FunChallengeArenaSheet
        open={showArena}
        onClose={() => setShowArena(false)}
      />

      <ChampionJournalSheet
        open={showJournal}
        onClose={() => setShowJournal(false)}
      />

      <SecondCheerSheet
        open={showCheer}
        onClose={() => setShowCheer(false)}
      />

      <ReturnRoundSheet
        open={showReturn}
        onClose={() => setShowReturn(false)}
      />

      <CornermanSheet
        open={showCornerman}
        onClose={() => setShowCornerman(false)}
      />
    </div>
  );
};

export default HomeEngagementSection;

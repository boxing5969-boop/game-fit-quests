import { useEffect, useState, useCallback, useRef, Fragment, lazy, Suspense } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { User, Ticket, Trophy, Settings, ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/contexts/AuthContext";
import { useLocalProgress } from "@/hooks/useLocalProgress";
// useRetention: 홈 리스타트 루틴 배너 제거로 사용처 없음 (필요 시 복구).
import { useOnboardingState } from "@/hooks/useOnboardingState";
import { useActivitySession, type ActivitySession } from "@/hooks/useActivitySession";
import { useWallet } from "@/hooks/useWallet";
import { useMemberCharacterAssignment } from "@/hooks/useCharacterData";
import {
  useRecordAttendance,
  useLevels,
} from "@/hooks/useQuestData";
import { useDivisionRanking } from "@/hooks/useRankingData";
import { supabase } from "@/integrations/supabase/client";

import type { Enums } from "@/integrations/supabase/types";
import { isManagerRole, toGlobalLevel } from "@/lib/rankLabels";
import { getLevelById } from "@/data/allLevelsData";
import { RANK_LABELS } from "@/data/sharedConstants";

import CharacterSprite from "@/components/CharacterSprite";
import RankBadge from "@/components/RankBadge";
//   회원이 QR 체크인 버튼 누를 때만 다운로드. 평소 홈 진입엔 불필요.
// QR 체크인은 폐지 — 출석은 입구 얼굴 인식으로 자동 기록된다 (2026-09-02).
import HomeSeasonCard from "@/components/home/HomeSeasonCard";
import HomeGoalCard from "@/components/home/HomeGoalCard";
import HomeTeam153Card from "@/components/home/HomeTeam153Card";
import { useTeam153Me } from "@/services/team153Service";
import { repBandText } from "@/lib/team153Band";
import VictoryPoseHost from "@/components/character/VictoryPoseHost";
// 단계 47 — 홈 상단 정리: 오늘 할 일 / 오삼이 한마디 (기존 컴포넌트 0 변경)
import TodayFocusCard from "@/components/home/TodayFocusCard";
import OsamiHomeNote from "@/components/home/OsamiHomeNote";
// RetentionBanner 는 홈에서 제거 (Settings 의 widget pref 는 유지되어 향후 복구 가능).
// TutorialOverlay / TutorialCompleteModal: 랭킹업 입단식 리뉴얼로 글로벌
// InductionCeremonyOverlay (App.tsx) 가 대체. 기존 컴포넌트 파일은 보존되어
// 있으며 롤백 시 import 만 복구하면 된다.
import { MasterProgressCard } from "@/components/master/MasterProgressCard";
// HomeEngagementSection 은 별도 메뉴 (/myboxer/quest, MyBoxerQuestPage) 로 이전.
import { useHomeLayout, type HomeWidgetId } from "@/lib/homeLayout";
import TodayActionCard, { type TodayActionState } from "@/components/home/TodayActionCard";
import WorkoutFinishCard from "@/components/home/WorkoutFinishCard";
import MileageCard from "@/components/home/MileageCard";
import HomeCardDecoRow from "@/components/cardDeco/HomeCardDecoRow";
import { useMyCardDeco } from "@/services/cardDecoService";
import HomeWorkoutCard from "@/components/home/HomeWorkoutCard";
import HomePtCard from "@/components/pt/HomePtCard";
import LevelUpRequestCard from "@/components/LevelUpRequestCard";
import NextLevelDemoStrip from "@/components/home/NextLevelDemoStrip";
import { homeLevelDemo } from "@/lib/nextLevelGuideSample";
import { useLevelCycleProgress, promotionHint } from "@/hooks/useLevelCycleProgress";
import {
  STAFF_CHAMPION_LABEL, STAFF_CHAMPION_LEVEL, STAFF_CHAMPION_LINE, isStaffProfile, staffChampionLine, staffDisplayName, staffTitleLabel,
} from "@/lib/staffDisplay";
import { useLevelupRules } from "@/hooks/useLevelupRules";
import { authorityLabel } from "@/lib/levelAuthority";
import { useMyWorkoutToday } from "@/hooks/useWorkoutTime";
import QuickAccessRow from "@/components/home/QuickAccessRow";
import HomeMoreSection from "@/components/home/HomeMoreSection";
import HomeMenuGrid from "@/components/home/HomeMenuGrid";
import AppSearchButton from "@/components/search/AppSearchButton";
import { TabIcon } from "@/components/icons/tabIcons";
import DmHeaderButton from "@/components/dm/DmHeaderButton";
import NotificationBellButton from "@/components/notifications/NotificationBellButton";
import PushOptInCard from "@/components/notifications/PushOptInCard";
import { useAdConsentState } from "@/hooks/useAdConsentState";
import { showAdOffer } from "@/lib/marketingConsent";
import SurveyNudgeCard from "@/components/survey/SurveyNudgeCard";
import GoodsNudgeCard from "@/components/goods/GoodsNudgeCard";
import GuardianHomeCard from "@/components/guardian/GuardianHomeCard";
import WorkoutFinishPrompt from "@/components/guardian/WorkoutFinishPrompt";
import GuestEventPopup from "@/components/notices/GuestEventPopup";
import HomeNoticeBoard from "@/components/home/HomeNoticeBoard";
import BirthdayCongratsCard from "@/components/home/BirthdayCongratsCard";
import GrowthLessonCard from "@/components/home/GrowthLessonCard";
import HomeAffirmLine from "@/components/home/HomeAffirmLine";
import { useKidsMode } from "@/hooks/useKidsMode";
import { useHomeStages } from "@/hooks/useHomeStages";
import OfficeEntryCard from "@/components/office/OfficeEntryCard";
import HomeCleanCard from "@/components/home/HomeCleanCard";
import HomeRingRecCard from "@/components/home/HomeRingRecCard";
import CommunityTodayStrip from "@/components/home/CommunityTodayStrip";
import HomePullToRefresh from "@/components/home/HomePullToRefresh";
import { useTodayBirthdays } from "@/services/birthdayService";
import HandWrapPracticeCard from "@/components/handwrap/HandWrapPracticeCard";
import TitleMatchInvitePopup from "@/components/titlematch/TitleMatchInvitePopup";
import RenewalNoticePopup from "@/components/membership/RenewalNoticePopup";
import StoryRpgEntryCard from "@/components/story-rpg/StoryRpgEntryCard";
import BoxerLicenseCard from "@/components/license/BoxerLicenseCard";
import { getMasterLevelDefinition } from "@/data/masterTierData";
import { useDisplayMode } from "@/hooks/useDisplayMode";
import { useAvatarUpload } from "@/hooks/useAvatarUpload";
import { useAvatarRewardAutoClaim, useAvatarRewardState } from "@/hooks/useAvatarReward";
import { rewardHint } from "@/lib/avatarReward";
import { isPtMember } from "@/lib/ptMember";
import { isPtDemo } from "@/services/ptBookingService";
import { useLevelUpNotifications } from "@/hooks/useLevelUpNotifications";
import { useHofRewardsAutoClaim } from "@/hooks/useHofRewardsAutoClaim";
import { useMemberLicense } from "@/hooks/use153King";

import {
  AppPage,
  PageHeader,
  XPBar,
  RankingItem,
  NotificationBanner,
} from "@/components/ui/rankingup";

// 아이 홈 · 지도자 홈은 그 사람만 받는다 — 회원 홈이 먼저 뜨게 (2026-12-22 · 문서 96)
// 누를 때만 뜨는 창 · 도전 화면은 열 때 받는다 — 홈 첫 파일을 가볍게 (2026-12-23 대표님 「로딩이 아예없는 앱」 · 문서 96).
// 한 번 열면 계속 두어 닫힐 때 움직임이 그대로다(useOpenedOnce).
const SelfChallengeFlow = lazy(() => import("@/components/SelfChallengeFlow"));
const LevelUpModal = lazy(() => import("@/components/LevelUpModal").catch(() => ({ default: () => null })));
const HomeCustomizeSheet = lazy(() => import("@/components/home/HomeCustomizeSheet").catch(() => ({ default: () => null })));
const NicknameLikeSheet = lazy(() => import("@/components/engagement/NicknameLikeSheet").catch(() => ({ default: () => null })));
const NicknameEditSheet = lazy(() => import("@/components/license/NicknameEditSheet").catch(() => ({ default: () => null })));
/** 한 번이라도 열렸는가 — 그 뒤로는 그려 둔다 */
const useOpenedOnce = (open: boolean): boolean => {
  const [opened, setOpened] = useState(open);
  useEffect(() => {
    if (open) setOpened(true);
  }, [open]);
  return open || opened;
};
const KidsHome = lazy(() => import("@/components/kids/KidsHome").catch(() => ({ default: () => null })));
const LeaderHome = lazy(() => import("@/components/leader/LeaderHome").catch(() => ({ default: () => null })));
// 광고 소식 받기 감사 마일리지 카드 — 그릴 회원만 받는다 (2026-12-22 · 문서 93)
const AdConsentOfferCard = lazy(() => import("@/components/consent/AdConsentOfferCard").catch(() => ({ default: () => null })));

/**
 * 2026-09-29 대표님: "로그인해서 들어가면 전체 메뉴만 보이게 · 1번 메뉴 MY복서에 기존 홈 화면".
 *   · view="menu"    (/home)    — 머리글 + 전체 메뉴만. 로그인·하단 '홈' 탭이 여기로 온다.
 *   · view="myboxer" (/myboxer) — 예전 홈 화면 그대로(라이센스 카드·오늘의 할 일·순위·더 보기) + 뒤로 버튼.
 * 두 화면이 같은 컴포넌트라 앱 접속 출석·레벨업 알림·명예의 전당 보상·온보딩 이동·진행 중 도전(전체 화면)
 * 같은 부수 동작은 첫 화면(전체 메뉴)에서도 예전과 똑같이 돈다.
 */
const HomePage = ({ view = "menu" }: { view?: "menu" | "myboxer" }) => {
  const navigate = useNavigate();
  const { user, profile, progress, role, realRole, viewAsMember, refreshProgress, refreshProfile } = useAuth();
  // 👦 키즈 모드 — 만 13세 이하 회원은 키즈 홈(오늘의 미션 스티커 · 큰 타일) · 아이에게 안 맞는 칸은 숨김 (2026-12-14 · 문서 89)
  const kids = useKidsMode();
  const adOffer = showAdOffer(useAdConsentState().consent);
  const queryClient = useQueryClient();
  const { data: levels } = useLevels();
  // useMyBadges 호출 제거 — 배지 섹션 제거 후 결과 미사용인데 홈 진입마다
  // member_badges 조회가 나감. 복구 시 useQuestData 의 훅을 다시 호출하면 됨.
  // 챔피언 머니는 MY복서 머리글에만 보인다 — 첫 화면에서는 읽지 않는다 (2026-12-23 · 문서 96)
  const { data: walletData } = useWallet(view === "myboxer");
  const { data: myCharacter } = useMemberCharacterAssignment();
  const attendance = useRecordAttendance();
  const { markFirstVisit } = useOnboardingState();
  const { totalXp, metrics } = useLocalProgress();
  // 승급 진행도 — 홈 카드 막대의 단일 출처 (서버 계산). 대표님 결정(2026-09-22): 막대 = 승급 진행도.
  const { data: levelCycle } = useLevelCycleProgress();
  // 「다음 레벨까지」 예시 (?lvdemo=1 · 4 · 10 · wait) — 지도진 · 마스터 계정에는 이 카드가 없어서, 회원 화면 모습을 볼 수 있게 (운영진 미리 보기)
  const [homeParams] = useSearchParams();
  // 첫 화면 → 바로 아래 칸 → 내려올 때 나머지 (2026-12-23 · 문서 96 4단계). 알림 링크(주소에 ? 가 붙음) · MY복서는 한 번에
  const stages = useHomeStages(view !== "menu" || homeParams.toString() !== "");
  // 순위는 아래쪽 칸 — 그 칸을 그릴 때 읽는다
  const { data: ranking } = useDivisionRanking(50, undefined, stages.far);
  const lvDemoParam = homeParams.get("lvdemo");
  // 알림 · TV QR · 앱 업데이트의 옛 운동 달력 링크 '/home?cal=날짜' → 스케줄러 화면으로 (2026-12-03 홈에서 뺌)
  const calParam = homeParams.get("cal");
  useEffect(() => {
    if (calParam) navigate(`/scheduler?cal=${encodeURIComponent(calParam)}`, { replace: true });
  }, [calParam, navigate]);
  // 속도 재기 — 홈이 처음 그려진 때(문서 96 · performance.getEntriesByName('mb153:home'))
  useEffect(() => {
    try {
      if (!performance.getEntriesByName("mb153:home").length) performance.mark("mb153:home");
    } catch {
      /* 표시를 못 남겨도 그대로 */
    }
    // 회원 폰의 실제 속도 — 홈 요청이 끝날 때쯤 숫자만 하루 한 번 (문서 96 3단계)
    // 5초 안에 다른 화면으로 가도 보낸다 — 빼면 빠르게 쓰는 회원 · 느린 폰이 빠진다 (4단계)
    window.setTimeout(() => {
      void import("@/lib/speedLog").then((m) => m.sendSpeedSample(supabase)).catch(() => undefined);
    }, 5000);
  }, []);
  const { data: levelupRules } = useLevelupRules();
  // 오늘 출석 여부 — 서버(get_my_workout_today, KST·지점 무관)가 단일 출처. 예전엔 기기 자정·지점 필터로 따로 세어
  // WorkoutFinishCard 와 다른 답을 냈다 (검수 발견).
  const { data: workoutToday } = useMyWorkoutToday();
  const checkedInToday = !!workoutToday?.checked_in;
  // 지도진(profiles.is_staff)은 리그·레벨 대신 "이름 직함님" + 챔피언 · Lv.77 로 — 승급 막대도 없다 (2026-09-22, 09-23).
  // 지도자 홈 파일은 지도진 · 관리 권한이 있는 사람만 받는다(화면을 보일지는 LeaderHome 이 서버에 묻는다 · 문서 96)
  const maybeStaff = isStaffProfile(profile) || (!!realRole && realRole !== "member");
  const staffCard = isStaffProfile(profile) ? { title: staffTitleLabel(profile ?? {}) } : null;
  // 🥊 153 대표선수 — 입금 확인된 대회 출전 회원이면 내 카드 머리줄이 민트 · 금빛 띠 + D-day (2026-12-10 · 문서 86).
  //   홈 카드 · 메뉴 칸과 같은 캐시(team153_me 한 번). ?demo=team153 이면 예시
  const team153Demo = homeParams.get("demo") === "team153" ? ("rep" as const) : null;
  const { data: team153Me } = useTeam153Me(!!user?.id, team153Demo);
  const team153Band =
    !staffCard && team153Me?.on && team153Me.entry?.status === "paid" ? repBandText(team153Me.event?.date ?? null) : null;
  const ptDemo = isPtDemo();
  // 내 라이센스의 받은 하트 수 (MY복서 카드 아래 줄) — 지도진 카드는 하트·닉네임 바꾸기가 없다
  // 내 카드가 첫 화면(/home)에도 그려지므로 두 보기 모두에서 하트 수를 읽는다 (2026-10-10)
  const { data: myLicense } = useMemberLicense(!staffCard ? user?.id : null);
  // 🎨 내가 꾸민 카드 (2026-11-21) — 지도진 카드는 지도진 모양이 먼저라 읽지 않는다
  const { data: myCardDeco } = useMyCardDeco(!staffCard);
  // 🎂 오늘 내 생일이면 내 카드도 오로라·HAPPY BIRTHDAY + 받은 축하 수 (2026-10-16 — 아래 BirthdayCongratsCard 와 같은 캐시)
  const { data: todayBirthdays } = useTodayBirthdays(!!user);
  const myBirthday = staffCard ? null : todayBirthdays?.me ?? null;
  const [likeListOpen, setLikeListOpen] = useState(false);
  const [nickEditOpen, setNickEditOpen] = useState(false);
  const activitySession = useActivitySession(user?.id, profile?.branch_name);
  const { mode: displayMode, setMode: setDisplayMode, resolveSlot: resolveDisplaySlot } = useDisplayMode();
  // 내 카드 사진을 누르면 프로필 사진 올리기·바꾸기 (2026-10-14 대표님) — 내정보와 같은 함수
  const { upload: uploadAvatar, uploading: avatarUploading } = useAvatarUpload();
  const avatarInputRef = useRef<HTMLInputElement>(null);
  // 처음 올리면 챔피언 머니 (2026-10-14 대표님) — 카드 사진 위 금색 알약 · 예전에 올려 둔 회원은 열 때 한 번 받는다
  const { data: avatarReward } = useAvatarRewardState();
  useAvatarRewardAutoClaim();
  useLevelUpNotifications();
  useHofRewardsAutoClaim();

  // 오늘 도전 전체 화면 — 열린 세션(id·시작 시각)을 붙잡아 둔다. 끝내서 서버 세션이 사라져도 결과 화면은 남는다.
  const [challengeOpen, setChallengeOpen] = useState<{ id: string; startedAt: string } | null>(null);
  const openChallenge = useCallback((s: ActivitySession) => setChallengeOpen({ id: s.id, startedAt: s.started_at }), []);
  const [showCustomize, setShowCustomize] = useState(false);
  // 첫 화면 '전체 메뉴' 접기 상태 (2026-10-10 — 기본은 접힘: 내 카드만 보인다)
  const [homeMenuOpen, setHomeMenuOpen] = useState(false);
  const { visibility: homeWidgets, order: homeWidgetOrder } = useHomeLayout();
  const [levelUpModal, setLevelUpModal] = useState<{
    show: boolean;
    level: number;
    rank: string;
    xp: number;
  }>({ show: false, level: 0, rank: "", xp: 0 });
  const likeListMounted = useOpenedOnce(likeListOpen);
  const nickEditMounted = useOpenedOnce(nickEditOpen);
  const customizeMounted = useOpenedOnce(showCustomize);
  const levelUpMounted = useOpenedOnce(levelUpModal.show && kids.on);

  // ───── Data side-effects (unchanged behavior) ─────
  // (오늘 출석 여부는 위 useMyWorkoutToday 가 담당 — 기기 자정·지점 필터 로컬 조회는 2026-09-22 제거)

  // (2026-12-22) 처음 온 회원을 소개 슬라이드(/onboarding)로 먼저 보내던 것은 뺐다 — 홈이 바로 뜨고, 안내는 레벨업 안내(LevelGuideHost) 하나만.
  //   새 휴대폰으로 들어온 기존 회원에게도 매번 뜨던 것. 슬라이드는 가이드 · 설정에서 다시 볼 수 있다 (문서 96)
  const firstVisitUid = profile && (profile as { onboarding_done?: boolean | null }).onboarding_done !== true ? profile.user_id : null;
  useEffect(() => {
    // 「회원으로 보기」 등 남의 계정을 건드리지 않게 — 로그인한 내 계정일 때만
    if (firstVisitUid && firstVisitUid === user?.id) void markFirstVisit(firstVisitUid);
  }, [firstVisitUid, user?.id, markFirstVisit]);

  useEffect(() => {
    if (!progress) return;
    // 앱접속 출석(record_attendance)은 서버가 같은 날 중복을 무시하므로,
    // 성공한 날은 sessionStorage 로 표시해 홈 재진입마다 나가던
    // RPC + progress 재조회 체인을 차단한다 (실패 시엔 다음 진입에 재시도).
    const attKey = `153_att_${progress.user_id}_${new Date().toDateString()}`;
    if (sessionStorage.getItem(attKey)) return;
    attendance.mutate(undefined, {
      onSuccess: () => sessionStorage.setItem(attKey, "1"),
    });
  }, [progress?.user_id]); // eslint-disable-line

  // 진행 중인 도전이 처음 보이면(QR 출석 직후 등) 전체 화면으로 한 번 연다.
  // 같은 도전으로 홈에 돌아올 때마다 다시 띄우지는 않는다 — 그때는 '운동 중 · 이어하기' 카드로 연다.
  const activeSessionId = activitySession.activeSession?.id;
  useEffect(() => {
    const s = activitySession.activeSession;
    if (!s) return;
    const key = `153challenge:opened:${s.id}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* 저장이 막혀도 이번 한 번은 연다 */
    }
    openChallenge(s);
  }, [activeSessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  // 2026-10-01 대표님: "오늘 도전 시작이 안 눌러져" — 눌러도 도전 화면이 홈 맨 아래에 생겨 아무 일도 없는 것처럼 보였고,
  // 거기서 '오늘 도전 시작'을 한 번 더 눌러야 시계가 갔다. 이제 한 번 누르면 바로 전체 화면 시계가 뜬다 (원탭 시작).
  const handleStartChallenge = useCallback(async () => {
    if (!checkedInToday) {
      toast.error("출석(입구 얼굴 인식) 후 오늘 도전이 오픈됩니다");
      return;
    }
    const session = await activitySession.startChallenge();
    if (!session) {
      toast.error("오늘 도전을 시작하지 못했어요", { description: "인터넷 연결을 확인하고 다시 눌러 주세요." });
      return;
    }
    try {
      sessionStorage.setItem(`153challenge:opened:${session.id}`, "1");
    } catch {
      /* noop */
    }
    openChallenge(session);
  }, [activitySession, checkedInToday, openChallenge]);

  // 맨 위에서 한 번 더 당기면 새로고침 (2026-11-06 대표님) — 화면에 떠 있는 자료 + 내 정보 · 진행도를 다시 받는다.
  // 페이지를 통째로 다시 열지 않아 빠르고, 출석 · 보상 같은 첫 진입 동작은 다시 돌지 않는다.
  const handlePullRefresh = useCallback(async () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      toast.error("인터넷에 연결되어 있지 않아요");
      return;
    }
    await Promise.allSettled([queryClient.refetchQueries({ type: "active" }), refreshProfile()]);
  }, [queryClient, refreshProfile]);

  if (!profile || !progress) return <LoadingState />;

  const rank = progress.current_rank as Enums<"rank_name">;
  const currentLevel = levels?.find(
    (l) => l.rank_name === rank && l.level_number === progress.current_level,
  );
  const isMaster40 =
    rank === "black" &&
    progress.current_level === 10 &&
    progress.bosses_cleared >= 4;
  // 마스터 트랙 진입자: 카드에 마스터 타이틀(예: 그랜드 챔피언) + 오버롤 레벨 표시
  const onMasterTrack = !!progress.master_track_unlocked && (progress.master_level ?? 0) >= 1;
  const masterDef = onMasterTrack ? getMasterLevelDefinition(progress.master_level ?? 0) : undefined;
  const unifiedLevel = getLevelById(rank, progress.current_level);
  // 홈 레벨 퀘스트 v2 — 보상 상자 맨 아래 「새 기술 · 안정적인 원투」 (레벨 데이터는 홈이 이미 읽는다)
  const levelTitleOf = (league: string, level: number) => getLevelById(league, level)?.title ?? null;

  const sessionMet = metrics.sessions;
  const minuteMet = metrics.minutes;
  const allZero = sessionMet.current === 0 && minuteMet.current === 0;
  const bothDone =
    sessionMet.current >= sessionMet.target &&
    minuteMet.current >= minuteMet.target;
  const weeklyEncouragement = bothDone
    ? "이번 주 목표 달성"
    : allZero
      ? "오늘 루틴으로 리그 진입"
      : "리듬 올라가는 중";

  // leagueIcon/leagueName — 옛 HeroStatusCard 에서 사용. 라이센스 카드 도입으로 미사용.
  const isMasterDisplay = isMaster40 || isManagerRole(role);
  void isMasterDisplay;
  // missionTitle/SELF_CHALLENGE_BONUS_XP — 옛 MissionCard 에서 사용됨, Option C 에서는 미사용
  // (unifiedLevel 은 첫 화면 「다음 레벨까지」 카드가 미션 영상이 없는 레벨의 목표 한 줄로 쓴다 — 2026-11-16)
  void currentLevel;

  // 첫 화면 「다음 레벨까지」(레벨 퀘스트) 카드가 보이는 회원 — 지도진 · 마스터(레벨 40 뒤)는 승급할 다음 레벨이 없어 카드가 없다
  const ownLevelQuest = !staffCard && !isMaster40 && !onMasterTrack;
  // 예시 — 주소의 ?lvdemo= 가 먼저, 없으면 '회원으로 보기' 중인데 이 계정에 카드가 없을 때 회원 예시(레벨 4).
  //   '회원으로 보기'는 역할만 회원으로 바꾸고 레벨은 그대로라 레벨 40 을 마친 대표님 계정은 카드가 안 보였다 (2026-11-20 대표님 「회원으로 보기해도 안보이는데..」)
  const lvDemoViewAs = viewAsMember && !ownLevelQuest;
  const lvDemo = homeLevelDemo(lvDemoParam, { viewAsMember, ownCard: ownLevelQuest });
  const showLevelQuest = !lvDemo && ownLevelQuest;

  const myRankRow = ranking?.find((r) => r.r_user_id === user?.id);
  const myPosition = myRankRow ? Number(myRankRow.rank_position) : null;

  // ── Option C: 오늘의 액션 상태 결정 (TodayActionCard 입력) ──
  const activeMinutes = activitySession.activeSession?.started_at
    ? Math.max(0, Math.floor((Date.now() - new Date(activitySession.activeSession.started_at).getTime()) / 60000))
    : 0;
  const todayActionState: TodayActionState = !checkedInToday
    ? "qr_checkin"
    : activitySession.isActive
      ? "active_session"
      : bothDone
        ? "all_done"
        : !challengeOpen && !sessionMet.current && !minuteMet.current
          ? "start_mission"
          : "evaluate";
  const handleTodayAction = () => {
    if (todayActionState === "qr_checkin") {
      // 출석은 입구 얼굴 인식으로 자동 기록된다. 브로제이가 느려 보드에 안 뜰 때는
      // 라이브보드 화면의 QR 을 앱에서 찍어 바로 올린다 (2026-09-22, /qr-checkin).
      navigate("/qr-checkin");
      // 64-P: 오삼 가이드 step 4 '자동 출석 확인하기' detector 트리거 (기존 이벤트명 유지)
      if (typeof window !== "undefined") {
        try {
          window.dispatchEvent(new Event("tutorial-qr-opened"));
        } catch {
          /* noop */
        }
      }
    } else if (todayActionState === "active_session" || todayActionState === "start_mission") handleStartChallenge();
    else if (todayActionState === "all_done") navigate("/halloffame");
    else navigate("/missions");
  };

  // 퀵 액세스 칩 상태
  const missionStatus: "locked" | "ready" | "in_progress" | "done" = !checkedInToday
    ? "locked"
    : bothDone
      ? "done"
      : challengeOpen || activitySession.isActive
        ? "in_progress"
        : "ready";
  const weeklyProgress = Math.min(
    1,
    sessionMet.target > 0
      ? (sessionMet.current / sessionMet.target +
          (minuteMet.target > 0 ? minuteMet.current / minuteMet.target : 0)) /
          (minuteMet.target > 0 ? 2 : 1)
      : 0,
  );

  const gemCount = walletData?.gems_balance ?? 0;
  // 전체 관리자는 챔피언 머니 개념이 없음 — 상단 표기를 ∞ 로 통일.
  const isAdmin = role === "admin" || role === "super_admin";
  const gemsDisplay = isAdmin ? "∞" : gemCount.toLocaleString();
  const displayName = staffCard ? staffDisplayName(profile) : (profile.nickname || profile.name);
  // 153 스토리 RPG: 미공개 — admin/super_admin 만 진입/표시 (회원 노출 차단).
  // 추가로 admin 도 본인 customize 토글로 끌 수 있음.
  const showStoryRpg = isAdmin && homeWidgets.storyRpg;

  // 오늘 도전 — 전체 화면 (body 로 portal: 홈 어느 보기에서 열어도 화면 기준으로 뜬다).
  // 열자마자 시계가 간다 (서버 도전 시작 시각부터). 닫아도 도전은 계속 — '운동 중 · 이어하기'로 다시 연다.
  const challengeFlow = challengeOpen
    ? createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label="오늘 도전"
          className="fixed inset-0 z-[75] flex flex-col bg-background pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]"
        >
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <h2 className="text-body font-bold text-foreground">🥊 오늘 도전</h2>
            <button
              type="button"
              onClick={() => setChallengeOpen(null)}
              aria-label="닫기"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary active:scale-95"
            >
              <X className="h-5 w-5 text-secondary-foreground" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-4 py-4">
            <div className="mx-auto max-w-lg">
              <Suspense fallback={<div className="min-h-[40vh]" aria-busy="true" />}>
                <SelfChallengeFlow
                  key={challengeOpen.id}
                  league={rank}
                  levelInLeague={progress.current_level}
                  autoStart
                  resumeStartedAt={challengeOpen.startedAt}
                  onFinish={() => {
                    void activitySession.completeChallenge();
                  }}
                  onComplete={() => setChallengeOpen(null)}
                  onLeave={async () => {
                    const ok = await activitySession.leaveChallenge();
                    if (ok) {
                      toast.success("라이브보드에서 퇴장했습니다");
                      setChallengeOpen(null);
                    } else {
                      toast.error("퇴장 처리 실패");
                    }
                  }}
                />
              </Suspense>
            </div>
          </div>
        </div>,
        document.body,
      )
    : null;

  // MY복서 머리글 — 뒤로(전체 메뉴) + 제목. 이름·지점은 바로 아래 라이센스 카드에 있다.
  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate("/home", { replace: true });
  };
  const myBoxerHeader = (
    <PageHeader
      title="MY복서"
      leftAction={
        <button
          type="button"
          onClick={goBack}
          aria-label="뒤로"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary transition-transform active:scale-95"
        >
          <ChevronLeft className="h-5 w-5 text-secondary-foreground" />
        </button>
      }
      // 이름 · 지점은 바로 아래 라이센스 카드에, 내 정보는 아래 탭에 있다 — 머리글에 되풀이하지 않는다 (2026-10-28 리디자인)
      sticky
    />
  );

  // ─── 홈 공용 렌더러 — 내 카드(라이센스)·오늘의 훈련·이번 주 순위 ───
  // 2026-10-10 대표님: "첫 화면을 '내 카드' 한 장으로 — 레벨, 다음 레벨까지 남은 출석,
  // 이번 주 순위, 오늘의 훈련 하나만". force=true 면 홈 커스터마이즈 토글(homeWidgets)과
  // 무관하게 그린다 — 첫 화면은 항상 이 네 가지가 보여야 한다. MY복서(/myboxer) 보기는
  // 기존 토글 동작 그대로(force 없이) 같은 렌더러를 쓴다.
  // hidePromotion — 첫 화면은 바로 아래 「다음 레벨까지」 카드가 수업 도장으로 같은 숫자를 보여 줘서 막대를 끈다 (2026-11-18 레벨 퀘스트 ·
  // 같은 숫자는 한 화면에 한 번). 막대를 누르면 가던 레벨 지도는 그 카드의 「레벨 지도 ›」로. MY복서 보기 · TV 카드는 그대로
  const renderHero = (force = false, hidePromotion = false) => {
    if (!force && !homeWidgets.hero) return null;
    const hasAvatar = !!profile?.avatar_url;
    // 2026-10-18 대표님: "홈 화면에 캐릭터가 보여서 게임 같아 — 안 보이게" → 홈 카드는 사진 → 이니셜.
    // 캐릭터는 회원이 카드 표시를 '캐릭터'로 직접 골랐을 때만 (자동으로 캐릭터를 끼우지 않는다).
    const hasCharacter = displayMode === "character" && !!myCharacter?.character_presets;
    const slot = resolveDisplaySlot(hasAvatar, hasCharacter);
    return (
      <BoxerLicenseCard
        size="hero"
        photo={
          slot === "photo" && profile?.avatar_url ? (
            <img
              src={profile.avatar_url}
              alt={profile.nickname || profile.name || "프로필"}
              className="h-full w-full object-cover"
            />
          ) : slot === "character" && myCharacter?.character_presets ? (
            <CharacterSprite
              style={(myCharacter.character_presets.parts_json as any)?.style}
              userId={user?.id}
              partsJson={myCharacter.character_presets.parts_json as any}
              size="md"
              animate
              league={rank}
              level={progress.current_level}
              auraMode="compact"
              priority
            />
          ) : (
            <div
              className="flex h-full w-full items-center justify-center text-display font-black text-white"
              style={{
                background:
                  rank === "blue"
                    ? "linear-gradient(135deg, hsl(215, 100%, 35%), hsl(215, 100%, 18%))"
                    : rank === "red"
                      ? "linear-gradient(135deg, hsl(0, 84%, 35%), hsl(0, 84%, 18%))"
                      : rank === "black"
                        ? "linear-gradient(135deg, hsl(42, 60%, 22%), hsl(0, 0%, 8%))"
                        : "linear-gradient(135deg, hsl(220, 14%, 35%), hsl(220, 14%, 22%))",
              }}
            >
              {(profile?.nickname || profile?.name || "🥊").charAt(0)}
            </div>
          )
        }
        name={staffCard ? staffDisplayName(profile) : (profile.nickname || profile.name || "복서")}
        // PT 예시(?ptdemo=1 — 이 창을 닫을 때까지): 어느 계정이든 PT 회원의 프리미엄 카드로 보여 준다(운영진 미리 보기)
        staff={ptDemo ? null : staffCard}
        pt={ptDemo || (!staffCard && isPtMember(profile))}
        likes={staffCard ? undefined : (myLicense?.likes ?? 0)}
        onLikeClick={staffCard ? undefined : () => setLikeListOpen(true)}
        onCardClick={staffCard ? undefined : () => setNickEditOpen(true)}
        onPhotoClick={() => avatarInputRef.current?.click()}
        photoBusy={avatarUploading}
        photoBadge={staffCard || !kids.on ? undefined : rewardHint(avatarReward, !!profile?.avatar_url) ?? undefined}
        branch={profile.branch_name}
        league={rank}
        level={onMasterTrack ? progress.overall_level : progress.current_level}
        userId={user?.id}
        issueDate={(profile as { created_at?: string }).created_at}
        streakDays={progress.streak_days}
        totalXp={totalXp}
        xpToNext={Math.max(metrics.xp.target, totalXp || 1)}
        promotion={
          staffCard
            ? undefined
            : hidePromotion
              ? { current: 0, target: 0 }
              : levelCycle
              ? {
                  // 요건을 넘긴 값(승인 대기·다음 출석 때 승급)은 막대를 넘치지 않게 목표에서 자른다
                  current: Math.min(Number(levelCycle.progress ?? 0), Number(levelCycle.reqSessions ?? 0)),
                  target: Number(levelCycle.reqSessions ?? 0),
                  hint: promotionHint(levelCycle, authorityLabel(levelupRules, levelCycle.rank, levelCycle.currentLevel)),
                }
              // 서버 값이 오기 전엔 막대를 비워 둔다 — 옛 "XP / 300" 막대가 잠깐 그려졌다 바뀌는 깜빡임 방지
              : { current: 0, target: 0 }
        }
        // 랭크업 탭이 하단에서 빠진 대신 — 카드의 승급 막대를 누르면 랭크업 로드맵으로 (2026-10-10)
        onPromotionClick={staffCard ? undefined : () => navigate("/rank-up")}
        isMaster={isMaster40}
        masterTitle={masterDef?.title}
        // 🎨 내가 꾸민 카드 (2026-11-21 — 체육관 TV 카드와 같은 모양)
        deco={staffCard ? null : myCardDeco?.equipped ?? null}
        rep={team153Band}
        birthday={!!myBirthday}
        birthdayCongrats={myBirthday?.congrats ?? 0}
        birthdayLine={
          myBirthday
            ? myBirthday.congrats > 0
              ? `생일 축하해요! 받은 축하 ${myBirthday.congrats.toLocaleString("ko-KR")}개`
              : "생일 축하해요! 오늘은 회원님의 날이에요"
            : undefined
        }
      />
    );
  };

  const renderTodayAction = (force = false) =>
    force || homeWidgets.todayAction ? (
      <div className="space-y-2">
        <TodayActionCard
          state={todayActionState}
          activeMinutes={activeMinutes}
          streakDays={progress.streak_days}
          onClick={handleTodayAction}
        />
        {/* 오늘 출석이 없으면 스스로 렌더하지 않는다. */}
        <WorkoutFinishCard />
        {/* 전체관리자도 회원 화면 그대로 본다 (2026-10-18 대표님: "모든 메뉴도 회원 관점에서") */}
        {!staffCard && <MileageCard />}
      </div>
    ) : null;

  const renderRankingPreview = (force = false) =>
    force || homeWidgets.rankingPreview ? (
      <section>
        <div className="mb-3 flex items-center justify-between px-1">
          <h2 className="text-heading">이번 주 내 순위</h2>
          <button
            onClick={() => navigate("/halloffame")}
            className="flex items-center gap-0.5 text-label font-bold text-muted-foreground active:scale-95"
          >
            전체 <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
        {myPosition ? (
          <RankingItem
            rank={myPosition}
            name={displayName}
            score={totalXp}
            isMe
            meta={staffCard ? staffChampionLine(profile) : `${RANK_LABELS[rank]} · Lv.${toGlobalLevel(rank, progress.current_level)}`}
            // 순위 줄도 캐릭터 대신 내 사진 (2026-10-18)
            avatar={profile?.avatar_url || "🥊"}
            onClick={() => navigate("/halloffame")}
          />
        ) : (
          // 순위가 아직 없으면 큰 빈 화면 대신 한 줄 (2026-10-28 리디자인 — 빈 것은 크게 그리지 않는다)
          <button
            type="button"
            onClick={() => {
              if (checkedInToday) handleStartChallenge();
              else navigate("/qr-checkin");
            }}
            className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-5 py-4 text-left shadow-elev-1 transition-transform active:scale-[0.99]"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-reward/15 text-reward">
              <Trophy className="h-5 w-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-body font-bold text-foreground">아직 순위에 없어요</span>
              <span className="block text-label text-muted-foreground">
                {checkedInToday ? (activitySession.isActive ? "오늘 도전을 이어서 해요" : "오늘 도전을 끝내면 올라가요") : "출석하고 도전하면 올라가요"}
              </span>
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        )}
      </section>
    ) : null;

  return (
    <AppPage
      header={
        view === "myboxer" ? myBoxerHeader : (
        <PageHeader
          title={displayName}
          titlePrefix={
            // 지도진은 리그 배지 대신 지도진 표식 (2026-09-23 챔피언 · Lv.77 → 2026-10-19 대표님: 블랙 · Lv.77)
            staffCard ? (
              <span
                className="inline-flex shrink-0 items-center rounded-md bg-yellow-500 px-1.5 py-0.5 text-micro font-black leading-none text-gray-900"
                aria-label={STAFF_CHAMPION_LINE}
              >
                {STAFF_CHAMPION_LABEL} {STAFF_CHAMPION_LEVEL}
              </span>
            ) : (
            <RankBadge
              rank={rank}
              level={progress.current_level}
              size="inline"
              isMaster={isManagerRole(role)}
            />
            )
          }
          subtitle={profile.branch_name || undefined}
          leftAction={
            // 2026-10-18 대표님: "홈 화면에 캐릭터가 보여서 게임 같아" → 머리글은 캐릭터 대신 내 사진(없으면 이름 첫 글자)
            <button
              type="button"
              onClick={() => navigate("/mypage")}
              aria-label="내 정보"
              className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary text-label font-bold text-secondary-foreground ring-1 ring-border/60 transition-transform active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
            >
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" />
              ) : (
                (profile?.nickname || profile?.name || "복").charAt(0)
              )}
            </button>
          }
          rightAction={
            <>
              {/* 키즈 화면에는 결제(멤버십) · 메시지 단추를 두지 않는다 — 결제는 보호자 계정, 메시지는 아이 안전 (2026-12-14) */}
              {!kids.on && (
                <button
                  onClick={() => navigate("/membership-plans")}
                  className="badge-pill bg-primary/15 text-primary active:scale-95"
                  aria-label="153멤버십"
                >
                  <Ticket className="h-3.5 w-3.5" />
                  {/* 폭이 좁은 폰(390px 미만)에선 글자를 빼 닉네임 자리를 지킨다 — 머리글에 종이 늘어서 (2026-10-01) */}
                  <span className="hidden min-[390px]:inline">멤버십</span>
                </button>
              )}
              {/* 알림 — 공지·출석·수업 소식 (2026-10-01) · 메시지(DM) — 인스타그램처럼 오른쪽 위 종이비행기 (2026-09-30) */}
              <NotificationBellButton />
              {!kids.on && <DmHeaderButton />}
              {/* '내 정보' 단추는 뺐다 — 왼쪽 내 사진이 같은 곳으로 간다 (2026-10-28 리디자인: 같은 단추 두 번 X) */}
            </>
          }
          sticky
        />
        )
      }
    >
      {view === "menu" ? (
        // ─── 🪪 첫 화면 = '내 카드' 한 장 (2026-10-10 대표님).
        //     레벨·다음 레벨까지 남은 출석(카드 승급 막대)·이번 주 순위·오늘의 훈련만.
        //     나머지 기능은 아래 '전체 메뉴'를 펼쳐야 보인다 — 지운 게 아니라 접은 것.
        //     (2026-09-29 "첫 화면 = 전체 메뉴만" 결정은 이 결정으로 대체)
        <div className="space-y-5">
          {/* 📣 공지 광고판 — 카카오톡 채팅 목록 위 광고판처럼 홈 맨 위 한 줄 (2026-12-08 대표님 「카카오톡처럼 광고판을 만들어
              공지사항을 전달하자」 · 고정 · 최근 공지 4초마다 · 닫기 없음 · 문서 83). 띄울 공지가 없으면 아무것도 그리지 않는다 */}
          <HomeNoticeBoard />
          {/* 🧭 지도자 홈 — 코치 · 관장 · 관리자 홈 맨 위 (2026-11-26 대표님 「코치님용 관장님용 관리자용 홈화면 · 신규 회원 재등록률 70%」
              · 1순위 기간 임박 · 2순위 재미 위험 신규). 켠 지점 지도진 · 본사에게만 — 회원에게는 아무것도 그리지 않는다.
              키즈 화면(운영진 「키즈 화면으로 보기」 포함)에서는 아이가 보는 홈 그대로 보이게 뺀다 */}
          {!kids.on && maybeStaff && (
            <Suspense fallback={null}>
              <LeaderHome />
            </Suspense>
          )}
          {renderHero(true, showLevelQuest)}
          {/* 👦 키즈 홈 — 오늘의 미션 스티커 + 큰 타일(금고 탈출 · 복싱 게임 · 타이머 · 레벨 지도 · 캐릭터 · 붕대 · 엄마 아빠 연결 · 달력).
              키즈 모드일 때만 · 아래 어른용 칸(리뷰 미션 · 링 영상 · 커뮤니티 · 확언 · 1분 성장 · 순위 · 설문 · 굿즈)은 숨긴다 (문서 89) */}
          {kids.on && user && (
            <Suspense fallback={null}>
            <KidsHome
              uid={user.id}
              name={profile?.nickname || profile?.name || "복서"}
              checkedIn={checkedInToday}
              // 운영진이 「키즈 화면으로 보기」로 보는 중이면 스티커를 남기지 않고, 맨 위 띠에 「끄기」 (2026-12-15)
              demo={kids.canPreview}
              onStopPreview={kids.canPreview ? () => kids.setPreview(false) : undefined}
            />
            </Suspense>
          )}
          {/* 🎨 카드 꾸미기 · ⭐ 리뷰 미션 (2026-11-21 대표님 「구글 · 네이버 · 당근 리뷰를 미션으로 · 리뷰를 달면 마일리지와 선물 ·
              선물은 프로필 카드를 꾸밀 수 있는 것 · 꾸민 카드는 사이니지에」). 회원 카드에만 */}
          {!staffCard && profile && !kids.on && (
            <HomeCardDecoRow
              preview={{
                name: profile.nickname || profile.name || "복서",
                league: rank,
                level: onMasterTrack ? progress.overall_level : progress.current_level,
                userId: user?.id,
                photoUrl: profile.avatar_url ?? null,
                pt: isPtMember(profile),
              }}
            />
          )}
          {/* 🎯 오늘의 목표 — TV 와 같은 목표 · 바꾸기 · 다 했어요 (2026-12-22 대표님). 아이는 미션 스티커가 그 자리 */}
          {!kids.on && user && <HomeGoalCard uid={user.id} />}
          {/* ✦ 153 대표선수단 — 대회 출전 회원(입금 확인 = 대표선수 · 입금 전 = 신청) · 코치진 · 대표선수가 있으면 다른 회원도 응원 한 줄
              (2026-12-10 대표님 「홈화면에 도전하는 사람들 리스펙 자부심 … 대표선수단 전용 기능」 · 문서 86). 꺼져 있으면 아무것도 그리지 않는다 */}
          <HomeTeam153Card />
          {/* 🥊 PT 수업 — PT 회원에게만: 다음 수업 · 「수업 받았어요」 · 남은 횟수 · 예약 · 취소 (2026-11-14 대표님
              「홈화면에 PT 회원님들을 위한 스케줄관리」). PT 예약을 켠 지점의 PT 회원이 아니면 아무것도 그리지 않는다 */}
          <HomePtCard />
          {/* 🧹 오늘 청소 — 오늘 내 차례 청소가 남은 코치님에게만 한 줄 · 누르면 운영본부에서 그 화면이 바로 (2026-11-16 대표님
              「코치님들이 직관적으로 보고 수행할수있도록」). 회원 · 차례 없는 날 · 다 끝낸 뒤에는 안 그린다 */}
          <HomeCleanCard />
          {/* 🎥 링 영상 — 우리 지점에 링 카메라가 있는 회원 · 코치님에게만 「● 지금 찍기」 · 「끝나고 받기」 (2026-12-03 밤 대표님
              「영상 촬영 홈화면에도 있고 전체 화면에도 있고 직관적이고 심플하게」 · 문서 64). 누르면 훈련 탭 링 영상 창이 그 칸으로 */}
          {!kids.on && <HomeRingRecCard />}
          {/* 🎯 다음 레벨까지 — 몇 번 더 오면 되는지 + 이번 레벨 미션 (2026-11-16 대표님 「홈화면에 회원님들에게 다음 레벨로
              가려면 얼마나 출석하면 될지? 또 어떤 미션을 달성하면 되는지 알려주자」). 훈련 탭 '레벨업까지'와 같은 카드.
              2026-11-18 레벨 퀘스트(대표님 「1일차 수업 2일차 수업 3일차 수업 반복은 천재를 만든다 … 레벨업 하는재미」) —
              이번 목표 · 수업 도장 길 · 응원 · 레벨업 보상. 같은 숫자는 한 화면에 한 번이라 내 카드의 승급 막대는 첫 화면에서 끈다.
              v2(같은 날 「채우고 싶은 느낌 · 게임처럼 레벨업하고 싶은 욕구」) — 리그 막대 · 도장 게이지 · 레벨 달성 보상 상자(다음 기술 =
              levelTitle) · 오늘의 퀘스트.
              지도진 · 마스터(레벨 40 뒤)는 승급할 다음 레벨이 없어 이 카드가 없다 — 그 계정은 ?lvdemo= 예시로 보고,
              '회원으로 보기'를 켜면 주소 없이도 회원 예시(레벨 4)가 보인다 (2026-11-20) */}
          {!stages.below ? null : lvDemo ? (
            <>
              <NextLevelDemoStrip current={lvDemo} viewAsMember={lvDemoViewAs} />
              <LevelUpRequestCard bar={false} missions demo={lvDemo.data} levelTitle={levelTitleOf} plain={!kids.on} />
            </>
          ) : (
            showLevelQuest && (
              <LevelUpRequestCard
                bar={false}
                missions
                levelGoal={{ title: unifiedLevel?.title, goal: unifiedLevel?.shortGoal }}
                levelTitle={levelTitleOf}
                plain={!kids.on}
              />
            )
          )}
          {/* ❄️ 153 시즌 · 이번 주 보스 · 새 기념 칭호 — 회원에게만 (2026-12-06 대표님 「다음단계도가자」 · 캐릭터 2단계).
              레벨 퀘스트 바로 아래 — 레벨(나 혼자 성장) 다음에 시즌 · 보스(지점이 함께) */}
          {stages.below && (
          <>
          {kids.on && <HomeSeasonCard />}
          {/* 🏆 승리 포즈 — 지난번 본 레벨보다 올랐으면 한 번 (다른 창이 닫힌 뒤에). 화면에는 그때만 그린다 */}
          {kids.on && <VictoryPoseHost />}
          {/* 👊 오늘 우리 체육관 — 커뮤니티 입구 한 줄 (2026-10-27 대표님 "니가 추천해주는대로 진행", 커뮤니티 보고서 1단계) */}
          {/* 👪 우리 아이 — 회원이면서 자녀의 보호자인 분께만 (2026-11-23) */}
          <GuardianHomeCard />
          {!kids.on && <CommunityTodayStrip />}
          {/* 🎂 오늘 생일인 동료가 운동하러 왔거나 오늘 내 생일일 때만 보인다 (2026-10-16 대표님) */}
          <BirthdayCongratsCard />
          </>
          )}
          {/* 여기부터는 회원이 근처로 내려오면 그린다 — 안 내려오면 이 칸들의 요청도 나가지 않는다 (2026-12-23 · 문서 96 4단계) */}
          {stages.below && !stages.far && <div ref={stages.farRef} aria-hidden="true" />}
          {stages.far && (
          <>
          {/* 🌅 오늘의 확언 한 줄 — 누르면 153마인드셋 「확언」 칸 (2026-12-05 대표님 「예씨처럼」) */}
          {!kids.on && <HomeAffirmLine />}
          {/* 🌱 오늘의 1분 성장 교육 — 대표님이 공유한 글을 복싱에 옮긴 짧은 이야기 + 오늘의 방향 (2026-10-27 대표님) */}
          {!kids.on && <GrowthLessonCard />}
          {/* ⏱ 내 운동 시간 + 💚 153과 함께하며 (2026-10-22 대표님: "마일리지 · 오늘의 시작 · 출석은 빼고,
              한 달 · 전달 총 몇 시간 · 가장 많이 한 달 · 건강 수명 · 근력 · 심폐지구력 · 행복도를 직관적으로").
              QR 출석 · 운동 종료는 '내 운동 시간' 카드 머리에 작게. 마일리지는 내정보로 옮겼다.
              MY복서(/myboxer) 보기는 예전 '오늘의 시작' 카드 그대로 (renderTodayAction).
              2026-10-22 대표님 ②: 레벨 카드 바로 밑에 총 운동일 · 이번 달 · 지난달 시간 + 펀치 · 칼로리 · 심폐 · 근지구력 ·
              근력 · 체력 · 체지방률(% 막대) · 피드백 · 정확도(넣을수록 ↑, 없으면 출석 + 남녀 평균) — 두 카드 안에서. */}
          {/* 2026-10-28 리디자인: 홈의 운동 카드는 '내 운동' 하나 — '153과 함께하며'는 '내 운동 기록'(자세히)으로 옮겼다 */}
          <HomeWorkoutCard />
          {/* 📅 운동 달력(스케줄러)은 2026-12-03 대표님 「홈화면에서 빼주고 전체메뉴에 넣어줘」로 전체 메뉴 「스케줄러」(/scheduler)로 옮겼다 */}
          {!kids.on && renderRankingPreview(true)}

          {/* 휴대폰 알림 켜기 — 아직 안 켠 회원에게만 보인다 ('나중에'는 2주 접힘).
              첫 로그인 직후 한 번 권하라는 대표님 지시(2026-10-10)의 자리. */}
          <PushOptInCard variant="inbox" />

          {/* 🪙 광고 소식 받고 감사 마일리지 — 이용 동의는 했지만 광고를 모두 끈 회원에게만 · 접기 7일 · 30일 · 3번째부터 끝 (2026-12-22 · 문서 93) */}
          {!kids.on && adOffer && (
            <Suspense fallback={null}>
              <AdConsentOfferCard />
            </Suspense>
          )}

          {/* 붕대 감기 집 연습 미션 — 화이트 리그 레벨 1~3 회원에게만, 다 채우기 전까지 (2026-10-13 대표님) */}
          <HandWrapPracticeCard variant="home" />

          {/* 이번 달 만족도 조사 — 설문이 열린 지점 · 아직 참여 전인 회원에게만 (2026-10-15 대표님) */}
          {!kids.on && <SurveyNudgeCard />}

          {/* 153 플리스 집업 사전예약 — 열려 있는 동안만 · 결제를 마치면 사라진다 (2026-11-12 대표님 「마이복서에 올려서 판매신청받고」) */}
          {!kids.on && <GoodsNudgeCard />}

          {/* 🏢 회의실 참석 — 지점 회의실에 들어갈 수 있는 지도진 · 대표님에게만 (회원에게는 칸 자체가 없다, 2026-10-27) */}
          <OfficeEntryCard />
          </>
          )}

          {/* ─── 전체 메뉴 (접기) — 하단 탭이 4개로 줄면서 전체 메뉴는 여기서 연다 ─── */}
          <section>
            <button
              type="button"
              onClick={() => setHomeMenuOpen((v) => !v)}
              aria-expanded={homeMenuOpen}
              className="flex h-14 w-full items-center justify-between rounded-2xl border border-border bg-card px-5 shadow-elev-1 transition-transform active:scale-[0.99]"
            >
              <span className="flex items-center gap-3">
                <TabIcon name="all" active={homeMenuOpen} className="h-5 w-5 text-primary" />
                <span className="text-body font-extrabold text-foreground">전체 메뉴</span>
              </span>
              <ChevronDown className={`h-5 w-5 text-muted-foreground transition-transform ${homeMenuOpen ? "rotate-180" : ""}`} aria-label={homeMenuOpen ? "접기" : "펼치기"} />
            </button>
            {homeMenuOpen && (
              <div className="mt-3 space-y-4 animate-slide-up">
                {/* 기능 검색 — 메뉴 이름을 몰라도 찾게 */}
                <AppSearchButton />
                <HomeMenuGrid />
              </div>
            )}
          </section>
        </div>
      ) : (
      <div className="space-y-5">
        {/* ─── Master-40 celebration (조건부 — 항상 상단 고정) ─── */}
        {isMaster40 && (
          <NotificationBanner
            variant="reward"
            title="🏆 마스터 리그 달성"
            message="명예의 전당에 등극!"
            action={{
              label: "전당 보기",
              onClick: () => navigate("/halloffame"),
            }}
          />
        )}

        {/* ─── Primary 슬롯 — 회원이 커스터마이즈에서 순서 변경 가능 ───
             기본값: ① 프로카드 ② QR 체크인 ③ 오삼 코치 한마디 ④ 명예의 전당.
             각 위젯은 homeWidgets[id] 토글로 켜고 끔. 끄면 더보기 안으로 이동. */}
        {(() => {
          const PRIMARY_IDS = new Set<HomeWidgetId>([
            "hero",
            "todayAction",
            "osamiNote",
            "rankingPreview",
          ]);

          // 공용 렌더러 재사용 — 내용은 함수 선언부 참고 (내 카드·오늘의 훈련·이번 주 순위)
          const renderers: Record<HomeWidgetId, () => JSX.Element | null> = {
            hero: () => renderHero(),
            todayAction: () => renderTodayAction(),
            osamiNote: () => (homeWidgets.osamiNote ? <OsamiHomeNote /> : null),
            // 키즈 화면은 첫 화면처럼 순위 미리보기를 뺀다 (문서 89 · 2026-12-15 검수)
            rankingPreview: () => (kids.on ? null : renderRankingPreview()),
            // primary 슬롯에 안 들어가는 ID 들 (HomeMoreSection 안에서 별도 렌더)
            quickAccess: () => null,
            masterTrack: () => null,
            storyRpg: () => null,
            dietPromo: () => null,
            todayMission: () => null,
            weeklyProgress: () => null,
            // 첫 화면(내 카드 한 장) 전용 — MY복서 슬롯에는 그리지 않는다 (2026-11-12 운동 달력)
            workoutCalendar: () => null,
          };

          // order 배열에서 primary 슬롯에 해당하는 ID 만 정렬 순서로 렌더
          return homeWidgetOrder
            .filter((id) => PRIMARY_IDS.has(id))
            .map((id) => <Fragment key={id}>{renderers[id]()}</Fragment>);
        })()}

        {/* ─── 퀵 액세스 3 칩 (Primary 슬롯에 들어가지 않는 항상-위 위젯) ─── */}
        {homeWidgets.quickAccess && (
          <QuickAccessRow
            missionStatus={missionStatus}
            challengeJoined={false}
            weeklyProgress={weeklyProgress}
          />
        )}

        {/* ─── 오늘 한 줄 포커스 카드 (always-on, customize 토글 대상 아님) ─── */}
        <TodayFocusCard />


        {/* ─── "더 보기" — 펼침 가능한 보조 콘텐츠 ───
             rankingPreview 는 primary 슬롯으로 이전 — 더보기 안에서는 제거. */}
        <HomeMoreSection
          count={
            (showStoryRpg ? 1 : 0) +
            (homeWidgets.dietPromo && profile?.diet_program_enabled ? 1 : 0) +
            (homeWidgets.weeklyProgress ? 1 : 0)
          }
        >
          {/* 64-I: 마스터 로드 진행도 카드는 훈련 탭(/missions) 으로 이전.
              회원이 마스터(40레벨 달성=master_track_unlocked)에 들어선 뒤에만
              훈련 탭 상단에서 다음 보스 보상을 확인하도록 — 홈은 1~40 회원에게
              부담 줄임. */}

          {/* 153 QUEST 몰입 카드는 별도 메뉴 (/myboxer/quest) 로 이전 */}

          {/* 153 마인드셋 진입 카드 (회원 노출 라벨 통일 — 미공개, admin 만) */}
          {showStoryRpg && <StoryRpgEntryCard />}

          {/* 이번 주 진행도 */}
          {homeWidgets.weeklyProgress && (
            <section className="surface-card">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-body font-black">이번 주 진행도</h2>
                <span className="text-label text-muted-foreground">
                  {weeklyEncouragement}
                </span>
              </div>
              <div className="space-y-3">
                <XPBar
                  current={sessionMet.current}
                  max={sessionMet.target}
                  label="🎯 세션"
                  variant="primary"
                  size="md"
                  showNumbers
                />
                <XPBar
                  current={minuteMet.current}
                  max={minuteMet.target}
                  label="⏱ 훈련 시간 (분)"
                  variant="primary"
                  size="md"
                  showNumbers
                />
              </div>
            </section>
          )}

          {/* 153 다이어트 프로그램 (feature flag) — 한 줄 요약 */}
          {homeWidgets.dietPromo && profile?.diet_program_enabled && (
            <button
              type="button"
              onClick={() => navigate("/diet")}
              className="flex w-full items-center gap-3 rounded-2xl border border-primary/30 bg-gradient-to-r from-primary/10 via-reward/5 to-primary/10 p-3 text-left transition-all active:scale-[0.99] hover:border-primary/50"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-reward text-primary-foreground text-heading">
                🥗
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-label font-black uppercase tracking-[0.2em] text-primary">
                  153 DIET · 21 DAYS
                </p>
                <p className="mt-0.5 truncate text-body font-bold text-foreground">
                  체지방 제거 21일 챌린지
                </p>
              </div>
              <span className="shrink-0 text-primary text-heading">→</span>
            </button>
          )}

          {/* rankingPreview 는 primary 슬롯으로 이전됨 (커스터마이즈 토글로 켜고 끔). */}

          {/* 홈 커스터마이즈 진입점 */}
          <div className="flex justify-center pb-1">
            <button
              type="button"
              onClick={() => setShowCustomize(true)}
              className="inline-flex items-center gap-1.5 rounded-pill border border-border bg-card px-3.5 py-1.5 text-label font-bold text-muted-foreground transition-colors active:scale-95 hover:border-primary/40 hover:text-primary"
            >
              <Settings className="h-3.5 w-3.5" />
              홈 커스터마이즈
            </button>
          </div>
        </HomeMoreSection>
      </div>
      )}

      {/* MY복서 카드: 하트 → 추천 복서 목록 · 카드 → 닉네임 바꾸기 · 사진 → 프로필 사진 바꾸기 */}
      <input
        ref={avatarInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          // 같은 사진을 다시 골라도 onChange 가 오게 비운다
          e.target.value = "";
          if (!file) return;
          const url = await uploadAvatar(file);
          // 카드 표시를 '캐릭터'로 고정해 둔 기기면, 방금 올린 사진이 보이게 '자동'으로 돌린다
          if (url && displayMode === "character") setDisplayMode("auto");
        }}
      />
      <Suspense fallback={null}>
        {likeListMounted && <NicknameLikeSheet open={likeListOpen} onClose={() => setLikeListOpen(false)} />}
        {nickEditMounted && <NicknameEditSheet open={nickEditOpen} onClose={() => setNickEditOpen(false)} />}
        {customizeMounted && (
          <HomeCustomizeSheet
            open={showCustomize}
            onClose={() => setShowCustomize(false)}
          />
        )}
        {levelUpMounted && (
          <LevelUpModal
            isOpen={levelUpModal.show && kids.on}
            onClose={() => {
              setLevelUpModal({ show: false, level: 0, rank: "", xp: 0 });
              refreshProgress();
            }}
            newLevel={levelUpModal.level}
            newRank={levelUpModal.rank}
            xpGranted={levelUpModal.xp}
          />
        )}
      </Suspense>

      {/* 오늘 도전 — 전체 화면 (홈 어느 보기에서든) */}
      {challengeFlow}

      {/* 맨 위에서 한 번 더 당기면 새로고침 — 전체 화면 · 시트 · 창이 열려 있으면 받지 않는다 */}
      <HomePullToRefresh
        onRefresh={handlePullRefresh}
        enabled={!challengeOpen && !showCustomize && !likeListOpen && !nickEditOpen && !levelUpModal.show}
      />

      {/* 🏆 레벨 10 회원 — "타이틀매치로 다음 리그로" 팝업 + '타이틀미션 보기' (하루 한 번 · 신청 전 회원만, 2026-10-14) */}
      <TitleMatchInvitePopup />

      {/* 🥊 하루 행사 안내 팝업 — 그 지점 회원 · 행사 끝나는 시각까지 · 「오늘 하루 보지 않기」 (2026-12-02 대표님 서민제 선수 방문)
          · 2026-12-08 대회 참가 신청(NO KO NO WIN · 4개 지점 코치 · 회원 모두 · 신청 단추)도 같은 팝업 — 여럿이면 차례로
          · 🧥 플리스 집업 팝업(GoodsPopup)은 2026-12-02 대표님 「폴리스 집업 팝업은 이제 내리자」로 내림 — 홈 안내 카드는 그대로 */}
      <GuestEventPopup />

      {/* 🗓 수강권 끝나기 3일 전 안내 — 선릉역점 · 딱 한 번(운동한 날 먼저 · 없으면 만료일) · 푸시 없음 (2026-12-15 대표님 「적용」 · 문서 91) */}
      <RenewalNoticePopup />

      {/* ⏱ 「운동을 끝낼까요?」 — 보호자가 연결된 회원 · 미성년 회원, 출석 50분 뒤부터 (2026-11-23 대표님) */}
      <WorkoutFinishPrompt />

      {/* 튜토리얼 오버레이는 App.tsx 의 글로벌 InductionCeremonyOverlay 로 이관. */}
    </AppPage>
  );
};

const LoadingState = () => (
  <div className="flex min-h-screen items-center justify-center bg-background">
    <div className="text-center">
      <div className="mx-auto mb-4 flex h-16 w-16 animate-pulse items-center justify-center rounded-2xl bg-primary/20 text-title">
        🥊
      </div>
      <p className="text-muted-foreground">로딩 중...</p>
    </div>
  </div>
);

export default HomePage;

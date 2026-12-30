import { readAuthSnapshot } from "@/lib/authSnapshot";
import { TABS, restoreHomeCache, startHomeCache } from "@/lib/homeCache";
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { lazyWithRetry } from "@/lib/lazyWithRetry";
// 켜자마자 여는 화면 — main.tsx 가 그리기 전에 받아 둔다 (문서 96 6단계)
import { BranchManagerHome, HallOfFamePage, HomePage, MembershipPage, MissionsPage, MyPage, NotificationsPage, TAB_PAGES } from "@/lib/firstPage";
import { peekPostLoginPath, rememberPostLoginPath } from "@/lib/postLoginRedirect";
import { ThemeProvider } from "next-themes";
import ThemeColorSync from "@/components/theme/ThemeColorSync";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, Navigate, useLocation } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import BottomNav from "@/components/BottomNav";
import NewScreenScrollTop from "@/components/NewScreenScrollTop";
import InboxReturnBridge from "@/components/notifications/InboxReturnBridge";
import LoginPage from "@/pages/LoginPage";
import AndroidAppGate from "@/components/install/AndroidAppGate";
// 📨 첫 화면 이용 동의(필수 개인정보 · 선택 광고 수신) — 홈 대신 한 번 (문서 93) · 작아서 바로 묶는다(홈 조각을 기다리는 줄이 길어지지 않게)
import ConsentGate from "@/components/consent/ConsentGate";
import NotFound from "@/pages/NotFound";
import ErrorBoundary from "@/components/ErrorBoundary";
import { isManagerRole } from "@/lib/rankLabels";
import { isSignageRoute } from "@/lib/displayMode";
import { GUARDIAN_JOIN_PATH, GUARDIAN_SELF_PATH, isGuardianOnlyProfile, readGuardianSelf, readGuardianToken } from "@/lib/guardian";
import { guardianDemo } from "@/services/guardianService";
import { isNaverPay } from "@/lib/naverPay";
import GlobalMemberCard from "@/components/license/GlobalMemberCard";
import RouteLoader from "@/components/splash/RouteLoader";
import { useOverlaysReady } from "@/hooks/useOverlaysReady";
import { useMyConsent } from "@/services/marketingConsentService";
import { canPrefetch, nextIdle, startsAtHome, whenIdle } from "@/lib/firstLoad";
import { isStaffProfile } from "@/lib/staffDisplay";
import ExitConfirm from "@/components/ExitConfirm";
import PushBridge from "@/components/notifications/PushBridge";
import { ViewAsMemberBar } from "@/components/admin/ViewAsMember";
import { initBackExit } from "@/lib/androidBackExit";
import { rememberDocCache } from "@/lib/docCache";
import { onServerBack } from "@/lib/serverPause";
import { useKidsMode } from "@/hooks/useKidsMode";

// Route-level code splitting — every page below is fetched on demand.
// LoginPage + NotFound stay eager: Login is the cold-start screen
// (no point in splitting the first paint), NotFound is a tiny fallback.
const TvBranchPicker = lazyWithRetry(() => import("@/pages/TvBranchPicker"));
// 오삼 코치 챗 — 지식 베이스(약 24KB gzip)가 첫 화면·TV 사이니지 번들에 실리지 않게 따로 받는다.
// 떠 있는 보조 버튼이라 받기에 실패해도 화면을 새로고침하지 않고 조용히 숨긴다 (lazyWithRetry 를 쓰지 않는 이유).
const ChatAssistant = lazy(() =>
  import("@/components/ChatAssistant").catch(() => ({ default: () => null })),
);
// 안내 창 · 지점 회의실 접속 신호 — 못 받아도 화면은 그대로 쓴다(새로고침하지 않음)
// 초대 보상 확인 — 로그인한 뒤 한 번 · 첫 파일에서 뺀다 (2026-12-23 · 문서 96)
const InviteRewardBridge = lazy(() => import("@/components/InviteRewardBridge").catch(() => ({ default: () => null })));
const MemberOverlays = lazy(() => import("@/components/MemberOverlays").catch(() => ({ default: () => null })));
const OfficePresenceBridge = lazy(() =>
  import("@/components/office/OfficePresenceBridge").catch(() => ({ default: () => null })),
);

// QR 수동 출석 — 라이브보드 QR 을 앱에서 찍어 출석 행을 바로 만든다 (2026-09-22, 브로제이 지연 보조).
const QrCheckinPage = lazyWithRetry(() => import("@/pages/QrCheckinPage"));
// LevelMapPage — /rank-up 에 탭으로 통합, /levelmap 경로는 리다이렉트만 유지.
const RewardsPage = lazyWithRetry(() => import("@/pages/RewardsPage"));
const FeedbackPage = lazyWithRetry(() => import("@/pages/FeedbackPage"));
// 153OS 앱 통로 — 공지사항 · 우리 지점(소개 · 코치 · 후기) · 1:1 문의 (2026-11-02)
const NoticesPage = lazyWithRetry(() => import("@/pages/NoticesPage"));
const BranchInfoPage = lazyWithRetry(() => import("@/pages/BranchInfoPage"));
const InquiriesPage = lazyWithRetry(() => import("@/pages/InquiriesPage"));
// 153 마켓 — 복싱 용품 주문 · 데스크 결제 · 체육관 수령 (2026-11-17 · 우리 지점 마켓이 켜져 있을 때만 메뉴에 보인다)
const MarketPage = lazyWithRetry(() => import("@/pages/MarketPage"));
const SurveyPage = lazyWithRetry(() => import("@/pages/SurveyPage"));
const SignupApply = lazyWithRetry(() => import("@/pages/SignupApply"));
const MembershipSelectPage = lazyWithRetry(() => import("@/pages/MembershipSelectPage"));
const CoachDashboard = lazyWithRetry(() => import("@/pages/CoachDashboard"));
const SettingsPage = lazyWithRetry(() => import("@/pages/SettingsPage"));
const CertBenefitsPage = lazyWithRetry(() => import("@/pages/CertBenefitsPage"));
const MemberDetailPage = lazyWithRetry(() => import("@/pages/MemberDetailPage"));
const MemberPreviewPage = lazyWithRetry(() => import("@/pages/MemberPreviewPage"));
const OnboardingPage = lazyWithRetry(() => import("@/pages/OnboardingPage"));
const SelectBranchPage = lazyWithRetry(() => import("@/pages/SelectBranchPage"));
const WaitingApprovalPage = lazyWithRetry(() => import("@/pages/WaitingApprovalPage"));
const GuidePage = lazyWithRetry(() => import("@/pages/GuidePage"));
const GuideProgramPage = lazyWithRetry(() => import("@/pages/guide/GuideProgramPage"));
const GuideSciencePage = lazyWithRetry(() => import("@/pages/guide/GuideSciencePage"));
const GuideValueMapPage = lazyWithRetry(() => import("@/pages/guide/GuideValueMapPage"));
const GuideExercisePurposePage = lazyWithRetry(() => import("@/pages/guide/GuideExercisePurposePage"));
const GuideSafetyPage = lazyWithRetry(() => import("@/pages/guide/GuideSafetyPage"));
const GuideFaqPage = lazyWithRetry(() => import("@/pages/guide/GuideFaqPage"));
// 레벨 40까지 가는 길 — 내 페이스로 몇 년 걸리나 (2026-09-22)
const GuideJourneyPage = lazyWithRetry(() => import("@/pages/guide/GuideJourneyPage"));
const RankUpPage = lazyWithRetry(() => import("@/pages/RankUpPage"));
const CharacterStudioPage = lazyWithRetry(() => import("@/pages/CharacterStudioPage"));
const MasterTrackPage = lazyWithRetry(() => import("@/pages/MasterTrackPage"));
const MinigamePage = lazyWithRetry(() => import("@/pages/MinigamePage"));
// 🔐 금고 탈출 — 키즈 체력훈련 방탈출 (2026-12-14 · 문서 89). 로그인 없이(체육관 태블릿 · TV)
const KidsVaultPage = lazyWithRetry(() => import("@/pages/KidsVaultPage"));
const DietHubPage = lazyWithRetry(() => import("@/pages/diet/DietHubPage"));
const DietOnboardingPage = lazyWithRetry(() => import("@/pages/diet/DietOnboardingPage"));
const DietTrackerPage = lazyWithRetry(() => import("@/pages/diet/DietTrackerPage"));
const DietProgressPage = lazyWithRetry(() => import("@/pages/diet/DietProgressPage"));
const DietFoodGuidePage = lazyWithRetry(() => import("@/pages/diet/DietFoodGuidePage"));
const DietRankingPage = lazyWithRetry(() => import("@/pages/diet/DietRankingPage"));
const DietValuePage = lazyWithRetry(() => import("@/pages/diet/DietValuePage"));
const DietMealPlanPage = lazyWithRetry(() => import("@/pages/diet/DietMealPlanPage"));
const DietAfter21GuidePage = lazyWithRetry(() => import("@/pages/diet/DietAfter21GuidePage"));
const ChallengesPage = lazyWithRetry(() => import("@/pages/ChallengesPage"));
const DietAutoMealsPage = lazyWithRetry(() => import("@/pages/diet/DietAutoMealsPage"));
const DietPostProgramPage = lazyWithRetry(() => import("@/pages/diet/DietPostProgramPage"));
const DietPhotoGalleryPage = lazyWithRetry(() => import("@/pages/diet/DietPhotoGalleryPage"));
const AboutOneFiveThreePage = lazyWithRetry(() => import("@/pages/AboutOneFiveThreePage"));
const DietCoachInboxPage = lazyWithRetry(() => import("@/pages/diet/coach/DietCoachInboxPage"));
const DietMemberDetailPage = lazyWithRetry(() => import("@/pages/diet/coach/DietMemberDetailPage"));
// TV 틀(framer-motion 을 씀)은 TV 주소에서만 받는다 — 회원 첫 파일에서 framer-motion 이 빠진다 (2026-12-23 · 문서 96)
const TvFitFrame = lazyWithRetry(() => import("@/components/liveBoard/TvFitFrame"));
const LiveBoardPage = lazyWithRetry(() => import("@/pages/LiveBoardPage"));
const SignageBoardPage = lazyWithRetry(() => import("@/pages/SignageBoardPage"));
// 관리자용 라이브보드 고르기 — TV 화면 1·2·3·4 를 앱 안에서 바로 본다 (2026-09-29)
const LiveBoardPickerPage = lazyWithRetry(() => import("@/pages/LiveBoardPickerPage"));
const LiveBoardPreviewPage = lazyWithRetry(() => import("@/pages/LiveBoardPreviewPage"));
// 153 PB 라이브보드 TV1 코스 보드 · TV2 기록 보드 (2026-11-08)
const LiveBoardPb153Page = lazyWithRetry(() => import("@/pages/LiveBoardPb153Page"));
const FaceKioskPage = lazyWithRetry(() => import("@/pages/FaceKioskPage"));
const SuperAdminDashboard = lazyWithRetry(() => import("@/pages/SuperAdminDashboard"));
// 153마인드셋 — 시각화 훈련 (153복싱짐으로 돌아온 사람).
//
// 보존된 RPG 자산:
//   · src/pages/StoryRpgPage.tsx (47A/47B 단계 — 153 스토리 RPG)
//   · src/components/story-rpg/ 전체
//   · public/assets/story-rpg/ 17장 PNG
//   · src/pages/BoxerRoutePage.tsx (직전 단계 — 7 라운드 RoundTimer 시각화)
// 위 파일은 모두 그대로 보존. 라우트 import 만 신규 페이지로 교체 — 1커밋 rollback 가능.
const MyBoxerVisualizationPage = lazyWithRetry(
  () => import("@/pages/MyBoxerVisualizationPage"),
);
const MyBoxerQuestPage = lazyWithRetry(() => import("@/pages/MyBoxerQuestPage"));
const MyBoxerCommunityPage = lazyWithRetry(() => import("@/pages/MyBoxerCommunityPage"));
// 메시지(DM) — 받은함 · 대화방 (2026-09-30 대표님: 인스타그램처럼 1:1 메시지)
const MessagesPage = lazyWithRetry(() => import("@/pages/MessagesPage"));
const MessageThreadPage = lazyWithRetry(() => import("@/pages/MessageThreadPage"));
const TrainingLibraryPage = lazyWithRetry(() => import("@/pages/TrainingLibraryPage"));
const RoutinesPage = lazyWithRetry(() => import("@/pages/RoutinesPage"));
const SchedulerPage = lazyWithRetry(() => import("@/pages/SchedulerPage"));
const MyStylePage = lazyWithRetry(() => import("@/pages/MyStylePage"));
// 🌳 웰니스 월드 — 온라인 체육관으로 들어가는 문 (2026-12-29 · 문서 107)
const WorldPage = lazyWithRetry(() => import("@/pages/WorldPage"));
// 🥊 153 대표선수단 — 대회 출전 회원 · 코치진 · 응원 (2026-12-10 · 문서 86)
const Team153Page = lazyWithRetry(() => import("@/pages/Team153Page"));
const BoxingLibraryPage = lazyWithRetry(() => import("@/pages/BoxingLibraryPage"));
// 기능 검색 — 기능·영상·수업을 한 칸에서 (2026-10-01 대표님)
const SearchPage = lazyWithRetry(() => import("@/pages/SearchPage"));
// 타이틀매치 — 레벨 10·20·30·40 심사 동작 영상 모음 (2026-10-01 대표님)
const TitleMatchPage = lazyWithRetry(() => import("@/pages/TitleMatchPage"));
// 붕대 감기 — 영상·집 연습 미션 (2026-10-13 대표님, 2026-10-17 그림 단계는 지움 — 대표님이 직접 찍은 영상으로)
const HandWrapGuidePage = lazyWithRetry(() => import("@/pages/HandWrapGuidePage"));
// 지점 회의실 — 지도진 가상 사무실 · 회의 채팅 (2026-10-27, 서버가 지점 지도진 + 대표님만 들인다)
const OfficePage = lazyWithRetry(() => import("@/pages/OfficePage"));
// 회의실 화면 — 그림 + 채팅 한 화면, 말풍선 (2026-10-27 대표님)
const OfficeRoomPage = lazyWithRetry(() => import("@/pages/OfficeRoomPage"));
const MyAttendancePage = lazyWithRetry(() => import("@/pages/MyAttendancePage"));
// 보호자(어머님 · 아버님) — 「우리 아이」 · 연결 링크 화면 (2026-11-23 대표님 「추천대로」)
const GuardianPage = lazyWithRetry(() => import("@/pages/GuardianPage"));
const GuardianJoinPage = lazyWithRetry(() => import("@/pages/GuardianJoinPage"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Treat data as fresh for 30s so tab-switching and route
      // remounts don't refire every query. Hooks that need live
      // data (rankings, attendance) override this locally.
      staleTime: 30_000,
      // Keep cached data for 5 min before garbage collection —
      // back-navigation on mobile should hit cache, not network.
      gcTime: 5 * 60_000,
      // Don't refetch on every window focus; manual invalidations
      // from mutations are the explicit freshness contract.
      refetchOnWindowFocus: false,
      // Avoid thundering-herd retries on mobile networks.
      retry: 1,
    },
  },
});

// 서버가 멈췄다 돌아오면(「업데이트 중」 화면) 보고 있던 화면의 자료를 새로 받는다 (lib/serverPause · 문서 108)
onServerBack(() => void queryClient.invalidateQueries());

// 로그인해 둔 회원은 지난번 홈 내용을 먼저 채운다 — TV · 카카오에서 돌아오는 주소 · 다른 계정이면 채우지 않는다 (문서 96)
const lastUid = readAuthSnapshot()?.uid;
if (lastUid) {
  restoreHomeCache(queryClient, lastUid);
  // 아래 메뉴 화면(훈련 · 랭킹 · 내정보) 내용 — 홈으로 켰으면 홈이 뜬 뒤 한가할 때(그 전에 화면을 만지면 그때), 그 화면으로 바로 켰으면 지금 (2026-12-30)
  let filled = false;
  const fillTabs = () => {
    if (!filled) restoreHomeCache(queryClient, lastUid, Date.now(), TABS);
    filled = true;
  };
  if (startsAtHome(window.location.pathname)) {
    whenIdle(fillTabs, 1500);
    window.addEventListener("pointerdown", fillTabs, { once: true, capture: true });
  } else fillTabs();
}
startHomeCache(queryClient);

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { user, profile, loading } = useAuth();
  if (loading) {
    return <RouteLoader />;
  }
  if (!user) {
    // 라이브보드 QR 을 폰 카메라로 찍고 들어온 경우 — 로그인 뒤 그 QR 출석으로 돌아오게 적어 둔다
    rememberPostLoginPath(window.location.pathname + window.location.search);
    return <Navigate to="/" replace />;
  }

  // 보호자만 쓰는 계정 → 「우리 아이」 하나 · 승인 전인데 보호자 연결 링크를 열고 로그인했으면 → 연결 화면 (2026-11-23)
  if (isGuardianOnlyProfile(profile)) return <Navigate to="/guardian" replace />;
  if (profile && !profile.is_approved) {
    const gt = readGuardianToken();
    if (gt) return <Navigate to={`${GUARDIAN_JOIN_PATH}?t=${gt}`} replace />;
    // 첫 화면 「자녀가 다니고 있어요」로 카카오 로그인한 새 계정 → 아이 연결 요청 화면 (2026-11-30)
    if (readGuardianSelf()) return <Navigate to={GUARDIAN_SELF_PATH} replace />;
  }
  
  // Allow select-branch and waiting-approval pages without checks
  const path = window.location.pathname;
  if (path === "/select-branch" || path === "/waiting-approval") {
    return <>{children}</>;
  }
  
  // Social login users without branch → select branch
  if (profile && !profile.branch_name) {
    return <Navigate to="/select-branch" replace />;
  }
  
  // Unapproved users → waiting page
  if (profile && !profile.is_approved) {
    return <Navigate to="/waiting-approval" replace />;
  }
  
  return <>{children}</>;
};

const ManagerRoute = ({ children }: { children: React.ReactNode }) => {
  const { user, role, loading } = useAuth();
  // 알림 · 바로가기로 처음 열 때는 로그인(loading)이 끝난 뒤에도 역할을 잠깐 못 읽은 상태다 — 그때 넘기면 코치진도 홈으로 가 버린다.
  // 역할이 올 때까지 기다린다(못 읽으면 4초 뒤 홈으로) — TrainingLibraryRoute 와 같은 기다림 (2026-11-17 마켓 새 주문 알림 /manager?tab=market)
  const [roleWaitOver, setRoleWaitOver] = useState(false);
  useEffect(() => {
    if (role) return;
    const t = window.setTimeout(() => setRoleWaitOver(true), 4000);
    return () => window.clearTimeout(t);
  }, [role]);
  if (loading || (user && !role && !roleWaitOver)) return <RouteLoader />;
  if (!isManagerRole(role)) return <Navigate to="/home" replace />;
  return <>{children}</>;
};

// 훈련 라이브러리 — 코치진만 이 화면, 회원은 훈련 탭 「영상으로 배우기」로 (2026-11-13)
const TrainingLibraryRoute = () => {
  const { user, role, loading } = useAuth();
  // 바로가기 · 새로고침으로 처음 열 때는 로그인(loading)이 끝난 뒤에도 역할을 잠깐 못 읽은 상태다 —
  // 그때 넘기면 코치진도 회원 화면으로 가 버리니 역할이 올 때까지 기다린다(못 읽으면 4초 뒤 회원 화면으로)
  const [roleWaitOver, setRoleWaitOver] = useState(false);
  useEffect(() => {
    if (role) return;
    const t = window.setTimeout(() => setRoleWaitOver(true), 4000);
    return () => window.clearTimeout(t);
  }, [role]);
  if (loading || (user && !role && !roleWaitOver)) return <RouteLoader />;
  if (!isManagerRole(role)) return <Navigate to="/missions?learn=1" replace />;
  return <TrainingLibraryPage />;
};

// 153 스토리 RPG 미공개 — admin/super_admin 만 진입 (회원 직접 URL 접근 차단)
const AdminOnlyRoute = ({ children }: { children: React.ReactNode }) => {
  const { role, loading } = useAuth();
  if (loading) return <RouteLoader />;
  if (role !== "admin" && role !== "super_admin") {
    return <Navigate to="/home" replace />;
  }
  return <>{children}</>;
};

// 보호자 화면 — 로그인만 본다(지점 · 회원 승인 없음). 화면이 연결된 아이가 없으면 안내를 보인다 (2026-11-23)
const GuardianRoute = ({ children }: { children: React.ReactNode }) => {
  const { user, loading } = useAuth();
  if (loading) return <RouteLoader />;
  // 예시 화면(?demo=1)은 서버를 안 부르니 로그인 없이도 — 옛 DB 를 보는 미리보기 주소에서 대표님 확인용
  if (!user && !guardianDemo("demo")) return <Navigate to="/" replace />;
  return <>{children}</>;
};

const RoleBasedRedirect = () => {
  const { role, profile, loading } = useAuth();
  // 소셜 로그인은 "/" 로 돌아온다 — 로그인 전에 적어 둔 QR 출석 주소가 있으면 그리로 보낸다(도착 화면이 지운다)
  const nextRef = useRef<string | null | undefined>(undefined);
  if (!loading && nextRef.current === undefined) nextRef.current = peekPostLoginPath();
  if (loading) return <RouteLoader />;
  if (nextRef.current) return <Navigate to={nextRef.current} replace />;
  // 보호자 연결 링크를 열고 로그인하러 다녀왔으면 연결 화면 · 보호자만 쓰는 계정은 「우리 아이」 (2026-11-23)
  // (승인된 회원은 탭에 적어 둔 주소로만 — 하루 기억은 새 계정만 따른다)
  const guardianToken = !profile?.is_approved ? readGuardianToken() : null;
  if (guardianToken) return <Navigate to={`${GUARDIAN_JOIN_PATH}?t=${guardianToken}`} replace />;
  if (!profile?.is_approved && !isGuardianOnlyProfile(profile) && readGuardianSelf()) return <Navigate to={GUARDIAN_SELF_PATH} replace />;
  if (isGuardianOnlyProfile(profile)) return <Navigate to="/guardian" replace />;
  
  // Social login users without branch need to select one
  if (profile && !profile.branch_name) {
    return <Navigate to="/select-branch" replace />;
  }
  
  // Unapproved users see a waiting message
  if (profile && !profile.is_approved) {
    return <Navigate to="/waiting-approval" replace />;
  }
  
  if (role === "branch_manager" || role === "coach") return <Navigate to="/manager" replace />;
  if (role === "super_admin" || role === "admin") return <Navigate to="/manager" replace />;
  return <Navigate to="/home" replace />;
};

// 네이버 예약 결제 손님 입구 (myboxer153.com/naver · 2026-12-12 · 문서 87)
//   안내 칸이 = 를 못 받아 ?naver=1 대신 경로로 들어온다. 들어온 사람 상태에 맞는 화면으로 보낸다.
const NaverEntry = () => {
  const { user, profile, loading } = useAuth();
  if (loading) return <RouteLoader />;
  if (!user) return <Navigate to="/signup?naver=1" replace />;
  if (profile && !profile.is_approved) return <Navigate to="/waiting-approval?naver=1" replace />;
  return <Navigate to="/membership?naver=1" replace />;
};

const AppRoutes = () => {
  const { user, profile, realRole, loading } = useAuth();
  const { pathname, search } = useLocation();

  // 사이니지(TV)·키오스크에서는 앱 UI를 통째로 끈다. 아래 전역 크롬 전부가 이 한 줄에 걸린다.
  const signage = isSignageRoute(pathname);
  // 보호자 화면 · 보호자만 쓰는 계정 — 하단 탭 · 코치봇 · 회원 안내 창(튜토리얼 · 환영 · 편지 · 연동 권유)을 끈다 (2026-11-23)
  const guardianScreen = pathname.startsWith("/guardian") || isGuardianOnlyProfile(profile);
  // 금고 탈출(/kids/vault) — 수업 중 태블릿 · TV 전체 화면 게임이라 하단 탭 · 코치봇 · 안내 창을 끈다 (2026-12-14 · 문서 89)
  const kidsVault = pathname.replace(/\/+$/, "") === "/kids/vault"; // 끝 '/' 가 붙어도 같은 화면
  // 웰니스 월드(/world) — 화면 가득 3D 라 하단 탭 · 코치봇 · 안내 창을 끈다 (2026-12-29 · 문서 107)
  const worldScreen = pathname.replace(/\/+$/, "") === "/world";
  const memberChrome = !signage && !guardianScreen && !kidsVault && !worldScreen;
  // 👦 키즈 모드 — 코치봇(어른용 상담 · 다이어트 주제)은 아이 화면에서 뺀다. 아이 전용 말투는 다음 단계 (문서 89)
  const kids = useKidsMode();

  // (2026-11-27) 옛 7일 캠프 글로벌 튜토리얼 오버라이드 부팅은 뺐다 — 레벨업 안내(LevelGuideHost)로 바뀌어 쓰는 곳이 없다.

  // 지도진 표시(is_staff)나 관리 권한이 있는 사람 — 지점 회의실 신호 파일은 이 사람들만 받는다
  const maybeStaff = !!user && (isStaffProfile(profile) || (!!realRole && realRole !== "member"));

  // 홈에 들어가기 전에 이용 동의를 회원 정보와 같이 묻는다 — 답은 ConsentGate 가 같은 캐시로 쓴다 (문서 96)
  useMyConsent(user?.id ?? null, !!user && !profile && startsAtHome(pathname));

  // 안내 창은 로그인 뒤 회원 화면에 처음 들어왔을 때부터 (지점 고르기 · 승인 대기에서는 아직).
  // (2026-12-22) 켤 때마다 1.75초 홈을 가리던 로고 화면은 뺐다 — 대표님 「바로바로 될수있도록」 (문서 96)
  const overlaysReady = useOverlaysReady(pathname, loading || !user);

  // 오삼코치 단추는 첫 화면을 다 그린 뒤에 받는다 — 지식 파일이 첫 화면과 통신을 다투지 않게 (문서 96)
  const [chatReady, setChatReady] = useState(false);
  useEffect(() => {
    if (loading || !memberChrome || chatReady) return;
    return whenIdle(() => setChatReady(true), 2000);
  }, [loading, memberChrome, chatReady]);

  // 로그인 화면이 뜨면 한가할 때 가입 · 홈 파일을 미리 받아 둔다 — 누르면 바로 넘어가게 (문서 96)
  const atLogin = !loading && !user && pathname === "/";
  useEffect(() => {
    if (!atLogin || !canPrefetch()) return;
    return whenIdle(() => {
      void SignupApply.preload().then(() => HomePage.preload());
    }, 1200);
  }, [atLogin]);

  // 회원 홈이 뜬 뒤 한가할 때 아래 메뉴(훈련 · 랭킹 · 내정보) · 수강권 · 알림 화면 파일을 미리 받는다 — 눌러도 로딩 없이 (2026-12-23 대표님 「로딩이 아예없는 앱」)
  //   받은 파일은 브라우저가 휴대폰에 보관해 다음에 켤 때도 인터넷을 기다리지 않는다(public/_headers · 아이폰은 public/sw.js 머리말). 데이터 아끼기 · 2G 면 받지 않는다.
  const warmTabs = !loading && !!user && memberChrome;
  useEffect(() => {
    if (!warmTabs || !canPrefetch()) return;
    return whenIdle(() => {
      // 하나 받을 때마다 손이 쉬는 틈을 기다린다 — 몰아서 준비하다 화면이 버벅이지 않게 (2026-12-30)
      void TAB_PAGES.reduce((p, page) => p.then(nextIdle).then(() => page.preload()), Promise.resolve());
    }, 2500);
  }, [warmTabs]);

  // 안드로이드 뒤로가기 — 더 갈 곳이 없을 때 앱을 바로 끄지 않고 물어본다.
  // (하위 화면에서의 뒤로가기는 라우터가 그대로 처리 — 여기서 가로채지 않는다)
  const [exitAsk, setExitAsk] = useState(false);
  // 홈 = 메인 화면과 로그인 화면. 여기서 뒤로가면 더 갈 곳이 없으므로 종료를 묻는다.
  // 액자(iframe) 안의 앱 — 관리자 라이브보드 미리보기가 TV 화면을 iframe 으로 담는다 — 은 뒤로가기를 건드리지 않는다.
  // 여기서 sentinel 을 쌓으면 부모 창의 방문 기록에 섞여 '나가기'를 두 번 눌러야 나가진다.
  useEffect(() => {
    if (window.self !== window.top) return;
    initBackExit(() => setExitAsk(true), ["/", "/login"]);
  }, []);

  // 뒤로가기 흰 화면 막기 (2026-11-13) — 옮겨 온 화면 주소의 HTML 사본을 지금 배포 것으로 받아 둔다.
  // 앱 밖 페이지(굿즈 상세 · 결제)에서 뒤로가면 브라우저가 그 사본을 검증 없이 꺼내기 때문 (src/lib/docCache.ts).
  useEffect(() => {
    if (signage) return;
    rememberDocCache();
  }, [pathname, search, signage]);

  if (loading) {
    // 사이니지는 153 로고 풀스크린이 깜빡이면 안 된다 — 배경색만 깔고 기다린다.
    return signage ? <div className="fixed inset-0 bg-background" /> : <RouteLoader />;
  }

  return (
    <>
      {/* 새 화면은 맨 위부터 — 뒤로 가기는 보던 자리 그대로 (2026-11-19 회원 오류 신고). Routes 보다 앞에 둔다(화면 쪽 스크롤이 다음에 돈다) */}
      <NewScreenScrollTop disabled={signage} />
      {/* 알림함에서 연 화면 → 뒤로가기 = 다시 알림함 (2026-11-19 회원 제안 — 브라우저가 알림함 칸을 건너뛰어도) */}
      <InboxReturnBridge disabled={signage} />
      <Suspense fallback={signage ? <div className="fixed inset-0 bg-background" /> : <RouteLoader />}>
      <Routes>
        {/* myboxer153.com/?naver=1 (예전 안내 문구) — /naver 와 같은 길 */}
        <Route path="/" element={isNaverPay(search) ? <Navigate to="/naver" replace /> : user ? <RoleBasedRedirect /> : <LoginPage />} />
        <Route path="/naver" element={<NaverEntry />} />
        {/* OAuth callback 안전망 — Google/Apple/Microsoft broker 가 흔히 사용하는 path 들.
            search/hash 의 OAuth 파라미터 (code/state/access_token) 는 LoginPage 가 받아
            Supabase JS 의 detectSessionInUrl 로 자동 세션 설정. NotFound 도 추가 fallback. */}
        <Route path="/auth/callback" element={<LoginPage />} />
        <Route path="/oauth/callback" element={<LoginPage />} />
        <Route path="/login/callback" element={<LoginPage />} />
        <Route path="/auth/v1/callback" element={<LoginPage />} />
        <Route path="/select-branch" element={<ProtectedRoute><SelectBranchPage /></ProtectedRoute>} />
        <Route path="/waiting-approval" element={<ProtectedRoute><WaitingApprovalPage /></ProtectedRoute>} />
        <Route path="/onboarding" element={<ProtectedRoute><OnboardingPage /></ProtectedRoute>} />
        <Route path="/home" element={<ProtectedRoute><ConsentGate><HomePage /></ConsentGate></ProtectedRoute>} />
        {/* MY복서 — 예전 홈 화면(라이센스 카드·오늘의 할 일·순위). 첫 화면은 전체 메뉴만 (2026-09-29 대표님) */}
        <Route path="/myboxer" element={<ProtectedRoute><ConsentGate><HomePage view="myboxer" /></ConsentGate></ProtectedRoute>} />
        {/* 안드로이드 폰이 앱 밖 브라우저로 QR 을 열면 먼저 구글 플레이 안내 (2026-10-20 대표님: 구글 스토어 출시) */}
        <Route path="/qr-checkin" element={<AndroidAppGate><ProtectedRoute><QrCheckinPage /></ProtectedRoute></AndroidAppGate>} />
        <Route path="/missions" element={<ProtectedRoute><MissionsPage /></ProtectedRoute>} />
        <Route path="/quests" element={<Navigate to="/missions" replace />} />
        {/* /levelmap 은 /rank-up 안에 levelmap 탭으로 통합됨. 기존 링크 깨짐 방지용 리다이렉트. */}
        <Route path="/levelmap" element={<Navigate to="/rank-up" replace />} />
        <Route path="/rank-up" element={<ProtectedRoute><RankUpPage /></ProtectedRoute>} />
        <Route path="/rewards" element={<ProtectedRoute><RewardsPage /></ProtectedRoute>} />
        <Route path="/feedback" element={<ProtectedRoute><FeedbackPage /></ProtectedRoute>} />
        <Route path="/survey" element={<ProtectedRoute><SurveyPage /></ProtectedRoute>} />
        <Route path="/halloffame" element={<ProtectedRoute><HallOfFamePage /></ProtectedRoute>} />
        <Route path="/cert-benefits" element={<ProtectedRoute><CertBenefitsPage /></ProtectedRoute>} />
        <Route path="/guide" element={<ProtectedRoute><GuidePage /></ProtectedRoute>} />
        <Route path="/guide/program" element={<ProtectedRoute><GuideProgramPage /></ProtectedRoute>} />
        <Route path="/guide/science" element={<ProtectedRoute><GuideSciencePage /></ProtectedRoute>} />
        <Route path="/guide/value-map" element={<ProtectedRoute><GuideValueMapPage /></ProtectedRoute>} />
        <Route path="/guide/exercise-purpose" element={<ProtectedRoute><GuideExercisePurposePage /></ProtectedRoute>} />
        <Route path="/guide/safety" element={<ProtectedRoute><GuideSafetyPage /></ProtectedRoute>} />
        <Route path="/guide/faq" element={<ProtectedRoute><GuideFaqPage /></ProtectedRoute>} />
        <Route path="/guide/journey" element={<ProtectedRoute><GuideJourneyPage /></ProtectedRoute>} />
        <Route path="/mypage" element={<ProtectedRoute><MyPage /></ProtectedRoute>} />
        {/* 내 출석 기록 전체 (2026-10-21) */}
        <Route path="/mypage/attendance" element={<ProtectedRoute><MyAttendancePage /></ProtectedRoute>} />
        {/* 보호자 — 연결 링크(로그인 전에도 열림) · 「우리 아이」 (2026-11-23) */}
        <Route path="/guardian/join" element={<GuardianJoinPage />} />
        <Route path="/guardian" element={<GuardianRoute><GuardianPage /></GuardianRoute>} />
        <Route path="/membership" element={<ProtectedRoute><MembershipPage /></ProtectedRoute>} />
        <Route path="/signup" element={<SignupApply />} />
        <Route path="/membership-plans" element={<ProtectedRoute><MembershipSelectPage /></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />
        <Route path="/character-studio" element={<ProtectedRoute><CharacterStudioPage /></ProtectedRoute>} />
        <Route path="/master-track" element={<ProtectedRoute><MasterTrackPage /></ProtectedRoute>} />
        <Route path="/minigame" element={<ProtectedRoute><MinigamePage /></ProtectedRoute>} />
        <Route path="/kids/vault" element={<KidsVaultPage />} />
        <Route path="/diet" element={<ProtectedRoute><DietHubPage /></ProtectedRoute>} />
        <Route path="/diet/onboarding" element={<ProtectedRoute><DietOnboardingPage /></ProtectedRoute>} />
        <Route path="/diet/tracker" element={<ProtectedRoute><DietTrackerPage /></ProtectedRoute>} />
        <Route path="/diet/progress" element={<ProtectedRoute><DietProgressPage /></ProtectedRoute>} />
        <Route path="/diet/food" element={<ProtectedRoute><DietFoodGuidePage /></ProtectedRoute>} />
        <Route path="/diet/ranking" element={<ProtectedRoute><DietRankingPage /></ProtectedRoute>} />
        <Route path="/diet/value" element={<ProtectedRoute><DietValuePage /></ProtectedRoute>} />
        <Route path="/diet/meal-plan" element={<ProtectedRoute><DietMealPlanPage /></ProtectedRoute>} />
        <Route path="/diet/after-21" element={<ProtectedRoute><DietAfter21GuidePage /></ProtectedRoute>} />
        <Route path="/challenges" element={<ProtectedRoute><ChallengesPage /></ProtectedRoute>} />
        <Route path="/diet/auto-meals" element={<ProtectedRoute><DietAutoMealsPage /></ProtectedRoute>} />
        <Route path="/diet/post-program" element={<ProtectedRoute><DietPostProgramPage /></ProtectedRoute>} />
        <Route path="/diet/photos" element={<ProtectedRoute><DietPhotoGalleryPage /></ProtectedRoute>} />
        <Route path="/about/153" element={<ProtectedRoute><AboutOneFiveThreePage /></ProtectedRoute>} />
        <Route path="/coach/diet" element={<ProtectedRoute><ManagerRoute><DietCoachInboxPage /></ManagerRoute></ProtectedRoute>} />
        <Route path="/coach/diet/member/:memberId" element={<ProtectedRoute><ManagerRoute><DietMemberDetailPage /></ManagerRoute></ProtectedRoute>} />
        <Route path="/coach" element={<ProtectedRoute><ManagerRoute><CoachDashboard /></ManagerRoute></ProtectedRoute>} />
        <Route path="/manager" element={<ProtectedRoute><ManagerRoute><BranchManagerHome /></ManagerRoute></ProtectedRoute>} />
        <Route path="/manager/member/:memberId" element={<ProtectedRoute><ManagerRoute><MemberDetailPage /></ManagerRoute></ProtectedRoute>} />
        <Route path="/manager/member/:memberId/preview" element={<ProtectedRoute><ManagerRoute><MemberPreviewPage /></ManagerRoute></ProtectedRoute>} />
        <Route path="/admin" element={<ProtectedRoute><ManagerRoute><SuperAdminDashboard /></ManagerRoute></ProtectedRoute>} />
        <Route path="/manager/live-board" element={<ProtectedRoute><ManagerRoute><LiveBoardPickerPage /></ManagerRoute></ProtectedRoute>} />
        <Route path="/manager/live-board/view" element={<ProtectedRoute><ManagerRoute><LiveBoardPreviewPage /></ManagerRoute></ProtectedRoute>} />
        {/* 옛 입구(체크인 보드 관리)는 QR 체크인을 걷어낼 때(9/2) 화면째 빠졌다 — 남아 있는 링크·즐겨찾기는 라이브보드 고르기로 */}
        <Route path="/manager/checkin-board" element={<Navigate to="/manager/live-board" replace />} />
        {/* 153마인드셋 — 시각화 훈련 (153복싱짐으로 돌아온 사람). */}
        {/* 일반 회원에게 공개. ProtectedRoute 만 유지 — 비로그인 진입 차단. */}
        {/* admin/super_admin 전용 제한 (AdminOnlyRoute) 은 제거. */}
        <Route path="/story-rpg" element={<ProtectedRoute><MyBoxerVisualizationPage /></ProtectedRoute>} />
        <Route path="/boxer-route" element={<ProtectedRoute><MyBoxerVisualizationPage /></ProtectedRoute>} />
        <Route path="/myboxer/visualization" element={<ProtectedRoute><MyBoxerVisualizationPage /></ProtectedRoute>} />
        <Route path="/myboxer/quest" element={<ProtectedRoute><MyBoxerQuestPage /></ProtectedRoute>} />
        <Route path="/myboxer/community" element={<ProtectedRoute><MyBoxerCommunityPage /></ProtectedRoute>} />
        {/* 메시지(DM) — 같은 지점 회원·코치님과 1:1. /messages/to/:userId = 아직 대화가 없는 사람에게 첫 메시지 */}
        <Route path="/messages" element={<ProtectedRoute><MessagesPage /></ProtectedRoute>} />
        <Route path="/messages/to/:userId" element={<ProtectedRoute><MessageThreadPage /></ProtectedRoute>} />
        <Route path="/messages/:threadId" element={<ProtectedRoute><MessageThreadPage /></ProtectedRoute>} />
        {/* 훈련 라이브러리 — 2026-11-13 회원 화면은 훈련 탭 「영상으로 배우기」로 옮겼다(내 바로가기 · 옛 링크는 그리로). 코치진은 카드 보기 · 고치기 화면 */}
        <Route path="/training-library" element={<ProtectedRoute><TrainingLibraryRoute /></ProtectedRoute>} />
        {/* 옛 「루틴 만들기」는 접음(2026-11-14 영상으로 배우기 2단계 · 결정 7번) — 코치님 「내 수업」(전략 회의 153 콘텐츠 카드)으로 */}
        <Route path="/routine-builder" element={<ProtectedRoute><Navigate to="/office?tab=strategy&s=video&shelf=mine" replace /></ProtectedRoute>} />
        <Route path="/routines" element={<ProtectedRoute><RoutinesPage /></ProtectedRoute>} />
        {/* 📅 마이복서153 스케줄러 — 예전 홈 운동 달력 (2026-12-03 대표님 「홈화면에서 빼주고 전체메뉴에 넣어줘」) */}
        <Route path="/scheduler" element={<ProtectedRoute><SchedulerPage /></ProtectedRoute>} />
        {/* 성향 검사 — 전체 메뉴 칸 (2026-12-24) */}
        <Route path="/my-style" element={<ProtectedRoute><MyStylePage /></ProtectedRoute>} />
        {/* 웰니스 월드 — 온라인 체육관(따로 사는 웹)을 화면 가득 띄우고 로그인 표를 건네준다 (2026-12-29 · 문서 107) */}
        <Route path="/world" element={<ProtectedRoute><ConsentGate><WorldPage /></ConsentGate></ProtectedRoute>} />
        <Route path="/team" element={<ProtectedRoute><Team153Page /></ProtectedRoute>} />
        <Route path="/search" element={<ProtectedRoute><SearchPage /></ProtectedRoute>} />
        <Route path="/title-match" element={<ProtectedRoute><TitleMatchPage /></ProtectedRoute>} />
        <Route path="/notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />
        <Route path="/notices" element={<ProtectedRoute><NoticesPage /></ProtectedRoute>} />
        <Route path="/notices/:id" element={<ProtectedRoute><NoticesPage /></ProtectedRoute>} />
        <Route path="/branch" element={<ProtectedRoute><BranchInfoPage /></ProtectedRoute>} />
        <Route path="/inquiries" element={<ProtectedRoute><InquiriesPage /></ProtectedRoute>} />
        <Route path="/inquiries/:id" element={<ProtectedRoute><InquiriesPage /></ProtectedRoute>} />
        <Route path="/market" element={<ProtectedRoute><MarketPage /></ProtectedRoute>} />
        <Route path="/handwrap" element={<ProtectedRoute><HandWrapGuidePage /></ProtectedRoute>} />
        <Route path="/office" element={<ProtectedRoute><OfficePage /></ProtectedRoute>} />
        <Route path="/office/room" element={<ProtectedRoute><OfficeRoomPage /></ProtectedRoute>} />
        <Route path="/library" element={<ProtectedRoute><BoxingLibraryPage /></ProtectedRoute>} />
        <Route path="/live-board/:branchCode" element={<LiveBoardPage />} />
        {/* 사이니지용 짧은 주소 — 리모컨으로 치기 쉽게. /tv/sunreung/1 처럼 화면 번호를 붙이면
            나란히 놓인 2대에 좌·우로 나눠 띄운다(번호 없으면 예전처럼 한 화면에 전부). */}
        {/* 지점 코드 없이 /tv 만 치면 지점 선택 화면 — TV 리모컨 입력을 줄이려는 것 */}
        <Route path="/tv" element={<TvBranchPicker />} />
        {/* TvFitFrame — 창이 1920×1080 이 아니면 앱 미리보기와 똑같이 맞춰 줄인다 (2026-10-15) */}
        <Route path="/tv/:branchCode" element={<TvFitFrame><LiveBoardPage /></TvFitFrame>} />
        {/* 3번 화면은 실시간 보드가 아니라 회원 안내 카드뉴스 슬라이드쇼다.
            정적 세그먼트("3")가 :screen 보다 우선 매칭되므로 순서와 무관하게 잡힌다. */}
        <Route path="/tv/:branchCode/3" element={<TvFitFrame><SignageBoardPage /></TvFitFrame>} />
        {/* 153 PB 라이브보드 (2026-11-08) — pb1 코스 보드(8분할 · 총 개수 · 타이머) · pb2 기록 보드(순위 · 153 레코드).
            /1 · /2 는 측정이 시작되면 저절로 여기로 넘어온다(?auto=1). 정적 세그먼트라 :screen 보다 먼저 잡힌다. */}
        <Route path="/tv/:branchCode/pb1" element={<TvFitFrame><LiveBoardPb153Page screen="pb1" /></TvFitFrame>} />
        <Route path="/tv/:branchCode/pb2" element={<TvFitFrame><LiveBoardPb153Page screen="pb2" /></TvFitFrame>} />
        <Route path="/tv/:branchCode/:screen" element={<TvFitFrame><LiveBoardPage /></TvFitFrame>} />
        <Route path="/face-kiosk/:branchCode" element={<FaceKioskPage />} />
        {/* 설치형 앱 전용 — 지점은 키오스크 키가 결정한다(주소에 지점코드 불필요) */}
        <Route path="/face-kiosk" element={<FaceKioskPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      </Suspense>
      {/* 토스트는 라우터 안에 둬야 경로를 알 수 있다 — TV에 토스트가 뜨면 안 된다 */}
      {!signage && <Toaster />}
      {!signage && <Sonner />}
      {/* 📲 휴대폰 알림 — 구독 동기화 · 알림 눌러 이동 · 로그아웃 시 이 기기 구독 정리 */}
      {!signage && <PushBridge />}
      {memberChrome && <BottomNav />}
      {/* 👀 회원으로 보기 중 — 아래 띠 (대표님 계정 · 누르면 관리자 화면으로, 2026-10-21) */}
      {user && memberChrome && <ViewAsMemberBar />}
      {/* 로그인한 회원은 profile(생년월일)을 받은 뒤에 — 아이 화면에 코치봇이 잠깐 떴다 사라지지 않게 (2026-12-15 검수) */}
      {memberChrome && chatReady && !kids.on && (!user || !!profile) && (
        <Suspense fallback={null}>
          <ChatAssistant />
        </Suspense>
      )}
      {/* 레벨업 안내 · 편지 · 마무리 · 비밀번호 바꾸기 · 전화번호 연동 — 따로 받는 묶음 (문서 96) */}
      {user && overlaysReady && memberChrome && (
        <Suspense fallback={null}>
          <MemberOverlays />
        </Suspense>
      )}
      {/* 회원 이름·카드를 누르면 어디서든 회원 카드 (좋아요·메시지·복싱파트너 신청·응원) — openMemberCard(userId) */}
      {user && memberChrome && <GlobalMemberCard />}
      {/* 초대받아 처음 들어온 회원이면 초대한 사람에게 챔피언 머니 1,000 (2026-10-18) */}
      {user && memberChrome && (
        <Suspense fallback={null}>
          <InviteRewardBridge />
        </Suspense>
      )}
      {/* 지점 회의실 접속 신호 — 지도진이 앱을 열면 사무실 자기 자리에 앉고, 닫으면 30초 뒤 일어난다 (2026-10-27) */}
      {user && memberChrome && maybeStaff && (
        <Suspense fallback={null}>
          <OfficePresenceBridge />
        </Suspense>
      )}
      {/* 안드로이드 뒤로가기로 앱이 그냥 꺼지지 않게 — 홈에서 한 번 물어본다 */}
      <ExitConfirm open={exitAsk} onClose={() => setExitAsk(false)} />
    </>
  );
};

/**
 * 전시용 화면(TV 사이니지·얼굴 키오스크)은 회원이 고른 테마와 상관없이 항상 다크.
 * 벽 TV·키오스크는 어두운 매장 조명 기준으로 디자인됐고, 회원 앱 기본이 밝은 톤(2026-09-29)이 되어도 그대로여야 한다.
 */
const SignageThemeLock = ({ onChange }: { onChange: (theme: string | undefined) => void }) => {
  const { pathname } = useLocation();
  const signage = isSignageRoute(pathname);
  useEffect(() => {
    onChange(signage ? "dark" : undefined);
  }, [signage, onChange]);
  return null;
};

const App = () => {
  const [forcedTheme, setForcedTheme] = useState<string | undefined>(() =>
    typeof window !== "undefined" && isSignageRoute(window.location.pathname) ? "dark" : undefined,
  );
  return (
    <ErrorBoundary>
      {/* 65-O: 다크/라이트 모드 — next-themes 가 <html class> 토글.
          · defaultTheme="light" — 2026-09-29 대표님: 토스·카카오처럼 밝은 톤이 기본
          · enableSystem=false — 회원 명시적 선택만 (OS 변경에 휘둘리지 않음)
          · storageKey="myboxer-theme-v2" — 밝은 톤 전환 때 키를 바꿔 모든 회원이 한 번은 밝은 화면으로 시작한다
            (옛 키 "myboxer-theme" 는 더 읽지 않음). 다크를 원하면 전체 메뉴의 ☀/🌙 버튼이나
            설정 > 화면 모드에서 고르면 그대로 기억된다. */}
      <ThemeProvider
        attribute="class"
        defaultTheme="light"
        enableSystem={false}
        storageKey="myboxer-theme-v2"
        forcedTheme={forcedTheme}
        disableTransitionOnChange
      >
        {/* 브라우저 상단바(theme-color) 색을 지금 테마에 맞춤 */}
        <ThemeColorSync />
        <QueryClientProvider client={queryClient}>
          <TooltipProvider>
            <BrowserRouter>
              <SignageThemeLock onChange={setForcedTheme} />
              <AuthProvider>
                <AppRoutes />
              </AuthProvider>
            </BrowserRouter>
          </TooltipProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
};

export default App;

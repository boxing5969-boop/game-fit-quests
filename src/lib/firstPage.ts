/**
 * 🚪 켜자마자 그릴 화면 — main.tsx(그리기 전에 받아 두기)와 App.tsx(그리기)가 같은 것을 쓴다 (2026-12-30 · 문서 96 6단계)
 *
 *   앱부터 그리면 로고를 한 번 더 그렸다가 화면으로 바꾸느라 0.3~0.5초가 더 걸렸다 → 첫 화면 파일까지 받은 다음 한 번에 그린다.
 *   여기 있는 화면 = 회원 · 코치진이 켜자마자 여는 곳. 늘릴 땐 vite 묶음(scripts/chunk-groups.ts)도 같이 본다.
 */
import { lazyWithRetry } from "@/lib/lazyWithRetry";
import { isManagerRole } from "@/lib/rankLabels";

export const LoginPage = lazyWithRetry(() => import("@/pages/LoginPage"));
export const HomePage = lazyWithRetry(() => import("@/pages/HomePage"));
export const MissionsPage = lazyWithRetry(() => import("@/pages/MissionsPage"));
export const HallOfFamePage = lazyWithRetry(() => import("@/pages/HallOfFamePage"));
export const MyPage = lazyWithRetry(() => import("@/pages/MyPage"));
export const MembershipPage = lazyWithRetry(() => import("@/pages/MembershipPage"));
export const NotificationsPage = lazyWithRetry(() => import("@/pages/NotificationsPage"));
export const BranchManagerHome = lazyWithRetry(() => import("@/pages/BranchManagerHome"));

/** 아래 메뉴 · 자주 가는 화면 — 홈이 뜬 뒤 한가할 때 미리 받는 순서 */
export const TAB_PAGES = [MissionsPage, HallOfFamePage, MyPage, MembershipPage, NotificationsPage];

const BY_PATH: Record<string, { preload: () => Promise<void> }> = {
  "/home": HomePage,
  "/myboxer": HomePage,
  "/missions": MissionsPage,
  "/halloffame": HallOfFamePage,
  "/mypage": MyPage,
  "/membership": MembershipPage,
  "/notifications": NotificationsPage,
  "/manager": BranchManagerHome,
};

/** 이 주소로 켜면 맨 먼저 그릴 화면 — 앱 아이콘(「/」)은 코치진이면 관리 화면, 회원이면 홈으로 간다(App.tsx RoleBasedRedirect). 모르는 주소는 null */
export const firstPageOf = (pathname: string, role: string | null | undefined): { preload: () => Promise<void> } | null =>
  pathname === "/" ? (isManagerRole(role) ? BranchManagerHome : HomePage) : (BY_PATH[pathname.replace(/\/+$/, "")] ?? null);

/** 로그인 안 한 사람이 켜면 맨 먼저 그릴 화면 — 앱 아이콘과 간편 로그인에서 돌아오는 주소(App.tsx 의 LoginPage 길과 같게). 그 밖은 null */
export const loginPageOf = (pathname: string): { preload: () => Promise<void> } | null =>
  pathname === "/" || /^\/(auth|oauth|login|auth\/v1)\/callback\/?$/.test(pathname) ? LoginPage : null;

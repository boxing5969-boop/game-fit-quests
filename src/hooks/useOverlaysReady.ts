/**
 * 안내 창(레벨업 안내 · 편지 등)을 띄워도 되는지 — 로그인한 회원이 회원 화면에 한 번 들어오면 그때부터 계속 true.
 * 로그인 · 지점 고르기 · 승인 대기 · TV 에서는 아직 false (2026-12-22 — 예전 시작 로고 화면 useAppLaunchSplash 의 규칙만 남김 · 문서 96).
 */
import { useEffect, useState } from "react";
import { isSignageRoute } from "@/lib/displayMode";

// 셋업·퍼블릭 라우트 — 이 중에 있으면 안내 창을 띄우지 않는다.
// 정확 일치("/" 로그인) + prefix 매칭(/onboarding 등) 혼합.
const BYPASS_PATH_EXACT = new Set<string>(["/"]);
const BYPASS_PATH_PREFIXES: readonly string[] = [
  "/onboarding",
  "/select-branch",
  "/waiting-approval",
  "/live-board",
];

function isBypassPath(pathname: string): boolean {
  // 전시용 화면(TV·키오스크) 경로는 displayMode 한 곳에서만 관리한다.
  if (isSignageRoute(pathname)) return true;
  if (BYPASS_PATH_EXACT.has(pathname)) return true;
  return BYPASS_PATH_PREFIXES.some((p) => pathname.startsWith(p));
}

export function useOverlaysReady(pathname: string, gated: boolean): boolean {
  const open = !gated && !isBypassPath(pathname);
  const [ready, setReady] = useState(open);
  useEffect(() => {
    if (open) setReady(true);
  }, [open]);
  return ready;
}

/**
 * 홈 「오늘 청소」 — 문(코치진인지)만 여기서 보고, 청소 매뉴얼 자료(gz 23KB)가 든 카드는 코치진만 받는다.
 *   회원 홈이 청소 자료를 기다리던 것을 뺌 (2026-12-29 · 문서 96). 카드 본문은 HomeCleanCardBody.
 */
import { Suspense } from "react";
import { lazyOptional } from "@/lib/lazyWithRetry";

import { useAuth } from "@/contexts/AuthContext";
import { isStaffProfile } from "@/lib/staffDisplay";

const HomeCleanCardBody = lazyOptional(() => import("./HomeCleanCardBody"));

const HomeCleanCard = () => {
  const { user, profile, realRole, viewAsMember } = useAuth();
  const maybeStaff = !!user && !viewAsMember && (isStaffProfile(profile) || (!!realRole && realRole !== "member"));
  if (!maybeStaff) return null;
  return (
    <Suspense fallback={null}>
      <HomeCleanCardBody />
    </Suspense>
  );
};

export default HomeCleanCard;

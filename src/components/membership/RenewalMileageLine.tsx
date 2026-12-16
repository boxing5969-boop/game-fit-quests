/**
 * 🪙 수강권 탭 노란 한 줄 — 「모아 두신 마일리지 8,100점 · 결제 화면에 8,000원 할인이 미리 들어가 있어요」
 *   (2026-12-15 대표님 「적용」 · 문서 91) 만료 3일 전 안내 창의 「수강권 탭 보기」가 도착하는 자리.
 *   · 선릉역점 회원(지도진 · 관리자 제외) · 수강권이 3일 안에 끝날 때 · 마일리지 1,000점 이상일 때만
 *   · 결제 확인 창에는 수강권 결제일 때 마일리지 '최대'가 미리 들어가 있다(MembershipProducts) — 그 사실만 알린다
 */
import { Coins } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useKidsMode } from "@/hooks/useKidsMode";
import { useMyMileage } from "@/hooks/useMileage";
import { useRenewalMinPrice } from "@/hooks/useRenewalMinPrice";
import { kstToday } from "@/lib/attendanceCheer";
import { MILEAGE_UNIT } from "@/lib/mileagePay";
import { isManagerRole } from "@/lib/rankLabels";
import { isStaffProfile } from "@/lib/staffDisplay";
import { RENEWAL_NOTICE_BRANCH, renewalMileageUse, renewalNoticeDdays, renewalTabMileageLine } from "@/lib/renewalNotice";
import { cn } from "@/lib/utils";

const RenewalMileageLine = ({ className }: { className?: string }) => {
  const { user, role, profile } = useAuth();
  const kidsOn = useKidsMode().on; // 키즈 화면에서는 안 보인다(수강권 · 결제는 보호자 몫)
  const branch = (profile?.branch_name as string | null | undefined) ?? null;
  const memEnd = (profile as { membership_end?: string | null } | null)?.membership_end ?? null;
  const on =
    !!user?.id &&
    !kidsOn &&
    !isManagerRole(role) &&
    !isStaffProfile(profile) &&
    branch === RENEWAL_NOTICE_BRANCH &&
    renewalNoticeDdays(memEnd, kstToday()) !== null;
  const mileage = useMyMileage(on);
  const minPrice = useRenewalMinPrice(branch, on);

  const balance = Math.max(0, Math.floor(mileage.data?.balance ?? 0));
  // 가장 싼 수강권 값을 읽는 동안은 그리지 않는다 — 「최대 …」가 잠깐 떴다 바뀌지 않게 (2026-12-16 검수)
  if (!on || !mileage.data || balance < MILEAGE_UNIT || minPrice.isLoading) return null;
  const use = renewalMileageUse(balance, minPrice.data ?? null);

  return (
    <div className={cn("flex items-start gap-2.5 rounded-2xl border border-amber-400/40 bg-amber-400/15 px-3.5 py-3", className)}>
      <Coins className="mt-0.5 h-[18px] w-[18px] shrink-0 text-amber-800 dark:text-reward" aria-hidden />
      <div className="min-w-0">
        <p className="text-label font-bold text-amber-800 dark:text-reward">모아 두신 마일리지 {balance.toLocaleString("ko-KR")}점</p>
        <p className="mt-0.5 text-micro text-foreground/80">{renewalTabMileageLine(use)}</p>
      </div>
    </div>
  );
};

export default RenewalMileageLine;

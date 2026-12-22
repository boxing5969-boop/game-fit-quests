/**
 * 📨 광고 소식 받기 감사 마일리지 칸을 그릴 회원인지 + 내 동의 (2026-12-22 · 문서 93)
 *   지도진 · 운영진 · 키즈 화면 · 만 14세 미만은 빼고(설정 「광고 수신」 · 첫 화면 동의와 같은 조건),
 *   나머지는 내 동의(get_my_marketing_consent — 혜택 상태 포함)를 함께 준다. 캐시 키는 동의 화면과 같다.
 *   홈은 이걸로 권유 카드를 그릴지 먼저 정하고, 그릴 때만 카드 파일을 받는다(첫 화면 빠르게 · 문서 96).
 */
import { useAuth } from "@/contexts/AuthContext";
import { useKidsMode } from "@/hooks/useKidsMode";
import { isManagerRole } from "@/lib/rankLabels";
import { isStaffProfile } from "@/lib/staffDisplay";
import { isUnder14, type MarketingConsent } from "@/lib/marketingConsent";
import { useMyConsent } from "@/services/marketingConsentService";

export interface AdConsentState {
  uid: string | null;
  eligible: boolean;
  /** 받을 수 없는 계정이거나 아직 못 읽었으면 null */
  consent: MarketingConsent | null;
}

export function useAdConsentState(): AdConsentState {
  const { user, profile, role } = useAuth();
  const kids = useKidsMode();
  const uid = user?.id ?? null;
  const birth = (profile as { birth_date?: string | null } | null)?.birth_date ?? null;
  const eligible = !!uid && !!profile && !isManagerRole(role) && !isStaffProfile(profile) && !kids.on && !isUnder14(birth);
  const q = useMyConsent(uid, eligible);
  return { uid, eligible, consent: eligible ? q.data ?? null : null };
}

/**
 * 🟢 네이버 예약 결제 손님 — 서버 부르기 · 훅 (2026-12-12 · 문서 87). 글 · 규칙은 lib/naverPay.
 *   손님: naver_claim_submit · my_naver_claim · naver_claim_cancel
 *   데스크(대표님 · 관리자 · 선릉 지점장 — 서버가 정함): naver_claims_admin · naver_claim_resolve · naver_claim_broj_done
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { naverSubmitError, type NaverClaim, type NaverClaimAdmin, type NaverForm } from "@/lib/naverPay";

export const NAVER_KEY = ["153naver"] as const;

// 생성 타입에 아직 없는 함수라 any 로 부른다 (다른 서비스와 같게)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

const digits = (s: string) => s.replace(/[^0-9]/g, "");

/** 내 네이버 결제 확인 줄 — 없으면 null (함수가 아직 없어도 null) · 못 읽었으면 data 가 undefined */
export function useMyNaverClaim(enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...NAVER_KEY, "mine", user?.id ?? "anon"],
    enabled: enabled && !!user,
    staleTime: 15_000,
    retry: false,
    // 기다리는 동안은 데스크가 확인하면 바로 보이게
    refetchInterval: (q) => ((q.state.data as NaverClaim | null | undefined)?.status === "waiting" ? 20_000 : false),
    queryFn: async (): Promise<NaverClaim | null> => {
      const { data, error } = await db.rpc("my_naver_claim");
      if (error?.code === "PGRST202") return null;
      if (error) throw new Error(error.message); // 「없음」으로 알면 승인 대기 화면이 이미 네이버로 낸 분에게 결제를 권한다 (2026-12-31)
      return (data as NaverClaim | null) ?? null;
    },
  });
}

export async function submitNaverClaim(f: NaverForm): Promise<NaverClaim> {
  const { data, error } = await db.rpc("naver_claim_submit", {
    p_booker_name: f.bookerName.trim(),
    p_booker_phone: digits(f.bookerPhone),
    p_product_id: f.productId,
    p_paid_on: f.paidOn,
    p_booking_no: f.bookingNo.trim() || null,
  });
  if (error) throw new Error(naverSubmitError(error.message));
  return data as NaverClaim;
}

export async function cancelNaverClaim(): Promise<void> {
  const { error } = await db.rpc("naver_claim_cancel");
  if (error) throw new Error("취소하지 못했어요. 잠시 뒤 다시 해 주세요.");
}

/** 데스크 목록 — 볼 수 없는 사람이면 null(카드를 안 보인다) */
export function useNaverClaimsAdmin(enabled: boolean) {
  return useQuery({
    queryKey: [...NAVER_KEY, "admin"],
    enabled,
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<NaverClaimAdmin[] | null> => {
      const { data, error } = await db.rpc("naver_claims_admin");
      if (error) return null;
      return (data as NaverClaimAdmin[]) ?? [];
    },
  });
}

const RESOLVE_ERR: Record<string, string> = {
  FORBIDDEN: "이 확인은 관리자 · 선릉 지점장만 할 수 있어요.",
  NOT_WAITING: "다른 분이 이미 처리했어요. 목록을 새로 볼게요.",
  BAD_PRODUCT: "고른 수강권을 찾지 못했어요.",
  BAD_DATE: "첫 운동일을 다시 골라 주세요(앞뒤 60일 안).",
};

function resolveError(msg: string): string {
  const k = Object.keys(RESOLVE_ERR).find((x) => msg.includes(x));
  return k ? RESOLVE_ERR[k] : "처리하지 못했어요. 잠시 뒤 다시 해 주세요.";
}

export async function resolveNaverClaim(args: {
  id: string;
  action: "match" | "reject";
  start?: string | null;
  productId?: string | null;
  reason?: string | null;
  brojDone?: boolean;
}): Promise<{ membership_end?: string | null }> {
  const { data, error } = await db.rpc("naver_claim_resolve", {
    p_id: args.id,
    p_action: args.action,
    p_start: args.start || null,
    p_product_id: args.productId || null,
    p_reason: args.reason?.trim() || null,
    p_broj_done: !!args.brojDone,
  });
  if (error) throw new Error(resolveError(error.message));
  return (data as { membership_end?: string | null }) ?? {};
}

export async function markNaverBrojDone(id: string): Promise<void> {
  const { error } = await db.rpc("naver_claim_broj_done", { p_id: id });
  if (error) throw new Error(resolveError(error.message));
}

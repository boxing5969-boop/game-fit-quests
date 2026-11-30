/**
 * 🎓 수험생 할인 — 서버 읽기 · 수험표 내기 (계산 · 글은 lib/examPromo)
 *   · 행사: promo_campaigns (방문자도 읽힌다 — 가입 화면)
 *   · 내 상태: my_promo_status(_key) — 결제 지킴(payment_orders 트리거)과 같은 함수로 센다
 *   · 수험표: 비공개 버킷 hold-docs 본인 폴더(lib/holdDocs — 부상 · 출장 서류와 같은 길) + membership_requests type 'exam'
 *     관장님이 확인 · 반려하면 사진은 관리자 홈이 바로 지운다(MembershipRequestsInbox).
 */
import { supabase } from "@/integrations/supabase/client";
import { removeHoldDoc, uploadHoldDoc } from "@/lib/holdDocs";
import { EXAM_PROOF_TYPE, type PromoCampaign, type PromoStatus } from "@/lib/examPromo";

// 생성 타입에 아직 없는 표 · 함수라 any 로 부른다 (다른 서비스와 같게)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

/** 켜 둔 할인 행사 (기간은 화면이 lib/examPromo 로 거른다) */
export async function fetchPromoCampaigns(): Promise<PromoCampaign[]> {
  const { data, error } = await db.from("promo_campaigns").select("*").eq("is_active", true);
  if (error) return []; // 표가 아직 없거나 막히면 행사 칸을 안 보인다(가격표는 그대로)
  return (data as PromoCampaign[]) || [];
}

/** 내 할인 상태 — 로그인한 회원만 */
export async function fetchMyPromoStatus(key: string): Promise<PromoStatus | null> {
  const { data, error } = await db.rpc("my_promo_status", { _key: key });
  if (error) throw new Error(error.message);
  return (data as PromoStatus | null) ?? null;
}

/**
 * 수험표 내기 — 이미 낸 수험표(확인 중 · 확인됨)가 이번 행사에 있으면 다시 올리지 않는다
 * (가입 화면에서 '결제'를 다시 누른 경우 · 두 번 누른 경우). 신청이 안 들어가면 올린 사진도 지운다.
 */
export async function submitExamProof(
  userId: string,
  file: File,
  opts: { campaign: Pick<PromoCampaign, "starts_at">; branch: string | null; memberName: string | null },
): Promise<void> {
  const { data: prev } = await db
    .from("membership_requests")
    .select("id")
    .eq("user_id", userId)
    .eq("type", EXAM_PROOF_TYPE)
    .neq("status", "rejected")
    .gte("created_at", opts.campaign.starts_at)
    .limit(1);
  if (Array.isArray(prev) && prev.length > 0) return;

  const path = await uploadHoldDoc(userId, file);
  const { error } = await db.from("membership_requests").insert({
    user_id: userId,
    branch_name: opts.branch,
    type: EXAM_PROOF_TYPE,
    doc_path: path,
    member_name: opts.memberName,
  });
  if (error) {
    void removeHoldDoc(path);
    // 확인 중인 수험표가 이미 있다(한 사람 한 장) — 그대로 쓰면 된다
    if ((error as { code?: string }).code === "23505") return;
    throw new Error(error.message || "수험표를 내지 못했어요");
  }
}

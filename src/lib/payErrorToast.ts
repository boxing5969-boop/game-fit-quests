/**
 * 결제 오류 알림 (2026-12-31) — 「결제 중인 할인 링크가 있어요」(PROMO_OPEN · 수험생 할인 · 진흥회 용품)면 그 링크를 여는 단추를 같이 보여 준다.
 *   예전엔 「그 링크로 결제하거나 내일 다시」라고만 해서, 결제 페이지를 닫은 회원은 그 링크를 찾을 수 없었다(행사 마지막 날이면 내일도 없다).
 *   같은 행사로 만든 것만 연다 — 다른 상품 링크를 열면 엉뚱한 금액을 결제하게 된다.
 */
import { toast } from "sonner";
import { openPayPage } from "@/lib/payPage";
import type { PayBillError } from "@/lib/payBillError";
import { fetchMyPromoLink } from "@/services/myPayHistoryService";

export async function toastPayError(userId: string | undefined, why: PayBillError, productId?: string): Promise<void> {
  const link = why.code === "PROMO_OPEN" && userId && productId ? await fetchMyPromoLink(userId, productId).catch(() => null) : null;
  toast.error(
    why.message,
    link
      ? {
          description: `${link.name} · ${link.amount.toLocaleString("ko-KR")}원`,
          duration: 15_000,
          action: { label: "그 링크 열기", onClick: () => void openPayPage(link.url, () => undefined) },
        }
      : undefined,
  );
}

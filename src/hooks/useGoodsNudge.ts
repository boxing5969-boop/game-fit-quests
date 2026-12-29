/**
 * 굿즈 사전예약 안내(홈 카드 · 팝업)가 함께 쓰는 자료 — 상품 정보 + 내 주문.
 *   판매가 닫혀 있으면 12시간 동안 다시 묻지 않고(휴대폰에 남겨 둠 — homeCache), 내 주문은 열려 있을 때만 읽는다.
 *   11/26 에 끝난 예약을 모든 회원이 열 때마다 두 번씩 묻던 것 (2026-12-29 · 문서 85). 내 주문(이름 · 전화)은 휴대폰에 남기지 않는다.
 */
import { useQuery } from "@tanstack/react-query";
import { GOODS_FLEECE_SLUG, type GoodsCampaign } from "@/lib/goodsPreorder";
import { getGoodsCampaign, getGoodsMyPage, type GoodsMyPage } from "@/services/goodsService";

const isOpen = (c: GoodsCampaign | undefined) => !!c?.ok && !!c.open;

export function useGoodsNudge(userId: string | null): { campaign: GoodsCampaign; mine: GoodsMyPage | null } | undefined {
  const { data: campaign } = useQuery({
    queryKey: ["goods-campaign", GOODS_FLEECE_SLUG],
    queryFn: () => getGoodsCampaign(GOODS_FLEECE_SLUG),
    enabled: !!userId,
    staleTime: (q) => (q.state.data?.ok && !q.state.data.open ? 12 * 60 : 10) * 60_000,
    retry: false,
  });
  const { data: mine } = useQuery({
    queryKey: ["goods-nudge", GOODS_FLEECE_SLUG, userId],
    queryFn: () => getGoodsMyPage(GOODS_FLEECE_SLUG),
    enabled: !!userId && isOpen(campaign),
    staleTime: 10 * 60_000,
    retry: false,
  });
  if (!campaign) return undefined;
  if (!isOpen(campaign)) return { campaign, mine: null };
  return mine ? { campaign, mine } : undefined;
}

/**
 * 🛍 153 마켓 — 공유 단추 줄 (링크 보내기 · 홍보 이미지)
 *   링크: 카톡 · 문자 공유 창(없으면 복사) · 홍보 이미지: 상품 카드 그림(휴대폰 공유 창 · PC 내려받기).
 *   상품이 없으면 마켓 전체 링크만. 누를 때마다 공유 숫자를 센다(logMarketShare).
 */
import { useState } from "react";
import { Image as ImageIcon, Share2 } from "lucide-react";
import { toast } from "sonner";

import type { MarketProduct } from "@/lib/market153";
import type { MarketPublicHome } from "@/lib/marketGuest";
import { shareMarketLink, sharePromoCard, type MarketShareResult } from "@/lib/marketShare";
import { logMarketShare } from "@/services/marketGuestService";
import { cn } from "@/lib/utils";

const DONE: Partial<Record<MarketShareResult, string>> = {
  copied: "링크를 복사했어요 · 카톡이나 문자에 붙여 넣어 주세요",
  downloaded: "홍보 이미지를 내려받았어요",
  failed: "공유하지 못했어요 · 잠시 뒤 다시 눌러 주세요",
};

export interface MarketShareRowProps {
  product: MarketProduct | null;
  home: Pick<MarketPublicHome, "today" | "staleDays">;
  inviteCode: string | null;
  className?: string;
}

const MarketShareRow = ({ product, home, inviteCode, className }: MarketShareRowProps) => {
  const [busy, setBusy] = useState<null | "link" | "card">(null);

  const run = async (kind: "link" | "card") => {
    if (busy) return;
    setBusy(kind);
    try {
      const r = kind === "card" && product ? await sharePromoCard(product, home, inviteCode) : await shareMarketLink(product, home, inviteCode);
      if (r !== "canceled" && r !== "failed") logMarketShare(product?.id ?? null);
      const msg = DONE[r];
      if (msg) (r === "failed" ? toast.error : toast.success)(msg);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={cn("flex gap-2", className)}>
      <button
        type="button"
        onClick={() => void run("link")}
        disabled={!!busy}
        className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-card text-label font-bold text-foreground active:scale-[0.98] disabled:opacity-60"
      >
        <Share2 className="h-4 w-4" aria-hidden />
        {busy === "link" ? "여는 중" : product ? "상품 공유" : "마켓 공유"}
      </button>
      {product && (
        <button
          type="button"
          onClick={() => void run("card")}
          disabled={!!busy}
          className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-card text-label font-bold text-foreground active:scale-[0.98] disabled:opacity-60"
        >
          <ImageIcon className="h-4 w-4" aria-hidden />
          {busy === "card" ? "만드는 중" : "홍보 이미지"}
        </button>
      )}
    </div>
  );
};

export default MarketShareRow;

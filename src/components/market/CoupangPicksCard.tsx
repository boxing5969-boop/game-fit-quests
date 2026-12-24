/**
 * 🛒 153 마켓 상품 목록 아래 「쿠팡에서 바로 사는 용품」 칸 (2026-12-24 대표님) — 상품 · 글 · 규칙은 data/coupangPicks.ts
 *   누르면 쿠팡(새 창). 153 주문 · 결제 · 마일리지와 섞지 않는다. 광고 표시는 맨 위에 늘 보인다.
 */
import { ArrowUpRight } from "lucide-react";

import { COUPANG_CHECKED_ON, COUPANG_COPY, COUPANG_PICKS, coupangPriceFresh } from "@/data/coupangPicks";
import { won } from "@/lib/market153";

const CoupangPicksCard = ({ today }: { today: string }) => {
  const fresh = coupangPriceFresh(today);
  const [, m, d] = COUPANG_CHECKED_ON.split("-").map(Number);
  return (
    <section aria-label="쿠팡 추천 용품" className="overflow-hidden rounded-2xl border border-border bg-card shadow-elev-1">
      <p className="bg-foreground px-4 py-2.5 text-label font-bold leading-snug text-background">{COUPANG_COPY.ad}</p>
      <div className="px-4 pt-4">
        <h2 className="text-body font-black leading-snug text-foreground">{COUPANG_COPY.title}</h2>
        <p className="mt-0.5 text-label leading-snug text-muted-foreground">{COUPANG_COPY.line}</p>
        {fresh && <p className="mt-0.5 text-micro text-muted-foreground">{`${m}월 ${d}일에 확인한 가격`}</p>}
      </div>
      <ul className="mt-2 divide-y divide-border px-4">
        {COUPANG_PICKS.map((p) => (
          <li key={p.id}>
            <a
              href={p.url}
              target="_blank"
              rel="sponsored noopener"
              aria-label={`${p.name} 쿠팡에서 보기(광고 · 새 창)`}
              className="flex items-center gap-3 py-3.5 active:opacity-70"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-micro font-bold text-muted-foreground">광고 · {p.kind}</span>
                <span className="mt-0.5 block text-label font-bold leading-snug text-foreground">{p.name}</span>
                <span className="mt-0.5 block text-micro leading-snug text-muted-foreground">{p.use}</span>
              </span>
              <span className="shrink-0 text-right">
                {fresh && <span className="block text-body font-black tabular-nums text-foreground">{won(p.price)}</span>}
                <span className="inline-flex items-center gap-0.5 text-micro font-bold text-muted-foreground">
                  쿠팡에서 보기 <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                </span>
              </span>
            </a>
          </li>
        ))}
      </ul>
      <p className="border-t border-border px-4 py-3 text-micro leading-relaxed text-muted-foreground">{COUPANG_COPY.note}</p>
    </section>
  );
};

export default CoupangPicksCard;

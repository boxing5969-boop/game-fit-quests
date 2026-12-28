// 앱 결제 → 153OS 매출 줄 만들기(순수 함수 · 시험 src/lib/appSaleLines.test.ts) — appSale.ts 가 쓴다
export type SaleItem = { kind?: string | null; product_name?: string | null; amount?: number | string | null };
export type SaleOrder = { id: string; product_name?: string | null; amount?: number | string | null; paid_at?: string | null };
export type SaleLine = { product: string; category: "수강권" | "물품"; amount: number };

const GOODS_RE = /운동복|락카|락커|글러브|붕대|풀세트|용품|물품|굿즈|티셔츠|가방|마우스피스|핸드랩|집업/;

/** 장바구니 항목 → 매출 줄. 항목이 없으면 주문 한 줄. PT · 수강권은 「수강권」, 나머지는 「물품」(브로제이 분류와 같다). */
export function saleLines(order: SaleOrder, items: SaleItem[]): SaleLine[] {
  const cat = (kind: string, name: string): "수강권" | "물품" => {
    if (kind === "membership" || kind === "pt") return "수강권";
    if (kind) return "물품";
    if (/개월/.test(name) && !/^(운동복|락카|락커)/.test(name)) return "수강권"; // 「3개월 (글러브 증정)」
    return GOODS_RE.test(name) ? "물품" : "수강권";
  };
  const src = items.length > 0
    ? items.map((i) => ({ kind: String(i.kind ?? ""), name: String(i.product_name ?? "").trim(), amount: Number(i.amount ?? 0) }))
    : [{ kind: "", name: String(order.product_name ?? "").trim(), amount: Number(order.amount ?? 0) }];
  return src
    .filter((x) => Number.isFinite(x.amount) && x.amount > 0)
    .map((x) => ({ product: x.name || "앱 결제", category: cat(x.kind, x.name), amount: Math.round(x.amount) }));
}

/** 결제 시각의 한국 날짜 */
export function saleDayKst(paidAt?: string | null, now: number = Date.now()): string {
  const t = paidAt ? Date.parse(paidAt) : NaN;
  return new Date((Number.isFinite(t) ? t : now) + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

/** 다시 해 볼 표시인가(성공 · 이미 · 건너뜀이 아니면 다시) */
export const saleNeedsRetry = (mark: unknown): boolean => {
  const m = String(mark ?? "");
  return !(m === "ok" || m === "already" || m.startsWith("skipped") || m === "no_lines");
};

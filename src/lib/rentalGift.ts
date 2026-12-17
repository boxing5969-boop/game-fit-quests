/**
 * 🎁 수강권에 딸린 운동복 · 락카 서비스 (2026-12-17)
 *   대표님 「5개월 등록한 사람들은 운동복결재 하려고하면 5개월 등록혜택서비스로 결제하지않으셔도 이용가능하다고 안내드리자」
 *   → 고름 「안내 + 결제 막기」 (12/08 · 12/11 주5회 5개월 결제 2건이 운동복 5개월을 서비스와 따로 또 결제했다).
 *
 *   · 규칙 · 내 서비스 기간은 DB rental_gift_info() 하나로 읽는다(규칙 정본 = rental_gift_rules · 지금 주5회 기간권 5개월 → 운동복 5개월).
 *   · 수강권 결제 창: 서비스가 딸린 수강권이면 그 줄(운동복)은 담지 않고 「N개월 등록 혜택」 안내만.
 *   · 렌탈 탭: 서비스 기간이 남아 있으면(시작 전 포함) 그 줄은 결제하지 않고 「…까지 결제 없이」 안내만.
 *   · 결제 금액 · 서버로 보내는 개월도 같은 함수(rentalsWithoutGift)로 0 — 화면과 결제가 어긋나지 않게.
 */
import { endText, type RentalKind } from "@/lib/cartPricing";

export type GiftRule = { product_id: string; kind: RentalKind; months: number };
export type GiftPeriod = { kind: RentalKind; months: number; start: string; end: string };
export type GiftInfo = { rules: GiftRule[]; mine: GiftPeriod[] };

export const EMPTY_GIFT_INFO: GiftInfo = { rules: [], mine: [] };

const KINDS: readonly RentalKind[] = ["sportswear", "locker"];
const isKind = (k: unknown): k is RentalKind => typeof k === "string" && (KINDS as readonly string[]).includes(k);
const isDay = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}/.test(d);

/** DB 응답 → 모양 검사(모르는 줄은 버린다) */
export function parseGiftInfo(raw: unknown): GiftInfo {
  if (!raw || typeof raw !== "object") return EMPTY_GIFT_INFO;
  const o = raw as { rules?: unknown; mine?: unknown };
  const rules: GiftRule[] = [];
  for (const r of Array.isArray(o.rules) ? o.rules : []) {
    const x = r as Record<string, unknown>;
    const months = Number(x?.months);
    if (typeof x?.product_id === "string" && isKind(x.kind) && months > 0) rules.push({ product_id: x.product_id, kind: x.kind, months });
  }
  const mine: GiftPeriod[] = [];
  for (const r of Array.isArray(o.mine) ? o.mine : []) {
    const x = r as Record<string, unknown>;
    const months = Number(x?.months);
    if (isKind(x?.kind) && isDay(x.start) && isDay(x.end) && months > 0) {
      mine.push({ kind: x.kind, months, start: x.start.slice(0, 10), end: x.end.slice(0, 10) });
    }
  }
  return { rules, mine };
}

/** 이 수강권 상품에 딸린 서비스 개월 — 예: { sportswear: 5 } */
export function giftsForProduct(info: GiftInfo, productId: string | null | undefined): Partial<Record<RentalKind, number>> {
  const out: Partial<Record<RentalKind, number>> = {};
  if (!productId) return out;
  for (const r of info.rules) if (r.product_id === productId) out[r.kind] = Math.max(out[r.kind] ?? 0, r.months);
  return out;
}

/** 오늘 이후까지 이어지는 내 서비스 기간(시작 전 포함) — 여러 개면 가장 늦게 끝나는 것 */
export function activeGift(info: GiftInfo, kind: RentalKind, today: string): GiftPeriod | null {
  let best: GiftPeriod | null = null;
  for (const g of info.mine) {
    if (g.kind !== kind || g.end < today) continue;
    if (!best || g.end > best.end) best = g;
  }
  return best;
}

/**
 * 결제할 개월에서 서비스 줄을 뺀다 — 수강권과 같이 살 때는 그 수강권에 딸린 서비스, 렌탈만 살 때는 지금 이어지는 서비스.
 * 화면 합계 · 결제선생으로 보내는 개월이 모두 이 값을 쓴다.
 */
export function rentalsWithoutGift(
  rentals: Record<RentalKind, number>,
  info: GiftInfo,
  opts: { membershipProductId?: string | null; today: string },
): Record<RentalKind, number> {
  const out = { ...rentals };
  const withMembership = giftsForProduct(info, opts.membershipProductId);
  for (const k of KINDS) {
    const gifted = opts.membershipProductId ? (withMembership[k] ?? 0) > 0 : !!activeGift(info, k, opts.today);
    if (gifted) out[k] = 0;
  }
  return out;
}

/** 수강권 결제 창 — 「운동복」 줄 대신 보일 글 */
export const giftAddonText = (months: number): string => `${months}개월 등록 혜택 · 결제 없이 ${months}개월 이용해요`;

/** 렌탈 탭 — 서비스 기간이 남아 있을 때 보일 글 */
export function giftActiveText(g: GiftPeriod, today: string): string {
  const until = endText(g.end, today);
  return g.start > today
    ? `${g.months}개월 등록 혜택 · ${endText(g.start, today)}부터 ${until}까지 결제 없이 이용해요`
    : `${g.months}개월 등록 혜택으로 ${until}까지 결제 없이 이용 중이에요`;
}

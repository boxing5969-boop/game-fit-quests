/**
 * 🎓 수험생 할인 — 계산 · 글 한 곳 (2026-11-30 대표님 「수험생들 수험표 업로드후 1개월은 10% 할인 3개월은 +1개월 할인
 *    + 글러브 붕대 무료증정 월 몇만원 대 총 얼마 할인 등을 자세히 표현해주고 마이복서 153에서 수험생들 결제할수있도록」)
 *
 *   · 행사 = DB promo_campaigns(기간 · 지점 · 증빙 종류) · 상품 = membership_products.promo(같은 행사 키) · gift_value(증정품 값)
 *   · 받을 수 있나 = DB _promo_block_reason — 화면은 my_promo_status 로 읽고, 결제 때는 payment_orders 트리거가 같은 함수로 다시 본다.
 *   · 숫자는 모두 상품 행에서 센다(값을 바꾸면 화면도 따라간다): 한 달 값 = 값 ÷ 개월 · 덜 내는 돈 = 정상가(1개월권 × 개월) − 값
 *     · 총 혜택 = 덜 내는 돈 + 증정품.
 */
import { membershipMonths } from "@/lib/cartPricing";

/** 증빙 종류 — membership_requests.type */
export const EXAM_PROOF_TYPE = "exam";

/** 증정품 내역 (화면 글 — 합계는 상품 행 gift_value) · 선릉역점 판매가(글러브 5만 원 · 붕대 1만 원) */
export const EXAM_GIFT_TEXT = "글러브 · 붕대";

export interface PromoCampaign {
  key: string;
  title: string;
  proof_type: string;
  branch_name: string | null;
  starts_at: string;
  ends_at: string;
  is_active: boolean;
}

export interface PromoProductLike {
  id: string;
  name: string;
  price: number;
  normal_price: number | null;
  duration_days: number;
  pass_type: string | null;
  branch_name?: string | null;
  is_active?: boolean;
  promo?: string | null;
  gift_value?: number | null;
}

/** 못 받는 까닭 (DB _promo_block_reason 과 같은 말) · null = 받을 수 있음 */
export type PromoBlock = null | "closed" | "branch" | "used" | "proof" | "rejected";

export interface PromoStatus {
  key: string;
  blocked: PromoBlock;
  claim_status: "pending" | "approved" | "rejected" | null;
  claim_at: string | null;
}

/** 지금 열려 있는 행사인가 (켜짐 · 기간 안) */
export function isCampaignOpen(c: PromoCampaign, now: Date = new Date()): boolean {
  if (!c.is_active) return false;
  const t = now.getTime();
  return t >= new Date(c.starts_at).getTime() && t <= new Date(c.ends_at).getTime();
}

/** 이 회원에게 보일 수험생 행사 하나 — 열려 있고 지점이 맞는 것(코치진은 지점이 달라도 미리 본다) */
export function pickExamCampaign(
  list: readonly PromoCampaign[],
  branch: string | null,
  opts: { isStaff?: boolean; now?: Date } = {},
): PromoCampaign | null {
  const now = opts.now ?? new Date();
  const open = list.filter((c) => c.proof_type === EXAM_PROOF_TYPE && isCampaignOpen(c, now));
  const mine = open.find((c) => !c.branch_name || c.branch_name === branch);
  if (mine) return mine;
  return opts.isStaff ? open[0] ?? null : null;
}

/** 「아니에요」를 누른 행사 — 이 기기에 기억해 그 행사 동안 다시 묻지 않는다 */
export const NOT_EXAM_KEY = "153promo:not-exam";

/** 행사 상품인가 — 일반 가격표 · 가입 화면에서는 빼고, 수험생 칸에서만 보인다 */
export const isPromoProduct = (p: { promo?: string | null }) => !!p.promo;

export interface PromoOption {
  product: PromoProductLike;
  /** plus = 개월을 더 주는 상품(3개월+1개월) · discount = 값을 깎는 상품(1개월 10%) */
  kind: "plus" | "discount";
  months: number;
  /** 한 달 값 (원, 반올림) */
  monthly: number;
  /** 1개월권으로 같은 기간 다닐 때 (= 정상가) */
  normal: number;
  /** 덜 내는 돈 = 정상가 − 값 */
  saving: number;
  /** 증정품 값 */
  gift: number;
  /** 총 혜택 = 덜 내는 돈 + 증정품 */
  benefit: number;
  /** 할인율(%) — 정상가 기준 */
  offPct: number;
  /** 같은 값의 일반 수강권 개월 (3개월+1개월이면 3) — 없으면 null */
  baseMonths: number | null;
}

/** 한 횟수(주5회 · 주3회)의 수험생 상품 → 보여 줄 줄. 개월이 긴 것(혜택 큰 것)부터 */
export function examOptions(
  promoProducts: readonly PromoProductLike[],
  regularProducts: readonly PromoProductLike[],
  passType: string,
): PromoOption[] {
  return promoProducts
    .filter((p) => p.pass_type === passType && p.is_active !== false)
    .map((p): PromoOption => {
      const months = membershipMonths(p.duration_days);
      const normal = Math.max(p.normal_price ?? 0, p.price);
      const saving = Math.max(0, normal - p.price);
      const gift = Math.max(0, p.gift_value ?? 0);
      const base = regularProducts.find(
        (r) => !r.promo && r.pass_type === passType && r.price === p.price && membershipMonths(r.duration_days) < months,
      );
      return {
        product: p,
        kind: months > 1 && base ? "plus" : months > 1 && gift > 0 ? "plus" : "discount",
        months,
        monthly: Math.round(p.price / months),
        normal,
        saving,
        gift,
        benefit: saving + gift,
        offPct: normal > 0 ? Math.round((saving / normal) * 100) : 0,
        baseMonths: base ? membershipMonths(base.duration_days) : null,
      };
    })
    .sort((a, b) => b.months - a.months || b.benefit - a.benefit);
}

/** 상품이 「몇 개월 + 몇 개월」인지 — 이름 「3개월+1개월」 또는 같은 값 일반권으로 */
export function plusLabel(o: Pick<PromoOption, "months" | "baseMonths">): string {
  if (o.baseMonths && o.baseMonths < o.months) return `${o.baseMonths}개월 + ${o.months - o.baseMonths}개월 더`;
  return `${o.months}개월`;
}

/** 돈을 말하듯이 — 540000 → 「54만 원」 · 135000 → 「13만 5천 원」 · 22000 → 「2만 2천 원」 · 2500 → 「2,500원」 */
export function manwon(n: number): string {
  const v = Math.max(0, Math.round(n));
  const man = Math.floor(v / 10000);
  const rest = v % 10000;
  if (man === 0) return rest % 1000 === 0 && rest > 0 ? `${rest / 1000}천 원` : `${rest.toLocaleString("ko-KR")}원`;
  if (rest === 0) return `${man.toLocaleString("ko-KR")}만 원`;
  if (rest % 1000 === 0) return `${man.toLocaleString("ko-KR")}만 ${rest / 1000}천 원`;
  return `${man.toLocaleString("ko-KR")}만 ${rest.toLocaleString("ko-KR")}원`;
}

/** 「12월 31일까지」 — 한국 날짜 */
export function campaignEndText(c: Pick<PromoCampaign, "ends_at">): string {
  const d = new Date(new Date(c.ends_at).getTime() + 9 * 3600 * 1000);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일까지`;
}

/** 못 받는 까닭 → 회원에게 보일 한 줄 (null 이면 받을 수 있음) */
export function blockText(b: PromoBlock, c: Pick<PromoCampaign, "branch_name">): string | null {
  switch (b) {
    case null:
      return null;
    case "closed":
      return "수험생 할인 기간이 끝났어요";
    case "branch":
      return `${(c.branch_name ?? "").replace("153복싱짐 ", "") || "행사 지점"} 회원만 받을 수 있어요`;
    case "used":
      return "수험생 할인을 받으셨어요";
    case "rejected":
      return "수험표를 확인하지 못했어요. 이름이 보이게 다시 올려 주세요";
    case "proof":
    default:
      return "수험표 사진을 올리면 이 가격으로 바로 결제돼요";
  }
}

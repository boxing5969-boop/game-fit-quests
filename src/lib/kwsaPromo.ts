/**
 * 생활건강체육진흥회 × 153복싱짐(선릉역점) — 진흥회 3개월 회원 전용 MOU 용품 (2026-12-07 대표님)
 *
 *   · 진흥회 회원은 수강료(3개월 · 50% 할인)를 이미 내고 온다 → 앱에서는 수강권을 결제하지 않는다.
 *     브로제이에 먼저 등록(3개월 12/23~3/22) → 153OS · 앱 동기화 → 전용 링크로 「기존 회원」 가입(결제 · 승인 없음).
 *   · 글러브 · 붕대 · 운동화는 꼭 필요하고(가진 게 있으면 가져와도 됨), 체육관 용품은 MOU 기념가로 판다.
 *     대표님 결정: 글러브+붕대 세트 정가 6만 → 5만(약 17%) · 운동복 3개월 3만 · 개인 락카 3개월 3만 · 둘 다 6만
 *     · 풀세트 정가 합계 12만(6만 + 3만 + 3만) → 10만(2만 원 · 약 17%) — 「따로 사면 12만」(대표님 12/07 18:46).
 *   · MOU 가격은 진흥회 명단(DB promo_roster)에 있는 번호만 — 진흥회 문자 「제가 보내드리는 명단에 있는 분들만 받으셔야 합니다」.
 *     서버(payment_orders 트리거 → _promo_block_reason 의 roster 갈래)가 결제 때 다시 본다. 한 사람 한 번(payssam-create-bill).
 *   · 숫자는 상품 행(price · normal_price)에서 센다 — 값을 바꾸면 화면도 따라간다.
 */

/** 행사 키 — DB promo_campaigns.key · membership_products.promo */
export const KWSA_KEY = "kwsa_2026";
/** 전용 링크 표시 — /signup?partner=kwsa · 안내 페이지 /kwsa */
export const KWSA_PARTNER = "kwsa";
export const KWSA_BRANCH = "153복싱짐 선릉역점";
export const KWSA_TITLE = "생활건강체육진흥회 × 153복싱짐";
export const KWSA_START_TEXT = "12월 23일(수)";
export const KWSA_PERIOD_TEXT = "12월 23일(수) ~ 3월 22일(월)";
export const KWSA_DESK_PHONE = "0507-1468-5969";

/** MOU 상품 — 마이그레이션 20261207… 에서 이 번호로 넣었다(트리거가 운동복 · 락카 기간을 이 번호로 안다) */
export const KWSA_PRODUCT_IDS = {
  full: "15310000-0000-4000-a000-000000000005",
  glove: "15310000-0000-4000-a000-000000000001",
  wearLocker: "15310000-0000-4000-a000-000000000004",
  wear: "15310000-0000-4000-a000-000000000002",
  locker: "15310000-0000-4000-a000-000000000003",
} as const;
export type KwsaKey = keyof typeof KWSA_PRODUCT_IDS;

/** 꼭 챙길 것 — 운동화는 실내 전용이면 된다 · 글러브 · 붕대는 가진 게 있으면 가져와도 된다 */
export const KWSA_REQUIRED: readonly { item: string; note: string }[] = [
  { item: "실내 운동화", note: "운동하는 3개월 동안 실내에서만 신을 깨끗한 운동화면 돼요" },
  { item: "글러브", note: "가지고 있는 글러브가 있으면 가져오세요" },
  { item: "붕대(핸드랩)", note: "가지고 있는 붕대가 있으면 가져오세요" },
];

/** 운동복 · 락카 설명 — 안내 페이지와 같은 말 */
export const KWSA_WEAR_TEXT = "운동복 · 양말 · 수건을 매일 전문 업체가 살균 · 소독 · 세탁해서 준비해 둬요. 빈손으로 와서 갈아입고, 운동이 끝나면 벗어 두고 가면 돼요.";
export const KWSA_LOCKER_TEXT = "운동화와 글러브를 두고 다니는, 나만 쓰는 개인 락카예요. 3개월 동안 내 자리로 써요.";

export interface KwsaProductLike {
  id: string;
  name: string;
  price: number;
  normal_price: number | null;
  is_active?: boolean;
  promo?: string | null;
}

export interface KwsaOption {
  key: KwsaKey;
  id: string;
  title: string;
  /** 무엇이 들었나 (한 줄) */
  sub: string;
  price: number;
  /** 정가 — 할인이 없으면 price 와 같다 */
  normal: number;
  /** 덜 내는 돈 */
  off: number;
  /** 할인율(소수 첫째 자리 · 16.7) — 할인이 없으면 0 */
  pct: number;
  best?: boolean;
}

const COPY: Record<KwsaKey, { title: string; sub: string; best?: boolean }> = {
  full: { title: "풀세트", sub: "글러브 · 붕대 + 운동복 3개월 + 개인 락카 3개월", best: true },
  glove: { title: "12온스 글러브 + 붕대 세트", sub: "MOU 기념 할인 · 내 것으로 가져가요" },
  wearLocker: { title: "운동복 + 개인 락카 3개월", sub: "운동복 · 양말 · 수건 + 나만 쓰는 락카" },
  wear: { title: "운동복 3개월", sub: "운동복 · 양말 · 수건 · 매일 살균 세탁" },
  locker: { title: "개인 락카 3개월", sub: "운동화 · 글러브 보관" },
};

/** 할인율 — 소수 첫째 자리(16.7) · 정가가 없거나 할인이 없으면 0 */
export function discountPct(normal: number | null | undefined, price: number): number {
  const n = Number(normal || 0);
  if (!(n > 0) || !(price >= 0) || price >= n) return 0;
  return Math.round(((n - price) / n) * 1000) / 10;
}

/** 화면 글 — 「약 17% 할인」 (반올림이라 '약'을 붙인다) · 할인이 없으면 빈 글 */
export function pctLabel(normal: number | null | undefined, price: number): string {
  const p = discountPct(normal, price);
  if (p <= 0) return "";
  return Number.isInteger(p) ? `${p}% 할인` : `약 ${Math.round(p)}% 할인`;
}

/** 상품 행 → 화면 줄 (풀세트 → 글러브 → 운동복+락카 → 운동복 → 락카) · 꺼졌거나 없는 상품은 뺀다 */
export function kwsaOptions(products: readonly KwsaProductLike[]): KwsaOption[] {
  const out: KwsaOption[] = [];
  for (const key of Object.keys(KWSA_PRODUCT_IDS) as KwsaKey[]) {
    const p = products.find((x) => x.id === KWSA_PRODUCT_IDS[key]);
    if (!p || p.is_active === false || p.promo !== KWSA_KEY) continue;
    const price = Number(p.price);
    const normal = Math.max(price, Number(p.normal_price ?? price));
    out.push({
      key,
      id: p.id,
      title: COPY[key].title,
      sub: COPY[key].sub,
      price,
      normal,
      off: normal - price,
      pct: discountPct(normal, price),
      best: COPY[key].best,
    });
  }
  return out;
}

/** 전용 링크로 왔나 — ?partner=kwsa */
export function isKwsaPartner(search: string): boolean {
  try {
    return new URLSearchParams(search).get("partner") === KWSA_PARTNER;
  } catch {
    return false;
  }
}

/** 결제 링크를 못 만든 까닭(payssam-create-bill code) → 진흥회 회원에게 보일 말 */
export function kwsaPayError(code: string | null | undefined, fallback?: string): string {
  switch (code) {
    case "PROMO_USED":
      return "MOU 용품은 한 번 결제하셨어요. 더 필요하면 데스크에 말씀해 주세요.";
    case "PROMO_OPEN":
      return "아까 만든 결제 링크가 있어요. 그 링크로 결제하거나 내일 다시 골라 주세요.";
    case "PROMO_PROOF":
      return `진흥회 명단에서 번호를 찾지 못했어요. 데스크(${KWSA_DESK_PHONE})에 문의해 주세요.`;
    case "PROMO_CLOSED":
      return "MOU 할인 기간이 끝났어요.";
    case "PROMO_BRANCH":
      return "선릉역점 회원만 MOU 가격으로 살 수 있어요.";
    default:
      return fallback || "결제 링크를 만들지 못했어요. 잠시 뒤 다시 해 주세요.";
  }
}

/** 가입 화면 — 진흥회 링크로 왔는데 체육관 등록이 아직 안 보일 때 */
export const KWSA_NOT_FOUND_TEXT = `진흥회 명단 등록이 아직 안 보여요. 진흥회에 신청한 이름 · 휴대폰 번호와 같은지 확인해 주세요. 같은데도 안 되면 ${KWSA_DESK_PHONE}로 연락 주세요.`;

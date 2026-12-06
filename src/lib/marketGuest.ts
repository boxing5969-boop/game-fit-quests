/**
 * 🛍 153 마켓 2단계 — 비회원 쇼핑 · 공유 · 택배 (2026-12-07 대표님 「153마켓은 회원가입없이 쇼핑가능하게 하자 그리고 153마켓 다른 사람에게
 *   공유가능하게해줘 상품마다 홍보를통해 전국민에게판매하자」 · 같은 날 고른 것: 비회원 일반가 따로(인터넷 최저가 −5%) · 택배 + 지점 수령 ·
 *   결제선생 카톡 결제 링크 · 만들고 확인 뒤 켜기)
 *
 *   화면 없는 계산 · 글 한 곳 — 서버: supabase/migrations/20261207002504_market_public.sql · Edge supabase/functions/market-guest
 *   읽고 쓰기: src/services/marketGuestService.ts · 예시: src/lib/marketSample.ts(비회원 예시)
 *
 *   흐름(비회원): 상품 보기 → 장바구니 → 주문서(받는 방법 · 휴대폰 인증 · 동의) → 운영진 확인 → 카톡 결제 링크 → 결제 → 발주 → 택배 / 지점에서 받기.
 *   가격: 일반가 = 인터넷 최저가(없으면 공식몰 판매가) −5% · 100원 올림 · 회원가 아래로는 안 내림(서버 _market_guest_price 와 같은 식).
 *   「최저가보다 저렴」 표시는 회원 화면과 같은 근거 규칙(compareOf)을 일반가로 다시 계산한다.
 */
import {
  compareOf,
  isFreshDay,
  normalizeProduct,
  priceFromLowest,
  todayKst,
  won,
  type MarketProduct,
  type MarketSeller,
  type PriceCompare,
} from "@/lib/market153";

// ── 타입 ────────────────────────────────────────────────────

export interface MarketPublicHome {
  on: boolean;
  /** 스위치가 꺼져 있는데 대표님 · 관리자가 미리 보는 중 — 주문은 못 한다 */
  preview: boolean;
  branch: string | null;
  today: string;
  staleDays: number;
  offPct: number;
  shipFee: number;
  freeShipOver: number;
  pickup: string[];
  seller: MarketSeller | null;
  /** 공유 링크(/m/…)로 연 상품 */
  view: string | null;
  /** price = 일반가 · memberPrice = 153 회원가 · shipOk = 택배로 보낼 수 있는가 */
  products: MarketProduct[];
}

export type GuestOrderStatus = "applied" | "billed" | "paid" | "ordered" | "arrived" | "shipped" | "delivered" | "canceled";
export type GuestMethod = "ship" | "pickup";

export interface GuestOrderItem {
  productId: string | null;
  name: string;
  option: string | null;
  qty: number;
  unitPrice: number;
  amount: number;
  image: string | null;
}

export interface GuestOrder {
  id: string;
  orderNo: string;
  items: GuestOrderItem[];
  goodsAmount: number;
  shipFee: number;
  amount: number;
  method: GuestMethod;
  pickupBranch: string | null;
  shipAddr: string | null;
  status: GuestOrderStatus;
  note: string | null;
  /** 결제 기다림일 때만 — 결제선생 결제 페이지 */
  payUrl: string | null;
  createdAt: string;
  billedAt: string | null;
  paidAt: string | null;
  orderedAt: string | null;
  arrivedAt: string | null;
  shippedAt: string | null;
  shipCompany: string | null;
  shipTrack: string | null;
  deliveredAt: string | null;
  canceledAt: string | null;
  cancelReason: string | null;
  buyerName: string;
  /** 손님 화면은 가운데를 가린 번호 · 운영진은 전체 */
  buyerPhone: string;
  // ── 운영진에게만 온다 ──
  branch?: string;
  shipZip?: string | null;
  shipAddr1?: string | null;
  shipAddr2?: string | null;
  shipMemo?: string | null;
  staffMemo?: string | null;
  billCount?: number;
  hasBill?: boolean;
  paidAmount?: number | null;
  /** link = 카톡 결제 · staff = 운영진이 결제 확인 */
  paidVia?: "link" | "staff" | null;
  /** 공유 링크를 보낸 회원 */
  refName?: string | null;
}

export interface GuestConf {
  on: boolean;
  branch: string | null;
  offPct: number;
  shipFee: number;
  freeShipOver: number;
  pickup: string[];
  supplierOk: boolean;
  mailOrderExempt: boolean;
  sellerOk: boolean;
  mailOrderOk: boolean;
  mailOrderNo: string | null;
  ready: boolean;
}

export interface ShareStat {
  productId: string | null;
  share: number;
  open: number;
  orders: number;
}

export interface GuestBoard {
  available: boolean;
  boss: boolean;
  scope: "all" | "branch";
  branch: string | null;
  conf: GuestConf;
  today: string;
  orders: GuestOrder[];
  stats: ShareStat[];
}

// ── 서버 값 읽기 ────────────────────────────────────────────

type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const strList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim()) : [];
const list = <T>(v: unknown, f: (x: unknown) => T | null): T[] => (Array.isArray(v) ? v.map(f).filter((x): x is T => x !== null) : []);

const normalizeSeller = (raw: unknown): MarketSeller | null => {
  if (!isObj(raw)) return null;
  const s: MarketSeller = {
    name: str(raw.name),
    owner: str(raw.owner),
    bizNo: str(raw.biz_no),
    address: str(raw.address),
    tel: str(raw.tel),
    mailOrderNo: str(raw.mail_order_no),
  };
  return Object.values(s).some(Boolean) ? s : null;
};

export const MARKET_PUBLIC_OFF: MarketPublicHome = {
  on: false,
  preview: false,
  branch: null,
  today: "",
  staleDays: 14,
  offPct: 5,
  shipFee: 3_000,
  freeShipOver: 100_000,
  pickup: [],
  seller: null,
  view: null,
  products: [],
};

export function normalizePublicHome(raw: unknown): MarketPublicHome {
  if (!isObj(raw) || raw.on !== true) return { ...MARKET_PUBLIC_OFF, today: todayKst() };
  return {
    on: true,
    preview: raw.preview === true,
    branch: str(raw.branch),
    today: typeof raw.today === "string" && DAY_RE.test(raw.today) ? raw.today : todayKst(),
    staleDays: Math.max(1, Math.round(num(raw.stale_days) ?? 14)),
    offPct: Math.min(15, Math.max(0, num(raw.off_pct) ?? 5)),
    shipFee: Math.max(0, Math.round(num(raw.ship_fee) ?? 3_000)),
    freeShipOver: Math.max(0, Math.round(num(raw.free_ship_over) ?? 100_000)),
    pickup: strList(raw.pickup),
    seller: normalizeSeller(raw.seller),
    view: str(raw.view),
    products: list(raw.products, normalizeProduct),
  };
}

const GUEST_STATUSES = new Set<string>(["applied", "billed", "paid", "ordered", "arrived", "shipped", "delivered", "canceled"]);

export function normalizeGuestOrder(raw: unknown): GuestOrder | null {
  if (!isObj(raw)) return null;
  const id = str(raw.id);
  const status = typeof raw.status === "string" && GUEST_STATUSES.has(raw.status) ? (raw.status as GuestOrderStatus) : null;
  if (!id || !status) return null;
  const items = list(raw.items, (it): GuestOrderItem | null => {
    if (!isObj(it)) return null;
    const name = str(it.name);
    if (!name) return null;
    const qty = Math.max(1, Math.round(num(it.qty) ?? 1));
    const unit = num(it.unit_price) ?? 0;
    const image = str(it.image);
    return {
      productId: str(it.product_id),
      name,
      option: str(it.option),
      qty,
      unitPrice: unit,
      amount: num(it.amount) ?? unit * qty,
      image: image && /^\/market\/[a-z0-9/_-]+\.(webp|jpg|png)$/.test(image) ? image : null,
    };
  });
  if (items.length === 0) return null;
  const payUrl = str(raw.pay_url);
  const o: GuestOrder = {
    id,
    orderNo: str(raw.order_no) ?? "",
    items,
    goodsAmount: num(raw.goods_amount) ?? items.reduce((s, it) => s + it.amount, 0),
    shipFee: Math.max(0, num(raw.ship_fee) ?? 0),
    amount: num(raw.amount) ?? 0,
    method: raw.method === "pickup" ? "pickup" : "ship",
    pickupBranch: str(raw.pickup_branch),
    shipAddr: str(raw.ship_addr),
    status,
    note: str(raw.note),
    payUrl: payUrl && /^https:\/\//.test(payUrl) ? payUrl : null,
    createdAt: str(raw.created_at) ?? "",
    billedAt: str(raw.billed_at),
    paidAt: str(raw.paid_at),
    orderedAt: str(raw.ordered_at),
    arrivedAt: str(raw.arrived_at),
    shippedAt: str(raw.shipped_at),
    shipCompany: str(raw.ship_company),
    shipTrack: str(raw.ship_track),
    deliveredAt: str(raw.delivered_at),
    canceledAt: str(raw.canceled_at),
    cancelReason: str(raw.cancel_reason),
    buyerName: str(raw.buyer_name) ?? "손님",
    buyerPhone: str(raw.buyer_phone) ?? "",
  };
  if ("branch" in raw) {
    o.branch = str(raw.branch) ?? "";
    o.shipZip = str(raw.ship_zip);
    o.shipAddr1 = str(raw.ship_addr1);
    o.shipAddr2 = str(raw.ship_addr2);
    o.shipMemo = str(raw.ship_memo);
    o.staffMemo = str(raw.staff_memo);
    o.billCount = Math.max(0, Math.round(num(raw.bill_count) ?? 0));
    o.hasBill = raw.has_bill === true;
    o.paidAmount = num(raw.paid_amount);
    o.paidVia = raw.paid_via === "link" ? "link" : raw.paid_via === "staff" ? "staff" : null;
    o.refName = str(raw.ref_name);
  }
  return o;
}

const GUEST_CONF_OFF: GuestConf = {
  on: false,
  branch: null,
  offPct: 5,
  shipFee: 3_000,
  freeShipOver: 100_000,
  pickup: [],
  supplierOk: false,
  mailOrderExempt: false,
  sellerOk: false,
  mailOrderOk: false,
  mailOrderNo: null,
  ready: false,
};

export const GUEST_BOARD_OFF: GuestBoard = {
  available: false,
  boss: false,
  scope: "branch",
  branch: null,
  conf: GUEST_CONF_OFF,
  today: "",
  orders: [],
  stats: [],
};

export function normalizeGuestBoard(raw: unknown): GuestBoard {
  if (!isObj(raw) || raw.available !== true) return { ...GUEST_BOARD_OFF, today: todayKst() };
  const c = isObj(raw.conf) ? raw.conf : {};
  return {
    available: true,
    boss: raw.boss === true,
    scope: raw.scope === "all" ? "all" : "branch",
    branch: str(raw.branch),
    conf: {
      on: c.on === true,
      branch: str(c.branch),
      offPct: Math.min(15, Math.max(0, num(c.off_pct) ?? 5)),
      shipFee: Math.max(0, Math.round(num(c.ship_fee) ?? 3_000)),
      freeShipOver: Math.max(0, Math.round(num(c.free_ship_over) ?? 100_000)),
      pickup: strList(c.pickup),
      supplierOk: c.supplier_ok === true,
      mailOrderExempt: c.mail_order_exempt === true,
      sellerOk: c.seller_ok === true,
      mailOrderOk: c.mail_order_ok === true,
      mailOrderNo: str(c.mail_order_no),
      ready: c.ready === true,
    },
    today: typeof raw.today === "string" && DAY_RE.test(raw.today) ? raw.today : todayKst(),
    orders: list(raw.orders, normalizeGuestOrder),
    stats: list(raw.stats, (s): ShareStat | null =>
      isObj(s)
        ? {
            productId: str(s.product_id),
            share: Math.max(0, Math.round(num(s.share) ?? 0)),
            open: Math.max(0, Math.round(num(s.open) ?? 0)),
            orders: Math.max(0, Math.round(num(s.orders) ?? 0)),
          }
        : null,
    ),
  };
}

// ── 가격 ────────────────────────────────────────────────────

/** 비회원 일반가 할인 % (2026-12-07 대표님 「일반가 따로」 — 회원은 지금처럼 −15%) */
export const GUEST_OFF_PCT = 5;

/** 일반가 — 서버 _market_guest_price 와 같은 식(예시 화면 · 시험용). 화면에서는 서버가 보낸 price 를 쓴다 */
export function guestPriceOf(
  p: Pick<MarketProduct, "price" | "comparePrice" | "listPrice">,
  offPct: number = GUEST_OFF_PCT,
): number {
  const base = p.comparePrice ?? p.listPrice;
  if (base == null) return p.price;
  return Math.max(p.price, priceFromLowest(base, Math.min(15, Math.max(0, offPct))));
}

/** 비회원 화면의 가격 비교 — 일반가(product.price)로 회원 화면과 같은 근거 규칙 */
export const guestCompareOf = (p: MarketProduct, home: Pick<MarketPublicHome, "today" | "staleDays">): PriceCompare | null =>
  compareOf(p, home.today, home.staleDays);

/** 153 회원가가 일반가보다 싸면 그 차이 — 「153복싱짐 회원은 n원」 */
export const memberSaving = (p: Pick<MarketProduct, "price" | "memberPrice">): number =>
  p.memberPrice != null && p.memberPrice < p.price ? p.price - p.memberPrice : 0;

// ── 장바구니 (이 기기에만 · 로그인 없이) ──────────────────────

export interface CartLine {
  productId: string;
  option: string | null;
  qty: number;
}

export const CART_KEY = "153market:cart:v1";
export const CART_MAX_LINES = 10;

const cartKeyOf = (l: Pick<CartLine, "productId" | "option">) => `${l.productId}|${l.option ?? ""}`;

export function parseCart(raw: string | null | undefined): CartLine[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    const seen = new Set<string>();
    const out: CartLine[] = [];
    for (const x of v) {
      if (!isObj(x)) continue;
      const productId = str(x.productId);
      const qty = Math.round(num(x.qty) ?? 0);
      if (!productId || qty < 1) continue;
      const line = { productId, option: str(x.option), qty: Math.min(20, qty) };
      const k = cartKeyOf(line);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(line);
      if (out.length >= CART_MAX_LINES) break;
    }
    return out;
  } catch {
    return [];
  }
}

/** 같은 상품 · 같은 옵션이면 수량을 더한다(상품의 한 번에 살 수 있는 수까지) */
export function addToCart(cart: readonly CartLine[], line: CartLine, maxQty: number): { cart: CartLine[]; error: string | null } {
  const k = cartKeyOf(line);
  const i = cart.findIndex((l) => cartKeyOf(l) === k);
  if (i >= 0) {
    const next = [...cart];
    const qty = Math.min(maxQty, next[i].qty + line.qty);
    next[i] = { ...next[i], qty };
    return { cart: next, error: next[i].qty === cart[i].qty ? `한 번에 ${maxQty}개까지 담을 수 있어요` : null };
  }
  if (cart.length >= CART_MAX_LINES) return { cart: [...cart], error: `장바구니에는 ${CART_MAX_LINES}가지까지 담을 수 있어요` };
  return { cart: [...cart, { ...line, qty: Math.min(maxQty, Math.max(1, line.qty)) }], error: null };
}

export const removeFromCart = (cart: readonly CartLine[], line: Pick<CartLine, "productId" | "option">): CartLine[] =>
  cart.filter((l) => cartKeyOf(l) !== cartKeyOf(line));

export const setCartQty = (cart: readonly CartLine[], line: Pick<CartLine, "productId" | "option">, qty: number, maxQty: number): CartLine[] =>
  cart.map((l) => (cartKeyOf(l) === cartKeyOf(line) ? { ...l, qty: Math.min(maxQty, Math.max(1, Math.round(qty))) } : l));

export interface CartRow {
  line: CartLine;
  product: MarketProduct | null;
  unitPrice: number;
  amount: number;
  /** 지금 주문할 수 없는 까닭 — 없으면 null */
  problem: string | null;
}

export function cartRows(cart: readonly CartLine[], products: readonly MarketProduct[]): CartRow[] {
  return cart.map((line) => {
    const product = products.find((p) => p.id === line.productId) ?? null;
    if (!product) return { line, product: null, unitPrice: 0, amount: 0, problem: "지금은 팔지 않는 상품이에요" };
    const unitPrice = product.price;
    let problem: string | null = null;
    if (product.soldOut) problem = "지금은 품절이에요";
    else if (product.options.length > 0 && (!line.option || !product.options.includes(line.option))) problem = "옵션을 다시 골라 주세요";
    else if (product.options.length === 0 && line.option) problem = "옵션을 다시 골라 주세요";
    else if (line.qty > product.maxQty) problem = `한 번에 ${product.maxQty}개까지예요`;
    return { line, product, unitPrice, amount: unitPrice * line.qty, problem };
  });
}

export const cartCount = (cart: readonly CartLine[]): number => cart.reduce((s, l) => s + l.qty, 0);

/** 택배비 — 상품 금액이 무료 기준 이상이면 0 · 지점에서 받으면 0 */
export const shipFeeOf = (goods: number, method: GuestMethod, home: Pick<MarketPublicHome, "shipFee" | "freeShipOver">): number =>
  method === "ship" && goods > 0 && goods < home.freeShipOver ? home.shipFee : 0;

export function cartTotals(
  rows: readonly CartRow[],
  method: GuestMethod,
  home: Pick<MarketPublicHome, "shipFee" | "freeShipOver">,
): { goods: number; shipFee: number; total: number; freeLeft: number } {
  const goods = rows.reduce((s, r) => s + (r.problem ? 0 : r.amount), 0);
  const shipFee = shipFeeOf(goods, method, home);
  return { goods, shipFee, total: goods + shipFee, freeLeft: method === "ship" && shipFee > 0 ? home.freeShipOver - goods : 0 };
}

/** 택배로 못 보내는 상품(큰 기구) */
export const shipBlocked = (rows: readonly CartRow[]): CartRow[] => rows.filter((r) => r.product && r.product.shipOk === false);

// ── 주문서 검사 — 서버(_market_guest_order_create)와 같은 말 ──────────

export const AGREE_VERSION = "mg1";
export const GUEST_NOTE_MAX = 100;

export interface CheckoutForm {
  name: string;
  phone: string;
  code: string;
  method: GuestMethod;
  pickup: string;
  zip: string;
  addr1: string;
  addr2: string;
  shipMemo: string;
  note: string;
  agreePrivacy: boolean;
  agreeTerms: boolean;
}

export const emptyCheckout = (pickup: string | null): CheckoutForm => ({
  name: "",
  phone: "",
  code: "",
  method: "ship",
  pickup: pickup ?? "",
  zip: "",
  addr1: "",
  addr2: "",
  shipMemo: "",
  note: "",
  agreePrivacy: false,
  agreeTerms: false,
});

export const digitsOf = (s: string): string => (s ?? "").replace(/[^0-9]/g, "");
export const isMobilePhone = (s: string): boolean => /^01[016789]\d{7,8}$/.test(digitsOf(s));

/** 010-1234-5678 */
export const phoneLabel = (s: string): string => {
  const d = digitsOf(s);
  if (d.length === 11) return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  return d;
};

const clean = (s: string): string => (s ?? "").replace(/\s+/g, " ").trim();

/** 주문 넣기 전 검사(인증번호 칸 빼고) — 막을 까닭이 없으면 null */
export function checkoutError(f: CheckoutForm, rows: readonly CartRow[], home: Pick<MarketPublicHome, "pickup">): string | null {
  if (rows.length === 0) return "장바구니가 비어 있어요";
  const bad = rows.find((r) => r.problem);
  if (bad) return `${bad.product?.name ?? "상품"}: ${bad.problem}`;
  const name = clean(f.name);
  if (!name || name.length > 30) return "주문하시는 분 이름을 30자 안으로 넣어 주세요";
  if (!isMobilePhone(f.phone)) return "휴대폰 번호를 다시 확인해 주세요";
  if (f.method === "pickup") {
    if (!f.pickup || !home.pickup.includes(f.pickup)) return "받으실 지점을 골라 주세요";
  } else {
    const blocked = shipBlocked(rows);
    if (blocked.length > 0) return `${blocked[0].product?.name ?? "큰 기구"}: 큰 기구라 지점에서만 받을 수 있어요`;
    const a1 = clean(f.addr1);
    if (a1.length < 5 || a1.length > 120) return "받으실 주소를 넣어 주세요";
    const zip = digitsOf(f.zip);
    if (zip && zip.length !== 5) return "우편번호는 숫자 5자리예요";
    if (clean(f.addr2).length > 80) return "상세 주소는 80자까지 쓸 수 있어요";
    if (clean(f.shipMemo).length > 60) return "배송 메모는 60자까지 쓸 수 있어요";
  }
  if (clean(f.note).length > GUEST_NOTE_MAX) return "전할 말은 100자까지 쓸 수 있어요";
  if (!f.agreePrivacy || !f.agreeTerms) return "개인정보 수집 · 이용과 구매 조건에 동의해 주세요";
  return null;
}

/** 서버로 보낼 주문 — Edge Function market-guest action:"order" */
export function orderPayload(f: CheckoutForm, cart: readonly CartLine[], ref: string | null): Record<string, unknown> {
  const ship = f.method === "ship";
  return {
    name: clean(f.name),
    phone: digitsOf(f.phone),
    items: cart.map((l) => ({ product_id: l.productId, option: l.option, qty: l.qty })),
    method: f.method,
    pickup: ship ? null : f.pickup,
    zip: ship ? digitsOf(f.zip) || null : null,
    addr1: ship ? clean(f.addr1) : null,
    addr2: ship ? clean(f.addr2) || null : null,
    ship_memo: ship ? clean(f.shipMemo) || null : null,
    note: clean(f.note) || null,
    ref,
    agree: { privacy: f.agreePrivacy, terms: f.agreeTerms, v: AGREE_VERSION },
  };
}

// ── 주문 단계 · 글 ──────────────────────────────────────────

export const GUEST_STATUS_LABEL: Record<GuestOrderStatus, string> = {
  applied: "주문 접수",
  billed: "결제 기다림",
  paid: "결제 완료",
  ordered: "준비 중",
  arrived: "지점 도착",
  shipped: "택배 보냄",
  delivered: "받음",
  canceled: "취소",
};

export const GUEST_STEPS: Record<GuestMethod, readonly string[]> = {
  ship: ["주문", "결제", "준비", "택배", "받음"],
  pickup: ["주문", "결제", "준비", "도착", "받음"],
};

export function guestStepIndex(o: Pick<GuestOrder, "status" | "method">): number {
  switch (o.status) {
    case "applied":
    case "billed":
      return 0;
    case "paid":
      return 1;
    case "ordered":
      return 2;
    case "arrived":
      return o.method === "pickup" ? 3 : 2;
    case "shipped":
      return 3;
    case "delivered":
      return 4;
    default:
      return -1;
  }
}

export const isOpenGuestOrder = (o: Pick<GuestOrder, "status">): boolean => o.status !== "delivered" && o.status !== "canceled";

export const guestOrderTitle = (o: Pick<GuestOrder, "items">): string =>
  o.items.length > 1 ? `${o.items[0].name} 외 ${o.items.length - 1}개` : `${o.items[0].name}${o.items[0].option ? ` · ${o.items[0].option}` : ""} × ${o.items[0].qty}`;

/** 손님에게 보이는 한 줄 — 지금 무엇을 하면 되는지 */
export function guestOrderLine(o: GuestOrder): string {
  switch (o.status) {
    case "applied":
      return "주문을 확인하고 카카오톡으로 결제 링크를 보내 드려요";
    case "billed":
      return "카카오톡으로 받은 결제 링크로 결제해 주세요";
    case "paid":
      return "결제가 확인됐어요 · 상품을 준비해요";
    case "ordered":
      return "상품을 준비하고 있어요";
    case "arrived":
      return o.method === "pickup" ? `${shortBranchName(o.pickupBranch)}에 도착했어요 · 찾아가세요` : "상품이 도착했어요 · 곧 택배로 보내요";
    case "shipped":
      return o.shipTrack ? `택배를 보냈어요 · ${o.shipCompany ?? "택배"} ${o.shipTrack}` : "택배를 보냈어요";
    case "delivered":
      return "받으셨어요 · 고맙습니다";
    case "canceled":
      return o.cancelReason ? `취소됐어요 · ${o.cancelReason}` : "취소됐어요";
  }
}

/** 153복싱짐 선릉역점 → 선릉역점 */
export const shortBranchName = (b: string | null | undefined): string => (b ?? "").replace(/^153복싱짐\s*/, "").trim() || "지점";

/** 택배 조회 — 네이버 검색이 택배사 조회 칸을 띄운다(택배사 주소가 바뀌어도 그대로) */
export const trackingSearchUrl = (company: string | null, track: string | null): string | null =>
  track ? `https://search.naver.com/search.naver?query=${encodeURIComponent(`${company ?? ""} ${track}`.trim())}` : null;

export const SHIP_COMPANIES = ["CJ대한통운", "우체국택배", "한진택배", "롯데택배", "로젠택배", "경동택배"] as const;

// ── 운영진 단계 단추 — 서버 market_admin_guest_set 이 허용하는 변화와 같게 ──────────

export interface GuestStaffAction {
  to: GuestOrderStatus;
  label: string;
  /** primary = 다음 단계 큰 단추 · back = 한 칸 되돌리기 */
  kind: "primary" | "back";
  /** 송장 번호가 필요 */
  needsTrack?: boolean;
}

export function guestStaffActions(o: Pick<GuestOrder, "status" | "method" | "paidVia" | "hasBill" | "arrivedAt">): GuestStaffAction[] {
  const out: GuestStaffAction[] = [];
  switch (o.status) {
    case "applied":
    case "billed":
      out.push({ to: "paid", label: "결제 확인(계좌 · 현장)", kind: "back" });
      break;
    case "paid":
      out.push({ to: "ordered", label: "발주했어요", kind: "primary" });
      if (o.paidVia === "staff") out.push({ to: o.hasBill ? "billed" : "applied", label: "결제 확인 되돌리기", kind: "back" });
      break;
    case "ordered":
      if (o.method === "ship") out.push({ to: "shipped", label: "택배 보냈어요", kind: "primary", needsTrack: true });
      out.push({ to: "arrived", label: o.method === "ship" ? "지점에 도착했어요" : "도착했어요", kind: o.method === "ship" ? "back" : "primary" });
      out.push({ to: "paid", label: "발주 되돌리기", kind: "back" });
      break;
    case "arrived":
      if (o.method === "ship") out.push({ to: "shipped", label: "택배 보냈어요", kind: "primary", needsTrack: true });
      else out.push({ to: "delivered", label: "전달했어요", kind: "primary" });
      out.push({ to: "ordered", label: "도착 되돌리기", kind: "back" });
      break;
    case "shipped":
      out.push({ to: "delivered", label: "받았어요(배송 완료)", kind: "primary" });
      out.push({ to: o.arrivedAt ? "arrived" : "ordered", label: "택배 되돌리기", kind: "back" });
      break;
    case "delivered":
      out.push({ to: o.method === "ship" ? "shipped" : "arrived", label: "받음 되돌리기", kind: "back" });
      break;
    default:
      break;
  }
  return out;
}

export const canStaffCancel = (o: Pick<GuestOrder, "status">): boolean => o.status !== "delivered" && o.status !== "canceled";
/** 결제 링크를 보낼 수 있는가 — 결제 전 */
export const canSendBill = (o: Pick<GuestOrder, "status">): boolean => o.status === "applied" || o.status === "billed";

export type GuestGroupKey = "applied" | "billed" | "paid" | "moving" | "shipped" | "closed";

export interface GuestGroup {
  key: GuestGroupKey;
  title: string;
  hint: string;
  orders: GuestOrder[];
}

const GROUP_META: Record<GuestGroupKey, { title: string; hint: string }> = {
  applied: { title: "확인할 주문", hint: "재고를 보고 카톡 결제 링크를 보내요" },
  billed: { title: "결제 기다림", hint: "손님이 카톡 결제 링크로 결제하면 자동으로 넘어와요" },
  paid: { title: "발주할 것", hint: "결제가 끝난 주문이에요. 골든챔스에 발주해요" },
  moving: { title: "도착 · 보낼 것", hint: "도착하면 택배로 보내거나 지점에서 전달해요" },
  shipped: { title: "택배 간 것", hint: "받으셨으면 「받았어요」" },
  closed: { title: "끝난 주문", hint: "받음 · 취소" },
};

export function guestBoardGroups(orders: readonly GuestOrder[]): GuestGroup[] {
  const keyOf = (o: GuestOrder): GuestGroupKey =>
    o.status === "applied"
      ? "applied"
      : o.status === "billed"
        ? "billed"
        : o.status === "paid"
          ? "paid"
          : o.status === "ordered" || o.status === "arrived"
            ? "moving"
            : o.status === "shipped"
              ? "shipped"
              : "closed";
  const order: GuestGroupKey[] = ["applied", "paid", "moving", "billed", "shipped", "closed"];
  return order
    .map((key) => ({ key, ...GROUP_META[key], orders: orders.filter((o) => keyOf(o) === key) }))
    .filter((g) => g.orders.length > 0);
}

/** 운영진이 지금 눌러야 하는 것 — 확인(링크 보내기) · 발주 · 도착한 것 보내기/전달 */
export const guestTodoCount = (orders: readonly GuestOrder[]): number =>
  orders.filter((o) => o.status === "applied" || o.status === "paid" || o.status === "arrived").length;

// ── 공유 · 홍보 ─────────────────────────────────────────────

/** 공유 링크는 늘 공식 주소로 — 미리보기에서 보내도 받는 사람이 진짜 마켓으로 */
export const MARKET_SHARE_ORIGIN = "https://myboxer153.com";

/** /m/<상품 번호 앞 8자>?inv=<공유한 회원 코드> — 링크 미리보기(카톡 · 문자)는 public/m/index.html */
export function marketShareUrl(productId: string | null | undefined, inviteCode?: string | null): string {
  const id8 = productId ? productId.replace(/[^0-9a-f]/gi, "").slice(0, 8).toLowerCase() : "";
  const base = `${MARKET_SHARE_ORIGIN}/m/${id8}`;
  return inviteCode && /^[A-Za-z0-9]{6,12}$/.test(inviteCode) ? `${base}?inv=${encodeURIComponent(inviteCode.toUpperCase())}` : base;
}

/** 공유 글 — 상품 이름 · 일반가 · 근거 있는 비교만 */
export function marketShareText(p: MarketProduct | null, home: Pick<MarketPublicHome, "today" | "staleDays"> | null): string {
  if (!p) return "153복싱짐이 고른 복싱용품 · 153마켓";
  const head = `${p.brand ? `${p.brand} ` : ""}${p.name} · ${won(p.price)}`;
  const c = home ? compareOf(p, home.today, home.staleDays) : null;
  return c ? `${head} (${c.kind === "lowest" ? "인터넷 최저가" : "공식몰"}보다 ${won(c.saving)} 저렴) · 153마켓` : `${head} · 153마켓`;
}

/** /m/<id8> 를 상품으로 — 서버가 view 를 못 줬을 때(예시 화면) 앞자리로 찾는다 */
export const productByShortId = (products: readonly MarketProduct[], short: string | null | undefined): MarketProduct | null => {
  const s = (short ?? "").toLowerCase().replace(/[^0-9a-z-]/g, "");
  if (s.length < 4) return null;
  return products.find((p) => p.id.toLowerCase().startsWith(s)) ?? null;
};

/** 상품마다 공유 숫자 — 상품 이름을 붙여 많이 퍼진 순서로 */
export function shareRanking(
  stats: readonly ShareStat[],
  products: readonly Pick<MarketProduct, "id" | "name" | "brand">[],
): { key: string; name: string; share: number; open: number; orders: number }[] {
  return stats
    .map((s) => {
      const p = s.productId ? products.find((x) => x.id === s.productId) : null;
      return {
        key: s.productId ?? "all",
        name: s.productId ? (p ? `${p.brand ? `${p.brand} ` : ""}${p.name}` : "내린 상품") : "마켓 전체",
        share: s.share,
        open: s.open,
        orders: s.orders,
      };
    })
    .sort((a, b) => b.orders - a.orders || b.open - a.open || b.share - a.share);
}

// ── 비회원 판매 안내 · 동의 글 ───────────────────────────────

/** 비회원 화면 맨 위 한 줄 — 「인터넷 최저가보다 싸다」 · 「정품 보장」은 쓰지 않는다(값 비교 근거는 상품마다 따로) */
export const GUEST_SOURCE = {
  line: "153복싱짐이 고른 복싱용품",
  sub: "카카오톡으로 결제하고 택배로 받아요",
} as const;

export const GUEST_FLOW = ["주문하기", "카톡으로 결제", "택배 · 지점에서 받기"] as const;

export function guestGuide(home: Pick<MarketPublicHome, "shipFee" | "freeShipOver" | "pickup" | "staleDays">): { title: string; body: string }[] {
  const pickup = home.pickup.map(shortBranchName).join(" · ");
  return [
    {
      title: "결제",
      body: "주문을 확인하면 카카오톡으로 결제 링크를 보내 드려요(결제선생). 링크에서 카드로 결제하면 상품 준비를 시작해요.",
    },
    {
      title: "배송",
      body: `택배비 ${won(home.shipFee)} · 상품 ${won(home.freeShipOver)} 이상이면 무료예요. 결제 확인 뒤 보통 일주일 안에 보내요. 보낸 뒤에는 주문 조회에서 송장 번호를 볼 수 있어요.`,
    },
    ...(pickup
      ? [{ title: "지점에서 받기", body: `${pickup}에서 택배비 없이 받을 수 있어요. 도착하면 주문 조회에 「지점 도착」으로 떠요.` }]
      : []),
    {
      title: "취소 · 교환 · 반품",
      body: "결제 전에는 주문 조회에서 바로 취소할 수 있어요. 받은 날부터 7일 안에 반품 · 교환을 신청할 수 있어요. 사용했거나 포장을 뜯어 다시 팔 수 없는 위생용품(마우스피스 등)은 어려워요. 단순 변심 반품 택배비는 주문하신 분이, 잘못 보낸 상품은 153이 내요.",
    },
    {
      title: "가격 비교",
      body: `「최저가보다 저렴」은 인터넷 최저가(배송비 포함)를 확인한 날과 함께 보여 드려요. 확인한 지 ${home.staleDays}일이 지나면 숨겨요. 153복싱짐 회원은 회원가로 살 수 있어요.`,
    },
  ];
}

export const GUEST_PRIVACY_TEXT =
  "수집 항목: 이름 · 휴대폰 번호 · (택배일 때) 주소 · 배송 메모 / 목적: 주문 확인 · 결제 링크 보내기 · 배송 · 교환 · 반품 · 문의 답변 / 보유 기간: 전자상거래법에 따라 계약 · 결제 기록 5년, 소비자 불만 · 분쟁 기록 3년 보관 뒤 지워요. 동의하지 않으면 주문할 수 없어요.";

export const GUEST_TERMS_TEXT =
  "주문 상품 · 금액 · 받는 방법을 확인했어요. 결제는 카카오톡으로 받는 결제 링크로 해요. 결제가 확인된 주문부터 준비해요. 취소 · 교환 · 반품은 판매 안내를 따라요.";

/** 판매자 정보 줄 — 전자상거래법 사업자 정보 표시 */
export function guestSellerLines(s: MarketSeller | null): string[] {
  if (!s) return [];
  return [
    s.name && `상호 ${s.name}`,
    s.owner && `대표자 ${s.owner}`,
    s.bizNo && `사업자등록번호 ${s.bizNo}`,
    s.mailOrderNo && `통신판매업 신고번호 ${s.mailOrderNo}`,
    s.address && `주소 ${s.address}`,
    s.tel && `전화 ${s.tel}`,
  ].filter((x): x is string => !!x);
}

/** 확인한 날이 오래돼 「최저가보다」가 안 보이는 상품 수 — 운영진 안내용 */
export const staleCompareCount = (products: readonly MarketProduct[], today: string, staleDays: number): number =>
  products.filter((p) => p.comparePrice != null && !isFreshDay(p.compareOn, today, staleDays)).length;

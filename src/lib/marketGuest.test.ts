import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { MarketProduct } from "@/lib/market153";
import {
  addToCart,
  canSendBill,
  canStaffCancel,
  cartRows,
  cartTotals,
  checkoutError,
  emptyCheckout,
  guestBoardGroups,
  guestOrderLine,
  guestPriceOf,
  guestSellerLines,
  guestStaffActions,
  guestStepIndex,
  guestTodoCount,
  marketShareText,
  marketShareUrl,
  memberSaving,
  normalizeGuestBoard,
  normalizeGuestOrder,
  normalizePublicHome,
  orderPayload,
  parseCart,
  productByShortId,
  removeFromCart,
  setCartQty,
  shareRanking,
  shipFeeOf,
  type GuestOrder,
  type GuestOrderStatus,
} from "@/lib/marketGuest";

const product = (o: Partial<MarketProduct> = {}): MarketProduct => ({
  id: "11111111-aaaa-4000-8000-000000000001",
  category: "glove",
  brand: "아디다스",
  name: "스피드 글러브",
  model: null,
  summary: null,
  image: null,
  options: ["10oz", "12oz"],
  optionLabel: "온스",
  price: 84_600,
  listPrice: 95_000,
  listOn: "2026-12-01",
  comparePrice: 89_000,
  compareSource: "다나와",
  compareOn: "2026-12-01",
  maxQty: 2,
  leadNote: null,
  soldOut: false,
  memberPrice: 75_700,
  shipOk: true,
  ...o,
});

const HOME = { shipFee: 3_000, freeShipOver: 100_000, pickup: ["153복싱짐 선릉역점"], today: "2026-12-07", staleDays: 14 };

describe("일반가 — 서버 _market_guest_price 와 같은 식", () => {
  it("인터넷 최저가 −5% · 100원 올림", () => {
    expect(guestPriceOf({ price: 75_700, comparePrice: 89_000, listPrice: 95_000 })).toBe(84_600);
  });
  it("최저가가 없으면 공식몰 판매가로", () => {
    expect(guestPriceOf({ price: 9_000, comparePrice: null, listPrice: 12_000 })).toBe(11_400);
  });
  it("둘 다 없으면 회원가 · 회원가 아래로는 안 내림", () => {
    expect(guestPriceOf({ price: 9_000, comparePrice: null, listPrice: null })).toBe(9_000);
    expect(guestPriceOf({ price: 50_000, comparePrice: 50_500, listPrice: null })).toBe(50_000);
  });
  it("153 회원가와의 차이", () => {
    expect(memberSaving(product())).toBe(8_900);
    expect(memberSaving(product({ memberPrice: 90_000 }))).toBe(0);
  });
});

describe("서버 값 읽기", () => {
  it("공개 화면 — 꺼짐 · 켜짐", () => {
    expect(normalizePublicHome({ on: false }).on).toBe(false);
    const h = normalizePublicHome({
      on: true,
      preview: true,
      branch: "153복싱짐 선릉역점",
      today: "2026-12-07",
      stale_days: 14,
      off_pct: 5,
      ship_fee: 3000,
      free_ship_over: 100000,
      pickup: ["153복싱짐 선릉역점"],
      seller: { name: "153복싱짐 선릉역점", owner: "이용희" },
      view: "11111111-aaaa-4000-8000-000000000001",
      products: [{ id: "p1", name: "핸드랩", price: 11400, member_price: 9000, ship_ok: false, category: "wrap" }],
    });
    expect(h.preview).toBe(true);
    expect(h.products[0].memberPrice).toBe(9000);
    expect(h.products[0].shipOk).toBe(false);
    expect(h.seller?.owner).toBe("이용희");
  });
  it("비회원 주문 — 손님 화면에는 운영진 칸이 없다", () => {
    const o = normalizeGuestOrder({
      id: "o1",
      order_no: "G261207-1A2B",
      status: "billed",
      method: "ship",
      items: [{ product_id: "p1", name: "아디다스 스피드 글러브", option: "12oz", qty: 1, unit_price: 84600, amount: 84600, image: "/evil.svg" }],
      amount: 87600,
      ship_fee: 3000,
      pay_url: "javascript:alert(1)",
      buyer_phone: "010-****-6666",
    });
    expect(o?.items[0].image).toBeNull();
    expect(o?.payUrl).toBeNull();
    expect(o && "branch" in o).toBe(false);
    expect(normalizeGuestOrder({ id: "o", status: "paid", items: [] })).toBeNull();
    expect(normalizeGuestOrder({ id: "o", status: "weird", items: [{ name: "x" }] })).toBeNull();
  });
  it("운영진 주문함", () => {
    const b = normalizeGuestBoard({
      available: true,
      boss: true,
      scope: "all",
      conf: { on: false, ready: false, supplier_ok: true, seller_ok: true, mail_order_ok: false },
      orders: [{ id: "o1", status: "applied", method: "pickup", items: [{ name: "핸드랩" }], branch: "153복싱짐 선릉역점", paid_via: "staff" }],
      stats: [{ product_id: "p1", share: 2, open: 5, orders: 1 }],
    });
    expect(b.conf.supplierOk).toBe(true);
    expect(b.conf.mailOrderOk).toBe(false);
    expect(b.orders[0].branch).toBe("153복싱짐 선릉역점");
    expect(b.orders[0].paidVia).toBe("staff");
    expect(normalizeGuestBoard(null).available).toBe(false);
  });
});

describe("장바구니", () => {
  it("이상한 저장 값은 버린다 · 같은 줄은 하나", () => {
    expect(parseCart("not json")).toEqual([]);
    expect(
      parseCart(JSON.stringify([{ productId: "a", qty: 1 }, { productId: "a", qty: 2 }, { productId: "", qty: 1 }, { productId: "b", qty: 0 }])),
    ).toEqual([{ productId: "a", option: null, qty: 1 }]);
  });
  it("같은 상품 · 옵션은 수량을 더하고 한도에서 멈춘다", () => {
    let r = addToCart([], { productId: "a", option: "12oz", qty: 1 }, 2);
    r = addToCart(r.cart, { productId: "a", option: "12oz", qty: 1 }, 2);
    expect(r.cart).toEqual([{ productId: "a", option: "12oz", qty: 2 }]);
    expect(r.error).toBeNull();
    r = addToCart(r.cart, { productId: "a", option: "12oz", qty: 1 }, 2);
    expect(r.error).toContain("2개까지");
    r = addToCart(r.cart, { productId: "a", option: "10oz", qty: 1 }, 2);
    expect(r.cart).toHaveLength(2);
    expect(setCartQty(r.cart, { productId: "a", option: "10oz" }, 9, 2)[1].qty).toBe(2);
    expect(removeFromCart(r.cart, { productId: "a", option: "12oz" })).toEqual([{ productId: "a", option: "10oz", qty: 1 }]);
  });
  it("10가지까지", () => {
    const cart = Array.from({ length: 10 }, (_, i) => ({ productId: `p${i}`, option: null, qty: 1 }));
    expect(addToCart(cart, { productId: "x", option: null, qty: 1 }, 2).error).toContain("10가지");
  });
  it("줄마다 문제 · 금액 · 택배비", () => {
    const p = product();
    const rows = cartRows(
      [
        { productId: p.id, option: "12oz", qty: 1 },
        { productId: p.id, option: null, qty: 1 },
        { productId: "gone", option: null, qty: 1 },
      ],
      [p],
    );
    expect(rows.map((r) => r.problem)).toEqual([null, "옵션을 다시 골라 주세요", "지금은 팔지 않는 상품이에요"]);
    const ok = rows.slice(0, 1);
    expect(cartTotals(ok, "ship", HOME)).toEqual({ goods: 84_600, shipFee: 3_000, total: 87_600, freeLeft: 15_400 });
    expect(cartTotals(ok, "pickup", HOME).shipFee).toBe(0);
    expect(shipFeeOf(100_000, "ship", HOME)).toBe(0);
    expect(shipFeeOf(0, "ship", HOME)).toBe(0);
  });
});

describe("주문서 검사 — 서버와 같은 말", () => {
  const p = product();
  const rows = cartRows([{ productId: p.id, option: "12oz", qty: 1 }], [p]);
  const ok = { ...emptyCheckout("153복싱짐 선릉역점"), name: "김손님", phone: "010-5555-6666", addr1: "서울 강남구 테헤란로 1", agreePrivacy: true, agreeTerms: true };
  it("다 맞으면 null", () => expect(checkoutError(ok, rows, HOME)).toBeNull());
  it("하나씩 빠지면 그 말", () => {
    expect(checkoutError({ ...ok, name: " " }, rows, HOME)).toContain("이름");
    expect(checkoutError({ ...ok, phone: "02-123-4567" }, rows, HOME)).toContain("휴대폰");
    expect(checkoutError({ ...ok, addr1: "서울" }, rows, HOME)).toContain("주소");
    expect(checkoutError({ ...ok, zip: "123" }, rows, HOME)).toContain("우편번호");
    expect(checkoutError({ ...ok, agreeTerms: false }, rows, HOME)).toContain("동의");
    expect(checkoutError({ ...ok, method: "pickup", pickup: "153복싱짐 칠금점" }, rows, HOME)).toContain("지점");
    expect(checkoutError(ok, [], HOME)).toContain("비어");
  });
  it("큰 기구는 택배로 못 보낸다 · 지점 받기는 됨", () => {
    const big = product({ id: "big", options: [], shipOk: false, name: "큰 샌드백" });
    const r2 = cartRows([{ productId: "big", option: null, qty: 1 }], [big]);
    expect(checkoutError(ok, r2, HOME)).toContain("지점에서만");
    expect(checkoutError({ ...ok, method: "pickup" }, r2, HOME)).toBeNull();
  });
  it("보낼 모양 — 지점 받기면 주소를 비운다", () => {
    const body = orderPayload({ ...ok, method: "pickup" }, [{ productId: p.id, option: "12oz", qty: 1 }], "ABCD1234");
    expect(body).toMatchObject({ method: "pickup", pickup: "153복싱짐 선릉역점", addr1: null, phone: "01055556666", ref: "ABCD1234" });
    expect(body.agree).toEqual({ privacy: true, terms: true, v: "mg1" });
  });
});

const order = (status: GuestOrderStatus, o: Partial<GuestOrder> = {}): GuestOrder => ({
  id: `o-${status}`,
  orderNo: "G261207-1A2B",
  items: [{ productId: "p1", name: "아디다스 스피드 글러브", option: "12oz", qty: 1, unitPrice: 84_600, amount: 84_600, image: null }],
  goodsAmount: 84_600,
  shipFee: 3_000,
  amount: 87_600,
  method: "ship",
  pickupBranch: null,
  shipAddr: "서울 강남구",
  status,
  note: null,
  payUrl: null,
  createdAt: "2026-12-07T01:00:00+09:00",
  billedAt: null,
  paidAt: null,
  orderedAt: null,
  arrivedAt: null,
  shippedAt: null,
  shipCompany: null,
  shipTrack: null,
  deliveredAt: null,
  canceledAt: null,
  cancelReason: null,
  buyerName: "김손님",
  buyerPhone: "01055556666",
  ...o,
});

describe("주문 단계 · 글", () => {
  it("진행 줄 자리", () => {
    expect(guestStepIndex(order("billed"))).toBe(0);
    expect(guestStepIndex(order("arrived"))).toBe(2);
    expect(guestStepIndex(order("arrived", { method: "pickup" }))).toBe(3);
    expect(guestStepIndex(order("canceled"))).toBe(-1);
  });
  it("손님 한 줄", () => {
    expect(guestOrderLine(order("billed"))).toContain("결제 링크로 결제");
    expect(guestOrderLine(order("shipped", { shipCompany: "CJ대한통운", shipTrack: "1234" }))).toContain("CJ대한통운 1234");
    expect(guestOrderLine(order("arrived", { method: "pickup", pickupBranch: "153복싱짐 선릉역점" }))).toContain("선릉역점에 도착");
  });
  it("묶음 · 할 일", () => {
    const list = (["applied", "billed", "paid", "ordered", "arrived", "shipped", "delivered", "canceled"] as GuestOrderStatus[]).map((s) => order(s));
    expect(guestBoardGroups(list).map((g) => g.key)).toEqual(["applied", "paid", "moving", "billed", "shipped", "closed"]);
    expect(guestTodoCount(list)).toBe(3);
    expect(canSendBill(order("billed"))).toBe(true);
    expect(canSendBill(order("paid"))).toBe(false);
    expect(canStaffCancel(order("delivered"))).toBe(false);
  });
});

describe("운영진 단추 — 서버 market_admin_guest_set 이 허용하는 변화와 같다", () => {
  const dir = join(__dirname, "../../supabase/migrations");
  const file = readdirSync(dir).find((f) => /_market_public\.sql$/.test(f));
  const sql = file ? readFileSync(join(dir, file), "utf8") : "";
  // 서버 앞으로 가기(v_ok) · 되돌리기(v_back)
  const forward = new Set([
    "applied>paid",
    "billed>paid",
    "paid>ordered",
    "ordered>arrived",
    "ordered>shipped:ship",
    "arrived>shipped:ship",
    "arrived>delivered:pickup",
    "shipped>delivered",
  ]);
  it("SQL 에 그 변화가 적혀 있다", () => {
    expect(sql).toContain("(v_o.status in ('applied', 'billed') and v_to = 'paid')");
    expect(sql).toContain("(v_o.status = 'ordered' and v_to = 'shipped' and v_o.method = 'ship')");
    expect(sql).toContain("(v_o.status = 'arrived' and v_to = 'delivered' and v_o.method = 'pickup')");
    expect(sql).toContain("when 'shipped' then case when v_o.arrived_at is not null then 'arrived' else 'ordered' end");
  });
  it("모든 단추가 서버 허용 안에 있다", () => {
    const back = (o: GuestOrder): string | null =>
      o.status === "paid"
        ? o.paidVia === "staff"
          ? o.hasBill
            ? "billed"
            : "applied"
          : null
        : o.status === "ordered"
          ? "paid"
          : o.status === "arrived"
            ? "ordered"
            : o.status === "shipped"
              ? o.arrivedAt
                ? "arrived"
                : "ordered"
              : o.status === "delivered"
                ? o.method === "ship"
                  ? "shipped"
                  : "arrived"
                : null;
    const cases: GuestOrder[] = [];
    for (const s of ["applied", "billed", "paid", "ordered", "arrived", "shipped", "delivered"] as GuestOrderStatus[]) {
      for (const method of ["ship", "pickup"] as const) {
        for (const paidVia of ["link", "staff"] as const) {
          cases.push(order(s, { method, paidVia, hasBill: true, arrivedAt: s === "shipped" ? "2026-12-08T10:00:00+09:00" : null }));
        }
      }
    }
    for (const o of cases) {
      for (const a of guestStaffActions(o)) {
        const k = `${o.status}>${a.to}`;
        const ok = forward.has(k) || forward.has(`${k}:${o.method}`) || back(o) === a.to;
        expect(ok, `${o.method} ${o.paidVia} ${k}`).toBe(true);
      }
    }
  });
  it("카톡으로 결제된 주문은 결제 확인을 되돌릴 수 없다", () => {
    expect(guestStaffActions(order("paid", { paidVia: "link" })).map((a) => a.to)).toEqual(["ordered"]);
  });
});

describe("공유 · 홍보", () => {
  it("공유 링크 — 상품 번호 앞 8자 · 회원 코드", () => {
    expect(marketShareUrl("11111111-aaaa-4000-8000-000000000001", "abcd1234")).toBe("https://myboxer153.com/m/11111111?inv=ABCD1234");
    expect(marketShareUrl(null)).toBe("https://myboxer153.com/m/");
    // 16진수 글자만 남긴다 — 이상한 코드는 붙이지 않는다
    expect(marketShareUrl("demo-glove-1", "<x>")).toBe("https://myboxer153.com/m/dee1");
  });
  it("공유 글 — 근거 있는 비교만", () => {
    expect(marketShareText(product(), HOME)).toBe("아디다스 스피드 글러브 · 84,600원 (인터넷 최저가보다 4,400원 저렴) · 153마켓");
    expect(marketShareText(product({ compareOn: "2026-11-01", listOn: "2026-11-01" }), HOME)).toBe("아디다스 스피드 글러브 · 84,600원 · 153마켓");
  });
  it("앞자리로 상품 찾기", () => {
    expect(productByShortId([product()], "11111111")?.name).toBe("스피드 글러브");
    expect(productByShortId([product()], "11")).toBeNull();
  });
  it("많이 퍼진 순서", () => {
    const r = shareRanking(
      [
        { productId: null, share: 3, open: 9, orders: 0 },
        { productId: "11111111-aaaa-4000-8000-000000000001", share: 1, open: 2, orders: 1 },
      ],
      [product()],
    );
    expect(r[0].name).toBe("아디다스 스피드 글러브");
    expect(r[1].name).toBe("마켓 전체");
  });
  it("판매자 정보 줄", () => {
    expect(guestSellerLines({ name: "153복싱짐", owner: "이용희", bizNo: null, address: null, tel: "02", mailOrderNo: null })).toEqual([
      "상호 153복싱짐",
      "대표자 이용희",
      "전화 02",
    ]);
  });
});

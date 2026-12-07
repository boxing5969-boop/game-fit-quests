import { describe, expect, it } from "vitest";
import {
  KWSA_KEY,
  KWSA_PRODUCT_IDS,
  discountPct,
  isKwsaPartner,
  kwsaOptions,
  kwsaPayError,
  pctLabel,
  type KwsaProductLike,
} from "./kwsaPromo";

// 마이그레이션 20261207… 의 상품 5개와 같은 값 (대표님 12/07)
const ROWS: KwsaProductLike[] = [
  { id: KWSA_PRODUCT_IDS.glove, name: "MOU 글러브·붕대 세트", price: 50000, normal_price: 60000, promo: KWSA_KEY, is_active: true },
  { id: KWSA_PRODUCT_IDS.wear, name: "MOU 운동복 3개월", price: 30000, normal_price: 30000, promo: KWSA_KEY, is_active: true },
  { id: KWSA_PRODUCT_IDS.locker, name: "MOU 개인 락카 3개월", price: 30000, normal_price: 30000, promo: KWSA_KEY, is_active: true },
  { id: KWSA_PRODUCT_IDS.wearLocker, name: "MOU 운동복+락카 3개월", price: 60000, normal_price: 60000, promo: KWSA_KEY, is_active: true },
  { id: KWSA_PRODUCT_IDS.full, name: "MOU 풀세트", price: 100000, normal_price: 120000, promo: KWSA_KEY, is_active: true },
];

describe("진흥회 MOU 할인율", () => {
  it("글러브 세트 6만 → 5만 = 16.7% (약 17%)", () => {
    expect(discountPct(60000, 50000)).toBe(16.7);
    expect(pctLabel(60000, 50000)).toBe("약 17% 할인");
  });
  it("풀세트 정가 합계 12만 → 10만 = 16.7% (약 17%)", () => {
    expect(discountPct(120000, 100000)).toBe(16.7);
    expect(pctLabel(120000, 100000)).toBe("약 17% 할인");
  });
  it("딱 떨어지면 '약'을 붙이지 않는다", () => {
    expect(pctLabel(100000, 50000)).toBe("50% 할인");
  });
  it("할인이 없거나 정가가 없으면 0 · 빈 글", () => {
    expect(discountPct(30000, 30000)).toBe(0);
    expect(discountPct(null, 30000)).toBe(0);
    expect(pctLabel(30000, 30000)).toBe("");
    expect(discountPct(20000, 30000)).toBe(0);
  });
});

describe("진흥회 MOU 상품 줄", () => {
  it("풀세트가 맨 위 · 정해진 순서 · 덜 내는 돈", () => {
    const o = kwsaOptions(ROWS);
    expect(o.map((x) => x.key)).toEqual(["full", "glove", "wearLocker", "wear", "locker"]);
    expect(o[0]).toMatchObject({ price: 100000, normal: 120000, off: 20000, pct: 16.7, best: true });
    expect(o[1]).toMatchObject({ price: 50000, normal: 60000, off: 10000 });
    expect(o[3]).toMatchObject({ price: 30000, normal: 30000, off: 0, pct: 0 });
  });
  it("꺼진 상품 · 다른 행사 상품 · 모르는 상품은 뺀다", () => {
    const rows: KwsaProductLike[] = [
      { ...ROWS[0], is_active: false },
      { ...ROWS[4], promo: "exam_2026" },
      { id: "x", name: "남의 상품", price: 1, normal_price: null, promo: KWSA_KEY },
      ROWS[1],
    ];
    expect(kwsaOptions(rows).map((x) => x.key)).toEqual(["wear"]);
  });
  it("정가가 값보다 낮게 들어가도 값을 정가로 본다(음수 할인 없음)", () => {
    const o = kwsaOptions([{ ...ROWS[4], normal_price: 90000 }]);
    expect(o[0]).toMatchObject({ normal: 100000, off: 0, pct: 0 });
  });
});

describe("전용 링크 · 결제 오류 글", () => {
  it("?partner=kwsa 만 진흥회 링크", () => {
    expect(isKwsaPartner("?partner=kwsa")).toBe(true);
    expect(isKwsaPartner("?exam=1&partner=kwsa")).toBe(true);
    expect(isKwsaPartner("?partner=other")).toBe(false);
    expect(isKwsaPartner("")).toBe(false);
  });
  it("수험생 문구 대신 진흥회 회원 말로", () => {
    expect(kwsaPayError("PROMO_USED")).toContain("한 번 결제");
    expect(kwsaPayError("PROMO_OPEN")).toContain("결제 링크");
    expect(kwsaPayError("PROMO_PROOF")).toContain("진흥회 명단");
    expect(kwsaPayError("PROMO_USED")).not.toContain("수험생");
    expect(kwsaPayError(undefined, "서버 말")).toBe("서버 말");
  });
});

import { describe, expect, it } from "vitest";
import {
  activeGift,
  giftActiveText,
  giftAddonText,
  giftsForProduct,
  parseGiftInfo,
  rentalsWithoutGift,
  EMPTY_GIFT_INFO,
} from "./rentalGift";

const FIVE = "a0b5bd74-a7a6-4584-b5da-3d0f2de0d729";
const info = parseGiftInfo({
  rules: [{ product_id: FIVE, kind: "sportswear", months: 5 }, { product_id: "x", kind: "nope", months: 3 }],
  mine: [
    { kind: "sportswear", months: 5, start: "2026-12-22", end: "2027-05-21" },
    { kind: "sportswear", months: 5, start: "2026-07-01", end: "2026-11-30" },
    { kind: "locker", months: 0, start: "2026-12-01", end: "2027-01-01" },
  ],
});

describe("rentalGift — 5개월 등록 운동복 서비스 (12/17)", () => {
  it("모르는 줄 · 0개월 줄은 버린다", () => {
    expect(info.rules).toEqual([{ product_id: FIVE, kind: "sportswear", months: 5 }]);
    expect(info.mine).toHaveLength(2);
    expect(parseGiftInfo(null)).toEqual(EMPTY_GIFT_INFO);
    expect(parseGiftInfo({ rules: "x" })).toEqual(EMPTY_GIFT_INFO);
  });

  it("주5회 5개월에는 운동복 5개월이 딸려 있다 · 다른 상품은 없다", () => {
    expect(giftsForProduct(info, FIVE)).toEqual({ sportswear: 5 });
    expect(giftsForProduct(info, "other")).toEqual({});
    expect(giftsForProduct(info, null)).toEqual({});
  });

  it("오늘 이후까지 이어지는 서비스만 — 시작 전도 포함 · 끝난 것은 빼고", () => {
    expect(activeGift(info, "sportswear", "2026-12-17")?.end).toBe("2027-05-21");
    expect(activeGift(info, "sportswear", "2027-05-21")?.end).toBe("2027-05-21");
    expect(activeGift(info, "sportswear", "2027-05-22")).toBeNull();
    expect(activeGift(info, "locker", "2026-12-17")).toBeNull();
  });

  it("5개월 수강권과 같이 사면 운동복은 0개월(결제 안 함) · 락카는 그대로", () => {
    expect(rentalsWithoutGift({ sportswear: 5, locker: 5 }, info, { membershipProductId: FIVE, today: "2026-12-17" })).toEqual({
      sportswear: 0,
      locker: 5,
    });
  });

  it("서비스가 없는 수강권을 사면 운동복도 결제할 수 있다(서비스 기간 뒤로 이어짐)", () => {
    expect(rentalsWithoutGift({ sportswear: 1, locker: 0 }, info, { membershipProductId: "other", today: "2026-12-17" })).toEqual({
      sportswear: 1,
      locker: 0,
    });
  });

  it("렌탈만 살 때 서비스 기간이 남아 있으면 운동복은 0개월 · 끝난 뒤에는 결제 가능", () => {
    expect(rentalsWithoutGift({ sportswear: 3, locker: 2 }, info, { today: "2026-12-17" })).toEqual({ sportswear: 0, locker: 2 });
    expect(rentalsWithoutGift({ sportswear: 3, locker: 2 }, info, { today: "2027-05-22" })).toEqual({ sportswear: 3, locker: 2 });
    expect(rentalsWithoutGift({ sportswear: 3, locker: 2 }, EMPTY_GIFT_INFO, { today: "2026-12-17" })).toEqual({ sportswear: 3, locker: 2 });
  });

  it("회원에게 보이는 글", () => {
    expect(giftAddonText(5)).toBe("5개월 등록 혜택 · 결제 없이 5개월 이용해요");
    const g = activeGift(info, "sportswear", "2026-12-17")!;
    expect(giftActiveText(g, "2026-12-17")).toBe("5개월 등록 혜택 · 12월 22일부터 2027년 5월 21일까지 결제 없이 이용해요");
    expect(giftActiveText(g, "2027-01-10")).toBe("5개월 등록 혜택으로 5월 21일까지 결제 없이 이용 중이에요");
  });
});

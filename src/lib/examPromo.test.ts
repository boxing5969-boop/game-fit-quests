import { describe, expect, it } from "vitest";
import {
  blockText,
  campaignEndText,
  examOptions,
  isCampaignOpen,
  isPromoProduct,
  manwon,
  pickExamCampaign,
  plusLabel,
  type PromoCampaign,
  type PromoProductLike,
} from "./examPromo";

// 운영 DB 상품 그대로 (2026-11-30 · 20261130215244_exam_promo.sql)
const REG: PromoProductLike[] = [
  { id: "r1", name: "주5회 기간권 1개월", price: 220000, normal_price: null, duration_days: 30, pass_type: "주5회" },
  { id: "r3", name: "주5회 기간권 3개월", price: 540000, normal_price: 660000, duration_days: 90, pass_type: "주5회" },
  { id: "r5", name: "주5회 기간권 5개월", price: 790000, normal_price: 1100000, duration_days: 150, pass_type: "주5회" },
  { id: "s1", name: "주3회 기간권 1개월", price: 180000, normal_price: null, duration_days: 30, pass_type: "주3회" },
  { id: "s3", name: "주3회 기간권 3개월", price: 480000, normal_price: 540000, duration_days: 90, pass_type: "주3회" },
];
const PROMO: PromoProductLike[] = [
  { id: "p1", name: "수험생 주5회 3개월+1개월 (글러브·붕대 증정)", price: 540000, normal_price: 880000, duration_days: 120, pass_type: "주5회", promo: "exam_2026", gift_value: 60000 },
  { id: "p2", name: "수험생 주5회 1개월 (10% 할인)", price: 198000, normal_price: 220000, duration_days: 30, pass_type: "주5회", promo: "exam_2026", gift_value: 0 },
  { id: "p3", name: "수험생 주3회 3개월+1개월 (글러브·붕대 증정)", price: 480000, normal_price: 720000, duration_days: 120, pass_type: "주3회", promo: "exam_2026", gift_value: 60000 },
  { id: "p4", name: "수험생 주3회 1개월 (10% 할인)", price: 162000, normal_price: 180000, duration_days: 30, pass_type: "주3회", promo: "exam_2026", gift_value: 0 },
];
const CAMP: PromoCampaign = {
  key: "exam_2026",
  title: "수험생 할인",
  proof_type: "exam",
  branch_name: "153복싱짐 선릉역점",
  starts_at: "2026-11-23T00:00:00+09:00",
  ends_at: "2026-12-31T23:59:59+09:00",
  is_active: true,
};

describe("수험생 할인 숫자 — 대표님 말씀 그대로", () => {
  it("주5회: 3개월 값(54만 원)으로 4개월 · 한 달 13만 5천 원 · 88만 원보다 34만 원 덜 · 증정 6만 원 · 총 40만 원", () => {
    const [plus, one] = examOptions(PROMO, REG, "주5회");
    expect(plus.product.id).toBe("p1");
    expect(plus.kind).toBe("plus");
    expect(plus.months).toBe(4);
    expect(plus.baseMonths).toBe(3);
    expect(plusLabel(plus)).toBe("3개월 + 1개월 더");
    expect(plus.monthly).toBe(135000);
    expect(plus.normal).toBe(880000);
    expect(plus.saving).toBe(340000);
    expect(plus.gift).toBe(60000);
    expect(plus.benefit).toBe(400000);
    expect(manwon(plus.monthly)).toBe("13만 5천 원");
    expect(manwon(plus.benefit)).toBe("40만 원");

    expect(one.product.id).toBe("p2");
    expect(one.kind).toBe("discount");
    expect(one.months).toBe(1);
    expect(one.offPct).toBe(10);
    expect(one.saving).toBe(22000);
    expect(manwon(one.product.price)).toBe("19만 8천 원");
    expect(manwon(one.saving)).toBe("2만 2천 원");
  });

  it("주3회: 48만 원으로 4개월 · 한 달 12만 원 · 72만 원보다 24만 원 덜 · 총 30만 원 · 1개월 16만 2천 원(1만 8천 원 할인)", () => {
    const [plus, one] = examOptions(PROMO, REG, "주3회");
    expect(plus.monthly).toBe(120000);
    expect(plus.saving).toBe(240000);
    expect(plus.benefit).toBe(300000);
    expect(manwon(plus.monthly)).toBe("12만 원");
    expect(one.offPct).toBe(10);
    expect(manwon(one.product.price)).toBe("16만 2천 원");
    expect(manwon(one.saving)).toBe("1만 8천 원");
  });

  it("행사 상품은 일반 목록에서 빠진다", () => {
    expect([...REG, ...PROMO].filter((p) => !isPromoProduct(p))).toHaveLength(REG.length);
  });

  it("꺼 둔 상품은 안 보인다 · 같은 값 일반권이 없으면 「4개월」", () => {
    const off = PROMO.map((p) => (p.id === "p2" ? { ...p, is_active: false } : p));
    expect(examOptions(off, REG, "주5회").map((o) => o.product.id)).toEqual(["p1"]);
    const [plus] = examOptions(PROMO, [], "주5회");
    expect(plus.kind).toBe("plus");
    expect(plusLabel(plus)).toBe("4개월");
  });
});

describe("돈 말하기", () => {
  it.each([
    [540000, "54만 원"],
    [135000, "13만 5천 원"],
    [1580000, "158만 원"],
    [135500, "13만 5,500원"],
    [8000, "8천 원"],
    [2500, "2,500원"],
    [0, "0원"],
  ])("%d → %s", (n, s) => expect(manwon(n)).toBe(s));
});

describe("행사 기간 · 지점", () => {
  it("기간 안 · 켜짐만 열림", () => {
    expect(isCampaignOpen(CAMP, new Date("2026-11-30T22:00:00+09:00"))).toBe(true);
    expect(isCampaignOpen(CAMP, new Date("2026-12-31T23:59:00+09:00"))).toBe(true);
    expect(isCampaignOpen(CAMP, new Date("2027-01-01T00:00:01+09:00"))).toBe(false);
    expect(isCampaignOpen(CAMP, new Date("2026-11-22T23:00:00+09:00"))).toBe(false);
    expect(isCampaignOpen({ ...CAMP, is_active: false }, new Date("2026-11-30T22:00:00+09:00"))).toBe(false);
  });

  it("선릉역점 회원에게만 · 코치진은 미리 본다", () => {
    const now = new Date("2026-11-30T22:00:00+09:00");
    expect(pickExamCampaign([CAMP], "153복싱짐 선릉역점", { now })?.key).toBe("exam_2026");
    expect(pickExamCampaign([CAMP], "153복싱짐 잠실점", { now })).toBeNull();
    expect(pickExamCampaign([CAMP], "153본사", { now, isStaff: true })?.key).toBe("exam_2026");
    expect(pickExamCampaign([{ ...CAMP, proof_type: "student_id" }], "153복싱짐 선릉역점", { now })).toBeNull();
  });

  it("끝나는 날 글 · 못 받는 까닭 글", () => {
    expect(campaignEndText(CAMP)).toBe("12월 31일까지");
    expect(blockText(null, CAMP)).toBeNull();
    expect(blockText("branch", CAMP)).toBe("선릉역점 회원만 받을 수 있어요");
    expect(blockText("used", CAMP)).toContain("받으셨어요");
    expect(blockText("proof", CAMP)).toContain("수험표");
  });
});

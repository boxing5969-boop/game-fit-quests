import { describe, expect, it } from "vitest";
import { NAVER_BRANCH, isNaverPay, naverProducts, naverStatusText, naverTodo, validateNaverForm, dayText, type NaverForm } from "./naverPay";

describe("isNaverPay", () => {
  it("/naver 경로와 ?naver=1 둘 다 네이버 길", () => {
    expect(isNaverPay("", "/naver")).toBe(true);
    expect(isNaverPay("", "/naver/")).toBe(true);
    expect(isNaverPay("?naver=1", "/")).toBe(true);
    expect(isNaverPay("?a=2&naver=1", "/signup")).toBe(true);
    expect(isNaverPay("?naver=0", "/signup")).toBe(false);
    expect(isNaverPay("", "/signup")).toBe(false);
    expect(isNaverPay("", "/naverx")).toBe(false);
  });
});

describe("naverProducts", () => {
  it("선릉 · 켜진 · 행사 아닌 수강권만, 순서대로", () => {
    const rows = [
      { id: "b", name: "주5회 1개월", price: 220000, duration_days: 30, category: "membership", sort_order: 2 },
      { id: "a", name: "주3회 1개월", price: 180000, duration_days: 30, category: "membership", sort_order: 1 },
      { id: "l", name: "락카 1개월", price: 10000, duration_days: 30, category: "locker" },
      { id: "p", name: "수험생", price: 1, duration_days: 30, category: "membership", promo: "exam" },
      { id: "o", name: "칠금", price: 1, duration_days: 30, branch_name: "153복싱짐 칠금점" },
      { id: "x", name: "꺼짐", price: 1, duration_days: 30, is_active: false },
      { id: "s", name: "선릉", price: 1, duration_days: 30, branch_name: NAVER_BRANCH, sort_order: 3 },
    ];
    expect(naverProducts(rows).map((r) => r.id)).toEqual(["a", "b", "s"]);
  });
});

describe("validateNaverForm", () => {
  const ok: NaverForm = { bookerName: "홍길동", bookerPhone: "010-1234-5678", productId: "a", paidOn: "2026-12-10", bookingNo: "" };
  it("맞으면 빈 글", () => expect(validateNaverForm(ok, "2026-12-11")).toBe(""));
  it("앞날 · 너무 지난 날은 막는다", () => {
    expect(validateNaverForm({ ...ok, paidOn: "2026-12-12" }, "2026-12-11")).not.toBe("");
    expect(validateNaverForm({ ...ok, paidOn: "2026-10-01" }, "2026-12-11")).not.toBe("");
  });
  it("번호 · 수강권이 없으면 막는다", () => {
    expect(validateNaverForm({ ...ok, bookerPhone: "010" }, "2026-12-11")).not.toBe("");
    expect(validateNaverForm({ ...ok, productId: "" }, "2026-12-11")).not.toBe("");
  });
});

describe("글", () => {
  it("상태 글", () => {
    expect(naverStatusText({ status: "matched", reject_reason: null, membership_end: "2027-01-10" })?.body).toContain("1월 10일");
    expect(naverStatusText({ status: "cancelled", reject_reason: null, membership_end: null })).toBeNull();
    expect(naverStatusText(null)).toBeNull();
  });
  it("날짜 글", () => expect(dayText("2026-12-01")).toBe("12월 1일"));
  it("할 일 수", () => {
    expect(
      naverTodo([
        { status: "waiting", broj_status: null },
        { status: "matched", broj_status: "failed" },
        { status: "matched", broj_status: "desk" },
        { status: "matched", broj_status: "done" },
        { status: "matched", broj_status: null },
      ]),
    ).toEqual({ waiting: 1, broj: 2, total: 3 });
  });
});

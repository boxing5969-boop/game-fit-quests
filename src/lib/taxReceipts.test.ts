import { describe, expect, it } from "vitest";
import {
  accountantText, buyerNoToSave, cashGroups, dLeftText, groupState, payClass, receiptDue, receiptError, receiptMessage, saleKey,
  shiftDue, summarizeTaxMonth, taxDues, validBizNo, watchMessages, type SaleMark, type TaxReceipt, type TaxSaleRow,
} from "./taxReceipts";
import { isHoliday } from "./krHolidays";

const row = (p: Partial<TaxSaleRow>): TaxSaleRow => ({ day: "2026-12-28", member: "김회원", product: "운동복", amount: 30_000, method: "현금", ...p });
const mark = (p: Partial<SaleMark>): SaleMark => ({ key: "k", state: "receipt", amount: 100_000, receipt_id: "r", note: "", ...p });
const rec = (p: Partial<TaxReceipt>): TaxReceipt => ({
  id: "r", kind: "cash_biz", issued_on: "2026-12-28", amount: 2_835_000, buyer_name: "단체", buyer_no: "1234567891", approval_no: "Z1",
  memo: "", status: "issued", canceled_on: null, cancel_no: "", covered: 4_050_000, covered_n: 25, ...p,
});

describe("현금 매출 묶기", () => {
  it("결제수단 갈래", () => {
    expect(payClass("계좌이체")).toBe("cash");
    expect(payClass("이체")).toBe("cash");
    expect(payClass("카드")).toBe("card");
    expect(payClass("카드 + 이체")).toBe("mixed");
    expect(payClass("네이버페이")).toBe("etc");
    expect(payClass("현금", "app")).toBe("app");
  });
  it("한 번 결제를 상품마다 나눠 적어도 한 건으로 묶어 10만 원을 본다", () => {
    const g = cashGroups([row({}), row({ product: "붕대", amount: 10_000 }), row({ product: "락카" }), row({ product: "글러브", member: "김 회원" })]);
    expect(g).toHaveLength(1);
    expect(g[0].amount).toBe(100_000);
    expect(g[0].products).toHaveLength(4);
    expect(groupState(g[0], undefined)).toBe("must");
  });
  it("99,999원은 달라고 하면 · 카드는 대상 아님 · 환불로 0이면 뺀다", () => {
    expect(groupState(cashGroups([row({ amount: 99_999 })])[0], undefined)).toBe("ask");
    expect(cashGroups([row({ method: "카드", amount: 500_000 })])).toEqual([]);
    expect(cashGroups([row({ amount: 200_000 }), row({ amount: -200_000 })])).toEqual([]);
  });
  it("끊은 뒤 같은 날 더 받으면 다시 안 끊음으로", () => {
    const [g] = cashGroups([row({ amount: 100_000 })]);
    expect(groupState(g, mark({}))).toBe("done");
    expect(groupState(g, mark({ state: "skip" }))).toBe("skip");
    expect(groupState({ ...g, amount: 150_000 }, mark({}))).toBe("must");
  });
  it("열쇠는 날짜 | 이름(띄어쓰기 무시)", () => expect(saleKey({ day: "2026-12-28", member: "김 회원" })).toBe("2026-12-28|김회원"));
  it("받은 날 + 5일 · 해 넘김", () => {
    expect(receiptDue("2026-12-28")).toBe("2027-01-02");
    expect([dLeftText(3), dLeftText(0), dLeftText(-2)]).toEqual(["3일 남음", "오늘까지", "2일 지남"]);
  });
});

describe("세금 달력", () => {
  it("쉬는 날이면 다음 평일", () => {
    expect(shiftDue("2027-01-10")).toBe("2027-01-11"); // 일요일
    expect(shiftDue("2027-10-10", isHoliday)).toBe("2027-10-12"); // 일 → 한글날 대체공휴일 월 → 화
    expect(shiftDue("2027-02-10", isHoliday)).toBe("2027-02-10"); // 설 대체공휴일 다음 날 수요일
  });
  it("12월 말부터 다섯 달 — 원천세 달마다 · 2월 사업장현황 · 5월 종소세", () => {
    const d = taxDues("2026-12-28", "2027-05-31", isHoliday);
    expect(d.map((x) => x.key)).toEqual(["wht:2027-01", "prep:2027-01", "ask:2027-01", "exempt:2027-02", "wht:2027-02", "wht:2027-03", "wht:2027-04", "wht:2027-05", "income:2027-05"]);
    expect(d[0].desc).toContain("12월");
    expect(d.find((x) => x.key === "exempt:2027-02")?.desc).toContain("2026년");
  });
  it("앞달 10일이 밀려 아직 안 지났으면 보인다", () => expect(taxDues("2027-10-11", "2027-10-31", isHoliday)[0]?.due).toBe("2027-10-12"));
});

describe("장부", () => {
  it("사업자번호 끝자리 검사", () => {
    expect(validBizNo("386-93-01870")).toBe(true);
    expect(validBizNo("386-93-01871")).toBe(false);
    expect(validBizNo("38693")).toBe(false);
  });
  it("휴대폰은 뒤 4자리만 남긴다", () => {
    expect(buyerNoToSave("cash_personal", "010-1234-5678")).toBe("5678");
    expect(buyerNoToSave("cash_biz", "386-93-01870")).toBe("3869301870");
    expect(buyerNoToSave("cash_self", "010-000-1234")).toBe("");
  });
  it("검사 말", () => {
    const ok = { kind: "cash_biz" as const, amount: 1, no: "3869301870", approval: "Z", day: "2026-12-28", today: "2026-12-28" };
    expect(receiptError(ok)).toBeNull();
    expect(receiptError({ ...ok, no: "1" })).toContain("사업자번호");
    expect(receiptError({ ...ok, approval: " " })).toContain("승인번호");
    expect(receiptError({ ...ok, day: "2026-12-29" })).toContain("오지 않은");
    expect(receiptError({ ...ok, kind: "cash_self", no: "" })).toBeNull();
  });
  it("보낼 글", () => {
    const t = receiptMessage(rec({ buyer_no: "3869301870" }), "153복싱짐 선릉역점");
    expect(t).toContain("2,835,000원에 대한 현금영수증(지출증빙용)을 12월 28일");
    expect(t).toContain("386-93-01870");
    expect(receiptMessage(rec({ kind: "invoice" }), "점")).toContain("전자계산서(면세)를");
  });
  it("달 정리 · 세무 글에는 회원 이름이 없다", () => {
    const rows = [row({ method: "카드", amount: 500_000 }), row({ member: "박비밀", amount: 150_000 }), row({ member: "앱", src: "app", method: "", amount: 90_000 })];
    const s = summarizeTaxMonth(rows, new Map(), [rec({}), rec({ id: "c", status: "canceled", amount: 1 })]);
    expect([s.card, s.cash, s.app, s.total, s.receipts, s.receiptsN, s.mustSum]).toEqual([500_000, 150_000, 90_000, 740_000, 2_835_000, 1, 150_000]);
    const t = accountantText({ branch: "점", month: "2026-12", s, receipts: [rec({})] });
    expect(t).toContain("아직 안 끊은 10만 원 이상 현금 매출 1건 150,000원");
    expect(t).not.toContain("박비밀");
  });
});

describe("알림", () => {
  const base = { today: "2026-12-29", branchShort: "선릉역점", marks: new Map<string, SaleMark>(), dues: [], doneDues: new Set<string>(), todos: [], sent: new Set<string>() };
  const groups = cashGroups([row({ amount: 150_000 }), row({ amount: 120_000, day: "2026-12-20", member: "늦음" })]);
  it("안 끊은 것은 한 통으로 · 같은 단계는 한 번만", () => {
    const m = watchMessages({ ...base, groups });
    expect(m).toHaveLength(1);
    expect(m[0].title).toContain("2건");
    expect(m[0].body).toContain("4일 지남");
    expect(watchMessages({ ...base, groups, sent: new Set(m[0].keys) })).toEqual([]);
    expect(watchMessages({ ...base, today: "2027-01-01", groups, sent: new Set(m[0].keys) })).toHaveLength(1); // 하루 남음 단계
  });
  it("알림 글에 회원 이름이 없다", () => expect(JSON.stringify(watchMessages({ ...base, groups }).map((m) => [m.title, m.body]))).not.toContain("늦음"));
  it("달력은 일주일 전 · 하루 전 · 끝낸 것은 조용히", () => {
    const dues = taxDues("2027-02-01", "2027-02-28");
    const at = (today: string, done: string[] = []) => watchMessages({ ...base, today, groups: [], dues, doneDues: new Set(done) }).length;
    expect(at("2027-02-02")).toBe(0);
    expect(at("2027-02-03")).toBe(2);
    expect(at("2027-02-09", ["wht:2027-02"])).toBe(1);
    expect(at("2027-02-11")).toBe(0);
  });
});

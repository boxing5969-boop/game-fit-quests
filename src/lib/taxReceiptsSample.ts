/** 세금 · 영수증 예시 자료 — /office?tab=sales&view=tax&demo=1 (지어낸 이름 · 번호, 서버를 부르지 않는다) */
import type { BizEntry } from "./bizLedger";
import type { YearRaw } from "./taxYear";
import { addDay, saleKey, type SaleMark, type TaxReceipt, type TaxSaleRow } from "./taxReceipts";

export function taxSample(today: string) {
  const r = (back: number, member: string, product: string, amount: number, method: string): TaxSaleRow => ({ day: addDay(today, -back), member, product, amount, method });
  const rows: TaxSaleRow[] = [
    r(0, "예시 하나", "복싱 12온스 글러브", 30_000, "현금"),
    r(0, "예시 하나", "복싱 붕대", 10_000, "현금"),
    r(0, "예시 하나", "운동복 3개월", 30_000, "현금"),
    r(0, "예시 하나", "개인락커 3개월", 30_000, "현금"),
    r(4, "예시 둘", "주3회 기간권 1개월", 180_000, "계좌이체"),
    r(6, "예시 셋", "운동복 3개월", 30_000, "현금"),
    r(8, "예시 단체", "단체 수강권", 1_620_000, "계좌이체"),
    r(2, "예시 넷", "무제한 3개월", 540_000, "카드"),
    r(9, "예시 다섯", "PT 20회", 1_000_000, "카드"),
  ];
  const receipts: TaxReceipt[] = [
    {
      id: "demo-1", kind: "cash_biz", issued_on: today, amount: 1_134_000, buyer_name: "예시 단체", buyer_no: "1234567891", approval_no: "Z00000001",
      memo: "70% 먼저 받음", status: "issued", canceled_on: null, cancel_no: "", covered: 1_620_000, covered_n: 1,
    },
  ];
  const marks: SaleMark[] = [{ key: saleKey(rows[6]), state: "receipt", amount: 1_620_000, receipt_id: "demo-1", note: "" }];
  return {
    rows,
    home: { since: "2026-12-01", marks, receipts, done: [] as string[], todos: [{ id: "demo-t", title: "예시 단체 잔금 30% 영수증", due_on: addDay(today, 40), memo: "486,000원" }] },
  };
}

/** 신고 준비 예시 — 1년치(지어낸 금액) */
export function taxYearSample(year: number, months: readonly string[]) {
  const e = (month: string, cat: string, amount: number): BizEntry => ({
    id: `${month}-${cat}`, day: `${month}-10`, month, kind: "out", cat, amount, n: 1, party: "", memo: "", account: "", staff_id: null, staff_name: null, wht: null, source: "summary",
  });
  const raw: YearRaw = {
    sales: months.map((month, i) => ({
      month,
      rows: [
        { day: `${month}-05`, member: "예시 회원", product: "기간권", amount: 8_000_000 + i * 150_000, method: "카드" },
        { day: `${month}-12`, member: "예시 회원", product: "기간권", amount: 540_000, method: "", src: "app" },
        ...(i === 2 ? [{ day: `${month}-20`, member: "", product: "예시 단체 정산", amount: 900_000, method: "이체" }] : []),
        ...(i === 5 ? [{ day: `${month}-24`, member: "예시 여섯", product: "기간권 1개월", amount: 50_000, method: "현금" }] : []),
        ...(i % 3 === 1 ? [{ day: `${month}-25`, member: "예시 회원", product: "기간권 환불", amount: -180_000, method: "카드" }] : []),
      ],
    })),
    costs: months.map((month, i) => ({
      month,
      entries: i === 11 ? [] : [e(month, "brent", 2_000_000), e(month, "butil", 400_000 + i * 5_000), ...(i === 10 ? [] : [e(month, "bpay", 3_000_000)]), e(month, "bad", 300_000)],
    })),
  };
  return { raw, home: { since: `${year}-12-01`, marks: [] as SaleMark[], receipts: [] as TaxReceipt[], done: [] as string[], todos: [] } };
}

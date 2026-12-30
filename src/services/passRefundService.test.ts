import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { paidPassesOf, type RawPaidOrder } from "./passRefundService";

const item = (o: Record<string, unknown> = {}) => ({
  kind: "membership",
  product_name: "주5회 기간권 5개월",
  amount: "772000",
  start_date: "2026-12-22",
  end_date: "2027-05-21",
  prev_end: "2026-12-21",
  applied_at: "2026-12-11T03:00:00Z",
  reverted_at: null,
  ...o,
});
const order = (o: Partial<RawPaidOrder> = {}): RawPaidOrder => ({
  product_name: "주5회 기간권 5개월 외 1건",
  amount: 872000,
  duration_days: 150,
  paid_at: "2026-12-11T03:00:00Z",
  os_start: "2026-12-22",
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payment_order_items: [item() as any],
  ...o,
});

describe("앱에서 결제한 수강권 고르기", () => {
  it("장바구니 — 수강권 줄의 금액만 (운동복 · 락카는 뺀다) · 주문을 두 번 세지 않는다", () => {
    const rows = [order({ payment_order_items: [item(), item({ kind: "locker", amount: 50000 }), item({ kind: "sportswear", amount: 50000 })] })];
    expect(paidPassesOf(rows)).toEqual([
      { name: "주5회 기간권 5개월", amount: 772000, start: "2026-12-22", end: "2027-05-21", prevEnd: "2026-12-21", paidAt: "2026-12-11T03:00:00Z" },
    ]);
  });

  it("되돌린(취소된) 줄 · 아직 반영 전인 줄은 뺀다", () => {
    expect(paidPassesOf([order({ payment_order_items: [item({ reverted_at: "2026-12-12T00:00:00Z" })] })])).toEqual([]);
    expect(paidPassesOf([order({ payment_order_items: [item({ applied_at: null, start_date: null, end_date: null })] })])).toEqual([]);
  });

  it("항목이 없는 예전 주문 — 기간이 있으면 수강권 · 시작일은 153OS 날짜, 없으면 결제한 날(한국 날짜)", () => {
    const old = { product_name: "수험생 주5회 3개월+1개월", amount: 540000, duration_days: 120, payment_order_items: [] };
    expect(paidPassesOf([order({ ...old, os_start: "2026-12-14" })])[0]).toMatchObject({ amount: 540000, start: "2026-12-14", end: "2027-04-12" });
    expect(paidPassesOf([order({ ...old, os_start: null, paid_at: "2026-12-13T16:00:00Z" })])[0].start).toBe("2026-12-14");
  });

  it("PT · 용품(기간 0일) · 0원 주문은 수강권이 아니다", () => {
    expect(paidPassesOf([order({ product_name: "개인 PT 20회", amount: 978000, duration_days: 0, payment_order_items: [] })])).toEqual([]);
    expect(paidPassesOf([order({ amount: 0, payment_order_items: null })])).toEqual([]);
  });
});

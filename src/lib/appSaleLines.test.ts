import { describe, expect, it } from "vitest";
import { saleDayKst, saleLines, saleNeedsRetry } from "../../supabase/functions/_shared/appSaleLines";

describe("앱 결제 → 153OS 매출 줄", () => {
  it("장바구니 항목마다 한 줄 · 수강권/물품 나눔 · 0원 빼기", () => {
    const lines = saleLines({ id: "o", amount: 100000 }, [
      { kind: "membership", product_name: "주3회 기간권 1개월", amount: 174000 },
      { kind: "sportswear", product_name: "운동복 1개월", amount: 10000 },
      { kind: "locker", product_name: "락카", amount: 0 },
    ]);
    expect(lines).toEqual([
      { product: "주3회 기간권 1개월", category: "수강권", amount: 174000 },
      { product: "운동복 1개월", category: "물품", amount: 10000 },
    ]);
  });
  it("항목 없는 주문은 주문 한 줄 · 이름으로 물품 판단", () => {
    expect(saleLines({ id: "o", product_name: "개인 PT 20회", amount: 978000 }, [])).toEqual([
      { product: "개인 PT 20회", category: "수강권", amount: 978000 },
    ]);
    expect(saleLines({ id: "o", product_name: "MOU 풀세트 (글러브·붕대·운동복·락카)", amount: 100000 }, [])[0].category).toBe("물품");
  });
  it("한국 날짜 — 밤 11시 결제는 그날", () => {
    expect(saleDayKst("2026-12-22T13:32:44.909Z")).toBe("2026-12-22");
    expect(saleDayKst("2026-12-22T15:10:00Z")).toBe("2026-12-23");
  });
  it("다시 넣을지", () => {
    expect(saleNeedsRetry(undefined)).toBe(true);
    expect(saleNeedsRetry("err:timeout")).toBe(true);
    expect(saleNeedsRetry("ok")).toBe(false);
    expect(saleNeedsRetry("skipped:broj_has_it")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { matchSales, productKey, type MatchRow } from "../../supabase/functions/_shared/saleMatch.ts";

// 시험용 날짜 · 금액은 모두 지어낸 것
const row = (day: string, product: string, amount: number): MatchRow => ({ day, product, amount });

describe("상품 이름 짝짓기", () => {
  it("앱 · 브로제이 이름이 달라도 같은 상품", () => {
    const same = [
      ["주5회 기간권 5개월", "153복싱짐 프리미엄 무제한 5개월 수강권+운동복5개월 서비스", "m5:5"],
      ["주3회 기간권 1개월", "153복싱짐 1개월 주3회 기간권", "m3:1"],
      ["153 복싱짐 프리미엄 1년 무제한 회원권", "153복싱짐 프리미엄 무제한 12개월 수강권", "m5:12"],
      ["개인 PT 20회", "퍼스널 트레이닝 20회권", "pt:20"],
      ["락카 3개월", "개인락커 3개월", "locker:3"],
      ["운동복 (1개월)", "운동복 1개월", "wear:1"],
    ];
    for (const [app, desk, key] of same) expect([productKey(app), productKey(desk)]).toEqual([key, key]);
  });
  it("세트 · 모르는 이름은 짝짓지 않는다", () => {
    for (const n of ["MOU 풀세트 (글러브·붕대·운동복·락카)", "복싱 붕대", "복싱 12온스 글러브", "수강권", "개인 PT"]) expect(productKey(n)).toBeNull();
  });
});

describe("앱 결제 ↔ 체육관 줄 짝짓기", () => {
  it("금액이 그대로면 exact · 조금 다르거나 늦게 적은 줄이면 exact 가 아니다 · 짝이 없으면 나오지 않는다", () => {
    const pass = row("2026-12-03", "주3회 기간권 1개월", 180000);
    const pt = row("2026-12-05", "개인 PT 10회", 700000);
    const wear = row("2026-12-06", "운동복 1개월", 10000);
    const deskPass = row("2026-12-11", "153복싱짐 1개월 주3회 기간권", 180000);
    const deskPt = row("2026-12-05", "퍼스널 트레이닝 10회권", 690000);
    const deskWear = row("2026-12-07", "운동복 1개월", 10000);
    const found = matchSales([pass, pt, wear, row("2026-12-08", "락카 3개월", 30000)], [deskPass, deskPt, deskWear]);
    expect(found.size).toBe(3);
    expect(found.get(pass)).toEqual({ desk: [deskPass], exact: false });
    expect(found.get(pt)).toEqual({ desk: [deskPt], exact: false });
    expect(found.get(wear)).toEqual({ desk: [deskWear], exact: true });
  });

  it("체육관이 먼저 적은 줄은 부르는 쪽이 정한 날까지만 본다", () => {
    const app = [row("2026-12-10", "락카 1개월", 10000)];
    const desk = [row("2026-12-08", "개인락커 1개월", 10000)];
    expect(matchSales(app, desk).size).toBe(1);
    expect(matchSales(app, desk, 1).size).toBe(0);
  });
});

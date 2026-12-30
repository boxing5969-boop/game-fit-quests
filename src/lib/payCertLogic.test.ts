import { describe, expect, it } from "vitest";
import { buildRows, productKey } from "../../supabase/functions/member-pay-cert/logic.ts";

// 시험용 날짜 · 금액은 모두 지어낸 것
const line = (day: string, product: string, amount: number) => ({ day, product, amount, method: "카드" });
const run = (app: unknown[], broj: unknown[]) => buildRows({ from: "2026-12-01", to: "2026-12-31", src: "broj", app, broj });
const SET = [
  line("2026-12-04", "개인락커 3개월", 30000),
  line("2026-12-04", "운동복 3개월", 30000),
  line("2026-12-04", "복싱 붕대", 10000),
  line("2026-12-04", "복싱 12온스 글러브", 30000),
];

describe("결제 확인서 — 같은 결제는 한 번만", () => {
  it("용품 세트 — 체육관이 네 줄로 나눠 적어도 한 번 (10만원이 20만원이 되지 않는다)", () => {
    const pass = line("2026-12-04", "153복싱짐 프리미엄 무제한 3개월 수강권", 540000);
    const r = run([line("2026-12-04", "MOU 풀세트 (글러브·붕대·운동복·락카)", 100000)], [pass, ...SET]);
    expect(r).toMatchObject({ total: 640000, appMerged: 1 });
    expect(r.rows.some((x) => x.tag === "앱 결제")).toBe(false);
  });

  it("세트의 합이 맞지 않으면 묶지 않는다 · 수강권 · PT 줄은 세트에 넣지 않는다", () => {
    expect(run([line("2026-12-04", "MOU 풀세트", 100000)], SET.slice(0, 3)).total).toBe(170000);
    const r = run([line("2026-12-04", "MOU 글러브·붕대 세트", 50000)], [line("2026-12-04", "주3회 기간권 1개월", 40000), line("2026-12-04", "복싱 붕대", 10000)]);
    expect(r).toMatchObject({ total: 100000, appMerged: 0 });
  });

  it("마일리지로 할인받은 결제 — 체육관이 할인 전 값을 적었으면 실제 결제 금액으로", () => {
    const r = run([line("2026-12-05", "주5회 기간권 5개월", 750000)], [line("2026-12-06", "153복싱짐 프리미엄 무제한 5개월 수강권+운동복5개월 서비스", 790000)]);
    expect(r).toMatchObject({ total: 750000, appMerged: 1 });
    expect(run([line("2026-12-09", "개인 PT 20회", 950000)], [line("2026-12-09", "퍼스널 트레이닝 20회권", 1000000)]).total).toBe(950000);
    // 체육관이 조금 적게 적었어도 같은 결제
    expect(run([line("2026-12-09", "개인 PT 20회", 1000000)], [line("2026-12-10", "퍼스널 트레이닝 20회권", 980000)]).total).toBe(1000000);
    // 10% 넘게 다르면 다른 결제
    expect(run([line("2026-12-05", "주5회 기간권 5개월", 600000)], [line("2026-12-05", "프리미엄 무제한 5개월 수강권", 790000)]).total).toBe(1390000);
  });

  it("체육관이 며칠 늦게 적어도 한 번 — 결제한 날은 앱 기록대로", () => {
    const r = run([line("2026-12-03", "주3회 기간권 1개월", 180000)], [line("2026-12-10", "153복싱짐 1개월 주3회 기간권", 180000)]);
    expect(r.rows.map((x) => [x.day, x.amount])).toEqual([["2026-12-03", 180000]]);
    // 2주가 넘으면 다음 결제로 본다 · 앱 결제보다 먼저 적힌 줄은 그 전 등록이다
    expect(run([line("2026-12-03", "주3회 기간권 1개월", 180000)], [line("2026-12-20", "153복싱짐 1개월 주3회 기간권", 180000)]).total).toBe(360000);
    expect(run([line("2026-12-20", "주3회 기간권 1개월", 180000)], [line("2026-12-08", "153복싱짐 1개월 주3회 기간권", 180000)]).total).toBe(360000);
    // PT 는 횟수로 써서 두 주 안에 또 살 수 있다
    expect(run([line("2026-12-03", "개인 PT 10회", 600000)], [line("2026-12-14", "퍼스널 트레이닝 10회권", 600000)]).total).toBe(1200000);
  });

  it("장바구니 — 같은 금액 두 줄도 하나씩만 짝짓는다 · 체육관에 한 줄뿐이면 나머지는 남는다", () => {
    const app = [line("2026-12-15", "주3회 기간권 3개월", 470000), line("2026-12-15", "락카 3개월", 30000), line("2026-12-15", "운동복 3개월", 30000)];
    const desk = [line("2026-12-15", "153복싱짐 주3회 기간권 3개월", 470000), line("2026-12-15", "개인락커 3개월", 30000), line("2026-12-15", "운동복 3개월", 30000)];
    expect(run(app, desk)).toMatchObject({ total: 530000, appMerged: 3 });
    expect(run(app, desk.slice(0, 2))).toMatchObject({ total: 530000, appMerged: 2 });
    // 체육관에 운동복 줄만 있으면 락카가 앱 줄로 남는다(값이 같아도 이름이 바뀌지 않는다)
    expect(run(app.slice(1), desk.slice(2)).rows.map((x) => x.product).sort()).toEqual(["락카 3개월", "운동복 3개월"]);
  });

  it("체육관에 없는 앱 결제는 그대로 · 환불 줄은 짝짓지 않고 뺀다 · 기간 밖은 자른다", () => {
    expect(run([line("2026-12-11", "수험생 주5회 1개월 (10% 할인)", 198000)], [])).toMatchObject({ total: 198000, appMerged: 0 });
    const r = run([line("2026-12-10", "락카 5개월", 50000)], [line("2026-12-10", "개인락커 5개월", 50000), line("2026-12-20", "개인락커 5개월", -37000)]);
    expect(r.total).toBe(13000);
    expect(run([line("2026-11-30", "락카 1개월", 10000)], [line("2027-01-01", "개인락커 1개월", 10000)]).rows).toEqual([]);
  });
});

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

import { describe, expect, it } from "vitest";
import { passRefund, type PaidPass, type PassRequest } from "./passRefund";

const pass = (o: Partial<PaidPass> = {}): PaidPass => ({
  name: "주5회 기간권 5개월",
  amount: 790_000,
  start: "2026-12-02",
  end: "2027-05-01",
  prevEnd: null,
  paidAt: "2026-12-02T03:00:00Z",
  ...o,
});
const req = (o: Partial<PassRequest> & { processed_at: string }): PassRequest => ({
  type: "hold",
  status: "approved",
  hold_days: null,
  created_at: o.processed_at,
  ...o,
});
const run = (o: Partial<Parameters<typeof passRefund>[0]> = {}) =>
  passRefund({ passes: [pass()], requests: [], memEnd: "2027-05-01", today: "2026-12-31", ...o });

describe("환불 예상액 — 이번 수강권만", () => {
  it("대표님이 보내신 환불 안내와 같은 셈 — 11/12 시작 · 12/7 환불 = 25일분 183,333원 · 위약금 79,000원", () => {
    const r = run({ passes: [pass({ start: "2026-11-12", end: "2027-04-11", paidAt: "2026-10-29T03:00:00Z" })], memEnd: "2027-04-11", today: "2026-12-07" });
    expect(r?.lines[0]).toMatchObject({ elapsedDays: 25, usedNormal: 183_333, penalty: 79_000, refund: 527_667 });
    const b = run({ passes: [pass({ start: "2026-10-14", end: "2027-03-13", paidAt: "2026-09-29T03:00:00Z" })], memEnd: "2027-03-13", today: "2026-12-07" });
    expect(b?.lines[0]).toMatchObject({ elapsedDays: 54, usedNormal: 396_000, penalty: 79_000, refund: 315_000 });
  });

  it("앱에서 결제한 수강권이 없으면(PT · 용품 · 데스크 결제) 숫자를 보이지 않는다", () => {
    expect(run({ passes: [] })).toBeNull();
  });

  it("끝난 수강권은 넣지 않는다 — 지금 기간이 앱 결제가 아니면 숫자 없음", () => {
    const old = [
      pass({ amount: 180_000, start: "2026-11-26", end: "2026-12-25", paidAt: "2026-11-23T03:00:00Z" }),
      pass({ amount: 220_000, start: "2026-10-23", end: "2026-11-21", paidAt: "2026-10-23T03:00:00Z" }),
    ];
    expect(run({ passes: old, memEnd: "2027-01-14" })).toBeNull();
    // 지난 수강권이 있어도 이번 것만
    const r = run({ passes: [pass(), ...old] });
    expect(r?.lines).toHaveLength(1);
    expect(r?.paid).toBe(790_000);
  });

  it("수강권이 끝났거나 없으면 숫자 없음 · 마지막 날까지는 센다", () => {
    expect(run({ memEnd: null })).toBeNull();
    expect(run({ memEnd: "2026-12-30" })).toBeNull();
    expect(run({ passes: [pass({ start: "2026-12-02", end: "2026-12-31", amount: 220_000 })], memEnd: "2026-12-31" })?.refund).toBe(0);
  });

  it("만료일이 결제 기록보다 며칠 넘게 이르면(데스크에서 정리한 수강권) 숫자 없음 · 하루 이틀 차이는 괜찮다", () => {
    expect(run({ memEnd: "2027-01-10" })).toBeNull();
    expect(run({ memEnd: "2027-04-29" })?.paid).toBe(790_000);
  });

  it("환불 · 양도가 승인되면 그 전에 결제한 수강권은 뺀다 — 그 뒤에 새로 결제한 것은 센다", () => {
    for (const type of ["refund", "transfer"]) {
      const done = req({ type, processed_at: "2026-12-20T03:00:00Z" });
      expect(run({ requests: [done] })).toBeNull();
      expect(run({ requests: [done], passes: [pass(), pass({ paidAt: "2026-12-21T03:00:00Z", start: "2026-12-21", end: "2027-05-20" })], memEnd: "2027-05-20" })?.lines).toHaveLength(1);
      expect(run({ requests: [{ ...done, status: "pending" }] })?.paid).toBe(790_000);
    }
  });
});

describe("환불 예상액 — 1개월 정상가 (2026-12-31 대표님 「추천대로」)", () => {
  it("주3회는 18만원, 그 밖은 22만원 ÷ 30 — 약관 · 결제 전 안내표 · 경영리포트와 같은 값", () => {
    const at = (name: string) => run({ passes: [pass({ name, amount: 669_000, start: "2026-11-11", end: "2027-04-10", paidAt: "2026-11-09T03:00:00Z" })], memEnd: "2027-04-10" })?.lines[0];
    expect(at("주3회 기간권 5개월")).toMatchObject({ elapsedDays: 50, usedNormal: 300_000, penalty: 66_900, refund: 302_100 });
    expect(at("수험생 주3회 3개월+1개월 (글러브·붕대 증정)")?.usedNormal).toBe(300_000);
    expect(at("주5회 기간권 5개월")?.usedNormal).toBe(366_667);
    expect(at("153 복싱짐 프리미엄 1년 무제한 회원권")?.usedNormal).toBe(366_667);
  });
});

describe("환불 예상액 — 결제한 지 7일 안 · 시작 전은 위약금 없음", () => {
  const soon = (paidAt: string, start = "2027-01-05") => run({ passes: [pass({ paidAt, start, end: "2027-06-04" })], memEnd: "2027-06-04" });
  it("7일째까지는 전액 · 8일째부터 10%", () => {
    expect(soon("2026-12-24T03:00:00Z")).toMatchObject({ refund: 790_000, loss: 0, lines: [{ noPenalty: true, penalty: 0 }] });
    expect(soon("2026-12-23T03:00:00Z")).toMatchObject({ refund: 711_000, loss: 79_000, lines: [{ noPenalty: false }] });
  });
  it("결제한 날은 한국 날짜로 — 12/23 밤 11시 30분은 8일째, 자정을 넘기면 7일째", () => {
    expect(soon("2026-12-23T14:30:00Z")?.loss).toBe(79_000);
    expect(soon("2026-12-23T15:00:00Z")?.loss).toBe(0);
  });
  it("오늘 시작했거나 이미 다니면 7일 안이어도 그대로", () => {
    expect(soon("2026-12-30T03:00:00Z", "2026-12-31")).toMatchObject({ refund: 711_000, lines: [{ noPenalty: false }] });
    expect(soon("2026-12-28T03:00:00Z", "2026-12-28")?.lines[0]).toMatchObject({ elapsedDays: 3, penalty: 79_000 });
  });
});

describe("환불 예상액 — 홀딩", () => {
  it("이미 지나간 홀딩 날만 이용일수에서 뺀다", () => {
    const hold = req({ hold_days: 15, processed_at: "2026-12-05T03:00:00Z" });
    expect(run({ requests: [hold], memEnd: "2027-05-16" })?.lines[0]).toMatchObject({ elapsedDays: 14, held: 15 });
    const fresh = req({ hold_days: 30, processed_at: "2026-12-29T03:00:00Z" });
    expect(run({ requests: [fresh], memEnd: "2027-05-31" })?.lines[0]).toMatchObject({ elapsedDays: 27, held: 2 });
  });

  it("승인일은 한국 날짜로 센다 — 12/28 자정 넘어 승인이면 12/29", () => {
    const hold = req({ hold_days: 7, processed_at: "2026-12-28T15:30:00Z" });
    expect(run({ requests: [hold], memEnd: "2027-05-08" })?.lines[0].held).toBe(2);
  });

  it("회원이 기간을 고른 홀딩은 승인한 날이 아니라 시작하는 날부터 센다", () => {
    const hold = (hold_start: string) => req({ hold_days: 15, hold_start, processed_at: "2026-12-20T03:00:00Z" });
    expect(run({ requests: [hold("2026-12-28")], memEnd: "2027-05-16" })?.lines[0]).toMatchObject({ elapsedDays: 26, held: 3 });
    // 아직 시작하지 않은 홀딩 — 뺄 날이 없다
    expect(run({ requests: [hold("2027-01-10")], memEnd: "2027-05-16" })?.lines[0]).toMatchObject({ elapsedDays: 29, held: 0 });
  });

  it("앞 수강권 때 한 홀딩 · 반려된 홀딩은 이번 수강권에서 빼지 않는다", () => {
    const before = req({ hold_days: 15, processed_at: "2026-11-05T03:00:00Z" });
    const rejected = req({ hold_days: 15, processed_at: "2026-12-05T03:00:00Z", status: "rejected" });
    expect(run({ requests: [before, rejected] })?.lines[0]).toMatchObject({ elapsedDays: 29, held: 0 });
  });

  it("이미 끝난 수강권을 뒤에 한 홀딩으로 되살리지 않는다", () => {
    const ended = pass({ amount: 220_000, start: "2026-11-21", end: "2026-12-20", paidAt: "2026-11-21T03:00:00Z" });
    const later = req({ hold_days: 30, processed_at: "2026-12-25T03:00:00Z" });
    expect(run({ passes: [ended], requests: [later], memEnd: "2027-06-01" })).toBeNull();
  });
});

describe("환불 예상액 — 이어서 결제한 수강권", () => {
  const now = pass({ name: "주5회 기간권 1개월", amount: 220_000, start: "2026-12-03", end: "2027-01-02", paidAt: "2026-12-03T03:00:00Z" });
  const next = pass({ start: "2027-01-03", end: "2027-06-02", prevEnd: "2027-01-02", paidAt: "2026-12-30T03:00:00Z" });

  it("둘 다 앱 결제면 따로 세어 더한다 — 먼저 것이 0원이어도 다음 것은 깎지 않는다", () => {
    const r = run({ passes: [next, now], memEnd: "2027-06-02" });
    expect(r?.lines.map((l) => [l.name, l.elapsedDays, l.refund])).toEqual([
      ["주5회 기간권 1개월", 28, 0],
      ["주5회 기간권 5개월", 0, 790_000],
    ]);
    expect(r).toMatchObject({ paid: 1_010_000, refund: 790_000, loss: 220_000, partial: false });
  });

  it("홀딩하면 다음 수강권 시작도 밀린다 — 날짜가 지나도 아직 안 쓴 것으로 센다", () => {
    const hold = req({ hold_days: 10, processed_at: "2026-12-31T03:00:00Z" });
    const r = run({ passes: [now, next], requests: [hold], memEnd: "2027-06-12", today: "2027-01-08" });
    expect(r?.lines.map((l) => [l.start, l.elapsedDays])).toEqual([
      ["2026-12-03", 28],
      ["2027-01-13", 0],
    ]);
  });

  it("다음 수강권을 쓰는 동안 쉰 날은 다음 수강권에서만 뺀다 — 승인은 지금 수강권 때 했어도", () => {
    const hold = req({ hold_days: 10, hold_start: "2027-01-05", processed_at: "2026-12-31T03:00:00Z" });
    const r = run({ passes: [now, next], requests: [hold], memEnd: "2027-06-12", today: "2027-01-02" });
    expect(r?.lines.map((l) => [l.start, l.elapsedDays, l.held])).toEqual([
      ["2026-12-03", 30, 0],
      ["2027-01-03", 0, 0],
    ]);
    const later = run({ passes: [now, next], requests: [hold], memEnd: "2027-06-12", today: "2027-01-20" });
    expect(later?.lines.map((l) => [l.start, l.elapsedDays, l.held])).toEqual([["2027-01-03", 7, 10]]);
  });

  it("홀딩이 둘이면 쉬는 날짜 순서로 본다 — 먼저 승인한 것이 더 뒤의 홀딩일 수 있다", () => {
    const jan = req({ hold_days: 5, hold_start: "2027-01-20", processed_at: "2026-12-30T04:00:00Z" });
    const now5 = req({ hold_days: 7, hold_start: "2026-12-31", processed_at: "2026-12-31T03:00:00Z" });
    const at = (requests: PassRequest[]) => run({ passes: [now, next], requests, memEnd: "2027-06-14", today: "2027-01-22" })?.lines.map((l) => [l.start, l.elapsedDays, l.held]);
    expect(at([jan, now5])).toEqual([["2027-01-10", 10, 2]]);
    expect(at([now5, jan])).toEqual(at([jan, now5]));
  });

  it("지금 쓰는 것은 데스크 결제 · 다음 것만 앱 결제면 「들어 있지 않은 기간이 있다」고 알린다", () => {
    expect(run({ passes: [next], memEnd: "2027-06-02" })).toMatchObject({ refund: 790_000, partial: true });
    // 앞 수강권이 이미 끝났고 시작일만 뒤로 고른 경우는 빠진 기간이 없다
    expect(run({ passes: [{ ...next, prevEnd: "2026-12-20" }], memEnd: "2027-06-02" })?.partial).toBe(false);
  });

  it("데스크에서 한 달 넘게 이어 등록했으면 알린다 · 며칠 서비스는 알리지 않는다", () => {
    expect(run({ memEnd: "2027-05-23" })?.partial).toBe(false);
    expect(run({ memEnd: "2027-05-31" })?.partial).toBe(true);
  });
});

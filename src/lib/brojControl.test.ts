import { describe, expect, it } from "vitest";
import { brojCounts, brojNextRun, brojRowView, brojRunLine, brojStatusLine, type BrojEntryFull, type BrojOrder, type BrojSettings } from "./brojControl";

const entry = (p: Partial<BrojEntryFull>): BrojEntryFull => ({
  status: "done", note: null, attempts: 0, entered_at: "2026-12-08T01:00:00Z", entered_by: "클로드·예약", customer: null,
  cancel_noticed_at: null, refund_status: null, refund_note: null, refund_attempts: 0, refund_approved_by: null, refund_done_at: null, ...p,
});
const order = (p: Partial<BrojOrder>): BrojOrder => ({
  order_id: "o1", paid_at: "2026-12-08T01:00:00Z", order_status: "paid", product: "주3회 기간권 1개월", amount: 162000,
  name: "가나다", tail: "1234", backfill: false, applied: true, entry: null, ...p,
});
const settings = (p: Partial<BrojSettings>): BrojSettings => ({
  enabled: true, photo_enabled: true, interval_min: 60, refund_mode: "confirm", branch: "153복싱짐 선릉역점",
  go_live_at: "2026-12-07T16:02:13Z", run_requested_at: null, run_requested_by: null, last_run_at: "2026-12-08T02:00:00Z",
  updated_at: null, updated_by: null, ...p,
});

describe("brojRowView", () => {
  it("대기 · 반영 전 · 넣음 · 데스크 · 실패", () => {
    expect(brojRowView(order({}), "confirm")).toMatchObject({ tone: "wait", actions: ["skip"] });
    expect(brojRowView(order({ applied: false }), "confirm").actions).toEqual([]);
    expect(brojRowView(order({ entry: entry({}) }), "confirm").tone).toBe("ok");
    expect(brojRowView(order({ entry: entry({ status: "desk" }) }), "confirm").actions).toEqual(["retry", "skip"]);
    expect(brojRowView(order({ entry: entry({ status: "failed", attempts: 1 }) }), "confirm").label).toContain("1/3");
    expect(brojRowView(order({ entry: entry({ status: "failed", attempts: 3 }) }), "confirm").actions).toContain("retry");
  });
  it("넣은 뒤 취소 — 환불 확인 · 진행 · 끝", () => {
    const c = (r: BrojEntryFull["refund_status"]) => brojRowView(order({ order_status: "canceled", entry: entry({ refund_status: r }) }), "confirm");
    expect(c("wait").actions).toEqual(["refund_ok", "refund_desk"]);
    expect(c("approved").tone).toBe("wait");
    expect(c("done").tone).toBe("ok");
    expect(c(null).label).toContain("다음 회차");
    expect(brojRowView(order({ order_status: "canceled", entry: entry({}) }), "off").label).toContain("데스크");
  });
  it("넣기 전에 취소되면 할 일 없음", () => {
    expect(brojRowView(order({ order_status: "canceled" }), "confirm").actions).toEqual([]);
  });
});

describe("brojCounts · 상태 줄 · 실행 기록", () => {
  it("숫자", () => {
    const n = brojCounts({
      orders: [
        order({}),
        order({ entry: entry({ status: "desk" }) }),
        order({ order_status: "canceled", entry: entry({ refund_status: "wait" }) }),
        order({ order_status: "canceled", entry: entry({ refund_status: "approved" }) }),
      ],
      photos: { wait: 2, withdraw: 1, uploaded: 0 },
    });
    expect(n).toEqual({ wait: 1, desk: 1, refundWait: 1, refundTodo: 1, photos: 3 });
  });
  it("진행 중 · 꺼짐 · 마지막 · 다음 회차(하루 두 번)", () => {
    expect(brojStatusLine(settings({}), true).text).toContain("올리는 중");
    expect(brojStatusLine(settings({ enabled: false, photo_enabled: false, refund_mode: "off" }), false).text).toContain("꺼져");
    // 한국 12/8 오전 11:10 → 다음은 그날 밤 11:12
    expect(brojStatusLine(settings({}), false, Date.parse("2026-12-08T02:10:00Z")).text)
      .toBe("매일 07:12 · 23:12 · 마지막 12/8 오전 11:00 · 다음 12/8 오후 11:12");
    // 한국 12/9 0:00 → 다음은 아침 7:12
    expect(brojStatusLine(settings({}), false, Date.parse("2026-12-08T15:00:00Z")).text).toContain("다음 12/9 오전 7:12");
    expect(brojStatusLine(settings({ last_run_at: null }), false, Date.parse("2026-12-08T02:10:00Z")).text).toContain("첫 회차");
    // 「지금 올리기」 요청이 DB 에 남아 있어도 보여 주지 않는다
    expect(brojStatusLine(settings({ run_requested_at: "2026-12-08T02:30:00Z" }), false, Date.parse("2026-12-08T02:40:00Z")).text).not.toContain("요청");
  });
  it("다음 회차 — 07:12 · 23:12(한국)", () => {
    expect(brojNextRun(Date.parse("2026-12-07T22:11:00Z"))).toBe("2026-12-07T22:12:00.000Z"); // 12/8 07:11 → 07:12
    expect(brojNextRun(Date.parse("2026-12-07T22:12:00Z"))).toBe("2026-12-08T14:12:00.000Z"); // 07:12 이 되면 → 23:12
    expect(brojNextRun(Date.parse("2026-12-08T14:12:00Z"))).toBe("2026-12-08T22:12:00.000Z"); // 23:12 → 다음 날 07:12
    expect(brojNextRun(Date.parse("2026-12-31T15:00:00Z"))).toBe("2026-12-31T22:12:00.000Z"); // 1/1 0:00 → 1/1 07:12
  });
  it("실행 기록 한 줄", () => {
    expect(brojRunLine({ kind: "manual", requested_by: "대표", started_at: "2026-12-08T02:00:00Z", finished_at: "2026-12-08T02:05:00Z", result: { done: 1, photos: 2 }, note: null }))
      .toBe("12/8 오전 11:00 지금 올리기(대표) · 넣음 1 · 사진 2");
    expect(brojRunLine({ kind: "auto", requested_by: null, started_at: "2026-12-08T02:00:00Z", finished_at: "2026-12-08T02:01:00Z", result: {}, note: null })).toContain("할 일 없음");
    expect(brojRunLine({ kind: "auto", requested_by: null, started_at: "2026-12-08T14:12:00Z", finished_at: "2026-12-08T14:30:00Z", result: { done: 1, kwsa: 2 }, note: null }))
      .toBe("12/8 오후 11:12 자동 · 넣음 1 · 진흥회 2");
    expect(brojRunLine({ kind: "auto", requested_by: null, started_at: "2026-12-08T14:12:00Z", finished_at: "2026-12-08T14:20:00Z", result: { ptlog: 6, ptlog_skip: 1 }, note: null }))
      .toBe("12/8 오후 11:12 자동 · PT 로그 6줄 · PT 로그 못 읽음 1명");
  });
});

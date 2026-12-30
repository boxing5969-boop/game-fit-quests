import { describe, expect, it } from "vitest";
import {
  brojCounts,
  brojHoldKind,
  brojHoldRange,
  brojHoldView,
  brojNextRun,
  brojNoteText,
  brojRowView,
  brojRunLine,
  brojStatusLine,
  brojTransferView,
  type BrojEntryFull,
  type BrojHold,
  type BrojHoldEntry,
  type BrojOrder,
  type BrojSettings,
  type BrojTransfer,
} from "./brojControl";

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
  it("데스크가 먼저 넣어 둔 결제(건너뜀)의 취소 — 「데스크가 환불했어요」로 끝낸다", () => {
    const c = (r: BrojEntryFull["refund_status"]) => brojRowView(order({ order_status: "canceled", entry: entry({ status: "skipped", refund_status: r }) }), "confirm");
    expect(c(null)).toMatchObject({ tone: "bad", actions: ["refund_desk"] });
    expect(c("done")).toMatchObject({ tone: "ok", actions: [] });
    expect(brojRowView(order({ entry: entry({ status: "skipped" }) }), "confirm")).toMatchObject({ label: "건너뜀", actions: [] });
    const n = (r: BrojEntryFull["refund_status"]) => brojCounts({ orders: [order({ order_status: "canceled", entry: entry({ status: "skipped", refund_status: r }) })], photos: { wait: 0, withdraw: 0, uploaded: 0 } });
    expect([n(null).refundWait, n("done").refundWait]).toEqual([1, 0]);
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
  });
});

describe("홀딩 승인 → 브로제이 홀딩 (2026-12-15)", () => {
  const hold = (p: Partial<BrojHold>): BrojHold => ({
    request_id: "h1", approved_at: "2026-12-14T15:40:00Z", type: "hold", kind: "regular", days: 15, start: "2026-12-15",
    name: "가나다", tail: "6992", entry: null, ...p,
  });
  const he = (p: Partial<BrojHoldEntry>): BrojHoldEntry => ({
    status: "done", note: null, attempts: 0, entered_at: "2026-12-14T15:45:00Z", entered_by: "클로드·예약", customer: null, app_rental: null, ...p,
  });
  it("기간(시작 + 일수 − 1) · 종류", () => {
    expect(brojHoldRange("2026-12-15", 15)).toBe("12/15~12/29");
    expect(brojHoldRange("2026-12-04", 14)).toBe("12/4~12/17"); // 12/04 데스크 홀딩과 같은 기간
    expect(brojHoldRange("2026-12-31", 2)).toBe("12/31~1/1");
    expect(brojHoldRange(null, 5)).toBe("");
    expect(brojHoldKind({ type: "hold", kind: "medical" })).toBe("부상·질병 홀딩");
    expect(brojHoldKind({ type: "hold", kind: "business_trip" })).toBe("출장 홀딩");
    expect(brojHoldKind({ type: "postpone", kind: "regular" })).toBe("연기 홀딩");
    expect(brojHoldKind({ type: "hold", kind: null })).toBe("일반 홀딩");
  });
  it("상태 · 단추", () => {
    expect(brojHoldView(hold({}))).toMatchObject({ tone: "wait", actions: ["resolve", "skip"] });
    const done = brojHoldView(hold({ entry: he({ note: "12/15~12/29", app_rental: { locker_end: "2027-02-14", days: 15 } }) }));
    expect(done.tone).toBe("ok");
    expect(done.note).toBe("12/15~12/29 · 앱 락커 ~2027-02-14");
    expect(brojHoldView(hold({ entry: he({ status: "desk", note: "기간이 조정됨" }) })))
      .toMatchObject({ tone: "warn", note: "기간이 조정됨", actions: ["retry", "resolve", "skip"] });
    expect(brojHoldView(hold({ entry: he({ status: "failed", attempts: 1 }) })).label).toContain("1/3");
    expect(brojHoldView(hold({ entry: he({ status: "failed", attempts: 3 }) })).actions).toContain("retry");
    expect(brojHoldView(hold({ entry: he({ status: "skipped" }) })).actions).toEqual([]);
  });
  it("숫자 · 실행 기록 · 홀딩만 켜져 있어도 꺼짐 아님", () => {
    const n = brojCounts({
      orders: [],
      photos: { wait: 0, withdraw: 0, uploaded: 0 },
      holds: [hold({}), hold({ entry: he({ status: "desk" }) }), hold({ entry: he({}) })],
    });
    expect(n).toMatchObject({ wait: 1, desk: 1 });
    expect(brojRunLine({ kind: "manual", requested_by: "문지기(결제 직후)", started_at: "2026-12-15T01:00:00Z", finished_at: "2026-12-15T01:05:00Z", result: { holds: 1 }, note: null }))
      .toBe("12/15 오전 10:00 지금 올리기(문지기(결제 직후)) · 홀딩 1");
    expect(brojStatusLine(settings({ enabled: false, photo_enabled: false, refund_mode: "off", hold_enabled: true }), false, Date.parse("2026-12-08T02:10:00Z")).text)
      .not.toContain("꺼져");
  });
});

describe("양도 승인 → 브로제이 양도 (2026-12-17)", () => {
  const tr = (p: Partial<BrojTransfer>): BrojTransfer => ({
    request_id: "t1", approved_at: "2026-12-17T01:00:00Z", name: "가나다", tail: "0523", to_name: "라마바", to_tail: "4723", entry: null, ...p,
  });
  const te = (p: Partial<NonNullable<BrojTransfer["entry"]>>) => ({
    status: "done" as const, note: null, attempts: 0, entered_at: "2026-12-17T01:05:00Z", entered_by: "프로그램·노트북", customer: null, ...p,
  });
  it("상태 · 단추 — 끝나면 수수료는 데스크에서", () => {
    expect(brojTransferView(tr({}))).toMatchObject({ tone: "wait", actions: ["resolve", "skip"] });
    const done = brojTransferView(tr({ entry: te({ note: "양도 1개월 주3회 기간권 8일 → 라○○(4723)" }) }));
    expect(done).toMatchObject({ tone: "ok", actions: [] });
    expect(done.label).toContain("수수료는 데스크");
    expect(brojTransferView(tr({ entry: te({ status: "desk", note: "받는 분이 브로제이에 없음" }) })))
      .toMatchObject({ tone: "warn", note: "받는 분이 브로제이에 없음", actions: ["retry", "resolve", "skip"] });
    expect(brojTransferView(tr({ entry: te({ status: "failed", attempts: 2 }) })).label).toContain("2/3");
    expect(brojTransferView(tr({ entry: te({ status: "failed", attempts: 3 }) })).actions).toContain("retry");
  });
  it("숫자 · 실행 기록 · 양도만 켜져 있어도 꺼짐 아님", () => {
    const n = brojCounts({
      orders: [], photos: { wait: 0, withdraw: 0, uploaded: 0 }, holds: [],
      transfers: [tr({}), tr({ request_id: "t2", entry: te({ status: "desk" }) })],
    });
    expect(n).toMatchObject({ wait: 1, desk: 1 });
    expect(brojRunLine({ kind: "auto", requested_by: null, started_at: "2026-12-17T01:00:00Z", finished_at: "2026-12-17T01:02:00Z", result: { transfers: 1 }, note: null }))
      .toBe("12/17 오전 10:00 자동 · 양도 1");
    expect(brojStatusLine(settings({ enabled: false, photo_enabled: false, refund_mode: "off", hold_enabled: false, transfer_enabled: true }), false, Date.parse("2026-12-17T02:10:00Z")).text)
      .not.toContain("꺼져");
  });
});

describe("브로제이 — 로봇 기록 글 읽기 (12/16)", () => {
  it("Playwright 시간 초과 → 무엇을 못 찾았는지 한 줄", () => {
    const pay =
      "오류: locator.click: Timeout 15000ms exceeded.\nCall log:\n\u001b[2m  - waiting for getByLabel(/결제일/).or(locator('input')).first()\u001b[22m\n\u001b[2m    - locator resolved to <input type=\"text\" autocomplete=\"off\" value";
    expect(brojNoteText(pay)).toBe("브로제이 화면에서 「결제일」 칸을 못 찾아 멈췄어요(시간 초과)");
    const hold =
      "locator.hover: Timeout 15000ms exceeded.\nCall log:\n\u001b[2m  - waiting for locator('[role=row]:visible').filter({ hasText: '9959' }).first()\u001b[22m\n\u001b[2m    - locator ";
    expect(brojNoteText(hold)).toBe("브로제이 화면에서 번호 뒤 9959 고객 줄을 못 찾아 멈췄어요(시간 초과)");
    expect(brojNoteText("실패: 정○○(6958) 오류: locator.click: Timeout 15000ms exceeded.")).toBe(
      "실패: 정○○(6958) · 브로제이 화면에서 칸을 못 찾아 멈췄어요(시간 초과)",
    );
  });

  it("다른 글은 그대로 · 첫 줄만 · 빈 글은 없음", () => {
    expect(brojNoteText("같은 번호 고객이 2명")).toBe("같은 번호 고객이 2명");
    expect(brojNoteText("  한 줄\n둘째 줄")).toBe("한 줄");
    expect(brojNoteText("   ")).toBeUndefined();
    expect(brojNoteText(null)).toBeUndefined();
  });
});

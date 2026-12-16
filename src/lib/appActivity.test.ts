import { describe, expect, it } from "vitest";
import {
  buildActivity,
  holdSpans,
  monthsEnd,
  nowLine,
  scopeRows,
  shortDay,
  sumActivity,
  tabCounts,
  tabRows,
  todoCount,
  todoLine,
  type ActBoardRaw,
  type ActOrderRaw,
  type ActRequestRaw,
  type ActRow,
} from "./appActivity";

const NOW = Date.parse("2026-12-16T08:00:00Z"); // 한국 12/16 17:00
const SL = "153복싱짐 선릉역점";

const order = (p: Partial<ActOrderRaw>): ActOrderRaw => ({
  id: "o1", user_id: "u1", branch: SL, product: "주3회 기간권 1개월", amount: 162000, list_price: 162000, mileage: 0,
  status: "paid", paid_at: "2026-12-10T03:00:00Z", created_at: "2026-12-10T02:59:00Z", card: "KB", appr: "1234",
  other_payer: false, backfill: false, applied: true, items: [], entry: null, ...p,
});

const req = (p: Partial<ActRequestRaw>): ActRequestRaw => ({
  id: "r1", user_id: "u1", branch: SL, type: "hold", kind: "regular", days: 15, status: "pending",
  created_at: "2026-12-16T05:04:59Z", processed_at: null, processed_by: null, request_name: "Won",
  est_refund: null, payment_total: null, transferee: null, auto: false, entry: null, ...p,
});

const entry = (p: Record<string, unknown> = {}) => ({
  status: "done", note: null, attempts: 0, entered_at: "2026-12-10T03:05:00Z", entered_by: "클로드·예약", customer: null,
  cancel_noticed_at: null, refund_status: null, refund_note: null, refund_attempts: 0, refund_approved_by: null, refund_done_at: null,
  ...p,
}) as never;

const holdEntry = (p: Record<string, unknown> = {}) => ({
  status: "done", note: null, attempts: 0, entered_at: "2026-12-16T02:08:00Z", entered_by: "클로드·예약", customer: null, app_rental: null,
  ...p,
}) as never;

const board = (p: Partial<ActBoardRaw>): ActBoardRaw => ({
  now: "2026-12-16T08:00:00Z",
  settings: {
    branch: SL, enabled: true, go_live_at: "2026-12-07T16:02:13Z", hold_enabled: true,
    hold_since: "2026-12-14T15:35:37Z", refund_mode: "confirm",
  },
  orders: [], requests: [], kwsa: [], naver: [],
  people: {
    u1: { name: "이승원", nickname: "Won", tail: "9959", branch: SL, membership_end: "2026-12-31", locker_end: null, sportswear_end: null },
    u2: { name: "김학준", nickname: "mhak", tail: "6699", branch: SL, membership_end: "2027-03-15", locker_end: null, sportswear_end: "2027-05-01" },
  },
  ...p,
});

const one = (b: ActBoardRaw): ActRow => {
  const rows = buildActivity(b, NOW);
  expect(rows).toHaveLength(1);
  return rows[0];
};

describe("앱 현황 — 날짜", () => {
  it("짧은 날짜 · 달 끝", () => {
    expect(shortDay("2026-12-31", "2026-12-16")).toBe("12/31");
    expect(shortDay("2027-03-15", "2026-12-16")).toBe("27.3.15");
    expect(shortDay(null, "2026-12-16")).toBe("");
    expect(monthsEnd("2026-12-23", 3)).toBe("2027-03-22");
    expect(monthsEnd("2026-01-31", 1)).toBe("2026-02-27");
  });

  it("홀딩 기간 = 승인한 날(한국)부터 일수만큼", () => {
    const m = holdSpans([
      req({ id: "a", user_id: "u2", status: "approved", processed_at: "2026-12-16T02:07:54Z", days: 15 }),
      req({ id: "b", user_id: "u2", status: "rejected", processed_at: "2026-12-10T02:00:00Z" }),
      req({ id: "c", user_id: "u2", type: "refund", status: "approved", processed_at: "2026-12-10T02:00:00Z" }),
      // 한국 자정 넘어 승인 — 다음 날부터
      req({ id: "d", user_id: "u1", status: "approved", processed_at: "2026-12-14T15:57:16Z", days: 7 }),
    ]);
    expect(m.get("u2")).toEqual([{ start: "2026-12-16", end: "2026-12-30" }]);
    expect(m.get("u1")).toEqual([{ start: "2026-12-15", end: "2026-12-21" }]);
  });

  it("지금 상태 한 줄", () => {
    const p = board({}).people;
    expect(nowLine(p.u2, [{ start: "2026-12-16", end: "2026-12-30" }], "2026-12-16")).toBe(
      "수강권 ~27.3.15(89일 남음) · 홀딩 중 ~12/30 · 운동복 ~27.5.1",
    );
    expect(nowLine(p.u1, [], "2026-12-16")).toBe("수강권 ~12/31(15일 남음)");
    expect(nowLine({ ...p.u1, membership_end: "2026-12-16" }, [], "2026-12-16")).toBe("수강권 오늘까지");
    expect(nowLine({ ...p.u1, membership_end: "2026-12-10" }, [{ start: "2026-12-20", end: "2026-12-26" }], "2026-12-16")).toBe(
      "수강권 끝남(12/10) · 홀딩 예정 12/20~",
    );
    expect(nowLine(null, [], "2026-12-16")).toBeNull();
  });
});

describe("앱 현황 — 결제 줄", () => {
  it("자동 입력 뒤 결제 · 브로제이 끝", () => {
    const r = one(board({ orders: [order({ entry: entry() })] }));
    expect(r.name).toBe("이승원");
    expect(r.sub).toBe("Won");
    expect(r.tail).toBe("9959");
    expect(r.badge).toEqual({ label: "끝", tone: "ok" });
    expect(r.steps).toEqual([{ label: "결제", state: "done" }, { label: "브로제이", state: "done" }]);
    expect(r.broj?.label).toBe("브로제이 입력 끝 · 12/10 오후 12:05");
    expect(r.todo).toBeNull();
    expect(r.buttons).toEqual([]);
    expect(r.lines).toEqual(["KB 승인 1234"]);
  });

  it("자동 입력 전 결제 — 데스크(기록 없음)", () => {
    const r = one(board({ orders: [order({ paid_at: "2026-11-09T03:00:00Z" })] }));
    expect(r.badge).toEqual({ label: "결제 완료", tone: "ok" });
    expect(r.steps[1]).toEqual({ label: "데스크", state: "skip" });
    expect(r.broj?.label).toBe("자동 입력 전 결제 · 그때는 데스크가 브로제이에 넣었어요");
    expect(r.todo).toBeNull();
  });

  it("지난 결제 넣기 목록이면 자동 입력 줄로 본다", () => {
    const r = one(board({ orders: [order({ paid_at: "2026-11-09T03:00:00Z", backfill: true })] }));
    expect(r.badge).toEqual({ label: "브로제이 대기", tone: "wait" });
    expect(r.buttons).toEqual([]);
  });

  it("데스크 확인 — 할 일 · 데스크가 넣었어요 · 다시 시도", () => {
    const r = one(board({ orders: [order({ entry: entry({ status: "desk", note: "같은 번호 고객이 2명" }) })] }));
    expect(r.todo).toBe("broj");
    expect(r.badge).toEqual({ label: "확인 필요", tone: "bad" });
    expect(r.steps[1]).toEqual({ label: "브로제이", state: "bad" });
    expect(r.broj).toEqual({ label: "브로제이 입력 · 데스크 확인 필요", tone: "warn", note: "같은 번호 고객이 2명" });
    expect(r.buttons.map((b) => b.label)).toEqual(["데스크가 넣었어요", "다시 시도"]);
  });

  it("다시 시도 중(1/3)은 할 일 아님 · 3번 실패는 할 일", () => {
    const a = one(board({ orders: [order({ entry: entry({ status: "failed", attempts: 1 }) })] }));
    expect(a.todo).toBeNull();
    expect(a.badge.label).toBe("다시 시도 중");
    expect(a.buttons).toEqual([]);
    const b = one(board({ orders: [order({ entry: entry({ status: "failed", attempts: 3 }) })] }));
    expect(b.todo).toBe("broj");
  });

  it("앱 결제 취소 — 브로제이 환불 확인(할 일) · 환불 진행 단추", () => {
    const r = one(board({ orders: [order({ status: "canceled", entry: entry({ refund_status: "wait" }) })] }));
    expect(r.struck).toBe(true);
    expect(r.todo).toBe("refund");
    expect(r.steps).toEqual([
      { label: "결제", state: "done" },
      { label: "취소", state: "skip" },
      { label: "브로제이 환불", state: "bad" },
    ]);
    expect(r.buttons.map((b) => b.label)).toEqual(["브로제이 환불 진행", "데스크가 환불했어요"]);
    const done = one(board({ orders: [order({ status: "canceled", entry: entry({ refund_status: "done", refund_done_at: "2026-12-11T00:00:00Z" }) })] }));
    expect(done.todo).toBeNull();
    expect(done.badge.label).toBe("취소 · 환불 기록 끝");
  });

  it("브로제이 입력 끝이 아닌 취소 — 할 일 · 단추 없음(brojCounts 와 같은 셈)", () => {
    const skipped = one(board({ orders: [order({ status: "canceled", entry: entry({ status: "skipped", note: "같은 번호 고객에 이미 있음" }) })] }));
    expect(skipped.todo).toBeNull();
    expect(skipped.buttons).toEqual([]);
    expect(skipped.badge).toEqual({ label: "취소", tone: "muted" });
    expect(skipped.broj?.label).toBe("앱 결제 취소 · 브로제이(데스크가 넣은 것) 환불 기록은 데스크가 해요");
    const desk = one(board({ orders: [order({ status: "canceled", entry: entry({ status: "desk" }) })] }));
    expect(desk.todo).toBeNull();
    expect(desk.buttons).toEqual([]);
    expect(desk.broj?.label).toBe("앱 결제 취소 · 브로제이에 넣기 전이라 할 일 없음");
  });

  it("결제 안 됨 · 만든 링크는 숨기고 합계에 안 넣는다", () => {
    const rows = buildActivity(board({
      orders: [order({ id: "f", status: "failed", paid_at: null }), order({ id: "c", status: "created", paid_at: null }), order({ id: "p" })],
    }), NOW);
    const failed = rows.find((r) => r.id === "f")!;
    expect(failed.hidden).toBe(true);
    expect(failed.badge.label).toBe("결제 안 됨");
    expect(rows.find((r) => r.id === "c")!.badge.label).toBe("결제 대기");
    const s = sumActivity(rows);
    expect(s.pay.paidCount).toBe(1);
    expect(s.pay.hiddenCount).toBe(2);
  });

  it("브로제이에 넣기 전 취소 · 결제 대기 링크는 숨김", () => {
    const c = one(board({ orders: [order({ status: "canceled" })] }));
    expect(c.badge).toEqual({ label: "취소", tone: "muted" });
    expect(c.todo).toBeNull();
    const s = one(board({ orders: [order({ status: "sent", paid_at: null })] }));
    expect(s.hidden).toBe(true);
    expect(s.badge.label).toBe("결제 대기");
  });

  it("마일리지 · 정가 · 보호자 결제 · 항목 줄", () => {
    const r = one(board({
      orders: [order({
        amount: 18000, list_price: 20000, mileage: 2000, card: "하나카드", appr: "77", other_payer: true,
        items: [{ kind: "sportswear", product: "운동복 2개월", months: 2, amount: 18000, start: "2026-11-18", end: "2027-01-17", reverted: false }],
      })],
    }));
    expect(r.lines).toEqual(["운동복 2개월 · 11/18~1/17", "마일리지 2,000원 사용 · 하나카드 승인 77 · 보호자 결제"]);
    expect(r.mileage).toBe(2000);
  });

  it("다른 지점 결제 — 브로제이는 데스크", () => {
    const r = one(board({ orders: [order({ branch: "153복싱짐 칠금점" })] }));
    expect(r.broj?.label).toBe("브로제이 자동 입력 지점이 아니에요 · 데스크가 넣어요");
    expect(r.badge.label).toBe("결제 완료");
  });
});

describe("앱 현황 — 신청 줄", () => {
  it("홀딩 신청 대기 — 승인 기다림 · 위 카드로", () => {
    const r = one(board({ requests: [req({ kind: "medical", days: 7 })] }));
    expect(r.kind).toBe("hold");
    expect(r.title).toBe("부상·질병 홀딩 7일");
    expect(r.todo).toBe("approve");
    expect(r.badge).toEqual({ label: "승인 기다림", tone: "warn" });
    expect(r.steps).toEqual([
      { label: "신청", state: "done" },
      { label: "승인", state: "now" },
      { label: "브로제이", state: "wait" },
    ]);
    expect(r.buttons).toEqual([{ type: "approve", label: "위 카드에서 승인 · 반려" }]);
    expect(r.broj?.label).toBe("승인하면 클로드가 브로제이에도 홀딩을 넣어요");
    expect(r.when).toBe("12/16(수) 오후 2:04 신청");
    expect(r.now).toBe("수강권 ~12/31(15일 남음)");
  });

  it("승인한 홀딩 — 로봇이 넣음 · 기간 · 승인한 사람", () => {
    const r = one(board({
      requests: [req({ user_id: "u2", request_name: "mhak", status: "approved", processed_at: "2026-12-16T02:07:54Z", processed_by: "이용희", auto: true, entry: holdEntry() })],
    }));
    expect(r.badge).toEqual({ label: "끝", tone: "ok" });
    expect(r.lines).toEqual(["홀딩 12/16~12/30 (승인한 날부터)"]);
    expect(r.when).toBe("12/16(수) 오후 2:04 신청 · 12/16 오전 11:07 승인(이용희)");
    expect(r.steps.map((s) => s.state)).toEqual(["done", "done", "done"]);
    expect(r.now).toBe("수강권 ~27.3.15(89일 남음) · 홀딩 중 ~12/30 · 운동복 ~27.5.1");
    expect(r.days).toBe(15);
    expect(r.decided).toBe("approved");
  });

  it("홀딩 자동 입력 전 승인 · 데스크 확인 홀딩", () => {
    const old = one(board({ requests: [req({ status: "approved", processed_at: "2026-12-04T14:30:43Z", auto: false })] }));
    expect(old.broj?.label).toBe("자동 입력 전 승인 · 그때는 데스크가 브로제이에 넣었어요");
    expect(old.badge).toEqual({ label: "승인", tone: "ok" });
    expect(old.steps[2]).toEqual({ label: "데스크", state: "skip" });

    const desk = one(board({
      requests: [req({ status: "approved", processed_at: "2026-12-16T02:07:54Z", auto: true, entry: holdEntry({ status: "desk", note: "고를 수강권 없음" }) })],
    }));
    expect(desk.todo).toBe("broj");
    expect(desk.buttons.map((b) => b.label)).toEqual(["데스크가 넣었어요", "다시 시도"]);
    expect(desk.broj?.label).toBe("브로제이 홀딩 · 데스크 확인 필요");

    const wait = one(board({ requests: [req({ status: "approved", processed_at: "2026-12-16T07:50:00Z", auto: true })] }));
    expect(wait.badge).toEqual({ label: "브로제이 대기", tone: "wait" });
    expect(wait.buttons).toEqual([]);
  });

  it("홀딩 자동 입력이 꺼져 있을 때 승인 — 데스크", () => {
    const r = one(board({ requests: [req({ status: "approved", processed_at: "2026-12-16T02:07:54Z", auto: false })] }));
    expect(r.broj).toEqual({ label: "홀딩 자동 입력이 꺼져 있을 때 승인 · 브로제이는 데스크가 넣어요", tone: "warn" });
    expect(r.todo).toBeNull();
    // 꺼지기 전에 로봇이 넣었던 홀딩은 기록대로
    const done = one(board({ requests: [req({ status: "approved", processed_at: "2026-12-16T02:07:54Z", auto: false, entry: holdEntry() })] }));
    expect(done.badge).toEqual({ label: "끝", tone: "ok" });
  });

  it("환불 · 양도 · 수험표 · 반려", () => {
    const rows = buildActivity(board({
      requests: [
        req({ id: "a", type: "refund", status: "approved", est_refund: 99000, payment_total: 198000, processed_at: "2026-12-07T01:00:00Z", created_at: "2026-12-06T01:00:00Z" }),
        req({ id: "b", type: "transfer", status: "pending", transferee: "홍길동", created_at: "2026-12-05T01:00:00Z" }),
        req({ id: "c", type: "exam", status: "approved", processed_at: "2026-12-14T01:00:00Z", created_at: "2026-12-04T01:00:00Z" }),
        req({ id: "d", status: "rejected", processed_at: "2026-12-03T01:00:00Z", created_at: "2026-12-03T00:00:00Z" }),
      ],
    }), NOW);
    const [refund, transfer, exam, rejected] = rows;
    expect(refund.title).toBe("환불 신청");
    expect(refund.amount).toBe(99000);
    expect(refund.lines).toEqual(["예상 환불액 99,000원 · 결제 198,000원"]);
    expect(refund.broj?.label).toBe("실제 환불(카드 취소 · 계좌)은 데스크가 해요");
    expect(transfer.kind).toBe("transfer");
    expect(transfer.title).toBe("양도 → 홍길동");
    expect(transfer.todo).toBe("approve");
    expect(exam.title).toBe("수험생 할인 수험표");
    expect(exam.badge).toEqual({ label: "확인", tone: "ok" });
    expect(exam.steps.map((s) => s.label)).toEqual(["올림", "확인"]);
    expect(rejected.badge).toEqual({ label: "반려", tone: "muted" });
    expect(rejected.steps[1]).toEqual({ label: "반려", state: "bad" });
  });
});

describe("앱 현황 — 진흥회 · 네이버", () => {
  it("진흥회 — 브로제이 등록 · 가입 문자 단계 · 할 일은 진흥회 카드가 센다", () => {
    const rows = buildActivity(board({
      kwsa: [
        { campaign: "kwsa_2026", name: "박진흥", tail: "1111", user_id: null, start_date: "2026-12-23", created_at: "2026-12-09T01:00:00Z",
          link_status: "sent", link_sent_at: "2026-12-09T02:00:00Z", broj_status: "done", broj_note: null, broj_entered_at: "2026-12-08T22:12:00Z", broj_attempts: 1 },
        { campaign: "kwsa_2026", name: "최진흥", tail: "2222", user_id: null, start_date: "2026-12-23", created_at: "2026-12-08T01:00:00Z",
          link_status: null, link_sent_at: null, broj_status: "desk", broj_note: "성별 없음", broj_entered_at: null, broj_attempts: 0 },
        { campaign: "kwsa_2026", name: "정진흥", tail: "5555", user_id: null, start_date: "2026-12-23", created_at: "2026-12-07T01:00:00Z",
          link_status: null, link_sent_at: null, broj_status: "failed", broj_note: null, broj_entered_at: null, broj_attempts: 1 },
      ],
    }), NOW);
    expect(rows[2].steps[1]).toEqual({ label: "브로제이", state: "now" });
    expect(rows[2].broj?.label).toBe("브로제이 등록 다시 시도 중 (1/3)");
    expect(rows[2].badge).toEqual({ label: "진행 중", tone: "wait" });
    expect(rows[0].badge).toEqual({ label: "끝", tone: "ok" });
    expect(rows[0].lines).toEqual(["프로그램 12/23~27.3.22"]);
    expect(rows[0].steps.map((s) => s.state)).toEqual(["done", "done", "done"]);
    expect(rows[1].badge).toEqual({ label: "확인 필요", tone: "warn" });
    expect(rows[1].todo).toBeNull();
    expect(rows[1].name).toBe("최진흥");
  });

  it("네이버 — 확인 기다림은 할 일 · 취소는 금액에 줄", () => {
    const rows = buildActivity(board({
      naver: [
        { id: "n1", user_id: null, branch: SL, booker: "네이버손님", tail: "3333", product: "주3회 1개월", days: 30, amount: 162000,
          paid_on: "2026-12-12", status: "waiting", created_at: "2026-12-12T03:00:00Z", resolved_at: null, membership_start: null,
          membership_end: null, broj_status: null, broj_note: null, broj_entered_at: null },
        { id: "n2", user_id: null, branch: SL, booker: "취소손님", tail: "4444", product: "주3회 1개월", days: 30, amount: 162000,
          paid_on: "2026-12-11", status: "cancelled", created_at: "2026-12-11T03:00:00Z", resolved_at: null, membership_start: null,
          membership_end: null, broj_status: null, broj_note: null, broj_entered_at: null },
      ],
    }), NOW);
    expect(rows[0].todo).toBe("naver");
    expect(rows[0].badge.label).toBe("확인 기다림");
    expect(rows[1].struck).toBe(true);
    expect(rows[1].todo).toBeNull();
    expect(rows[1].steps.map((s) => s.label)).toEqual(["신청", "취소"]);
  });
});

describe("앱 현황 — 고르기 · 숫자", () => {
  const raw = board({
    orders: [
      order({ id: "p1", entry: entry(), mileage: 1000 }),
      order({ id: "p2", user_id: "u2", amount: 540000, paid_at: "2026-11-20T03:00:00Z" }),
      order({ id: "p3", status: "canceled", amount: 70000, entry: entry({ refund_status: "wait" }) }),
      order({ id: "p4", status: "sent", paid_at: null, created_at: "2026-12-15T03:00:00Z" }),
    ],
    requests: [
      req({ id: "h1", kind: "medical", days: 7 }),
      req({ id: "h2", user_id: "u2", status: "approved", processed_at: "2026-12-16T02:07:54Z", auto: true, entry: holdEntry(), created_at: "2026-12-16T01:55:16Z" }),
      req({ id: "f1", type: "refund", status: "approved", processed_at: "2026-12-07T01:00:00Z", created_at: "2026-12-06T01:00:00Z" }),
    ],
  });
  const rows = buildActivity(raw, NOW);

  it("탭 · 결제 대기 숨김 · 찾기 · 기간", () => {
    const counts = tabCounts(rows);
    expect(counts).toEqual({ all: 6, pay: 3, hold: 2, refund: 1, kwsa: 0, etc: 0 });
    expect(tabRows(rows, "pay", false)).toHaveLength(3);
    expect(tabRows(rows, "pay", true)).toHaveLength(4);
    expect(scopeRows(rows, { period: "all", branch: "all", q: "9959" }, NOW).every((r) => r.tail === "9959")).toBe(true);
    expect(scopeRows(rows, { period: "all", branch: "all", q: "김 학준" }, NOW).map((r) => r.id).sort()).toEqual(["h2", "p2"]);
    // 이번 달 — 11/20 결제는 빠진다
    expect(scopeRows(rows, { period: "month", branch: "all", q: "" }, NOW).some((r) => r.id === "p2")).toBe(false);
    expect(scopeRows(rows, { period: "all", branch: "153복싱짐 칠금점", q: "" }, NOW)).toHaveLength(0);
  });

  it("합계 — 결제 완료만 금액 · 홀딩 일수 · 브로제이 끝/대기/확인", () => {
    const s = sumActivity(rows);
    expect(s.pay).toEqual({ paidCount: 2, paidAmount: 702000, members: 2, mileage: 1000, canceledCount: 1, canceledAmount: 70000, hiddenCount: 1 });
    expect(s.hold).toEqual({ count: 2, approved: 1, pending: 1, rejected: 0, days: 15 });
    expect(s.refund).toEqual({ count: 1, pending: 0, approved: 1, transfer: 0 });
    // p1 끝 · p2 자동 입력 전(데스크 = 셈 안 함) · p3 환불 확인 · h2 끝 · h1 대기 단계(wait = 셈 안 함)
    expect(s.broj).toEqual({ done: 2, waiting: 0, check: 1 });
  });

  it("지금 할 일 — 승인 · 환불 확인 · 진흥회(카드 수)", () => {
    const c = todoCount(rows, { kwsa: 2 });
    expect(c).toEqual({ approve: 1, naver: 0, broj: 0, refund: 1, kwsa: 2, total: 4 });
    expect(todoLine(c)).toBe("승인 기다림 1 · 진흥회 2 · 환불 확인 1");
    expect(todoLine(todoCount([]))).toBe("");
    // 네이버 카드가 센 수를 주면 그 수를 쓴다
    expect(todoCount(rows, { naver: 3 }).naver).toBe(3);
    expect(todoCount(rows, { naver: 3 }).total).toBe(5);
  });
});

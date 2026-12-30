import { describe, expect, it } from "vitest";
import { BROJ_ENTRY_BRANCH, brojEntryView, brojWhen, type BrojEntryLite } from "./brojEntry";

const paid = (paidAt: string, branch = BROJ_ENTRY_BRANCH) => ({ status: "paid", branch, paidAt });
const entry = (p: Partial<BrojEntryLite>): BrojEntryLite => ({
  status: "done",
  note: null,
  entered_at: null,
  attempts: 0,
  cancel_noticed_at: null,
  ...p,
});

describe("brojEntryView", () => {
  it("선릉역점이 아니면 그리지 않는다", () => {
    expect(brojEntryView(null, paid("2026-12-08T03:00:00Z", "153복싱짐 잠실점"))).toBeNull();
    expect(brojEntryView(entry({}), paid("2026-12-08T03:00:00Z", "153복싱짐 칠금점"))).toBeNull();
  });

  it("자동 입력 전 결제는 기록이 없으면 그리지 않는다", () => {
    expect(brojEntryView(null, paid("2026-12-02T02:42:00Z"))).toBeNull();
  });

  it("자동 입력 뒤 결제는 기록이 없으면 대기", () => {
    const v = brojEntryView(null, paid("2026-12-08T01:30:00Z"));
    expect(v?.tone).toBe("wait");
    expect(v?.canResolve).toBe(false);
  });

  it("결제 대기 · 취소(기록 없음)는 그리지 않는다", () => {
    expect(brojEntryView(null, { status: "sent", branch: BROJ_ENTRY_BRANCH, paidAt: null })).toBeNull();
    expect(brojEntryView(null, { status: "canceled", branch: BROJ_ENTRY_BRANCH, paidAt: "2026-12-08T01:30:00Z" })).toBeNull();
  });

  it("넣은 줄 — 시각과 확인할 것", () => {
    const v = brojEntryView(entry({ entered_at: "2026-12-07T22:12:00Z", note: "확인: 이용횟수 48회" }), paid("2026-12-07T20:00:00Z"));
    expect(v).toEqual({ label: "브로제이 입력 끝 · 12/8 오전 7:12", tone: "ok", note: "확인: 이용횟수 48회", canResolve: false });
  });

  it("넣은 뒤 앱에서 취소되면 환불 안내", () => {
    const o = { status: "canceled", branch: BROJ_ENTRY_BRANCH, paidAt: "2026-12-08T01:30:00Z" };
    expect(brojEntryView(entry({}), o)?.label).toBe("앱 결제 취소 · 브로제이 환불 필요");
    expect(brojEntryView(entry({ cancel_noticed_at: "2026-12-08T02:12:00Z" }), o)?.tone).toBe("bad");
  });

  it("데스크 확인 · 실패는 「데스크가 넣었어요」를 보인다", () => {
    const o = paid("2026-12-08T01:30:00Z");
    expect(brojEntryView(entry({ status: "desk", note: "보호자 결제" }), o)).toMatchObject({ tone: "warn", note: "보호자 결제", canResolve: true });
    expect(brojEntryView(entry({ status: "failed", attempts: 1 }), o)?.label).toBe("브로제이 입력 다시 시도 중 (1/3)");
    expect(brojEntryView(entry({ status: "failed", attempts: 3 }), o)).toMatchObject({ tone: "bad", canResolve: true });
  });

  it("이미 있어서 건너뛴 줄", () => {
    expect(brojEntryView(entry({ status: "skipped", note: "  " }), paid("2026-11-18T11:43:00Z"))).toEqual({
      label: "브로제이에 이미 있어서 건너뜀",
      tone: "muted",
      note: undefined,
      canResolve: false,
    });
  });

  it("데스크가 먼저 넣어 둔 결제의 취소 — 환불은 데스크가(12/31)", () => {
    const o = { ...paid("2026-12-20T01:00:00Z"), status: "canceled" };
    expect(brojEntryView(entry({ status: "skipped" }), o)).toMatchObject({ tone: "bad", label: expect.stringContaining("데스크가 해 주세요") });
    expect(brojEntryView(entry({ status: "skipped", refund_status: "done" }), o)).toMatchObject({ tone: "muted", label: "앱 결제 취소 · 브로제이 환불 기록 끝" });
  });
});

describe("brojWhen", () => {
  it("한국 시각 · 오전/오후", () => {
    expect(brojWhen("2026-12-08T03:05:00Z")).toBe("12/8 오후 12:05");
    expect(brojWhen("2026-12-07T15:00:00Z")).toBe("12/8 오전 12:00");
  });
});

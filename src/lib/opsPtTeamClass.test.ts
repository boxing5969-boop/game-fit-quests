import { describe, expect, it } from "vitest";

import {
  isPerClassTicket,
  ptExcludeReasonError,
  ptPerClassTicket,
  PT_EXCLUDE_REASONS,
  PT_TEAM_CLASS_NAME,
  type OpsPtEvent,
  type OpsPtRate,
} from "./opsPt";
import { ptPayMonth } from "./opsPtPay";
import { matchPtRecord, ptDraftPayload, type PtDraft, type PtRecSession, type PtRecordData } from "./opsPtRecord";

// ───────── 지어낸 자료 (실제 회원 · 금액 아님 — 수당표는 DB 에만) ─────────
// 2026-12-03 대표님 「또다시 이런일 발생하지않도록 하자」 → 「다음가자」
//   ① 빼기 = 까닭 필수 ② 단체 PT 기록 → 서버(_ops_pt_team_class_sync)가 같은 날 수당 줄(차감, kind manual)을 함께 남긴다
const COACH = "coach-1";
const rates: OpsPtRate[] = [
  { team_size: 1, sessions: 20, session_rate: 30000, valid_from: "2026-01-01" },
  { team_size: 4, sessions: 10, session_rate: 80000, valid_from: "2026-01-01" },
  { team_size: 5, sessions: 20, session_rate: 80000, valid_from: "2026-01-01" },
];
const TEAM = ptPerClassTicket(4, 10);

const draft = (more: Partial<PtDraft> = {}): PtDraft => ({
  member_user_id: null,
  member_name: PT_TEAM_CLASS_NAME,
  kind: "lesson",
  session_date: "2026-12-07",
  uses: 1,
  moved_to: null,
  no_entry_reason: null,
  note: "",
  ...more,
});

describe("빼기 = 까닭 필수", () => {
  it("두 글자보다 짧으면 막는다 · 고르는 까닭은 모두 통과", () => {
    expect(ptExcludeReasonError("")).toBe("뺄 때는 까닭을 적어 주세요");
    expect(ptExcludeReasonError(" x ")).toBe("뺄 때는 까닭을 적어 주세요");
    expect(ptExcludeReasonError("되돌림")).toBeNull();
    expect(PT_EXCLUDE_REASONS.every((r) => ptExcludeReasonError(r) === null)).toBe(true);
  });
});

describe("단체 PT 기록 → 수당 줄", () => {
  it("「(수업당)」 수업권만 단체 PT 로 본다", () => {
    expect(isPerClassTicket(TEAM)).toBe(true);
    expect(isPerClassTicket("팀PT 4인 10회")).toBe(false);
    expect(isPerClassTicket("퍼스널 트레이닝 20회권")).toBe(false);
    expect(isPerClassTicket(null)).toBe(false);
  });

  it("이름만 기록이면 수업권 이름을 서버에 보낸다 · 회원을 고른 기록은 보내지 않는다(서버가 회원 수업권을 쓴다)", () => {
    expect(ptDraftPayload("예시 지점", draft({ ticket_name: TEAM }))).toMatchObject({ member_user_id: null, member_name: "단체피티", ticket_name: TEAM });
    expect(ptDraftPayload("예시 지점", draft({ member_user_id: "m1", member_name: "가온", ticket_name: TEAM }))).not.toHaveProperty("ticket_name");
    expect(ptDraftPayload("예시 지점", draft())).not.toHaveProperty("ticket_name");
  });

  it("기록 기준 달(12월) — 단체 PT 기록 + 서버가 남긴 수당 줄 = 지급 대상 한 줄 · 팀 1회 수당 그대로", () => {
    const ses = (id: string, date: string, ticket = TEAM): PtRecSession => ({
      id, member_user_id: null, member_name: PT_TEAM_CLASS_NAME, ticket_name: ticket, coach_staff_id: COACH, session_date: date,
      kind: "lesson", uses: 1, moved_to: null, no_entry_reason: null, note: null, late: false, reviewed_at: null,
      created_at: `${date}T21:00:00+09:00`,
    });
    const ev = (id: string, date: string, ticket = TEAM): OpsPtEvent => ({
      id, member_user_id: null, member_name: PT_TEAM_CLASS_NAME, ticket_name: ticket, before: null, after: null, used: 1,
      kind: "manual", status: "auto", coach_staff_id: COACH, work_date: date, detected_at: `${date}T21:00:01+09:00`,
      note: "단체 PT 기록에서 자동(수업 한 번 = 팀 1회 수당) — 기록을 지우면 함께 빠져요",
    });
    const five = ptPerClassTicket(5, 20);
    const d: PtRecordData = {
      branch: "예시 지점", on: true, started_on: "2026-11-14", today: "2026-12-20", manage: true, me_staff: null,
      members: [],
      sessions: [ses("s1", "2026-12-07"), ses("s2", "2026-12-14", five)],
      events: [ev("e1", "2026-12-07"), ev("e2", "2026-12-14", five)],
      attendance: [],
    };
    const p = ptPayMonth(matchPtRecord(d), d.events ?? [], rates, "2026-12-01", COACH);
    const paid = p.lines.filter((l) => l.state === "paid");
    expect(paid.map((l) => l.date)).toEqual(["2026-12-07", "2026-12-14"]);
    expect(paid.map((l) => l.rate)).toEqual([80000, 80000]);
    expect(p.gross).toBe(160000);
    // 수당 줄이 없으면(예전) 「차감 직접 넣기」로 남아 지급되지 않는다
    const before = ptPayMonth(matchPtRecord({ ...d, events: [] }), [], rates, "2026-12-01", COACH);
    expect(before.lines.filter((l) => l.state === "paid")).toHaveLength(0);
  });
});

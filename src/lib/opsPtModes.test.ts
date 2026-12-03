import { describe, expect, it } from "vitest";

import {
  applyPtModes,
  computePtMonth,
  perUseRate,
  ptPerClassTicket,
  ptGroupWord,
  ptModeSizeAt,
  ptTicketWithMode,
  sessionRateFor,
  classifyTicket,
  type OpsPtEvent,
  type OpsPtMember,
  type OpsPtMemberMode,
  type OpsPtRate,
} from "./opsPt";
import { ptPayMonth, ptTeamTag, ptTeamText } from "./opsPtPay";
import { ptTicketText } from "./opsPtClose";
import { matchPtRecord, type PtRecAttendance, type PtRecMember, type PtRecSession, type PtRecordData } from "./opsPtRecord";

// ───────── 지어낸 자료 (실제 회원 · 금액 아님 — 수당표는 DB 에만) ─────────
// 2:1 PT (2026-12-03 대표님 「2:1 2인 피티 수업당 한번 주는거야」) — 둘이 함께 받는데 수업권은 각자 1:1
const COACH = "coach-1";
const T20 = "퍼스널 트레이닝 20회권";
const T10 = "퍼스널 트레이닝 10회권";
const rates: OpsPtRate[] = [
  { team_size: 1, sessions: 10, session_rate: 30000, valid_from: "2026-01-01" },
  { team_size: 1, sessions: 10, session_rate: 40000, valid_from: "2026-10-01" },
  { team_size: 1, sessions: 20, session_rate: 30000, valid_from: "2026-01-01" },
  { team_size: 4, sessions: 10, session_rate: 80000, valid_from: "2026-01-01" },
];
// 가온 · 나래 = 2:1 짝(11/24 부터) · 다솜 = 1:1
const modes: OpsPtMemberMode[] = [
  { user_id: "a", team_size: 2, from_date: "2026-11-24" },
  { user_id: "b", team_size: 2, from_date: "2026-11-24" },
];

let seq = 0;
const ev = (m: string, date: string, more: Partial<OpsPtEvent> = {}): OpsPtEvent => ({
  id: `e${(seq += 1)}`, member_user_id: m, member_name: m, ticket_name: T20, before: null, after: null, used: 1, kind: "used",
  status: "auto", coach_staff_id: COACH, work_date: date, detected_at: `${date}T10:40:00+09:00`, note: null, ...more,
});
const ses = (m: string, date: string, kind: PtRecSession["kind"] = "lesson", more: Partial<PtRecSession> = {}): PtRecSession => ({
  id: `s${(seq += 1)}`, member_user_id: m, member_name: m, ticket_name: T20, coach_staff_id: COACH, session_date: date, kind,
  uses: 1, moved_to: null, no_entry_reason: null, note: null, late: false, reviewed_at: null, created_at: `${date}T20:00:00+09:00`, ...more,
});
const came = (m: string, date: string, hm = "19:00"): PtRecAttendance => ({ user_id: m, date, at: `${date}T${hm}:00+09:00` });
const recMember = (id: string, name: string): PtRecMember => ({
  user_id: id, name, label: null, tail: "", ticket: T20, remaining: 10, end_date: null, checked_at: null,
});

describe("2:1 PT 회원 — 그날 몇 명이 함께 받는 수업인가", () => {
  it("적은 것이 없으면 1 · 시작일부터 2 · 가장 늦게 적은 줄이 이긴다 · 1 이면 다시 1:1", () => {
    const m: OpsPtMemberMode[] = [...modes, { user_id: "a", team_size: 1, from_date: "2027-01-10" }];
    expect(ptModeSizeAt(m, "a", "2026-11-23")).toBe(1);
    expect(ptModeSizeAt(m, "a", "2026-11-24")).toBe(2);
    expect(ptModeSizeAt(m, "a", "2027-01-09")).toBe(2);
    expect(ptModeSizeAt(m, "a", "2027-01-10")).toBe(1);
    expect(ptModeSizeAt(m, "c", "2026-12-01")).toBe(1);
    expect(ptModeSizeAt(m, null, "2026-12-01")).toBe(1);
    expect(ptModeSizeAt(null, "a", "2026-12-01")).toBe(1);
  });

  it("1:1 수업권 이름만 「2:1 …」로 — 팀 수업권 · 1명은 그대로", () => {
    expect(ptTicketWithMode(T20, 2)).toBe(`2:1 ${T20}`);
    expect(classifyTicket(ptTicketWithMode(T20, 2))).toEqual({ teamSize: 2, sessions: 20 });
    expect(ptTicketWithMode(T20, 1)).toBe(T20);
    expect(ptTicketWithMode("팀PT 4인 10회", 2)).toBe("팀PT 4인 10회");
    expect(ptTicketWithMode(null, 2)).toBe("2:1 PT");
  });

  it("받은 자료 — 차감은 잡힌 날 · 기록은 수업한 날 · 회원 목록은 오늘 기준, 2:1 이 없으면 같은 자료 그대로", () => {
    const d = {
      members: [{ user_id: "a", ticket: T20 }, { user_id: "c", ticket: T20 }],
      events: [ev("a", "2026-11-23"), ev("a", "2026-11-25"), ev("c", "2026-11-25")],
      sessions: [ses("a", "2026-11-23"), ses("a", "2026-11-24")],
    };
    const out = applyPtModes(d, modes, "2026-12-03");
    expect(out.members.map((m) => m.ticket)).toEqual([`2:1 ${T20}`, T20]);
    expect(out.events.map((e) => e.ticket_name)).toEqual([T20, `2:1 ${T20}`, T20]);
    expect(out.sessions.map((s) => s.ticket_name)).toEqual([T20, `2:1 ${T20}`]);
    expect(applyPtModes(d, [], "2026-12-03")).toBe(d);
    expect(applyPtModes(d, [{ user_id: "a", team_size: 1, from_date: "2026-11-01" }], "2026-12-03")).toBe(d);
  });
});

describe("2:1 수당 — 수업 한 번에 1:1 수당 한 번", () => {
  it("수당표에 2인 줄이 없으면 1:1 수당 그대로(10회권은 그날 맞는 값) · 2인 줄을 넣으면 그 값", () => {
    expect(sessionRateFor(rates, { teamSize: 2, sessions: 20 }, "2026-11-25")).toBe(30000);
    expect(sessionRateFor(rates, { teamSize: 2, sessions: 10 }, "2026-11-25")).toBe(40000);
    expect(sessionRateFor(rates, { teamSize: 2, sessions: 10 }, "2026-09-25")).toBe(30000);
    // 3인 · 5인처럼 수당표에 없는 팀은 예전처럼 「수당표에 없음」
    expect(sessionRateFor(rates, { teamSize: 3, sessions: 20 }, "2026-11-25")).toBeNull();
    const withPair = [...rates, { team_size: 2, sessions: 20, session_rate: 45000, valid_from: "2026-12-01" }];
    expect(sessionRateFor(withPair, { teamSize: 2, sessions: 20 }, "2026-12-05")).toBe(45000);
    expect(sessionRateFor(withPair, { teamSize: 2, sessions: 20 }, "2026-11-25")).toBe(30000);
    // 차감 1회(회원 한 명) = 1:1 수당 ÷ 2
    expect(perUseRate(rates, `2:1 ${T20}`, "2026-11-25")).toBe(15000);
  });

  it("차감 기준 달(11월) — 둘이 함께 차감된 수업 5번 = 1:1 수당 5번(10번이 아니다) · 차감 수는 그대로 10", () => {
    const events = applyPtModes(
      {
        events: ["2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-30"].flatMap((d) => [ev("a", d), ev("b", d)]).concat([ev("c", "2026-11-26")]),
      },
      modes,
      "2026-12-03",
    ).events;
    const members: OpsPtMember[] = [];
    const s = computePtMonth(events, members, rates, COACH);
    expect(s.uses).toBe(11);
    expect(s.gross).toBe(5 * 30000 + 30000);
    expect(s.unpriced).toBe(0);
    // 2:1 을 모르는 예전 셈이면 15만 원이 더 잡혔다
    expect(computePtMonth(events.map((e) => ({ ...e, ticket_name: T20 })), members, rates, COACH).gross).toBe(11 * 30000);
  });

  it("기록 기준 달(12월) — 같은 날 짝의 기록을 수업 하나로(한 명 노쇼여도 한 번) · 다른 1:1 회원은 따로", () => {
    const raw: PtRecordData = {
      branch: "예시 지점", on: true, started_on: "2026-11-12", today: "2026-12-20", manage: true, me_staff: null,
      members: [recMember("a", "가온"), recMember("b", "나래"), recMember("c", "다솜")],
      sessions: [
        // 12/2 둘 다 수업 · 12/3 나래 노쇼 · 12/4 다솜 1:1(같은 코치 · 같은 저녁)
        ses("a", "2026-12-02"), ses("b", "2026-12-02"),
        ses("a", "2026-12-03"), ses("b", "2026-12-03", "noshow"),
        ses("c", "2026-12-04"),
      ],
      events: [ev("a", "2026-12-03"), ev("b", "2026-12-03"), ev("a", "2026-12-04"), ev("b", "2026-12-04"), ev("c", "2026-12-05")],
      attendance: [came("a", "2026-12-02"), came("b", "2026-12-02", "19:05"), came("a", "2026-12-03"), came("c", "2026-12-04", "19:00")],
    };
    const d = applyPtModes(raw, modes, "2026-12-20");
    const p = ptPayMonth(matchPtRecord(d), d.events ?? [], rates, "2026-12-01", COACH);
    const paid = p.lines.filter((l) => l.state === "paid");
    expect(paid).toHaveLength(3);
    expect(p.gross).toBe(3 * 30000);
    const pairLines = paid.filter((l) => l.team);
    expect(pairLines.map((l) => l.date)).toEqual(["2026-12-02", "2026-12-03"]);
    expect(pairLines.every((l) => l.team?.size === 2 && l.rate === 30000)).toBe(true);
    expect(ptTeamText(pairLines[0])).toBe("2:1(가온 · 나래)");
    expect(p.members.find((m) => m.name === "2:1 수업")?.uses).toBe(2);
    // 2:1 을 모르는 예전 셈이면 4줄(수업 한 번에 두 번)
    const old = ptPayMonth(matchPtRecord(raw), raw.events ?? [], rates, "2026-12-01", COACH);
    expect(old.lines.filter((l) => l.state === "paid")).toHaveLength(5);
  });

  it("단체 PT 를 수업 한 번 = 한 줄로 직접 넣은 것(「(수업당)」) — 팀 1회 수당 그대로 · 팀원 차감 4인 팀 수업권은 예전처럼 ÷ 정원", () => {
    const t = ptPerClassTicket(4, 10);
    expect(t).toBe("단체 PT 4인 10회 (수업당)");
    expect(classifyTicket(t)).toEqual({ teamSize: 4, sessions: 10, perClass: true });
    expect(perUseRate(rates, t, "2026-11-16")).toBe(80000);
    expect(perUseRate(rates, "팀PT 4인 10회", "2026-11-16")).toBe(20000);
    const events = ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-30"].map((d) =>
      ev("단체피티", d, { member_user_id: null, member_name: "단체피티", ticket_name: t, kind: "manual", status: "confirmed" }),
    );
    const s = computePtMonth(events, [], rates, COACH);
    expect(s.uses).toBe(4);
    expect(s.gross).toBe(4 * 80000);
    expect(s.members.find((m) => m.name === "단체피티")?.pay).toBe(320000);
  });

  it("화면 글 — 2:1 · 4인 팀", () => {
    expect(ptGroupWord(2)).toBe("2:1");
    expect(ptGroupWord(4)).toBe("4인 팀");
    expect(ptTeamTag(`2:1 ${T20}`)).toBe("2:1");
    expect(ptTeamTag("팀PT 4인 10회")).toBe("4인 팀");
    expect(ptTeamTag(T20)).toBe("");
    expect(ptTicketText(`2:1 ${T10}`)).toBe("2:1 10회");
  });
});

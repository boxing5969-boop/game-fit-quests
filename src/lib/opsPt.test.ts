import { describe, expect, it } from "vitest";
import { classifyTicket, computePtMonth, perUseRate, withPtLabels, withholding33, type OpsPtEvent, type OpsPtMember, type OpsPtRate } from "./opsPt";

// 예시 수당표 (실제 금액은 DB 에만)
const rates: OpsPtRate[] = [
  { team_size: 1, sessions: 10, session_rate: 30000, valid_from: "2026-01-01" },
  { team_size: 1, sessions: 20, session_rate: 30000, valid_from: "2026-01-01" },
  { team_size: 4, sessions: 10, session_rate: 80000, valid_from: "2026-01-01" },
  { team_size: 4, sessions: 20, session_rate: 70000, valid_from: "2026-01-01" },
  { team_size: 5, sessions: 10, session_rate: 90000, valid_from: "2026-01-01" },
  { team_size: 5, sessions: 20, session_rate: 80000, valid_from: "2026-01-01" },
];

const ev = (over: Partial<OpsPtEvent>): OpsPtEvent => ({
  id: Math.random().toString(36).slice(2),
  member_user_id: "m1",
  member_name: "회원1",
  ticket_name: "퍼스널 트레이닝 20회권",
  before: 10,
  after: 9,
  used: 1,
  kind: "used",
  status: "auto",
  coach_staff_id: "c1",
  work_date: "2026-11-03",
  detected_at: "2026-11-03T01:00:00Z",
  note: null,
  ...over,
});

describe("153운영본부 PT 수당", () => {
  it("수업권 이름으로 1:1 · 팀을 가른다", () => {
    expect(classifyTicket("퍼스널 트레이닝 20회권")).toEqual({ teamSize: 1, sessions: 20 });
    expect(classifyTicket("팀PT 4인 10회")).toEqual({ teamSize: 4, sessions: 10 });
    expect(classifyTicket("5:1 팀 PT 20회권")).toEqual({ teamSize: 5, sessions: 20 });
  });

  it("1:1 은 1회 3만원, 팀은 차감된 팀원 1명당 = 팀 1회 ÷ 정원", () => {
    expect(perUseRate(rates, "퍼스널 트레이닝 10회권", "2026-11-01")).toBe(30000);
    expect(perUseRate(rates, "팀PT 4인 10회", "2026-11-01")).toBe(20000);
    expect(perUseRate(rates, "팀PT 4인 20회", "2026-11-01")).toBe(17500);
    expect(perUseRate(rates, "팀PT 5인 10회", "2026-11-01")).toBe(18000);
    expect(perUseRate(rates, "팀PT 5인 20회", "2026-11-01")).toBe(16000);
  });

  it("팀원 4명이 모두 오면 팀 1회 수당과 같다", () => {
    const team = ["a", "b", "c", "d"].map((m) => ev({ member_user_id: m, member_name: m, ticket_name: "팀PT 4인 10회" }));
    expect(computePtMonth(team, [], rates, "c1").gross).toBe(80000);
  });

  it("2:1 · 팀은 수업 1번 = 팀 1회 수당 — 혼자 와도 같고, 둘 다 와도 같다 (12/4 대표님)", () => {
    const r2 = [...rates, { team_size: 1, sessions: 20, session_rate: 30000, valid_from: "2026-01-01" }];
    const two = (m: string, date: string, used = 1) => ev({ member_user_id: m, member_name: m, ticket_name: "2:1 퍼스널 트레이닝 20회권", work_date: date, used });
    expect(computePtMonth([two("a", "2026-11-25"), two("b", "2026-11-25")], [], r2, "c1").gross).toBe(30000);
    expect(computePtMonth([two("a", "2026-11-26")], [], r2, "c1").gross).toBe(30000);
    expect(computePtMonth([two("a", "2026-11-27", 2)], [], r2, "c1").gross).toBe(60000);
    expect(computePtMonth([two("a", "2026-11-28"), two("b", "2026-11-28"), two("c", "2026-11-28"), two("d", "2026-11-28")], [], r2, "c1").gross).toBe(60000);
    const solo = ["a"].map((m) => ev({ member_user_id: m, member_name: m, ticket_name: "팀PT 4인 10회" }));
    expect(computePtMonth(solo, [], rates, "c1").gross).toBe(80000);
  });

  it("확인 전(수업권 끝남) · 뺀 기록은 수당에 넣지 않는다", () => {
    const s = computePtMonth(
      [ev({}), ev({ used: 2, before: 9, after: 7 }), ev({ kind: "ended", status: "check" }), ev({ status: "excluded" })],
      [],
      rates,
      "c1",
    );
    expect(s.uses).toBe(3);
    expect(s.gross).toBe(90000);
    expect(s.toCheck).toHaveLength(1);
  });

  it("다른 코치 기록은 빼고, 코치 화면(수당표 없음)은 금액이 없다", () => {
    const s = computePtMonth([ev({}), ev({ coach_staff_id: "c2" })], [], null, "c1");
    expect(s.uses).toBe(1);
    expect(s.gross).toBeNull();
  });

  it("3.3% — 소득세 3% · 지방소득세 0.3%, 10원 미만 버림", () => {
    expect(withholding33(390000)).toEqual({ income: 11700, local: 1170, total: 12870, net: 377130 });
    expect(withholding33(17500)).toEqual({ income: 520, local: 50, total: 570, net: 16930 });
  });

  it("수당표에 없는 수업권은 따로 센다", () => {
    const s = computePtMonth([ev({ ticket_name: "퍼스널 트레이닝 30회권" })], [], rates, "c1");
    expect(s.unpriced).toBe(1);
    expect(s.gross).toBe(0);
  });
});

// 2026-12-10 대표님 「현동이는 1회에 2만5천원」 — 코치별 단가(지어낸 금액 · 코치 c2 만의 1:1 줄)
describe("코치별 PT 단가", () => {
  const withCoach: OpsPtRate[] = [
    ...rates,
    { team_size: 1, sessions: 10, session_rate: 25000, valid_from: "2026-12-01", coach_staff_id: "c2" },
    { team_size: 1, sessions: 20, session_rate: 25000, valid_from: "2026-12-01", coach_staff_id: "c2" },
  ];

  it("그 코치만의 줄이 있으면 그 줄 · 다른 코치는 지점 기본 그대로", () => {
    expect(perUseRate(withCoach, "퍼스널 트레이닝 20회권", "2026-12-08", "c2")).toBe(25000);
    expect(perUseRate(withCoach, "퍼스널 트레이닝 20회권", "2026-12-08", "c1")).toBe(30000);
    // 코치를 모르면(지점 전체) 지점 기본 — 다른 코치 줄이 더 최근이어도 끼어들지 않는다
    expect(perUseRate(withCoach, "퍼스널 트레이닝 20회권", "2026-12-08")).toBe(30000);
  });

  it("코치 줄이 시작하기 전 날짜 · 코치 줄이 없는 칸(팀 PT)은 지점 기본", () => {
    expect(perUseRate(withCoach, "퍼스널 트레이닝 20회권", "2026-11-30", "c2")).toBe(30000);
    expect(perUseRate(withCoach, "팀PT 4인 10회", "2026-12-08", "c2")).toBe(20000);
  });

  it("2:1 은 그 코치의 1:1 단가로 수업 한 번", () => {
    expect(perUseRate(withCoach, "2:1 퍼스널 트레이닝 20회권", "2026-12-08", "c2")).toBe(12500);
    const s = computePtMonth(
      [
        ev({ coach_staff_id: "c2", member_user_id: "m1", ticket_name: "2:1 퍼스널 트레이닝 20회권", work_date: "2026-12-08" }),
        ev({ coach_staff_id: "c2", member_user_id: "m2", ticket_name: "2:1 퍼스널 트레이닝 20회권", work_date: "2026-12-08" }),
      ],
      [],
      withCoach,
      "c2",
    );
    expect(s.gross).toBe(25000);
  });

  it("지점 전체 합계 — 코치마다 자기 단가로", () => {
    const events = [
      ev({ coach_staff_id: "c1", member_user_id: "m1", work_date: "2026-12-02" }),
      ev({ coach_staff_id: "c2", member_user_id: "m3", work_date: "2026-12-08" }),
    ];
    expect(computePtMonth(events, [], withCoach, "c1").gross).toBe(30000);
    expect(computePtMonth(events, [], withCoach, "c2").gross).toBe(25000);
    expect(computePtMonth(events, [], withCoach, null).gross).toBe(55000);
  });
});

// 2026-11-26 대표님 「이름이 이상하게 나와」 — 앱 이름이 기호 · 자음만인 회원은 PT 이름표로 (지어낸 이름)
describe("PT 이름표 입히기", () => {
  const mem = (user_id: string, name: string): OpsPtMember => ({ user_id, name, ticket: "퍼스널 트레이닝 20회권", remaining: 5, end_date: null, checked_at: null });
  const data = {
    branch: "b",
    members: [mem("m1", "◡̈"), mem("m2", "ㄹㅎ"), mem("m3", "김하나")],
    events: [ev({ member_user_id: "m1", member_name: "◡̈" }), ev({ member_user_id: null, member_name: "ㄹㅎ" }), ev({ member_user_id: "m3", member_name: "김하나" })],
  };
  const labels = [
    { user_id: "m1", label: "한하늘" },
    { user_id: "m2", label: " 강바다 " },
    { user_id: "m3", label: null },
  ];
  it("이름표가 있는 회원 · 차감 줄만 이름이 바뀌고 나머지는 그대로", () => {
    const d = withPtLabels(data, labels)!;
    expect(d.members.map((m) => m.name)).toEqual(["한하늘", "강바다", "김하나"]);
    // 회원 id 없는 차감 줄은 이름으로만 이어져 있어 그대로 둔다
    expect(d.events.map((e) => e.member_name)).toEqual(["한하늘", "ㄹㅎ", "김하나"]);
    expect(d.branch).toBe("b");
  });
  it("계산은 그대로 — 같은 회원 · 같은 횟수 · 같은 수당", () => {
    const before = computePtMonth(data.events, data.members, rates, "c1");
    const after = computePtMonth(withPtLabels(data, labels)!.events, withPtLabels(data, labels)!.members, rates, "c1");
    expect(after.uses).toBe(before.uses);
    expect(after.gross).toBe(before.gross);
    // 같은 횟수끼리는 이름 순이라 줄 순서만 바뀔 수 있다 — 회원(key)별로 견준다
    const rows = (s: typeof before) => s.members.map((m) => [m.key, m.usedThisMonth, m.pay]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    expect(rows(after)).toEqual(rows(before));
    expect(after.members.find((m) => m.key === "m1")?.name).toBe("한하늘");
  });
  it("이름표 목록이 없으면 받은 자료 그대로(같은 객체)", () => {
    expect(withPtLabels(data, undefined)).toBe(data);
    expect(withPtLabels(data, [])).toBe(data);
    expect(withPtLabels(data, [{ user_id: "m1", label: "  " }])).toBe(data);
    expect(withPtLabels(undefined, labels)).toBeUndefined();
  });
});

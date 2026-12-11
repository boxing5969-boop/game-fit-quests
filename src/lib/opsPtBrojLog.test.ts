import { describe, expect, it } from "vitest";

import {
  buildPtBrojLogSample,
  groupPtLogs,
  normalizePtBrojLog,
  ptLogCount,
  ptLogFetchedText,
  ptLogKind,
  ptLogLine,
  ptLogsAround,
  type PtBrojLogRow,
} from "./opsPtBrojLog";

// 지어낸 줄(실제 회원 아님) — 브로제이 로그기록 화면과 같은 모양(2026-12-11 확인)
const T = "퍼스널 트레이닝 20회권";
const entry = (at: string): PtBrojLogRow => ({
  at, service: "출석부", action: "출석 기록 생성", content: "입장출석", reason: null, actor: "가온", ticket: null, before: null, after: null,
});
const ded = (at: string, before: number, after: number): PtBrojLogRow => ({
  at, service: "CRM", action: "예약권 수정", content: `${T} / 남은횟수 ${before} > ${after}`, reason: null, actor: "이용희", ticket: T, before, after,
});

describe("브로제이 로그 한 줄", () => {
  it("종류 — 출석 기록 생성 = 입장 · 줄면 차감 · 늘면 되돌림 · 그 밖", () => {
    expect(ptLogKind(entry("2026-12-09 16:03:23"))).toBe("entry");
    expect(ptLogKind(ded("2026-12-09 14:28:51", 5, 4))).toBe("deduct");
    expect(ptLogKind(ded("2026-11-11 17:48:05", 12, 13))).toBe("restore");
    expect(ptLogKind({ ...entry("2026-12-09 10:00:00"), action: "고객 정보 수정", content: "전화번호" })).toBe("other");
  });

  it("글 — 2회 한꺼번에는 (2회) · 그 밖은 작업 종류 · 내용", () => {
    expect(ptLogLine(entry("2026-12-09 16:03:23"))).toBe("입장");
    expect(ptLogLine(ded("2026-11-23 17:04:58", 10, 9))).toBe("차감 10 > 9");
    expect(ptLogLine(ded("2026-11-10 19:47:40", 14, 12))).toBe("차감 14 > 12 (2회)");
    expect(ptLogCount(ded("2026-11-10 19:47:40", 14, 12))).toBe(2);
    expect(ptLogLine(ded("2026-11-11 17:48:05", 12, 13))).toBe("되돌림 12 > 13");
    expect(ptLogLine({ ...entry("2026-12-09 10:00:00"), action: "예약권 연장", content: "-" })).toBe("예약권 연장");
  });
});

describe("하루씩 묶기 · 표시", () => {
  const rows = [
    entry("2026-12-09 16:03:23"),
    ded("2026-12-09 14:28:51", 5, 4), // 입장보다 먼저
    entry("2026-12-07 15:56:36"),
    ded("2026-12-07 16:34:06", 6, 5), // 보통 날
    ded("2026-11-09 22:09:12", 15, 14), // 입장 없는 날(노쇼)
    entry("2026-11-10 13:08:02"),
    ded("2026-11-10 19:47:40", 14, 12), // 2회
    ded("2026-11-11 17:48:05", 12, 13), // 되돌림
  ];
  const days = groupPtLogs(rows);
  const of = (d: string) => days.find((x) => x.date === d)!;

  it("날짜는 최근 먼저 · 하루 안은 이른 것 먼저", () => {
    expect(days.map((d) => d.date)).toEqual(["2026-12-09", "2026-12-07", "2026-11-11", "2026-11-10", "2026-11-09"]);
    expect(of("2026-12-09").rows.map((r) => r.at.slice(11))).toEqual(["14:28:51", "16:03:23"]);
  });

  it("신호 넷 — 입장보다 먼저 · 입장 없는 날 · 2회 이상 · 되돌림 / 보통 날은 없음", () => {
    expect(of("2026-12-09").flags).toEqual(["before_entry"]);
    expect(of("2026-12-07").flags).toEqual([]);
    expect(of("2026-11-09").flags).toEqual(["no_entry"]);
    expect(of("2026-11-10").flags).toEqual(["multi"]);
    expect(of("2026-11-11").flags).toEqual(["restore"]);
    expect(of("2026-11-10").deducted).toBe(2);
    expect(of("2026-11-11").restored).toBe(1);
  });

  it("입장과 거의 같이(10분 안) 먼저 찍힌 차감은 표시하지 않는다", () => {
    const near = groupPtLogs([ded("2026-12-01 15:37:28", 15, 14), entry("2026-12-01 15:37:48")]);
    expect(near[0].flags).toEqual([]);
    const edge = groupPtLogs([ded("2026-12-02 12:45:00", 14, 13), entry("2026-12-02 12:56:31")]);
    expect(edge[0].flags).toEqual(["before_entry"]);
  });

  it("그 무렵 로그 — 앞 3일 ~ 뒤 1일 · 이른 것 먼저", () => {
    const near = ptLogsAround(rows, "2026-11-10");
    expect(near.map((r) => r.at.slice(0, 10))).toEqual(["2026-11-09", "2026-11-10", "2026-11-10", "2026-11-11"]);
    expect(ptLogsAround(rows, "날짜 아님")).toEqual([]);
  });

  it("예시 자료에 신호 넷이 한 번씩 나온다", () => {
    const sample = groupPtLogs(buildPtBrojLogSample("2026-12-11").rows);
    const flags = sample.flatMap((d) => d.flags).sort();
    expect(flags).toEqual(["before_entry", "multi", "no_entry", "restore"]);
  });
});

describe("서버 자료 다듬기", () => {
  it("모양이 어긋난 줄은 버리고 「-」는 비운다 · 숫자 글자는 숫자로", () => {
    const d = normalizePtBrojLog({
      member_name: "가온",
      fetched_at: "2026-12-10T22:14:00+00:00",
      rows: [
        { at: "2026-12-09 14:28:51", service: "CRM", action: "예약권 수정", content: `${T} / 남은횟수 5 > 4`, reason: "-", actor: "이용희", ticket: T, before: "5", after: 4 },
        { at: "12/09 14:28", content: "x" },
        null,
      ],
    });
    expect(d.rows).toHaveLength(1);
    expect(d.rows[0]).toMatchObject({ reason: null, actor: "이용희", before: 5, after: 4 });
    expect(d.branch_fetched_at).toBeNull();
    expect(normalizePtBrojLog(null)).toEqual({ member_name: "회원", fetched_at: null, branch_fetched_at: null, rows: [] });
  });

  it("마지막으로 읽은 때 — KST 「12/11 07:14」", () => {
    expect(ptLogFetchedText("2026-12-10T22:14:00+00:00")).toBe("12/11 07:14");
    expect(ptLogFetchedText(null)).toBe("");
  });
});

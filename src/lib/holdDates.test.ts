import { describe, expect, it } from "vitest";
import {
  addDaysYmd,
  approvedRange,
  dayLabel,
  holdDaysOf,
  holdRangeError,
  holdServerMessage,
  isYmd,
  kstToday,
  rangeLabel,
  startBounds,
} from "./holdDates";

const TODAY = "2026-12-16"; // 수요일
const rules = { today: TODAY, membershipEnd: "2026-12-31", minDays: 1, maxDays: 15 };

describe("홀딩 기간 — 날짜", () => {
  it("일수 · 더하기 · 요일 · 한국 오늘", () => {
    expect(holdDaysOf("2026-12-17", "2026-12-23")).toBe(7);
    expect(holdDaysOf("2026-12-16", "2026-12-16")).toBe(1);
    expect(holdDaysOf("2026-12-28", "2027-01-10")).toBe(14);
    expect(addDaysYmd("2026-12-31", 1)).toBe("2027-01-01");
    expect(dayLabel("2026-12-15")).toBe("12/15(화)");
    expect(rangeLabel("2026-12-17", "2026-12-23")).toBe("12/17(목)~12/23(수)");
    // UTC 15:30 = 한국 다음 날 00:30
    expect(kstToday(Date.parse("2026-12-16T15:30:00Z"))).toBe("2026-12-17");
    expect(isYmd("2026-12-16")).toBe(true);
    expect(isYmd("2026-12-1")).toBe(false);
    expect(isYmd(null)).toBe(false);
  });

  it("시작일 범위 = 오늘 ~ 수강권 끝나는 날", () => {
    expect(startBounds(rules)).toEqual({ min: TODAY, max: "2026-12-31" });
    expect(startBounds({ today: TODAY, membershipEnd: null })).toEqual({ min: TODAY, max: null });
  });
});

describe("홀딩 기간 — 규칙", () => {
  it("지난 날짜(승원 님처럼 「화요일부터」)는 막고 안내", () => {
    expect(holdRangeError("2026-12-15", "2026-12-21", rules)).toBe("지나간 날짜는 홀딩할 수 없어요 · 오늘(12/16(수))부터 고를 수 있어요");
  });

  it("오늘 · 앞날은 된다 — 끝나는 날은 수강권 끝을 넘어도 된다(홀딩만큼 늘어남)", () => {
    expect(holdRangeError(TODAY, "2026-12-22", rules)).toBeNull();
    expect(holdRangeError("2026-12-28", "2027-01-11", rules)).toBeNull();
  });

  it("시작일은 수강권 끝나는 날까지 · 끝난 수강권은 안 된다", () => {
    expect(holdRangeError("2027-01-02", "2027-01-05", rules)).toBe("홀딩은 수강권이 끝나는 날(12/31(목))까지 시작해야 해요");
    expect(holdRangeError(TODAY, "2026-12-20", { ...rules, membershipEnd: "2026-12-10" })).toBe("수강권이 끝나 홀딩을 신청할 수 없어요");
    // 끝을 모르면(관리자 시험 등) 막지 않는다
    expect(holdRangeError("2027-03-01", "2027-03-05", { ...rules, membershipEnd: null })).toBeNull();
  });

  it("끝나는 날 · 일수 한도", () => {
    expect(holdRangeError("", "", rules)).toBe("시작일을 골라 주세요");
    expect(holdRangeError(TODAY, "", rules)).toBe("끝나는 날을 골라 주세요");
    expect(holdRangeError("2026-12-20", "2026-12-19", rules)).toBe("끝나는 날이 시작일보다 빨라요");
    expect(holdRangeError(TODAY, "2026-12-31", rules)).toBe("홀딩은 1~15일 사이로 골라 주세요(지금 16일)");
    // 서류 홀딩 7~30일
    expect(holdRangeError(TODAY, "2026-12-20", { ...rules, minDays: 7, maxDays: 30 })).toBe("홀딩은 7~30일 사이로 골라 주세요(지금 5일)");
    expect(holdRangeError(TODAY, "2026-12-16", { ...rules, minDays: 1, maxDays: 1 })).toBeNull();
    expect(holdRangeError(TODAY, "2026-12-17", { ...rules, minDays: 1, maxDays: 1 })).toBe("이번 홀딩은 1일로 골라 주세요(지금 2일)");
  });
});

describe("홀딩 기간 — 승인할 때", () => {
  it("시작일이 지났으면 승인한 날부터 같은 일수(대표님 「승인한 날부터」)", () => {
    expect(approvedRange("2026-12-17", 7, "2026-12-18")).toEqual({ start: "2026-12-18", end: "2026-12-24", shifted: true });
    expect(approvedRange("2026-12-17", 7, "2026-12-17")).toEqual({ start: "2026-12-17", end: "2026-12-23", shifted: false });
    expect(approvedRange("2026-12-20", 7, "2026-12-16")).toEqual({ start: "2026-12-20", end: "2026-12-26", shifted: false });
  });

  it("서버 오류 말 꺼내기", () => {
    expect(holdServerMessage("HOLD_PAST_START: 지나간 날짜는 홀딩할 수 없어요 · 오늘(12/16)부터 고를 수 있어요")).toBe(
      "지나간 날짜는 홀딩할 수 없어요 · 오늘(12/16)부터 고를 수 있어요",
    );
    expect(holdServerMessage("duplicate key")).toBeNull();
    expect(holdServerMessage(null)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { approvedHold, holdDaysOf, holdEndOf, holdRangeError, holdRangeText, holdServerMessage } from "./holdDates";

const TODAY = "2026-12-16"; // 수요일
const rules = { today: TODAY, memEnd: "2026-12-31", minDays: 1, maxDays: 15 };

describe("홀딩 기간 — 날짜", () => {
  it("시작하는 날과 끝나는 날을 둘 다 센다 · 해를 넘겨도 같다", () => {
    expect(holdDaysOf("2026-12-17", "2026-12-23")).toBe(7);
    expect(holdDaysOf(TODAY, TODAY)).toBe(1);
    expect(holdDaysOf("2026-12-28", "2027-01-10")).toBe(14);
    expect(holdDaysOf("2026-12-20", "2026-12-18")).toBe(-1);
    for (const n of [1, 7, 15, 30]) expect(holdDaysOf("2028-02-20", holdEndOf("2028-02-20", n))).toBe(n);
    expect(holdEndOf("2026-12-31", 7)).toBe("2027-01-06");
  });

  it("짧은 글", () => {
    expect(holdRangeText("2027-01-02", "2027-01-08")).toBe("1/2(토)~1/8(금)");
    expect(holdRangeText("2026-12-31", "2027-01-06")).toBe("12/31(목)~1/6(수)");
  });

  it("쳐 넣는 중인 이상한 해(0002년)에도 멈추지 않는다", () => {
    expect(holdEndOf("0002-01-05", 7)).toBe("0002-01-11");
    expect(holdRangeError("0002-01-05", "0002-01-11", rules)).toMatch(/^지나간 날짜/);
  });
});

describe("홀딩 기간 — 신청할 수 있나", () => {
  it("지나간 날짜는 막고 까닭을 알린다", () => {
    expect(holdRangeError("2026-12-15", "2026-12-21", rules)).toBe("지나간 날짜는 홀딩할 수 없어요. 오늘부터 골라 주세요");
  });

  it("오늘부터 수강권이 끝나는 날까지 시작할 수 있다 · 끝나는 날은 수강권 끝을 넘어도 된다(홀딩한 만큼 늘어난다)", () => {
    expect(holdRangeError(TODAY, "2026-12-22", rules)).toBeNull();
    expect(holdRangeError("2026-12-31", "2027-01-14", rules)).toBeNull();
    expect(holdRangeError("2027-01-01", "2027-01-05", rules)).toBe("홀딩은 수강권이 끝나는 날(12/31)까지 시작해야 해요");
  });

  it("끝난 수강권은 앱에서 안 된다 · 오늘 끝나는 수강권은 된다 · 끝을 모르면 막지 않는다", () => {
    expect(holdRangeError(TODAY, "2026-12-20", { ...rules, memEnd: "2026-12-15" })).toMatch(/^수강권이 끝나서/);
    expect(holdRangeError(TODAY, "2026-12-20", { ...rules, memEnd: TODAY })).toBeNull();
    for (const memEnd of [null, undefined]) expect(holdRangeError("2027-03-01", "2027-03-05", { ...rules, memEnd })).toBeNull();
  });

  it("프로필의 끝나는 날에 시각이 붙어 와도 날짜만 본다", () => {
    expect(holdRangeError("2026-12-31", "2027-01-02", { ...rules, memEnd: "2026-12-31T00:00:00+00:00" })).toBeNull();
  });

  it("안 고른 칸 · 거꾸로 고른 기간 · 일수 한도", () => {
    expect(holdRangeError("", "", rules)).toBe("시작하는 날을 골라 주세요");
    expect(holdRangeError(TODAY, "", rules)).toBe("끝나는 날을 골라 주세요");
    expect(holdRangeError("2026-12-20", "2026-12-19", rules)).toBe("끝나는 날이 시작하는 날보다 빨라요");
    expect(holdRangeError(TODAY, "2026-12-30", rules)).toBeNull(); // 15일
    expect(holdRangeError(TODAY, "2026-12-31", rules)).toBe("이번에는 15일까지 쉴 수 있어요. 지금 고른 기간은 16일이에요");
    const doc = { ...rules, minDays: 7, maxDays: 30 };
    expect(holdRangeError(TODAY, "2026-12-21", doc)).toBe("한 번에 7일부터 신청할 수 있어요. 지금 고른 기간은 6일이에요");
    expect(holdRangeError(TODAY, "2027-01-14", doc)).toBeNull(); // 30일
    expect(holdRangeError(TODAY, "2027-01-15", doc)).toMatch(/^이번에는 30일까지/);
  });
});

describe("홀딩 기간 — 승인할 때", () => {
  it("시작하는 날이 지났으면 승인한 날부터 같은 일수", () => {
    expect(approvedHold("2026-12-17", 7, "2026-12-18")).toEqual({ start: "2026-12-18", end: "2026-12-24", late: true });
    expect(approvedHold("2026-12-17", 7, "2026-12-17")).toEqual({ start: "2026-12-17", end: "2026-12-23", late: false });
    expect(approvedHold("2026-12-20", 7, TODAY)).toEqual({ start: "2026-12-20", end: "2026-12-26", late: false });
  });

  it("서버가 막은 까닭만 꺼낸다", () => {
    expect(holdServerMessage("HOLD_PAST_START: 지나간 날짜는 홀딩할 수 없어요. 오늘부터 골라 주세요")).toBe(
      "지나간 날짜는 홀딩할 수 없어요. 오늘부터 골라 주세요",
    );
    for (const m of ["duplicate key value", "", null, undefined]) expect(holdServerMessage(m)).toBeNull();
  });
});

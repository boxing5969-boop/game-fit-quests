import { describe, expect, it } from "vitest";
import { adSendAt, mdKo, winbackSms, type WinbackTextInput } from "../../supabase/functions/_shared/winback21.ts";

const base: WinbackTextInput = {
  name: "홍길동",
  branchName: "153복싱짐 선릉역점",
  claimUntil: "2026-12-26",
  endOn: "2027-01-01",
  visits: 4,
  passDays: 21,
  goalVisits: 10,
  renewBenefit: null,
  optoutLine: "무료수신거부 080-870-1666",
};

describe("21일 건강습관 문자", () => {
  it("광고 머리 · 수신거부 · 서명", () => {
    const s = winbackSms("gift", base);
    expect(s.startsWith("(광고) 153복싱짐 선릉역점\n홍길동님")).toBe(true);
    expect(s.endsWith("무료수신거부 080-870-1666")).toBe(true);
    expect(s).toContain("153 건강과 행복. 153복싱짐");
    expect(s).toContain("12월 26일까지");
    expect(s).toContain("myboxer153.com/membership");
  });
  it("회원 글에 도장 · 줄표 없음", () => {
    for (const st of ["gift", "remind", "end3"] as const) {
      const s = winbackSms(st, { ...base, renewBenefit: "2만원 할인" });
      expect(s).not.toMatch(/도장|—|–|═/);
    }
  });
  it("재등록 혜택이 비면 그 문장을 뺀다", () => {
    expect(winbackSms("end3", base)).not.toContain("혜택");
    expect(winbackSms("end3", { ...base, renewBenefit: "2만원 할인" })).toContain("10일을 채우신 분께는 재등록하실 때 2만원 할인 혜택");
    expect(winbackSms("end3", { ...base, visits: 10, renewBenefit: "2만원 할인" })).toContain("목표 10일을 채우셔서");
  });
  it("날짜 · 보낼 시각", () => {
    expect(mdKo("2027-01-01")).toBe("1월 1일");
    const day = new Date("2026-12-12T05:00:00Z"); // 14시
    expect(adSendAt(day).getTime()).toBe(day.getTime());
    expect(adSendAt(new Date("2026-12-12T13:30:00Z")).toISOString()).toBe("2026-12-12T23:00:00.000Z"); // 22:30 → 다음 날 08시
    expect(adSendAt(new Date("2026-12-12T20:00:00Z")).toISOString()).toBe("2026-12-12T23:00:00.000Z"); // 05시 → 그날 08시
  });
});

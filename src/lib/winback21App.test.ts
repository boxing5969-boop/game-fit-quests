import { describe, expect, it } from "vitest";
import { claimError, sentText, startChoices, trackCells, winbackPhase, type WinbackGift } from "./winback21";

const g: WinbackGift = {
  id: "x", status: "claimed", branch_name: "153복싱짐 선릉역점", offered_at: "", claim_until: "2026-12-26", claimed_at: "",
  start_on: "2026-12-12", end_on: "2027-01-01", broj_done_at: null, visit_days: ["2026-12-12", "2026-12-14"], today: "2026-12-15",
  pass_days: 21, goal_visits: 10, renew_benefit: null,
};

describe("21일 건강습관 앱", () => {
  it("21칸 기록판", () => {
    const c = trackCells(g);
    expect(c).toHaveLength(21);
    expect(c[0].state).toBe("went");
    expect(c[1].state).toBe("missed");
    expect(c[2].state).toBe("went");
    expect(c[3].state).toBe("today");
    expect(c[20]).toEqual({ date: "2027-01-01", day: 21, state: "future" });
  });
  it("단계 · 날 고르기", () => {
    expect(winbackPhase(g)).toBe("running");
    expect(winbackPhase({ ...g, today: "2026-12-10" })).toBe("before");
    expect(winbackPhase({ ...g, today: "2027-01-02" })).toBe("ended");
    expect(winbackPhase({ ...g, status: "offered", start_on: null, end_on: null })).toBe("offer");
    expect(startChoices("2026-12-20", "2026-12-26")).toHaveLength(7);
    expect(startChoices("2026-12-12", "2026-12-26")).toHaveLength(14);
  });
  it("글", () => {
    expect(claimError("x EXPIRED")).toContain("지났어요");
    expect(sentText({ gift: { how: "app", note: "no_consent" } }, "gift")).toContain("동의 없음");
    expect(sentText({}, "gift")).toBe("");
  });
});

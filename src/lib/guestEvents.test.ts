import { describe, expect, it } from "vitest";
import { GUEST_EVENTS } from "@/data/guestEvents";
import { GYM_NOTICES } from "@/data/gymNotices";
import { guestEventFor, guestEventTodayKey } from "./guestEvents";

const SUN = "153복싱짐 선릉역점";
const at = (iso: string) => Date.parse(iso);

describe("하루 행사 안내 팝업", () => {
  it("선릉역점만 · 12/2 0시부터 12/11 밤 11시 전까지", () => {
    expect(guestEventFor(SUN, at("2026-12-01T23:59:00+09:00"))).toBeNull();
    expect(guestEventFor(SUN, at("2026-12-02T09:00:00+09:00"))?.id).toBe("20261211-guest-seominje");
    expect(guestEventFor(` ${SUN} `, at("2026-12-11T22:59:00+09:00"))?.id).toBe("20261211-guest-seominje");
    expect(guestEventFor(SUN, at("2026-12-11T23:00:00+09:00"))).toBeNull();
    expect(guestEventFor("153복싱짐 칠금점", at("2026-12-03T12:00:00+09:00"))).toBeNull();
    expect(guestEventFor(null, at("2026-12-03T12:00:00+09:00"))).toBeNull();
  });

  it("오늘 하루 보지 않기 — 한국 날짜가 바뀌면 다른 칸", () => {
    expect(guestEventTodayKey("x", "u", at("2026-12-02T23:00:00+09:00"))).not.toBe(guestEventTodayKey("x", "u", at("2026-12-03T00:10:00+09:00")));
  });

  it("글 — 긴 줄표 · 홍보 낱말 없이 · TV 공지와 같은 약력", () => {
    const tv = GYM_NOTICES.find((n) => n.id === "20261202-guest-seominje")!;
    for (const e of GUEST_EVENTS) {
      const text = [e.chip, e.title, e.lead, e.profileTitle, e.foot, ...e.profile, ...e.facts.map((f) => `${f.label} ${f.value}`)].join(" ");
      expect(text).not.toMatch(/[—–]/);
      expect(text).not.toMatch(/선착순|마감 임박|놓치지|단 하루|지금 바로|무료/);
      expect(text).not.toMatch(/서민재/);
      for (const w of ["12체급", "60kg", "2022", "2024"]) expect(tv.proofs.join(" ")).toContain(w);
      expect(e.facts.map((f) => f.label)).toEqual(["일시", "장소", "내용"]);
    }
  });
});

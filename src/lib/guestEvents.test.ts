import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GUEST_EVENTS } from "@/data/guestEvents";
import { GYM_NOTICES } from "@/data/gymNotices";
import { eventAppliedKey, guestEventFor, guestEventsFor, guestEventTodayKey } from "./guestEvents";

const SUN = "153복싱짐 선릉역점";
const at = (iso: string) => Date.parse(iso);
const GUESTS = GUEST_EVENTS.filter((e) => e.kind !== "entry");
const ENTRIES = GUEST_EVENTS.filter((e) => e.kind === "entry");

describe("하루 행사 안내 팝업", () => {
  it("선릉역점만 · 12/2 0시부터 12/11 밤 11시 전까지", () => {
    expect(guestEventFor(SUN, at("2026-12-01T23:59:00+09:00"), GUESTS)).toBeNull();
    expect(guestEventFor(SUN, at("2026-12-02T09:00:00+09:00"), GUESTS)?.id).toBe("20261211-guest-seominje");
    expect(guestEventFor(` ${SUN} `, at("2026-12-11T22:59:00+09:00"), GUESTS)?.id).toBe("20261211-guest-seominje");
    expect(guestEventFor(SUN, at("2026-12-11T23:00:00+09:00"), GUESTS)).toBeNull();
    expect(guestEventFor("153복싱짐 칠금점", at("2026-12-03T12:00:00+09:00"))).toBeNull();
    expect(guestEventFor(null, at("2026-12-03T12:00:00+09:00"))).toBeNull();
  });

  it("오늘 하루 보지 않기 — 한국 날짜가 바뀌면 다른 칸", () => {
    expect(guestEventTodayKey("x", "u", at("2026-12-02T23:00:00+09:00"))).not.toBe(guestEventTodayKey("x", "u", at("2026-12-03T00:10:00+09:00")));
  });

  it("글 — 긴 줄표 · 홍보 낱말 없이 · TV 공지와 같은 약력", () => {
    const tv = GYM_NOTICES.find((n) => n.id === "20261202-guest-seominje")!;
    for (const e of GUESTS) {
      const text = [e.chip, e.title, e.lead, e.profileTitle, e.foot, ...e.profile, ...e.facts.map((f) => `${f.label} ${f.value}`)].join(" ");
      expect(text).not.toMatch(/[—–]/);
      expect(text).not.toMatch(/선착순|마감 임박|놓치지|단 하루|지금 바로|무료/);
      expect(text).not.toMatch(/서민재/);
      for (const w of ["12체급", "60kg", "2022", "2024"]) expect(tv.proofs.join(" ")).toContain(w);
      expect(e.facts.map((f) => f.label)).toEqual(["일시", "장소", "내용"]);
    }
  });

  it("대회 참가 신청(NO KO NO WIN) — 4개 지점 모든 계정 · 1차는 12/9 밤 10시까지 · 2차는 1/3까지", () => {
    const ALL = ["153복싱짐 선릉역점", "153복싱짐 칠금점", "153복싱짐 잠실점", "153복싱짐 역삼점"];
    for (const b of ALL) {
      expect(guestEventFor(b, at("2026-12-07T23:59:00+09:00"), ENTRIES)).toBeNull();
      expect(guestEventFor(b, at("2026-12-08T12:00:00+09:00"), ENTRIES)?.id).toBe("20261209-entry-nokonowin-r1");
      expect(guestEventFor(b, at("2026-12-09T21:59:00+09:00"), ENTRIES)?.id).toBe("20261209-entry-nokonowin-r1");
      expect(guestEventFor(b, at("2026-12-09T22:00:00+09:00"), ENTRIES)?.id).toBe("20270103-entry-nokonowin-r2");
      expect(guestEventFor(b, at("2027-01-03T23:59:00+09:00"), ENTRIES)?.id).toBe("20270103-entry-nokonowin-r2");
      expect(guestEventFor(b, at("2027-01-04T00:00:00+09:00"), ENTRIES)).toBeNull();
    }
    expect(guestEventFor("153본사", at("2026-12-08T12:00:00+09:00"))).toBeNull();
    expect(guestEventFor("", at("2026-12-08T12:00:00+09:00"))).toBeNull();
  });

  it("맞는 행사가 여럿이면 차례로 — 선릉역점 12/8 은 대회 신청 다음 선수 방문 · 칠금점은 대회 신청만", () => {
    expect(guestEventsFor(SUN, at("2026-12-08T12:00:00+09:00")).map((e) => e.id)).toEqual([
      "20261209-entry-nokonowin-r1",
      "20261211-guest-seominje",
    ]);
    expect(guestEventsFor("153복싱짐 칠금점", at("2026-12-08T12:00:00+09:00")).map((e) => e.id)).toEqual(["20261209-entry-nokonowin-r1"]);
    expect(guestEventsFor(null, at("2026-12-08T12:00:00+09:00"))).toEqual([]);
  });

  it("대회 글 — 신청 페이지 · 문자와 같은 사실 · 긴 줄표 · 금칙 없이 · 신청 단추는 정적 신청 페이지", () => {
    const page = readFileSync("public/events/nokonowin/index.html", "utf8");
    expect(ENTRIES).toHaveLength(2);
    for (const e of ENTRIES) {
      const text = [e.chip, e.heroName, e.heroLine, e.title, e.lead, e.profileTitle, e.foot, ...e.profile, ...e.facts.map((f) => `${f.label} ${f.value}`)].join(" ");
      expect(text).not.toMatch(/[—–]/);
      expect(text).not.toMatch(/국가대표|최고|프리미엄|보장|무조건|놓치지|지금 바로|무료/);
      expect(e.slug).toBe("nokonowin");
      expect(e.cta).toEqual({ label: "신청하러 가기", href: "/events/nokonowin/?from=app" });
      expect(e.facts.map((f) => f.label)).toEqual(["일시", "장소", "경기", "참가비", "신청"]);
      expect(e.facts.find((f) => f.label === "참가비")?.value).toContain("대회 참가비와 대회 당일 경비");
      expect(page).toContain("대회 참가비와 대회 당일 경비");
      for (const p of ["프로 전적이 있는 사람", "아마추어 지역 · 전국 대회에 나간 적이 있는 사람", "종합격투기 등 비슷한 종목의 선수", "건강에 이상이 있거나 임신 중인 사람"]) {
        expect(e.profile.some((line) => line.startsWith(p))).toBe(true);
        expect(page).toContain(p);
      }
    }
    // 신청을 마친 기기 — 신청 페이지가 같은 칸에 남긴다(앱이 읽어서 팝업을 끈다)
    expect(eventAppliedKey("nokonowin")).toBe("153event:applied:nokonowin");
    expect(page).toContain('"153event:applied:" + "nokonowin"');
    expect(page).toContain('p_source: FROM_APP ? "app" : "link"');
  });
});

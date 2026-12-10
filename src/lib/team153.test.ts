import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  GEAR_IDS,
  REQUIRED_GEAR,
  TEAM153_DEMO_ADMIN,
  TEAM153_OFF,
  divisionLabel,
  entryLine,
  gearDone,
  gearFor,
  gearProgress,
  gearRequestText,
  gearRequests,
  linkState,
  nextTask,
  normalizeChecks,
  normalizeTeam153Admin,
  normalizeTeam153Me,
  normalizeTeam153Roster,
  scheduleView,
  shortDate,
  team153Demo,
  team153ErrorText,
  team153Stage,
} from "@/lib/team153";
import { daysUntil, ddayLabel, kstToday, md, repBandText } from "@/lib/team153Band";
import { GEAR_STATE_LABEL, TEAM153_GEAR, TEAM153_NO_PROFIT, TEAM153_SCHEDULE } from "@/data/team153Content";
import { TEAM153_GUIDE, TEAM153_INFO } from "@/data/team153Guide";

// 한국 시간 2026-12-10 15:00 = UTC 06:00
const NOW = new Date("2026-12-10T06:00:00Z");
const SQL = readFileSync("supabase/migrations/20261210140242_team153_step1.sql", "utf8");

describe("153 대표선수단 — 서버 값 읽기", () => {
  it("켜져 있지 않거나 모양이 틀리면 꺼진 것으로", () => {
    expect(normalizeTeam153Me(null)).toEqual(TEAM153_OFF);
    expect(normalizeTeam153Me({ ok: true, on: false })).toEqual(TEAM153_OFF);
    expect(normalizeTeam153Me({ ok: false, error: "LOGIN" }).on).toBe(false);
  });

  it("team153_me 를 읽는다 — 신청 · 팀 숫자 · 체크 · 숨김 · 새 칭호", () => {
    const me = normalizeTeam153Me({
      ok: true,
      on: true,
      show_until: "2027-01-31",
      event: { slug: "nokonowin", title: "NO KO NO WIN", date: "2027-01-23", venue: "과기대", closes_at: "2027-01-03T14:59:59Z", open: true },
      entry: { no: "N-1", status: "paid", division: "adult2030", wish_class: "-70", weight_kg: "71.5", gender: "m", paid_at: "x", linked_now: true },
      team: { paid: 2, applied: "5", linked: 1 },
      checks: { uniform: { s: "market", n: "상의 L" }, shoes: { s: "skip", n: null }, nope: { s: "have" }, idcard: { s: "bad" } },
      hide: true,
      title_now: true,
      staff: false,
    });
    expect(me.on).toBe(true);
    expect(me.event?.date).toBe("2027-01-23");
    expect(me.entry?.weightKg).toBe(71.5);
    expect(me.entry?.linkedNow).toBe(true);
    expect(me.team).toEqual({ paid: 2, applied: 5, linked: 1 });
    expect(me.checks).toEqual({ uniform: { state: "market", note: "상의 L" }, shoes: { state: "skip", note: null } });
    expect(me.hide).toBe(true);
    expect(me.titleNow).toBe(true);
  });

  it("옛 체크 모양({item: 'have'})도 읽고 메모는 40자까지", () => {
    expect(normalizeChecks({ mouthguard: "have", handwrap: { s: "have", n: "가".repeat(60) } })).toEqual({
      mouthguard: { state: "have", note: null },
      handwrap: { state: "have", note: "가".repeat(40) },
    });
  });

  it("명단 · 운영진 목록 — 이름 없는 줄 · 모르는 상태는 버린다", () => {
    const r = normalizeTeam153Roster({ ok: true, on: true, unlinked: 2, reps: [{ user_id: "a", name: "가" }, { name: "id 없음" }] });
    expect(r.reps.map((x) => x.userId)).toEqual(["a"]);
    expect(r.unlinked).toBe(2);
    const a = normalizeTeam153Admin({ ok: true, scope: "*", entries: [{ id: "e1", status: "paid", name: "가", cand_count: 1 }, { id: "e2", status: "canceled" }] });
    expect(a.entries).toHaveLength(1);
    expect(linkState(a.entries[0])).toBe("one");
  });
});

describe("날짜 · D-day (한국 날짜)", () => {
  it("오늘 · 남은 날 · 띠 글", () => {
    expect(kstToday(NOW)).toBe("2026-12-10");
    expect(kstToday(new Date("2026-12-10T15:30:00Z"))).toBe("2026-12-11"); // 한국 자정 넘김
    expect(daysUntil("2027-01-23", NOW)).toBe(44);
    expect(ddayLabel("2027-01-23", NOW)).toBe("D-44");
    expect(ddayLabel("2026-12-10", NOW)).toBe("D-DAY");
    expect(ddayLabel("2026-12-09", NOW)).toBeNull();
    expect(repBandText("2027-01-23", NOW)).toBe("D-44");
    expect(repBandText("2026-12-01", NOW)).toBe("12/1 출전");
    expect(md("2027-01-03")).toBe("1/3");
  });

  it("요일이 공문과 같다 — 1/6 수 · 1/16 토 · 1/23 토", () => {
    expect(shortDate("2027-01-06")).toBe("1월 6일(수)");
    expect(shortDate("2027-01-16")).toBe("1월 16일(토)");
    expect(shortDate("2027-01-23")).toBe("1월 23일(토)");
    expect(shortDate("2027-01-17")).toBe("1월 17일(일)");
    expect(shortDate("2027-01-19")).toBe("1월 19일(화)");
  });

  it("일정 — 날짜 순 · 다음 칸 하나 · 지난 칸", () => {
    const dates = TEAM153_SCHEDULE.map((s) => s.date);
    expect([...dates].sort()).toEqual(dates);
    const v = scheduleView(TEAM153_SCHEDULE, new Date("2027-01-10T03:00:00Z"));
    expect(v.filter((s) => s.state === "next").map((s) => s.title)).toEqual(["체급 바꾸기 마감"]);
    expect(v.filter((s) => s.state === "past")).toHaveLength(2);
  });
});

describe("내 자리 · 다음 할 일", () => {
  it("입금 확인 = 대표선수 · 입금 전 = 신청 · 코치진 · 응원 · 신청 받는 중", () => {
    expect(team153Stage(team153Demo("rep"))).toBe("rep");
    expect(team153Stage(team153Demo("applied"))).toBe("applied");
    expect(team153Stage(team153Demo("staff"))).toBe("staff");
    expect(team153Stage(team153Demo("fan"))).toBe("fan");
    expect(team153Stage({ ...team153Demo("fan"), team: { paid: 0, applied: 3, linked: 0 } })).toBe("join");
    expect(team153Stage(TEAM153_OFF)).toBe("none");
  });

  it("준비물 — 꼭 챙길 것 4개 · 153에 맡김 · 복싱화는 운동화도 끝", () => {
    expect(REQUIRED_GEAR).toEqual(["uniform", "mouthguard", "handwrap", "idcard"]);
    const p = gearProgress(team153Demo("rep").checks);
    expect(p).toEqual({ done: 1, total: 4, left: ["uniform", "mouthguard", "idcard"], market: ["uniform"] });
    expect(gearDone("shoes", { state: "skip", note: null })).toBe(true);
    expect(gearDone("uniform", { state: "skip", note: null })).toBe(false);
    expect(gearDone("uniform", { state: "market", note: null })).toBe(false);
  });

  it("다음 할 일 — 입금 → 준비물 → 일정, 대회 3일 전 가방 · 그날 계체", () => {
    expect(nextTask(team153Demo("applied"), NOW)?.title).toBe("참가비 입금하기");
    expect(nextTask(team153Demo("rep"), NOW)?.title).toBe("준비물 3개 남았어요");
    const ready = {
      ...team153Demo("rep"),
      checks: Object.fromEntries(REQUIRED_GEAR.map((id) => [id, { state: "have" as const, note: null }])),
    };
    expect(nextTask(ready, NOW)).toMatchObject({ title: "153 팀 신청 마감", tab: "schedule" });
    expect(nextTask(ready, new Date("2027-01-20T03:00:00Z"))?.title).toBe("가방 싸기");
    expect(nextTask(ready, new Date("2027-01-23T00:00:00Z"))?.title).toBe("오늘 계체 오전 7~9시");
    expect(nextTask(ready, new Date("2027-01-25T03:00:00Z"))?.title).toBe("수고했어요");
    expect(nextTask(team153Demo("staff"), NOW)?.tab).toBe("staff");
    expect(nextTask(team153Demo("fan"), NOW)).toBeNull();
  });

  it("부문 이름 · 체급 줄", () => {
    expect(divisionLabel("women_sr")).toBe("여성부 고·일반");
    expect(divisionLabel("nope")).toBeNull();
    expect(entryLine({ division: "adult2030", wishClass: "-70" })).toBe("일반부 20·30대 · -70kg");
    expect(entryLine({ division: "adult40", wishClass: null })).toBe("일반부 40대 · 체급은 코치님과 함께");
  });
});

describe("준비물 글 (14:08 대표님) · 서버와 같은 이름", () => {
  it("준비물 칸 이름 = 서버 team153_check_set 이 받는 이름 · 상태 이름도 같다", () => {
    const m = SQL.match(/v_item not in \(([^)]+)\)/);
    expect(m).not.toBeNull();
    const serverItems = m![1].split(",").map((x) => x.trim().replace(/'/g, ""));
    expect([...serverItems].sort()).toEqual([...GEAR_IDS].sort());
    expect(TEAM153_GEAR.map((g) => g.id).sort()).toEqual([...GEAR_IDS].sort());
    const st = SQL.match(/state in \(([^)]+)\)\),/);
    expect(st![1].split(",").map((x) => x.trim().replace(/'/g, "")).sort()).toEqual(Object.keys(GEAR_STATE_LABEL).sort());
  });

  it("낭심 · 가슴 보호대는 체육관 공용 · 헤드기어는 대회에서(내 것도) · 복싱화는 운동화도 · 새로 준비는 유니폼", () => {
    const by = Object.fromEntries(TEAM153_GEAR.map((g) => [g.id, g]));
    expect(by.groin.who).toBe("gym");
    expect(by.chest.who).toBe("gym");
    // 16:36 대표님 「헤드기어도 대회측이 준비도 해주고 개인용을 사용해도되는걸로알고있는데」
    expect(by.headgear.who).toBe("event");
    expect(by.headgear.note).toContain("내 것");
    expect(by.shoes.who).toBe("nice");
    expect(by.shoes.note).toContain("운동화");
    expect(by.shoes.states).toContain("skip");
    expect(by.uniform.note).toContain("새로 준비할 건 이것 하나");
    expect(TEAM153_NO_PROFIT.title).toContain("남기지 않아요");
    expect(TEAM153_NO_PROFIT.body).toContain("도매가");
  });

  it("성별 — 남성은 낭심 · 여성은 가슴 · 모르면 둘 다", () => {
    expect(gearFor("m").some((g) => g.id === "chest")).toBe(false);
    expect(gearFor("f").some((g) => g.id === "groin")).toBe(false);
    expect(gearFor(null).filter((g) => g.id === "groin" || g.id === "chest")).toHaveLength(2);
  });

  it("회원 글에 긴 줄표 · 이모지 · 금지 표현이 없다 (im-not-ai · 레벨업 표현 규칙)", () => {
    const texts = [
      ...TEAM153_GEAR.flatMap((g) => [g.name, g.note]),
      ...TEAM153_SCHEDULE.flatMap((s) => [s.title, s.note]),
      ...TEAM153_GUIDE.flatMap((s) => [s.title, ...s.lines, ...(s.list ?? [])]),
      ...TEAM153_INFO.flatMap((r) => [r.label, r.value, r.sub ?? ""]),
      TEAM153_NO_PROFIT.title,
      TEAM153_NO_PROFIT.body,
    ];
    for (const t of texts) {
      expect(t, t).not.toMatch(/[—–]/);
      expect(t, t).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
      expect(t, t).not.toMatch(/도장|결론적으로|벨트|계급/);
      // 처음 나가는 회원을 겁주는 문구 빼기 (2026-12-10 대표님 「상해보험 각자들어요 이런 문구는빼자」)
      expect(t, t).not.toMatch(/보험|책임지지|책임을 지지/);
    }
  });
});

describe("운영진 — 153에 맡긴 용품", () => {
  it("준비물 순서대로 · 사이즈 메모 · 주문 글", () => {
    const rows = gearRequests(TEAM153_DEMO_ADMIN.entries);
    expect(rows.map((r) => r.item)).toEqual(["uniform", "mouthguard"]);
    expect(rows[0].people[0]).toEqual({ name: "김복서", branch: "153복싱짐 선릉역점", note: "상의 L · 트렁크 M" });
    const text = gearRequestText(rows);
    expect(text).toContain("153 대표선수 용품 (체육관 도매가)");
    expect(text).toContain("유니폼 1개");
    expect(text).toContain("- 김복서 (선릉역점) · 상의 L · 트렁크 M");
    expect(gearRequestText([])).toBe("");
  });

  it("오류 말", () => {
    expect(team153ErrorText("NO_ENTRY")).toContain("신청");
    expect(team153ErrorText("PHONE_MISMATCH")).toContain("휴대폰");
    expect(team153ErrorText("???")).toBe("잠시 뒤에 다시 해 주세요");
  });
});

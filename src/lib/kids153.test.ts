import { beforeEach, describe, expect, it } from "vitest";
import { buildAppMenu, flatAppMenu } from "./appMenu";
import {
  captureKidsForce,
  clearKidsForce,
  KIDS_HIDDEN_MENU,
  KIDS_MISSIONS,
  KIDS_TILES,
  kidsAgeOf,
  kidsEligible,
  kidsGreeting,
  kidsHidesMenu,
  kidsModeOn,
  kstDate,
  readKidsPref,
  readKidsPreview,
  readStickers,
  saveKidsPref,
  saveKidsPreview,
  saveStickers,
  weekDates,
} from "./kids153";

const NOW = Date.parse("2026-12-14T07:00:00Z"); // 16:00 KST 월요일

describe("만 나이", () => {
  it("생일 전 · 당일 · 뒤 · 두 형식 · 이상한 값", () => {
    expect(kidsAgeOf("2013-12-14", NOW)).toBe(13);
    expect(kidsAgeOf("2013-12-15", NOW)).toBe(12);
    expect(kidsAgeOf("20131215", NOW)).toBe(12);
    expect(kidsAgeOf("2012-12-14", NOW)).toBe(14);
    expect(kidsAgeOf("", NOW)).toBeNull();
    expect(kidsAgeOf(null, NOW)).toBeNull();
    expect(kidsAgeOf("2013-13-01", NOW)).toBeNull();
    expect(kidsAgeOf("1899-01-01", NOW)).toBeNull();
    // 한국 시간 자정 넘어가는 순간(UTC 15:00 = KST 다음 날 0시)
    expect(kidsAgeOf("2013-12-15", Date.parse("2026-12-14T15:00:00Z"))).toBe(13);
  });
  it("가입 칸이 형식을 검사하지 않아 들어올 수 있는 모양도 읽는다(서버 _birth_mmdd 와 같은 폭)", () => {
    expect(kidsAgeOf("2013.12.14", NOW)).toBe(13);
    expect(kidsAgeOf("2013/12/15", NOW)).toBe(12);
    expect(kidsAgeOf("2013. 12. 14.", NOW)).toBe(13);
    expect(kidsAgeOf("2013-1-5", NOW)).toBe(13);
    expect(kidsAgeOf("2013 1 5", NOW)).toBe(13);
    expect(kidsAgeOf("2013-12-15T00:00:00", NOW)).toBe(12);
    expect(kidsAgeOf("20131214 00:00:00", NOW)).toBe(13);
    expect(kidsAgeOf("131214", NOW)).toBe(13); // YYMMDD — 올해 끝 두 자리 이하면 2000년대
    expect(kidsAgeOf("991231", NOW)).toBe(26);
    expect(kidsAgeOf("2013-12", NOW)).toBeNull();
    expect(kidsAgeOf("13-12-14", NOW)).toBeNull();
    expect(kidsAgeOf("2013.13.01", NOW)).toBeNull();
  });
  it("5세 미만으로 계산되면 생년 입력 실수로 보고 키즈 아님", () => {
    const base = { staff: false, guardianOnly: false };
    expect(kidsEligible({ ...base, age: 3 })).toBe(false);
    expect(kidsEligible({ ...base, age: 4 })).toBe(false);
    expect(kidsEligible({ ...base, age: 5 })).toBe(true);
    expect(kidsModeOn({ ...base, age: 2, pref: null, force: null })).toBe(false);
  });
});

describe("키즈 모드 켜기", () => {
  const base = { age: 10, staff: false, guardianOnly: false, pref: null, force: null } as const;
  it("만 13세 이하 회원은 기본으로 켜짐 · 14세부터 · 지도진 · 보호자 · 나이 모름은 꺼짐", () => {
    expect(kidsModeOn(base)).toBe(true);
    expect(kidsModeOn({ ...base, age: 13 })).toBe(true);
    expect(kidsModeOn({ ...base, age: 14 })).toBe(false);
    expect(kidsModeOn({ ...base, age: null })).toBe(false);
    expect(kidsModeOn({ ...base, staff: true })).toBe(false);
    expect(kidsModeOn({ ...base, guardianOnly: true })).toBe(false);
  });
  it("운영진 「키즈 화면으로 보기」 — 켜면 어른 · 지도진 계정도 키즈 화면 · 주소 ?kids=0 이 더 먼저", () => {
    expect(kidsModeOn({ ...base, age: 40, staff: true, preview: true })).toBe(true);
    expect(kidsModeOn({ ...base, age: 40, staff: true, preview: false })).toBe(false);
    expect(kidsModeOn({ ...base, age: 40, staff: true, preview: true, force: "off" })).toBe(false);
  });
  it("아이가 설정에서 끄면 꺼짐 · 어른은 설정으로 켤 수 없음 · 주소 ?kids= 가 가장 먼저", () => {
    expect(kidsModeOn({ ...base, pref: "off" })).toBe(false);
    expect(kidsModeOn({ ...base, age: 30, pref: "on" })).toBe(false);
    expect(kidsModeOn({ ...base, age: 30, staff: true, force: "on" })).toBe(true);
    expect(kidsModeOn({ ...base, force: "off" })).toBe(false);
    expect(kidsEligible({ age: 9, staff: false, guardianOnly: false })).toBe(true);
    expect(kidsEligible({ age: 9, staff: true, guardianOnly: false })).toBe(false);
  });
});

describe("이 기기 저장", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
  it("운영진 미리 보기 — 계정마다 이 기기에", () => {
    expect(readKidsPreview("u1")).toBe(false);
    saveKidsPreview("u1", true);
    expect(readKidsPreview("u1")).toBe(true);
    expect(readKidsPreview("u2")).toBe(false);
    expect(readKidsPreview(null)).toBe(false);
    saveKidsPreview("u1", false);
    expect(readKidsPreview("u1")).toBe(false);
  });
  it("설정 스위치 · 주소로 켜고 끄기(이번 창 유지)", () => {
    expect(readKidsPref("u1")).toBeNull();
    saveKidsPref("u1", "off");
    expect(readKidsPref("u1")).toBe("off");
    saveKidsPref("u1", null);
    expect(readKidsPref("u1")).toBeNull();
    expect(captureKidsForce("?kids=1")).toBe("on");
    expect(captureKidsForce("")).toBe("on"); // 다른 화면으로 가도 이번 창은 그대로
    expect(captureKidsForce("?kids=0")).toBe("off");
    clearKidsForce();
    expect(captureKidsForce("")).toBeNull();
  });
  it("스티커 책 — 40일까지만 · 이상한 값은 빈 책", () => {
    const book: Record<string, { show?: boolean }> = {};
    for (let i = 0; i < 50; i++) book[`2026-10-${String(i + 1).padStart(2, "0")}`] = { show: true };
    saveStickers("u1", book);
    expect(Object.keys(readStickers("u1"))).toHaveLength(40);
    window.localStorage.setItem("153kids:stickers:u2", "[1,2]");
    expect(readStickers("u2")).toEqual({});
  });
});

describe("메뉴 · 타일 · 날짜", () => {
  it("숨길 칸은 실제 전체 메뉴에 있는 주소다(이름이 바뀌면 시험이 알려 준다)", () => {
    const all = flatAppMenu({ diet: true, staff: true, office: true, market: true, crm: true, money: true, ringcam: true, ringrec: true, team153: true, world: true }).map(
      (m) => m.path,
    );
    for (const p of KIDS_HIDDEN_MENU) expect(all).toContain(p);
    const kids = buildAppMenu({ diet: true, market: true, ringrec: true, hide: (p) => KIDS_HIDDEN_MENU.has(p) });
    const flat = kids.flatMap((e) => ("items" in e ? [...e.items] : [e])).map((m) => m.path);
    expect(flat).toContain("/kids/vault");
    expect(flat).not.toContain("/messages");
    expect(flat).not.toContain("/diet");
  });
  it("숨김은 그 주소와 아래 주소까지(검색 · 알림 링크도) · 쿼리를 정해 둔 칸은 정확히 같을 때만", () => {
    expect(kidsHidesMenu("/messages")).toBe(true);
    expect(kidsHidesMenu("/messages/abc")).toBe(true);
    expect(kidsHidesMenu("/messages/to/u1")).toBe(true);
    expect(kidsHidesMenu("/myboxer/community?received=1")).toBe(true);
    expect(kidsHidesMenu("/membership?tab=pt")).toBe(true);
    expect(kidsHidesMenu("/membership-plans")).toBe(true);
    expect(kidsHidesMenu("/missions?selfrec=live")).toBe(true);
    expect(kidsHidesMenu("/missions")).toBe(false);
    expect(kidsHidesMenu("/missions?timer=1")).toBe(false);
    expect(kidsHidesMenu("/myboxer")).toBe(false);
    expect(kidsHidesMenu("/dietary")).toBe(false);
    for (const t of KIDS_TILES) expect(kidsHidesMenu(t.path)).toBe(false); // 키즈 타일은 하나도 안 가려진다
  });
  it("키즈 타일 9개(넓은 첫 칸 + 2열 8칸) · 금고 탈출이 첫 칸 · 미션 3개", () => {
    expect(KIDS_TILES).toHaveLength(9);
    expect(KIDS_TILES[0].path).toBe("/kids/vault");
    expect(KIDS_TILES.every((t) => !KIDS_HIDDEN_MENU.has(t.path))).toBe(true);
    expect(KIDS_MISSIONS.map((m) => m.id)).toEqual(["checkin", "vault", "show"]);
  });
  it("이번 주 월~일 · 한국 날짜 · 인사", () => {
    expect(weekDates(NOW)).toEqual([
      "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20",
    ]);
    expect(weekDates(Date.parse("2026-12-20T14:00:00Z"))[0]).toBe("2026-12-14"); // 일요일 23시
    expect(kstDate(Date.parse("2026-12-14T15:30:00Z"))).toBe("2026-12-15");
    expect(kidsGreeting("하준", Date.parse("2026-12-14T00:00:00Z"))).toBe("하준 복서, 좋은 아침!");
    expect(kidsGreeting("하준", NOW)).toBe("하준 복서, 반가워요!");
    expect(kidsGreeting("하준", Date.parse("2026-12-14T15:30:00Z"))).toBe("하준 복서, 오늘도 수고했어요!"); // 밤 0시 30분
  });
});

import { describe, expect, it } from "vitest";
import {
  BOXRAW_BOARD_PATH,
  boxrawCoachPath,
  boxrawDemoEntry,
  boxrawEntryView,
  boxrawManwon,
  parseBoxrawEntry,
} from "./boxrawCoach";

// 서버 boxraw_staff_entry() 답 모양 (2026-12-16 운영 DB 로 확인한 값과 같은 꼴 · 키는 지어낸 값)
const round = { slug: "2026-12", title: "2026년 12월 코치 지원", per_coach: 200000, total_cap: 2500000, price_basis: "sale", is_open: true, closes_at: null };
const sl = { branch: "153복싱짐 선릉역점", key: "sl-1234abcd" };
const ys = { branch: "153복싱짐 역삼점", key: "ys-1234abcd" };

describe("parseBoxrawEntry", () => {
  it("코치진이 아니거나 모양이 틀리면 null", () => {
    expect(parseBoxrawEntry({ ok: false, code: "NOT_STAFF" })).toBeNull();
    expect(parseBoxrawEntry(null)).toBeNull();
    expect(parseBoxrawEntry("x")).toBeNull();
  });
  it("링크 키 모양이 틀린 줄은 버린다", () => {
    const e = parseBoxrawEntry({ ok: true, round, open: true, branch: sl.branch, hq: false, board: false, links: [sl, { branch: "x", key: "bad key" }, null] });
    expect(e?.links).toEqual([sl]);
    expect(e?.round?.perCoach).toBe(200000);
  });
});

describe("boxrawEntryView", () => {
  it("선릉 코치 — 옷 고르기만 · 내 지점 키로", () => {
    const v = boxrawEntryView(parseBoxrawEntry({ ok: true, round, open: true, branch: sl.branch, hq: false, board: false, links: [sl] }));
    expect(v).toMatchObject({ coachPath: "/boxraw/?b=sl-1234abcd&from=app", boardPath: null, chip: "받는 중" });
    expect(v?.title).toBe("2026년 12월 코치 지원");
    expect(v?.sub).toBe("1인\u00a020만\u00a0원 · 고르고 보내면 주문은 대표님이 해요");
  });
  it("선릉 지점장 — 옷 고르기 + 현황판", () => {
    const v = boxrawEntryView(parseBoxrawEntry({ ok: true, round, open: true, branch: sl.branch, hq: false, board: true, links: [sl] }));
    expect(v?.coachPath).toBe(boxrawCoachPath(sl.key));
    expect(v?.boardPath).toBe(BOXRAW_BOARD_PATH);
  });
  it("본사 대표님(지점 없음) — 현황판만 · 다른 지점 링크로 옷 고르기를 열지 않는다", () => {
    const v = boxrawEntryView(parseBoxrawEntry({ ok: true, round, open: true, branch: "153본사", hq: true, board: true, links: [sl, ys] }));
    expect(v).toMatchObject({ coachPath: null, boardPath: BOXRAW_BOARD_PATH });
    expect(v?.sub).toContain("코치님 목록 · 장바구니 현황");
  });
  it("선릉에 계신 관리자 — 내 지점 옷 고르기 + 현황판", () => {
    const v = boxrawEntryView(parseBoxrawEntry({ ok: true, round, open: true, branch: sl.branch, hq: true, board: true, links: [sl, ys] }));
    expect(v).toMatchObject({ coachPath: boxrawCoachPath(sl.key), boardPath: BOXRAW_BOARD_PATH });
  });
  it("회차에 없는 지점(칠금) — 칸 없음", () => {
    expect(boxrawEntryView(parseBoxrawEntry({ ok: true, round, open: true, branch: "153복싱짐 칠금점", hq: false, board: false, links: [] }))).toBeNull();
  });
  it("마감한 회차 — 코치는 내 목록 보기 · 마감일 대신 안내", () => {
    const v = boxrawEntryView(parseBoxrawEntry({ ok: true, round: { ...round, is_open: false }, open: false, branch: sl.branch, hq: false, board: false, links: [sl] }));
    expect(v?.chip).toBe("마감");
    expect(v?.sub).toBe("받기 마감 · 보낸 목록은 볼 수 있어요");
  });
  it("마감일이 있으면 한국 날짜로", () => {
    const v = boxrawEntryView(parseBoxrawEntry({ ok: true, round: { ...round, closes_at: "2026-12-31T14:59:00Z" }, open: true, branch: sl.branch, hq: false, board: false, links: [sl] }));
    expect(v?.sub).toContain("12월\u00a031일까지");
  });
  it("회차가 하나도 없을 때 — 대표님만 현황판", () => {
    const v = boxrawEntryView(parseBoxrawEntry({ ok: true, round: null, open: false, branch: "153본사", hq: true, board: true, links: [] }));
    expect(v).toMatchObject({ coachPath: null, boardPath: BOXRAW_BOARD_PATH, chip: "마감" });
  });
  it("예시 셋", () => {
    expect(boxrawEntryView(boxrawDemoEntry("coach"))?.boardPath).toBeNull();
    expect(boxrawEntryView(boxrawDemoEntry("manager"))?.boardPath).toBe(BOXRAW_BOARD_PATH);
    expect(boxrawEntryView(boxrawDemoEntry("hq"))?.coachPath).toBeNull();
  });
});

describe("boxrawManwon", () => {
  it("말하듯이", () => {
    expect(boxrawManwon(200000)).toBe("20만 원");
    expect(boxrawManwon(125000)).toBe("12만 5천 원");
    expect(boxrawManwon(150950)).toBe("150,950원");
    expect(boxrawManwon(5000)).toBe("5,000원");
  });
});

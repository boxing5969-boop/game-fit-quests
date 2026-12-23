import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn() } }));

import { GYM_NOTICES } from "@/data/gymNotices";
import { BOXRAW_CODE, BOXRAW_LINK } from "@/data/boxraw";
import {
  NOTICE_MAX,
  NOTICE_TAB_MS,
  gymNoticesFor,
  msToNextTurn,
  noticeQrUrl,
  tv2TurnAt,
  type GymNotice,
} from "./gymNotices";
import { APP_ORIGIN, sceneIndexAt } from "./appValueReel";
import { TIMER_PRESETS } from "./boxingTimer";
import { maxMileageUse } from "./mileagePay";
import {
  BIG5_NAMES,
  STYLE_ITEM_COUNT_V2,
} from "../../supabase/functions/_shared/memberStyle.ts";

const SUNREUNG = "153복싱짐 선릉역점";
const TODAY = "2026-11-26";

/** TV 글 폭 어림 — 가치 전달 시험(appValueReel.test.ts)과 같은 셈: 한글 1칸 · 숫자 · 영문 0.58 · 빈칸 0.3 · 가운뎃점 0.5 · 꺾쇠 1 */
const units = (t: string) => {
  let u = 0;
  for (const ch of t) {
    if (/[ㄱ-ㆎ가-힣「」]/.test(ch)) u += 1;
    else if (ch === " ") u += 0.3;
    else if (ch === "·") u += 0.5;
    else if (/[,!:.]/.test(ch)) u += 0.35;
    else u += 0.58;
  }
  return u;
};

/** 153 브랜드 금칙 — 가치 전달 시험과 같은 목록 */
const BANNED =
  /국가대표|태릉|선수 ?출신|프로 ?출신|엘리트|메달|최고|프리미엄|압도적|무조건|보장|확정 ?혜택|벨트|계급|급수|잽부터|끝까지 ?붙|정성을 다|고객 만족|가족 같은|믿고 맡겨|년 전통|오삼코치|오사미|—|–|100%|건강 나이|일오삼|실패|밀린|못 ?했|못한/;

const visualText = (n: GymNotice): string[] => {
  const v = n.visual;
  switch (v.kind) {
    case "shower":
      return [v.status];
    case "style":
      return [v.title, ...v.bars.map((b) => b.label), v.foot];
    case "timer":
      return [v.preset, v.clock, v.round, v.sub];
    case "pass":
      return [v.nowLabel, v.nowSub, v.nextLabel, v.nextSub];
    case "brand":
      return [v.badge, v.sub];
    case "tech":
      return [v.badge];
    case "event":
      return [v.badge, v.date, v.time, v.sub, v.name];
  }
};
const allText = (n: GymNotice) => [n.tag, n.kicker, ...n.hook, n.answer, ...n.proofs, n.ease, ...(n.qr?.caption ?? []), ...visualText(n)];

describe("TV 2번 「체육관 공지사항」 — 시간표", () => {
  it("공지가 없으면 늘 가치 전달 · 장면은 1분마다(예전 그대로)", () => {
    expect(tv2TurnAt(0, 0)).toEqual({ tab: "value", round: 0 });
    expect(tv2TurnAt(NOTICE_TAB_MS * 7 + 5, 0)).toEqual({ tab: "value", round: 7 });
    expect(msToNextTurn(NOTICE_TAB_MS * 3 + 20_000, 0)).toBe(40_000);
  });

  it("공지 4장: 짝수 분 = 가치 전달(두 분에 한 장면) · 홀수 분 = 공지 15초씩", () => {
    expect(tv2TurnAt(0, 4)).toEqual({ tab: "value", round: 0 });
    expect(tv2TurnAt(NOTICE_TAB_MS + 1_000, 4)).toEqual({ tab: "notice", index: 0, startedAt: NOTICE_TAB_MS, ms: 15_000 });
    expect(tv2TurnAt(NOTICE_TAB_MS + 15_000, 4)).toMatchObject({ tab: "notice", index: 1, startedAt: NOTICE_TAB_MS + 15_000 });
    expect(tv2TurnAt(NOTICE_TAB_MS * 2 - 1, 4)).toMatchObject({ tab: "notice", index: 3 });
    expect(tv2TurnAt(NOTICE_TAB_MS * 2, 4)).toEqual({ tab: "value", round: 1 });
    expect(tv2TurnAt(NOTICE_TAB_MS * 4 + 30, 4)).toEqual({ tab: "value", round: 2 });
  });

  it("가치 전달 장면은 빠짐없이 차례대로 — 가치 전달 분마다 다음 장면", () => {
    const seen: number[] = [];
    for (let m = 0; m < 40; m += 1) {
      const turn = tv2TurnAt(m * NOTICE_TAB_MS + 10, 4);
      if (turn.tab === "value") seen.push(sceneIndexAt(m * NOTICE_TAB_MS + 10, 9, 2));
    }
    expect(seen).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 0, 1, 2, 3, 4, 5, 6, 7, 8, 0, 1]);
    // pace 를 안 주면 예전처럼 1분마다
    expect(sceneIndexAt(NOTICE_TAB_MS * 3 + 1, 9)).toBe(3);
  });

  it("공지 수에 따라 한 장 길이 — 3장 20초 · 1장 1분 · 4장 넘으면 4장까지만", () => {
    expect(tv2TurnAt(NOTICE_TAB_MS + 41_000, 3)).toMatchObject({ tab: "notice", index: 2, ms: 20_000 });
    expect(tv2TurnAt(NOTICE_TAB_MS + 59_000, 1)).toMatchObject({ tab: "notice", index: 0, ms: 60_000 });
    const many = tv2TurnAt(NOTICE_TAB_MS + 59_000, 9);
    expect(many).toMatchObject({ tab: "notice", index: NOTICE_MAX - 1, ms: NOTICE_TAB_MS / NOTICE_MAX });
  });

  it("다음 바뀜까지 — 가치 전달 분은 분 끝까지 · 공지는 다음 공지까지", () => {
    expect(msToNextTurn(5_000, 4)).toBe(55_000);
    expect(msToNextTurn(NOTICE_TAB_MS + 1_000, 4)).toBe(14_000);
    expect(msToNextTurn(NOTICE_TAB_MS + 50_000, 4)).toBe(10_000);
    expect(msToNextTurn(NOTICE_TAB_MS * 2 - 1, 4)).toBe(1);
  });
});

describe("TV 2번 「체육관 공지사항」 — 고르기", () => {
  it("선릉역점: 샤워실 → BOXRAW → 성향 검사 → 복싱 타이머 → 수강권 결제 (5장)", () => {
    expect(gymNoticesFor(SUNREUNG, TODAY).map((n) => n.tag)).toEqual(["샤워실", "BOXRAW", "성향 검사", "복싱 타이머", "수강권 결제"]);
    expect(gymNoticesFor(` ${SUNREUNG} `, TODAY)).toHaveLength(5);
  });

  it("12월 2~11일 선릉역점: 서민제 선수 방문이 다른 공지 2개마다 한 번 · 12월 12일부터는 대회 신청이 그 자리", () => {
    expect(gymNoticesFor(SUNREUNG, "2026-12-01").map((n) => n.tag)[0]).toBe("샤워실");
    expect(gymNoticesFor(SUNREUNG, "2026-12-02").map((n) => n.tag)).toEqual([
      "선수 방문", "샤워실", "BOXRAW", "선수 방문", "성향 검사", "복싱 타이머", "선수 방문", "수강권 결제",
    ]);
    expect(gymNoticesFor(SUNREUNG, "2026-12-11").map((n) => n.tag)[0]).toBe("선수 방문");
    expect(gymNoticesFor(SUNREUNG, "2026-12-12").map((n) => n.tag)).toEqual([
      "대회 신청", "샤워실", "BOXRAW", "대회 신청", "성향 검사", "복싱 타이머", "대회 신청", "수강권 결제",
    ]);
    expect(gymNoticesFor(SUNREUNG, "2027-01-04").map((n) => n.tag)).toEqual(["실전 기술", "샤워실", "BOXRAW", "성향 검사", "복싱 타이머", "수강권 결제"]);
    expect(gymNoticesFor("153복싱짐 칠금점", "2026-12-03")).toEqual([]);
  });

  it("NO KO NO WIN 대회 신청 — 네 지점 · 12/7~12/9 1차 · 12/10~1/3 2차 · QR 은 정적 신청 페이지 · TV 에 금액 없음", () => {
    const at = (branch: string, day: string) => gymNoticesFor(branch, day).filter((n) => n.tag === "대회 신청");
    for (const b of [SUNREUNG, "153복싱짐 칠금점", "153복싱짐 잠실점", "153복싱짐 역삼점"]) {
      expect(at(b, "2026-12-06")).toEqual([]);
      expect(at(b, "2026-12-07").map((n) => n.id)).toEqual(["20261207-nokonowin-r1"]);
      expect(at(b, "2026-12-09")[0]?.answer).toContain("1차 신청");
      expect(at(b, "2026-12-10")[0]?.id).toBe("20261210-nokonowin-r2");
      expect(at(b, "2027-01-03")[0]?.answer).toContain("2차 신청");
      expect(at(b, "2027-01-04")).toEqual([]);
    }
    // 12/7~12/9 선릉역점: 서민제 공지(행사 자리) 뒤 일반 칸 첫째 — 5장이 넘으면 분마다 이어서(12/24 부터 빠지는 공지 없음)
    expect(gymNoticesFor(SUNREUNG, "2026-12-08").map((n) => n.tag)).toEqual([
      "선수 방문", "대회 신청", "샤워실", "선수 방문", "BOXRAW", "성향 검사", "선수 방문", "복싱 타이머", "수강권 결제",
    ]);
    // 다른 지점은 대회 카드 한 장만
    expect(gymNoticesFor("153복싱짐 칠금점", "2026-12-20").map((n) => n.tag)).toEqual(["대회 신청"]);
    const card = GYM_NOTICES.find((n) => n.id === "20261210-nokonowin-r2")!;
    expect(card.qr?.path).toBe("/events/nokonowin");
    expect(noticeQrUrl(card.qr!.path)).toBe(`${APP_ORIGIN}/events/nokonowin?from=tv-notice`);
    expect(card.repeatEvery).toBe(2);
    expect(allText(card).join(" ")).not.toMatch(/\d+\s*만?\s*원/);
  });

  it("12월 25일 크리스마스 레슨 휴무 — 선릉역점만 · 12/22~12/25 · 대회 카드 다음 첫 칸 · 레슨은 쉬고 체육관은 열림 (2026-12-22 대표님)", () => {
    expect(gymNoticesFor(SUNREUNG, "2026-12-22").map((n) => n.tag)).toEqual([
      "대회 신청", "레슨 휴무", "샤워실", "대회 신청", "BOXRAW", "성향 검사", "대회 신청", "복싱 타이머", "수강권 결제",
    ]);
    expect(gymNoticesFor(SUNREUNG, "2026-12-25").map((n) => n.tag)).toEqual([
      "대회 신청", "레슨 휴무", "실전 기술", "대회 신청", "샤워실", "BOXRAW", "대회 신청", "성향 검사", "복싱 타이머", "대회 신청", "수강권 결제",
    ]);
    expect(gymNoticesFor(SUNREUNG, "2026-12-21").map((n) => n.tag)).not.toContain("레슨 휴무");
    expect(gymNoticesFor(SUNREUNG, "2026-12-26").map((n) => n.tag)).toEqual([
      "대회 신청", "실전 기술", "샤워실", "대회 신청", "BOXRAW", "성향 검사", "대회 신청", "복싱 타이머", "수강권 결제",
    ]);
    expect(gymNoticesFor("153복싱짐 칠금점", "2026-12-24").map((n) => n.tag)).toEqual(["대회 신청"]);
    const n = GYM_NOTICES.find((x) => x.id === "20261222-xmas-lesson-off")!;
    const text = allText(n).join(" ");
    for (const w of ["12월 25일", "크리스마스", "레슨은 쉬어요", "열려 있어요", "자율 운동"]) expect(text, w).toContain(w);
    // '휴무'만 따로 쓰지 않는다 — 체육관이 닫는 줄 안다
    for (const t of allText(n)) if (t.includes("휴무")) expect(t, t).toContain("레슨 휴무");
    // 여는 시간 · 다른 날 운영은 받은 말이 없어 쓰지 않는다
    expect(text).not.toMatch(/\d+\s*시|오전|오후|저녁|2[6-9]일/);
    expect(n.qr).toBeUndefined();
    expect(n.tone).toBe("coral");
    expect(n.visual.kind === "event" && n.visual.icon).toBe("gift");
    // 12/23 대표님 「메리크리스마스 버전으로」 — 색 칸 그림 = 금박 필기체 + 트리
    expect(n.visual.kind === "event" && n.visual.art).toBe("christmas");
  });

  it("공지가 5장보다 많으면 분마다 이어서 돈다 — 8장 순서를 공지 분 두 번에 걸쳐 빠짐없이", () => {
    const seen: number[] = [];
    // 공지 분 = 홀수 분. 첫 공지 분(1분) · 둘째(3분) · 셋째(5분)
    for (const minute of [1, 3, 5]) {
      for (let k = 0; k < 5; k++) {
        const turn = tv2TurnAt(minute * 60_000 + k * 12_000 + 100, 8);
        if (turn.tab !== "notice") throw new Error("공지 분이어야 함");
        expect(turn.ms).toBe(12_000);
        seen.push(turn.index);
      }
    }
    expect(seen).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2, 3, 4, 5, 6]);
  });

  it("다른 지점 · 지점을 모르면 공지 없음(TV 2번은 예전 그대로)", () => {
    expect(gymNoticesFor("153복싱짐 칠금점", TODAY)).toEqual([]);
    expect(gymNoticesFor("153복싱짐 잠실점", TODAY)).toEqual([]);
    expect(gymNoticesFor("", TODAY)).toEqual([]);
    expect(gymNoticesFor(null, TODAY)).toEqual([]);
  });

  it("기간 — from · until 은 그날 포함 · 지난 공지는 빠지고 8장째부터는 잘린다", () => {
    const { from: _f, until: _u, ...base } = GYM_NOTICES.find((n) => n.tag === "샤워실")!;
    const list: GymNotice[] = [
      { ...base, id: "a", from: "2026-11-27" },
      { ...base, id: "b", until: "2026-11-25" },
      { ...base, id: "c", from: "2026-11-26", until: "2026-11-26" },
      { ...base, id: "d" },
      { ...base, id: "e" },
      { ...base, id: "f" },
      { ...base, id: "g" },
      { ...base, id: "h" },
      { ...base, id: "i" },
      { ...base, id: "j" },
    ];
    expect(gymNoticesFor(SUNREUNG, TODAY, list).map((n) => n.id)).toEqual(["c", "d", "e", "f", "g", "h", "i"]);
    expect(gymNoticesFor(SUNREUNG, "2026-11-27", list).map((n) => n.id)).toEqual(["a", "d", "e", "f", "g", "h", "i"]);
  });
});

describe("TV 2번 「체육관 공지사항」 — 글", () => {
  it("모양 — id 한 번씩 · 제목 두 줄 · 내용 세 줄 · 지점 이름", () => {
    expect(new Set(GYM_NOTICES.map((n) => n.id)).size).toBe(GYM_NOTICES.length);
    for (const n of GYM_NOTICES) {
      expect(n.id).toMatch(/^\d{8}-[a-z0-9-]+$/);
      expect(n.hook).toHaveLength(2);
      expect(n.proofs).toHaveLength(3);
      expect(n.branches.length).toBeGreaterThan(0);
      for (const b of n.branches) expect(b).toMatch(/^153복싱짐 .+점$/);
      if (n.from) expect(n.from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      if (n.until) expect(n.until).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("153 금칙 · 긴 줄표 · 보이지 않는 문자 · '원' 금액 없음", () => {
    for (const n of GYM_NOTICES) {
      for (const t of allText(n)) {
        // 손님 선수 소개(선수 방문)는 그 선수의 실제 경력이라 「국가대표 · 메달」만 허용 — 153 코치 · 체육관 자랑에는 여전히 금칙
        // 실전 기술(2026-12-24)은 대표님이 준 말 그대로 — 12/9 「규칙 자체를 풀기」로 대표님 선수 경력은 회원용에도 쓴다
        const banned = n.tag === "선수 방문" || n.tag === "실전 기술" ? new RegExp(BANNED.source.replace("국가대표|", "").replace("메달|", "")) : BANNED;
        expect(t, `${n.id}: ${t}`).not.toMatch(banned);
        expect(t, `${n.id}: ${t}`).not.toMatch(/[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF\u00AD]/);
        expect(t, `${n.id}: ${t}`).not.toMatch(/[0-9,]+ ?원/);
        expect(t.trim(), `${n.id}: 앞뒤 빈칸`).toBe(t);
      }
    }
  });

  it("TV 폭 — 2~4m 에서 한 줄로 읽히는 길이(가치 전달 장면과 같은 기준)", () => {
    for (const n of GYM_NOTICES) {
      for (const h of n.hook) expect(units(h), `${n.id} 제목 「${h}」`).toBeLessThanOrEqual(12.5);
      expect(units(n.kicker), `${n.id} 「${n.kicker}」`).toBeLessThanOrEqual(22);
      expect(units(n.answer), `${n.id} 「${n.answer}」`).toBeLessThanOrEqual(18.5);
      for (const p of n.proofs) expect(units(p), `${n.id} 「${p}」`).toBeLessThanOrEqual(23);
      expect(units(n.ease), `${n.id} 「${n.ease}」`).toBeLessThanOrEqual(22);
      for (const c of n.qr?.caption ?? []) expect(units(c), `${n.id} 「${c}」`).toBeLessThanOrEqual(8);
      expect(units(n.tag), `${n.id} 칩`).toBeLessThanOrEqual(6);
      for (const t of visualText(n)) expect(units(t), `${n.id} 그림 「${t}」`).toBeLessThanOrEqual(13);
    }
  });

  it("한 공지 안에서 같은 끝맺음이 이어지지 않는다(한글 AI 티 지우기)", () => {
    for (const n of GYM_NOTICES) {
      const ends = [n.answer, ...n.proofs, n.ease].map((s) => s.replace(/[?.!]$/, "").slice(-2));
      for (let i = 1; i < ends.length; i += 1) expect(ends[i], `${n.id} 끝맺음 「${ends[i]}」`).not.toBe(ends[i - 1]);
    }
  });

  it("샤워실 — 대표님 말 그대로(최신형 · 린나이 · 대용량 · 끊김 해결) · 앱 QR 없이", () => {
    const n = GYM_NOTICES.find((x) => x.tag === "샤워실")!;
    const text = allText(n).join(" ");
    for (const w of ["최신형", "린나이", "대용량", "온수", "끊기지 않아요"]) expect(text).toContain(w);
    expect(n.qr).toBeUndefined();
    // 불꽃 아이콘 대신 린나이 보일러 사진(public 정적 파일)
    expect(n.visual.kind).toBe("shower");
    if (n.visual.kind === "shower") expect(n.visual.photo).toMatch(/^\/notices\/.+\.(webp|png|jpg)$/);
  });

  it("선수 방문 — 기사 · 협회 명단으로 확인한 약력만(현 국가대표 60kg급 · 12체급 석권 · 전국체전 금 2회) · 날짜 · 시간", () => {
    const n = GYM_NOTICES.find((x) => x.tag === "선수 방문")!;
    const text = allText(n).join(" ");
    for (const w of ["서민제", "현 복싱 국가대표", "60kg", "최초 10체급", "12체급", "전국체전", "12월 11일", "7시", "11시"]) expect(text, w).toContain(w);
    expect(n.until).toBe("2026-12-11");
    expect(n.visual.kind).toBe("event");
  });

  it("BOXRAW — 대표님 말 그대로(MOU · 명품 브랜드 · 대표 미팅 · 인터뷰 · 사전 심사 · 300만 원 · 샌드백 · 트레이닝복) · 코드 · QR 전용 링크", () => {
    const n = GYM_NOTICES.find((x) => x.tag === "BOXRAW")!;
    const text = allText(n).join(" ");
    for (const w of ["MOU", "명품 브랜드", "대표님", "인터뷰", "사전 심사", "300만 원", "샌드백", "트레이닝복", "앰버서더", BOXRAW_CODE]) {
      expect(text, w).toContain(w);
    }
    expect(n.qr?.path).toBe(BOXRAW_LINK);
    expect(n.visual.kind).toBe("brand");
  });

  it("앱 기능 공지의 숫자는 코드 값과 같다 — 성향 검사 문항 · 타이머 틀 · 마일리지 10%", () => {
    const style = GYM_NOTICES.find((x) => x.tag === "성향 검사")!;
    const items = STYLE_ITEM_COUNT_V2;
    expect(style.proofs.join(" ")).toContain(`${items}문항`);
    // 성인 TV 엔 게임 말(챔피언 머니)을 쓰지 않는다 (2026-12-22)
    expect(style.proofs.join(" ")).not.toContain("챔피언 머니");
    if (style.visual.kind !== "style") throw new Error("style");
    const names = Object.values(BIG5_NAMES);
    for (const b of style.visual.bars) expect(names).toContain(b.label);
    expect(style.qr?.path).toBe("/mypage/attendance?style=1");

    const timer = GYM_NOTICES.find((x) => x.tag === "복싱 타이머")!;
    if (timer.visual.kind !== "timer") throw new Error("timer");
    const free = TIMER_PRESETS[0];
    expect(timer.visual.preset).toBe(free.name);
    expect(timer.visual.sub).toBe(free.sub);
    expect(timer.visual.rounds).toBe(free.s.rounds);
    expect(timer.visual.clock).toBe(`${Math.floor(free.s.roundSec / 60)}:${String(free.s.roundSec % 60).padStart(2, "0")}`);
    expect(timer.qr?.path).toBe("/missions?timer=1");

    const pass = GYM_NOTICES.find((x) => x.tag === "수강권 결제")!;
    expect(pass.proofs.join(" ")).toContain("10%");
    // 한 번 결제에 결제 금액의 10%까지(1,000점 단위) — 넉넉히 가진 회원이 22만 원 수강권을 결제할 때
    expect(maxMileageUse(1_000_000, 220_000)).toBe(22_000);
    expect(pass.qr?.path).toBe("/membership");
  });

  it("QR — 앱 주소면 어디서 왔는지 표시 · 바깥 주소는 BOXRAW 전용 링크 글자 그대로만", () => {
    for (const n of GYM_NOTICES) {
      if (!n.qr) continue;
      const url = noticeQrUrl(n.qr.path);
      if (n.qr.path.startsWith("https://")) {
        expect(n.qr.path, `${n.id} 바깥 QR`).toBe(BOXRAW_LINK);
        expect(url).toBe(BOXRAW_LINK);
        continue;
      }
      expect(n.qr.path.startsWith("/")).toBe(true);
      expect(url.startsWith(`${APP_ORIGIN}/`)).toBe(true);
      expect(url).toMatch(/[?&]from=tv-notice$/);
    }
    expect(noticeQrUrl("/membership")).toBe(`${APP_ORIGIN}/membership?from=tv-notice`);
    expect(noticeQrUrl("/missions?timer=1")).toBe(`${APP_ORIGIN}/missions?timer=1&from=tv-notice`);
  });
});

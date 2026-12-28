import { describe, expect, it } from "vitest";
import { inlineParts, pageHref, parseNoticeBody, toNoticeLink } from "./noticeBody";

// 12/08 대표님 화면 캡처의 대회 공지 모양 그대로
const NOKONOWIN = [
  "153복싱짐 전 지점이 1월 대회에 같이 나가요.",
  "",
  "[NO KO NO WIN 전국 생활체육 복싱 대회]",
  "· 일시: 2027년 1월 23일(토) 오전 9시",
  "· 장소: 서울과학기술대학교 체육관 (서울 노원구 공릉로 232 · 하계역·공릉역 걸어서 5분)",
  "· 경기: 1분 30초 2라운드",
  "· 세컨: 153 코치가 경기마다 함께해요",
  "· 참가비: 10만원 (대회 참가비와 대회 당일 경비, 대회 끝나고 남는 금액은 돌려 드려요)",
  "· 신청: 1차 12월 9일(수) 밤 10시까지 · 2차 1월 3일(일)까지 (선착순이라 일찍 닫힐 수 있어요)",
  "",
  "프로 전적이 있거나 아마추어 대회(신인대회 빼고)에 나간 적이 있으면 참가가 어려워요. 체급과 자세한 조건은 신청 페이지에 있어요.",
  "",
  "신청은 아래 링크에서 1분이면 끝나요. 참가비는 신청을 마치면 바로 알려 드리는 계좌로 보내 주세요.",
  "https://myboxer153.com/events/nokonowin",
  "",
  "153 건강과 행복. 153복싱짐",
].join("\n");

describe("공지 본문 꾸미기 (12/08)", () => {
  it("대회 공지 — 소제목 · 정보 표 6줄 · 큰 단추 · 서명 · 표지 = 대회 그림", () => {
    const p = parseNoticeBody(NOKONOWIN);
    expect(p.blocks.map((b) => b.k)).toEqual(["para", "gap", "heading", "facts", "gap", "para", "gap", "para", "button", "gap", "sign"]);
    const facts = p.blocks.find((b) => b.k === "facts");
    expect(facts && facts.k === "facts" && facts.rows.map((r) => r.label)).toEqual(["일시", "장소", "경기", "세컨", "참가비", "신청"]);
    const btn = p.blocks.find((b) => b.k === "button");
    expect(btn && btn.k === "button" && btn.link).toEqual({ href: "/events/nokonowin", internal: true, page: true, label: "대회 신청하러 가기" });
    expect(p.primary?.href).toBe("/events/nokonowin");
    expect(p.cover).toEqual({ src: "/events/nokonowin/og.jpg", link: p.primary });
  });

  it("주소 — 우리 앱(정적 페이지 · 앱 화면) · 다른 사이트 · 문장 끝 마침표", () => {
    expect(toNoticeLink("https://myboxer153.com/kwsa")).toMatchObject({ href: "/kwsa", internal: true, page: true, label: "진흥회 안내 보기" });
    expect(toNoticeLink("myboxer153.com/membership")).toMatchObject({ href: "/membership", internal: true, page: false, label: "수강권 보기" });
    expect(toNoticeLink("https://www.myboxer153.com/goods/fleece/")).toMatchObject({ href: "/goods/fleece/", page: true });
    expect(toNoticeLink("https://naver.me/abc")).toMatchObject({ href: "https://naver.me/abc", internal: false, label: "naver.me 열기" });
    const parts = inlineParts("자세한 건 https://myboxer153.com/notices. 에서 봐요");
    expect(parts.map((x) => (x.t === "link" ? `[${x.link.href}]` : x.text))).toEqual(["자세한 건 ", "[/notices]", ". 에서 봐요"]);
  });

  it("그림 줄 = 맨 위 표지(본문에서 빠짐) · 대회 그림보다 먼저", () => {
    const p = parseNoticeBody("서민제 선수가 와요\n/notices/seominje-2.webp\nhttps://myboxer153.com/events/nokonowin");
    expect(p.cover?.src).toBe("/notice-img/seominje-2.webp");
    expect(p.blocks.some((b) => b.k === "image")).toBe(false);
  });

  it("점 목록 · 콜론 없는 줄 · 빈 줄 여러 개는 하나 · 링크 없는 공지는 표지 없음", () => {
    const p = parseNoticeBody("\n\n안내해요\n\n\n· 수건 챙기기\n- 물병 챙기기\n");
    expect(p.blocks.map((b) => b.k)).toEqual(["para", "gap", "bullets"]);
    const b = p.blocks[2];
    expect(b.k === "bullets" && b.items.length).toBe(2);
    expect(p.cover).toBeNull();
    expect(p.primary).toBeNull();
  });

  it("정적 대회 페이지로 넘어갈 땐 from=app (신청 기록 · 앱 팝업 끄기)", () => {
    expect(pageHref(toNoticeLink("https://myboxer153.com/events/nokonowin"))).toBe("/events/nokonowin?from=app");
    expect(pageHref(toNoticeLink("https://myboxer153.com/events/nokonowin?from=tv"))).toBe("/events/nokonowin?from=tv");
    expect(pageHref(toNoticeLink("https://myboxer153.com/kwsa"))).toBe("/kwsa");
  });
});

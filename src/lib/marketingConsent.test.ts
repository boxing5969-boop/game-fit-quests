import { describe, expect, it } from "vitest";
import {
  AD_DETAIL,
  CONSENT_COPY,
  EMPTY_CONSENT,
  PRIVACY_DETAIL,
  REWARD_COPY,
  adDetailRows,
  ageFromBirth,
  allChecked,
  anyAd,
  consentDateLabel,
  consentSummary,
  isUnder14,
  mileageText,
  needsConsentPrompt,
  offerDismissLabel,
  parseMarketingConsent,
  pendingReward,
  showAdOffer,
  type MarketingConsent,
} from "./marketingConsent";

const TODAY = new Date("2026-12-17T02:30:00+09:00");

describe("광고 수신 동의 — 서버 답 읽기 (문서 93)", () => {
  it("답한 적 없음 · 이상한 값은 모두 꺼짐", () => {
    expect(parseMarketingConsent(null)).toMatchObject({ answered: false, push: false, sms: false, kakao: false, reconfirm: false });
    expect(parseMarketingConsent({ answered: "true", push: 1 })).toMatchObject({ answered: false, push: false });
  });
  it("답한 회원 — 칸 그대로 · 날짜", () => {
    const c = parseMarketingConsent({ answered: true, push: true, sms: false, kakao: true, reconfirm: false, answered_at: "2026-12-16T17:40:00Z" });
    expect(c).toEqual({ ...EMPTY_CONSENT, answered: true, push: true, sms: false, kakao: true, reconfirm: false, answeredAt: "2026-12-16T17:40:00Z" });
  });
  it("동의 화면 — 답한 적 없음 · 다시 확인일 때만", () => {
    expect(needsConsentPrompt(parseMarketingConsent({ answered: false }))).toBe(true);
    expect(needsConsentPrompt(parseMarketingConsent({ answered: true }))).toBe(false);
    expect(needsConsentPrompt(parseMarketingConsent({ answered: true, reconfirm: true }))).toBe(true);
    expect(needsConsentPrompt(null)).toBe(false);
  });
});

describe("만 14세 미만 — 광고 동의 칸을 보이지 않는다", () => {
  it("만 나이 — 생일 전 · 생일 당일(한국 시간)", () => {
    expect(ageFromBirth("2012-12-17", TODAY)).toBe(14);
    expect(ageFromBirth("2012-12-18", TODAY)).toBe(13);
    expect(ageFromBirth("20121218", TODAY)).toBe(13);
    expect(ageFromBirth("2012.12.16", TODAY)).toBe(14);
  });
  it("모르는 모양 → null(어른으로 본다)", () => {
    expect(ageFromBirth("121218", TODAY)).toBeNull();
    expect(ageFromBirth("", TODAY)).toBeNull();
    expect(ageFromBirth(null, TODAY)).toBeNull();
    expect(ageFromBirth("2012-13-01", TODAY)).toBeNull();
    expect(isUnder14("121218", TODAY)).toBe(false);
  });
  it("만 13세는 아래 · 만 14세는 위", () => {
    expect(isUnder14("2012-12-18", TODAY)).toBe(true);
    expect(isUnder14("2012-12-17", TODAY)).toBe(false);
  });
});

describe("체크 칸 · 처리 결과 한 줄", () => {
  it("전체 동의는 넷 다 켜졌을 때만 · 광고 칸은 하나라도", () => {
    expect(allChecked({ privacy: true, push: true, sms: true, kakao: true })).toBe(true);
    expect(allChecked({ privacy: true, push: true, sms: false, kakao: true })).toBe(false);
    expect(anyAd({ push: false, sms: false, kakao: true })).toBe(true);
    expect(anyAd({ push: false, sms: false, kakao: false })).toBe(false);
  });
  it("항목별 받음 · 안 받음", () => {
    expect(consentSummary({ push: true, sms: false, kakao: true })).toBe("앱 알림 받음 · 문자 안 받음 · 카카오톡 받음");
  });
  it("날짜는 한국 시간", () => {
    expect(consentDateLabel("2026-12-16T17:40:00Z")).toBe("2026년 12월 17일");
    expect(consentDateLabel(null)).toBeNull();
    expect(consentDateLabel("nope")).toBeNull();
  });
});

describe("동의 감사 마일리지 (2026-12-22)", () => {
  const NOW = Date.parse("2026-12-22T10:00:00Z");
  const answeredOff: MarketingConsent = { ...EMPTY_CONSENT, answered: true, rewardAmount: 3000 };

  it("서버 답 읽기 — 점수 · 받음 · 방금 받음 · 접기", () => {
    const c = parseMarketingConsent({
      answered: true,
      reward_amount: 3000,
      reward_got: true,
      rewarded_now: true,
      offer_hidden_until: "infinity",
      offer_dismiss_count: 3,
    });
    expect(c).toMatchObject({ rewardAmount: 3000, rewardGot: true, rewardedNow: true, offerHiddenUntil: "infinity", offerDismissCount: 3 });
    expect(parseMarketingConsent({ reward_amount: "3000", offer_dismiss_count: -2 })).toMatchObject({ rewardAmount: 0, offerDismissCount: 0 });
  });

  it("받을 마일리지 — 이미 받았거나 못 받는 계정은 0", () => {
    expect(pendingReward(answeredOff)).toBe(3000);
    expect(pendingReward({ ...answeredOff, rewardGot: true })).toBe(0);
    expect(pendingReward({ ...answeredOff, rewardAmount: 0 })).toBe(0);
    expect(pendingReward(null)).toBe(0);
  });

  it("홈 권유 카드 — 답했고 · 광고 모두 꺼짐 · 받을 점수 남음 · 접은 기간 아님 · 3번 접으면 끝", () => {
    expect(showAdOffer(answeredOff, NOW)).toBe(true);
    expect(showAdOffer({ ...answeredOff, answered: false }, NOW)).toBe(false);
    expect(showAdOffer({ ...answeredOff, reconfirm: true }, NOW)).toBe(false);
    expect(showAdOffer({ ...answeredOff, sms: true }, NOW)).toBe(false);
    expect(showAdOffer({ ...answeredOff, rewardGot: true }, NOW)).toBe(false);
    expect(showAdOffer({ ...answeredOff, rewardAmount: 0 }, NOW)).toBe(false);
    expect(showAdOffer({ ...answeredOff, offerDismissCount: 1, offerHiddenUntil: "2026-12-29T10:00:00Z" }, NOW)).toBe(false);
    expect(showAdOffer({ ...answeredOff, offerDismissCount: 1, offerHiddenUntil: "2026-12-21T10:00:00Z" }, NOW)).toBe(true);
    expect(showAdOffer({ ...answeredOff, offerDismissCount: 3, offerHiddenUntil: "infinity" }, NOW)).toBe(false);
    expect(showAdOffer({ ...answeredOff, offerDismissCount: 2, offerHiddenUntil: "nope" }, NOW)).toBe(false);
    expect(showAdOffer(null, NOW)).toBe(false);
  });

  it("접기 단추 — 7일 · 30일 · 다시 보지 않기 (서버와 같은 순서)", () => {
    expect(offerDismissLabel(0)).toBe("7일 동안 보지 않기");
    expect(offerDismissLabel(1)).toBe("30일 동안 보지 않기");
    expect(offerDismissLabel(2)).toBe("다시 보지 않기");
  });

  it("광고 안내 — 받을 점수가 있으면 혜택 한 줄 · 거부해도 앱 이용 그대로", () => {
    expect(adDetailRows(0)).toBe(AD_DETAIL);
    const rows = adDetailRows(3000);
    expect(rows.map((r) => r.label)).toEqual(expect.arrayContaining(["보내는 곳", "보내는 시간", "기간", "동의 혜택", "동의하지 않으면"]));
    expect(rows.find((r) => r.label === "동의 혜택")?.text).toContain("3,000점");
    expect(rows.find((r) => r.label === "동의하지 않으면")?.text).toContain("앱은 그대로 쓸 수 있어요");
    expect(mileageText(3000)).toBe("3,000");
    expect(REWARD_COPY.allSubmit(3000)).toBe("전체 동의하고 3,000 마일리지 받기");
    expect(REWARD_COPY.payLabel(3000).startsWith("(선택)")).toBe(true);
  });
});

describe("회원 문구 — im-not-ai · 법 안내 빠짐없이", () => {
  const all = [
    ...Object.values(CONSENT_COPY),
    ...Object.values(REWARD_COPY).map((v) => (typeof v === "function" ? v(3000) : v)),
    ...PRIVACY_DETAIL.flatMap((r) => [r.label, r.text]),
    ...AD_DETAIL.flatMap((r) => [r.label, r.text]),
    ...adDetailRows(3000).flatMap((r) => [r.label, r.text]),
  ].join("\n");
  it("줄표 · 느낌표 · 재촉하는 말 없음", () => {
    expect(all).not.toMatch(/—|–|!|지금 바로|놓치|마감/);
  });
  it("광고 안내 — 보내는 곳 · 내용 · 방법 · 시간 · 기간 · 거부해도 앱 이용", () => {
    const labels = AD_DETAIL.map((r) => r.label);
    expect(labels).toEqual(expect.arrayContaining(["보내는 곳", "보내는 내용", "받는 방법", "보내는 시간", "기간", "동의하지 않으면"]));
    expect(AD_DETAIL.find((r) => r.label === "보내는 시간")?.text).toContain("밤 9시 전까지");
    expect(AD_DETAIL.find((r) => r.label === "기간")?.text).toContain("2년마다");
  });
  it("개인정보(필수) — 모으는 정보 · 쓰는 곳 · 보관 기간 · 거부하면", () => {
    expect(PRIVACY_DETAIL.map((r) => r.label)).toEqual(["모으는 정보", "쓰는 곳", "보관 기간", "동의하지 않으면"]);
  });
});

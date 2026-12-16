import { describe, expect, it } from "vitest";
import {
  AD_DETAIL,
  CONSENT_COPY,
  PRIVACY_DETAIL,
  ageFromBirth,
  allChecked,
  anyAd,
  consentDateLabel,
  consentSummary,
  isUnder14,
  needsConsentPrompt,
  parseMarketingConsent,
} from "./marketingConsent";

const TODAY = new Date("2026-12-17T02:30:00+09:00");

describe("광고 수신 동의 — 서버 답 읽기 (문서 93)", () => {
  it("답한 적 없음 · 이상한 값은 모두 꺼짐", () => {
    expect(parseMarketingConsent(null)).toMatchObject({ answered: false, push: false, sms: false, kakao: false, reconfirm: false });
    expect(parseMarketingConsent({ answered: "true", push: 1 })).toMatchObject({ answered: false, push: false });
  });
  it("답한 회원 — 칸 그대로 · 날짜", () => {
    const c = parseMarketingConsent({ answered: true, push: true, sms: false, kakao: true, reconfirm: false, answered_at: "2026-12-16T17:40:00Z" });
    expect(c).toEqual({ answered: true, push: true, sms: false, kakao: true, reconfirm: false, answeredAt: "2026-12-16T17:40:00Z" });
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

describe("회원 문구 — im-not-ai · 법 안내 빠짐없이", () => {
  const all = [
    ...Object.values(CONSENT_COPY),
    ...PRIVACY_DETAIL.flatMap((r) => [r.label, r.text]),
    ...AD_DETAIL.flatMap((r) => [r.label, r.text]),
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

import { describe, expect, it } from "vitest";
import { canResendPhotoLink, kstShort, normalizeFaceLinkStatus, photoLinkStatusText, PHOTO_LINK_RESEND_MS } from "./photoLink";

const base = { can_send: true, sms_at: null, sms_status: null, opened_at: null, uploaded_at: null } as const;

describe("출입문 사진 링크 문자 (문서 97)", () => {
  it("서버 답을 화면 모양으로 — 볼 수 없으면 null", () => {
    expect(normalizeFaceLinkStatus(null)).toBeNull();
    expect(normalizeFaceLinkStatus({ can_send: true, sms_status: "weird", sms_at: 3 })).toEqual({ ...base });
    expect(normalizeFaceLinkStatus({ can_send: false })?.can_send).toBe(false);
  });

  it("시각은 한국 시각 M/D HH:MM", () => {
    expect(kstShort("2026-12-22T08:30:00Z")).toBe("12/22 17:30");
    expect(kstShort(null)).toBe("");
    expect(kstShort("nope")).toBe("");
  });

  it("지난 링크 한 줄", () => {
    expect(photoLinkStatusText({ ...base })).toBeNull();
    expect(photoLinkStatusText({ ...base, sms_status: "queued", sms_at: "2026-12-22T08:30:00Z" })).toBe("문자 보내는 중 12/22 17:30");
    expect(photoLinkStatusText({ ...base, sms_status: "sent", sms_at: "2026-12-22T08:30:00Z" })).toBe("문자 보냄 12/22 17:30 · 아직 안 열어 봄");
    expect(photoLinkStatusText({ ...base, sms_status: "sent", sms_at: "2026-12-22T08:30:00Z", opened_at: "2026-12-22T08:35:00Z" }))
      .toBe("문자 보냄 12/22 17:30 · 링크 열어 봄");
    expect(photoLinkStatusText({ ...base, sms_status: "sent", sms_at: "2026-12-22T08:30:00Z", opened_at: "x", uploaded_at: "2026-12-22T08:41:00Z" }))
      .toBe("문자 보냄 12/22 17:30 · 사진 올림 12/22 17:41");
    expect(photoLinkStatusText({ ...base, sms_status: "failed", sms_at: "2026-12-22T08:30:00Z" })).toBe("문자를 못 보냈어요");
  });

  it("1시간 안에는 다시 보내지 않는다", () => {
    const at = Date.parse("2026-12-22T08:30:00Z");
    const s = { ...base, sms_status: "sent" as const, sms_at: "2026-12-22T08:30:00Z" };
    expect(canResendPhotoLink(s, at + 10 * 60_000)).toBe(false);
    expect(canResendPhotoLink(s, at + PHOTO_LINK_RESEND_MS)).toBe(true);
    expect(canResendPhotoLink({ ...s, sms_status: "failed" }, at + 60_000)).toBe(true);
    expect(canResendPhotoLink({ ...base }, at)).toBe(true);
    expect(canResendPhotoLink(null, at)).toBe(false);
  });
});

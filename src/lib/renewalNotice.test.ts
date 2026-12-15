import { describe, expect, it } from "vitest";
import {
  RENEWAL_NOTICE_MIN_MINUTES,
  renewalEndLabel,
  renewalHours,
  renewalMileageUse,
  renewalNoticeDdays,
  renewalNoticeKey,
  renewalPopupMileageLine,
  renewalTabMileageLine,
  renewalTitleTail,
  shouldShowRenewalNotice,
} from "@/lib/renewalNotice";

describe("수강권 끝나기 3일 전 안내 (문서 91)", () => {
  it("만료 3일 전 ~ 만료일만 — 그 밖은 null", () => {
    expect(renewalNoticeDdays("2026-12-18", "2026-12-15")).toBe(3);
    expect(renewalNoticeDdays("2026-12-18T00:00:00+09:00", "2026-12-17")).toBe(1);
    expect(renewalNoticeDdays("2026-12-18", "2026-12-18")).toBe(0);
    expect(renewalNoticeDdays("2026-12-18", "2026-12-14")).toBeNull();
    expect(renewalNoticeDdays("2026-12-18", "2026-12-19")).toBeNull();
    expect(renewalNoticeDdays(null, "2026-12-15")).toBeNull();
    expect(renewalNoticeDdays("엉터리", "2026-12-15")).toBeNull();
  });

  it("딱 한 번 — 본 적 있으면 안 띄우고, 운동한 날 먼저 · 운동이 없으면 만료일", () => {
    expect(shouldShowRenewalNotice({ ddays: 2, attendedToday: true, seen: false })).toBe(true);
    expect(shouldShowRenewalNotice({ ddays: 2, attendedToday: false, seen: false })).toBe(false);
    expect(shouldShowRenewalNotice({ ddays: 0, attendedToday: false, seen: false })).toBe(true);
    expect(shouldShowRenewalNotice({ ddays: 0, attendedToday: true, seen: true })).toBe(false);
    expect(shouldShowRenewalNotice({ ddays: null, attendedToday: true, seen: false })).toBe(false);
  });

  it("본 표시는 수강권(끝나는 날)마다 따로", () => {
    expect(renewalNoticeKey("u1", "2026-12-18T00:00:00+09:00")).toBe("153renew:notice:u1:2026-12-18");
    expect(renewalNoticeKey("u1", "2027-03-18")).not.toBe(renewalNoticeKey("u1", "2026-12-18"));
  });

  it("제목 — 날짜와 요일, 만료일엔 '오늘까지예요'", () => {
    expect(renewalEndLabel("2026-12-18")).toBe("12월 18일(금)");
    expect(renewalTitleTail(3, "2026-12-18")).toBe("12월 18일(금)까지예요");
    expect(renewalTitleTail(0, "2026-12-18")).toBe("오늘까지예요");
  });

  it("운동 시간은 5시간 이상일 때만 숫자 (내림)", () => {
    expect(renewalHours(RENEWAL_NOTICE_MIN_MINUTES - 1)).toBeNull();
    expect(renewalHours(RENEWAL_NOTICE_MIN_MINUTES)).toBe("5");
    expect(renewalHours(23 * 60 + 59)).toBe("23");
    expect(renewalHours(null)).toBeNull();
  });

  it("마일리지 — 1,000점 단위로 내리고, 가장 싼 수강권 10% 한도 안이면 '최대' 없이", () => {
    expect(renewalMileageUse(8100, 162000)).toEqual({ usable: 8000, exact: true });
    expect(renewalMileageUse(16999, 162000)).toEqual({ usable: 16000, exact: true });
    expect(renewalMileageUse(23900, 162000)).toEqual({ usable: 23000, exact: false });
    expect(renewalMileageUse(8100, null)).toEqual({ usable: 8000, exact: false });
    expect(renewalMileageUse(-5, 180000)).toEqual({ usable: 0, exact: true });
  });

  it("문구 — 캔버스 시안 그대로", () => {
    expect(renewalPopupMileageLine({ usable: 8000, exact: true })).toBe("수강권 결제 때 8,000원으로 쓸 수 있어요");
    expect(renewalPopupMileageLine({ usable: 23000, exact: false })).toBe("수강권 결제 때 최대 23,000원까지 쓸 수 있어요");
    expect(renewalTabMileageLine({ usable: 8000, exact: true })).toBe("결제 화면에 8,000원 할인이 미리 들어가 있어요");
    expect(renewalTabMileageLine({ usable: 23000, exact: false })).toBe("결제 화면에 최대 23,000원 할인이 미리 들어가 있어요");
  });
});

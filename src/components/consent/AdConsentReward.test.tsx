import { act, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdConsentOfferCard from "./AdConsentOfferCard";
import AdConsentPayCheck from "./AdConsentPayCheck";
import { EMPTY_CONSENT, type MarketingConsent } from "@/lib/marketingConsent";

const st = vi.hoisted(() => ({
  consent: null as MarketingConsent | null,
  save: vi.fn(),
  dismiss: vi.fn(),
  applied: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("@/hooks/useAdConsentState", () => ({
  useAdConsentState: () => ({ uid: "u-1", eligible: st.consent !== null, consent: st.consent }),
}));
vi.mock("sonner", () => ({ toast: st.toast }));
vi.mock("@/services/marketingConsentService", () => ({
  CONSENT_KEY: ["153consent", "mine"],
  saveMyConsent: (...a: unknown[]) => st.save(...a),
  dismissAdOffer: (...a: unknown[]) => st.dismiss(...a),
  applySavedConsent: (...a: unknown[]) => st.applied(...a),
}));

/** 이용 동의는 했지만 광고를 모두 끈 회원 · 아직 감사 마일리지 전 */
const OFF: MarketingConsent = { ...EMPTY_CONSENT, answered: true, rewardAmount: 3000, answeredAt: "2026-12-17T00:00:00Z" };

const wrap = (ui: JSX.Element) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  st.consent = { ...OFF };
  st.save.mockReset();
  st.dismiss.mockReset();
  st.applied.mockReset();
  st.toast.success.mockReset();
  st.toast.error.mockReset();
});

describe("홈 「광고 소식 받고 마일리지 받기」 카드 (문서 93)", () => {
  it("모두 끈 회원 — 카드 · 같은 크기 두 단추 · 받을 방법 고르기", () => {
    wrap(<AdConsentOfferCard />);
    expect(screen.getByText("광고 소식 받고 3,000 마일리지 받기")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "동의하고 3,000 받기" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "7일 동안 보지 않기" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "받을 방법 고르기" })).toBeInTheDocument();
  });

  it("동의 — 셋 다 켜서 저장 · 마일리지 감사 알림", async () => {
    st.save.mockResolvedValue({ ...OFF, push: true, sms: true, kakao: true, rewardGot: true, rewardedNow: true });
    wrap(<AdConsentOfferCard />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "동의하고 3,000 받기" }));
    });
    expect(st.save).toHaveBeenCalledWith({ push: true, sms: true, kakao: true }, "settings");
    expect(st.applied).toHaveBeenCalled();
    expect(st.toast.success).toHaveBeenCalledWith("153 마일리지 3,000점을 드렸어요", expect.anything());
  });

  it("접기 — 서버에 기록 · 접은 횟수로 단추 글이 바뀐다", async () => {
    st.dismiss.mockResolvedValue({ ...OFF, offerDismissCount: 1, offerHiddenUntil: "2099-01-01T00:00:00Z" });
    const r = wrap(<AdConsentOfferCard />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "7일 동안 보지 않기" }));
    });
    expect(st.dismiss).toHaveBeenCalledTimes(1);
    r.unmount();
    st.consent = { ...OFF, offerDismissCount: 1, offerHiddenUntil: "2000-01-01T00:00:00Z" };
    const r2 = wrap(<AdConsentOfferCard />);
    expect(screen.getByRole("button", { name: "30일 동안 보지 않기" })).toBeInTheDocument();
    r2.unmount();
    st.consent = { ...OFF, offerDismissCount: 2, offerHiddenUntil: "2000-01-01T00:00:00Z" };
    wrap(<AdConsentOfferCard />);
    expect(screen.getByRole("button", { name: "다시 보지 않기" })).toBeInTheDocument();
  });

  it("안 그리는 때 — 접어 둔 기간 · 3번 접음 · 이미 받음 · 광고 받는 중 · 못 받는 계정", () => {
    const cases: Array<MarketingConsent | null> = [
      { ...OFF, offerDismissCount: 1, offerHiddenUntil: "2099-01-01T00:00:00Z" },
      { ...OFF, offerDismissCount: 3, offerHiddenUntil: "infinity" },
      { ...OFF, rewardGot: true },
      { ...OFF, kakao: true },
      { ...OFF, rewardAmount: 0 },
      { ...OFF, answered: false },
      null,
    ];
    for (const c of cases) {
      st.consent = c;
      const { container, unmount } = wrap(<AdConsentOfferCard />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });
});

describe("결제 창 「(선택) 광고 소식 받고 마일리지 받기」 (문서 93)", () => {
  it("비어 있는 칸 · (선택) 표시 · 체크하면 저장하고 확인 한 줄", async () => {
    st.save.mockResolvedValue({ ...OFF, push: true, sms: true, kakao: true, rewardGot: true, rewardedNow: true });
    wrap(<AdConsentPayCheck />);
    const box = screen.getByRole("checkbox", { name: "(선택) 광고 소식 받고 3,000 마일리지 받기" });
    expect(box).not.toBeChecked();
    await act(async () => {
      fireEvent.click(box);
    });
    expect(st.save).toHaveBeenCalledWith({ push: true, sms: true, kakao: true }, "settings");
    expect(screen.getByRole("status")).toHaveTextContent("광고 소식 받기에 동의했어요. 153 마일리지 3,000점이 들어왔어요.");
  });

  it("보기 — 광고 안내 전문 · 혜택 한 줄", () => {
    wrap(<AdConsentPayCheck />);
    fireEvent.click(screen.getByRole("button", { name: /보기/ }));
    expect(screen.getByText("오전 8시부터 밤 9시 전까지만 보내요.")).toBeInTheDocument();
    expect(screen.getByText(/나중에 동의를 거두어도 마일리지는 그대로예요/)).toBeInTheDocument();
  });

  it("저장 실패 — 칸은 그대로 · 다시 누르라고 알림", async () => {
    st.save.mockRejectedValue(new Error("x"));
    wrap(<AdConsentPayCheck />);
    await act(async () => {
      fireEvent.click(screen.getByRole("checkbox", { name: /광고 소식 받고/ }));
    });
    expect(st.toast.error).toHaveBeenCalled();
    expect(screen.getByRole("checkbox", { name: /광고 소식 받고/ })).not.toBeChecked();
  });

  it("안 그리는 때 — 답 전 · 광고 받는 중 · 이미 받음 · 못 받는 계정", () => {
    for (const c of [{ ...OFF, answered: false }, { ...OFF, push: true }, { ...OFF, rewardGot: true }, { ...OFF, rewardAmount: 0 }, null]) {
      st.consent = c;
      const { container, unmount } = wrap(<AdConsentPayCheck />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });
});

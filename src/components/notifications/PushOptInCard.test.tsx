// 휴대폰 알림 카드 — 자리마다 글 · 접기가 따로인지 (2026-12-31 홀딩 승인 알림)
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import PushOptInCard from "./PushOptInCard";

let state: { kind: string; why?: string } = { kind: "off" };
const enable = vi.fn();
vi.mock("@/hooks/useShowGems", () => ({ useShowGems: () => true }));
vi.mock("@/hooks/usePushNotifications", () => ({
  deniedHelp: () => "휴대폰 설정에서 허용해 주세요",
  usePushNotifications: () => ({
    state, busy: null, enable, disable: vi.fn(), test: vi.fn(), signedIn: true,
    reward: { amount: 500, xp: 20, dailyXp: 3, eligible: true, claimed: false }, rewardClaimable: true,
  }),
}));

describe("PushOptInCard — 홀딩 승인을 기다리는 동안", () => {
  beforeEach(() => {
    window.localStorage.clear();
    state = { kind: "off" };
    enable.mockClear();
  });

  it("무엇을 알려 주는지 말하고, 켜기를 누르면 켠다", () => {
    render(<PushOptInCard variant="hold" />);
    expect(screen.getByText("홀딩 승인 소식을 휴대폰으로 받기")).toBeInTheDocument();
    expect(screen.getByText(/^승인되면 쉬는 기간과 새 만료일을 알려 드려요 · 켜면 챔피언 머니 500/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "알림 켜기" }));
    expect(enable).toHaveBeenCalledTimes(1);
  });

  it("이미 켰거나 알림이 안 되는 PC 면 보이지 않는다", () => {
    state = { kind: "on" };
    const { container, rerender } = render(<PushOptInCard variant="hold" />);
    expect(container).toBeEmptyDOMElement();
    state = { kind: "unsupported", why: "no-push" };
    rerender(<PushOptInCard variant="hold" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("「나중에」는 이 자리만 접는다 — 알림함 카드는 그대로", () => {
    const { container, unmount } = render(<PushOptInCard variant="hold" />);
    fireEvent.click(screen.getByRole("button", { name: "나중에" }));
    expect(container).toBeEmptyDOMElement();
    unmount();
    const again = render(<PushOptInCard variant="hold" />);
    expect(again.container).toBeEmptyDOMElement();
    again.unmount();
    render(<PushOptInCard variant="inbox" />);
    expect(screen.getByRole("button", { name: "알림 켜기" })).toBeInTheDocument();
  });
});

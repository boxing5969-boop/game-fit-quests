import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GuestEventPopup from "./GuestEventPopup";
import { GOODS_POPUP_TIMING } from "@/lib/goodsPreorder";
import { eventAppliedKey, guestEventTodayKey } from "@/lib/guestEvents";

const { leaveApp, auth } = vi.hoisted(() => ({
  leaveApp: vi.fn(() => Promise.resolve()),
  auth: { user: { id: "u-0" } as { id: string } | null, profile: { branch_name: "153복싱짐 선릉역점" } as { branch_name: string } | null },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("@/hooks/useOnboardingState", () => ({ useOnboardingState: () => ({ onboardingDone: true }) }));
vi.mock("@/lib/docCache", () => ({ leaveApp }));

const show = () =>
  render(
    <MemoryRouter initialEntries={["/home"]}>
      <GuestEventPopup />
    </MemoryRouter>,
  );
const dialog = () => screen.queryByRole("dialog");
const settle = async () => {
  for (let i = 0; i < 4; i += 1) await act(() => new Promise((r) => setTimeout(r, 40)));
};

let seq = 0;
const saved = { ...GOODS_POPUP_TIMING };
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-08T12:00:00+09:00"));
  auth.user = { id: `u-${++seq}` };
  auth.profile = { branch_name: "153복싱짐 선릉역점" };
  window.localStorage.clear();
  window.sessionStorage.clear();
  leaveApp.mockClear();
  Object.assign(GOODS_POPUP_TIMING, { firstCheckMs: 5, waitMs: 10, waitTries: 40 });
});
afterEach(() => {
  Object.assign(GOODS_POPUP_TIMING, saved);
  vi.useRealTimers();
});

describe("홈 팝업 — 대회 참가 신청 (2026-12-08 대표님 「코치님들 계정과 모든 회원님들 계정에 팝업」)", () => {
  it("선릉역점 — 대회 신청이 먼저, 닫으면 선수 방문 안내가 이어서 뜬다", async () => {
    show();
    const first = await screen.findByRole("dialog");
    expect(first).toHaveTextContent("NO KO NO WIN");
    expect(first).toHaveTextContent("1월 23일 대회, 153복싱짐 전 지점이 같이 나가요");
    expect(first).toHaveTextContent("대회 참가비와 대회 당일 경비");
    expect(first).toHaveTextContent("1차 12월 9일(수) 밤 10시까지");
    expect(first.textContent).not.toMatch(/선수$|—/);
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    const second = await screen.findByRole("dialog");
    expect(second).toHaveTextContent("서민제 선수");
    fireEvent.click(screen.getByRole("button", { name: "확인" }));
    await settle();
    expect(dialog()).toBeNull();
  });

  it("칠금점 · 잠실점 · 역삼점 계정(코치 · 회원 같은 길) — 대회 신청만", async () => {
    auth.profile = { branch_name: "153복싱짐 칠금점" };
    show();
    const d = await screen.findByRole("dialog");
    expect(d).toHaveTextContent("NO KO NO WIN");
    fireEvent.click(screen.getByRole("button", { name: "오늘 하루 보지 않기" }));
    await settle();
    expect(dialog()).toBeNull();
    expect(window.localStorage.getItem(guestEventTodayKey("20261209-entry-nokonowin-r1", auth.user!.id))).toBe("1");
  });

  it("「신청하러 가기」 — 오늘은 다시 안 띄우고 같은 탭에서 신청 페이지로", async () => {
    auth.profile = { branch_name: "153복싱짐 역삼점" };
    show();
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "신청하러 가기" }));
    expect(leaveApp).toHaveBeenCalledWith("/events/nokonowin/?from=app");
    expect(window.localStorage.getItem(guestEventTodayKey("20261209-entry-nokonowin-r1", auth.user!.id))).toBe("1");
  });

  it("신청을 마친 기기 — 대회 팝업은 안 뜨고(선릉역점은 선수 방문 안내만)", async () => {
    window.localStorage.setItem(eventAppliedKey("nokonowin"), "1");
    show();
    const d = await screen.findByRole("dialog");
    expect(d).toHaveTextContent("서민제 선수");
    expect(d.textContent).not.toContain("NO KO NO WIN");
  });

  it("지점이 없는 계정 · 다른 지점 — 안 뜬다", async () => {
    auth.profile = { branch_name: "153본사" };
    show();
    await settle();
    expect(dialog()).toBeNull();
  });
});

import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RenewalNoticePopup from "./RenewalNoticePopup";
import { RENEWAL_POPUP_TIMING, renewalNoticeKey } from "@/lib/renewalNotice";

type Profile = { branch_name: string; membership_end: string | null; nickname?: string };
const st = vi.hoisted(() => ({
  auth: {
    user: { id: "u-0" } as { id: string } | null,
    role: "member" as string,
    profile: null as Profile | null,
  },
  balance: 8100,
  totalMinutes: 23 * 60 + 10,
  attended: true,
  kids: false,
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => st.auth }));
vi.mock("@/hooks/useMileage", () => ({
  useMyMileage: () => ({ data: { balance: st.balance }, isLoading: false, isError: false }),
}));
vi.mock("@/hooks/useAttendanceStats", () => ({
  useAttendanceStats: () => ({ data: { totalMinutes: st.totalMinutes }, isLoading: false }),
}));
vi.mock("@/hooks/useWorkoutTime", () => ({
  useMyWorkoutToday: () => ({ data: { checked_in: st.attended }, isPlaceholderData: false }),
}));
vi.mock("@/hooks/useRenewalMinPrice", () => ({ useRenewalMinPrice: () => ({ data: 162000, isLoading: false }) }));
vi.mock("@/hooks/useKidsMode", () => ({ useKidsMode: () => ({ on: st.kids }) }));

const show = () =>
  render(
    <MemoryRouter initialEntries={["/home"]}>
      <Routes>
        <Route path="/home" element={<RenewalNoticePopup />} />
        <Route path="/membership" element={<p>수강권 화면</p>} />
      </Routes>
    </MemoryRouter>,
  );
const settle = async () => {
  for (let i = 0; i < 6; i += 1) await act(() => new Promise((r) => setTimeout(r, 30)));
};

let seq = 0;
const saved = { ...RENEWAL_POPUP_TIMING };
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-15T12:00:00+09:00"));
  st.auth.user = { id: `u-${++seq}` };
  st.auth.role = "member";
  st.auth.profile = { branch_name: "153복싱짐 선릉역점", membership_end: "2026-12-18", nickname: "민지" };
  st.balance = 8100;
  st.totalMinutes = 23 * 60 + 10;
  st.attended = true;
  st.kids = false;
  window.localStorage.clear();
  Object.assign(RENEWAL_POPUP_TIMING, { firstCheckMs: 5, waitMs: 10, waitTries: 40, slowWaitMs: 15 });
});
afterEach(() => {
  Object.assign(RENEWAL_POPUP_TIMING, saved);
  vi.useRealTimers();
});

describe("수강권 끝나기 3일 전 안내 창 (문서 91 · 캔버스 시안 문구)", () => {
  it("운동한 날 — 시안 문구 그대로, 닫으면 다시 안 뜬다", async () => {
    const first = show();
    const d = await screen.findByRole("dialog");
    expect(d).toHaveTextContent("수강권 안내");
    expect(d).toHaveTextContent("민지님, 이번 수강권이12월 18일(금)까지예요");
    expect(d).toHaveTextContent("그동안 153에서 23시간,함께 땀 흘려 주셔서 고마워요.");
    expect(d).toHaveTextContent("모아 두신 153 마일리지");
    expect(d).toHaveTextContent("8,100점");
    expect(d).toHaveTextContent("수강권 결제 때 8,000원으로 쓸 수 있어요");
    expect(d).toHaveTextContent("1,000점 단위 · 결제 금액의 10%까지");
    expect(d).toHaveTextContent("연장은 수강권 탭에서 바로 돼요.마일리지는 결제 화면에 미리 넣어 둘게요.");
    expect(d).toHaveTextContent("편하실 때 보셔도 괜찮아요.데스크에 말씀하셔도 똑같이 도와드려요.");
    expect(d.textContent).not.toMatch(/지금 바로|놓치|마감|특별|혜택|!|—/);
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(window.localStorage.getItem(renewalNoticeKey(st.auth.user!.id, "2026-12-18"))).toBe("1");
    first.unmount();
    show();
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("운동 안 한 날(만료 전)은 기다린다 · 만료일엔 운동 없이도 「오늘까지예요」", async () => {
    st.attended = false;
    const a = show();
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    a.unmount();
    vi.setSystemTime(new Date("2026-12-18T09:00:00+09:00"));
    show();
    const d = await screen.findByRole("dialog");
    expect(d).toHaveTextContent("민지님, 이번 수강권이오늘까지예요");
  });

  it("마일리지 1,000점 미만 · 운동 5시간 미만 — 마일리지 칸 대신 앱 연장 안내, 시간 숫자 없이", async () => {
    st.balance = 600;
    st.totalMinutes = 120;
    show();
    const d = await screen.findByRole("dialog");
    expect(d).toHaveTextContent("연장은 앱에서도 바로 돼요");
    expect(d).toHaveTextContent("수강권 탭에서 고르고 그 자리에서 결제할 수 있어요.");
    expect(d).toHaveTextContent("그동안 153에서함께 땀 흘려 주셔서 고마워요.");
    expect(d.textContent).not.toContain("마일리지는 결제 화면에");
    expect(d.textContent).not.toMatch(/\d+시간/);
  });

  it("마일리지가 가장 싼 수강권 10% 한도를 넘으면 '최대'를 붙인다", async () => {
    st.balance = 23900;
    show();
    const d = await screen.findByRole("dialog");
    expect(d).toHaveTextContent("수강권 결제 때 최대 23,000원까지 쓸 수 있어요");
  });

  it("「수강권 탭 보기」 → 수강권 화면", async () => {
    show();
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "수강권 탭 보기" }));
    expect(await screen.findByText("수강권 화면")).toBeInTheDocument();
  });

  it("다른 지점 · 관리자 · 만료 4일 이상 남은 회원에겐 안 뜬다", async () => {
    st.auth.profile = { branch_name: "153복싱짐 칠금점", membership_end: "2026-12-18" };
    const a = show();
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    a.unmount();
    st.auth.profile = { branch_name: "153복싱짐 선릉역점", membership_end: "2026-12-18" };
    st.auth.role = "admin";
    const b = show();
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    b.unmount();
    st.auth.role = "member";
    st.auth.profile = { branch_name: "153복싱짐 선릉역점", membership_end: "2026-12-19" };
    show();
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  // 2026-12-16 검수
  it("키즈 화면에서는 뜨지 않는다 (수강권 · 결제는 보호자 몫)", async () => {
    st.kids = true;
    const v = show();
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    v.unmount();
  });

  it("다른 창이 오래 떠 있어도 포기하지 않고, 그 창이 닫히면 뜬다", async () => {
    Object.assign(RENEWAL_POPUP_TIMING, { firstCheckMs: 5, waitMs: 5, waitTries: 2, slowWaitMs: 10 });
    const other = document.createElement("div");
    other.setAttribute("role", "dialog");
    document.body.appendChild(other);
    const v = show();
    for (let i = 0; i < 4; i += 1) await settle(); // waitTries 를 넘겨도
    expect(screen.queryByText("수강권 안내")).toBeNull();
    other.remove();
    await settle();
    expect(await screen.findByText("수강권 안내")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toHaveTextContent("이미 연장하셨다면 이 안내는 넘겨 주세요.");
    v.unmount();
  });

  it("뜨자마자 바깥을 건드려도 닫히지 않는다 (0.5초 뒤부터는 닫힌다)", async () => {
    const v = show();
    const d = await screen.findByRole("dialog");
    fireEvent.click(d.parentElement!);
    expect(screen.queryByRole("dialog")).not.toBeNull();
    vi.setSystemTime(new Date(Date.now() + 600));
    fireEvent.click(screen.getByRole("dialog").parentElement!);
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    v.unmount();
  });
});

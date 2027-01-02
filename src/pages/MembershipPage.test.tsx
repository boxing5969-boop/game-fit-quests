import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MembershipPage from "./MembershipPage";

const mock = vi.hoisted(() => ({
  user: { id: "member-a" },
  profile: { membership_end: "2099-12-31" as string | null, gym_reg_date: "2026-01-01" },
  role: "member",
  read: vi.fn(),
  insert: vi.fn(),
}));

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => mock }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: (_: string, uid: string) => ({ order: () => mock.read(uid) }) }),
      insert: mock.insert,
    }),
  },
}));
vi.mock("@/hooks/useMileage", () => ({ MILEAGE_KEY: ["mileage"] }));
vi.mock("@/services/naverPayService", () => ({ useMyNaverClaim: () => ({}) }));
vi.mock("@/components/MembershipCard", () => ({ default: () => <p>내 수강권</p> }));
vi.mock("@/components/MembershipProducts", () => ({ default: () => null }));
vi.mock("@/components/attendance/RenewalStoryCard", () => ({ default: () => null }));
vi.mock("@/components/membership/RenewalMileageLine", () => ({ default: () => null }));
vi.mock("@/components/face/FaceEnrollCard", () => ({ default: () => null }));
vi.mock("@/components/membership/NaverPayClaimCard", () => ({ default: () => null }));
vi.mock("@/components/membership/WinbackGiftCard", () => ({ default: () => null }));
vi.mock("@/components/membership/KwsaAddOnCard", () => ({ default: () => null }));
vi.mock("@/components/notifications/PushOptInCard", () => ({ default: () => null }));

const pending = { id: "r1", type: "hold", status: "pending", created_at: "2026-12-31" };
const failed = { data: null, error: { message: "offline" } };
const button = (name: string | RegExp) => screen.getByRole("button", { name });
function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const page = () => (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/membership"]}>
        <MembershipPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const view = render(page());
  return () => view.rerender(page());
}

beforeEach(() => {
  mock.user = { id: "member-a" };
  mock.role = "member";
  mock.profile.membership_end = "2099-12-31";
  mock.read.mockReset().mockResolvedValue({ data: [], error: null });
  mock.insert.mockReset().mockResolvedValue({ error: null });
});
afterEach(cleanup);

describe("수강권 신청 내역", () => {
  it.each([["pending", "양도 신청 중"], ["approved", "양도 승인됨"]])("양도 %s 상태를 구분하고 다시 신청하지 않는다", async (status, name) => {
    mock.read.mockResolvedValue({ data: [{ ...pending, type: "transfer", status }] });
    show();
    expect(await screen.findByRole("button", { name })).toBeDisabled();
  });
  it("확인 전과 조회 실패 때는 신청·잔여량을 막고, 재시도하면 실제 대기 내역을 반영한다", async () => {
    mock.read.mockResolvedValueOnce(failed).mockResolvedValueOnce({ data: [pending] });
    show();
    expect(button("홀딩")).toBeDisabled();
    const retry = await screen.findByRole("button", { name: "다시 확인" });
    for (const name of ["홀딩", "양도", "환불 신청"]) expect(button(name)).toBeDisabled();
    expect(screen.queryByText(/홀딩 남은/)).not.toBeInTheDocument();
    expect(button(/환불 규정 보기/)).toBeEnabled();
    fireEvent.click(retry);
    expect(await screen.findByText("내 신청 내역")).toBeInTheDocument();
    expect(button("신청 중")).toBeDisabled();
    expect(button("양도")).toBeEnabled();
    expect(mock.insert).not.toHaveBeenCalled();
  });

  it("빈 목록은 정상이다. 신청서를 작성하는 동안 접수된 홀딩은 다시 보내지 않는다", async () => {
    show();
    await waitFor(() => expect(button("홀딩")).toBeEnabled());
    fireEvent.click(button("홀딩"));
    mock.read.mockResolvedValue({ data: [pending] });
    fireEvent.click(button(/일 홀딩 신청$/));
    expect(await screen.findByText("내 신청 내역")).toBeInTheDocument();
    expect(mock.insert).not.toHaveBeenCalled();
    expect(button("신청 중")).toBeDisabled();
  });

  it("접수 직후 목록을 읽지 못해도 재신청을 열지 않는다", async () => {
    mock.insert.mockImplementationOnce(async () => {
      mock.read.mockResolvedValue(failed);
      return { error: null };
    });
    show();
    await waitFor(() => expect(button("홀딩")).toBeEnabled());
    fireEvent.click(button("홀딩"));
    fireEvent.click(button(/일 홀딩 신청$/));
    expect(await screen.findByRole("button", { name: "다시 확인" })).toBeEnabled();
    expect(mock.insert).toHaveBeenCalledTimes(1);
    expect(button("홀딩")).toBeDisabled();
  });

  it("양도와 환불을 기다리는 경우 홀딩만 열 수 있다", async () => {
    mock.read.mockResolvedValue({ data: [
      { ...pending, type: "transfer" },
      { ...pending, type: "refund", id: "r2" },
    ] });
    show();
    await screen.findByText("내 신청 내역");
    expect(button("양도 신청 중")).toBeDisabled();
    expect(button("환불 신청 처리 중")).toBeDisabled();
    expect(button("홀딩")).toBeEnabled();
  });

  it("양도 신청 직전 조회가 실패하면 보내지 않고, 다시 확인한 뒤에만 신청할 수 있다", async () => {
    show();
    await waitFor(() => expect(button("양도")).toBeEnabled());
    fireEvent.click(button("양도"));
    fireEvent.change(screen.getByPlaceholderText("양수인 이름"), { target: { value: "테스트" } });
    fireEvent.change(screen.getByPlaceholderText("양수인 연락처"), { target: { value: "01000000000" } });
    mock.read.mockRejectedValueOnce(new Error("offline"));
    fireEvent.click(button("양도 신청"));
    const retry = await screen.findByRole("button", { name: "다시 확인" });
    expect(mock.insert).not.toHaveBeenCalled();
    expect(button("양도")).toBeDisabled();
    fireEvent.click(retry);
    await waitFor(() => expect(button("양도")).toBeEnabled());
  });

  it("서버가 중복 접수를 거절하면 대기 상태를 다시 읽는다", async () => {
    mock.insert.mockImplementationOnce(async () => {
      mock.read.mockResolvedValue({ data: [pending] });
      return { error: { code: "23505" } };
    });
    show();
    await waitFor(() => expect(button("홀딩")).toBeEnabled());
    fireEvent.click(button("홀딩"));
    fireEvent.click(button(/일 홀딩 신청$/));
    await screen.findByText("내 신청 내역");
    expect(button("신청 중")).toBeDisabled();
    expect(mock.insert).toHaveBeenCalledTimes(1);
  });

  it("계정 전환 시 이전 사용자 내역을 보이지 않는다", async () => {
    mock.read.mockResolvedValueOnce({ data: [pending] }).mockImplementationOnce(() => new Promise(() => {}));
    const refresh = show();
    await screen.findByText("내 신청 내역");
    mock.user = { id: "member-b" };
    refresh();
    expect(screen.queryByText("내 신청 내역")).not.toBeInTheDocument();
    expect(button("홀딩")).toBeDisabled();
  });
});

describe("관리자 테스트 모드", () => {
  it("수강권 없는 코치는 지도진 카드를 유지하고 테스트 신청은 보이지 않는다", () => {
    mock.role = "coach";
    mock.profile.membership_end = null;
    show();
    expect(screen.getByText("내 수강권")).toBeInTheDocument();
    expect(screen.queryByText("관리자 테스트 모드")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "홀딩" })).not.toBeInTheDocument();
    expect(mock.read).not.toHaveBeenCalled();
  });

  it("본인 수강권이 있는 코치는 실제 약정 기준만 본다", async () => {
    mock.role = "coach";
    show();
    await screen.findByText(/개월 기준/);
    expect(screen.queryByText("관리자 테스트 모드")).not.toBeInTheDocument();
  });

  it.each(["branch_manager", "admin", "super_admin"])("%s는 기존 테스트 모드를 유지한다", async (role) => {
    mock.role = role;
    mock.profile.membership_end = null;
    show();
    expect(screen.getByText("관리자 테스트 모드")).toBeInTheDocument();
    await waitFor(() => expect(button("홀딩")).toBeEnabled());
  });
});

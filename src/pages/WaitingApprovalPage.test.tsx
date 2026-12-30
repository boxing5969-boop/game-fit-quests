import { act, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// 2026-12-31 검수 — 가입하면서 결제 페이지를 닫은 분이 여기서 이어서 결제한다(예전엔 「로그아웃」뿐이었다)
const m = vi.hoisted(() => ({
  order: null as Record<string, unknown> | null,
  product: null as Record<string, unknown> | null,
  profile: { branch_name: "153복싱짐 선릉역점", is_approved: false } as Record<string, unknown>,
  naver: null as unknown,
  invoke: vi.fn(),
  openPayPage: vi.fn(async () => undefined),
}));
const PRODUCT = { id: "p3", name: "주3회 기간권 3개월", price: 480000, category: "membership" };
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      const q = { select: () => q, eq: () => q, in: () => q, gte: () => q, order: () => q, limit: () => q, maybeSingle: async () => ({ data: table === "payment_orders" ? m.order : m.product, error: null }) };
      return q;
    },
    functions: { invoke: m.invoke },
  },
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/contexts/AuthContext", () => {
  const user = { id: "u1" };
  const signOut = vi.fn();
  const refreshProfile = vi.fn();
  return { useAuth: () => ({ user, profile: m.profile, signOut, refreshProfile }) };
});
vi.mock("@/components/MembershipProducts", () => ({ default: () => <div>가격표</div> }));
vi.mock("@/services/naverPayService", () => ({ useMyNaverClaim: () => ({ data: m.naver }) }));
vi.mock("@/components/membership/NaverPayClaimCard", () => ({ default: () => <div>네이버 확인 칸</div> }));
vi.mock("@/lib/payPage", async (orig) => ({ ...(await orig<typeof import("@/lib/payPage")>()), openPayPage: m.openPayPage, warmPayPage: vi.fn() }));

import WaitingApprovalPage from "./WaitingApprovalPage";

const order = (status: string, hoursAgo: number, short_url: string | null = "https://bill.payssam.kr/old") => ({
  product_id: "p3", product_name: PRODUCT.name, amount: 480000, status, short_url, created_at: new Date(Date.now() - hoursAgo * 3600_000).toISOString(),
});
const show = async (state?: object) => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[{ pathname: "/waiting-approval", state }]}>
        <WaitingApprovalPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await act(async () => void (await vi.advanceTimersByTimeAsync(3000)));
  const early = screen.queryByText("이어서 결제하기");
  // 기다림이 끝나고(1) → 주문을 읽고(2) → 카드가 그려진다(3) — 한 번에 하나씩 화면에 반영된다
  for (const ms of [4000, 50, 50]) await act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  return { early, now: screen.queryByText("이어서 결제하기") };
};
const press = async () => {
  await act(async () => void fireEvent.click(screen.getByText("이어서 결제하기")));
};

describe("승인 대기 화면 — 이어서 결제하기", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    m.order = null;
    m.product = PRODUCT;
    m.profile = { branch_name: "153복싱짐 선릉역점", is_approved: false };
    m.naver = null;
    m.invoke.mockReset().mockResolvedValue({ data: { shortUrl: "https://bill.payssam.kr/new" }, error: null });
    m.openPayPage.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it("하루 안에 만든 링크는 새로 만들지 않고 그대로 연다 · 막 들어온 순간엔 안 보인다(방금 결제한 분)", async () => {
    m.order = order("sent", 1);
    const r = await show();
    expect(r.early).toBeNull();
    expect(r.now).not.toBeNull();
    expect(screen.getByText("480,000원")).toBeTruthy();
    await press();
    expect(m.invoke).not.toHaveBeenCalled();
    expect(m.openPayPage).toHaveBeenCalledWith("https://bill.payssam.kr/old", expect.any(Function));
  });

  it("하루가 지났거나 링크를 못 만든 주문은 같은 상품으로 새 링크를 만든다", async () => {
    m.order = order("sent", 30);
    await show();
    await press();
    expect(m.invoke).toHaveBeenCalledWith("payssam-create-bill", expect.objectContaining({ body: { cart: { membership_product_id: "p3" } } }));
    expect(m.openPayPage).toHaveBeenCalledWith("https://bill.payssam.kr/new", expect.any(Function));
  });

  it("주문을 못 만든 가입은 고른 상품으로", async () => {
    expect((await show({ payProductId: "p3" })).now).not.toBeNull();
  });

  it.each(["paid", "canceled", "destroyed"])("%s 주문이면 결제 단추를 보이지 않는다", async (status) => {
    m.order = order(status, 1);
    expect((await show()).now).toBeNull();
  });

  it("주문도 고른 상품도 없으면 예전 그대로 — 데스크에서 등록한 분이 두 번 내지 않게", async () => {
    expect((await show()).now).toBeNull();
    expect(screen.queryByText("수강권 고르고 결제하기")).toBeNull();
  });

  it("앱에서 새로 가입했는데 주문이 없으면(링크를 못 만든 뒤 앱을 닫음) 수강권을 고를 수 있다", async () => {
    m.profile = { ...m.profile, signup_agreed_at: "2026-12-31T00:00:00Z" };
    await show();
    await act(async () => void fireEvent.click(screen.getByText("수강권 고르고 결제하기")));
    for (const ms of [50, 50]) await act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
    expect(screen.getByText("가격표")).toBeTruthy();
  });

  it("끝난 행사 상품이면 이어서 결제 대신 수강권을 고른다", async () => {
    m.profile = { ...m.profile, signup_agreed_at: "2026-12-31T00:00:00Z" };
    m.order = order("sent", 30);
    m.product = null;
    expect((await show()).now).toBeNull();
    expect(screen.getByText("수강권 고르고 결제하기")).toBeTruthy();
  });

  it("데스크에서 결제하는 지점(칠금점)에는 안 나온다", async () => {
    m.profile = { branch_name: "153복싱짐 칠금점", is_approved: false, signup_agreed_at: "2026-12-31T00:00:00Z" };
    m.order = order("sent", 1);
    expect((await show()).now).toBeNull();
    expect(screen.queryByText("수강권 고르고 결제하기")).toBeNull();
  });

  it("데스크 등록이 앱에 들어온 분(만료일 있음)에게는 결제를 권하지 않는다", async () => {
    m.profile = { ...m.profile, membership_end: "2099-01-01", signup_agreed_at: "2026-12-31T00:00:00Z" };
    m.order = order("sent", 1);
    expect((await show()).now).toBeNull();
    expect(screen.getByText("수강권이 이미 등록돼 있어요")).toBeTruthy();
    expect(screen.queryByText("다른 수강권 고르기")).toBeNull();
  });

  it("네이버 확인 줄을 못 읽었으면(undefined) 결제를 권하지 않는다", async () => {
    m.naver = undefined;
    m.order = order("sent", 1);
    expect((await show()).now).toBeNull();
  });

  it("네이버로 결제했다고 하면 확인 칸으로 바꾼다", async () => {
    m.order = order("sent", 1);
    await show();
    await act(async () => void fireEvent.click(screen.getByText("네이버로 결제하셨나요?")));
    expect(screen.getByText("네이버 확인 칸")).toBeTruthy();
    expect(screen.queryByText("이어서 결제하기")).toBeNull();
  });

  it("행사 상품은 하루 안 링크라도 서버에 다시 묻는다(마감 뒤 결제 막기)", async () => {
    m.product = { ...PRODUCT, promo: "exam_2026" };
    m.order = order("sent", 1);
    await show();
    await press();
    expect(m.invoke).toHaveBeenCalledTimes(1);
  });
});

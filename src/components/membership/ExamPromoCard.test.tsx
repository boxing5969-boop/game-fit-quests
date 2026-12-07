import { act, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PromoCampaign, PromoProductLike, PromoStatus } from "@/lib/examPromo";

// 2026-12-07 대표님 「수험생만 볼 수 있게」 → 「「아니에요」만 계속 숨김」
const DAY = 86_400_000;
const CAMP: PromoCampaign = {
  key: "exam_2026",
  title: "수험생 할인",
  proof_type: "exam",
  branch_name: "153복싱짐 선릉역점",
  starts_at: new Date(Date.now() - DAY).toISOString(),
  ends_at: new Date(Date.now() + 30 * DAY).toISOString(),
  is_active: true,
};
let status: PromoStatus = { key: "exam_2026", blocked: "proof", claim_status: null, claim_at: null };

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/hooks/useModalDismiss", () => ({ useModalDismiss: () => undefined }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, profile: { branch_name: "153복싱짐 선릉역점", nickname: "회원" } }),
}));
vi.mock("@/services/examPromoService", () => ({
  fetchPromoCampaigns: async () => [CAMP],
  fetchMyPromoStatus: async () => status,
  submitExamProof: vi.fn(),
}));

import ExamPromoCard from "./ExamPromoCard";
import { NOT_EXAM_KEY } from "@/lib/examPromo";

const PRODUCTS: PromoProductLike[] = [
  { id: "r1", name: "주5회 기간권 1개월", price: 220000, normal_price: null, duration_days: 30, pass_type: "주5회" },
  { id: "r3", name: "주5회 기간권 3개월", price: 540000, normal_price: 660000, duration_days: 90, pass_type: "주5회" },
  { id: "p1", name: "수험생 주5회 3개월+1개월 (글러브·붕대 증정)", price: 540000, normal_price: 880000, duration_days: 120, pass_type: "주5회", promo: "exam_2026", gift_value: 60000 },
  { id: "p2", name: "수험생 주5회 1개월 (10% 할인)", price: 198000, normal_price: 220000, duration_days: 30, pass_type: "주5회", promo: "exam_2026", gift_value: 0 },
];

function show(opts: { autoOpen?: boolean; isStaff?: boolean } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ExamPromoCard
        products={PRODUCTS}
        branch="153복싱짐 선릉역점"
        isStaff={!!opts.isStaff}
        pass="주5회"
        onBuy={vi.fn()}
        autoOpen={opts.autoOpen}
      />
    </QueryClientProvider>,
  );
}

describe("수험생 할인 칸 — 「아니에요」 계속 숨김", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    status = { key: "exam_2026", blocked: "proof", claim_status: null, claim_at: null };
  });

  it("수험표를 안 낸 회원: 가격 없이 「수험생인가요?」만 → 「아니에요」 누르면 사라지고 다시 열어도 안 보인다", async () => {
    const first = show();
    expect(await screen.findByText("수험생인가요?")).toBeTruthy();
    expect(screen.queryByText(/월 13만 5천 원/)).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "아니에요" }));
    });
    expect(screen.queryByLabelText("수험생 할인")).toBeNull();
    expect(window.localStorage.getItem(NOT_EXAM_KEY)).toBe("exam_2026");
    first.unmount();

    show();
    // 행사 · 상태를 다 읽은 뒤에도 안 보인다
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(screen.queryByLabelText("수험생 할인")).toBeNull();
  });

  it("잘못 눌렀으면 공지 「수험생 할인 보기」(?exam=1)로 오면 다시 보인다", async () => {
    window.localStorage.setItem(NOT_EXAM_KEY, "exam_2026");
    show({ autoOpen: true });
    expect(await screen.findByLabelText("수험생 할인")).toBeTruthy();
  });

  it("수험표를 낸 회원 · 코치진은 「아니에요」 기억과 상관없이 가격표가 보인다", async () => {
    window.localStorage.setItem(NOT_EXAM_KEY, "exam_2026");
    status = { key: "exam_2026", blocked: null, claim_status: "pending", claim_at: new Date().toISOString() };
    const a = show();
    expect(await screen.findByText(/월 13만 5천 원/)).toBeTruthy();
    a.unmount();

    status = { key: "exam_2026", blocked: "proof", claim_status: null, claim_at: null };
    show({ isStaff: true });
    expect(await screen.findByText(/월 13만 5천 원/)).toBeTruthy();
  });

  it("다른 행사 열쇠가 기억돼 있으면(지난 행사) 이번 행사 칸은 보인다", async () => {
    window.localStorage.setItem(NOT_EXAM_KEY, "exam_2025");
    show();
    expect(await screen.findByText("수험생인가요?")).toBeTruthy();
  });
});

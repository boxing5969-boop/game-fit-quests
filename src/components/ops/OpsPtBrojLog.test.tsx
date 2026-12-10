import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

// 브로제이 로그 화면 (2026-12-11) — 지어낸 회원 · 날짜만 쓴다. 서버는 흉내만.
const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/services/opsService", () => ({ OPS_KEY: ["ops"], useOpsPtEventSet: () => ({ mutate: vi.fn(), isPending: false }) }));

import { PtBrojLogSheet } from "./OpsPtBrojLog";
import OpsPtPanel from "./OpsPtPanel";
import type { OpsPtSummary } from "@/lib/opsPt";

const wrap = (ui: ReactNode) =>
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

beforeEach(() => rpc.mockReset());

describe("브로제이 로그 시트", () => {
  it("예시 — 날짜마다 입장 · 차감 줄과 한번 볼 날 표시(신호 넷) · 보기만 안내", async () => {
    wrap(<PtBrojLogSheet open onClose={() => {}} branch="선릉역점" member="m1" name="가온" demo />);
    expect(await screen.findByText("가온 · 브로제이 로그")).toBeTruthy();
    for (const t of ["입장보다 먼저 차감", "입장 없는 날 차감", "하루 2회 이상 차감", "되돌림"]) expect(screen.getByText(t)).toBeTruthy();
    expect(screen.getByText("차감 13 > 11 (2회)")).toBeTruthy();
    expect(screen.getByText(/한번 볼 날 4일/)).toBeTruthy();
    expect(screen.getByText(/앱의 차감 기록은 그대로/)).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("서버에 함수가 없으면(옛 DB 미리보기 · 적용 전) 「서버 준비 전」", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "Could not find the function" } });
    wrap(<PtBrojLogSheet open onClose={() => {}} branch="선릉역점" member="m1" name="가온" />);
    expect(await screen.findByText(/서버 준비 전/)).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith("ops_pt_broj_logs", { p_branch: "선릉역점", p_member: "m1", p_days: 60 });
  });

  it("코치가 남의 PT 회원을 열면 서버 글 그대로", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "담당 PT 회원의 로그만 볼 수 있어요" } });
    wrap(<PtBrojLogSheet open onClose={() => {}} branch="선릉역점" member="m1" name="가온" />);
    expect(await screen.findByText("담당 PT 회원의 로그만 볼 수 있어요")).toBeTruthy();
  });

  it("아직 한 번도 안 읽었으면 다음 회차 안내", async () => {
    rpc.mockResolvedValue({ data: { member_name: "가온", rows: [], fetched_at: null, branch_fetched_at: null }, error: null });
    wrap(<PtBrojLogSheet open onClose={() => {}} branch="선릉역점" member="m1" name="가온" />);
    expect(await screen.findByText(/다음 회차\(07:12 · 23:12\)/)).toBeTruthy();
  });
});

describe("PT 탭 회원 줄", () => {
  const summary: OpsPtSummary = {
    uses: 1, gross: null, unpriced: 0, toCheck: [],
    members: [
      { key: "11111111-2222-3333-4444-555555555555", name: "가온", ticket: "퍼스널 트레이닝 20회권", usedThisMonth: 1, remaining: 9, endDate: "2027-02-28", pay: null },
      { key: "name:단체피티", name: "단체피티", ticket: "단체 PT 4인 10회 (수업당)", usedThisMonth: 0, remaining: null, endDate: null, pay: null },
    ],
  };

  it("지점이 있으면 회원 id 줄만 눌러서 로그를 연다 · 이름만 있는 줄은 그대로", async () => {
    wrap(<OpsPtPanel summary={summary} events={[]} manage showPay={false} branch="선릉역점" demo />);
    expect(screen.queryByRole("button", { name: "단체피티 브로제이 로그 보기" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "가온 브로제이 로그 보기" }));
    expect(await screen.findByText("가온 · 브로제이 로그")).toBeTruthy();
  });

  it("지점이 없으면(예전 화면) 누를 수 없다", () => {
    wrap(<OpsPtPanel summary={summary} events={[]} manage showPay={false} />);
    expect(screen.queryByRole("button", { name: "가온 브로제이 로그 보기" })).toBeNull();
  });
});

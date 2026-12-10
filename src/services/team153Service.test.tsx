/**
 * 대표선수단 숫자 새로 받기 (2026-12-10 대표님 「입금했는데..이렇게나오네」)
 *   15:22 에 받은 「입금 0명」이 15:51 까지 남았던 일 — 대표선수단 화면(live)은 앱으로 돌아오면 다시 받고,
 *   잠깐 끊기면 받아 둔 숫자를 그대로 둔다(꺼진 화면으로 바꾸지 않는다).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, focusManager } from "@tanstack/react-query";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "ceo" } }) }));

import { useTeam153Me } from "./team153Service";

const me = (paid: number, linked: number, applied: number) => ({
  data: {
    ok: true,
    on: true,
    staff: true,
    team: { paid, linked, applied },
    event: { slug: "nokonowin", title: "NO KO NO WIN", date: "2027-01-23", open: true },
    entry: null,
    checks: {},
    hide: false,
    title_now: false,
    show_until: "2027-01-31",
  },
  error: null,
});

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });
  return ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

/** 앱을 뒤로 보냈다가 다시 연 것처럼 */
function comeBack() {
  act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
}

describe("대표선수단 숫자 새로 받기", () => {
  beforeEach(() => {
    rpc.mockReset();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    focusManager.setFocused(undefined);
    vi.useRealTimers();
  });

  it("대표선수단 화면은 15초가 지난 뒤 앱으로 돌아오면 다시 받는다", async () => {
    rpc.mockResolvedValueOnce(me(0, 0, 7)).mockResolvedValueOnce(me(5, 5, 2));
    const { result } = renderHook(() => useTeam153Me(true, null, true), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.data?.team.paid).toBe(0));

    vi.advanceTimersByTime(16_000);
    comeBack();
    await waitFor(() => expect(result.current.data?.team.paid).toBe(5));
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("홈 카드 · 메뉴 칸(live 아님)은 앱으로 돌아와도 부르지 않는다", async () => {
    rpc.mockResolvedValue(me(0, 0, 7));
    const { result } = renderHook(() => useTeam153Me(true, null, false), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.data?.on).toBe(true));

    vi.advanceTimersByTime(120_000);
    comeBack();
    await act(async () => {
      await Promise.resolve();
    });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("받아 둔 숫자가 있을 때 잠깐 끊기면 꺼진 화면으로 바꾸지 않는다", async () => {
    rpc.mockResolvedValueOnce(me(5, 5, 2)).mockResolvedValueOnce({ data: null, error: { message: "Failed to fetch" } });
    const { result } = renderHook(() => useTeam153Me(true, null, true), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.data?.team.paid).toBe(5));

    vi.advanceTimersByTime(16_000);
    comeBack();
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.isFetching).toBe(false));
    expect(result.current.data?.on).toBe(true);
    expect(result.current.data?.team.paid).toBe(5);
  });

  it("처음부터 함수가 없으면(옛 DB) 꺼진 것으로 — 홈 카드가 조용히 안 보인다", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "Could not find the function" } });
    const { result } = renderHook(() => useTeam153Me(true, null, true), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.on).toBe(false);
  });
});

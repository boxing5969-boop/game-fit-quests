import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCoachDaily } from "./coachDailyService";
import { useLeaderHome } from "./leaderHomeService";
import { useOpsSalesScope } from "./opsSalesService";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "staff" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("./opsService", () => ({ OPS_KEY: ["ops"] }));

afterEach(cleanup);

describe("지도진 조회 오류", () => {
  it.each(["매출", "지도자 홈", "매일 리포트"])("%s: 일시 오류는 다시 확인하고 권한이 없을 때만 숨긴다", async (type) => {
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } });
    rpc.mockResolvedValueOnce({ error: { code: "503" } }).mockResolvedValueOnce({ error: { code: "42501" } });
    const { result } = renderHook(() => {
      if (type === "매출") return useOpsSalesScope();
      if (type === "지도자 홈") return useLeaderHome("A");
      return useCoachDaily("A");
    }, {
      wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
    await act(async () => { await result.current.refetch(); });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(type === "매출" ? [] : expect.objectContaining({ on: false }));
  });
});

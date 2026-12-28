import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ viewAsMember: false }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "boss" }, viewAsMember: auth.viewAsMember }) }));
vi.mock("@/services/dmService", async (orig) => ({
  ...(await orig<typeof import("@/services/dmService")>()),
  getDmSummary: vi.fn().mockResolvedValue({ enabled: true, kind: "hq", badge: 3 }),
}));

import { useDmSummary } from "./useDm";

const run = () => {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return renderHook(() => useDmSummary(), { wrapper });
};

// 2026-12-28 대표님 「회원으로 보기 누르고 보는데 (지점 매출이) 보이던데」
describe("회원으로 보기 — 서버가 본사라고 답해도 화면은 회원", () => {
  beforeEach(() => {
    auth.viewAsMember = false;
  });
  it("평소에는 본사 그대로", async () => {
    const { result } = run();
    await waitFor(() => expect(result.current.data?.kind).toBe("hq"));
  });
  it("회원으로 보기 중에는 member · 껐다 켜면 바로 바뀐다", async () => {
    auth.viewAsMember = true;
    const { result, rerender } = run();
    await waitFor(() => expect(result.current.data?.kind).toBe("member"));
    expect(result.current.data?.badge).toBe(3);
    auth.viewAsMember = false;
    rerender();
    expect(result.current.data?.kind).toBe("hq");
  });
});

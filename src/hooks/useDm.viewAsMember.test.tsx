import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ viewAsMember: false }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "boss" }, viewAsMember: auth.viewAsMember }) }));
vi.mock("@/services/dmService", async (orig) => ({
  ...(await orig<typeof import("@/services/dmService")>()),
  getDmSummary: vi.fn().mockResolvedValue({ enabled: true, kind: "hq", badge: 3, open_reports: 2 }),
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
    expect(result.current.data?.badge).toBe(1); // 본사 신고 2건은 빼고
    auth.viewAsMember = false;
    rerender();
    expect(result.current.data?.kind).toBe("hq");
  });
});

describe("받아 둔 답이 있어도 꺼지면 칸이 없다 (가계부 · CRM)", () => {
  it("켜졌다가 enabled=false 가 되면 바로 false", async () => {
    const { supabase } = await import("@/integrations/supabase/client");
    vi.mocked(supabase.rpc as unknown as ReturnType<typeof vi.fn>).mockImplementation(async (fn: string) =>
      fn === "biz_home" ? { data: { books: [] }, error: null } : { data: { on: true, role: "admin", branch: "b" }, error: null },
    );
    const { useBizOn } = await import("@/services/bizOn");
    const { useCrmOn } = await import("@/services/crmOn");
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result, rerender } = renderHook(({ on }) => [useBizOn(on), useCrmOn(on)], { wrapper, initialProps: { on: true } });
    await waitFor(() => expect(result.current).toEqual([true, true]));
    rerender({ on: false });
    expect(result.current).toEqual([false, false]);
  });
});

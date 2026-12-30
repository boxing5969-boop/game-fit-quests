/**
 * 대표선수단 모임 공지 — 전체 메뉴 빨간 점 (2026-12-30)
 *   휴대폰 알림을 안 켠 신청 회원도 앱을 열면 알게 · 대회와 상관없는 회원의 홈에서는 모임 목록을 부르지 않는다.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "me" }, profile: null }) }));

import { useTeam153MeetDot } from "./team153MeetService";

const wrapper = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
};
const me = (entry: unknown) => ({ data: { ok: true, on: true, staff: false, team: { paid: 1 }, event: { slug: "nokonowin", date: "2027-01-23" }, entry }, error: null });
const meets = (my: unknown) => ({
  data: {
    ok: true,
    on: true,
    can_see: true,
    can_answer: true,
    meets: [{ id: "m", title: "합동훈련", starts_at: new Date(Date.now() + 5 * 86_400_000).toISOString(), place: "선릉역점", status: "open", my }],
  },
  error: null,
});
const asked = () => rpc.mock.calls.filter((c) => c[0] === "team153_meet_list").length;

describe("전체 메뉴 「대표선수단」 빨간 점", () => {
  beforeEach(() => rpc.mockReset());

  it("신청 회원에게 답을 기다리는 모임이 있으면 켜지고, 답했으면 꺼진다", async () => {
    let my: unknown = null;
    rpc.mockImplementation((fn: string) => Promise.resolve(fn === "team153_me" ? me({ status: "applied" }) : meets(my)));
    const a = renderHook(() => useTeam153MeetDot(), { wrapper: wrapper() });
    await waitFor(() => expect(a.result.current).toBe(true));
    my = { a: "no", n: null, at: new Date().toISOString() };
    const b = renderHook(() => useTeam153MeetDot(), { wrapper: wrapper() });
    await waitFor(() => expect(asked()).toBe(2));
    expect(b.result.current).toBe(false);
  });

  it("대회를 신청하지 않은 회원은 모임 목록을 부르지 않는다", async () => {
    rpc.mockImplementation((fn: string) => Promise.resolve(fn === "team153_me" ? me(null) : meets(null)));
    const { result } = renderHook(() => useTeam153MeetDot(), { wrapper: wrapper() });
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("team153_me", { p_event: null }));
    await new Promise((r) => setTimeout(r, 30));
    expect(asked()).toBe(0);
    expect(result.current).toBe(false);
  });
});

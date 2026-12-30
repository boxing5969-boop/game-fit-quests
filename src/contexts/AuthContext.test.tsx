import { act, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown> | null;
/** 읽기마다 하나씩 — 시험이 원하는 차례로 답한다 */
const reads: Array<{ table: string; answer: (row: Row) => void }> = [];
let onAuth: (event: string, session: unknown) => void = () => undefined;
const session = (id: string) => ({ user: { id } });
let current: unknown = session("a");

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: (f: typeof onAuth) => {
        onAuth = f;
        return { data: { subscription: { unsubscribe: () => undefined } } };
      },
      getSession: async () => ({ data: { session: current } }),
    },
    from: (table: string) => ({
      select: () => ({ eq: () => ({ single: () => new Promise((done) => reads.push({ table, answer: (row) => done({ data: row, error: row ? null : { message: "x" } }) })) }) }),
    }),
  },
}));
const { AuthProvider, useAuth } = await import("./AuthContext");

let auth: ReturnType<typeof useAuth>;
const Show = () => {
  auth = useAuth();
  return <p data-testid="xp">{String((auth.progress as { total_xp?: number } | null)?.total_xp ?? "없음")}</p>;
};
const xp = () => screen.getByTestId("xp").textContent;
const start = async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <Show />
      </AuthProvider>
    </QueryClientProvider>,
  );
  await act(async () => undefined);
};
const answer = (i: number, row: Row) => act(async () => reads[i].answer(row));
const progress = () => reads.map((r, i) => [r.table, i] as const).filter(([t]) => t === "member_progress").map(([, i]) => i);

describe("레벨 정보 — 나중에 물은 답이 이긴다", () => {
  beforeEach(() => {
    reads.length = 0;
    current = session("a");
    localStorage.clear();
  });

  it("출석 뒤 새로 받은 XP 를, 켤 때 물은 옛 답이 늦게 와서 덮지 않는다", async () => {
    await start();
    act(() => void auth.refreshProgress()); // 출석 뒤
    const [atOpen, afterCheckin] = progress();
    await answer(afterCheckin, { total_xp: 120 });
    expect(xp()).toBe("120");
    await answer(0, { user_id: "a" });
    await answer(1, { role: "member" });
    await answer(atOpen, { total_xp: 100 });
    expect(xp()).toBe("120");
    act(() => void auth.refreshProgress());
    await answer(progress()[2], { total_xp: 150 });
    expect(xp()).toBe("150");
  });

  it("역할 · 레벨만 못 읽어도 스스로 다시 묻는다 — 처음 켠 휴대폰이 로딩에 멈추지 않게", async () => {
    vi.useFakeTimers();
    try {
      await start();
      await answer(0, { user_id: "a" });
      await answer(1, { role: "member" });
      await answer(progress()[0], null);
      expect(xp()).toBe("없음");
      await act(() => vi.advanceTimersByTimeAsync(2_100));
      await answer(3, { user_id: "a" });
      await answer(4, { role: "member" });
      await answer(progress()[1], { total_xp: 100 });
      expect(xp()).toBe("100");
    } finally {
      vi.useRealTimers();
    }
  });

  it("다른 사람으로 바뀌면 앞사람이 물은 답은 버린다", async () => {
    await start();
    act(() => void auth.refreshProgress());
    const mine = progress()[1];
    await act(async () => onAuth("SIGNED_IN", session("b")));
    await answer(mine, { total_xp: 999 });
    expect(xp()).toBe("없음");
  });
});

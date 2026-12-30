import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** 서버의 member_card_display 표 */
const table = new Map<string, string>();
const who = vi.hoisted(() => ({ id: "" }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: who.id } }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: (_c: string, id: string) => ({ maybeSingle: async () => ({ data: table.has(id) ? { mode: table.get(id) } : null, error: null }) }) }),
      // supabase 는 then 을 불러야 요청이 나간다
      upsert: (row: { user_id: string; mode: string }) => ({
        then: (ok: () => void) => {
          table.set(row.user_id, row.mode);
          ok();
        },
      }),
    }),
  },
}));
const { useDisplayMode } = await import("./useDisplayMode");
const KEY = "myboxer153.displayMode";
const HOUR = 3600_000;
const open = async (id: string) => {
  who.id = id;
  const h = renderHook(() => useDisplayMode());
  await act(async () => undefined);
  return h.result;
};

describe("프로필 카드에 무엇을 보일지", () => {
  beforeEach(() => {
    table.clear();
    localStorage.clear();
    vi.useFakeTimers({ toFake: ["Date"] });
  });
  afterEach(() => vi.useRealTimers());

  it("고르면 서버에 저장된다 — 저장이 안 되던 때 골라 둔 것도 올린다", async () => {
    const now = await open("a");
    act(() => now.current.setMode("photo"));
    expect(table.get("a")).toBe("photo");
    localStorage.setItem(KEY, "character");
    localStorage.setItem("153card-mode-sync", `b|${Date.now() - 2 * HOUR}`);
    await open("b");
    expect(table.get("b")).toBe("character");
  });

  it("한 휴대폰을 두 사람이 써도 앞사람이 고른 것을 물려받지 않는다", async () => {
    localStorage.setItem(KEY, "character");
    localStorage.setItem("153card-mode-sync", `a|${Date.now() - 2 * HOUR}`);
    await open("a");
    expect((await open("b")).current.mode).toBe("auto");
    vi.setSystemTime(Date.now() + 1.1 * HOUR);
    expect((await open("b")).current.mode).toBe("auto");
    expect([...table]).toEqual([["a", "character"]]);
  });
});

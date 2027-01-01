import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { useMemberCharacterAssignment } from "./useCharacterData";

const read = vi.hoisted(() => vi.fn(async () => ({ data: { id: "chosen" }, error: null })));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "member" } }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ select() { return this; }, eq() { return this; }, maybeSingle: read }) },
}));

it("캐릭터를 표시할 때만 조회하고 다시 열면 캐시를 쓴다", async () => {
  const client = new QueryClient();
  const { result, rerender } = renderHook((enabled) => useMemberCharacterAssignment(undefined, enabled), {
    initialProps: false,
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
  expect(read).not.toHaveBeenCalled();
  rerender(true);
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  rerender(false);
  rerender(true);
  expect(read).toHaveBeenCalledTimes(1);
});

import { act, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";

/** 서버에 적힌 오늘 컨디션 */
const server = vi.hoisted(() => ({ today: null as string | null }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "a" }, profile: { user_id: "a", branch_name: "x" }, role: "member" }) }));
vi.mock("@/integrations/supabase/client", () => {
  const answer = (fn: string, args: Record<string, unknown>) => {
    if (fn === "get_today_boxing_condition") return { success: true, has_today: !!server.today, log_id: "l", condition_type: server.today, pain_area: [] };
    if (fn === "submit_boxing_condition") return { success: true, log_id: "l", condition_type: (server.today = String(args.p_condition_type)), message: "" };
    return /submit.*journal/.test(fn) ? { success: true, entry_id: "e", first_of_day: true, quest_xp_granted: 10, gems_granted: 50 } : null;
  };
  const none: unknown = new Proxy(() => undefined, {
    get: (_t, k) => (k === "then" ? (ok: (v: unknown) => void) => ok({ data: [], error: null }) : none),
    apply: () => none,
  });
  return { supabase: { from: () => none, rpc: async (fn: string, args: Record<string, unknown>) => ({ data: answer(fn, args), error: null }) } };
});
const { default: ChampionJournalSheet } = await import("./ChampionJournalSheet");

it("글을 올리며 저장한 컨디션이 돌아와도 결과 화면이 지워지지 않는다", async () => {
  const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 60)));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <ChampionJournalSheet open onClose={() => undefined} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await settle();
  fireEvent.click(document.querySelector('[data-tutorial-condition="true"]')!);
  fireEvent.change(document.querySelector('[data-tour="journal-reflection-input"]')!, { target: { value: "오늘 원투를 열 라운드 치고 줄넘기도 끝까지 했다. 정말 뿌듯하다" } });
  fireEvent.click([...document.querySelectorAll("button")].find((b) => /올리기|남기기|저장/.test(b.textContent ?? "") && !b.disabled)!);
  await settle();
  await settle();
  expect(server.today).toBeTruthy();
  expect(screen.getByText(/올렸어요!/)).toBeTruthy();
});

import { act, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Mine = { character_presets: { parts_json: { style: string } } } | undefined;
/** 서버에 있는 내 캐릭터 */
const store = vi.hoisted(() => ({ mine: undefined as unknown, subs: new Set<() => void>() }));
const write = async (style: string) => {
  store.mine = { character_presets: { parts_json: { style } } };
  store.subs.forEach((f) => f());
};
const put = (style: string) => act(() => write(style));

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "a" }, role: "member", realRole: "member", profile: { user_id: "a" }, progress: { current_rank: "black", current_level: 10, bosses_cleared: 4, streak_days: 1 } }),
}));
vi.mock("@/hooks/useCharacterData", () => ({
  useTemplatePresets: () => ({ data: ["male_01", "male_02"].map((style) => ({ id: style, parts_json: { style } })) }),
  useMemberCharacterAssignment: () => ({
    data: useSyncExternalStore((f) => (store.subs.add(f), () => store.subs.delete(f)), () => store.mine as Mine),
  }),
  useAssignCharacter: () => ({ isPending: false, mutateAsync: (v: { presetId: string }) => write(v.presetId) }),
  useSaveCustomization: () => ({ isPending: false, mutateAsync: (v: { style: string }) => write(v.style) }),
}));
vi.mock("@/hooks/useCustomizationPurchase", () => ({
  useOwnedCustomizations: () => ({ data: [] }),
  useOwnedSet: () => new Set(),
  usePurchaseCustomization: () => ({ isPending: false, mutateAsync: async () => undefined }),
}));
vi.mock("@/components/CharacterSprite", () => ({ default: () => null }));
vi.mock("@/services/seasonService", async (o) => ({ ...(await o<object>()), useSeasonPass: () => ({ data: undefined, isLoading: false }) }));

const { default: Page } = await import("./CharacterStudioPage");

const now = () => screen.getByRole("heading", { level: 2, name: /루키|아이언 챔프/ }).textContent;
const tap = (el: Element) => act(async () => void fireEvent.click(el));
const card = (label: string) => screen.getAllByText(label).find((e) => e.tagName !== "H2")!.closest("div.cursor-pointer")!;

describe("캐릭터 스튜디오 — 고른 것과 서버 것", () => {
  beforeEach(async () => {
    store.mine = undefined;
    store.subs.clear();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <Page />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await put("male_01");
    await tap(screen.getByRole("tab", { name: "복서" }));
  });

  it("고르기 전이면 다른 기기에서 바꾼 것을 따라간다", async () => {
    expect(now()).toBe("루키");
    await put("male_02");
    expect(now()).toBe("아이언 챔프");
  });

  it("바꿔서 저장한 뒤 처음 것을 다시 눌러도 되돌아가지 않는다", async () => {
    await tap(card("아이언 챔프"));
    await tap(screen.getByRole("button", { name: /저장/ }));
    expect(now()).toBe("아이언 챔프");
    await tap(card("루키"));
    expect(now()).toBe("루키");
  });
});

import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { ANIMAL_KINDS, animalDataUrl, animalSvg } from "./affirmAnimals";
import { AFFIRM_THEMES } from "./affirm153";

describe("확언 동물 배경 (2026-12-06 · 직접 그린 그림)", () => {
  it("6종 모두 올바른 SVG · 테마와 짝", () => {
    for (const k of ANIMAL_KINDS) {
      const doc = new DOMParser().parseFromString(animalSvg(k), "image/svg+xml");
      expect(doc.getElementsByTagName("parsererror")).toHaveLength(0);
      expect(doc.documentElement.getAttribute("viewBox")).toBe("0 0 240 210");
      expect(animalDataUrl(k).startsWith("data:image/svg+xml;charset=utf-8,%3Csvg")).toBe(true);
      expect(AFFIRM_THEMES.find((t) => t.key === k)?.animal).toBe(k);
    }
  });
});

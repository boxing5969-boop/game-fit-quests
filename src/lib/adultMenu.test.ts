import { describe, expect, it } from "vitest";
import { FEATURES, visibleFor } from "@/lib/appSearch";
import { adultHidesMenu, kidsHidesMenu } from "@/lib/kids153";
import { buildMenuView, defaultEntries } from "@/lib/menuLayout";

const paths = (v: { adult?: boolean; kids?: boolean }) =>
  buildMenuView(defaultEntries(), { dm: true, ...v } as never).flatMap((e) => ("items" in e ? e.items.map((i) => i.path) : [e.path]));

describe("게임 요소는 153키즈에만 (2026-12-22 대표님)", () => {
  it("성인 전체 메뉴 · 검색에는 캐릭터 · 복싱 게임 · 금고 탈출 · 153 챌린지(왕좌)가 없다", () => {
    expect(paths({ adult: true }).filter(adultHidesMenu)).toEqual([]);
    const seen = FEATURES.filter((e) => visibleFor(e, { staff: false, diet: true, dm: true, adult: true }));
    expect(seen.some((e) => e.action.kind === "route" && adultHidesMenu(e.action.to))).toBe(false);
  });
  it("아이 · 코치진 메뉴에는 그대로 있다", () => {
    for (const p of ["/character-studio", "/minigame", "/kids/vault", "/myboxer/quest"]) {
      expect(kidsHidesMenu(p)).toBe(false);
      expect(paths({ kids: true })).toContain(p);
      expect(paths({})).toContain(p);
    }
  });
  it("훈련에 쓰는 칸은 성인에게 그대로", () => {
    const v = paths({ adult: true });
    for (const p of ["/missions?timer=1", "/missions?timer=combo", "/rank-up", "/handwrap"]) expect(v).toContain(p);
  });
});

import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn() } }));

import { REAL_TECH } from "@/data/realTech";
import { TECH_VIDEO_MS, TV2_CYCLE_MS, tv2TechTurnAt, tvTechVideosFor } from "@/lib/tv2Tech";

const BASE = TV2_CYCLE_MS * 1000;

describe("TV 2번 실전 기술 탭 시계", () => {
  it("공지 1분 → 마이복서153 1분 → 영상 두 편", () => {
    expect(tv2TechTurnAt(BASE, 5, 20)).toMatchObject({ tab: "notice", slot: 0, perTab: 5, ms: 12_000 });
    expect(tv2TechTurnAt(BASE + 59_999, 5, 20)).toMatchObject({ tab: "notice", slot: 4 });
    expect(tv2TechTurnAt(BASE + 60_000, 5, 20)).toMatchObject({ tab: "value", round: 1000, startedAt: BASE + 60_000 });
    expect(tv2TechTurnAt(BASE + 120_000, 5, 20)).toMatchObject({ tab: "tech", index: 0, startedAt: BASE + 120_000 });
    expect(tv2TechTurnAt(BASE + 120_000 + TECH_VIDEO_MS, 5, 20)).toMatchObject({ tab: "tech", index: 1 });
    expect(tv2TechTurnAt(BASE + TV2_CYCLE_MS, 5, 20).tab).toBe("notice");
  });

  it("영상 20편 · 공지 8장이 빠짐없이 돈다", () => {
    const tech = new Set<number>();
    const notice = new Set<number>();
    for (let t = 0; t < TV2_CYCLE_MS * 10; t += 6_000) {
      const turn = tv2TechTurnAt(BASE + t, 8, 20);
      if (turn.tab === "tech") tech.add(turn.index);
      if (turn.tab === "notice") notice.add(turn.index);
    }
    expect(tech.size).toBe(20);
    expect(notice.size).toBe(8);
  });

  it("다음 화면은 시작 시각 + 길이에 딱 이어진다", () => {
    let t = BASE;
    for (let i = 0; i < 40; i += 1) {
      const turn = tv2TechTurnAt(t, 5, 20);
      expect(turn.startedAt).toBe(t);
      t = turn.startedAt + turn.ms;
    }
  });

  it("선릉역점만 · 최근 영상이 맨 앞", () => {
    expect(tvTechVideosFor("153복싱짐 칠금점", REAL_TECH)).toHaveLength(0);
    const list = tvTechVideosFor("153복싱짐 선릉역점", REAL_TECH);
    expect(list).toHaveLength(20);
    expect(list.some((r) => r.full)).toBe(false);
    expect(list[0].uploaded_at >= list[1].uploaded_at).toBe(true);
  });
});

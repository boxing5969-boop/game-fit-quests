import { describe, expect, it } from "vitest";
import { PLUS_ITEMS, cleanPlusAnswers, plusMissing, plusSummaryLines, scorePlus } from "../../supabase/functions/_shared/mindPlus.ts";

const all = (v: number) => Object.fromEntries(PLUS_ITEMS.map((i) => [i.id, v]));

describe("마음 지도(2부)", () => {
  it("48문항 · id 겹침 없음 · 묶음 수", () => {
    expect(PLUS_ITEMS).toHaveLength(48);
    expect(new Set(PLUS_ITEMS.map((i) => i.id)).size).toBe(48);
    expect(PLUS_ITEMS.filter((i) => i.sec === "attach")).toHaveLength(12);
    expect(PLUS_ITEMS.filter((i) => i.sec === "ennea")).toHaveLength(18);
  });
  it("애착 네 유형 — 걱정 · 거리 두 축", () => {
    const set = (anx: number, avo: number) => {
      const a = all(3);
      for (const i of PLUS_ITEMS.filter((x) => x.sec === "attach")) {
        const want = i.key === "anx" ? anx : avo;
        a[i.id] = i.dir === -1 ? 6 - want : want;
      }
      return scorePlus(a).attach.type;
    };
    expect(set(1, 1)).toBe("secure");
    expect(set(5, 1)).toBe("anxious");
    expect(set(1, 5)).toBe("avoidant");
    expect(set(5, 5)).toBe("fearful");
  });
  it("에니어그램 1위 · 옆 날개", () => {
    const a = all(2);
    a.e9a = 5; a.e9b = 5; a.e1a = 4; a.e1b = 4;
    const s = scorePlus(a);
    expect(s.enneaTop).toBe("9");
    expect(s.enneaWing).toBe("1");
  });
  it("답 다듬기 · 빠진 문항 · 요약 4줄", () => {
    const c = cleanPlusAnswers({ ...all(4), zz: 3, a1: 9 });
    expect(c.zz).toBeUndefined();
    expect(plusMissing(c)).toEqual(["a1"]);
    expect(plusSummaryLines(scorePlus(all(4)))).toHaveLength(4);
  });
});

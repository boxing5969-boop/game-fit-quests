import { describe, expect, it } from "vitest";
import { careMessage, normalizeWorldToday } from "./worldGym";

describe("월드 → 지도진 화면", () => {
  it("서버 답을 다듬고 모양이 틀린 줄은 버린다", () => {
    const r = normalizeWorldToday({
      coming: [{ user_id: "a", name: "민수", hour: 20, came: false }, { user_id: "", hour: 9 }, null],
      resting: [{ user_id: "b", name: "영희", real_name: "이영희", days: 9, left: 30, visits: 12 }, { user_id: "c" }],
    });
    expect(r.coming).toEqual([{ userId: "a", name: "민수", hour: 20, came: false }]);
    expect(r.resting).toEqual([{ userId: "b", name: "영희", realName: "이영희", days: 9, left: 30 }]);
    expect(normalizeWorldToday(null)).toEqual({ coming: [], resting: [] });
  });
  it("안부 글에는 쉰 날 수를 적지 않는다", () => {
    const t = careMessage("이영희", "153복싱짐 선릉역점");
    expect(t.startsWith("이영희님, 153복싱짐 선릉역점이에요.")).toBe(true);
    expect(t).not.toMatch(/\d+일/);
  });
});

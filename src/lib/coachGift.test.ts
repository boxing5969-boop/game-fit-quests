import { describe, expect, it } from "vitest";
import { COACH_GIFT_TITLES, TITLE_LABELS } from "@/data/characterCustomizationData";
import {
  COACH_GIFT_DEMO,
  COACH_GIFT_KEYS,
  cleanGiftNote,
  coachGiftErrorText,
  giftableKeys,
  memberGiftState,
  normalizeCoachGiftToday,
} from "@/lib/coachGift";

describe("코치 칭찬 선물", () => {
  it("선물 칭호 키가 서버 목록과 같은 순서 · 같은 키이고 모두 살 수 없다", () => {
    expect(COACH_GIFT_TITLES.map((o) => o.key)).toEqual([...COACH_GIFT_KEYS]);
    for (const o of COACH_GIFT_TITLES) {
      expect(o.giftOnly).toBe(true);
      expect(o.price).toBe(0);
      expect(TITLE_LABELS[o.key]?.text).toContain(o.label);
    }
  });

  it("서버 결과를 화면 모양으로 — 모르는 값은 버린다", () => {
    const t = normalizeCoachGiftToday({
      ok: true,
      branch: "153복싱짐 선릉역점",
      limit: 5,
      left: 9,
      members: [
        { user_id: "u1", name: " 하늘 ", avatar_url: "", gifted: false, owned: ["gift_mvp", 3] },
        { name: "id 없음" },
        null,
      ],
    });
    expect(t.ok).toBe(true);
    expect(t.left).toBe(5);
    expect(t.members).toHaveLength(1);
    expect(t.members[0]).toMatchObject({ userId: "u1", name: "하늘", avatarUrl: null, owned: ["gift_mvp"] });
    expect(normalizeCoachGiftToday({ ok: false, error: "not_staff" }).error).toBe("not_staff");
    expect(normalizeCoachGiftToday(null).ok).toBe(false);
  });

  it("줄 수 있는 선물과 회원 줄 상태", () => {
    expect(giftableKeys({ owned: ["gift_mvp"] })).not.toContain("gift_mvp");
    expect(memberGiftState({ ...COACH_GIFT_DEMO.members[1] }).can).toBe(false);
    expect(memberGiftState({ ...COACH_GIFT_DEMO.members[0] }).can).toBe(true);
    expect(memberGiftState({ ...COACH_GIFT_DEMO.members[0], owned: [...COACH_GIFT_KEYS] }).text).toContain("모두");
  });

  it("오류 글 · 한마디 정리", () => {
    expect(coachGiftErrorText("coach_limit")).toContain("5번");
    expect(coachGiftErrorText("뭔지 모름")).toContain("잠시 뒤");
    expect(cleanGiftNote("  오늘   잽이\n최고였어요  ")).toBe("오늘 잽이 최고였어요");
    expect(cleanGiftNote("가".repeat(60))).toHaveLength(40);
  });
});

import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { FEEDBACK_SHOTS_MAX, FEEDBACK_SHOT_PATH_RE, feedbackShotPath, pickFeedbackShots } from "./feedbackShots";

const img = (name: string) => new File(["x"], name, { type: "image/png" });
const txt = (name: string) => new File(["x"], name, { type: "text/plain" });
const UID = "00000000-0000-4000-8000-000000000001";

describe("오류 신고 사진 (2026-12-05)", () => {
  it("올리는 경로는 DB 트리거 규칙(내 폴더 · 영문 숫자 · jpg)을 지킨다", () => {
    for (let i = 0; i < FEEDBACK_SHOTS_MAX; i++) {
      const p = feedbackShotPath(UID, i, 1_796_465_153_897);
      expect(p.startsWith(`${UID}/`)).toBe(true);
      expect(p).toMatch(FEEDBACK_SHOT_PATH_RE);
    }
    expect(feedbackShotPath(UID, 0, 1) === feedbackShotPath(UID, 1, 1)).toBe(false);
    expect(`${UID}/../x.jpg`).not.toMatch(FEEDBACK_SHOT_PATH_RE);
    expect(`${UID}/한글.jpg`).not.toMatch(FEEDBACK_SHOT_PATH_RE);
  });

  it("3장까지만 붙고 · 넘치거나 사진이 아니면 센다", () => {
    const a = pickFeedbackShots([], [img("1.png"), img("2.png")]);
    expect(a.files).toHaveLength(2);
    const b = pickFeedbackShots(a.files, [img("3.png"), img("4.png"), txt("memo.txt")]);
    expect(b.files).toHaveLength(3);
    expect(b.skipped).toBe(1);
    expect(b.notImage).toBe(1);
    const c = pickFeedbackShots(b.files, [img("5.png")]);
    expect(c.files).toHaveLength(3);
    expect(c.skipped).toBe(1);
  });
});

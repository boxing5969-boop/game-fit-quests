import { describe, expect, it } from "vitest";

import { REAL_TECH } from "@/data/realTech";
import { realTechVideos } from "@/lib/realTech";
import { realTechFeed } from "../../scripts/real-tech-feed";

describe("새 기술 영상 알림이 읽는 목록(/real-tech.json)", () => {
  it("앱 「실전 기술」 칸과 같은 영상 · 같은 순서 · id 는 겹치지 않는다", () => {
    const feed = realTechFeed();
    expect(feed.map((f) => f.id)).toEqual(realTechVideos(REAL_TECH).map((r) => r.id));
    expect(new Set(feed.map((f) => f.id)).size).toBe(feed.length);
    // DB tech_alert_videos 의 길이 제한과 같다
    for (const f of feed) {
      expect(f.id.length).toBeLessThanOrEqual(80);
      expect(f.title.trim().length).toBeGreaterThan(0);
      expect(f.title.length).toBeLessThanOrEqual(120);
    }
  });
});

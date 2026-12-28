import { describe, expect, it } from "vitest";
import { realTechBook, realTechExtras, realTechVideos, type RealTechRow } from "@/lib/realTech";
import { arrangeShelves, EMPTY_LAYOUT, missionKey } from "@/lib/shelfLayout";

const row = (n: number, at: string, more: Partial<RealTechRow> = {}): RealTechRow => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  kind: "video", slug: `t${n}`, title: `기술 ${n}`, opponent: null, badge: "국가대표 선발전", steps: ["하나", "둘"],
  practice_title: "이렇게 연습해요", practice: ["천천히", "빠르게"], video_url: `https://x/${n}.mp4`, poster_url: null, page_url: null, uploaded_at: at, ...more,
});
const ROWS = [
  row(1, "2026-12-23T01:00:00+00:00"),
  row(3, "2026-12-24T01:00:00+00:00", { opponent: "IBO 세계챔피언 김지훈" }),
  row(2, "2026-12-23T05:00:00+00:00"),
  row(9, "2026-12-24T02:00:00+00:00", { kind: "book", video_url: "https://x/book.pdf" }),
];

describe("실전 기술", () => {
  it("최근에 올린 영상이 맨 위 · PDF 는 목록에 섞이지 않는다", () => {
    expect(realTechVideos(ROWS).map((r) => r.slug)).toEqual(["t3", "t2", "t1"]);
    expect(realTechBook(ROWS)?.video_url).toBe("https://x/book.pdf");
    expect(realTechBook([])).toBeNull();
  });
  it("영상으로 배우기 「실전 기술」 칸 — 레벨 1 회원에게도 최근 순서 그대로", () => {
    const xs = realTechExtras(ROWS);
    expect(xs[0].badge).toBe("vs IBO 세계챔피언 김지훈");
    expect(xs[1].badge).toBe("국가대표 선발전");
    const a = arrangeShelves([], xs.map((x) => ({ ...x, extra: true })), EMPTY_LAYOUT, { audience: "member", myLevel: 1 });
    const real = a.find((s) => s.id === "real")!;
    expect(real.tiles.map((t) => t.key)).toEqual(xs.map((x) => missionKey(x.id)));
    expect(real.upper).toEqual([]);
  });
});

describe("실전 기술 목록(data/realTech)", () => {
  it("영상 20편 이상 · id 와 slug 가 겹치지 않고 · 앱 화면 규칙에 맞다", async () => {
    const { REAL_TECH } = await import("@/data/realTech");
    const vs = realTechVideos(REAL_TECH);
    expect(vs.length).toBeGreaterThanOrEqual(20);
    expect(new Set(REAL_TECH.map((r) => r.id)).size).toBe(REAL_TECH.length);
    expect(new Set(REAL_TECH.map((r) => r.slug)).size).toBe(REAL_TECH.length);
    for (const r of vs) {
      expect(r.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
      expect(r.steps?.length).toBeGreaterThanOrEqual(2);
      expect([r.title, ...(r.steps ?? []), ...(r.practice ?? [])].join(" ")).not.toMatch(/[—–]|도장/);
    }
    expect(realTechBook(REAL_TECH)?.video_url).toMatch(/\.pdf$/);
  });
  it("스파링 풀영상 — 가로 칸으로 열고 맨 위에 온다 · 기술 편은 세로 칸 그대로", async () => {
    const { REAL_TECH } = await import("@/data/realTech");
    const xs = realTechExtras(REAL_TECH);
    const full = realTechVideos(REAL_TECH).filter((r) => r.full).map((r) => r.id);
    expect(full.length).toBeGreaterThanOrEqual(2);
    expect(xs.slice(0, full.length).map((x) => x.id)).toEqual(full);
    for (const x of xs) expect(x.aspect! > 1).toBe(full.includes(x.id));
  });
});

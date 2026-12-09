import { describe, expect, it } from "vitest";
import { IN_CHUNK, MAX_PARALLEL, chunk, inChunks, withDbSlot } from "./supabasePaging";

// 2026-12-09 DB 느려짐 대책 (문서 85): 조각 요청은 앱 전체에서 동시에 MAX_PARALLEL 개까지만.

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

function ids(n: number): string[] {
  return Array.from({ length: n }, (_, i) => `u${i}`);
}

describe("inChunks", () => {
  it("조각 순서대로 결과를 합친다", async () => {
    const out = await inChunks(ids(IN_CHUNK * 2 + 5), async (part) => ({ data: part, error: null }));
    expect(out).toEqual(ids(IN_CHUNK * 2 + 5));
  });

  it("빈 목록이면 요청하지 않는다", async () => {
    let calls = 0;
    const out = await inChunks([], async () => {
      calls++;
      return { data: [], error: null };
    });
    expect(out).toEqual([]);
    expect(calls).toBe(0);
  });

  it("한 조각이라도 실패하면 throw", async () => {
    await expect(
      inChunks(ids(IN_CHUNK * 3), async (part) =>
        part[0] === `u${IN_CHUNK}` ? { data: null, error: { message: "boom" } } : { data: part, error: null },
      ),
    ).rejects.toThrow("boom");
  });

  it("여러 inChunks 를 한꺼번에 불러도 동시에 나가는 요청은 MAX_PARALLEL 개를 넘지 않는다", async () => {
    let inFlight = 0;
    let peak = 0;
    const run = async (part: string[]) => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await tick();
      await tick();
      inFlight--;
      return { data: part, error: null };
    };
    // 회원관리 화면처럼 3,599명 × 5종을 한꺼번에
    const all = ids(3599);
    const results = await Promise.all([1, 2, 3, 4, 5].map(() => inChunks(all, run)));
    expect(peak).toBeLessThanOrEqual(MAX_PARALLEL);
    expect(peak).toBe(MAX_PARALLEL);
    for (const r of results) expect(r).toHaveLength(3599);
    expect(chunk(all).length).toBe(24);
  });

  it("실패한 요청도 자리를 돌려준다(다음 요청이 멈추지 않는다)", async () => {
    await expect(withDbSlot(() => Promise.reject(new Error("x")))).rejects.toThrow("x");
    const out = await Promise.all(Array.from({ length: MAX_PARALLEL * 3 }, (_, i) => withDbSlot(async () => i)));
    expect(out).toHaveLength(MAX_PARALLEL * 3);
  });
});

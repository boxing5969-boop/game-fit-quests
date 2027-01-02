import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Answer = { data: unknown; error: unknown };
/** 읽기마다 하나씩 — 시험이 원하는 때에 답한다 */
const reads: Array<(a: Answer) => void> = [];
const chain = (end: () => unknown): unknown => new Proxy({}, { get: (_t, k) => (k === "then" ? undefined : k === "limit" || k === "single" ? end : () => chain(end)) });
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => chain(() => new Promise<Answer>((done) => reads.push(done))),
      insert: () => chain(() => Promise.resolve({ data: { id: "new", status: "active", started_at: new Date().toISOString() }, error: null })),
    }),
  },
}));
const { useActivitySession } = await import("./useActivitySession");
const running = (id: string, minAgo = 5) => ({ id, status: "active", started_at: new Date(Date.now() - minAgo * 60_000).toISOString() });
const answer = (i: number, a: Partial<Answer>) => act(async () => reads[i]({ data: null, error: null, ...a }));

beforeEach(() => void (reads.length = 0));
afterEach(() => vi.useRealTimers());

describe("오늘 운동 시작/끝", () => {
  it("연달아 시작해도 같은 요청을 기다리고 다음에는 그 운동을 이어 간다", async () => {
    const { result } = renderHook(() => useActivitySession("a", "선릉"));
    await answer(0, { data: [] });
    await act(async () => {
      const one = result.current.startChallenge();
      expect(result.current.startChallenge()).toBe(one);
      await one;
    });
    expect(await result.current.startChallenge()).toBe(result.current.activeSession);
  });

  it("화면을 닫으면 재시도와 분 시계를 정리한다", async () => {
    vi.useFakeTimers();
    const { result, unmount } = renderHook(() => useActivitySession("a", "선릉"));
    await answer(0, { data: [running("s1")] });
    act(() => void result.current.refreshSession());
    await answer(1, { error: { message: "offline" } });
    unmount();
    await act(() => vi.advanceTimersByTimeAsync(3100));
    expect(reads).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("누르기 전에 떠난 읽기의 빈 답이 늦게 와도 방금 시작한 운동을 지우지 않는다", async () => {
    const { result } = renderHook(() => useActivitySession("a", "선릉"));
    await act(async () => void (await result.current.startChallenge()));
    await answer(0, { data: [] });
    expect(result.current.activeSession?.id).toBe("new");
  });

  it("못 읽은 것은 「운동 안 함」이 아니다 — 보던 것을 두고 조금 뒤 한 번 더", async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useActivitySession("a", "선릉"));
    await answer(0, { data: [running("s1")] });
    expect(result.current.isActive).toBe(true);
    act(() => void result.current.refreshSession());
    await answer(1, { error: { message: "503" } });
    expect(result.current.activeSession?.id).toBe("s1");
    await act(() => vi.advanceTimersByTimeAsync(3_100));
    expect(reads).toHaveLength(3);
    await answer(2, { error: { message: "503" } });
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(reads).toHaveLength(3); // 한 번만 더
  });

  it("다른 사람으로 바뀌면 앞사람의 답은 버린다", async () => {
    const { result, rerender } = renderHook(({ id }) => useActivitySession(id, "선릉"), { initialProps: { id: "a" } });
    rerender({ id: "b" });
    await answer(1, { data: [] });
    await answer(0, { data: [running("앞사람")] });
    expect(result.current.activeSession).toBeNull();
  });

  it("운동 중에는 1초마다가 아니라 분이 바뀔 때만 다시 그린다", async () => {
    vi.useFakeTimers();
    let draws = 0;
    const { result } = renderHook(() => {
      draws++;
      return useActivitySession("a", "선릉");
    });
    await answer(0, { data: [running("s1", 0)] });
    expect(result.current.isActive).toBe(true);
    const at = draws;
    for (let sec = 0; sec < 180; sec++) await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(draws - at).toBeGreaterThanOrEqual(3);
    expect(draws - at).toBeLessThanOrEqual(6);
  });
});

import { describe, expect, it, vi } from "vitest";
import { RETRY_MS, createUserDataGate, keepIfSame } from "./userDataGate";

function deferred() {
  let resolve!: (v: boolean) => void;
  const promise = new Promise<boolean>((r) => (resolve = r));
  return { promise, resolve };
}

describe("createUserDataGate — 로그인한 사람 정보 한 번만 받기 (문서 85)", () => {
  it("같은 사람을 동시에 두 번 부르면 한 번만 받는다(앱 시작 때 로그인 알림 + 세션 확인)", async () => {
    const d = deferred();
    const fetcher = vi.fn(() => d.promise);
    const gate = createUserDataGate(fetcher, 60_000);
    const a = gate.load("u1");
    const b = gate.load("u1");
    d.resolve(true);
    await Promise.all([a, b]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("방금 받았으면 건너뛰고, 시간이 지나면 다시 받는다", async () => {
    let t = 1_000;
    const fetcher = vi.fn(async () => true);
    const gate = createUserDataGate(fetcher, 60_000, () => t);
    await gate.load("u1");
    t += 30_000;
    await gate.load("u1"); // 앱으로 돌아옴(30초 뒤) — 건너뜀
    expect(fetcher).toHaveBeenCalledTimes(1);
    t += 31_000;
    await gate.load("u1"); // 61초 뒤 — 다시 받음
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("force 면 방금 받았어도 다시 받는다(내 정보 고친 뒤 새로 읽기)", async () => {
    const fetcher = vi.fn(async () => true);
    const gate = createUserDataGate(fetcher, 60_000);
    await gate.load("u1");
    await gate.load("u1", { force: true });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("받는 중에 force 로 새로 받으면, 늦게 온 앞 요청의 답은 버린다", async () => {
    const d1 = deferred();
    const d2 = deferred();
    const seen: Array<() => boolean> = [];
    const fetcher = vi.fn((_uid: string, isCurrent: () => boolean) => {
      seen.push(isCurrent);
      return seen.length === 1 ? d1.promise : d2.promise;
    });
    const gate = createUserDataGate(fetcher, 60_000);
    const first = gate.load("u1");
    const second = gate.load("u1", { force: true });
    expect(fetcher).toHaveBeenCalledTimes(2);
    d2.resolve(true);
    await second;
    d1.resolve(true);
    await first;
    expect(seen[0]()).toBe(false); // 앞 요청 — 화면에 넣지 않는다
    expect(seen[1]()).toBe(true);
  });

  it("다른 사람이면 바로 받고, 앞 사람의 늦은 답은 버린다", async () => {
    const seen: Array<() => boolean> = [];
    const fetcher = vi.fn(async (_uid: string, isCurrent: () => boolean) => {
      seen.push(isCurrent);
      return true;
    });
    const gate = createUserDataGate(fetcher, 60_000);
    await gate.load("u1");
    await gate.load("u2");
    expect(fetcher).toHaveBeenNthCalledWith(2, "u2", expect.any(Function));
    expect(seen[0]()).toBe(false);
    expect(seen[1]()).toBe(true);
  });

  it("못 받았으면(실패) 다음에 다시 받는다", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(false).mockRejectedValueOnce(new Error("net")).mockResolvedValue(true);
    const gate = createUserDataGate(fetcher, 60_000);
    await gate.load("u1");
    await gate.load("u1");
    await gate.load("u1");
    await gate.load("u1");
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("못 받았으면 스스로 몇 번 더(4분쯤까지) — 그사이 로그아웃했거나 받았으면 그만", async () => {
    vi.useFakeTimers();
    try {
      const bad = vi.fn(async () => false);
      const gate = createUserDataGate(bad, 60_000);
      await gate.load("u1");
      await vi.advanceTimersByTimeAsync(RETRY_MS[0] + 10);
      expect(bad).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(600_000);
      expect(bad).toHaveBeenCalledTimes(1 + RETRY_MS.length);

      const once = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
      await createUserDataGate(once, 60_000).load("u1");
      await vi.advanceTimersByTimeAsync(600_000);
      expect(once).toHaveBeenCalledTimes(2);

      const out = createUserDataGate(bad, 60_000);
      bad.mockClear();
      await out.load("u1");
      out.reset();
      await vi.advanceTimersByTimeAsync(600_000);
      expect(bad).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("knows · reset — 로그아웃하면 잊고, 받는 중인 답도 버린다", async () => {
    const d = deferred();
    let isCur: (() => boolean) | null = null;
    const gate = createUserDataGate((_u, c) => {
      isCur = c;
      return d.promise;
    }, 60_000);
    expect(gate.knows("u1")).toBe(false);
    const p = gate.load("u1");
    expect(gate.knows("u1")).toBe(true);
    expect(gate.knows("u2")).toBe(false);
    gate.reset();
    d.resolve(true);
    await p;
    expect(isCur!()).toBe(false);
    expect(gate.knows("u1")).toBe(false);
  });
});

describe("keepIfSame — 같은 값이면 앞 객체 그대로", () => {
  it("내용이 같으면 앞 객체", () => {
    const a = { id: "u1", n: 1 };
    expect(keepIfSame(a, { id: "u1", n: 1 })).toBe(a);
  });
  it("내용이 다르면 새 객체", () => {
    const b = { id: "u1", n: 2 };
    expect(keepIfSame({ id: "u1", n: 1 }, b)).toBe(b);
  });
  it("null 이 끼면 새 값", () => {
    expect(keepIfSame<{ id: number } | null>(null, { id: 1 })).toEqual({ id: 1 });
    expect(keepIfSame<{ id: number } | null>({ id: 1 }, null)).toBeNull();
  });
});

import { describe, expect, it, vi } from "vitest";
import { appCssReady, canPrefetch, hasStoredSession, startsAtHome, whenIdle } from "./firstLoad";

describe("첫 진입 빠르게", () => {
  it("홈으로 가는 주소에서만 홈 파일을 먼저 받는다", () => {
    expect(["/", "/home", "/myboxer"].every(startsAtHome)).toBe(true);
    expect(["/signup", "/tv/sunreung/1", "/face-kiosk", "/myboxer/quest"].some(startsAtHome)).toBe(false);
  });
  it("저장 공간을 못 읽으면 로그인 기록이 없는 것으로 본다", () => {
    expect(hasStoredSession({ getItem: () => { throw new Error("막힘"); } })).toBe(false);
    expect(hasStoredSession({ getItem: () => null })).toBe(false);
  });
  it("데이터 아끼기 · 2G 면 미리 받지 않는다", () => {
    const nav = (connection?: object) => ({ connection }) as unknown as Navigator;
    expect(canPrefetch(nav())).toBe(true);
    expect(canPrefetch(nav({ effectiveType: "4g" }))).toBe(true);
    expect(canPrefetch(nav({ saveData: true }))).toBe(false);
    expect(canPrefetch(nav({ effectiveType: "slow-2g" }))).toBe(false);
  });
  it("화면을 떠나면 미리 받기를 그만둔다", () => {
    vi.useFakeTimers();
    const run = vi.fn();
    whenIdle(run, 1000)();
    vi.advanceTimersByTime(5000);
    expect(run).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});

describe("appCssReady — 앱 CSS 를 받은 뒤 그리기", () => {
  it("CSS 줄이 없으면 바로", async () => {
    document.head.innerHTML = "";
    await expect(appCssReady(document, 50)).resolves.toBeUndefined();
  });
  it("받는 중이면 load 를 기다리고 media 를 all 로", async () => {
    document.head.innerHTML = '<link rel="stylesheet" media="print" data-app-css href="/x.css">';
    const link = document.querySelector("link")!;
    let done = false;
    const p = appCssReady(document, 5000).then(() => { done = true; });
    await Promise.resolve();
    expect(done).toBe(false);
    link.dispatchEvent(new Event("load"));
    await p;
    expect(link.media).toBe("all");
  });
  it("오래 걸리면 기다림을 끝낸다", async () => {
    document.head.innerHTML = '<link rel="stylesheet" media="print" data-app-css href="/x.css">';
    await appCssReady(document, 30);
    expect(document.querySelector("link")!.media).toBe("all");
  });
});

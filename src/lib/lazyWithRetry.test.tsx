import { Component, Suspense, type ReactNode } from "react";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { firstPageOf, loginPageOf, BranchManagerHome, HomePage, LoginPage, MissionsPage } from "./firstPage";
import { lazyOptional, lazyWithRetry } from "./lazyWithRetry";

const Page = () => <p>훈련 화면</p>;
const seen = vi.fn();
const Logo = () => {
  seen();
  return <p>로고</p>;
};
const show = (C: ReturnType<typeof lazyWithRetry<typeof Page>>) =>
  render(
    <Suspense fallback={<Logo />}>
      <C />
    </Suspense>,
  );

describe("lazyWithRetry — 미리 받아 둔 화면은 로고 없이 바로", () => {
  it("미리 받아 두면 기다리는 화면을 한 번도 그리지 않는다", async () => {
    seen.mockClear();
    const factory = vi.fn(async () => ({ default: Page }));
    const C = lazyWithRetry(factory);
    await C.preload();
    show(C);
    expect(screen.getByText("훈련 화면")).toBeTruthy();
    expect(seen).not.toHaveBeenCalled();
    expect(factory).toHaveBeenCalledTimes(1);
  });
  it("안 받아 두었으면 예전처럼 기다렸다가 그린다", async () => {
    seen.mockClear();
    show(lazyWithRetry(async () => ({ default: Page })));
    expect(seen).toHaveBeenCalled();
    expect(await screen.findByText("훈련 화면")).toBeTruthy();
  });
  it("미리 받기에 실패해도 오류를 내지 않고, 열 때 다시 받는다", async () => {
    let n = 0;
    const C = lazyWithRetry(async () => {
      if (n++ === 0) throw new Error("Failed to fetch dynamically imported module: /assets/x.js");
      return { default: Page };
    });
    await expect(C.preload()).resolves.toBeUndefined();
    show(C);
    expect(await screen.findByText("훈련 화면")).toBeTruthy();
  });
});

const gone = (file = "x") => new Error(`Failed to fetch dynamically imported module: ${window.location.origin}/assets/${file}.js`);

describe("화면 파일을 못 받았을 때", () => {
  const reload = vi.fn();
  const online = (yes: boolean) => vi.spyOn(navigator, "onLine", "get").mockReturnValue(yes);
  const loc = window.location;
  beforeEach(() => {
    vi.useFakeTimers();
    reload.mockClear();
    sessionStorage.clear();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("x", { status: 404 })));
    Object.defineProperty(window, "location", { configurable: true, value: { origin: loc.origin, href: loc.href, reload } });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    Object.defineProperty(window, "location", { configurable: true, value: loc });
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const run = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  /** 오류가 나면 글로 보여 주는 칸 */
  class Edge extends Component<{ children: ReactNode }, { bad: boolean }> {
    state = { bad: false };
    static getDerivedStateFromError = () => ({ bad: true });
    render() {
      return this.state.bad ? <p>오류 화면</p> : this.props.children;
    }
  }
  const open = (C: ReturnType<typeof lazyWithRetry<typeof Page>> | ReturnType<typeof lazyOptional<typeof Page>>) =>
    render(
      <Edge>
        <p>홈</p>
        <Suspense fallback={null}>
          <C />
        </Suspense>
      </Edge>,
    );

  it("세 번 받아 보고 안 되면 새로고침 — 같은 파일이 또 안 되면 끝없이 돌지 않고 오류 화면", async () => {
    const bad = () => lazyWithRetry<typeof Page>(async () => Promise.reject(gone()));
    open(bad());
    await run(3_000);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("오류 화면")).toBeNull();
    // 새로 연 화면 — 다른 파일은 잘 받아도 이 파일은 또 안 된다
    open(lazyWithRetry(async () => ({ default: Page })));
    open(bad());
    await run(3_000);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.getByText("오류 화면")).toBeTruthy();
    // 새로 배포돼 파일 이름이 다르면 다시 한 번 해 본다
    open(lazyWithRetry<typeof Page>(async () => Promise.reject(gone("y"))));
    await run(3_000);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("인터넷이 끊겨 있으면 새로고침하지 않고, 이어지면 그때 받는다", async () => {
    let ok = false;
    const net = online(false);
    open(lazyWithRetry(async () => (ok ? { default: Page } : Promise.reject(gone()))));
    await run(60_000);
    expect(reload).not.toHaveBeenCalled();
    expect(screen.queryByText("오류 화면")).toBeNull();
    ok = true;
    net.mockReturnValue(true);
    window.dispatchEvent(new Event("online"));
    await run(10);
    expect(screen.getByText("훈련 화면")).toBeTruthy();
  });

  it("없어도 되는 조각은 끝내 못 받아도 화면을 새로 열지도, 오류를 띄우지도 않는다", async () => {
    const tries = vi.fn(async () => Promise.reject(gone()) as Promise<{ default: typeof Page }>);
    open(lazyOptional(tries));
    await run(10_000);
    expect(tries).toHaveBeenCalledTimes(4);
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByText("홈")).toBeTruthy();
    expect(screen.queryByText("오류 화면")).toBeNull();
  });
});

describe("켜자마자 그릴 화면", () => {
  it("로그인 안 한 사람은 로그인 화면 — 그 밖의 공개 화면은 기다리지 않는다", () => {
    for (const p of ["/", "/auth/callback", "/oauth/callback", "/login/callback", "/auth/v1/callback"]) expect(loginPageOf(p)).toBe(LoginPage);
    for (const p of ["/tv/sunreung/1", "/signup", "/guardian/join", "/naver"]) expect(loginPageOf(p)).toBeNull();
  });
  it("앱 아이콘(「/」)은 회원이면 홈 · 코치진이면 관리 화면", () => {
    expect(firstPageOf("/", "member")).toBe(HomePage);
    expect(firstPageOf("/", null)).toBe(HomePage);
    expect(firstPageOf("/", "coach")).toBe(BranchManagerHome);
    expect(firstPageOf("/home", "coach")).toBe(HomePage);
  });
  it("끝에 / 가 붙어도 같고, 모르는 주소는 기다리지 않는다", () => {
    expect(firstPageOf("/missions/", "member")).toBe(MissionsPage);
    expect(firstPageOf("/tv/sunreung/1", null)).toBeNull();
    expect(firstPageOf("/signup", null)).toBeNull();
  });
});

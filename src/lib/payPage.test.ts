import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ios = vi.hoisted(() => ({ on: false, open: vi.fn(async (_url: string, _close?: () => void) => undefined) }));
vi.mock("@/lib/iosApp", () => ({ isIosApp: () => ios.on, loadIosAppNative: async () => ({ openInAppBrowser: ios.open }) }));

import { STUCK_MS, billBody, openPayPage, releasePayPage, warmPayPage } from "./payPage";

const URL1 = "https://bill.payssam.kr/abc";
const loc = { href: "", replace: vi.fn(), reload: vi.fn() };
const show = (persisted: boolean) => window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted }));

describe("결제 페이지 열기 — 떠나는 동안 단추를 그대로 둔다", () => {
  const real = window.location;
  beforeEach(() => {
    vi.useFakeTimers();
    ios.on = false;
    ios.open.mockClear();
    loc.href = "";
    loc.replace.mockClear();
    loc.reload.mockClear();
    Object.defineProperty(window, "location", { configurable: true, value: loc });
  });
  afterEach(() => {
    Object.defineProperty(window, "location", { configurable: true, value: real });
    vi.useRealTimers();
  });

  it("주소를 바꾼 뒤에도 바로 풀지 않고, 뒤로 돌아오면 한 번만 푼다", async () => {
    const release = vi.fn();
    await openPayPage(URL1, release);
    expect(loc.href).toBe(URL1);
    show(false); // 처음 열릴 때의 pageshow 는 상관없다
    vi.advanceTimersByTime(STUCK_MS - 1);
    expect(release).not.toHaveBeenCalled();
    show(true);
    show(true);
    vi.advanceTimersByTime(STUCK_MS * 2);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("결제 페이지가 끝내 안 열리면 단추를 풀어 다시 누를 수 있게 한다", async () => {
    const release = vi.fn();
    await openPayPage(URL1, release);
    vi.advanceTimersByTime(STUCK_MS);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("떠나는 중에 뒤로가기 · 닫기를 누르면 바로 푼다 — 떠나는 중이 아니면 아무 일도 없다", async () => {
    const release = vi.fn();
    expect(releasePayPage()).toBe(false);
    await openPayPage(URL1, release);
    expect(releasePayPage()).toBe(true);
    expect(releasePayPage()).toBe(false);
    vi.advanceTimersByTime(STUCK_MS);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("가입 화면은 뒤로 가도 가입 폼으로 돌아오지 않게 바꿔치기한다", async () => {
    await openPayPage(URL1, vi.fn(), { replace: true });
    expect(loc.replace).toHaveBeenCalledWith(URL1);
    expect(loc.href).toBe("");
  });

  it("아이폰 앱은 앱 안 사파리 창으로 — 닫으면 다시 읽고, 가입 화면이면 첫 화면으로", async () => {
    ios.on = true;
    const release = vi.fn();
    await openPayPage(URL1, release);
    expect(ios.open).toHaveBeenCalledWith(URL1, expect.any(Function));
    expect(release).toHaveBeenCalledTimes(1);
    ios.open.mock.calls[0][1]!();
    expect(loc.reload).toHaveBeenCalledTimes(1);
    await openPayPage(URL1, release, { replace: true });
    ios.open.mock.calls[1][1]!();
    expect(loc.replace).toHaveBeenCalledWith("/");
  });

  it("수강권은 장바구니 길, 1일권 · PT · 용품은 상품 하나로 보낸다", () => {
    expect(billBody("membership", "p1")).toEqual({ cart: { membership_product_id: "p1" } });
    expect(billBody("daypass", "p1")).toEqual({ product_id: "p1" });
    expect(billBody(undefined, "p1")).toEqual({ product_id: "p1" });
  });

  it("미리 연결은 한 번만 붙인다", () => {
    warmPayPage();
    warmPayPage();
    expect(document.querySelectorAll('link[rel="preconnect"][href="https://bill.payssam.kr"]')).toHaveLength(1);
  });
});

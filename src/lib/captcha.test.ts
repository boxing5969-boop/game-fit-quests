import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CaptchaSlot, TURNSTILE_SITE_KEY, __resetTurnstileLoaderForTest, captchaSiteKey, loadTurnstile } from "./captcha";
import { CAPTCHA_FAIL_TEXT, isCaptchaError, translateAuthError } from "./errorMessages";

describe("사람 확인 토큰 칸 (CaptchaSlot · 문서 90)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("토큰은 한 번만 — 꺼내면 다음 토큰을 새로 받게 한다", async () => {
    const reset = vi.fn();
    const slot = new CaptchaSlot(reset);
    slot.put("tok-1");
    expect(slot.ready).toBe(true);
    await expect(slot.take(1000)).resolves.toBe("tok-1");
    expect(reset).toHaveBeenCalledTimes(1);
    expect(slot.ready).toBe(false);
    // 다음 토큰이 오기 전에 꺼내면 기다렸다가 받는다
    const p = slot.take(1000);
    slot.put("tok-2");
    await expect(p).resolves.toBe("tok-2");
    expect(reset).toHaveBeenCalledTimes(2);
  });

  it("두 번 연달아 눌러도 같은 토큰을 두 번 주지 않는다", async () => {
    const slot = new CaptchaSlot();
    const a = slot.take(1000);
    const b = slot.take(1000);
    slot.put("x");
    await expect(a).resolves.toBe("x");
    slot.put("y");
    await expect(b).resolves.toBe("y");
  });

  it("체크 칸이 뜨면 기다리는 쪽을 더 오래 기다리게 한다", async () => {
    const slot = new CaptchaSlot();
    const p = slot.take(1000);
    vi.advanceTimersByTime(900);
    slot.extendWaits(60_000);
    vi.advanceTimersByTime(30_000);
    slot.put("tapped");
    await expect(p).resolves.toBe("tapped");
    const q = slot.take(1000);
    slot.extendWaits(5000);
    vi.advanceTimersByTime(5001);
    await expect(q).resolves.toBeUndefined();
    // 체크 칸이 이미 떠 있을 때 누르면 처음부터 오래 기다린다
    slot.setInteractive(true);
    const r = slot.take(1000);
    vi.advanceTimersByTime(30_000);
    slot.put("late-tap");
    await expect(r).resolves.toBe("late-tap");
    slot.setInteractive(false);
    const t = slot.take(1000);
    vi.advanceTimersByTime(1001);
    await expect(t).resolves.toBeUndefined();
  });

  it("못 받으면 시간이 지나 undefined · 끝난 토큰은 버린다 · 닫으면 기다리던 쪽도 undefined", async () => {
    const slot = new CaptchaSlot();
    const p = slot.take(500);
    vi.advanceTimersByTime(501);
    await expect(p).resolves.toBeUndefined();
    slot.put("old");
    slot.clear();
    expect(slot.ready).toBe(false);
    const q = slot.take(10_000);
    slot.close();
    await expect(q).resolves.toBeUndefined();
    slot.put("late");
    await expect(slot.take(10)).resolves.toBeUndefined();
  });
});

describe("Turnstile 스크립트 받기", () => {
  beforeEach(() => {
    __resetTurnstileLoaderForTest();
    delete window.turnstile;
    document.head.querySelectorAll('script[src*="challenges.cloudflare.com"]').forEach((el) => el.remove());
  });

  it("한 번만 넣고 같은 약속을 돌려준다 · 받으면 window.turnstile", async () => {
    const p1 = loadTurnstile(5000);
    const p2 = loadTurnstile(5000);
    expect(p1).toBe(p2);
    const tags = document.head.querySelectorAll('script[src*="challenges.cloudflare.com/turnstile/v0/api.js"]');
    expect(tags.length).toBe(1);
    expect((tags[0] as HTMLScriptElement).src).toContain("render=explicit");
    const api = { render: vi.fn(), reset: vi.fn(), remove: vi.fn() };
    window.turnstile = api;
    tags[0].dispatchEvent(new Event("load"));
    await expect(p1).resolves.toBe(api);
    await expect(loadTurnstile()).resolves.toBe(api);
  });

  it("못 받으면 null 이고 다음에 다시 받아 본다", async () => {
    const p = loadTurnstile(5000);
    const tag = document.head.querySelector('script[src*="challenges.cloudflare.com"]') as HTMLScriptElement;
    tag.dispatchEvent(new Event("error"));
    await expect(p).resolves.toBeNull();
    expect(document.head.querySelector('script[src*="challenges.cloudflare.com"]')).toBeNull();
    const again = loadTurnstile(5000);
    expect(again).not.toBe(p);
    expect(document.head.querySelectorAll('script[src*="challenges.cloudflare.com"]').length).toBe(1);
  });
});

describe("켜기 전 상태 · 오류 글", () => {
  it("사이트 키를 넣기 전에는 꺼져 있다(로그인은 지금과 같다)", () => {
    expect(TURNSTILE_SITE_KEY).toBe("");
    expect(captchaSiteKey()).toBe("");
  });

  it("Supabase 사람 확인 오류는 비밀번호 틀림과 다른 글", () => {
    const raw = "captcha protection: request disallowed (no captcha_token found)";
    expect(translateAuthError(new Error(raw))).toBe(CAPTCHA_FAIL_TEXT);
    expect(isCaptchaError(new Error(raw))).toBe(true);
    expect(isCaptchaError(new Error(CAPTCHA_FAIL_TEXT))).toBe(true);
    expect(isCaptchaError(new Error("Invalid login credentials"))).toBe(false);
    expect(translateAuthError(new Error("Invalid login credentials"))).toBe("아이디 또는 비밀번호가 올바르지 않습니다.");
  });
});

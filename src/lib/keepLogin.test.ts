import { afterEach, describe, expect, it, vi } from "vitest";
import { keepLogin, takeHeld } from "./keepLogin";

const answer = (status: number) => keepLogin(async () => new Response('{"code":"over_request_rate_limit"}', { status }));
const REFRESH = "https://x.supabase.co/auth/v1/token?grant_type=refresh_token";

describe("붐빌 때 로그아웃되지 않게", () => {
  it("로그인 표 새로 받기의 429 만 503 으로 — 비밀번호 로그인 · 다른 답은 그대로", async () => {
    const r = await answer(429)(REFRESH);
    expect([r.status, await r.json()]).toEqual([503, { code: "over_request_rate_limit" }]);
    expect((await answer(429)("https://x.supabase.co/auth/v1/token?grant_type=password")).status).toBe(429);
    expect((await answer(429)("https://x.supabase.co/rest/v1/profiles")).status).toBe(429);
    expect((await answer(400)(REFRESH)).status).toBe(400);
    expect((await answer(200)(REFRESH)).status).toBe(200);
  });

  it("supabase-js 는 503 이면 로그인을 지우지 않는다(429 면 지운다)", async () => {
    const { createClient } = await import("@supabase/supabase-js");
    const left = async (guard: boolean) => {
      const store = new Map<string, string>([["k", JSON.stringify({ access_token: "a.b.c", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: 1, user: { id: "u1" } })]]);
      const base = async () => new Response('{"code":"over_request_rate_limit","message":"x"}', { status: 429, headers: { "Content-Type": "application/json" } });
      const db = createClient("https://x.supabase.co", "k", {
        auth: { storageKey: "k", autoRefreshToken: true, storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v), removeItem: (k) => void store.delete(k) } },
        global: { fetch: guard ? keepLogin(base) : base },
      });
      await Promise.race([db.auth.getSession(), new Promise((r) => setTimeout(r, 1500))]);
      void db.auth.stopAutoRefresh();
      return store.has("k");
    };
    expect(await left(false)).toBe(false);
    expect(await left(true)).toBe(true);
  });
});

describe("로그인해 둔 기기는 비로그인 키로 묻지 않는다", () => {
  const LEVELS = "https://x.supabase.co/rest/v1/levels?select=*";
  const login = () => localStorage.setItem("sb-x-auth-token", JSON.stringify({ refresh_token: "r", user: { id: "a" } }));
  const setup = () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://x.supabase.co");
    // 회원에게만 주는 표를 비로그인 키로 물으면 오류가 아니라 빈 목록이 온다
    const base = vi.fn(async () => new Response("[]"));
    const f = keepLogin(base, "anon");
    return { base, ask: (key: string, url = LEVELS) => f(url, { headers: { Authorization: `Bearer ${key}` } }) };
  };
  afterEach(() => {
    vi.unstubAllEnvs();
    localStorage.clear();
    window.history.replaceState(null, "", "/");
    takeHeld();
  });

  it("새 로그인 표를 못 받는 동안의 요청은 보내지 않고 실패로 — 빈 목록을 답으로 기억하지 않게", async () => {
    const { base, ask } = setup();
    login();
    expect((await ask("anon")).status).toBe(401);
    expect(base).not.toHaveBeenCalled();
    expect([takeHeld(), takeHeld()]).toEqual([true, false]);
    expect((await ask("member.jwt")).status).toBe(200);
    expect(takeHeld()).toBe(false);
  });

  it("로그인 안 한 사람 · 로그인 요청 · TV 는 그대로", async () => {
    const { base, ask } = setup();
    await ask("anon");
    login();
    await ask("anon", "https://x.supabase.co/auth/v1/user");
    window.history.replaceState(null, "", "/tv/sunreung/1");
    await ask("anon");
    expect(base).toHaveBeenCalledTimes(3);
  });
});

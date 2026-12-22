import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it } from "vitest";
import { clearAuthSnapshot } from "./authSnapshot";
import { isPlain, restoreHomeCache, saveHomeCache } from "./homeCache";

const ref = /^https?:\/\/([^.]+)\./.exec(import.meta.env.VITE_SUPABASE_URL ?? "")?.[1];
const login = (id: string) => localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify({ refresh_token: "r", user: { id } }));
const T = Date.parse("2026-12-22T03:00:00Z"); // 한국 12시
const filled = () => {
  const qc = new QueryClient();
  const put = (k: unknown[], d: unknown) => qc.setQueryData(k, d, { updatedAt: T });
  put(["levels"], [{ id: 1 }]);
  put(["153attendance", "stats", "a"], { total: 3 });
  put(["wallet", "a"], { mileage: 5000 });
  put(["153body", "me", "a"], { weight: 70 });
  put(["153mileage", "me", "a"], { balance: 1 });
  put(["is-hall-of-fame", "a"], new Map());
  return qc;
};

describe.runIf(!!ref)("지난번 홈 내용", () => {
  beforeEach(() => localStorage.clear());
  it("같은 날 다시 켜면 채워진다 · 받은 때도 그대로", () => {
    login("a");
    saveHomeCache(filled(), "a", T);
    const qc = new QueryClient();
    expect(restoreHomeCache(qc, "a", T + 60_000)).toBe(2);
    expect(qc.getQueryData(["153attendance", "stats", "a"])).toEqual({ total: 3 });
    expect(qc.getQueryState(["levels"])?.dataUpdatedAt).toBe(T);
  });
  it("결제 · 잔액 · 신체 정보 · 순수하지 않은 값은 남기지 않는다", () => {
    login("a");
    saveHomeCache(filled(), "a", T);
    expect(localStorage.getItem("153home:last")).not.toMatch(/wallet|153body|"me","a"|hall/);
  });
  it("다음 날이면 오늘 것(출석)은 빼고 채운다", () => {
    login("a");
    saveHomeCache(filled(), "a", T);
    const qc = new QueryClient();
    expect(restoreHomeCache(qc, "a", T + 13 * 3600_000)).toBe(1);
    expect(qc.getQueryData(["153attendance", "stats", "a"])).toBeUndefined();
  });
  it("다른 사람 · 로그아웃 뒤에는 쓰지 않는다", () => {
    login("a");
    saveHomeCache(filled(), "a", T);
    expect(restoreHomeCache(new QueryClient(), "b", T)).toBe(0);
    login("b");
    saveHomeCache(filled(), "a", T + 1);
    expect(JSON.parse(localStorage.getItem("153home:last")!).at).toBe(T);
    clearAuthSnapshot();
    expect(restoreHomeCache(new QueryClient(), "a", T)).toBe(0);
  });
  it("순수한 값만", () => {
    expect(isPlain({ a: [1, null, "x"], b: undefined })).toBe(true);
    expect(isPlain(new Set())).toBe(false);
    expect(isPlain({ d: new Date() })).toBe(false);
  });
});

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it } from "vitest";
import { clearAuthSnapshot } from "./authSnapshot";
import { TABS, isPlain, restoreHomeCache, saveHomeCache, startHomeCache } from "./homeCache";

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
  it("아래 메뉴 화면 — 이번에 안 연 화면의 답도 남고, 못 읽어 빈 답은 남기지 않는다", () => {
    login("a");
    const first = new QueryClient();
    first.setQueryData(["missions"], [{ id: "m" }], { updatedAt: T });
    first.setQueryData(["records-153"], { members: 3 }, { updatedAt: T });
    saveHomeCache(first, "a", T, TABS);
    const next = new QueryClient();
    next.setQueryData(["streak-ranking", "선릉", 10], [{ r_user_id: "a" }], { updatedAt: T + 5 });
    next.setQueryData(["xp-logs", "a", 30], [], { updatedAt: T + 5 });
    next.setQueryData(["received-cheers", "a"], [{ id: 1 }], { updatedAt: T + 5 });
    saveHomeCache(next, "a", T + 5, TABS);
    const qc = new QueryClient();
    expect(restoreHomeCache(qc, "a", T + 60_000, TABS)).toBe(3);
    expect(qc.getQueryData(["missions"])).toEqual([{ id: "m" }]);
    expect(qc.getQueryData(["received-cheers", "a"])).toBeUndefined();
  });
  it("홈도 이번에 못 받은 칸은 지난번 것을 그대로 둔다 — 랭킹부터 열었다 꺼도 다음에 홈이 빈칸으로 뜨지 않게", () => {
    login("a");
    saveHomeCache(filled(), "a", T);
    const next = new QueryClient();
    next.setQueryData(["levels"], [{ id: 2 }], { updatedAt: T + 5 });
    saveHomeCache(next, "a", T + 5);
    const qc = new QueryClient();
    expect(restoreHomeCache(qc, "a", T + 60_000)).toBe(2);
    expect(qc.getQueryData(["levels"])).toEqual([{ id: 2 }]);
    expect(qc.getQueryData(["153attendance", "stats", "a"])).toEqual({ total: 3 });
  });
  it("앱이 바뀌면 화면이 다듬은 모양은 쓰지 않는다 · 새로 받은 답은 덮지 않는다", () => {
    login("a");
    const items = [
      { k: ["missions"], d: [{ id: "old" }], t: T, b: "옛 판" },
      { k: ["records-153"], d: { members: 1 }, t: T, b: "옛 판" },
      { k: ["badges"], d: [{ id: "old" }], t: T, b: "옛 판" },
    ];
    localStorage.setItem(TABS.key, JSON.stringify({ uid: "a", at: T, items }));
    const qc = new QueryClient();
    qc.setQueryData(["badges"], [{ id: "new" }], { updatedAt: T + 1 });
    expect(restoreHomeCache(qc, "a", T + 60_000, TABS)).toBe(1);
    expect(qc.getQueryData(["records-153"])).toBeUndefined();
    expect(qc.getQueryData(["badges"])).toEqual([{ id: "new" }]);
    // 나중에 채우는 사이 다른 사람으로 바뀌었으면 쓰지 않는다
    login("b");
    expect(restoreHomeCache(new QueryClient(), "a", T + 60_000, TABS)).toBe(0);
    clearAuthSnapshot();
    expect(localStorage.getItem(TABS.key)).toBeNull();
  });
  it("채워 넣은 답도 1시간 남는다 — App.tsx 에서 startHomeCache 가 채우기보다 먼저여야 한다", () => {
    login("a");
    saveHomeCache(filled(), "a", T);
    const qc = new QueryClient();
    startHomeCache(qc);
    restoreHomeCache(qc, "a", T + 60_000);
    expect(qc.getQueryCache().find({ queryKey: ["levels"] })?.gcTime).toBe(60 * 60_000);
    const app = readFileSync(resolve(__dirname, "../App.tsx"), "utf8");
    expect(app.indexOf("startHomeCache(queryClient)")).toBeGreaterThan(0);
    expect(app.indexOf("startHomeCache(queryClient)")).toBeLessThan(app.indexOf("restoreHomeCache(queryClient"));
  });
  it("빈 레벨 표는 남기지도 쓰지도 않는다 — 로그인 표 없이 물은 답이다", () => {
    login("a");
    const qc = filled();
    qc.setQueryData(["levels"], [], { updatedAt: T });
    saveHomeCache(qc, "a", T);
    expect(localStorage.getItem("153home:last")).not.toContain("levels");
    localStorage.setItem("153home:last", JSON.stringify({ uid: "a", at: T, items: [{ k: ["levels"], d: [], t: T }] }));
    expect(restoreHomeCache(new QueryClient(), "a", T + 1)).toBe(0);
  });
  it("순수한 값만", () => {
    expect(isPlain({ a: [1, null, "x"], b: undefined })).toBe(true);
    expect(isPlain(new Set())).toBe(false);
    expect(isPlain({ d: new Date() })).toBe(false);
  });
});

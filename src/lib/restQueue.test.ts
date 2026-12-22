import { describe, expect, it, vi } from "vitest";
import { createQueuedFetch, laneOf } from "./restQueue";

const U = "https://x.supabase.co/rest/v1/";
/** 풀어 줄 때까지 기다리는 가짜 서버 */
function server() {
  const sent: string[] = [];
  const done: Record<string, () => void> = {};
  const base = (input: RequestInfo | URL) =>
    new Promise<Response>((res) => {
      const u = String(input).replace(U, "");
      sent.push(u);
      done[u] = () => res(new Response("[]"));
    });
  return { sent, done, base };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("DB 요청 줄 세우기", () => {
  it("한 번에 정한 수까지만 보내고 하나가 끝나면 다음을 보낸다", async () => {
    const s = server();
    const f = createQueuedFetch(s.base, 2);
    ["a", "b", "c", "d"].forEach((x) => void f(U + x));
    expect(s.sent).toEqual(["a", "b"]);
    s.done.a();
    await tick();
    expect(s.sent).toEqual(["a", "b", "c"]);
  });
  it("내 정보는 줄 맨 앞 · 무거운 목록은 맨 뒤 한 번에 하나", async () => {
    const s = server();
    const f = createQueuedFetch(s.base, 1);
    void f(U + "a");
    void f(U + "rpc/admin_member_list_v2", { method: "POST" });
    void f(U + "b");
    void f(U + "profiles?select=*&user_id=eq.1");
    for (const x of ["a", "profiles?select=*&user_id=eq.1", "b"]) { s.done[x](); await tick(); }
    expect(s.sent).toEqual(["a", "profiles?select=*&user_id=eq.1", "b", "rpc/admin_member_list_v2"]);

    const s2 = server();
    const f2 = createQueuedFetch(s2.base, 5);
    void f2(U + "rpc/admin_member_list_v2?1", { method: "POST" });
    void f2(U + "rpc/admin_member_list_v2?2", { method: "POST" });
    void f2(U + "c");
    expect(s2.sent).toEqual(["rpc/admin_member_list_v2?1", "c"]);
  });
  it("누른 단추(승인 · 저장)는 읽기보다 먼저", () => {
    expect(laneOf(U + "rpc/approve_member", "POST")).toBe("first");
    expect(laneOf(U + "profiles?id=eq.1", "PATCH")).toBe("first");
    expect(laneOf(U + "rpc/get_hall_of_fame", "POST")).toBe("normal");
  });
  it("줄에서 기다리다 취소하면 보내지 않는다", async () => {
    const s = server();
    const f = createQueuedFetch(s.base, 1);
    void f(U + "a");
    const ac = new AbortController();
    const p = f(U + "b", { signal: ac.signal });
    ac.abort();
    await expect(p).rejects.toBeTruthy();
    s.done.a();
    await tick();
    expect(s.sent).toEqual(["a"]);
  });
  it("하나가 오래 막히면 자리를 비워 준다 · 실패해도 자리를 돌려준다", async () => {
    vi.useFakeTimers();
    const s = server();
    const f = createQueuedFetch(s.base, 1, 1000);
    void f(U + "a");
    void f(U + "b");
    vi.advanceTimersByTime(1001);
    expect(s.sent).toEqual(["a", "b"]);
    vi.useRealTimers();
    let n = 0;
    const g = createQueuedFetch(() => (n++, Promise.reject(new Error("끊김"))), 1);
    await expect(g(U + "a")).rejects.toThrow("끊김");
    await expect(g(U + "b")).rejects.toThrow("끊김");
    expect(n).toBe(2);
  });
  it("로그인 · 파일 요청은 줄을 서지 않는다", () => {
    const s = server();
    const f = createQueuedFetch(s.base, 1);
    void f(U + "a");
    void f("https://x.supabase.co/auth/v1/token");
    expect(s.sent.length).toBe(2);
  });
});

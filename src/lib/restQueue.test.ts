import { describe, expect, it, vi } from "vitest";
import { IDLE_RESET_MS, MAX_ACTIVE, TV_ACTIVE, activeLimitFor, createQueuedFetch, laneOf } from "./restQueue";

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

describe("나중 줄 (2026-12-23)", () => {
  it("팝업 · 보상 확인은 later · 초대 보상(claim_)도 later", () => {
    expect(laneOf("https://x.supabase.co/rest/v1/rpc/goods_campaign_info", "POST")).toBe("later");
    expect(laneOf("https://x.supabase.co/rest/v1/rpc/claim_invite_reward_v2", "POST")).toBe("later");
    expect(laneOf("https://x.supabase.co/rest/v1/branch_survey_links?select=*", "GET")).toBe("later");
    expect(laneOf("https://x.supabase.co/rest/v1/rpc/get_division_ranking", "POST")).toBe("normal");
  });
  it("줄을 설 때는 보이는 칸(normal)이 later 보다 먼저 나간다", async () => {
    const order: string[] = [];
    const gates: Array<() => void> = [];
    const base = (input: RequestInfo | URL) => {
      order.push(String(input).split("/").pop()!);
      return new Promise<Response>((r) => gates.push(() => r(new Response("[]"))));
    };
    const f = createQueuedFetch(base, 1, 60_000);
    const u = (n: string) => `https://x.supabase.co/rest/v1/rpc/${n}`;
    const ps = [
      f(u("first_one"), { method: "POST" }),
      f(u("get_today_birthdays"), { method: "POST" }),
      f(u("a_visible"), { method: "POST" }),
    ];
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r, 0));
      gates.shift()?.();
    }
    await Promise.all(ps);
    expect(order).toEqual(["first_one", "a_visible", "get_today_birthdays"]);
  });
  it("쉬다가 시작하면 적게 보내고 하나 끝날 때마다 늘린다 · 오래 쉬면 다시 적게 (2026-12-29)", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(1_000_000);
    const s = server();
    const f = createQueuedFetch(s.base, 4, 60_000, 2);
    ["a", "b", "c", "d", "e", "g"].forEach((x) => void f(U + x));
    expect(s.sent).toHaveLength(2);
    s.done.a();
    await tick();
    expect(s.sent).toHaveLength(4); // 자리 3개(b · c · d)
    s.done.b();
    await tick();
    expect(s.sent).toHaveLength(6); // 자리 4개
    for (const x of ["c", "d", "e", "g"]) s.done[x]();
    await tick();
    now.mockReturnValue(1_000_000 + IDLE_RESET_MS + 1);
    ["h", "i", "j"].forEach((x) => void f(U + x));
    expect(s.sent).toHaveLength(8);
    now.mockRestore();
  });
  it("TV 는 두 개까지", () => {
    expect(activeLimitFor("/tv/sunreung/2")).toBe(TV_ACTIVE);
    expect(activeLimitFor("/live-board/sunreung")).toBe(TV_ACTIVE);
    expect(activeLimitFor("/home")).toBe(MAX_ACTIVE);
    expect(activeLimitFor("/tvguide")).toBe(MAX_ACTIVE);
  });
});

it("회원이 등록한 댓글과 운영진 답변을 배경 조회보다 먼저 보낸다", () => {
  for (const fn of ["add_survey_comment", "reply_survey_response"]) {
    expect(laneOf(U + "rpc/" + fn, "POST")).toBe("first");
  }
  expect(laneOf(U + "rpc/get_survey_comments", "POST")).toBe("normal");
});

import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  BATCHABLE_RPCS,
  OFF_STORAGE_KEY,
  createBatchingFetch,
  isUserJwt,
  responseFromResult,
  statusForSqlState,
} from "./rpcBatch";

const URL_BASE = "https://example.supabase.co";
const b64url = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const USER_JWT = `Bearer ${b64url({ alg: "HS256" })}.${b64url({ role: "authenticated", sub: "u1" })}.sig`;
const ANON_JWT = `Bearer ${b64url({ alg: "HS256" })}.${b64url({ role: "anon" })}.sig`;

const rpcInit = (args: object = {}, extra: Record<string, string> = {}, auth = USER_JWT): RequestInit => ({
  method: "POST",
  headers: new Headers({ apikey: "k", Authorization: auth, "Content-Type": "application/json", ...extra }),
  body: JSON.stringify(args),
});
const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("rpcBatch — 앱 첫 화면 요청 묶기", () => {
  it("함께 나간 허용 RPC 를 묶음 하나로 보내고 결과를 원래 요청마다 돌려준다", async () => {
    const base = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe(`${URL_BASE}/rest/v1/rpc/rpc_batch`);
      const body = JSON.parse(String(init?.body));
      expect(body.p_calls.map((c: { fn: string }) => c.fn)).toEqual(["dm_summary", "get_member_license", "affirm_state"]);
      expect(body.p_calls[1].args).toEqual({ p_user: "u1" });
      return json([
        { ok: true, data: { unread: 2 } },
        { ok: false, code: "P0001", message: "회원을 찾을 수 없어요", details: null, hint: null },
        { ok: true, data: null },
      ]);
    });
    const f = createBatchingFetch(URL_BASE, base, mem());
    const [a, b, c] = await Promise.all([
      f(`${URL_BASE}/rest/v1/rpc/dm_summary`, rpcInit()),
      f(`${URL_BASE}/rest/v1/rpc/get_member_license`, rpcInit({ p_user: "u1" })),
      f(`${URL_BASE}/rest/v1/rpc/affirm_state`, rpcInit()),
    ]);
    expect(base).toHaveBeenCalledTimes(1);
    expect(a.status).toBe(200);
    expect(await a.json()).toEqual({ unread: 2 });
    expect(b.status).toBe(400);
    expect(await b.json()).toEqual({ code: "P0001", message: "회원을 찾을 수 없어요", details: null, hint: null });
    expect(await c.text()).toBe("null");
  });

  it("묶지 않는 요청은 그대로 지나간다 (표 읽기 · 목록 밖 함수 · Prefer · .single() · 비로그인)", async () => {
    const base = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => json({ ok: 1 }));
    const f = createBatchingFetch(URL_BASE, base, mem());
    await f(`${URL_BASE}/rest/v1/profiles?select=*`, { method: "GET", headers: new Headers({ Authorization: USER_JWT }) });
    await f(`${URL_BASE}/rest/v1/rpc/record_attendance`, rpcInit({ _user_id: "u1" }));
    await f(`${URL_BASE}/rest/v1/rpc/dm_summary`, rpcInit({}, { Prefer: "count=exact" }));
    await f(`${URL_BASE}/rest/v1/rpc/dm_summary`, rpcInit({}, { Accept: "application/vnd.pgrst.object+json" }));
    await f(`${URL_BASE}/rest/v1/rpc/dm_summary`, rpcInit({}, {}, ANON_JWT));
    expect(base).toHaveBeenCalledTimes(5);
    expect(base.mock.calls.every(([u]) => !String(u).endsWith("/rpc/rpc_batch"))).toBe(true);
  });

  it("혼자 나간 요청은 묶지 않고 원래 주소로 보낸다", async () => {
    const base = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => json({ x: 1 }));
    const f = createBatchingFetch(URL_BASE, base, mem());
    const r = await f(`${URL_BASE}/rest/v1/rpc/dm_summary`, rpcInit());
    expect(await r.json()).toEqual({ x: 1 });
    expect(String(base.mock.calls[0][0])).toBe(`${URL_BASE}/rest/v1/rpc/dm_summary`);
  });

  it("서버 스위치가 꺼져 있으면(PT503) 하나씩 다시 보내고 이 세션은 묶기를 끈다", async () => {
    const base = vi.fn(async (input: RequestInfo | URL) =>
      String(input).endsWith("/rpc/rpc_batch") ? json({ code: "PT503", message: "꺼짐" }, 503) : json({ fn: String(input).split("/").pop() }),
    );
    const store = mem();
    const f = createBatchingFetch(URL_BASE, base, store);
    const out = await Promise.all([
      f(`${URL_BASE}/rest/v1/rpc/dm_summary`, rpcInit()),
      f(`${URL_BASE}/rest/v1/rpc/affirm_state`, rpcInit()),
    ]);
    expect(await out[0].json()).toEqual({ fn: "dm_summary" });
    expect(await out[1].json()).toEqual({ fn: "affirm_state" });
    expect(f.isDisabled()).toBe(true);
    base.mockClear();
    await Promise.all([
      f(`${URL_BASE}/rest/v1/rpc/dm_summary`, rpcInit()),
      f(`${URL_BASE}/rest/v1/rpc/affirm_state`, rpcInit()),
    ]);
    expect(base).toHaveBeenCalledTimes(2);
    expect(base.mock.calls.some(([u]) => String(u).endsWith("/rpc/rpc_batch"))).toBe(false);
    // 같은 기기에서 앱을 다시 열어도 6시간은 묻지 않는다
    expect(Number(store.getItem(OFF_STORAGE_KEY))).toBeGreaterThan(Date.now());
    expect(createBatchingFetch(URL_BASE, base, store).isDisabled()).toBe(true);
  });

  it("묶음 안 '모르는 함수 · 인자' 오류는 그 요청만 원래대로 다시 보낸다", async () => {
    const base = vi.fn(async (input: RequestInfo | URL) =>
      String(input).endsWith("/rpc/rpc_batch")
        ? json([{ ok: true, data: 1 }, { ok: false, code: "42883", message: "모르는 인자예요: x" }])
        : json("alone"),
    );
    const f = createBatchingFetch(URL_BASE, base, mem());
    const [a, b] = await Promise.all([
      f(`${URL_BASE}/rest/v1/rpc/dm_summary`, rpcInit()),
      f(`${URL_BASE}/rest/v1/rpc/affirm_state`, rpcInit({ x: 1 })),
    ]);
    expect(await a.json()).toBe(1);
    expect(await b.json()).toBe("alone");
    expect(base).toHaveBeenCalledTimes(2);
  });

  it("7개가 함께 나가면 5개 + 2개 묶음 두 번으로 나란히 보낸다", async () => {
    const sizes: number[] = [];
    const base = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const n = JSON.parse(String(init?.body)).p_calls.length;
      sizes.push(n);
      return json(Array.from({ length: n }, (_, i) => ({ ok: true, data: i })));
    });
    const f = createBatchingFetch(URL_BASE, base, mem());
    const fns = BATCHABLE_RPCS.slice(0, 7);
    const res = await Promise.all(fns.map((fn) => f(`${URL_BASE}/rest/v1/rpc/${fn}`, rpcInit())));
    expect(sizes.sort()).toEqual([2, 5]);
    expect(await res[6].json()).toBe(1);
  });

  it("모으는 사이 취소된 요청은 보내지 않고 AbortError", async () => {
    const base = vi.fn(async () => json([{ ok: true, data: 1 }]));
    const f = createBatchingFetch(URL_BASE, base, mem());
    const ctl = new AbortController();
    const p = f(`${URL_BASE}/rest/v1/rpc/dm_summary`, { ...rpcInit(), signal: ctl.signal });
    ctl.abort();
    await expect(p).rejects.toMatchObject({ name: "AbortError" });
    await new Promise((r) => setTimeout(r, 40));
    expect(base).not.toHaveBeenCalled();
  });

  it("앱 허용 목록 = 서버 rpc_batch 허용 목록", () => {
    const sql = readFileSync(resolve(__dirname, "../../supabase/migrations/20261211003638_rpc_batch.sql"), "utf8");
    const block = sql.slice(sql.indexOf("v_allow constant text[] := array["), sql.indexOf("];", sql.indexOf("v_allow")));
    const server = [...block.matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]).sort();
    expect(server).toEqual([...BATCHABLE_RPCS].sort());
  });

  it("SQLSTATE → HTTP 상태 · JWT 판정", () => {
    expect(statusForSqlState("42501")).toBe(403);
    expect(statusForSqlState("PT402")).toBe(402);
    expect(statusForSqlState("P0001")).toBe(400);
    expect(statusForSqlState("23505")).toBe(409);
    expect(responseFromResult({ ok: false, code: "42883", message: "x" }).status).toBe(404);
    expect(isUserJwt(USER_JWT)).toBe(true);
    expect(isUserJwt(ANON_JWT)).toBe(false);
    expect(isUserJwt("Bearer sb_publishable_abc")).toBe(false);
  });
});

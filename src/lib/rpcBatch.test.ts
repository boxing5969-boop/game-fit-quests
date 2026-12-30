import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  BATCH_SIZE, CALLS, GATHER_MAX_MS, MAX_FLYING, OFF_STORAGE_KEY, SMALL, TABLES,
  createBatchingFetch, responseOf, statusForSqlState, userOfJwt,
} from "./rpcBatch";

const snap = vi.hoisted(() => ({ uid: null as string | null }));
vi.mock("@/lib/authSnapshot", () => ({ readAuthSnapshot: () => (snap.uid ? { uid: snap.uid } : null) }));

const BASE = "https://example.supabase.co";
const REST = `${BASE}/rest/v1/`;
const b64url = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const jwt = (o: object) => `Bearer ${b64url({ alg: "HS256" })}.${b64url(o)}.sig`;
const ME = jwt({ role: "authenticated", sub: "u1" });
const ANON = jwt({ role: "anon" });

type Seen = { url: string; init?: RequestInit; calls?: Array<{ fn: string; args: Record<string, unknown>; w?: 1 }> };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
/** 서버 흉내 — 묶음은 answer 가, 하나씩 온 것은 "alone:<주소>" 로 답한다 */
const server = (answer: (calls: NonNullable<Seen["calls"]>, n: number) => Response | Promise<Response>) => {
  const seen: Seen[] = [];
  let n = 0;
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (!url.endsWith("/rpc/app_batch")) {
      seen.push({ url, init });
      return json(`alone:${url.slice(REST.length)}`);
    }
    const calls = JSON.parse(String(init?.body)).p_calls;
    seen.push({ url, init, calls });
    return answer(calls, n++);
  };
  return { seen, fetch, batches: () => seen.filter((s) => s.calls), alone: () => seen.filter((s) => !s.calls).map((s) => s.url.slice(REST.length)) };
};
const echo = (calls: NonNullable<Seen["calls"]>) => json({ r: calls.map((c) => (c.fn === "@unread" ? 3 : c.fn[0] === "@" ? [{ fn: c.fn, ...c.args }] : { fn: c.fn })), e: {} });

const head = (extra: Record<string, string> = {}, auth = ME) => new Headers({ apikey: "k", Authorization: auth, ...extra });
const rpc = (f: typeof fetch, fn: string, args: object = {}, extra: Record<string, string> = {}, auth = ME, signal?: AbortSignal) =>
  f(`${REST}rpc/${fn}`, { method: "POST", headers: head(extra, auth), body: JSON.stringify(args), signal });
const get = (f: typeof fetch, q: string, extra: Record<string, string> = {}, method = "GET") => f(`${REST}${q}`, { method, headers: head(extra) });
const make = (s: ReturnType<typeof server>, store = mem()) => createBatchingFetch(BASE, s.fetch, store) as typeof fetch;
const ONE = { Accept: "application/vnd.pgrst.object+json" };

beforeEach(() => {
  snap.uid = "u1";
});
afterEach(() => vi.useRealTimers());

describe("요청 한 번에 받기 — app_batch", () => {
  it("함께 나간 함수 · 표 읽기를 요청 하나로 보내고 원래 모양으로 나눠 준다", async () => {
    const s = server((calls) => json({
      r: calls.map((c) => ({ dm_summary: { unread: 2 }, "@profile": { user_id: "u1", name: "가" }, "@unread": 4, "@card_mode": [{ mode: "x" }] })[c.fn] ?? null),
      e: { [calls.findIndex((c) => c.fn === "get_member_license")]: { code: "P0001", message: "회원을 찾을 수 없어요" } },
    }));
    const f = make(s);
    const [dm, license, profile, unread, mode, nothing] = await Promise.all([
      rpc(f, "dm_summary"),
      rpc(f, "get_member_license", { p_user: "u1" }),
      get(f, "profiles?select=*&user_id=eq.u1", ONE),
      get(f, "notifications?select=id&user_id=eq.u1&read_at=is.null", { Prefer: "count=exact" }, "HEAD"),
      get(f, "member_card_display?select=mode&user_id=eq.u1"),
      rpc(f, "affirm_state"),
    ]);
    expect(s.seen).toHaveLength(1);
    const sent = s.seen[0].init!.headers as Headers;
    expect([sent.get("Authorization"), sent.get("apikey"), sent.get("Prefer")]).toEqual([ME, "k", null]);
    expect(await dm.json()).toEqual({ unread: 2 });
    expect(license.status).toBe(400);
    expect(await license.json()).toEqual({ code: "P0001", message: "회원을 찾을 수 없어요", details: null, hint: null });
    expect(await profile.json()).toEqual({ user_id: "u1", name: "가" });
    expect([unread.status, unread.headers.get("Content-Range")]).toEqual([200, "0-3/4"]);
    expect(await mode.json()).toEqual([{ mode: "x" }]);
    expect(await nothing.text()).toBe("null");
  });

  it("목록에 없거나 모양이 조금이라도 다르면 그대로 지나간다", async () => {
    const s = server(echo);
    const f = make(s);
    await Promise.all([
      rpc(f, "record_attendance", { _user_id: "u1" }),
      rpc(f, "dm_summary", { more: 1 }),
      rpc(f, "get_division_ranking", { _limit: 50 }),
      rpc(f, "dm_summary", {}, { Prefer: "count=exact" }),
      rpc(f, "dm_summary", {}, ONE),
      rpc(f, "dm_summary", {}, {}, ANON),
      get(f, "profiles?select=*&user_id=eq.u2", ONE),
      get(f, "profiles?select=name&user_id=eq.u1", ONE),
      get(f, "profiles?select=*&user_id=eq.u1"),
      get(f, "member_card_display?select=mode&user_id=eq.u1&limit=1"),
      f(`${REST}member_card_display?select=mode&user_id=eq.u1`, { method: "PATCH", headers: head(), body: "{}" }),
      f(`${BASE}/auth/v1/user`, { headers: head() }),
    ]);
    expect(s.batches().map((b) => b.calls)).toEqual([]);
    expect(s.seen).toHaveLength(12);
  });

  it("표 읽기의 값(지점 · 리그 · 레벨)을 서버로 넘긴다 — supabase-js 가 만드는 주소 그대로", async () => {
    const s = server(echo);
    const { createClient } = await import("@supabase/supabase-js");
    const f = make(s);
    const db = createClient(BASE, "k", { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (i, o) => {
      const h = new Headers(o?.headers);
      h.set("Authorization", ME);
      return f(i, { ...o, headers: h });
    } } });
    const branch = "153복싱짐 선릉역점";
    const [session, level, video, character, survey] = await Promise.all([
      db.from("activity_sessions").select("*").eq("user_id", "u1").eq("branch_name", branch).eq("status", "active").is("ended_at", null).order("started_at", { ascending: false }).limit(1),
      db.from("level_status").select("status").eq("user_id", "u1").eq("rank_name", "white").eq("level_number", 2).maybeSingle(),
      db.from("missions").select("id, title, description, key_point_1, key_point_2, key_point_3, sort_order, mission_videos(video_url, poster_url, label, sort_order, created_at), levels!inner(rank_name, level_number)")
        .eq("is_active", true).neq("category", "warmup").eq("levels.rank_name", "white").eq("levels.level_number", 2).order("sort_order", { ascending: true }),
      db.from("member_character_assignments").select("*, character_presets(*)").eq("user_id", "u1").eq("is_active", true).maybeSingle(),
      db.from("branch_survey_links").select("branch_name, feedback_slug, survey_slug").eq("branch_name", branch).maybeSingle(),
    ]);
    const count = await db.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", "u1").is("read_at", null);
    expect(s.alone()).toEqual([]);
    expect(session.data).toEqual([{ fn: "@active_session", branch }]);
    expect(level.data).toEqual({ fn: "@level_status", rank: "white", level: "2" });
    expect(video.data).toEqual([{ fn: "@level_videos", rank: "white", level: "2" }]);
    expect(character.data).toEqual({ fn: "@character" });
    expect(survey.data).toEqual({ fn: "@survey_links", branch });
    expect(count.count).toBe(3);
  });

  it("서버가 못 준 칸만 원래대로 다시 묻는다 — 모르는 함수 · 한 줄이어야 하는데 없음", async () => {
    const s = server((calls) => json({ r: calls.map((c) => (c.fn === "dm_summary" ? 1 : null)), e: { [calls.findIndex((c) => c.fn === "my_classes")]: { code: "42883" } } }));
    const f = make(s);
    const [a, b, c] = await Promise.all([rpc(f, "dm_summary"), rpc(f, "my_classes"), get(f, "profiles?select=*&user_id=eq.u1", ONE)]);
    expect(await a.json()).toBe(1);
    expect(await b.json()).toBe("alone:rpc/my_classes");
    expect(await c.json()).toBe("alone:profiles?select=*&user_id=eq.u1");
  });

  it("같은 것을 두 칸이 물으면 한 번만 부르고, 많으면 나눠 보낸다", async () => {
    const s = server(echo);
    const f = make(s);
    const none = Object.keys(CALLS).filter((fn) => !CALLS[fn].length).slice(0, BATCH_SIZE + 3);
    const [a, b] = await Promise.all([rpc(f, "dm_summary"), rpc(f, "dm_summary"), ...none.filter((fn) => fn !== "dm_summary").map((fn) => rpc(f, fn))]);
    expect([await a.json(), await b.json()]).toEqual([{ fn: "dm_summary" }, { fn: "dm_summary" }]);
    expect(s.batches().length).toBe(2);
    expect(s.batches().flatMap((x) => x.calls!.map((c) => c.fn)).filter((fn) => fn === "dm_summary")).toHaveLength(1);
  });

  it(`함께 ${MAX_FLYING}묶음까지 — 그 사이 온 것은 모아서 한 번에`, async () => {
    vi.useFakeTimers();
    const open: Array<() => void> = [];
    const s = server((calls) => new Promise((done) => open.push(() => done(echo(calls)))));
    const f = make(s);
    for (const fn of ["dm_summary", "affirm_state", "market_on", "my_classes", "sparvid_rec_on"]) {
      void rpc(f, fn);
      await vi.advanceTimersByTimeAsync(40);
    }
    expect(s.batches().map((b) => b.calls!.length)).toEqual([1, 1]);
    open.shift()!();
    await vi.advanceTimersByTimeAsync(1);
    expect(s.batches().map((b) => b.calls!.length)).toEqual([1, 1, 3]);
  });

  it("계속 들어와도 오래 모으지 않는다", async () => {
    vi.useFakeTimers();
    const s = server(echo);
    const f = make(s);
    const t0 = Date.now();
    let first = 0;
    for (let i = 0; i < 12; i++) {
      void rpc(f, "dm_summary");
      await vi.advanceTimersByTimeAsync(5);
      if (!first && s.batches().length) first = Date.now() - t0;
    }
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThanOrEqual(GATHER_MAX_MS + 5);
  });

  it("서버가 바쁘다고 하면 — 급한 것은 바로 받고 나머지는 번호표 시각에 함께, 두 번 기다린 뒤엔 그냥", async () => {
    vi.useFakeTimers();
    // 급하지 않은 칸(w)은 늘 미루는 서버
    const s = server((calls) => json({ r: calls.map((c) => (c.w ? null : { fn: c.fn })), e: {}, skip: calls.flatMap((c, i) => (c.w ? [i] : [])), later: 1000 }));
    const f = make(s);
    const got: string[] = [];
    void rpc(f, "get_my_workout_today").then(() => got.push("운동"));
    void rpc(f, "dm_summary").then(() => got.push("쪽지"));
    await vi.advanceTimersByTimeAsync(50);
    expect(got).toEqual(["운동"]);
    expect(s.batches()[0].calls).toEqual([{ fn: "get_my_workout_today", args: {} }, { fn: "dm_summary", args: {}, w: 1 }]);
    // 기다리는 동안 새로 온 급하지 않은 것은 보내지 않고 함께 기다린다 · 급한 것은 나간다
    void rpc(f, "affirm_state").then(() => got.push("확언"));
    void get(f, "activity_sessions?select=*&user_id=eq.u1&branch_name=eq.a&status=eq.active&ended_at=is.null&order=started_at.desc&limit=1").catch(() => undefined);
    await vi.advanceTimersByTimeAsync(500);
    expect(s.batches().map((b) => b.calls!.map((c) => c.fn))).toEqual([["get_my_workout_today", "dm_summary"], ["@active_session"]]);
    await vi.advanceTimersByTimeAsync(600);
    expect(s.batches()[2].calls!.map((c) => [c.fn, c.w])).toEqual([["dm_summary", 1], ["affirm_state", 1]]);
    await vi.advanceTimersByTimeAsync(1100);
    expect(s.batches()[3].calls!.map((c) => [c.fn, c.w])).toEqual([["dm_summary", undefined], ["affirm_state", 1]]);
    await vi.advanceTimersByTimeAsync(1100);
    expect(got).toEqual(["운동", "쪽지", "확언"]);
  });

  it("처음 켠 휴대폰의 내 정보 · 방금 누른 화면은 기다리게 하지 않는다", async () => {
    const s = server(echo);
    const profile = "profiles?select=*&user_id=eq.u1";
    await get(make(s), profile, ONE);
    snap.uid = null;
    await get(make(s), profile, ONE);
    vi.stubGlobal("navigator", { userActivation: { isActive: true } });
    await rpc(make(s), "affirm_state");
    vi.unstubAllGlobals();
    expect(s.batches().map((b) => b.calls![0].w)).toEqual([1, undefined, undefined]);
  });

  it("묶음이 통째로 실패하면 그 실패를 돌려주고(하나씩 다시 밀지 않는다) 다음엔 작게 · 작은 묶음도 실패하면 하나씩", async () => {
    const s = server(() => json({ code: "57014", message: "canceling statement" }, 500));
    const f = make(s);
    const five = ["dm_summary", "affirm_state", "market_on", "my_classes", "sparvid_rec_on"];
    const first = await Promise.all(five.map((fn) => rpc(f, fn)));
    expect(first.map((r) => r.status)).toEqual([500, 500, 500, 500, 500]);
    expect(await first[4].json()).toEqual({ code: "57014", message: "canceling statement" });
    expect(s.alone()).toEqual([]);
    const again = await Promise.all(five.map((fn) => rpc(f, fn)));
    expect(s.batches().slice(1).every((b) => b.calls!.length <= SMALL)).toBe(true);
    expect(again.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect(s.alone()).toHaveLength(5);
  });

  it("끊기면 요청마다 끊긴 것으로", async () => {
    const f = make(server(() => Promise.reject(new TypeError("Failed to fetch"))));
    const r = await Promise.allSettled([rpc(f, "dm_summary"), rpc(f, "affirm_state")]);
    expect(r.map((x) => x.status)).toEqual(["rejected", "rejected"]);
  });

  it.each([["스위치가 꺼졌으면", () => json({ off: true })], ["서버에 함수가 없으면", () => json({ code: "PGRST202" }, 404)]])("%s 하나씩 보내고 한 시간은 묻지 않는다", async (_n, answer) => {
    const s = server(answer);
    const store = mem();
    const f = make(s, store);
    expect(await (await rpc(f, "dm_summary")).json()).toBe("alone:rpc/dm_summary");
    await rpc(f, "affirm_state");
    await rpc(make(s, store), "market_on");
    expect(s.batches()).toHaveLength(1);
    expect(Number(store.getItem(OFF_STORAGE_KEY))).toBeGreaterThan(Date.now() + 50 * 60_000);
  });

  it("모으는 사이 취소된 요청은 보내지 않는다", async () => {
    const s = server(echo);
    const stop = new AbortController();
    const p = rpc(make(s), "dm_summary", {}, {}, ME, stop.signal);
    stop.abort();
    await expect(p).rejects.toMatchObject({ name: "AbortError" });
    await new Promise((r) => setTimeout(r, 40));
    expect(s.seen).toHaveLength(0);
  });

  it("앱 목록 = 서버 목록 — 이름도, 넘기는 값도", () => {
    const sql = readFileSync(resolve(__dirname, "../../supabase/migrations/20261230204546_app_batch.sql"), "utf8");
    const body = sql.slice(sql.indexOf("case p_fn"), sql.indexOf("else raise exception '묶을 수 없는"));
    const server = Object.fromEntries(body.split(/\n\s+when '/).slice(1).map((part) => {
      const name = part.slice(0, part.indexOf("'"));
      return [name, [...new Set([...part.matchAll(/a->>'(\w+)'/g)].map((m) => m[1]))].sort()];
    }));
    const app = {
      ...Object.fromEntries(Object.entries(CALLS).map(([fn, args]) => [fn, [...args].sort()])),
      ...Object.fromEntries(TABLES.map((t) => [t.fn, t.q.flatMap(([, v]) => v.match(/\$(?!uid)(\w+)/)?.[1] ?? []).sort()])),
    };
    expect(server).toEqual(app);
    expect(BATCH_SIZE).toBeLessThanOrEqual(Number(/jsonb_array_length\(p_calls\) > (\d+)/.exec(sql)![1]));
  });

  it("오류 번호 → HTTP 상태 · 알림 0개 · JWT 판정", () => {
    expect(["42501", "42883", "23505", "57014", "53300", "PT402", "P0001", undefined].map(statusForSqlState)).toEqual([403, 404, 409, 500, 503, 402, 400, 400]);
    expect(responseOf("count", 0)!.headers.get("Content-Range")).toBe("*/0");
    expect([responseOf("one", null), responseOf("rows", null), responseOf("count", null)]).toEqual([null, null, null]);
    expect([userOfJwt(ME), userOfJwt(ANON), userOfJwt(null), userOfJwt("Bearer sb_publishable_x")]).toEqual(["u1", null, null, null]);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  BATCH_SIZE, CALLS, FLYING_HOLD_MS, GATHER_MAX_MS, MAX_FLYING, OFF_STORAGE_KEY, SMALL, SMALL_FOR_MS, TABLES,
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
const PROFILE = "profiles?select=*&user_id=eq.u1";
/** 값 없이 부르는 급하지 않은 함수 */
const PLAIN = Object.keys(CALLS).filter((fn) => !CALLS[fn].length && !["get_my_workout_today", "get_my_marketing_consent", "sparvid_self_status"].includes(fn));
const names = (s: ReturnType<typeof server>) => s.batches().map((b) => b.calls!.map((c) => c.fn));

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
    const none = PLAIN.slice(0, BATCH_SIZE + 3);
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
    expect(s.batches().map((b) => b.calls)).toEqual([[{ fn: "get_my_workout_today", args: {} }], [{ fn: "dm_summary", args: {}, w: 1 }]]);
    // 기다리는 동안 새로 온 급하지 않은 것은 보내지 않고 함께 기다린다(그것도 한 번으로 친다) · 급한 것은 나간다
    void rpc(f, "affirm_state").then(() => got.push("확언"));
    void get(f, "activity_sessions?select=*&user_id=eq.u1&branch_name=eq.a&status=eq.active&ended_at=is.null&order=started_at.desc&limit=1").catch(() => undefined);
    await vi.advanceTimersByTimeAsync(500);
    expect(names(s).slice(2)).toEqual([["@active_session"]]);
    // 휴대폰 시계가 뒤로 가도 제때 나간다
    vi.setSystemTime(Date.now() - 3 * 3600_000);
    await vi.advanceTimersByTimeAsync(600);
    expect(s.batches()[3].calls!.map((c) => [c.fn, c.w])).toEqual([["dm_summary", 1], ["affirm_state", 1]]);
    await vi.advanceTimersByTimeAsync(1100);
    expect(s.batches()[4].calls!.map((c) => [c.fn, c.w])).toEqual([["dm_summary", undefined], ["affirm_state", undefined]]);
    expect(got).toEqual(["운동", "쪽지", "확언"]);
  });

  it("기다려도 되는 것 — 다시 켠 휴대폰이 처음 묻는 내 정보. 처음 켠 휴대폰 · 저장하고 다시 읽기 · 방금 누른 화면은 아니다", async () => {
    const s = server(echo);
    const again = make(s);
    await get(again, PROFILE, ONE);
    await get(again, PROFILE, ONE);
    snap.uid = null;
    await get(make(s), PROFILE, ONE);
    vi.stubGlobal("navigator", { userActivation: { isActive: true } });
    await rpc(make(s), "affirm_state");
    vi.unstubAllGlobals();
    expect(s.batches().map((b) => b.calls![0].w)).toEqual([1, undefined, undefined, undefined]);
  });

  it("함께 묶인 느린 함수를 급한 것이 기다리지 않는다 — 따로 묶고, 자리가 다 찼어도 한 자리 더", async () => {
    vi.useFakeTimers();
    snap.uid = null; // 처음 켠 휴대폰
    // 급하지 않은 묶음은 답이 없는 서버
    const s = server((calls) => (calls.some((c) => c.w) ? new Promise<Response>(() => undefined) : echo(calls)));
    const f = make(s);
    const got: string[] = [];
    void rpc(f, "dm_summary");
    void get(f, PROFILE, ONE).then(() => got.push("내 정보"));
    await vi.advanceTimersByTimeAsync(20);
    void rpc(f, "affirm_state");
    await vi.advanceTimersByTimeAsync(20);
    void rpc(f, "market_on"); // 셋째 묶음은 자리가 날 때까지
    void rpc(f, "get_my_workout_today").then(() => got.push("운동"));
    await vi.advanceTimersByTimeAsync(20);
    expect(got).toEqual(["내 정보", "운동"]);
    expect(names(s)).toEqual([["@profile"], ["dm_summary"], ["affirm_state"], ["get_my_workout_today"]]);
    vi.stubGlobal("navigator", { userActivation: { isActive: true } });
    void rpc(f, "my_classes").then(() => got.push("누른 화면"));
    vi.unstubAllGlobals();
    await vi.advanceTimersByTimeAsync(20);
    expect(got).toEqual(["내 정보", "운동", "누른 화면"]);
    // 답이 영영 없으면 그 자리는 비워 준다
    await vi.advanceTimersByTimeAsync(FLYING_HOLD_MS);
    expect(names(s).slice(-1)[0]).toEqual(["market_on"]);
  });

  it("로그인 표가 다르면(계정을 바꾸는 순간) 섞어 묶지 않는다", async () => {
    const s = server(echo);
    const f = make(s);
    const YOU = jwt({ role: "authenticated", sub: "u2" });
    await Promise.all([rpc(f, "dm_summary"), rpc(f, "dm_summary", {}, {}, YOU), rpc(f, "affirm_state", {}, {}, YOU)]);
    expect(s.batches().map((b) => [(b.init!.headers as Headers).get("Authorization"), b.calls!.length])).toEqual([[ME, 1], [YOU, 2]]);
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

  it("늘 실패하는 함수가 하나 있어도 다시 물으면 나머지는 다 받는다 — 작은 묶음이 성공해도 한동안은 작게", async () => {
    vi.useFakeTimers();
    const s = server((calls) => (calls.some((c) => c.fn === "my_classes") ? json({ code: "57014", message: "느림" }, 500) : echo(calls)));
    const f = make(s);
    const ask = async (fns: string[]) => {
      const all = Promise.all(fns.map((fn) => rpc(f, fn)));
      await vi.advanceTimersByTimeAsync(100);
      return (await all).map((r, i) => [fns[i], r.ok] as const).filter(([, ok]) => !ok).map(([fn]) => fn);
    };
    const fns = PLAIN.slice(0, 20).concat("my_classes");
    const failed = await ask([...new Set(fns)]);
    expect(failed.length).toBeGreaterThan(10);
    expect(await ask(failed)).toEqual([]);
    await vi.advanceTimersByTimeAsync(SMALL_FOR_MS);
    const n = s.batches().length;
    await ask(PLAIN.filter((fn) => fn !== "my_classes").slice(0, 20));
    expect(s.batches().length).toBe(n + 1); // 한동안 뒤에는 다시 크게
  });

  it("서버가 넘친 것(503)이면 다시 물을 때도 나누지 않는다 — 요청만 늘어난다", async () => {
    const s = server(() => json({ message: "upstream" }, 503));
    const f = make(s);
    const fns = PLAIN.slice(0, 8);
    for (let i = 0; i < 2; i++) expect((await Promise.all(fns.map((fn) => rpc(f, fn)))).every((r) => r.status === 503)).toBe(true);
    expect((await rpc(f, "dm_summary")).status).toBe(503);
    expect(s.batches().map((b) => b.calls!.length)).toEqual([8, 8, 1]);
    expect(s.alone()).toEqual([]);
  });

  it("급한 것이 든 묶음이 실패하면 급한 것은 그 자리에서 하나씩 한 번 더 — 받는 쪽이 다시 묻지 않는다", async () => {
    snap.uid = null;
    const s = server(() => json({ message: "upstream" }, 503));
    const f = make(s);
    const r = await Promise.all([
      get(f, PROFILE, ONE), get(f, "user_roles?select=role&user_id=eq.u1", ONE), get(f, "member_progress?select=*&user_id=eq.u1", ONE),
      rpc(f, "get_my_workout_today"), ...PLAIN.slice(0, 5).map((fn) => rpc(f, fn)),
    ]);
    expect(r.map((x) => x.status)).toEqual([200, 200, 200, 200, 503, 503, 503, 503, 503]);
    expect(s.alone()).toHaveLength(4);
  });

  it("로그인 표가 만료됐으면(401) 요청마다 401 · 개수 읽기는 몸통 없이", async () => {
    const s = server(() => json({ code: "PGRST303", message: "JWT expired" }, 401));
    const f = make(s);
    const [a, n] = await Promise.all([rpc(f, "dm_summary"), get(f, "notifications?select=id&user_id=eq.u1&read_at=is.null", { Prefer: "count=exact" }, "HEAD")]);
    expect([a.status, n.status, await n.text()]).toEqual([401, 401, ""]);
    expect((await a.json()).code).toBe("PGRST303");
    expect(s.seen).toHaveLength(1);
  });

  it.each([
    ["빈 skip", { skip: null }], ["글자 later", { skip: [0], later: "곧" }], ["엉뚱한 later", { skip: [0], later: -5 }],
    ["만들 수 없는 상태 번호", { e: { 0: { code: "PT204", message: "" }, 1: { code: "PT099" } } }], ["숫자 오류 번호", { e: { 0: { code: 42 } } }], ["빈 e", { e: null }],
  ])("서버 답이 이상해도 끝나지 않는 요청이 없다 — %s", async (_n, odd) => {
    vi.useFakeTimers();
    const s = server((calls) => json({ r: calls.map(() => ({ ok: 1 })), e: {}, ...odd }));
    const f = make(s);
    let done = 0;
    for (const fn of ["dm_summary", "affirm_state", "market_on"]) void rpc(f, fn).then(() => done++);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(done).toBe(3);
    expect(s.batches().length).toBeLessThanOrEqual(4);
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
    expect(["42501", "42883", "23505", "57014", "53300", "53400", "08006", "25006", "40P01", "P0002", "PT402", "P0001", "22P02", undefined].map(statusForSqlState))
      .toEqual([403, 404, 409, 500, 503, 500, 503, 405, 500, 500, 402, 400, 400, 400]);
    expect(responseOf("count", 0)!.headers.get("Content-Range")).toBe("*/0");
    expect([responseOf("one", null), responseOf("rows", null), responseOf("count", null)]).toEqual([null, null, null]);
    expect([userOfJwt(ME), userOfJwt(ANON), userOfJwt(null), userOfJwt("Bearer sb_publishable_x")]).toEqual(["u1", null, null, null]);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const API = "https://db.test";
type Mod = typeof import("./serverPause");
let m: Mod;
/** 서버 · 앱 주소가 지금 답하나 */
let server: "up" | "down" | "hang";
let site: boolean;
const calls: string[] = [];

const never = (signal?: AbortSignal | null) =>
  new Promise<Response>((_, reject) => signal?.addEventListener("abort", () => reject(new DOMException("x", "AbortError"))));
const net = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  calls.push(url);
  if (url.includes("/sw.js")) {
    if (!site) throw new TypeError("Failed to fetch");
    return new Response("ok");
  }
  if (server === "hang") return never(init?.signal);
  return new Response("true", { status: server === "up" ? 200 : 521 });
});

const go = (p: string) => window.history.replaceState(null, "", p);
const shown = () => document.getElementById("server-pause");
/** 회원 화면이 보내는 요청 하나 */
const ask = (status: number | "hang" | "cut" | "abort", path = "/rest/v1/profiles?x=1") =>
  m
    .watchServer(async (_i, init) => {
      if (status === "hang") return never(init?.signal);
      if (status === "cut") throw new TypeError("Failed to fetch");
      if (status === "abort") throw new DOMException("x", "AbortError");
      return new Response("{}", { status });
    })(API + path)
    .catch(() => undefined);
const run = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubEnv("VITE_SUPABASE_URL", API);
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "k");
  vi.stubGlobal("fetch", net);
  vi.resetModules();
  m = await import("./serverPause");
  document.body.innerHTML = '<div id="root"></div>';
  server = "up";
  site = true;
  calls.length = 0;
  go("/home");
});
afterEach(() => {
  m.resetServerPause();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("「업데이트 중」 화면", () => {
  it("서버가 멈추면 덮고, 돌아오면 닫고 자료를 새로 받는다", async () => {
    const back = vi.fn();
    m.onServerBack(back);
    await ask(200);
    server = "down";
    void ask(521);
    await run(m.RECHECK_MS + 50);
    expect(shown()?.textContent).toContain("업데이트 중이에요");
    expect(document.getElementById("root")?.hasAttribute("inert")).toBe(true);
    await run(m.POLL_MS * 3);
    expect(shown()).toBeTruthy();
    server = "up";
    await run(m.POLL_MS + 2_100);
    expect(shown()).toBeNull();
    expect(document.getElementById("root")?.hasAttribute("inert")).toBe(false);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("답이 없이 매달려 있어도 알아챈다", async () => {
    await ask(200);
    server = "hang";
    void ask("hang");
    await run(m.SLOW_MS - 100);
    expect(shown()).toBeNull();
    await run(100 + m.PROBE_MS * 2 + m.RECHECK_MS + 100);
    expect(shown()).toBeTruthy();
  });

  it("요청 하나만 틀리고 서버가 멀쩡하면 켜지 않는다", async () => {
    void ask(503);
    void ask("cut");
    await run(20_000);
    expect(shown()).toBeNull();
  });

  it("잠깐 끊겼다가 두 번째 확인에서 답하면 켜지 않는다", async () => {
    server = "down";
    void ask(503);
    await run(500);
    server = "up";
    await run(20_000);
    expect(shown()).toBeNull();
  });

  it("회원 휴대폰의 인터넷이 끊긴 것이면 켜지 않는다", async () => {
    server = "down";
    site = false;
    void ask("cut");
    await run(20_000);
    expect(shown()).toBeNull();
  });

  it("신호가 약해 확인이 늦어도, 그사이 다른 요청이 통하면 켜지 않는다", async () => {
    server = "hang"; // 확인 요청만 답이 없다
    void ask("hang");
    await run(m.SLOW_MS + m.PROBE_MS);
    void ask(200);
    await run(m.RECHECK_MS + m.PROBE_MS + 500);
    expect(shown()).toBeNull();
  });

  it("함수 오류(500) · 권한(401) · 화면을 닫아 그만둔 요청 · 파일 요청은 의심하지 않는다", async () => {
    server = "down";
    void ask(500);
    void ask(401);
    void ask("abort");
    void ask(503, "/storage/v1/object/public/a.jpg");
    await run(20_000);
    expect(calls).toEqual([]);
    expect(shown()).toBeNull();
  });

  it("얼굴 키오스크에는 켜지 않는다 — 출석은 153OS 로 보낸다", async () => {
    go("/face-kiosk");
    server = "down";
    void ask(521);
    await run(20_000);
    expect(shown()).toBeNull();
  });

  it("켜자마자 멈춘 것이면 자료만 받지 않고 화면을 새로 연다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined); // jsdom 은 새로고침을 못 한다
    const back = vi.fn();
    m.onServerBack(back);
    server = "down";
    void ask(521);
    await run(m.RECHECK_MS + 50);
    expect(shown()).toBeTruthy();
    server = "up";
    await run(m.POLL_MS + 2_100);
    expect(back).not.toHaveBeenCalled();
  });

  it("확인은 늦어도 뒤에서 가던 요청이 통하면 닫고, 1분은 다시 켜지 않는다", async () => {
    await ask(200);
    server = "hang";
    void ask("hang");
    await run(m.SLOW_MS + m.PROBE_MS * 2 + m.RECHECK_MS + 100);
    expect(shown()).toBeTruthy();
    void ask(200);
    await run(m.POLL_MS + m.PROBE_MS + 2_100);
    expect(shown()).toBeNull();
    void ask("hang");
    await run(40_000);
    expect(shown()).toBeNull();
    await run(m.WEAK_COOL_MS - 40_000);
    void ask("hang");
    await run(m.SLOW_MS + m.PROBE_MS * 2 + m.RECHECK_MS + 100);
    expect(shown()).toBeTruthy();
  });

  it("켜자마자 신호가 약해 덮였다가 다른 요청이 통한 것이면 새로 열지 않는다 — 끝없이 다시 열리지 않게", async () => {
    const reload = vi.spyOn(console, "error").mockImplementation(() => undefined); // jsdom 은 새로고침을 못 해 오류를 적는다
    const back = vi.fn();
    m.onServerBack(back);
    server = "hang";
    void ask("hang");
    await run(m.SLOW_MS + m.PROBE_MS * 2 + m.RECHECK_MS + 100);
    expect(shown()).toBeTruthy();
    void ask(200);
    await run(m.POLL_MS + m.PROBE_MS + 2_100);
    expect(shown()).toBeNull();
    expect(back).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
    reload.mockRestore();
  });

  it("열려 있던 창도 함께 못 누르게 하고, 덮은 화면을 눌러도 그 창이 닫히지 않는다 · 돌아오면 그대로", async () => {
    document.body.innerHTML = '<div id="root"></div><div id="sheet"></div><div id="was" inert></div>';
    document.body.style.pointerEvents = "none"; // Radix 창이 열려 있을 때
    const outside = vi.fn();
    document.addEventListener("pointerdown", outside);
    await ask(200);
    server = "down";
    void ask(521);
    await run(m.RECHECK_MS + 50);
    const inert = () => ["root", "sheet", "was"].map((id) => document.getElementById(id)!.hasAttribute("inert"));
    expect(inert()).toEqual([true, true, true]);
    expect(shown()!.hasAttribute("inert")).toBe(false);
    expect(shown()!.style.pointerEvents).toBe("auto");
    shown()!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(outside).not.toHaveBeenCalled();
    server = "up";
    await run(m.POLL_MS + 2_100);
    expect(shown()).toBeNull();
    expect(inert()).toEqual([false, false, true]);
    document.removeEventListener("pointerdown", outside);
    document.body.style.pointerEvents = "";
  });
});

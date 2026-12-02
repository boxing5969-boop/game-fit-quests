import { describe, expect, it, vi } from "vitest";
import {
  chunkUrlsFromError,
  chunkUrlsFromFactory,
  recallFailedChunks,
  rememberFailedChunks,
  repairChunkCache,
  staticImportsOf,
  toAssetUrl,
} from "./chunkCacheRepair";

const O = "https://myboxer153.com";
const A = (name: string) => `${O}/assets/${name}`;

const js = (code: string) =>
  new Response(code, { status: 200, headers: { "content-type": "application/javascript" } });
const html = () =>
  new Response("<!doctype html><html></html>", { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });

/** 주소 → [보통 응답, 다시 받았을 때 응답] — 다시 받기(cache: reload)는 두 번째 것 */
function fakeServer(files: Record<string, { normal: () => Response; reload?: () => Response }>) {
  const calls: { url: string; cache?: RequestCache }[] = [];
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, cache: init?.cache });
    const f = files[url];
    if (!f) return html(); // 없는 파일 = SPA 규칙으로 index.html
    return init?.cache === "reload" ? (f.reload ?? f.normal)() : f.normal();
  });
  return { fn, calls };
}

describe("화면 파일 캐시 고치기 — 주소 읽기 (2026-12-03)", () => {
  it("정적 import · export from · 부수 효과 import 를 읽고, 동적 import() 는 뺀다", () => {
    const code =
      'import{r as w}from"./charts-DRMWDA_J.js";import"./side-AAA.js";export{x}from"./re-BBB.js";' +
      'const p=()=>import("./Lazy-CCC.js");const d=["assets/App-DDD.js"];import{y}from"https://cdn.example.com/z.js";';
    expect(staticImportsOf(code, A("Page-1.js"), O)).toEqual([A("charts-DRMWDA_J.js"), A("side-AAA.js"), A("re-BBB.js")]);
  });

  it("우리 주소의 /assets/*.js 만 받는다", () => {
    expect(toAssetUrl("./x.js", A("y.js"), O)).toBe(A("x.js"));
    expect(toAssetUrl("https://evil.com/assets/x.js", O, O)).toBeNull();
    expect(toAssetUrl("/src/pages/X.tsx", O, O)).toBeNull();
    expect(toAssetUrl("/goods/fleece/app.js", O, O)).toBeNull();
    expect(toAssetUrl(A("x.js?v=1"), O, O)).toBe(A("x.js"));
  });

  it("크롬 · 파이어폭스 오류 글에서 주소를 찾고, 사파리(주소 없음)는 빈 배열", () => {
    const chrome = new TypeError(`Failed to fetch dynamically imported module: ${A("MyBoxerCommunityPage-5xa04W4u.js")}`);
    chrome.stack = `TypeError: x\n    at ${A("App-B3TF0IBM.js")}:446:53946`;
    expect(chunkUrlsFromError(chrome, O)).toEqual([A("MyBoxerCommunityPage-5xa04W4u.js")]);
    expect(chunkUrlsFromError(new TypeError(`error loading dynamically imported module: ${A("X-1.js")}`), O)).toEqual([A("X-1.js")]);
    expect(chunkUrlsFromError(new TypeError("Importing a module script failed."), O)).toEqual([]);
    expect(chunkUrlsFromError(new TypeError("Failed to fetch dynamically imported module: https://evil.com/assets/a.js"), O)).toEqual([]);
  });

  it("빌드된 lazy 함수 글에서 화면 파일 주소를 찾는다(사파리용) — 개발 서버 주소는 무시", () => {
    const built = new Function('return ()=>Ce(()=>import("./MyBoxerCommunityPage-5xa04W4u.js"),__vite__mapDeps([0,1]))')();
    expect(chunkUrlsFromFactory(built, A("App-B3TF0IBM.js"), O)).toEqual([A("MyBoxerCommunityPage-5xa04W4u.js")]);
    const dev = new Function('return ()=>import("/src/pages/MyBoxerCommunityPage.tsx")')();
    expect(chunkUrlsFromFactory(dev, `${O}/src/lib/lazyWithRetry.tsx`, O)).toEqual([]);
    expect(chunkUrlsFromFactory("not a function", O, O)).toEqual([]);
  });

  it("실패한 주소를 이 창에 최대 10개 남기고 다시 꺼낸다", () => {
    sessionStorage.clear();
    rememberFailedChunks([A("a.js")]);
    rememberFailedChunks(Array.from({ length: 12 }, (_, i) => A(`n${i}.js`)));
    const got = recallFailedChunks();
    expect(got).toHaveLength(10);
    expect(got[0]).toBe(A("n0.js"));
    rememberFailedChunks([]);
    expect(recallFailedChunks()).toHaveLength(10);
  });
});

describe("화면 파일 캐시 고치기 — 다시 받기 (2026-12-03)", () => {
  it("HTML 로 캐시된 딸린 파일 하나만 다시 받아 덮는다 (대표님 크롬 NameBadge 와 같은 모양)", async () => {
    const { fn, calls } = fakeServer({
      [A("Page-1.js")]: { normal: () => js('import"./NameBadge-2.js";import{a}from"./ok-3.js";') },
      [A("ok-3.js")]: { normal: () => js("export const a=1;") },
      [A("NameBadge-2.js")]: { normal: () => html(), reload: () => js('import{z}from"./ok-3.js";') },
    });
    const r = await repairChunkCache([A("Page-1.js")], { fetchFn: fn, origin: O });
    expect(r).toEqual({ checked: 3, repaired: 1, missing: 0, offline: false });
    expect(calls.filter((c) => c.cache === "reload").map((c) => c.url)).toEqual([A("NameBadge-2.js")]);
  });

  it("다시 받아도 HTML 이면(정말 없는 옛 파일) 덮지 않고 센다", async () => {
    const { fn } = fakeServer({});
    const r = await repairChunkCache([A("Old-9.js")], { fetchFn: fn, origin: O });
    expect(r).toEqual({ checked: 1, repaired: 0, missing: 1, offline: false });
  });

  it("통신이 끊기면 던지지 않고 멈춘다", async () => {
    const fn = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    const r = await repairChunkCache([A("a.js"), A("b.js")], { fetchFn: fn, origin: O });
    expect(r.offline).toBe(true);
    expect(r.repaired).toBe(0);
  });

  it("서로 부르는 파일도 한 번씩만 · 최대 개수에서 멈춘다 · 다른 주소는 안 건드린다", async () => {
    const cyc = fakeServer({
      [A("a.js")]: { normal: () => js('import"./b.js";') },
      [A("b.js")]: { normal: () => js('import"./a.js";') },
    });
    expect((await repairChunkCache([A("a.js")], { fetchFn: cyc.fn, origin: O })).checked).toBe(2);

    const chain: Record<string, { normal: () => Response }> = {};
    for (let i = 0; i < 10; i++) chain[A(`c${i}.js`)] = { normal: () => js(`import"./c${i + 1}.js";`) };
    const ch = fakeServer(chain);
    expect((await repairChunkCache([A("c0.js")], { fetchFn: ch.fn, origin: O, max: 3 })).checked).toBe(3);

    const none = fakeServer({});
    const r = await repairChunkCache(["https://evil.com/assets/x.js", `${O}/index.html`], { fetchFn: none.fn, origin: O });
    expect(r.checked).toBe(0);
    expect(none.fn).not.toHaveBeenCalled();
  });

  it("오래 걸리면 정한 시간에 그때까지 한 것만 돌려준다", async () => {
    const fn = vi.fn(() => new Promise<Response>(() => {}));
    const t0 = Date.now();
    const r = await repairChunkCache([A("slow.js")], { fetchFn: fn, origin: O, timeoutMs: 50 });
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(r.checked).toBe(1);
    expect(r.repaired).toBe(0);
  });
});

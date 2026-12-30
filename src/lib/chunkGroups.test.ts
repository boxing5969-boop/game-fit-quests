import { describe, expect, it } from "vitest";
import { findCycle, planChunks, Tracer, type GraphApi, type ModuleLike } from "../../scripts/chunk-groups";

/** 작은 앱 — 파일 이름이 곧 주소 */
type File = { code: string; pure?: boolean; later?: string[] };
const app = (files: Record<string, File>): GraphApi => {
  const importedIds = (code: string) => [...new Set([...code.matchAll(/(?:from|import)\s*"([^"]+)"/g)].map((m) => m[1]))];
  const map = new Map<string, ModuleLike>(
    Object.entries(files).map(([id, f]) => [
      id,
      { code: f.code, importedIds: importedIds(f.code), dynamicallyImportedIds: f.later ?? [], moduleSideEffects: !f.pure },
    ]),
  );
  return { getModuleInfo: (id) => map.get(id) ?? null };
};
const icons: Record<string, File> = {
  icons: { code: 'export { default as Bell } from "bell"; export { default as Cup } from "cup"; export { default as Tv } from "tvicon";', pure: true },
  bell: { code: "export default 1;", pure: true },
  cup: { code: "export default 2;", pure: true },
  tvicon: { code: "export default 3;", pure: true },
};

describe("Tracer — 실제로 쓰는 것만 따라간다", () => {
  it("아이콘 모음에서 가져다 쓴 이름만", () => {
    const t = new Tracer(app({ ...icons, page: { code: 'import { Bell as B } from "icons"; export const x = B;' } }));
    expect([...t.reach(["page"])].sort()).toEqual(["bell", "page"]);
    expect(t.links("page")).toEqual(["bell"]);
  });
  it("모음의 모음 · export * · 가져와서 다시 내보내기도 끝까지", () => {
    const t = new Tracer(
      app({
        ...icons,
        all: { code: 'export * from "icons";', pure: true },
        again: { code: 'import { Cup } from "all"; export { Cup };', pure: true },
        page: { code: 'import { Cup } from "again"; export const x = Cup;' },
      }),
    );
    expect([...t.reach(["page"])].sort()).toEqual(["cup", "page"]);
  });
  it("통째로 쓰거나 부작용이 있는 파일은 모두 — 이름으로 먼저 쓰고 나중에 통째로 써도", () => {
    const t = new Tracer(app({ ...icons, page: { code: 'import * as I from "icons"; import { Bell } from "icons"; export const x = [I, Bell];' } }));
    expect(t.reach(["page"]).has("tvicon")).toBe(true);
    const u = new Tracer(app({ side: { code: 'import "css"; export { a } from "a";' }, css: { code: "1;" }, a: { code: "export const a = 1;" }, page: { code: 'import { a } from "side"; a;' } }));
    expect([...u.reach(["page"])].sort()).toEqual(["a", "css", "page", "side"]);
  });
});

const text = (n: number) => `export const t = "${"a".repeat(n)}";`;
const files: Record<string, File> = {
  ...icons,
  "src/main.tsx": { code: 'import "react"; import "boot";', later: ["src/App.tsx"] },
  react: { code: text(500) },
  boot: { code: "1;" },
  "src/App.tsx": {
    code: 'import "react"; import "node_modules/@supabase/x"; import "login"; import { Bell } from "icons"; Bell;',
    later: ["src/pages/HomePage.tsx", "src/pages/MissionsPage.tsx", "src/pages/LiveBoardPage.tsx", "src/pages/SignupApply.tsx"],
  },
  login: { code: "1;" },
  "node_modules/@supabase/x": { code: 'import "tslib";' },
  tslib: { code: "1;" },
  "src/pages/HomePage.tsx": { code: 'import "react"; import "card"; import "clock"; import "form"; import { Cup } from "icons"; Cup;', later: ["sheet"] },
  card: { code: 'import "motion";' },
  motion: { code: text(200) },
  clock: { code: text(200) },
  form: { code: "1;" },
  sheet: { code: 'import "clock";' },
  "src/pages/MissionsPage.tsx": { code: 'import "card"; import "video";' },
  video: { code: text(900_000) },
  "src/pages/LiveBoardPage.tsx": { code: 'import "card"; import { Tv } from "icons"; Tv;' },
  "src/pages/SignupApply.tsx": { code: 'import "form"; import "pay";' },
  pay: { code: "1;" },
};
const START = { main: "src/main.tsx", app: "src/App.tsx" };

describe("planChunks — 화면마다 덜 기다리게 묶는다", () => {
  const g = planChunks(app(files), START);
  it("첫 파일은 그대로 · 서버 도구는 쓰는 것까지 따로", () => {
    expect([g.get("react"), g.get("login"), g.get("bell"), g.get("tslib")]).toEqual(["index", "App", "App", "supabase"]);
  });
  it("홈이 쓰는 작은 조각은 홈과 한 묶음 — 이름은 든 화면 이름", () => {
    expect([g.get("src/pages/HomePage.tsx"), g.get("clock"), g.get("cup")]).toEqual(["HomePage", "HomePage", "HomePage"]);
  });
  it("한 화면만 쓰는 큰 것은 다른 화면이 받지 않게 따로", () => {
    expect(g.get("video")).toBe("MissionsPage");
    expect(g.get("card")).not.toBe("MissionsPage");
  });
  it("모아서 내보내기만 하는 파일은 이름을 주지 않는다(Rollup 이 치운다)", () => {
    expect(g.get("icons")).toBeUndefined();
  });
  it("앱 파일을 못 찾으면 멈춘다", () => {
    expect(() => planChunks(app(files), { ...START, app: "없는 파일" })).toThrow(/못 찾음/);
  });
});

/** 아무렇게나 만든 앱 — 씨앗이 같으면 늘 같은 앱 */
const randomApp = (seed: number) => {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648), s / 2147483648);
  const n = 90;
  const out: Record<string, File> = { "src/main.tsx": { code: "1;", later: ["src/App.tsx"] } };
  const pages = ["HomePage", "MissionsPage", "MessagesPage", "OfficePage", "QrCheckinPage", "SettingsPage", "OddPage", "RarePage"].map((p) => `src/pages/${p}.tsx`);
  const mods = Array.from({ length: n }, (_, i) => `m${i}`);
  mods.forEach((m, i) => {
    // 뒤 번호로만 기댄다 — 가끔 서로 기대는 짝(m3 ↔ m4)도
    const deps = mods.slice(i + 1).filter(() => rnd() < 0.05);
    if (i % 17 === 4) deps.push(mods[i - 1]);
    if (i % 17 === 3) deps.push(mods[i + 1]);
    out[m] = { code: `${deps.map((d) => `import "${d}";`).join(" ")} ${text(Math.floor(rnd() ** 4 * 200_000))}` };
  });
  pages.forEach((p, i) => (out[p] = { code: mods.filter(() => rnd() < 0.12).map((d) => `import "${d}";`).join(" "), later: i % 3 === 0 ? [mods[Math.floor(rnd() * n)]] : [] }));
  out["src/App.tsx"] = { code: 'import "m80";', later: pages };
  return { api: app(out), pages };
};

describe("planChunks — 어떤 앱이 와도", () => {
  const kb = (api: GraphApi, id: string) => ((api.getModuleInfo(id)?.code?.length ?? 0) * 0.17) / 1024;
  const waitOf = (api: GraphApi, name: (id: string) => string, page: string) => {
    const t = new Tracer(api);
    const base = t.reach(["src/main.tsx", "src/App.tsx"]);
    const ids = [...new Set([...Array.from({ length: 90 }, (_, i) => `m${i}`), page])].filter((x) => !base.has(x));
    const chunks = new Map<string, string[]>();
    for (const x of ids) chunks.set(name(x), [...(chunks.get(name(x)) ?? []), x]);
    const need = new Set([name(page)]);
    for (const c of need) for (const x of chunks.get(c) ?? []) for (const y of t.links(x)) if (!base.has(y)) need.add(name(y));
    return [...need].reduce((ms, c) => ms + 2.4 + 0.6 * (chunks.get(c) ?? []).reduce((k, x) => k + kb(api, x), 0), 0);
  };
  it.each([1, 7, 42, 2026])("서로 물리지 않고, 어느 화면도 묶기 전보다 느려지지 않는다 (씨앗 %i)", (seed) => {
    const { api, pages } = randomApp(seed);
    const g = planChunks(api, START);
    const t = new Tracer(api);
    pages.forEach((p) => t.reach([p]));
    const graph: Record<string, string[]> = {};
    for (const [id, name] of g) graph[name] = [...new Set([...(graph[name] ?? []), ...t.links(id).map((x) => g.get(x) ?? "").filter((x) => x && x !== name)])];
    expect(findCycle(graph)).toBeNull();
    // 묶기 전 = 쓰는 화면이 똑같은 것끼리
    const users = new Map<string, string>();
    const later = pages.flatMap((p) => [...(api.getModuleInfo(p)?.dynamicallyImportedIds ?? [])]);
    [...pages, ...later].forEach((p, i) => new Tracer(api).reach([p]).forEach((id) => users.set(id, `${users.get(id) ?? ""}${i},`)));
    for (const p of pages) expect(waitOf(api, (id) => g.get(id) ?? id, p)).toBeLessThanOrEqual(waitOf(api, (id) => users.get(id) ?? id, p) + 5.01);
    expect([...planChunks(api, START)]).toEqual([...g]);
  });
});

describe("findCycle", () => {
  it("서로 물린 묶음을 찾는다", () => {
    expect(findCycle({ a: ["b"], b: ["c"], c: ["b"] })).toEqual(["b", "c", "b"]);
    expect(findCycle({ a: ["b", "c"], b: ["c"], c: ["밖"] })).toBeNull();
  });
});

/**
 * 🧩 화면 파일 묶기 — 화면마다 받는 파일 수와 양을 함께 재서 가장 덜 기다리게 (2026-12-30 대표님 「렉이 없어야되 기다림도 없어야되」 · 문서 96 6단계)
 *
 *   그냥 두면 Rollup 이 「쓰는 화면이 다른 조각」마다 파일을 하나씩 만들어 홈 하나에 화면 파일이 156개였다.
 *   파일을 다 가진 휴대폰도 그 156개를 줄 세우고 하나씩 꺼내느라 홈이 0.3초쯤 늦게 떴다(휴대폰 속도로 늦춘 시험).
 *   그렇다고 크게 뭉치면 작은 화면(쪽지 · 설정)이 안 쓰는 것까지 받느라 느려진다.
 *
 *   ① 첫 파일(main · App)에 든 것은 거기에 그대로 — 모든 사람이 기다리는 양은 늘리지 않는다.
 *   ② 나머지는 「쓰는 화면이 똑같은 것」끼리 조각을 만들고, 두 조각을 합쳤을 때 화면들이 덜 기다리면 합친다(가장 이득이 큰 짝부터).
 *      기다림 = 파일 수 × FILE_MS + 양 × KB_MS, 화면마다 얼마나 자주 여는지(OPEN · NEXT)를 곱한다.
 *   ③ 어느 화면도 묶기 전보다 SLACK_MS 넘게 느려지지 않는다 — 많이 여는 화면을 빠르게 하느라 드문 화면을 희생하지 않는다.
 *   ④ 묶음끼리는 한쪽으로만 기댄다 — 서로 물리게 되는 짝은 합치지 않는다. 물리면 앱이 안 켜질 수 있다(빌드 끝에 findCycle 로 한 번 더 본다).
 *
 *   새 화면을 만들어도 여기 적을 것은 없다(적지 않은 화면은 가끔 여는 화면으로 친다). 많이 여는 화면이 생기면 OPEN · NEXT 에 이름만 더한다.
 *   아이콘 모음(lucide-react)처럼 「모아서 다시 내보내기만 하는 파일」은 가져다 쓴 이름만 따라간다(Tracer).
 */
import { parseAst } from "rollup/parseAst";

/** 휴대폰 속도(CPU 4배 늦춤 · 60ms · 30Mbps)로 잰 값 — 파일 하나를 챙기는 데 2.4ms, 1KB(gz)를 받아 읽는 데 0.6ms */
const FILE_MS = 2.4;
const KB_MS = 0.6;
const SLACK_MS = 5;

/** 앱을 켜자마자 그 화면부터 여는 정도 — 앱 아이콘 · 알림 · QR · 링크 · TV. 화면 파일 이름으로 적는다 */
const OPEN: Record<string, number> = {
  HomePage: 100, BranchManagerHome: 20, QrCheckinPage: 12, MissionsPage: 9, MyBoxerCommunityPage: 9, OfficePage: 9, SignupApply: 8,
  LiveBoardPage: 8, LoginPage: 6, MyPage: 6, HallOfFamePage: 5, MembershipPage: 5, NotificationsPage: 5, SettingsPage: 5, CharacterStudioPage: 5,
  MemberDetailPage: 5, SuperAdminDashboard: 5, SignageBoardPage: 5, MessagesPage: 3, MessageThreadPage: 3, FaceKioskPage: 3,
};
/** 앞 화면을 연 다음에 여는 정도 — 앞 화면이 받은 것은 다시 받지 않는다 */
const NEXT: Record<string, Record<string, number>> = {
  HomePage: {
    MemberOverlays: 60, ChatAssistant: 40, MissionsPage: 20, MyPage: 12, HallOfFamePage: 10, MyBoxerCommunityPage: 10,
    MembershipPage: 5, NotificationsPage: 5, SchedulerPage: 3,
  },
  BranchManagerHome: { OfficePage: 5, MemberDetailPage: 4, SuperAdminDashboard: 3, HomePage: 3 },
  OfficePage: { OpsWorkTab: 6, OpsPlanTab: 3, OpsSalesTab: 3, StrategyRoom: 3 },
  LiveBoardPage: { TvFitFrame: 8 },
};
/** 적지 않은 화면 · 화면 안에서 나중에 받는 칸 */
const OTHER_PAGE = 0.5;
const OTHER_PART = 0.1;

export interface ModuleLike {
  code: string | null;
  importedIds: readonly string[];
  dynamicallyImportedIds: readonly string[];
  moduleSideEffects?: boolean | "no-treeshake";
  isExternal?: boolean;
}
export interface GraphApi {
  getModuleInfo: (id: string) => ModuleLike | null;
}

type Node = { type: string; [k: string]: unknown };
type Named = { type: string; value?: unknown; name?: string };
/** 파일과 그 파일에서 가져다 쓰는 이름("*" = 통째로) */
type Use = [id: string, name: string];
const nameOf = (n: Named | null | undefined): string => (n?.type === "Literal" ? String(n.value) : (n?.name ?? ""));

interface Shape {
  /** 이 파일이 가져다 쓰는 것 */
  uses: Use[];
  /** 이름 그대로 넘겨주기만 하는 것 — 내보낸 이름 → 원래 자리 */
  passes: Map<string, Use>;
  /** export * from */
  stars: string[];
  /** 스스로 만든 이름 */
  own: Set<string>;
}

/** 실제로 쓰는 모듈만 따라간다 — Rollup 의 가지치기와 같은 결과에 가깝게(모자라지 않게, 조금 넉넉하게) */
export class Tracer {
  private shapes = new Map<string, Shape | null>();
  private landed = new Map<string, Use>();
  /** 통째로 쓰인 적이 있는 파일 */
  private full = new Set<string>();
  constructor(private api: GraphApi) {}

  private shape(id: string): Shape | null {
    const hit = this.shapes.get(id);
    if (hit !== undefined) return hit;
    const info = this.api.getModuleInfo(id);
    if (!info || info.isExternal || info.code == null) {
      this.shapes.set(id, null);
      return null;
    }
    const s: Shape = { uses: [], passes: new Map(), stars: [], own: new Set() };
    const body = (parseAst(info.code) as unknown as { body: Node[] }).body;
    const sourceOf = (n: Node) => (n.source as { value?: string } | null | undefined)?.value;
    const order = new Map<string, string>();
    for (const n of body) {
      const src = sourceOf(n);
      if (src != null && !order.has(src)) order.set(src, info.importedIds[order.size] ?? "");
    }
    const local = new Map<string, Use>();
    for (const n of body) {
      const from = order.get(sourceOf(n) ?? "\0") ?? "";
      const specs = (n.specifiers as Array<{ type: string; local: Named; imported?: Named; exported?: Named }> | undefined) ?? [];
      if (n.type === "ImportDeclaration") {
        if (!specs.length) s.uses.push([from, "*"]);
        for (const x of specs) {
          const want = x.type === "ImportDefaultSpecifier" ? "default" : x.type === "ImportNamespaceSpecifier" ? "*" : nameOf(x.imported);
          local.set(nameOf(x.local), [from, want]);
          s.uses.push([from, want]);
        }
      } else if (n.type === "ExportAllDeclaration") {
        if (n.exported) s.passes.set(nameOf(n.exported as Named), [from, "*"]);
        else s.stars.push(from);
      } else if (n.type === "ExportNamedDeclaration") {
        for (const x of specs) {
          const out = nameOf(x.exported);
          const via: Use | undefined = n.source ? [from, nameOf(x.local)] : local.get(nameOf(x.local));
          if (via) s.passes.set(out, via);
          else s.own.add(out);
        }
        const d = n.declaration as { id?: Named; declarations?: Array<{ id: Named }> } | null;
        if (d?.id) s.own.add(nameOf(d.id));
        for (const v of d?.declarations ?? []) if (v.id.name) s.own.add(v.id.name);
      } else if (n.type === "ExportDefaultDeclaration") s.own.add("default");
    }
    this.shapes.set(id, s);
    return s;
  }

  private find(id: string, name: string, seen = new Set<string>()): Use | null {
    if (seen.has(id)) return null;
    seen.add(id);
    const s = this.shape(id);
    if (!s) return null;
    if (s.own.has(name)) return [id, name];
    const p = s.passes.get(name);
    if (p) return p;
    for (const f of s.stars) if (name !== "default" && this.find(f, name, seen)) return [f, name];
    return null;
  }

  /** 부작용이 없는 파일이 넘겨주기만 하는 이름이면 → 그 파일은 건너뛰고 원래 자리로 */
  private land([id, name]: Use): Use {
    const key = `${id}\0${name}`;
    const hit = this.landed.get(key);
    if (hit) return hit;
    let at: Use = [id, name];
    for (let hop = 0; hop < 50 && at[1] !== "*" && this.api.getModuleInfo(at[0])?.moduleSideEffects === false; hop++) {
      const next = this.find(at[0], at[1]);
      if (!next || next[0] === at[0]) break;
      at = next;
    }
    this.landed.set(key, at);
    return at;
  }

  /** 이 파일이 끌고 오는 것 — 통째로 쓰였으면 넘겨주는 것까지 */
  private pulls(id: string, passes: boolean): Use[] {
    const s = this.shape(id);
    if (!s) return passes ? [] : (this.api.getModuleInfo(id)?.importedIds ?? []).map((x): Use => [x, "*"]);
    return (passes ? [...s.passes.values(), ...s.stars.map((f): Use => [f, "*"])] : s.uses).map((u) => this.land(u));
  }

  /** 이 파일들을 열면 함께 받게 되는 모든 파일(나중에 받는 것은 빼고) */
  reach(roots: Iterable<string>): Set<string> {
    const got = new Set<string>();
    const whole = new Set<string>();
    const todo = [...roots].map((r): Use => [r, "*"]);
    while (todo.length) {
      const [id, name] = todo.pop() as Use;
      const info = this.api.getModuleInfo(id);
      if (!info || info.isExternal) continue;
      if (!got.has(id)) {
        got.add(id);
        todo.push(...this.pulls(id, false));
      }
      if ((name === "*" || info.moduleSideEffects !== false) && !whole.has(id)) {
        whole.add(id);
        this.full.add(id);
        todo.push(...this.pulls(id, true));
      }
    }
    return got;
  }

  /** 이 파일이 바로 기대는 파일들 — reach 를 다 돌린 뒤에 쓴다 */
  links(id: string): string[] {
    return [...this.pulls(id, false), ...(this.full.has(id) ? this.pulls(id, true) : [])].map(([x]) => x);
  }
}

const SUPABASE = /node_modules\/(@supabase|@lovable\.dev)\//;
const fileName = (id: string) => id.replace(/[?#].*$/, "").replace(/^.*[/\\]/, "").replace(/\.\w+$/, "");
/** 눌러 담은(min + gz) 크기 어림 — 설명 글은 빼고, 한글은 한 글자가 코드 글자보다 훨씬 무겁다(실제 묶음과 맞춰 본 값) */
const kbOf = (code: string | null) => {
  const text = (code ?? "").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$|^\s+/gm, "");
  const hangul = text.match(/[\u3131-\uD79D]/g)?.length ?? 0;
  return ((text.length - hangul) * 0.17 + hangul * 1.3) / 1024;
};

/** 함께 받는 모듈 한 덩이 */
interface Piece {
  ids: string[];
  kb: number;
  /** 화면 번호 → 그 화면이 이 덩이를 받으면 1 (덩이가 기대는 덩이도 함께 받는다) */
  by: Uint8Array;
}

export interface PlanConfig {
  /** 앱을 켜는 파일 */
  main: string;
  app: string;
  open?: Record<string, number>;
  next?: Record<string, Record<string, number>>;
}

/** 모듈 → 묶음 이름. 여기 없는 모듈은 Rollup 이 나눈다 */
export function planChunks(api: GraphApi, { main, app, open = OPEN, next = NEXT }: PlanConfig): Map<string, string> {
  for (const f of [main, app]) if (!api.getModuleInfo(f)) throw new Error(`chunk-groups: 파일을 못 찾음 — ${f}`);
  const t = new Tracer(api);
  const out = new Map<string, string>();
  const put = (ids: Iterable<string>, name: string) => {
    for (const id of ids) if (!out.has(id)) out.set(id, name);
  };
  put(t.reach([main]), "index");
  const inApp = t.reach([app]);
  // 서버 도구(supabase)는 자주 안 바뀌어 따로 — 그 도구가 쓰는 것까지 함께(App 과 서로 물리지 않게)
  put(t.reach([...inApp].filter((id) => SUPABASE.test(id))), "supabase");
  put(inApp, "App");

  // 나중에 받는 화면 · 칸을 모두 찾는다 — 누가 부르는지도 함께
  const pages: Array<{ id: string; ids: Set<string>; from: Set<number> }> = [];
  const indexOf = new Map<string, number>();
  const look = (ids: Iterable<string>, from: number) => {
    for (const id of ids)
      for (const d of api.getModuleInfo(id)?.dynamicallyImportedIds ?? []) {
        if (out.has(d) || !api.getModuleInfo(d)) continue;
        if (!indexOf.has(d)) {
          indexOf.set(d, pages.length);
          pages.push({ id: d, ids: t.reach([d]), from: new Set() });
        }
        pages[indexOf.get(d) as number].from.add(from);
      }
  };
  look([...out.keys()], -1);
  for (let i = 0; i < pages.length; i++) look(pages[i].ids, i);

  // 여는 길 — 켜자마자(after −1), 앞 화면을 연 다음, 화면 안에서 나중에 받는 칸은 그 화면 다음
  const trips: Array<{ page: number; after: number; w: number }> = [];
  const named = pages.map((p) => fileName(p.id));
  const fronts = Object.keys(next).map((n) => named.indexOf(n)).filter((i) => i >= 0);
  pages.forEach((p, page) => {
    const route = /\/pages\//.test(p.id);
    const other = route ? OTHER_PAGE : OTHER_PART;
    const after = new Set([...p.from].filter((f) => f >= 0 && f !== page));
    if (p.from.has(-1)) {
      if (route) trips.push({ page, after: -1, w: open[named[page]] ?? other });
      fronts.forEach((f) => f !== page && after.add(f));
    }
    after.forEach((f) => trips.push({ page, after: f, w: next[named[f]]?.[named[page]] ?? other }));
  });

  // 쓰는 화면이 똑같은 것끼리 한 덩이 — 기대는 쪽은 늘 쓰는 화면이 같거나 더 적어서 처음에는 서로 물릴 수 없다
  const bySign = new Map<string, Piece>();
  const at = new Map<string, Piece>();
  for (const p of pages)
    for (const id of p.ids) {
      if (out.has(id) || at.has(id)) continue;
      const by = Uint8Array.from(pages, (q) => (q.ids.has(id) ? 1 : 0));
      const sign = by.join("");
      const piece = bySign.get(sign) ?? { ids: [], kb: 0, by };
      bySign.set(sign, piece);
      piece.ids.push(id);
      piece.kb += kbOf(api.getModuleInfo(id)?.code ?? null);
      at.set(id, piece);
    }
  const links = new Map<Piece, Set<Piece>>([...bySign.values()].map((p) => [p, new Set()]));
  for (const [id, p] of at)
    for (const x of t.links(id)) {
      const to = at.get(x);
      if (to && to !== p) links.get(p)?.add(to);
    }

  /** 이 덩이를 받으면 따라오는 덩이 모두 */
  let belowMemo = new Map<Piece, Set<Piece>>();
  const below = (p: Piece): Set<Piece> => {
    const hit = belowMemo.get(p);
    if (hit) return hit;
    const all = new Set(links.get(p));
    for (const x of all) for (const y of links.get(x) ?? []) all.add(y);
    belowMemo.set(p, all);
    return all;
  };
  /** 다른 덩이를 거쳐 닿으면 합쳤을 때 서로 물린다 */
  const tangled = (a: Piece, b: Piece) => [...below(a)].some((z) => z !== b && below(z).has(b));

  const wait = (kb: number) => FILE_MS + KB_MS * kb;
  type Trip = (typeof trips)[number];
  const loads = (by: Uint8Array, { page, after }: Trip) => by[page] === 1 && !(after >= 0 && by[after] === 1);
  const either = (x: Uint8Array, y: Uint8Array) => x.map((v, i) => v | y[i]);
  /** 합치면 줄어드는 기다림(ms × 무게) — 따라오는 덩이는 빼고 본 가장 좋은 경우 */
  const hope = (a: Piece, b: Piece) => {
    let g = 0;
    for (const x of trips) {
      const la = loads(a.by, x);
      const lb = loads(b.by, x);
      if (!la && !lb) continue;
      if (la) g += x.w * wait(a.kb);
      if (lb) g += x.w * wait(b.kb);
      if (!(x.after >= 0 && (a.by[x.after] || b.by[x.after]))) g -= x.w * wait(a.kb + b.kb);
    }
    return g;
  };
  /** 길마다 늘어나는 기다림(ms, 줄면 음수) — a 만 받던 화면은 이제 b 와 b 가 기대는 덩이까지 받는다 */
  const change = (a: Piece, b: Piece, by: Uint8Array) => {
    const more = trips.map((x) => (loads(by, x) ? wait(a.kb + b.kb) : 0) - (loads(a.by, x) ? wait(a.kb) : 0) - (loads(b.by, x) ? wait(b.kb) : 0));
    for (const z of new Set([...below(a), ...below(b)])) {
      if (z === a || z === b || by.every((v, i) => v <= z.by[i])) continue;
      const wider = either(z.by, by);
      trips.forEach((x, i) => (more[i] += ((loads(wider, x) ? 1 : 0) - (loads(z.by, x) ? 1 : 0)) * wait(z.kb)));
    }
    return more;
  };

  /** 길마다 묶기 전보다 얼마나 빨라졌나 + SLACK_MS — 이보다 더 늘어나는 길이 생기면 합치지 않는다 */
  const spare = trips.map(() => SLACK_MS);
  // 이득이 큰 짝부터 한 바퀴씩, 더 합칠 것이 없을 때까지
  for (let merged = true; merged; ) {
    merged = false;
    const list = [...links.keys()];
    const pairs = list.flatMap((a, i) => list.slice(i + 1).map((b) => ({ a, b, g: hope(a, b) }))).filter((x) => x.g > 0);
    for (const { a, b } of pairs.sort((x, y) => y.g - x.g)) {
      if (!links.has(a) || !links.has(b)) continue; // 이번 바퀴에 벌써 합쳐졌다
      const by = either(a.by, b.by);
      const more = change(a, b, by);
      if (more.reduce((n, d, i) => n + d * trips[i].w, 0) >= 0 || more.some((d, i) => d > 0 && d > spare[i]) || tangled(a, b) || tangled(b, a)) continue;
      merged = true;
      more.forEach((d, i) => (spare[i] -= d));
      const c: Piece = { ids: [...a.ids, ...b.ids], kb: a.kb + b.kb, by };
      const to = new Set([...below(a), ...below(b)]);
      for (const z of to) if (z !== a && z !== b) z.by = either(z.by, by);
      const near = new Set([...(links.get(a) ?? []), ...(links.get(b) ?? [])]);
      for (const x of [a, b]) {
        near.delete(x);
        links.delete(x);
      }
      for (const near2 of links.values()) if ([near2.delete(a), near2.delete(b)].some(Boolean)) near2.add(c);
      links.set(c, near);
      belowMemo = new Map();
    }
  }

  // 이름 = 든 화면 가운데 가장 많이 여는 것, 화면이 없으면 가장 큰 파일
  const weight = new Map(pages.map((p, i) => [p.id, open[named[i]] ?? (/\/pages\//.test(p.id) ? OTHER_PAGE : OTHER_PART)]));
  const taken = new Set(out.values());
  for (const p of links.keys()) {
    const lead = p.ids.reduce((x, y) => {
      const d = (weight.get(y) ?? 0) - (weight.get(x) ?? 0) || (api.getModuleInfo(y)?.code?.length ?? 0) - (api.getModuleInfo(x)?.code?.length ?? 0);
      return d > 0 ? y : x;
    });
    const base = fileName(lead).replace(/[^\w-]+/g, "") || "part";
    let name = base;
    for (let n = 2; taken.has(name); n++) name = `${base}-${n}`;
    taken.add(name);
    put(p.ids, name);
  }
  return out;
}

/** 묶음끼리 서로 물렸는지 — 물리면 앱이 안 켜질 수 있어 빌드를 멈춘다 */
export function findCycle(chunks: Record<string, readonly string[]>): string[] | null {
  const state = new Map<string, 1 | 2>();
  const path: string[] = [];
  const visit = (f: string): string[] | null => {
    if (state.get(f) === 2 || !(f in chunks)) return null;
    if (state.get(f) === 1) return [...path.slice(path.indexOf(f)), f];
    state.set(f, 1);
    path.push(f);
    for (const n of chunks[f]) {
      const hit = visit(n);
      if (hit) return hit;
    }
    path.pop();
    state.set(f, 2);
    return null;
  };
  for (const f of Object.keys(chunks)) {
    const hit = visit(f);
    if (hit) return hit;
  }
  return null;
}

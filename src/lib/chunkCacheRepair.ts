/**
 * 화면 파일 캐시 고치기 (2026-12-03 대표님 「해줘」 · docs/features/43)
 *
 * 왜 필요한가:
 *   운영 주소(myboxer153.com)는 .js 파일에 4시간 캐시(max-age=14400)를 붙인다.
 *   배포가 퍼지는 사이 아직 없는 화면 파일을 부르면 SPA 규칙 때문에 index.html(HTML)이 오는데,
 *   그 HTML 도 4시간 동안 그 .js 주소로 브라우저에 남는다.
 *   → 화면을 못 띄우고, 새로고침해도(화면 파일은 4시간 동안 검증 없이 캐시에서 꺼냄) 그대로다.
 *   12/2 밤 커뮤니티 배포 뒤 대표님 PC 크롬에서 실제로 겪었다(NameBadge 파일 하나가 HTML).
 *
 * 어떻게 고치나:
 *   못 받은 화면 파일에서 시작해 딸린 파일(정적 import)을 따라가며,
 *   캐시에 JS 가 아닌 것(HTML)으로 남은 파일만 fetch(…, { cache: "reload" }) 로 다시 받아 같은 캐시 칸을 덮는다.
 *   그다음 새로고침하면 뜬다. 정말 없는 파일(옛 화면을 연 탭)이면 덮을 게 없고, 새로고침이 새 index 를 받는다.
 *
 * 지키는 것:
 *   · 우리 주소의 /assets/*.js 만 건드린다(다른 사이트 · 다른 경로는 무시)
 *   · 많아야 150개 · 6초 — 실패 길에서만 돈다(평소엔 안 돈다)
 *   · 통신이 끊겼으면(fetch 가 던지면) 바로 멈춘다 — 새로고침은 부르는 쪽이 정한다
 */

/** 모듈로 읽힐 수 있는 응답(브라우저는 JS 종류가 아니면 모듈로 안 읽는다) */
const JS_TYPE = /javascript|ecmascript/i;

/** 우리 화면 파일 경로 — 빌드가 /assets/ 아래 해시 이름으로 만든다 */
const ASSET_PATH = /^\/assets\/[^?#]+\.js$/;

/** 정적 import · export from · 부수 효과 import — import("…") 처럼 괄호가 붙은 동적 import 는 뺀다 */
const STATIC_IMPORT = /(?:\bfrom|\bimport)\s*["'](\.{1,2}\/[^"'\s]+?\.js)["']/g;

/** 동적 import 주소 — lazy(() => import("./X-해시.js")) 의 "./X-해시.js" */
const DYNAMIC_IMPORT = /\bimport\(\s*["'`](\.{1,2}\/[^"'`\s]+?\.js)["'`]\s*\)/g;

/** 오류 글 속 주소 — 크롬 "Failed to fetch dynamically imported module: https://…/assets/X.js" · 파이어폭스도 비슷 */
const URL_IN_TEXT = /https?:\/\/[^\s"'`()<>]+?\.js(?=[\s"'`()<>]|$)/g;

const SESSION_KEY = "mb153:chunk-fail";

const currentOrigin = (): string => {
  try {
    return window.location.origin;
  } catch {
    return "";
  }
};

/** 우리 /assets/*.js 주소면 절대 주소로, 아니면 null */
export function toAssetUrl(raw: string, base: string, origin: string = currentOrigin()): string | null {
  try {
    const u = new URL(raw, base);
    if (!origin || u.origin !== origin) return null;
    if (!ASSET_PATH.test(u.pathname)) return null;
    return `${u.origin}${u.pathname}`;
  } catch {
    return null;
  }
}

const uniq = (xs: string[]): string[] => [...new Set(xs)];

/** 모듈 글에서 정적으로 딸린 파일 주소들 (base = 그 모듈 주소) */
export function staticImportsOf(code: string, base: string, origin: string = currentOrigin()): string[] {
  const out: string[] = [];
  for (const m of code.matchAll(STATIC_IMPORT)) {
    const u = toAssetUrl(m[1], base, origin);
    if (u) out.push(u);
  }
  return uniq(out);
}

/** 오류에 적힌 화면 파일 주소 (사파리는 주소를 안 적는다 → 빈 배열) */
export function chunkUrlsFromError(e: unknown, origin: string = currentOrigin()): string[] {
  const text = e instanceof Error ? `${e.message}\n${e.stack ?? ""}` : String(e ?? "");
  const out: string[] = [];
  for (const m of text.matchAll(URL_IN_TEXT)) {
    const u = toAssetUrl(m[0], origin || "http://invalid", origin);
    if (u) out.push(u);
  }
  return uniq(out);
}

/** lazy 화면을 부르는 함수 글에서 화면 파일 주소 — 사파리에서도 된다(빌드된 글엔 "./X-해시.js" 가 그대로 있다) */
export function chunkUrlsFromFactory(factory: unknown, base: string, origin: string = currentOrigin()): string[] {
  if (typeof factory !== "function") return [];
  let src = "";
  try {
    src = Function.prototype.toString.call(factory);
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const m of src.matchAll(DYNAMIC_IMPORT)) {
    const u = toAssetUrl(m[1], base, origin);
    if (u) out.push(u);
  }
  return uniq(out);
}

/** 실패한 화면 파일 주소를 이 창에 잠깐 남긴다 — 「잠깐 연결이 끊겼어요」 새로고침 단추가 다시 쓴다 */
export function rememberFailedChunks(urls: string[]): void {
  if (!urls.length) return;
  try {
    const prev = recallFailedChunks();
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(uniq([...urls, ...prev]).slice(0, 10)));
  } catch {
    /* 저장 공간을 못 쓰는 창 */
  }
}

export function recallFailedChunks(): string[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export interface RepairResult {
  /** 살펴본 파일 수 */
  checked: number;
  /** HTML 로 남아 있던 것을 새 파일로 덮은 수 */
  repaired: number;
  /** 다시 받아도 JS 가 아닌 수 — 정말 없는 파일(옛 화면) */
  missing: number;
  /** 통신이 끊겨 멈췄는지 */
  offline: boolean;
}

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

const isJs = (r: Response): boolean => r.ok && JS_TYPE.test(r.headers.get("content-type") || "");

/**
 * 시작 주소들에서 정적 import 를 따라가며 HTML 로 캐시된 화면 파일만 다시 받는다.
 * 던지지 않는다. 시간이 넘으면 그때까지 한 것만 돌려준다.
 */
export async function repairChunkCache(
  starts: string[],
  opts: { max?: number; timeoutMs?: number; fetchFn?: FetchFn; origin?: string } = {},
): Promise<RepairResult> {
  const origin = opts.origin ?? currentOrigin();
  const max = opts.max ?? 150;
  const timeoutMs = opts.timeoutMs ?? 6000;
  const fetchFn: FetchFn =
    opts.fetchFn ?? ((input, init) => (typeof fetch === "function" ? fetch(input, init) : Promise.reject(new Error("no fetch"))));
  const result: RepairResult = { checked: 0, repaired: 0, missing: 0, offline: false };

  const seen = new Set<string>();
  let layer = uniq(starts.map((s) => toAssetUrl(s, origin || "http://invalid", origin)).filter((x): x is string => !!x));

  const visit = async (url: string): Promise<string[]> => {
    let res: Response;
    try {
      res = await fetchFn(url, { credentials: "same-origin" });
      if (!isJs(res)) {
        res = await fetchFn(url, { cache: "reload", credentials: "same-origin" });
        if (!isJs(res)) {
          result.missing++;
          return [];
        }
        result.repaired++;
      }
      const code = await res.text();
      return staticImportsOf(code, url, origin);
    } catch {
      result.offline = true;
      return [];
    }
  };

  const work = (async () => {
    while (layer.length && !result.offline && result.checked < max) {
      const batch = layer.filter((u) => !seen.has(u)).slice(0, max - result.checked);
      batch.forEach((u) => seen.add(u));
      result.checked += batch.length;
      const next = (await Promise.all(batch.map(visit))).flat();
      layer = uniq(next).filter((u) => !seen.has(u));
    }
  })();

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, timeoutMs);
  });
  await Promise.race([work.catch(() => undefined), timeout]);
  if (timer) clearTimeout(timer);
  return result;
}

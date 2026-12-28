/**
 * ⏱️ 회원 폰의 실제 속도 — 홈이 뜬 뒤 하루 한 번 숫자만 서버에 남긴다 (2026-12-23 · 문서 96 3단계)
 *
 *   보내는 것: 앱 · 홈이 그려진 시각(ms), 홈 DB 요청이 끝난 시각과 개수, 폰/태블릿/PC, iOS/안드로이드, 통신 종류,
 *   업데이트 직후 첫 열기인지. 이름 · 아이디 · 전화번호 · 주소(URL)는 보내지 않는다.
 *   화면이 가려진 채 열린 날(백그라운드 탭)은 숫자가 틀리므로 보내지 않는다.
 *   하루 한 번 + 업데이트 직후 열기 한 번 · 서버도 같은 날 같은 회원은 한 번만 받는다(log_app_speed).
 */

export type Device = "phone" | "tablet" | "pc";
export type Os = "ios" | "android" | "other";

export interface SpeedSample {
  device: Device;
  os: Os;
  net: string | null;
  after_update: boolean;
  app_ms: number | null;
  home_ms: number | null;
  db_ms: number | null;
  db_n: number;
}

const DAY_KEY = "mb153:speed-day";
const VER_KEY = "mb153:speed-ver";
const DB_RE = /\/(rest|functions)\/v1\//;

export function deviceOf(ua: string): { device: Device; os: Os } {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && /Mobile/.test(ua));
  const android = /Android/.test(ua);
  const os: Os = ios ? "ios" : android ? "android" : "other";
  if (/iPad|Tablet/.test(ua) || (android && !/Mobile/.test(ua))) return { device: "tablet", os };
  if (/iPhone|iPod|Mobi|Android/.test(ua)) return { device: "phone", os };
  return { device: "pc", os };
}

/** 지금 화면을 이루는 앱 파일 이름(배포마다 바뀐다) — 지난번과 다르면 업데이트 직후 첫 열기 */
export function bootFileOf(doc: Document): string | null {
  const s = doc.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]');
  return s ? (s.src.split("/").pop() ?? null) : null;
}

const kstDay = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);

/** 성능 기록에서 숫자만 뽑는다 — 홈 표시 뒤 3초 안에 시작한 DB 요청까지만 홈 요청으로 친다 */
export function collect(perf: Pick<Performance, "getEntriesByName" | "getEntriesByType">): Omit<SpeedSample, "device" | "os" | "net" | "after_update"> {
  const at = (n: string) => {
    const e = perf.getEntriesByName(n)[0];
    return e ? Math.round(e.startTime) : null;
  };
  const home = at("mb153:home");
  const cut = (home ?? 0) + 3000;
  const db = (perf.getEntriesByType("resource") as PerformanceResourceTiming[]).filter(
    (r) => DB_RE.test(r.name) && r.startTime <= cut,
  );
  const end = db.length ? Math.round(Math.max(...db.map((r) => r.responseEnd))) : null;
  return { app_ms: at("mb153:app"), home_ms: home, db_ms: end, db_n: Math.min(db.length, 500) };
}

type Rpc = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<unknown> };

/** 화면이 처음부터 보이는 채였는지 — 앱이 켜질 때 한 번 기록 */
let hiddenSeen = typeof document !== "undefined" && document.visibilityState !== "visible";
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") hiddenSeen = true;
  });
}

export async function sendSpeedSample(client: Rpc): Promise<void> {
  try {
    if (hiddenSeen) return;
    const ls = window.localStorage;
    const now = Date.now();
    const today = kstDay(now);
    const file = bootFileOf(document);
    const prevFile = ls.getItem(VER_KEY);
    if (file) ls.setItem(VER_KEY, file);
    const afterUpdate = !!(file && prevFile && prevFile !== file);
    const sentDay = ls.getItem(DAY_KEY);
    if (!afterUpdate && sentDay === today) return;
    const nums = collect(performance);
    // 로그인해 둔 채 홈으로 켠 날만(main.tsx 표시) — 다른 화면에서 켜고 나중에 홈으로 온 날은 숫자가 섞인다.
    // 처음엔 「홈까지 5초 넘으면 빼기」로 걸렀는데, 정말 느린 폰까지 빠져서 바꿨다 (2026-12-23 4단계)
    // 15초 넘으면 지도진이 관리 화면에 먼저 들렀다 온 것으로 본다.
    if (nums.home_ms == null || nums.app_ms == null || nums.home_ms - nums.app_ms > 15_000) return;
    if (nums.app_ms > 60_000) return; // 켜다가 휴대폰이 잠든 경우
    if (!performance.getEntriesByName("mb153:start-home").length) return;
    const { device, os } = deviceOf(navigator.userAgent);
    const conn = (navigator as Navigator & { connection?: { effectiveType?: string } }).connection;
    const sample: SpeedSample = { device, os, net: conn?.effectiveType ?? null, after_update: afterUpdate, ...nums };
    if (!afterUpdate) ls.setItem(DAY_KEY, today);
    await client.rpc("log_app_speed", { p: sample });
  } catch {
    /* 속도 기록은 못 남겨도 그대로 */
  }
}

/**
 * 「업데이트 중」 화면 — 서버가 멈춘 동안 앱 전체를 덮고, 돌아오면 저절로 연다
 *   (2026-12-30 대표님 「멈출때 업데이트중이라고만 보일수있게하자」 · 문서 108)
 *
 * 켜는 조건이 까다롭다 — 잘못 켜지면 멀쩡한 앱을 가리기 때문:
 *   ① 서버 요청 하나가 「서버가 없다」는 답(502 · 503 · 52x …)을 받거나 · 끊기거나 · SLOW_MS 넘게 답이 없으면 의심한다
 *   ② 가벼운 확인(db_health_ping)을 두 번 보내 **두 번 다** 실패하고
 *   ③ 그때마다 우리 앱 주소(Cloudflare)는 열려야 한다 — 회원 휴대폰의 인터넷이 끊긴 것이면 켜지 않는다
 *   ④ 확인하는 사이 다른 요청이 하나라도 통하면 켜지 않는다 — 신호가 약해 확인만 늦은 것
 * 켜진 뒤에는 POLL_MS 마다 확인해서 답이 오면(또는 뒤에서 가던 다른 요청이 통하면) 닫는다. 쓰던 화면은 그대로 두고 자료만 새로 받고(onServerBack),
 * 켜자마자 멈춘 것이거나 TV 면 화면을 새로 연다.
 * 얼굴 키오스크는 빼 둔다 — 출석은 153OS 로 보내서 우리 서버가 멈춰도 된다.
 * React 없이 그린다 — 앱이 덜 떴거나 오류 화면이어도 보이게.
 */
import { isSignageRoute } from "@/lib/displayMode";

type FetchFn = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export const SLOW_MS = 5_000;
export const PROBE_MS = 4_000;
export const RECHECK_MS = 1_500;
export const POLL_MS = 3_000;
/** 이만큼 넘게 멈춰 있으면 둘째 줄을 바꾼다 */
export const LONG_MS = 5 * 60_000;
/** 의심했다가 아니었으면 이만큼은 다시 묻지 않는다 */
export const COOL_MS = 5_000;
/** 확인은 늦는데 다른 요청이 통해서 닫았으면(신호가 약한 곳) 이만큼은 다시 켜지 않는다 — 켜졌다 닫혔다 하지 않게 */
export const WEAK_COOL_MS = 60_000;

/** 서버가 아예 답을 못 할 때의 상태 번호 — 500 은 함수 하나의 오류라 뺀다 */
const DOWN = new Set([502, 503, 504, 520, 521, 522, 523, 524, 525, 526, 530, 540, 544]);

const API = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

let everOk = false;
/** 마지막으로 요청이 통한 때 */
let lastOk = 0;
let okAtShow = false;
let checking = false;
let coolUntil = 0;
let el: HTMLElement | null = null;
/** 덮는 동안 못 누르게 해 둔 것들 — 창(Radix)은 #root 밖에 뜨므로 body 바로 아래를 모두 */
let locked: Element[] = [];
const backs = new Set<() => void>();

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

const timed = async (url: string, init: RequestInit): Promise<Response | null> => {
  const stop = new AbortController();
  const t = setTimeout(() => stop.abort(), PROBE_MS);
  try {
    return await fetch(url, { ...init, cache: "no-store", signal: stop.signal });
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
};

/** 서버가 답하나 — DB 까지 다녀오는 가장 가벼운 함수(select true) */
const serverAlive = async () => {
  const r = await timed(`${API}/rest/v1/rpc/db_health_ping`, {
    method: "POST",
    headers: { apikey: KEY ?? "", authorization: `Bearer ${KEY ?? ""}`, "content-type": "application/json" },
    body: "{}",
  });
  return !!r && r.status < 500;
};

/** 이 휴대폰의 인터넷은 되나 — 앱 주소가 열리는지 */
const siteAlive = async () => {
  if (navigator.onLine === false) return false;
  // 파일을 앱 안에 넣은 설치형 앱(https://localhost · capacitor://)은 인터넷이 없어도 자기 파일로 답한다 → 진짜 주소로 묻는다
  const inApp = !location.protocol.startsWith("http") || location.hostname === "localhost";
  const base = inApp ? "https://myboxer153.com" : "";
  return !!(await timed(`${base}/sw.js?up=${Date.now()}`, { mode: "no-cors" }));
};

const isTv = () => isSignageRoute(window.location.pathname);
const skip = () => !API || typeof document === "undefined" || window.location.pathname.startsWith("/face-kiosk");

/** 서버가 이상하다는 낌새 — 정말 멈췄는지 확인하고 그럴 때만 덮는다 */
export async function suspectServer() {
  if (checking || el || skip() || Date.now() < coolUntil) return;
  checking = true;
  const since = Date.now();
  try {
    for (let i = 0; i < 2; i++) {
      if (i) await wait(RECHECK_MS);
      if ((await serverAlive()) || !(await siteAlive()) || lastOk > since) {
        coolUntil = Date.now() + COOL_MS;
        return;
      }
    }
    if (document.visibilityState !== "hidden") show();
    else document.addEventListener("visibilitychange", () => void suspectServer(), { once: true }); // 앱으로 돌아오면 그때 다시
  } finally {
    checking = false;
  }
}

/** supabase 요청을 지켜본다 (integrations/supabase/client.ts) — 답은 그대로 돌려준다 */
export function watchServer(base: FetchFn): FetchFn {
  return (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!/\/(rest|auth)\/v1\//.test(url)) return base(input, init);
    const slow = setTimeout(() => void suspectServer(), SLOW_MS);
    return base(input, init).then(
      (res) => {
        clearTimeout(slow);
        if (DOWN.has(res.status)) void suspectServer();
        else {
          everOk = true;
          lastOk = Date.now();
        }
        return res;
      },
      (err) => {
        clearTimeout(slow);
        if ((err as { name?: string } | null)?.name !== "AbortError") void suspectServer();
        throw err;
      },
    );
  };
}

/** 서버가 돌아왔을 때 할 일(자료 새로 받기) */
export const onServerBack = (fn: () => void) => {
  backs.add(fn);
  return () => void backs.delete(fn);
};

const LOGO =
  '<svg viewBox="0 0 1000 420" fill="currentColor" aria-hidden="true" font-family="\'Arial Black\',\'Helvetica Neue\',Arial,sans-serif" font-weight="900" text-anchor="middle"><text x="500" y="250" font-size="280" letter-spacing="12">153</text><text x="500" y="360" font-size="68" letter-spacing="22">BOXING GYM</text></svg>';

function show() {
  const tv = isTv();
  const dark = tv || document.documentElement.classList.contains("dark");
  okAtShow = everOk;
  el = document.createElement("div");
  el.id = "server-pause";
  el.setAttribute("role", "alertdialog");
  el.setAttribute("aria-label", "업데이트 중이에요");
  el.style.cssText = `position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;text-align:center;pointer-events:auto;background:${dark ? "#0b0f17" : "#f2f4f6"};color:${dark ? "#fff" : "#14181d"}`;
  const logo = document.createElement("div");
  logo.style.cssText = `width:${tv ? "420px" : "clamp(130px,36vw,200px)"};opacity:.9`;
  logo.innerHTML = LOGO;
  const title = document.createElement("p");
  title.textContent = "업데이트 중이에요";
  title.style.cssText = `margin:${tv ? "40px 0 0" : "20px 0 0"};font-size:${tv ? "72px" : "22px"};font-weight:800;line-height:1.3`;
  const sub = document.createElement("p");
  sub.dataset.sub = "";
  sub.textContent = "잠시 뒤 저절로 다시 열려요";
  sub.style.cssText = `margin:${tv ? "16px 0 0" : "8px 0 0"};font-size:${tv ? "38px" : "15px"};line-height:1.5;opacity:.65`;
  el.append(logo, title, sub);
  // 뒤에 열려 있던 창이 「바깥을 눌렀다」고 보고 닫히지 않게 — 쓰던 글이 사라진다 (창이 떠 있으면 body 의 누르기가 꺼져 있어 위에서 pointer-events 도 켠다)
  for (const type of ["pointerdown", "mousedown", "touchstart", "click"]) el.addEventListener(type, (e) => e.stopPropagation());
  locked = [...document.body.children].filter((x) => !x.hasAttribute("inert")); // 뒤에 있는 단추가 눌리지 않게
  for (const x of locked) x.setAttribute("inert", "");
  document.body.appendChild(el);
  void poll(Date.now());
}

const uncover = () => {
  for (const x of locked) x.removeAttribute("inert");
  locked = [];
  el?.remove();
  el = null;
};

async function poll(since: number) {
  let weak = false;
  for (;;) {
    await wait(POLL_MS);
    if (await serverAlive()) break;
    if ((weak = lastOk > since)) break;
    const sub = el?.querySelector<HTMLElement>("[data-sub]");
    if (sub && Date.now() - since > LONG_MS) sub.textContent = "조금 더 걸리고 있어요. 잠시 뒤 다시 열려요";
  }
  await wait(Math.random() * 2_000); // 모두 같은 순간에 몰려가지 않게
  // 다른 요청이 통해서 닫는 것이면(weak) 자료가 오고 있다 — 새로 열면 신호가 약한 곳에서 끝없이 다시 열린다
  if (!weak && (isTv() || !okAtShow)) {
    window.location.reload();
    return;
  }
  uncover();
  coolUntil = Date.now() + (weak ? WEAK_COOL_MS : COOL_MS);
  for (const fn of backs) {
    try {
      fn();
    } catch {
      /* 하나가 틀려도 나머지는 */
    }
  }
}

/** 시험용 */
export const resetServerPause = () => {
  uncover();
  everOk = okAtShow = checking = false;
  coolUntil = lastOk = 0;
  backs.clear();
};

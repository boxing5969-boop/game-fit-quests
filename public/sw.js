/**
 * 마이복서153 — Service Worker.
 *
 * 목적:
 *   1) Chrome / Edge / Samsung Internet 등에서 PWA 설치 가능 조건 충족
 *      (manifest + sw + HTTPS + start_url 가 fetch 됨).
 *   2) 📲 휴대폰 알림(웹 푸시) 받기 · 누르면 그 화면 열기 (2026-10-01 대표님).
 *   3) ⚡ 화면 파일 휴대폰에 보관 (2026-12-23 대표님 「로딩이 아예없는 앱」 · 문서 96)
 *      /assets/ 의 파일은 이름에 내용 지문이 붙어 있어 한 번 받으면 바뀌지 않는다 → 보관함에 있으면 인터넷을 기다리지 않고 바로 준다.
 *      없으면 받아서(통신이 잠깐 끊기면 한 번 더) 보관한다. 앱이 홈을 띄운 뒤 아래 메뉴 화면 파일을 미리 받으면 그것도 여기 보관된다.
 *
 * 정책:
 *   · 페이지 주소(HTML)는 가로채지 않는다 — 늘 서버의 새 판을 받아 새 버전이 바로 들어온다(HTML 은 작다).
 *   · /assets/ 밖의 요청(DB · 그림 · 글꼴 · 다른 주소)은 가로채지 않는다.
 *   · JS 자리에 HTML 이 오는 답(배포가 퍼지는 사이 · 없는 파일)은 보관하지 않는다 — 문서 43 chunkCacheRepair 가 고치는 그 답.
 *   · 21일 동안 안 쓴 파일은 지운다(새 버전이 매일 올라와도 보관함이 계속 커지지 않게).
 *   · 받은 푸시는 언제나 알림으로 보여준다 (아이폰은 조용히 받기만 하면 구독을 끊어 버린다)
 *   · 알림을 눌렀을 때 여는 주소는 앱 안의 경로(/로 시작)만 — 바깥 주소는 알림함으로 바꾼다
 *
 * 변경 시: VERSION 을 올려 강제 갱신 트리거. 보관함 이름(ASSET_CACHE)은 판이 바뀌어도 그대로 둔다(지우면 다시 다 받는다).
 */
const VERSION = "myboxer-153-sw-v5";
const ASSET_CACHE = "mb153-assets-v1";
const KEEP_MS = 21 * 24 * 60 * 60 * 1000;
const STAMP = "x-mb153-at";

self.addEventListener("install", (event) => {
  // 즉시 active — 이전 SW 가 대기 중이지 않은 첫 설치에서 빠르게 활성.
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // 예전 판이 만든 캐시 정리 — 화면 파일 보관함은 남긴다
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== VERSION && k !== ASSET_CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
      await pruneAssets();
    })(),
  );
});

/** 21일 넘게 안 쓴 화면 파일 지우기 */
async function pruneAssets() {
  try {
    const cache = await caches.open(ASSET_CACHE);
    const now = Date.now();
    for (const req of await cache.keys()) {
      const res = await cache.match(req);
      const at = Number(res && res.headers.get(STAMP));
      if (!at || now - at > KEEP_MS) await cache.delete(req);
    }
  } catch (_) {
    /* 보관함을 못 열면 그냥 둔다 */
  }
}

/** 받은 답이 그 파일 종류가 맞는가 — JS 자리에 HTML(없는 파일 답)이 오면 보관하지 않는다 */
function looksRight(url, res) {
  if (!res || !res.ok || res.status !== 200 || res.type === "opaque") return false;
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  if (ct.includes("text/html")) return false;
  if (/\.m?js$/.test(url.pathname)) return ct.includes("javascript");
  if (/\.css$/.test(url.pathname)) return ct.includes("text/css");
  return true;
}

async function fetchTwice(req) {
  try {
    return await fetch(req);
  } catch (e) {
    await new Promise((r) => setTimeout(r, 400));
    return fetch(req);
  }
}

let putCount = 0;
async function serveAsset(req, url) {
  const cache = await caches.open(ASSET_CACHE);
  const hit = await cache.match(url.href);
  if (hit) return hit;
  const res = await fetchTwice(req);
  if (looksRight(url, res)) {
    try {
      const headers = new Headers(res.headers);
      headers.set(STAMP, String(Date.now()));
      const body = await res.clone().arrayBuffer();
      await cache.put(url.href, new Response(body, { status: 200, statusText: res.statusText, headers }));
      if (++putCount % 40 === 0) pruneAssets();
    } catch (_) {
      /* 보관 실패는 무시 — 받은 답은 그대로 준다 */
    }
  }
  return res;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  let url;
  try {
    url = new URL(req.url);
  } catch (_) {
    return;
  }
  // 화면 파일(/assets/)만 — 나머지는 respondWith 를 부르지 않아 브라우저가 평소대로 직접 가져간다.
  // (예전엔 모든 요청을 서비스워커로 다시 내보내서 통신이 잠깐 끊기면 화면 파일이 통째로 실패했다 — 그래서 받기는 두 번까지 해 본다.)
  if (url.origin !== self.location.origin || !url.pathname.startsWith("/assets/")) return;
  // 영상 · 소리는 범위 요청(206)이 필요해서(아이폰) 건드리지 않는다
  if (req.headers.has("range") || /\.(mp4|webm|mov|m4a|mp3|wav|ogg)$/i.test(url.pathname)) return;
  event.respondWith(serveAsset(req, url));
});

// ─────────────────────────────────────────────────────────────
// 📲 휴대폰 알림
// ─────────────────────────────────────────────────────────────

/** 앱 안의 경로만 연다 (src/lib/notifications.ts isSafeAppLink 와 같은 규칙) */
function safeAppPath(url) {
  return typeof url === "string" && url.length <= 300 && /^\/([^/\\\s][^\\\s]*)?$/.test(url) ? url : "/notifications";
}

// 휴대폰 알림에는 그림을 못 넣는다 → 문구 속 이모지를 지운다 (2026-10-16 대표님: "이모지는 모두 빼고").
// 앱 안 알림함은 같은 이모지를 153 입체 아이콘으로 보여 준다 (src/lib/emoji3d). ▶ ↔ ⚙ 같은 글자 기호는 남긴다.
const EMOJI_SEQ =
  /\p{Regional_Indicator}{2}|\p{Extended_Pictographic}[\uFE0E\uFE0F]?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}[\uFE0E\uFE0F]?\p{Emoji_Modifier}?)*/gu;
const TEXT_SYMBOLS = "▶◀↔↕↩↪⚙☀‼⁉©®™ℹ➡⬅";
function noEmoji(text) {
  if (typeof text !== "string") return "";
  return text
    .replace(EMOJI_SEQ, (m) => {
      const base = m.replace(/[\uFE0E\uFE0F]/g, "");
      return TEXT_SYMBOLS.includes(base) && [...base].length === 1 ? base : "\u0000";
    })
    .replace(/[ \t]*\u0000+[ \t]*/g, " ")
    .replace(/^ +| +$/gm, "");
}

function clip(text, max) {
  const t = noEmoji(text).trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  if (!data || typeof data !== "object") data = {};
  const title = clip(data.title, 80) || "마이복서153";
  const options = {
    body: clip(data.body, 240),
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    lang: "ko",
    // 같은 알림이 두 번 와도 한 장으로 (알림 id)
    tag: typeof data.tag === "string" && data.tag ? data.tag : undefined,
    data: { url: safeAppPath(data.url) },
  };
  event.waitUntil(
    (async () => {
      await self.registration.showNotification(title, options);
      // 열려 있는 앱 화면에 '새 알림' 신호 → 알림함 숫자를 바로 새로 센다
      const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const w of wins) w.postMessage({ type: "153:push" });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = safeAppPath(event.notification.data && event.notification.data.url);
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const app = wins.find((w) => {
        try {
          return new URL(w.url).origin === self.location.origin;
        } catch {
          return false;
        }
      });
      if (app) {
        // 이미 열린 앱이 있으면 그 화면을 앞으로 가져와 경로만 바꾼다 (새로고침 없이)
        try {
          await app.focus();
        } catch {
          /* 포커스를 못 줘도 이동은 시도 */
        }
        app.postMessage({ type: "153:navigate", url });
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});

// 브라우저가 구독을 새로 바꾼 경우 — 같은 서버 키로 다시 구독해 둔다.
// 서버에는 다음에 앱을 열 때 새 주소가 등록된다 (src/lib/pushClient.ts syncPushSubscription).
self.addEventListener("pushsubscriptionchange", (event) => {
  const key =
    event.oldSubscription && event.oldSubscription.options && event.oldSubscription.options.applicationServerKey;
  if (!key) return;
  event.waitUntil(
    self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }).catch(() => {}),
  );
});

/**
 * 마이복서153 — Service Worker.
 *
 * 목적:
 *   1) Chrome / Edge / Samsung Internet 등에서 PWA 설치 가능 조건 충족
 *      (manifest + sw + HTTPS + start_url 가 fetch 됨).
 *   2) 📲 휴대폰 알림(웹 푸시) 받기 · 누르면 그 화면 열기 (2026-10-01 대표님).
 *
 * 정책:
 *   · 요청을 가로채지 않는다 — 화면 파일 보관은 브라우저가 한다(public/_headers: /assets/* 4시간).
 *     (2026-12-23 v5 에서 /assets/ 를 서비스워커 보관함으로 주게 했더니 파일마다 서비스워커 앞에서 평균 0.95초 줄을 섰다 → v6 에서 되돌리고
 *      보관함(mb153-assets-v1)도 지운다 · 문서 96)
 *   · 아이폰 · 사파리에는 fetch 리스너를 아예 달지 않는다 — 비어 있어도 달려 있기만 하면 사파리는 앱을 켤 때마다 휴대폰에 있는 파일을 두고
 *     전부 새로 받는다(2026-12-30 사파리 엔진 시험: 켤 때마다 81개 1.2MB → 안 달면 4개 5KB · 문서 96 7단계)
 *   · 오프라인 fallback 없음 — 회원이 인터넷 끊긴 상태에서 앱 사용 시나리오 미지원
 *   · 받은 푸시는 언제나 알림으로 보여준다 (아이폰은 조용히 받기만 하면 구독을 끊어 버린다)
 *   · 알림을 눌렀을 때 여는 주소는 앱 안의 경로(/로 시작)만 — 바깥 주소는 알림함으로 바꾼다
 *
 * 변경 시: VERSION 을 올려 강제 갱신 트리거.
 */
const VERSION = "myboxer-153-sw-v7";

self.addEventListener("install", (event) => {
  // 즉시 active — 이전 SW 가 대기 중이지 않은 첫 설치에서 빠르게 활성.
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // 이전 버전 SW 가 만든 캐시 정리 (v5 화면 파일 보관함 포함)
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

// 크롬 계열(안드로이드 · PC · 삼성 인터넷)에만 — 일부러 비워둔다. respondWith 를 부르지 않으면 브라우저가 평소대로 직접 가져간다.
//
// 예전엔 여기서 event.respondWith(fetch(event.request)) 를 했는데, 그러면
// 모든 요청이 서비스워커를 한 번 거쳐 다시 나가면서 브라우저 자체의 재시도·
// 커넥션 재사용이 무력화된다. 통신이 아주 잠깐 끊기기만 해도 화면 파일 로딩이
// 통째로 실패해서 "Failed to fetch dynamically imported module" 이 떴다.
// 2026-12-23 v5 보관함 방식도 파일마다 줄을 세워 느려서 되돌렸다(위 정책).
//
// 리스너 자체는 남겨둔다 — 크롬의 "홈 화면에 추가" 안내가 fetch 핸들러 존재 여부를 보기 때문(크롬은 빈 핸들러를 건너뛴다).
// 사파리(아이폰의 모든 브라우저)는 빈 핸들러도 건너뛰지 않아 파일을 매번 새로 받으므로 달지 않는다.
if (/ Chrome\//.test(self.navigator.userAgent)) {
  self.addEventListener("fetch", () => {});
}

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

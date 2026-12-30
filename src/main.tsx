import { createRoot } from "react-dom/client";
import "./index.css";
import { stripEmoji } from "@/lib/emoji3d/core";
import { captureInviteCodeFromUrl } from "@/lib/appInvite";
import { isIosApp, loadIosAppNative } from "@/lib/iosApp";
import { readAuthSnapshot } from "@/lib/authSnapshot";
import { hasStoredSession, startsAtHome } from "@/lib/firstLoad";
import { firstPageOf, loginPageOf } from "@/lib/firstPage";
import { applyTextScale, readTextScale } from "@/lib/textScale";
import { mountTvShell, shouldUseTvShell } from "@/lib/tvShell";
import { applyTvLite, captureLiteFromUrl } from "@/lib/tvLite";
import { chunkUrlsFromError, chunkUrlsFromFactory, repairChunkCache } from "@/lib/chunkCacheRepair";

// 브라우저는 요청 기록을 250개까지만 남긴다 — 화면 파일이 먼저 채워 홈 DB 요청이 빠지던 것(lib/speedLog · 2026-12-29)
try {
  performance.setResourceTimingBufferSize(1500);
} catch {
  /* 오래된 브라우저 */
}

// 화면 파일을 다 받았다는 표시 — index.html 의 '뒤로가기 흰 화면 복구'는 이 표시가 없을 때(첫 화면 파일을
// 못 받았을 때)만 새로 받는다. 그 뒤 화면별 파일 실패는 lazyWithRetry 가 맡는다 (2026-11-13).
// (2026-11-21 앱 화면 파일을 따로 받게 되어 — 표시는 그 파일을 받은 뒤 아래에서 켠다)

// 설치형 앱(Capacitor)으로 켜면 랭킹앱 홈이 아니라 얼굴 키오스크로 진입한다 (안드로이드 키오스크 APK).
// React Router 가 경로를 읽기 전에 바꿔야 하므로 렌더보다 먼저 실행.
// 아이폰 회원 앱(App Store, 2026-10-19)도 Capacitor 지만 회원 앱이라 제외한다.
if ((window as any).Capacitor?.isNativePlatform?.() && !isIosApp() && window.location.pathname === "/") {
  window.history.replaceState(null, "", "/face-kiosk");
}

// 아이폰 앱: 진동→햅틱 · 상태 표시줄 색 · 링크로 열기 (앱일 때만 내려받는다)
if (isIosApp()) void loadIosAppNative().then((m) => m.startIosApp()).catch(() => undefined);

// 아이폰: 글자가 16px 보다 작은 입력칸을 누르면 사파리가 화면을 확대한 채로 둔다 → 화면이 잘려 보인다 (2026-10-01).
// iOS 에서만 maximum-scale=1 을 붙여 '입력할 때 자동 확대'만 막는다 (iOS 는 손가락 확대는 계속 허용한다).
// 안드로이드는 이 값이 손가락 확대까지 막으므로 붙이지 않는다.
const isIOS =
  /iP(hone|od|ad)/.test(navigator.userAgent) ||
  (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
if (isIOS) {
  const vp = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (vp && !/maximum-scale/.test(vp.content)) vp.content = `${vp.content}, maximum-scale=1`;
}

// 브라우저 알림창(alert/confirm/prompt)은 그림을 못 넣는다 → 문구 속 이모지를 지운다 (2026-10-16 대표님: "이모지는 모두 빼고").
// 화면 글자·토스트의 이모지는 src/lib/emoji3d 가 153 입체 아이콘으로 바꾼다.
for (const k of ["alert", "confirm", "prompt"] as const) {
  const original = window[k].bind(window) as (...args: unknown[]) => unknown;
  (window as unknown as Record<string, unknown>)[k] = (message?: unknown, ...rest: unknown[]) =>
    original(typeof message === "string" ? stripEmoji(message) : message, ...rest);
}

// 초대 링크(?inv=코드)로 들어왔으면 코드를 남긴다 — 로그인하러 카카오에 다녀와도 쓰게 (2026-10-19)
captureInviteCodeFromUrl();

// 글씨 크기(내정보 · 작게/보통/크게) — 첫 화면을 그리기 전에 반영해 글씨가 바뀌며 깜빡이지 않게 (2026-10-28 리디자인)
applyTextScale(readTextScale());

// 📺 TV(/tv/<지점>…) — 창이 1920×1080 이 아니면 바깥은 iframe 하나만 그리고 앱을 받지 않는다(앱 두 벌 막기 · 2026-11-21).
//    TV 화면이면 '가볍게'를 첫 화면 전에 정한다(주소 ?lite= · 이 기기 기억 · 기기 힘) — 서버 설정은 화면이 뜬 뒤 board_tv_mode 로.
const rootEl = document.getElementById("root")!;
if (shouldUseTvShell()) {
  mountTvShell(rootEl);
} else {
  if (window.location.pathname.startsWith("/tv/")) {
    captureLiteFromUrl();
    applyTvLite();
  }
  const loadApp = () => import("./App.tsx");
  // 로그인해 둔 회원은 첫 화면 파일도 앱 파일과 함께 받는다 — 회원 정보를 기다린 뒤에 받기 시작하지 않게 (2026-12-22 · 문서 96)
  //   그리고 그것까지 받은 다음 한 번에 그린다 — 앱이 로고를 한 번 더 그렸다가 바꾸지 않게 (2026-12-30). 3초 넘게 안 오면 앱부터
  const path = window.location.pathname;
  const signedIn = hasStoredSession();
  const firstPage = signedIn ? firstPageOf(path, readAuthSnapshot()?.role) : loginPageOf(path);
  const firstReady = firstPage && Promise.race([firstPage.preload(), new Promise<void>((done) => window.setTimeout(done, 3000))]);
  if (signedIn && startsAtHome(path)) {
    // 속도 기록은 이렇게 켠 날만 — 다른 화면에서 켜고 홈으로 온 날은 뺀다(lib/speedLog · 문서 96)
    try {
      performance.mark("mb153:start-home");
    } catch {
      /* 그대로 */
    }
  }
  loadApp()
    .then(async (m) => {
      await firstReady;
      return m;
    })
    .then(({ default: App }) => {
      (window as unknown as { __mb153Booted?: boolean }).__mb153Booted = true;
      try {
        sessionStorage.removeItem("mb153:asset-reload-n");
      } catch {
        /* 저장 공간을 못 쓰는 창 */
      }
      createRoot(rootEl).render(<App />);
      // 속도 재기 — 앱이 처음 그려진 때(문서 96)
      requestAnimationFrame(() => {
        try {
          performance.mark("mb153:app");
        } catch {
          /* 그대로 */
        }
      });
    })
    .catch(async (err: unknown) => {
      // 첫 화면 파일을 못 받음(그 사이 새로 배포 등).
      // ① HTML 로 4시간 캐시된 화면 파일이면 새로고침만으로 안 풀린다 → 앱 파일과 딸린 파일을 살펴 다시 받는다 (2026-12-03 · 문서 43)
      await repairChunkCache([...chunkUrlsFromError(err), ...chunkUrlsFromFactory(loadApp, import.meta.url)]).catch(
        () => undefined,
      );
      // ② index.html 과 같은 규칙으로 새로 받는다(30초 안 두 번째면 30초 뒤 다시)
      try {
        const KEY = "mb153:asset-reload";
        const last = Number(sessionStorage.getItem(KEY)) || 0;
        if (Date.now() - last < 30_000) {
          // 배포가 퍼지는 중일 수 있다 → 30초 뒤 다시(5번까지 · index.html)
          (window as unknown as { __mb153RetryLater?: () => void }).__mb153RetryLater?.();
          return;
        }
        sessionStorage.setItem(KEY, String(Date.now()));
        window.location.reload();
      } catch {
        /* 저장 공간을 못 쓰는 창 — 새로 받지 않는다 */
      }
    });
}

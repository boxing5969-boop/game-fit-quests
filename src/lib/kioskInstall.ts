/**
 * 얼굴 출석 키오스크를 앱으로 설치 — 「153 얼굴출석」 (2026-11-30 대표님 「앱으로 설치해서 패드나 스마트폰에서 사용할수있도록 만들자」)
 *
 *   · 안드로이드 크롬: 설치 창(beforeinstallprompt) → 앱 목록 · 홈 화면에 「153 얼굴출석」
 *   · 삼성 인터넷: 설치 창이 잘 안 떠서 주소창 ⬇(웹 앱 설치) 아이콘으로 안내 (2026-12-01)
 *   · 아이패드 · 아이폰(사파리): 공유 → 홈 화면에 추가
 *   · /face-kiosk 는 마이복서153 과 다른 앱이다(manifest id /face-kiosk · public/face-kiosk.webmanifest).
 *     index.html 이 /face-kiosk 주소면 처음부터 키오스크 manifest · 이름 · 아이콘으로 바꾸고 설치 창을 잡아 둔다.
 *   · 설치한 앱은 /face-kiosk 로 열린다 — 지점은 넣어 둔 지점 키가 정한다.
 *
 * 화면 없는 계산만 — 시험 kioskInstall.test.ts · 훅은 hooks/useKioskInstall.ts · 단추는 components/kiosk/KioskInstallCard.tsx
 */

export const KIOSK_APP_NAME = "153 얼굴출석";
export const KIOSK_MANIFEST = "/face-kiosk.webmanifest";
export const KIOSK_APPLE_ICON = "/icons/face-kiosk-apple-180.png";

/**
 * installed: 앱으로 열려 있음 · android: 설치 창을 띄울 수 있음 · ios: 공유 → 홈 화면에 추가
 * samsung: 삼성 인터넷 — 주소창 ⬇(웹 앱 설치) 아이콘 · other: 브라우저 메뉴로
 */
export type KioskInstallKind = "installed" | "android" | "ios" | "samsung" | "other";

/**
 * 삼성 인터넷(갤럭시 기본 브라우저) — 설치 창(beforeinstallprompt)이 잘 안 뜬다.
 * 대신 설치할 수 있는 사이트면 주소창(새로고침 왼쪽)에 ⬇ 아이콘을 보여 준다 → 그걸 누르라고 안내 (2026-12-01 대표님 「앱으로 설치 메뉴가 없는데」)
 */
export function isSamsungInternetUa(ua: string): boolean {
  return /SamsungBrowser/i.test(ua);
}

/** 아이폰 · 아이패드(아이패드OS 13+ 는 맥으로 보고된다 — 터치 점 수로 가린다) */
export function isIosUa(ua: string, maxTouchPoints = 0): boolean {
  if (/iPhone|iPad|iPod/.test(ua)) return true;
  return /Macintosh/.test(ua) && maxTouchPoints > 1;
}

export function installKindOf(env: { standalone: boolean; canPrompt: boolean; ios: boolean; samsung?: boolean }): KioskInstallKind {
  if (env.standalone) return "installed";
  if (env.canPrompt) return "android";
  if (env.ios) return "ios";
  if (env.samsung) return "samsung";
  return "other";
}

/** 앱(홈 화면 · 설치 앱)으로 열려 있나 */
export function isStandaloneDisplay(): boolean {
  if (typeof window === "undefined") return false;
  const mm = (q: string) => typeof window.matchMedia === "function" && window.matchMedia(q).matches;
  if (mm("(display-mode: fullscreen)") || mm("(display-mode: standalone)") || mm("(display-mode: minimal-ui)")) return true;
  return (navigator as unknown as { standalone?: boolean }).standalone === true;
}

/**
 * 앱 안에서 키오스크로 옮겨 왔을 때(index.html 이 못 바꾼 경우) manifest · 이름 · 아이콘을 키오스크 것으로.
 * 돌려주는 함수를 부르면 원래대로.
 */
export function applyKioskAppHead(doc: Document = document): () => void {
  const changes: Array<[Element, string, string | null]> = [];
  const set = (sel: string, attr: string, val: string) => {
    const el = doc.querySelector(sel);
    if (!el) return;
    const before = el.getAttribute(attr);
    if (before === val) return;
    changes.push([el, attr, before]);
    el.setAttribute(attr, val);
  };
  set('link[rel="manifest"]', "href", KIOSK_MANIFEST);
  set('link[rel="apple-touch-icon"]', "href", KIOSK_APPLE_ICON);
  set('meta[name="apple-mobile-web-app-title"]', "content", KIOSK_APP_NAME);
  set('meta[name="application-name"]', "content", KIOSK_APP_NAME);
  const title = doc.title;
  doc.title = KIOSK_APP_NAME;
  return () => {
    for (const [el, attr, before] of changes) {
      if (before === null) el.removeAttribute(attr);
      else el.setAttribute(attr, before);
    }
    doc.title = title;
  };
}

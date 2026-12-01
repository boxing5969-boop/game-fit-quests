import { describe, expect, it } from "vitest";
import { KIOSK_APP_NAME, KIOSK_MANIFEST, applyKioskAppHead, installKindOf, isIosUa, isSamsungInternetUa } from "./kioskInstall";
import manifest from "../../public/face-kiosk.webmanifest?raw";

describe("kioskInstall", () => {
  it("아이폰 · 아이패드 알아보기", () => {
    expect(isIosUa("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)")).toBe(true);
    expect(isIosUa("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)")).toBe(true);
    expect(isIosUa("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5)).toBe(true); // 아이패드OS
    expect(isIosUa("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0)).toBe(false); // 맥
    expect(isIosUa("Mozilla/5.0 (Linux; Android 14; SM-X710)")).toBe(false);
  });

  it("설치 방법 고르기 — 앱으로 열림 > 설치 창 > 아이폰 > 그 밖", () => {
    expect(installKindOf({ standalone: true, canPrompt: true, ios: false })).toBe("installed");
    expect(installKindOf({ standalone: false, canPrompt: true, ios: false })).toBe("android");
    expect(installKindOf({ standalone: false, canPrompt: false, ios: true })).toBe("ios");
    expect(installKindOf({ standalone: false, canPrompt: false, ios: false })).toBe("other");
  });

  it("삼성 인터넷 — 설치 창이 없으면 주소창 ⬇ 안내 · 설치 창이 뜨면 단추가 먼저", () => {
    const samsungUa =
      "Mozilla/5.0 (Linux; Android 15; SM-S928N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36";
    const chromeUa = "Mozilla/5.0 (Linux; Android 15; SM-S928N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
    expect(isSamsungInternetUa(samsungUa)).toBe(true);
    expect(isSamsungInternetUa(chromeUa)).toBe(false);
    expect(installKindOf({ standalone: false, canPrompt: false, ios: false, samsung: true })).toBe("samsung");
    expect(installKindOf({ standalone: false, canPrompt: true, ios: false, samsung: true })).toBe("android");
    expect(installKindOf({ standalone: true, canPrompt: false, ios: false, samsung: true })).toBe("installed");
  });

  it("키오스크 manifest — 마이복서153 과 다른 앱 · /face-kiosk 로 열림 · 아이콘 3개", () => {
    const m = JSON.parse(manifest) as Record<string, unknown> & { icons: { src: string; purpose: string }[] };
    expect(m.id).toBe("/face-kiosk");
    expect(m.name).toBe(KIOSK_APP_NAME);
    expect(m.start_url).toBe("/face-kiosk");
    expect(String(m.start_url).startsWith(String(m.scope))).toBe(true);
    expect(m.icons.map((i) => i.purpose).sort()).toEqual(["any", "any", "maskable"]);
  });

  it("앱 안에서 옮겨 와도 키오스크 manifest · 이름으로 — 나가면 원래대로", () => {
    document.head.innerHTML =
      '<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/myboxer-icon.png">' +
      '<meta name="apple-mobile-web-app-title" content="마이복서153"><meta name="application-name" content="마이복서153">';
    document.title = "마이복서153";
    const restore = applyKioskAppHead(document);
    expect(document.querySelector('link[rel="manifest"]')?.getAttribute("href")).toBe(KIOSK_MANIFEST);
    expect(document.querySelector('meta[name="apple-mobile-web-app-title"]')?.getAttribute("content")).toBe(KIOSK_APP_NAME);
    expect(document.title).toBe(KIOSK_APP_NAME);
    restore();
    expect(document.querySelector('link[rel="manifest"]')?.getAttribute("href")).toBe("/manifest.webmanifest");
    expect(document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute("href")).toBe("/myboxer-icon.png");
    expect(document.title).toBe("마이복서153");
  });
});

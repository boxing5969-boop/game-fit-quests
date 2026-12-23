/**
 * ⚡ 첫 진입 빠르게 (2026-12-22 대표님 「회원가입부터 진입까지 바로바로」 · 문서 96)
 *   · 로그인해 둔 회원이 앱을 켜면 홈 파일을 앱 파일과 함께 받는다(로그인 확인 → 회원 정보를 기다린 뒤에 받지 않게).
 *   · 로그인 화면이 뜬 뒤 한가할 때 가입 · 홈 파일을 미리 받는다.
 */

/** 이 기기에 남은 로그인 기록의 사람 — supabase-js 저장 이름 sb-<프로젝트>-auth-token. 무엇을 먼저 받고 그릴지만 정한다(권한 판단 아님) */
export function readStoredUser(storage?: Pick<Storage, "getItem">): { id: string } | null {
  try {
    const ref = /^https?:\/\/([^.]+)\./.exec(import.meta.env.VITE_SUPABASE_URL ?? "")?.[1];
    if (!ref) return null;
    const t = JSON.parse((storage ?? window.localStorage).getItem(`sb-${ref}-auth-token`) ?? "null");
    return t?.refresh_token && typeof t.user?.id === "string" ? t.user : null;
  } catch {
    return null;
  }
}
export const hasStoredSession = (storage?: Pick<Storage, "getItem">): boolean => !!readStoredUser(storage);

/** 켜자마자 홈이 필요한 주소 */
export const startsAtHome = (pathname: string): boolean => pathname === "/" || pathname === "/home" || pathname === "/myboxer";

/** 데이터 아끼기를 켰거나 아주 느린 통신이면 미리 받지 않는다 */
export function canPrefetch(nav: Navigator = navigator): boolean {
  const c = (nav as unknown as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !c?.saveData && !/(^|-)2g$/.test(c?.effectiveType ?? "");
}

/** 화면이 뜬 뒤 한가할 때 한 번 — 되돌림 함수를 준다 */
export function whenIdle(run: () => void, afterMs: number): () => void {
  let idle = 0;
  const w = window as unknown as {
    requestIdleCallback?: (f: () => void, o: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  const t = window.setTimeout(() => {
    if (w.requestIdleCallback) idle = w.requestIdleCallback(run, { timeout: 2000 });
    else run();
  }, afterMs);
  return () => {
    window.clearTimeout(t);
    if (idle) w.cancelIdleCallback?.(idle);
  };
}

/**
 * 앱 CSS 를 받았는가 — index.html 은 CSS 가 첫 그림을 막지 않게 media=print 로 받는다(vite.config preloadApp · 2026-12-23).
 * 앱을 그리기 전에 이것을 기다린다 → 로고는 바로 보이고, 꾸밈 없는 화면은 보이지 않는다. 8초가 지나면 그냥 그린다.
 */
export function appCssReady(doc: Document = document, waitMs = 8000): Promise<void> {
  const link = doc.querySelector<HTMLLinkElement>("link[data-app-css]");
  if (!link || link.media === "all" || link.sheet) {
    if (link && link.media !== "all") link.media = "all";
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    const done = () => {
      link.media = "all";
      resolve();
    };
    link.addEventListener("load", done, { once: true });
    link.addEventListener("error", done, { once: true });
    window.setTimeout(done, waitMs);
  });
}

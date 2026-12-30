/**
 * ⚡ 첫 진입 빠르게 (2026-12-22 대표님 「회원가입부터 진입까지 바로바로」 · 문서 96)
 *   · 로그인해 둔 회원이 앱을 켜면 홈 파일을 앱 파일과 함께 받는다(로그인 확인 → 회원 정보를 기다린 뒤에 받지 않게).
 *   · 로그인 화면이 뜬 뒤 한가할 때 가입 · 홈 파일을 미리 받는다.
 */

/** supabase-js 가 로그인을 저장하는 이름 */
const loginKey = () => {
  const ref = /^https?:\/\/([^.]+)\./.exec(import.meta.env.VITE_SUPABASE_URL ?? "")?.[1];
  return ref ? `sb-${ref}-auth-token` : null;
};

/** 이 기기에 남은 로그인 기록의 사람. 무엇을 먼저 받고 그릴지만 정한다(권한 판단 아님) */
export function readStoredUser(storage?: Pick<Storage, "getItem">): { id: string } | null {
  try {
    const key = loginKey();
    if (!key) return null;
    const t = JSON.parse((storage ?? window.localStorage).getItem(key) ?? "null");
    return t?.refresh_token && typeof t.user?.id === "string" ? t.user : null;
  } catch {
    return null;
  }
}
export const hasStoredSession = (storage?: Pick<Storage, "getItem">): boolean => !!readStoredUser(storage);

/** 남은 로그인 기록 지우기 — auth-js 의 signOut 은 새 로그인 표를 못 받는 동안이면 지우지 않고 오류로 돌아온다 */
export function dropStoredSession(): void {
  try {
    const key = loginKey();
    if (key) window.localStorage.removeItem(key);
  } catch {
    /* noop */
  }
}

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

/** 손이 쉬는 틈까지 기다린다 — 여러 가지를 차례로 미리 준비할 때 사이마다 */
export const nextIdle = (): Promise<void> => new Promise((done) => void whenIdle(done, 50));

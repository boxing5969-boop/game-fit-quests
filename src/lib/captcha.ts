/**
 * 🔒 로그인 · 가입 사람 확인 — Cloudflare Turnstile (2026-12-15 대표님 「그렇게하자」 · 보안 5가지 ② 서버 쪽 · 문서 90)
 *
 * 왜: 화면의 5번 잠금(loginGuard)은 앱을 거칠 때만 걸린다. 앱을 거치지 않고 서버를 바로 부르는 프로그램까지
 *     막으려면 Supabase Auth 의 CAPTCHA 를 켜야 하고, 그러면 비밀번호 로그인 · 가입 요청마다 사람 확인 토큰이 있어야 한다.
 *
 * 켜는 순서 (하나라도 거꾸로 하면 비밀번호 로그인이 막힌다):
 *   ① Cloudflare › Turnstile › 위젯 추가 — 호스트 myboxer153.com · game-fit-quests.pages.dev(하위 주소까지 포함) · 모드 Managed
 *   ② 사이트 키(공개 값)를 아래 TURNSTILE_SITE_KEY 에 넣고 배포 → 운영 로그인 요청에 토큰이 붙는지 확인.
 *      Supabase CAPTCHA 가 꺼져 있는 동안 토큰은 무시된다 → 이 단계까지는 로그인에 아무 영향 없음.
 *   ③ 옛 화면 파일(.js 4시간 캐시 · 문서 43)이 빠진 뒤 Supabase › Authentication › Bot and Abuse Protection 에서
 *      CAPTCHA 켜기(Turnstile · 비밀 키는 대시보드에만 넣는다 — 저장소 · 채팅에 붙이지 않는다).
 *
 * 서버가 토큰을 보는 요청: 비밀번호 로그인(grant_type=password) · 가입(/signup).
 * 카카오 · 구글(pkce) · 애플(id_token) · 토큰 새로 받기(refresh_token)는 보지 않는다(Supabase isIgnoreCaptchaRoute).
 * 토큰은 한 번만 쓸 수 있고 5분 지나면 끝난다 → CaptchaSlot.take() 가 꺼내 쓰는 순간 다음 토큰을 새로 받기 시작한다.
 * 화면 쪽은 src/hooks/useCaptcha.ts.
 */

/** Cloudflare Turnstile 위젯의 사이트 키(공개 값 · 비밀 키 아님). 비어 있으면 사람 확인은 꺼져 있다. */
export const TURNSTILE_SITE_KEY = "";

/** 토큰을 기다리는 가장 긴 시간 — 넘으면 토큰 없이 보낸다(서버 CAPTCHA 가 꺼져 있으면 그대로 된다) */
export const CAPTCHA_WAIT_MS = 12_000;
/** 체크 칸을 눌러야 하는 확인이 떴을 때 — 사람이 누를 시간만큼 더 기다린다 */
export const CAPTCHA_TAP_WAIT_MS = 60_000;

const API_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** 쓰는 사이트 키 — 빌드 변수 VITE_TURNSTILE_SITE_KEY 가 있으면 그것(로컬 시험은 Cloudflare 시험 키) */
export function captchaSiteKey(): string {
  const env = (import.meta.env?.VITE_TURNSTILE_SITE_KEY as string | undefined) ?? "";
  return (env.trim() || TURNSTILE_SITE_KEY).trim();
}

export interface TurnstileRenderOptions {
  sitekey: string;
  callback?: (token: string) => void;
  "expired-callback"?: () => void;
  "error-callback"?: (code?: string) => boolean | void;
  theme?: "light" | "dark" | "auto";
  language?: string;
  appearance?: "always" | "execute" | "interaction-only";
  size?: "normal" | "flexible" | "compact";
  retry?: "auto" | "never";
  "refresh-expired"?: "auto" | "manual" | "never";
  /** 체크 칸을 눌러야 하는 확인으로 넘어가기 직전 · 끝난 뒤 */
  "before-interactive-callback"?: () => void;
  "after-interactive-callback"?: () => void;
}

export interface TurnstileApi {
  render(el: HTMLElement, opts: TurnstileRenderOptions): string | null | undefined;
  reset(widgetId?: string): void;
  remove(widgetId?: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let loading: Promise<TurnstileApi | null> | null = null;
let scriptEl: HTMLScriptElement | null = null;

/** Turnstile 스크립트를 한 번만 받는다. 못 받으면 null (다음에 다시 받아 본다) */
export function loadTurnstile(timeoutMs = 15_000): Promise<TurnstileApi | null> {
  if (typeof window === "undefined" || typeof document === "undefined") return Promise.resolve(null);
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (loading) return loading;
  loading = new Promise<TurnstileApi | null>((resolve) => {
    let settled = false;
    const finish = (api: TurnstileApi | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (!api) loading = null;
      resolve(api);
    };
    const timer = window.setTimeout(() => finish(window.turnstile ?? null), timeoutMs);
    // 받는 중인 스크립트가 이미 있으면 그것을 기다린다(두 번 넣으면 Turnstile 이 경고한다)
    const el = scriptEl ?? document.createElement("script");
    el.addEventListener("load", () => finish(window.turnstile ?? null));
    el.addEventListener("error", () => {
      el.remove();
      if (scriptEl === el) scriptEl = null;
      finish(null);
    });
    if (!scriptEl) {
      el.src = API_SRC;
      el.async = true;
      scriptEl = el;
      document.head.appendChild(el);
    }
  });
  return loading;
}

/**
 * 한 번 쓰는 토큰 칸. 위젯이 put() 으로 넣고, 로그인 · 가입 직전에 take() 로 꺼낸다.
 * 꺼내는 순간(또는 기다리던 쪽에 건네는 순간) onConsumed 로 다음 토큰을 새로 받게 한다(위젯 reset).
 */
export class CaptchaSlot {
  private token: string | undefined;
  private waiters: Array<{ give: (t: string | undefined) => void; timer: ReturnType<typeof setTimeout> }> = [];
  private dead = false;
  /** 체크 칸을 눌러야 하는 확인이 떠 있다 — 그동안은 사람이 누를 시간만큼 기다린다 */
  private interactive = false;

  constructor(private readonly onConsumed: () => void = () => {}) {}

  /** 위젯의 before/after-interactive-callback 에서 부른다 */
  setInteractive(on: boolean): void {
    this.interactive = on;
    if (on) this.extendWaits(CAPTCHA_TAP_WAIT_MS);
  }

  /** 위젯이 새 토큰을 줬을 때 — 기다리는 쪽이 있으면 맨 앞 한 곳에만 건넨다 */
  put(token: string): void {
    if (this.dead || !token) return;
    const w = this.waiters.shift();
    if (w) {
      clearTimeout(w.timer);
      this.token = undefined;
      w.give(token);
      this.onConsumed();
    } else {
      this.token = token;
    }
  }

  /** 토큰이 끝났을 때(5분 · 오류) */
  clear(): void {
    this.token = undefined;
  }

  /** 지금 쓸 수 있는 토큰이 있는지 */
  get ready(): boolean {
    return !!this.token;
  }

  /** 한 번 쓸 토큰 — 있으면 바로, 없으면 올 때까지(최대 timeoutMs). 못 받으면 undefined */
  take(timeoutMs: number = CAPTCHA_WAIT_MS): Promise<string | undefined> {
    if (this.dead) return Promise.resolve(undefined);
    if (this.token) {
      const t = this.token;
      this.token = undefined;
      this.onConsumed();
      return Promise.resolve(t);
    }
    const wait = this.interactive ? Math.max(timeoutMs, CAPTCHA_TAP_WAIT_MS) : timeoutMs;
    return new Promise((resolve) => {
      const w = { give: resolve, timer: setTimeout(() => this.expire(w), wait) };
      this.waiters.push(w);
    });
  }

  /** 체크 칸을 눌러야 하는 확인이 떴을 때 — 지금 기다리는 쪽을 ms 만큼 다시 기다리게(사람이 누를 시간) */
  extendWaits(ms: number): void {
    for (const w of this.waiters) {
      clearTimeout(w.timer);
      w.timer = setTimeout(() => this.expire(w), ms);
    }
  }

  private expire(w: { give: (t: string | undefined) => void; timer: ReturnType<typeof setTimeout> }): void {
    this.waiters = this.waiters.filter((x) => x !== w);
    w.give(undefined);
  }

  /** 위젯을 내리거나 스크립트를 못 받았을 때 — 기다리던 쪽은 토큰 없이 보낸다 */
  close(): void {
    this.dead = true;
    this.token = undefined;
    for (const w of this.waiters.splice(0)) {
      clearTimeout(w.timer);
      w.give(undefined);
    }
  }
}

/** 시험용 — 스크립트 받기 상태를 처음으로 */
export function __resetTurnstileLoaderForTest(): void {
  loading = null;
  scriptEl = null;
}

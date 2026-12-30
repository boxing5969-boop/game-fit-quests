/**
 * 🔑 붐빌 때 로그아웃되지 않게 (2026-12-30 대표님 「1000명이여도 …」 · 문서 85)
 *
 * 로그인 표는 한 시간마다 새로 받는다. 서버는 같은 인터넷 주소에서 한꺼번에 30번이 넘게 오면 「너무 많다」(429)고 거절한다 —
 * 체육관 와이파이 하나로 서른 명 넘게 같은 때 앱을 켜면 그렇게 된다. 그런데 auth-js 는 429 를 「표가 죽었다」로 보고 로그아웃시킨다.
 * ① 표 새로 받기의 429 를 잠깐 바쁜 것(503)으로 바꿔 준다. 그러면 auth-js 가 로그인을 그대로 두고 잠시 뒤(0.2 · 0.4 · 0.8초 …) 스스로 다시 받는다.
 *   새로 받는 요청만 — 비밀번호로 로그인하다 받은 429 는 「잠시 뒤에」 안내가 나가야 하니 그대로 둔다.
 * ② 25초쯤 안에 끝내 못 받으면 auth-js 는 1분 동안 다시 받지 않고, 그동안 supabase-js 는 **비로그인 키로** 묻는다. 회원에게만 주는 표는
 *   오류가 아니라 빈 목록(200)이 와서 홈이 비고, 레벨 표처럼 오래 두는 답은 몇 시간 빈 채로 남았다 (2026-12-31 검수 — 전파가 약할 때도 생긴다)
 *   → 로그인해 둔 기기의 비로그인 요청은 보내지 않고 실패(401)로 돌려준다. 화면에는 보던 내용이 그대로 있고, 새 표가 오면 다시 묻는다(takeHeld).
 */
import { isSignageRoute } from "@/lib/displayMode";
import { hasStoredSession } from "@/lib/firstLoad";

type FetchFn = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

const REFRESH = /\/auth\/v1\/token\?(?:.*&)?grant_type=refresh_token\b/;
const JSON_TYPE = { "Content-Type": "application/json" };

let held = false;
/** 새 로그인 표를 기다리느라 못 물은 것이 있었나 — 읽으면 잊는다 */
export const takeHeld = () => {
  const was = held;
  held = false;
  return was;
};

/** @param anonKey 공개 키 — 로그인 표가 없을 때 supabase-js 가 대신 붙인다 */
export const keepLogin =
  (base: FetchFn, anonKey?: string): FetchFn =>
  async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (
      anonKey && url.includes("/rest/v1/") && new Headers(init?.headers).get("Authorization") === `Bearer ${anonKey}` &&
      hasStoredSession() && !isSignageRoute(window.location.pathname)
    ) {
      held = true;
      return new Response(JSON.stringify({ code: "PGRST301", message: "로그인을 확인하고 있어요", details: null, hint: null }), { status: 401, headers: JSON_TYPE });
    }
    const res = await base(input, init);
    return res.status === 429 && REFRESH.test(url) ? new Response(await res.text(), { status: 503, headers: JSON_TYPE }) : res;
  };

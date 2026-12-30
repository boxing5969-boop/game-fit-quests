/**
 * 🔑 붐빌 때 로그아웃되지 않게 (2026-12-30 대표님 「1000명이여도 …」 · 문서 85)
 *
 * 로그인 표는 한 시간마다 새로 받는다. 서버는 같은 인터넷 주소에서 한꺼번에 30번이 넘게 오면 「너무 많다」(429)고 거절한다 —
 * 체육관 와이파이 하나로 서른 명 넘게 같은 때 앱을 켜면 그렇게 된다. 그런데 auth-js 는 429 를 「표가 죽었다」로 보고 로그아웃시킨다.
 * → 잠깐 바쁜 것(503)으로 바꿔 준다. 그러면 auth-js 가 로그인을 그대로 두고 잠시 뒤(0.2 · 0.4 · 0.8초 … 30초까지) 스스로 다시 받는다.
 * 새로 받는 요청만 — 비밀번호로 로그인하다 받은 429 는 「잠시 뒤에」 안내가 나가야 하니 그대로 둔다.
 */
type FetchFn = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

const REFRESH = /\/auth\/v1\/token\?(?:.*&)?grant_type=refresh_token\b/;

export const keepLogin =
  (base: FetchFn): FetchFn =>
  async (input, init) => {
    const res = await base(input, init);
    if (res.status !== 429) return res;
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    return REFRESH.test(url) ? new Response(await res.text(), { status: 503, headers: { "Content-Type": "application/json" } }) : res;
  };

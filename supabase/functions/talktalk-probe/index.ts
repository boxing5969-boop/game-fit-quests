// 톡톡 시험 통로 (2026-12-11 대표님 「테스트해보자」) — 시험 동안만 선릉 웹훅을 여기로.
//   POST /talktalk-probe/n/<지점>
//   - echo 이벤트: 봇 서버로 넘기지 않는다(봇이 echo 에 답하면 끝없이 오간다 — 네이버 문서 경고). 종류 · 앞 300자만 적고 200.
//   - 그 밖(open · send · leave …): 봇 서버의 같은 주소로 그대로 넘기고 그 답을 그대로 돌려준다(손님이 받는 답은 똑같다).
//     종류만 적는다(손님 말 내용은 적지 않는다).
//   톡톡 5초 제한 — supabase-js 없이 REST · 기록은 답을 돌려준 뒤 기다리지 않는다.
const UPSTREAM = "https://zippy-monkey-7321.boxing5969-boop.deno.net";
const SB_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

function record(row: Record<string, unknown>) {
  return fetch(`${SB_URL}/rest/v1/talktalk_probe_log`, {
    method: "POST",
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify(row),
  }).catch(() => undefined);
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const m = url.pathname.match(/\/n\/([a-z0-9_-]{1,40})\/?$/);
  if (req.method !== "POST" || !m) return new Response("not found", { status: 404 });
  const branch = m[1];
  const raw = await req.text();
  let body: Record<string, unknown> = {};
  try { body = JSON.parse(raw); } catch { /* 그대로 넘긴다 */ }
  const event = typeof body.event === "string" ? body.event : null;
  const tc = (body.textContent ?? null) as Record<string, unknown> | null;
  const opts = (body.options ?? null) as Record<string, unknown> | null;
  const user = typeof body.user === "string" ? body.user : "";
  const base = {
    branch, event,
    input_type: tc && typeof tc.inputType === "string" ? tc.inputType : null,
    user_tail: user ? user.slice(-4) : null,
    option_keys: opts ? Object.keys(opts).slice(0, 20) : null,
  };

  if (event === "echo") {
    const text = tc && typeof tc.text === "string" ? tc.text : JSON.stringify(body).slice(0, 300);
    const p = record({ ...base, text_head: text.slice(0, 300), forwarded: false });
    // @ts-ignore EdgeRuntime 는 Supabase 에서만
    globalThis.EdgeRuntime?.waitUntil?.(p);
    return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
  }

  let status = 0;
  let out = "{}";
  let ctype = "application/json";
  try {
    const r = await fetch(`${UPSTREAM}/n/${branch}`, {
      method: "POST",
      headers: { "Content-Type": req.headers.get("content-type") ?? "application/json" },
      body: raw,
      signal: AbortSignal.timeout(4500),
    });
    status = r.status;
    out = await r.text();
    ctype = r.headers.get("content-type") ?? ctype;
  } catch {
    status = 599;
  }
  const p = record({ ...base, forwarded: true, upstream_status: status });
  // @ts-ignore EdgeRuntime 는 Supabase 에서만
  globalThis.EdgeRuntime?.waitUntil?.(p);
  return new Response(out, { status: status >= 200 && status < 600 && status !== 599 ? status : 200, headers: { "Content-Type": ctype } });
});

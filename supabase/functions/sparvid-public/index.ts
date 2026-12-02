// 앱 밖 공개 링크 — 링크(token)로 영상 보기 (2026-12-03 대표님 「해줘 그리고 2단계 진행하자!」)
//   docs/features/64-스파링-영상.md 「앱 밖 공개 링크」 · DB supabase/migrations/20261203005422_video_public_links.sql
//   · 부르는 곳: 정적 페이지 https://myboxer153.com/watch/<token> (public/watch/index.html) — 로그인 없는 손님
//   · GET ?t=<token> 또는 POST {token} → 서비스 열쇠로 sparvid_public_view(token)
//       = 링크가 열려 있고 · 올린 회원이 그대로이고 · 아무도 막지 않았고 · 18세 미만이 없고 · 영상이 남아 있을 때만 ok
//     → 영상 · 포스터 서명 주소(1시간) + 종류 · 날짜 · 지점 · 닉네임 · 체험 문의(그 지점 네이버 지도 검색)
//   · 볼 때마다 views +1(서버 함수 안) · 다운로드 주소는 주지 않는다(서명 주소는 1시간 뒤 끝)
//   · verify_jwt = false (config.toml) — 손님이 부른다. token 하나만 믿는다(96비트 무작위 · 끄면 바로 끝).
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2";

const BUCKET = "member-videos";
const URL_SECONDS = 3600;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), {
    status: s,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const TOKEN_RE = /^[A-Za-z0-9_-]{10,40}$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "GET" && req.method !== "POST") return json({ ok: false, reason: "method" }, 405);
  try {
    let token = new URL(req.url).searchParams.get("t") ?? "";
    if (!token && req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      token = typeof (body as any)?.token === "string" ? (body as any).token : "";
    }
    token = token.trim();
    if (!TOKEN_RE.test(token)) return json({ ok: false, reason: "not_found" });

    const admin = createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false } });
    const { data, error } = await admin.rpc("sparvid_public_view", { _token: token });
    if (error) return json({ ok: false, reason: "error" }, 500);
    const r = (data ?? {}) as Record<string, any>;
    if (!r.ok) return json({ ok: false, reason: typeof r.reason === "string" ? r.reason : "closed" });

    const paths = [r.path, r.poster].filter((p): p is string => typeof p === "string" && p.length > 0);
    const { data: signed } = await admin.storage.from(BUCKET).createSignedUrls(paths, URL_SECONDS);
    const pick = (p: unknown) => (typeof p === "string" ? signed?.find((s) => s.path === p)?.signedUrl ?? null : null);
    const url = pick(r.path);
    if (!url) return json({ ok: false, reason: "expired" });

    const branch = typeof r.branch === "string" && r.branch.trim() ? r.branch.trim() : "153복싱짐";
    return json({
      ok: true,
      url,
      poster: pick(r.poster),
      kind: r.kind ?? null,
      duration: typeof r.duration === "number" ? r.duration : null,
      recordedAt: r.recorded_at ?? null,
      branch,
      names: typeof r.names === "string" ? r.names : null,
      expiresAt: r.expires_at ?? null,
      mapUrl: `https://map.naver.com/p/search/${encodeURIComponent(branch)}`,
    });
  } catch (_e) {
    return json({ ok: false, reason: "error" }, 500);
  }
});

// 링 카메라 10초 영상 통로 (2026-12-01 대표님 「영상으로 보려면 어떻게 해야 돼? 부드럽게 …」 → ① 지금 10초 영상 「추천대로 하자」)
//   docs/features/64-스파링-영상.md 「링 카메라 10초 영상」 · DB supabase/migrations/20261201165115_ring_camera_clip.sql
//   ① 노트북 도우미가 올린다 — POST ?request_id=<번호>&seconds=10&source=<녹화 파일|카메라>&width=1280&height=720
//      헤더 x-recorder-token(녹화 노트북 열쇠 원문 · DB 엔 sha256 만) · 몸통 = mp4(20MB 아래)
//      → _ringcam_clip_begin(열쇠 · 요청) 이 지점과 저장 경로를 정한다 → 비공개 저장소 ring-clips 에 올린다
//      → _ringcam_clip_done 이 최신 영상으로 적고 요청을 끝낸다 → 앞 영상은 바로 지운다(지점마다 최신 1개)
//   ② 앱이 볼 주소를 받는다 — POST {action:"url", branch} · 사용자 로그인(Authorization)
//      → 그 로그인으로 ringcam_clip_view(볼 수 있는 사람 = ringcam_can_view · 처음엔 대표님만) → 15분 서명 주소
//   ③ 하루 지난 영상 지우기 — POST {action:"cleanup"} · x-auto-key(internal_sync_config.auto_sync_key) · 크론 ring-clip-cleanup
//   · verify_jwt = false (config.toml) — 열쇠 · 로그인 · 자동 열쇠를 이 함수가 직접 본다. 저장소 정책 없음(서비스 열쇠만).
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2";

const BUCKET = "ring-clips";
const MAX_BYTES = 20 * 1024 * 1024;
const URL_SECONDS = 900;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const admin = () => createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false } });

// mp4 = 4번째 바이트부터 "ftyp"
const isMp4 = (b: Uint8Array) => b.length > 12 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70;
const numIn = (v: string | null, lo: number, hi: number): number | null => {
  const n = Number(v);
  return v !== null && Number.isFinite(n) && n >= lo && n <= hi ? n : null;
};
const short = (m: unknown) => String(m ?? "").slice(0, 200);

// ① 노트북 도우미 → 저장소
async function upload(req: Request, url: URL): Promise<Response> {
  const token = req.headers.get("x-recorder-token") ?? "";
  const requestId = Number(url.searchParams.get("request_id"));
  if (token.length < 20 || token.length > 300) return json({ ok: false, code: "FORBIDDEN" }, 403);
  if (!Number.isSafeInteger(requestId) || requestId <= 0) return json({ ok: false, code: "BAD_REQUEST" }, 400);
  if (Number(req.headers.get("content-length") ?? "0") > MAX_BYTES) return json({ ok: false, code: "TOO_BIG" }, 413);
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length < 1000 || bytes.length > MAX_BYTES) return json({ ok: false, code: "BAD_SIZE" }, 400);
  if (!isMp4(bytes)) return json({ ok: false, code: "NOT_MP4" }, 400);

  const app = admin();
  const { data: begin, error: bErr } = await app.rpc("_ringcam_clip_begin", { _token: token, _request_id: requestId });
  if (bErr || !(begin as any)?.path) {
    const badKey = /bad key/.test(bErr?.message ?? "");
    return json({ ok: false, code: badKey ? "FORBIDDEN" : "NO_REQUEST", message: short(bErr?.message) }, badKey ? 403 : 409);
  }
  const path = String((begin as any).path);
  const { error: upErr } = await app.storage.from(BUCKET).upload(path, bytes, {
    contentType: "video/mp4",
    upsert: true,
    cacheControl: "300",
  });
  if (upErr) return json({ ok: false, code: "STORAGE", message: short(upErr.message) }, 502);

  const width = numIn(url.searchParams.get("width"), 16, 4096);
  const height = numIn(url.searchParams.get("height"), 16, 4096);
  const { data: done, error: dErr } = await app.rpc("_ringcam_clip_done", {
    _token: token,
    _request_id: requestId,
    _path: path,
    _bytes: bytes.length,
    _seconds: numIn(url.searchParams.get("seconds"), 0.5, 60),
    _source: (url.searchParams.get("source") ?? "").slice(0, 60) || null,
    _width: width === null ? null : Math.round(width),
    _height: height === null ? null : Math.round(height),
  });
  if (dErr) {
    await app.storage.from(BUCKET).remove([path]); // 적지 못한 파일은 남기지 않는다
    return json({ ok: false, code: "NO_REQUEST", message: short(dErr.message) }, 409);
  }
  const old = (done as any)?.old_path ? String((done as any).old_path) : null;
  if (old) {
    const { error: rmErr } = await app.storage.from(BUCKET).remove([old]);
    if (rmErr) console.error("ring-clip remove old", rmErr.message); // 남으면 크론이 orphan 으로 지운다
  }
  return json({ ok: true, path, bytes: bytes.length, removed_old: !!old });
}

// ② 앱(로그인) → 15분 서명 주소
async function viewUrl(req: Request, body: Record<string, unknown>): Promise<Response> {
  const auth = req.headers.get("authorization") ?? "";
  if (!/^Bearer\s+\S+/i.test(auth)) return json({ ok: false, code: "LOGIN", message: "로그인이 필요해요" }, 401);
  const branch = typeof body.branch === "string" ? body.branch.slice(0, 80) : "";
  if (!branch) return json({ ok: false, code: "BAD_REQUEST" }, 400);
  const user = createClient(SUPABASE_URL, ANON, {
    auth: { persistSession: false },
    global: { headers: { Authorization: auth } },
  });
  const { data: clip, error } = await user.rpc("ringcam_clip_view", { _branch: branch });
  if (error) {
    const msg = /[가-힣]/.test(error.message) ? error.message.replace(/^.*?ERROR:\s*/, "") : "영상을 볼 수 없어요";
    return json({ ok: false, code: "FORBIDDEN", message: msg }, 403);
  }
  const c = clip as any;
  if (!c?.path) return json({ ok: true, url: null, clip: null });
  const { data: signed, error: sErr } = await admin().storage.from(BUCKET).createSignedUrl(String(c.path), URL_SECONDS);
  if (sErr || !signed?.signedUrl) return json({ ok: false, code: "STORAGE", message: "영상 주소를 만들지 못했어요" }, 502);
  return json({
    ok: true,
    url: signed.signedUrl,
    expires_in: URL_SECONDS,
    clip: { at: c.at, source: c.source, seconds: c.seconds, bytes: c.bytes, width: c.width, height: c.height },
  });
}

// ③ 크론 → 하루 지난 영상 · 붙지 않은 파일 지우기
async function cleanup(req: Request): Promise<Response> {
  const app = admin();
  const provided = req.headers.get("x-auto-key") ?? "";
  const { data: cfg } = await app.from("internal_sync_config").select("value").eq("key", "auto_sync_key").maybeSingle();
  if (!provided || !cfg?.value || provided !== cfg.value) return json({ ok: false, code: "FORBIDDEN" }, 403);
  const { data: rows, error } = await app.rpc("_ringcam_clip_targets");
  if (error) return json({ ok: false, code: "TARGETS", message: short(error.message) }, 500);
  const paths = [...new Set(((rows ?? []) as { path: string }[]).map((r) => r.path).filter(Boolean))];
  if (paths.length === 0) return json({ ok: true, found: 0 });
  const { data: removed, error: rmErr } = await app.storage.from(BUCKET).remove(paths);
  if (rmErr) return json({ ok: false, code: "STORAGE", message: short(rmErr.message) }, 502);
  const { data: cleared, error: cErr } = await app.rpc("_ringcam_clip_clear", { _paths: paths });
  return json({ ok: !cErr, found: paths.length, removed: (removed ?? []).length, cleared: cleared ?? 0, clearError: cErr?.message ?? null });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, code: "METHOD" }, 405);
  const url = new URL(req.url);
  try {
    if (url.searchParams.has("request_id")) return await upload(req, url);
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    if (body?.action === "url") return await viewUrl(req, body);
    if (body?.action === "cleanup") return await cleanup(req);
    return json({ ok: false, code: "BAD_REQUEST" }, 400);
  } catch (e) {
    console.error("ring-clip", e);
    return json({ ok: false, code: "ERROR", message: short((e as Error)?.message ?? e) }, 500);
  }
});

// 노트북 경기 영상 올리기 · 보관 끝난 영상 지우기 (2026-12-01 대표님 ③ 「회원님 미트 · 스파링 다시 보기」 「다음가자」)
//   docs/features/64-스파링-영상.md 「노트북 자동 올리기」 · DB supabase/migrations/20261201185150_sparring_recorder_upload.sql
//   ① begin   POST {action:"begin", code}  · 머리글 x-recorder-token(녹화 노트북 열쇠 원문 · DB 엔 sha256 만)
//             → _sparvid_rec_begin(열쇠의 지점 · 끝난 경기 · 촬영 동의 · 아직 안 올림) → 서명된 올리기 주소 두 개(영상 · 포스터)
//             노트북이 그 주소로 바로 PUT 한다(이 함수를 거치지 않아 큰 파일도 된다 · 저장소 member-videos 한도 50MB).
//   ② done    POST {action:"done", code, duration} · 같은 머리글 → _sparvid_rec_done → 영상(30일) · 나온 사람 · 알림
//             동의가 그사이 바뀌었으면 올린 파일을 바로 지운다.
//   ③ cleanup POST {action:"cleanup"} · x-auto-key(internal_sync_config.auto_sync_key) · 크론 sparvid-storage-cleanup
//             → _sparvid_storage_targets(보관 끝 · 내린 영상 · 붙지 않은 파일) → 저장소에서 지움 → _sparvid_storage_mark
//   · verify_jwt = false (config.toml) — 열쇠 · 자동 열쇠를 이 함수가 직접 본다. 저장소 정책은 그대로(보기는 sparvid_can_view_object).
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2";

const BUCKET = "member-videos";
const MAX_BYTES = 50 * 1024 * 1024;
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = () => createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false } });
const short = (m: unknown) => String(m ?? "").slice(0, 200);
// 경기 번호 = <지점 짧은 이름>-<YYMMDD>-<번호> (sunreung-261201-03)
const codeOf = (v: unknown) => (typeof v === "string" && /^[a-z0-9]{1,24}-\d{6}-\d{2,3}$/.test(v) ? v : null);

// DB 오류 → 노트북이 알아듣는 짧은 말
const reason = (m: string): { code: string; status: number } => {
  if (/bad key/.test(m)) return { code: "FORBIDDEN", status: 403 };
  if (/no match/.test(m)) return { code: "NO_MATCH", status: 404 };
  if (/already/.test(m)) return { code: "ALREADY", status: 409 };
  if (/not done/.test(m)) return { code: "NOT_DONE", status: 409 };
  if (/consent|not allowed/.test(m)) return { code: "NO_CONSENT", status: 409 };
  if (/no file/.test(m)) return { code: "NO_FILE", status: 409 };
  return { code: "DB", status: 500 };
};

async function begin(token: string, body: Record<string, unknown>): Promise<Response> {
  const code = codeOf(body.code);
  if (!code) return json({ ok: false, code: "BAD_REQUEST" }, 400);
  const app = admin();
  const { data, error } = await app.rpc("_sparvid_rec_begin", { _token: token, _code: code });
  if (error || !(data as any)?.path) {
    const r = reason(error?.message ?? "");
    return json({ ok: false, code: r.code, message: short(error?.message) }, r.status);
  }
  const d = data as { path: string; poster: string; kind: string };
  const v = await app.storage.from(BUCKET).createSignedUploadUrl(d.path, { upsert: true });
  const p = await app.storage.from(BUCKET).createSignedUploadUrl(d.poster, { upsert: true });
  if (v.error || p.error || !v.data?.token || !p.data?.token) {
    return json({ ok: false, code: "STORAGE", message: short(v.error?.message ?? p.error?.message) }, 502);
  }
  return json({
    ok: true,
    kind: d.kind,
    bucket: BUCKET,
    path: d.path,
    poster: d.poster,
    video_token: v.data.token,
    poster_token: p.data.token,
    max_bytes: MAX_BYTES,
  });
}

async function done(token: string, body: Record<string, unknown>): Promise<Response> {
  const code = codeOf(body.code);
  if (!code) return json({ ok: false, code: "BAD_REQUEST" }, 400);
  const dur = Number(body.duration);
  const app = admin();
  const { data, error } = await app.rpc("_sparvid_rec_done", {
    _token: token,
    _code: code,
    _duration: Number.isFinite(dur) && dur > 0 && dur <= 7200 ? dur : null,
  });
  if (error) {
    const r = reason(error.message);
    // 그사이 동의를 거두었거나 경기가 바뀌었으면 올린 파일을 남기지 않는다
    if (r.code === "NO_CONSENT") await app.storage.from(BUCKET).remove([`rec/${code}.mp4`, `rec/${code}.jpg`]);
    return json({ ok: false, code: r.code, message: short(error.message) }, r.status);
  }
  return json({ ok: true, ...(data as Record<string, unknown>) });
}

async function cleanup(req: Request): Promise<Response> {
  const app = admin();
  const provided = req.headers.get("x-auto-key") ?? "";
  const { data: cfg } = await app.from("internal_sync_config").select("value").eq("key", "auto_sync_key").maybeSingle();
  if (!provided || !cfg?.value || provided !== cfg.value) return json({ ok: false, code: "FORBIDDEN" }, 403);
  const { data: rows, error } = await app.rpc("_sparvid_storage_targets", { _limit: 500 });
  if (error) return json({ ok: false, code: "TARGETS", message: short(error.message) }, 500);
  const paths = [...new Set(((rows ?? []) as { path: string }[]).map((r) => r.path).filter(Boolean))];
  let removed = 0;
  for (let i = 0; i < paths.length; i += 100) {
    const { data: gone, error: rmErr } = await app.storage.from(BUCKET).remove(paths.slice(i, i + 100));
    if (rmErr) return json({ ok: false, code: "STORAGE", message: short(rmErr.message), removed }, 502);
    removed += (gone ?? []).length;
  }
  const { data: marked, error: mErr } = await app.rpc("_sparvid_storage_mark");
  return json({ ok: !mErr, found: paths.length, removed, marked: marked ?? 0, markError: mErr?.message ?? null });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, code: "METHOD" }, 405);
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    if (body?.action === "cleanup") return await cleanup(req);
    const token = req.headers.get("x-recorder-token") ?? "";
    if (token.length < 20 || token.length > 300) return json({ ok: false, code: "FORBIDDEN" }, 403);
    if (body?.action === "begin") return await begin(token, body);
    if (body?.action === "done") return await done(token, body);
    return json({ ok: false, code: "BAD_REQUEST" }, 400);
  } catch (e) {
    console.error("sparvid-recorder", e);
    return json({ ok: false, code: "ERROR", message: short((e as Error)?.message ?? e) }, 500);
  }
});

// 스파링 영상 유튜브 자동 보관 (2026-12-02 대표님 「이거진행하자」 — 유튜브 Data API 2026-11-02 정책 바뀜 뒤)
//   docs/features/64-스파링-영상.md 「유튜브 자동 보관」 · DB supabase/migrations/20261202170512_sparvid_youtube.sql
//   ① connect    POST {action:"connect", return_to?} · 로그인(전체관리자) → 구글 로그인 주소(계정 · 브랜드 채널 고르기 · 오래 쓰는 열쇠)
//   ② callback   GET  …/sparvid-youtube/callback?code&state (구글이 돌려보냄) → 열쇠는 Vault 에만 · 채널 이름 적기
//                → return_to 가 있으면 앱으로(?yt=ok|cancel|…) · 없으면 글 한 줄(supabase.co 주소는 HTML 을 못 보여 준다)
//   ③ tick       POST {action:"tick"} · x-auto-key · 크론 sparvid-youtube-tick(_sparvid_yt_kick · 할 일이 있을 때만)
//                → 지우기(내림 · 1년 · 동의 거둠) → 처리 확인(끝나면 앱 영상을 유튜브 영상으로) → 올리기(한 번에 2개 · 일부공개)
//   ④ test       POST {action:"test"} · 로그인(전체관리자) 또는 x-auto-key → 3초짜리 시험 영상 올리기 → 처리 확인 → 지우기
//   ⑤ disconnect POST {action:"disconnect"} · 로그인(전체관리자) → 구글 열쇠 거두기 · Vault 지우기
//   ⑥ check      POST {action:"check"} · 로그인(전체관리자) 또는 x-auto-key → 비밀값을 보여 주지 않고 모양 · 끝 4자 ·
//                구글이 받아 주는지(가짜 코드로 토큰 주소를 두드려 invalid_grant = 맞음 · invalid_client = 틀림) (v2 · 12-02 저녁)
//   · v2(2026-12-02 18시): 첫 연결이 「invalid_client」로 실패 → 비밀값 앞뒤 빈칸을 자르고(trim) ·
//     state 는 연결이 끝까지 됐을 때만 쓴 것으로 표시(실패하면 같은 링크로 다시 할 수 있게) · check 추가.
//   · v3(같은 날 18시 반): 첫 시험에서 올린 지 5초 뒤 상태 보기가 영상을 못 찾고(missing) 지우기가 404 였을 수 있어
//     「지운 것」을 확인할 수 없었다 → test 는 유튜브가 영상을 보여 줄 때까지 기다렸다 지우고(204 확인) 다시 없어졌는지 본다 ·
//     ⑦ probe {action:"probe", ids:[…]}(전체관리자 · x-auto-key) = 영상 몇 개의 지금 상태(missing = 없음).
//   · verify_jwt = false (config.toml) — 구글이 돌려보내는 주소에는 로그인이 없다. 로그인 · 자동 열쇠는 이 함수가 직접 본다.
//   · 클라이언트 비밀번호 = 비밀값 GOOGLE_YT_CLIENT_SECRET(대표님이 대시보드에 직접 · 2026-12-02 · 프런트에는 없음)
//   · 리디렉션 주소는 구글 콘솔(myboxer153-video · OAuth 클라이언트 sparvid-youtube)에 등록한 그대로.
//   · 영상 제목 · 설명에 회원 이름을 넣지 않는다(지점 · 날짜만).
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2";

const CLIENT_ID = "588248704757-rh58mprpk4m47c4rs5i074ddunlnot15.apps.googleusercontent.com";
const CLIENT_SECRET = (Deno.env.get("GOOGLE_YT_CLIENT_SECRET") ?? "").trim();
const REDIRECT_URI = "https://whnczhxyjmyywhlfbgsd.supabase.co/functions/v1/sparvid-youtube/callback";
const SCOPE = "https://www.googleapis.com/auth/youtube.force-ssl";
const BUCKET = "member-videos";
const YT = "https://www.googleapis.com/youtube/v3";
const YT_UP = "https://www.googleapis.com/upload/youtube/v3/videos";
const UPLOADS_PER_TICK = 2;
const TICK_BUDGET_MS = 240_000;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const text = (m: string, s = 200) =>
  new Response(m, { status: s, headers: { "Content-Type": "text/plain; charset=utf-8" } });

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = () => createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false } });
const short = (m: unknown) => String(m ?? "").slice(0, 300);
const msg = (e: unknown) => short((e as Error)?.message ?? e);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// 앱으로 돌아갈 주소 — 우리 앱 주소만
const RETURN_OK =
  /^(https:\/\/((www\.)?myboxer153\.com|([a-z0-9-]+\.)?game-fit-quests\.pages\.dev)|http:\/\/localhost(:\d+)?)(\/|$)/;
function safeReturn(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 400) return null;
  try {
    const u = new URL(v);
    u.hash = "";
    u.searchParams.delete("yt");
    const s = u.toString();
    return RETURN_OK.test(s) ? s : null;
  } catch {
    return null;
  }
}

function randomHex(bytes: number): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// 구글 오류 → 종류: auth(다시 연결) · quota(태평양 자정까지 쉼) · temp(다음 번에) · bad · gone
class YtError extends Error {
  constructor(public kind: "auth" | "quota" | "temp" | "bad" | "gone", message: string) {
    super(message);
  }
}
async function googleError(res: Response, what: string): Promise<YtError> {
  let body: any = null;
  try {
    body = await res.json();
  } catch { /* 몸통 없음 */ }
  const reason = String(body?.error?.errors?.[0]?.reason ?? body?.error?.status ?? "");
  const m = short(`${what} ${res.status} ${reason} ${body?.error?.message ?? ""}`.trim());
  if (res.status === 401) return new YtError("auth", m);
  if (/quotaExceeded|dailyLimitExceeded|uploadLimitExceeded/i.test(reason)) return new YtError("quota", m);
  if (/rateLimitExceeded|userRateLimitExceeded/i.test(reason) || res.status === 429 || res.status >= 500) {
    return new YtError("temp", m);
  }
  if (res.status === 403 && /insufficientPermissions|youtubeSignupRequired|authError/i.test(reason)) {
    return new YtError("auth", m);
  }
  if (res.status === 404) return new YtError("gone", m);
  return new YtError("bad", m);
}

// 유튜브 하루 한도는 태평양 시간 자정에 다시 찬다 → 그때 + 5분까지 쉼
function nextPacificMidnight(now = new Date()): Date {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Los_Angeles",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now).map((p) => [p.type, p.value]),
  );
  const localAsUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  const offset = localAsUtc - now.getTime();
  const nextLocalMidnight = Date.UTC(+parts.year, +parts.month - 1, +parts.day + 1, 0, 0, 0);
  return new Date(nextLocalMidnight - offset + 5 * 60_000);
}

async function autoKeyOk(req: Request): Promise<boolean> {
  const provided = req.headers.get("x-auto-key") ?? "";
  if (!provided) return false;
  const { data: cfg } = await admin().from("internal_sync_config").select("value").eq("key", "auto_sync_key").maybeSingle();
  return !!cfg?.value && provided === cfg.value;
}

// 전체관리자 로그인(처음엔 대표님만)
async function adminUid(req: Request): Promise<string | null> {
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (jwt.length < 20) return null;
  const app = admin();
  const { data, error } = await app.auth.getUser(jwt);
  if (error || !data?.user) return null;
  const { data: ok } = await app.rpc("_sparvid_yt_can_admin", { _uid: data.user.id });
  return ok === true ? data.user.id : null;
}

async function accessToken(app: ReturnType<typeof admin>): Promise<string> {
  if (!CLIENT_SECRET) throw new YtError("auth", "비밀값 GOOGLE_YT_CLIENT_SECRET 이 없어요");
  const { data: refresh, error } = await app.rpc("_sparvid_yt_token");
  if (error) throw new YtError("temp", "열쇠 읽기 " + short(error.message));
  if (!refresh) throw new YtError("auth", "유튜브 채널이 연결돼 있지 않아요");
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      refresh_token: String(refresh),
      grant_type: "refresh_token",
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) {
    if (["invalid_grant", "invalid_client", "unauthorized_client"].includes(j.error)) {
      throw new YtError("auth", `구글 열쇠가 막혔어요(${j.error}) — 채널을 다시 연결해 주세요`);
    }
    throw new YtError("temp", `구글 열쇠 ${r.status} ${j.error ?? ""}`);
  }
  return String(j.access_token);
}

const videoMeta = (title: string) => ({
  snippet: {
    title,
    description: "153복싱짐 마이복서153 링 카메라 훈련 영상입니다. 일부공개로 보관하며 1년 뒤 자동으로 지워져요.",
    categoryId: "17",
    defaultLanguage: "ko",
  },
  status: {
    privacyStatus: "unlisted",
    selfDeclaredMadeForKids: false,
    containsSyntheticMedia: false,
    embeddable: true,
    publicStatsViewable: false,
    license: "youtube",
  },
});

// 이어 올리기(resumable) — 앞서 만든 주소가 있으면 다 올라갔는지 먼저 묻고, 덜 올라간 데부터 잇는다
async function ytUpload(
  token: string,
  bytes: Uint8Array<ArrayBuffer>,
  meta: unknown,
  session: string | null,
  onSession?: (url: string) => Promise<void>,
): Promise<string> {
  const size = bytes.byteLength;
  let start = 0;
  if (session) {
    const st = await fetch(session, {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}`, "Content-Range": `bytes */${size}` },
      body: new Uint8Array(0),
    });
    if (st.status === 200 || st.status === 201) {
      const j = await st.json().catch(() => null);
      if (j?.id) return String(j.id);
    } else {
      if (st.status === 308) {
        const m = (st.headers.get("range") ?? "").match(/bytes=0-(\d+)/);
        start = m ? Number(m[1]) + 1 : 0;
      } else {
        session = null; // 주소가 끝났음(404 · 410) → 새로 시작
      }
      await st.body?.cancel();
    }
  }
  if (!session) {
    start = 0;
    const r = await fetch(`${YT_UP}?uploadType=resumable&part=snippet,status&notifySubscribers=false`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": "video/mp4",
        "X-Upload-Content-Length": String(size),
      },
      body: JSON.stringify(meta),
    });
    if (!r.ok) throw await googleError(r, "올리기 시작");
    await r.body?.cancel();
    session = r.headers.get("location");
    if (!session) throw new YtError("temp", "올리기 주소를 못 받음");
    if (onSession) await onSession(session);
  }
  const headers: Record<string, string> = { Authorization: `Bearer ${token}`, "Content-Type": "video/mp4" };
  if (start > 0) headers["Content-Range"] = `bytes ${start}-${size - 1}/${size}`;
  const put = await fetch(session, { method: "PUT", headers, body: start > 0 ? bytes.subarray(start) : bytes });
  if (put.status === 200 || put.status === 201) {
    const j = await put.json().catch(() => null);
    if (j?.id) return String(j.id);
    throw new YtError("temp", "올렸지만 영상 번호가 없음");
  }
  throw await googleError(put, "올리기");
}

/** 지우기 — 204 지움 · 404 없음(그대로 돌려준다) · 그 밖은 오류 */
async function ytDeleteCode(token: string, id: string): Promise<number> {
  const r = await fetch(`${YT}/videos?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (r.status === 204 || r.status === 404) {
    await r.body?.cancel();
    return r.status;
  }
  throw await googleError(r, "지우기");
}

// 크론 지우기 대상은 이미 유튜브 처리가 끝났거나(보관 중) 실패한 영상이라 404 = 이미 없음
async function ytDelete(token: string, id: string): Promise<void> {
  await ytDeleteCode(token, id);
}

async function ytStatus(token: string, ids: string[]): Promise<Map<string, any>> {
  const r = await fetch(`${YT}/videos?part=status&id=${ids.map(encodeURIComponent).join(",")}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!r.ok) throw await googleError(r, "상태 보기");
  const j = await r.json();
  return new Map(((j.items ?? []) as any[]).map((it) => [String(it.id), it]));
}

// ① 연결 시작
async function connect(uid: string, body: Record<string, unknown>): Promise<Response> {
  if (!CLIENT_SECRET) return json({ ok: false, code: "NO_SECRET", message: "비밀값 GOOGLE_YT_CLIENT_SECRET 이 없어요" }, 500);
  const state = randomHex(24);
  const { error } = await admin().rpc("_sparvid_yt_state_put", {
    _state: state,
    _user: uid,
    _return_to: safeReturn(body.return_to),
  });
  if (error) return json({ ok: false, code: "DB", message: short(error.message) }, 500);
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.searchParams.set("client_id", CLIENT_ID);
  u.searchParams.set("redirect_uri", REDIRECT_URI);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", SCOPE);
  u.searchParams.set("access_type", "offline");
  u.searchParams.set("prompt", "select_account consent");
  u.searchParams.set("state", state);
  return json({ ok: true, url: u.toString() });
}

// ② 구글이 돌려보냄
async function callback(url: URL): Promise<Response> {
  const app = admin();
  const state = url.searchParams.get("state") ?? "";
  // state 는 먼저 보기만 한다(30분 · 아직 안 씀) — 연결이 끝까지 됐을 때만 쓴 것으로 표시해서, 중간에 실패하면 같은 링크로 다시
  const { data: peek } = /^[0-9a-f]{32,128}$/.test(state)
    ? await app.from("sparvid_yt_oauth_states").select("user_id, return_to, created_at, used_at").eq("state", state).maybeSingle()
    : { data: null };
  const fresh = !!peek && !peek.used_at && Date.parse(String(peek.created_at)) > Date.now() - 30 * 60_000;
  const st = fresh ? ({ user_id: String(peek!.user_id), return_to: (peek!.return_to as string | null) ?? null }) : null;
  const back = (code: string, line: string) => {
    if (st?.return_to) {
      const u = new URL(st.return_to);
      u.searchParams.set("yt", code);
      return Response.redirect(u.toString(), 302);
    }
    return text(`${line}\n\n이 창은 닫으셔도 돼요. (마이복서153)`);
  };
  if (!st?.user_id) return back("expired", "⏰ 연결 시간이 지났어요. 「연결하기」를 다시 눌러 주세요.");
  if (url.searchParams.get("error")) return back("cancel", "연결을 취소했어요. 다시 하려면 「연결하기」를 눌러 주세요.");
  const code = url.searchParams.get("code");
  if (!code) return back("cancel", "구글이 연결 코드를 주지 않았어요. 「연결하기」를 다시 눌러 주세요.");
  const tr = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      redirect_uri: REDIRECT_URI,
      grant_type: "authorization_code",
    }),
  });
  const tok = await tr.json().catch(() => ({}));
  if (!tr.ok || !tok.access_token) {
    console.error("sparvid-youtube token", tr.status, tok?.error);
    if (tok?.error === "invalid_client") {
      return back("error", "구글이 우리 앱 비밀번호를 받지 않았어요(invalid_client). 클로드에게 알려 주세요 — 비밀값을 고친 뒤 같은 링크로 다시 하면 돼요.");
    }
    return back("error", `구글 열쇠를 받지 못했어요(${tok?.error ?? tr.status}). 같은 링크로 다시 해 주세요.`);
  }
  if (!String(tok.scope ?? "").includes("youtube")) {
    return back("noscope", "유튜브 권한 체크가 빠졌어요. 다시 연결하면서 유튜브 항목에 체크해 주세요.");
  }
  if (!tok.refresh_token) {
    return back(
      "norefresh",
      "구글이 오래 쓰는 열쇠를 주지 않았어요. 구글 계정 → 보안 → 타사 앱 연결에서 myboxer153-video 를 지운 뒤 다시 연결해 주세요.",
    );
  }
  const cr = await fetch(`${YT}/channels?part=snippet&mine=true`, {
    headers: { Authorization: `Bearer ${tok.access_token}` },
  });
  const cj = await cr.json().catch(() => ({}));
  const ch = cj?.items?.[0];
  if (!cr.ok || !ch?.id) {
    return back("nochannel", "이 계정에는 유튜브 채널이 없어요. 153 채널 계정(브랜드 계정)을 골라 다시 연결해 주세요.");
  }
  const title = String(ch.snippet?.title ?? ch.id);
  const { error } = await app.rpc("_sparvid_yt_save_token", {
    _channel_id: String(ch.id),
    _channel_title: title,
    _refresh: String(tok.refresh_token),
    _scope: String(tok.scope ?? ""),
    _by: st.user_id,
  });
  if (error) return back("error", "열쇠를 저장하지 못했어요: " + short(error.message));
  await app.rpc("_sparvid_yt_state_take", { _state: state }); // 이제 쓴 링크로 표시
  return back("ok", `✅ 유튜브 채널 「${title}」이(가) 연결됐어요.`);
}

// ③ 크론 — 지우기 → 처리 확인 → 올리기
async function tick(): Promise<Record<string, unknown>> {
  const t0 = Date.now();
  const app = admin();
  const out: Record<string, any> = { removed: 0, dropped: 0, switched: 0, uploaded: 0, failed: 0, errors: [] as string[] };
  const stopOn = async (e: unknown): Promise<boolean> => {
    if (!(e instanceof YtError)) return false;
    if (e.kind === "auth") {
      await app.rpc("_sparvid_yt_link_error", { _error: e.message, _auth: true });
      out.stop = e.message;
      return true;
    }
    if (e.kind === "quota") {
      await app.rpc("_sparvid_yt_pause", { _until: nextPacificMidnight().toISOString(), _error: e.message });
      out.stop = e.message;
      return true;
    }
    return false;
  };

  let token: string;
  try {
    token = await accessToken(app);
  } catch (e) {
    if (!(await stopOn(e))) await app.rpc("_sparvid_yt_link_error", { _error: msg(e), _auth: false });
    return { ok: false, ...out, stop: msg(e) };
  }

  // 1) 지우기 먼저 — 동의를 거둔 영상이 유튜브에 남아 있지 않게
  const { data: dels } = await app.rpc("_sparvid_yt_delete_targets", { _limit: 20 });
  for (const d of (dels ?? []) as { job_id: number; yt_id: string; mode: string; reason: string }[]) {
    if (Date.now() - t0 > TICK_BUDGET_MS) break;
    try {
      await ytDelete(token, d.yt_id);
      await app.rpc("_sparvid_yt_deleted", { _job: d.job_id, _reason: d.reason });
      if (d.mode === "drop") out.dropped++;
      else out.removed++;
    } catch (e) {
      if (await stopOn(e)) return { ok: false, ...out };
      out.errors.push(`지우기 ${d.yt_id}: ${msg(e)}`);
    }
  }

  // 2) 처리 확인 — 끝나면 앱 영상을 유튜브 영상으로(보관 1년)
  const { data: procs } = await app.rpc("_sparvid_yt_processing", { _limit: 50 });
  const plist = (procs ?? []) as { job_id: number; yt_id: string; uploaded_at: string }[];
  if (plist.length) {
    try {
      const items = await ytStatus(token, plist.map((p) => p.yt_id));
      for (const p of plist) {
        const it = items.get(p.yt_id);
        const ageMin = (Date.now() - Date.parse(p.uploaded_at)) / 60_000;
        if (!it) {
          if (ageMin > 120) {
            await app.rpc("_sparvid_yt_failed", { _job: p.job_id, _error: "유튜브에서 영상을 찾지 못함" });
            out.failed++;
          }
          continue;
        }
        const us = String(it.status?.uploadStatus ?? "");
        if (us === "processed") {
          const { data: res } = await app.rpc("_sparvid_yt_finish", { _job: p.job_id });
          if (res === "switched") out.switched++;
          else if (res === "delete") {
            await ytDelete(token, p.yt_id);
            await app.rpc("_sparvid_yt_deleted", { _job: p.job_id, _reason: "blocked" });
            out.removed++;
          }
        } else if (us === "failed" || us === "rejected" || us === "deleted") {
          const why = it.status?.failureReason ?? it.status?.rejectionReason ?? "";
          await app.rpc("_sparvid_yt_failed", { _job: p.job_id, _error: `유튜브 처리 실패: ${us}(${why})` });
          out.failed++;
        } else if (ageMin > 360) {
          await app.rpc("_sparvid_yt_failed", { _job: p.job_id, _error: "유튜브 처리가 6시간 넘게 끝나지 않음" });
          out.failed++;
        }
      }
    } catch (e) {
      if (await stopOn(e)) return { ok: false, ...out };
      out.errors.push(`처리 확인: ${msg(e)}`);
    }
  }

  // 3) 올리기 — 한 번에 2개까지(앱 저장소 → 유튜브 일부공개)
  for (let i = 0; i < UPLOADS_PER_TICK; i++) {
    if (Date.now() - t0 > TICK_BUDGET_MS - 120_000) break;
    const { data: rows, error } = await app.rpc("_sparvid_yt_claim", { _limit: 1 });
    if (error) {
      out.errors.push("잡기 " + short(error.message));
      break;
    }
    const job = ((rows ?? []) as any[])[0] as
      | { job_id: number; video_id: string; path: string; title: string; upload_url: string | null }
      | undefined;
    if (!job) break;
    try {
      const { data: blob, error: dErr } = await app.storage.from(BUCKET).download(job.path);
      if (dErr || !blob) throw new YtError("bad", "앱 저장소 파일을 못 받음 " + short(dErr?.message));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const ytId = await ytUpload(token, bytes, videoMeta(job.title), job.upload_url, async (u) => {
        await app.rpc("_sparvid_yt_session", { _job: job.job_id, _url: u });
      });
      const { error: uErr } = await app.rpc("_sparvid_yt_uploaded", { _job: job.job_id, _yt_id: ytId });
      if (uErr) throw new YtError("temp", "기록 " + short(uErr.message));
      out.uploaded++;
    } catch (e) {
      const kind = e instanceof YtError ? e.kind : "temp";
      await app.rpc("_sparvid_yt_failed", { _job: job.job_id, _error: msg(e), _keep_try: kind === "quota" || kind === "auth" });
      out.failed++;
      if (await stopOn(e)) return { ok: false, ...out };
    }
  }
  return { ok: true, ...out, ms: Date.now() - t0 };
}

// ④ 연결 시험 — 3초짜리 빈 화면 영상(회원 영상 아님)을 일부공개로 올렸다가 바로 지운다
const TEST_MP4_B64 = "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";
async function test(): Promise<Response> {
  const t0 = Date.now();
  const app = admin();
  let token: string;
  try {
    token = await accessToken(app);
  } catch (e) {
    return json({ ok: false, step: "token", message: msg(e) });
  }
  const { data: link } = await app.from("sparvid_yt_link").select("channel_title, channel_id").eq("id", 1).maybeSingle();
  const bytes = Uint8Array.from(atob(TEST_MP4_B64), (c) => c.charCodeAt(0));
  let id = "";
  try {
    id = await ytUpload(token, bytes, {
      snippet: { title: "연결 시험 · 곧 지워요", description: "마이복서153 유튜브 연결 시험 영상이에요. 바로 지워요.", categoryId: "17" },
      status: { privacyStatus: "unlisted", selfDeclaredMadeForKids: false, embeddable: true, publicStatsViewable: false },
    }, null);
  } catch (e) {
    return json({ ok: false, step: "upload", kind: (e as YtError)?.kind ?? null, message: msg(e), channel: link?.channel_title ?? null });
  }
  // 유튜브가 영상을 보여 줄 때까지(처리 끝 · 실패) 5초마다 · 최대 1분 — 바로 지우면 아직 못 찾아 404 일 수 있다
  const polls: string[] = [];
  let processing = "missing";
  for (let i = 0; i < 12; i++) {
    await sleep(5000);
    try {
      const it = (await ytStatus(token, [id])).get(id);
      processing = it ? String(it.status?.uploadStatus ?? "?") : "missing";
    } catch {
      processing = "error";
    }
    polls.push(processing);
    if (["processed", "failed", "rejected", "deleted"].includes(processing)) break;
  }
  let deleteStatus = 0;
  let deleteError: string | null = null;
  try {
    deleteStatus = await ytDeleteCode(token, id);
  } catch (e) {
    deleteError = msg(e);
  }
  await sleep(3000);
  let after = "error";
  try {
    const it = (await ytStatus(token, [id])).get(id);
    after = it ? String(it.status?.uploadStatus ?? "?") : "missing";
  } catch { /* 그대로 */ }
  const deleted = deleteStatus === 204 && after === "missing";
  if (deleted) {
    await app.from("sparvid_yt_link").update({ last_ok_at: new Date().toISOString(), last_error: null, last_error_at: null })
      .eq("id", 1);
  }
  return json({
    ok: deleted,
    channel: link?.channel_title ?? null,
    channel_id: link?.channel_id ?? null,
    video_id: id,
    processing,
    polls,
    delete_status: deleteStatus,
    after,
    deleted,
    delete_error: deleteError,
    ms: Date.now() - t0,
  });
}

// ⑦ 영상 몇 개의 지금 상태 — missing = 유튜브에 없음(또는 아직 못 찾음)
async function probe(body: Record<string, unknown>): Promise<Response> {
  const ids = (Array.isArray(body.ids) ? body.ids : [])
    .map((v) => String(v))
    .filter((v) => /^[A-Za-z0-9_-]{11}$/.test(v))
    .slice(0, 50);
  if (ids.length === 0) return json({ ok: false, code: "BAD_REQUEST" }, 400);
  let token: string;
  try {
    token = await accessToken(admin());
  } catch (e) {
    return json({ ok: false, step: "token", message: msg(e) });
  }
  const m = await ytStatus(token, ids);
  return json({
    ok: true,
    videos: Object.fromEntries(
      ids.map((v) => {
        const it = m.get(v);
        return [v, it ? { upload: it.status?.uploadStatus ?? null, privacy: it.status?.privacyStatus ?? null } : "missing"];
      }),
    ),
  });
}

// ⑥ 열쇠 점검 — 비밀값은 보여 주지 않는다(길이 · 빈칸 · GOCSPX- 모양 · 끝 4자 · 구글 대답만)
async function check(): Promise<Response> {
  const raw = Deno.env.get("GOOGLE_YT_CLIENT_SECRET") ?? "";
  const trimmed = raw.trim();
  let google: string | null = null;
  if (trimmed) {
    const r = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: "4/0-sparvid-check",
        client_id: CLIENT_ID,
        client_secret: trimmed,
        redirect_uri: REDIRECT_URI,
        grant_type: "authorization_code",
      }),
    });
    const j = await r.json().catch(() => ({}));
    google = `${r.status} ${j.error ?? ""}`.trim(); // 400 invalid_grant = 클라이언트 맞음 · 401 invalid_client = 비밀번호 틀림
  }
  return json({
    ok: true,
    set: raw.length > 0,
    length: trimmed.length,
    had_space: raw !== trimmed,
    gocspx: trimmed.startsWith("GOCSPX-"),
    tail: trimmed.slice(-4),
    google,
    client_ok: google?.includes("invalid_grant") ?? false,
  });
}

// ⑤ 연결 끊기
async function disconnect(): Promise<Response> {
  const app = admin();
  const { data: refresh } = await app.rpc("_sparvid_yt_token");
  let revoked = false;
  if (refresh) {
    const r = await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: String(refresh) }),
    });
    revoked = r.ok;
    await r.body?.cancel();
  }
  const { error } = await app.rpc("_sparvid_yt_disconnect");
  return json({ ok: !error, revoked, message: error?.message ?? null });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const url = new URL(req.url);
  try {
    if (req.method === "GET" && url.pathname.endsWith("/callback")) return await callback(url);
    if (req.method !== "POST") return json({ ok: false, code: "METHOD" }, 405);
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body?.action ?? "");
    if (action === "tick") {
      if (!(await autoKeyOk(req))) return json({ ok: false, code: "FORBIDDEN" }, 403);
      const res = await tick();
      console.log("sparvid-youtube tick", JSON.stringify(res));
      return json(res);
    }
    if (!["connect", "test", "disconnect", "check", "probe"].includes(action)) return json({ ok: false, code: "BAD_REQUEST" }, 400);
    const uid = await adminUid(req);
    if (!uid && !(["test", "check", "probe"].includes(action) && (await autoKeyOk(req)))) {
      return json({ ok: false, code: "FORBIDDEN" }, 403);
    }
    if (action === "connect") return await connect(uid!, body);
    if (action === "test") return await test();
    if (action === "check") return await check();
    if (action === "probe") return await probe(body);
    return await disconnect();
  } catch (e) {
    console.error("sparvid-youtube", e);
    return json({ ok: false, code: "ERROR", message: msg(e) }, 500);
  }
});

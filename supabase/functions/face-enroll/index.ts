// 얼굴 출석 셀카 등록 — 회원이 마이복서153 앱에서 본인 얼굴을 153OS 에 등록 · 해제 (2026-12-01)
//   대표님 12/1 「수강권 등록할때 안면인식에 사용할 사진도 업로드 하거나 혹은 사진찍어서 같이 업로드 할수있게 하자
//   153os에 바로 등록되게」 · 「앱 카메라로 바로 찍기만」
//
// 사진은 받지 않는다 — 휴대폰이 face-api 로 만든 특징값(숫자 128개 · 정면 한 장)만 받는다.
//   12:47 대표님 「얼굴사진 3장이나 받지 말자 간편해야되」 → 1장부터 받는다(예전 화면이 보내는 3장도 그대로 받음).
//   1) 로그인한 앱 사용자 = 153OS 회원(members.ranking_app_user_id)을 서버가 찾는다. 화면이 보낸 회원 번호는 받지 않는다.
//   2) 그 회원 지점의 키오스크 키(153OS internal_config face_kiosk_key:<지점>)로 153OS 워커 /api/face/enroll 에 넣는다
//      → 워커가 암호화(AES-256-GCM)해서 저장 + 동의 기록(consent_records). 키가 없는 지점 = 아직 얼굴 출석을 안 쓰는 지점.
//   3) 워커가 암호화 판일 때만(설정 응답에 list_version 이 있을 때) 등록한다 — 옛 판(평문 저장)에는 넣지 않는다.
//   4) 같은 지점에 다른 회원의 비슷한 얼굴(거리 0.5 미만 = 키오스크가 헷갈리는 거리)이 있으면 막고 데스크로 안내.
//   5) 만 14세 미만은 법정대리인 동의가 필요해 앱에서 받지 않는다(데스크에서 보호자와).
//   action status — 연결 · 지점 · 쓸 수 있음 · 등록됨(언제) · 14세 미만
//          enroll — embeddings(1~5 × 128) · consent:true · consent_version
//          revoke — 내 얼굴 줄 지우기 + 동의 철회 기록(revoked_at)
//   특징값 · 키 값은 로그에 남기지 않는다. 응답은 저장 금지(no-store).
// verify_jwt = true.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), {
    status: s,
    headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

const KEY_PREFIX = "face_kiosk_key:"; // 153OS faceAccess.ts 와 같은 이름
const CONSENT_VERSION = "face-2026-12-01"; // src/lib/faceEnroll.ts FACE_CONSENT_VERSION 과 같아야 한다
const DIM = 128;
const MIN_SHOTS = 1;
const MAX_SHOTS = 5;
const SAME_PERSON_MAX = 0.6; // 한 사람의 여러 장끼리 이보다 멀면 다른 얼굴이 섞인 것
const OTHER_MEMBER_MIN = 0.5; // 키오스크 인식 거리(MATCH_DIST 0.5)와 같은 값 — 이보다 가까우면 헷갈린다
const DAILY_LIMIT = 5;
const MINOR_AGE = 14;

type OsMember = { id: string; name: string | null; branch_id: string; birth_date: string | null; created_at: string | null };

const kstToday = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

/** 만 나이(KST 오늘 기준). 날짜를 못 읽으면 null */
export function ageOn(birth: string | null | undefined, today = kstToday()): number | null {
  const m = String(birth ?? "").match(/^(\d{4})-?(\d{2})-?(\d{2})/);
  if (!m) return null;
  const [ty, tm, td] = today.split("-").map(Number);
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (!y || !mo || !d) return null;
  let age = ty - y;
  if (tm < mo || (tm === mo && td < d)) age--;
  return age >= 0 && age < 130 ? age : null;
}

function isEmbedding(e: unknown): e is number[] {
  return Array.isArray(e) && e.length === DIM && e.every((v) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 2);
}

function dist(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < DIM; i++) { const d = a[i] - b[i]; s += d * d; }
  return Math.sqrt(s);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const OS_URL = Deno.env.get("OS_SUPABASE_URL") || "https://tbxdrfowanyksgdicryl.supabase.co";
  const OS_KEY = Deno.env.get("OS_SERVICE_KEY") || "";
  const OS_FACE_URL = (Deno.env.get("OS_FACE_URL") || "https://153-boxing-os-api.boxing5969.workers.dev/api/face").replace(/\/+$/, "");
  if (!OS_KEY) return json({ error: "os_not_configured" }, 500);

  // 1) 로그인한 앱 사용자
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "not_authenticated" }, 401);
  const app = createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false } });
  const { data: who, error: whoErr } = await app.auth.getUser(token);
  if (whoErr || !who?.user) return json({ error: "not_authenticated" }, 401);
  const userId = who.user.id;
  const tag = userId.slice(0, 8);

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body?.action ?? "status");
  const os = createClient(OS_URL, OS_KEY, { auth: { persistSession: false } });

  try {
    // 2) 앱 프로필(지점 · 생일) + 153OS 회원
    const [{ data: prof }, { data: mems, error: memErr }] = await Promise.all([
      app.from("profiles").select("branch_name, birth_date").eq("user_id", userId).maybeSingle(),
      os.from("members").select("id, name, branch_id, birth_date, created_at")
        .eq("ranking_app_user_id", userId).is("deleted_at", null)
        .order("created_at", { ascending: false }).limit(10),
    ]);
    if (memErr) {
      console.error("face-enroll members", memErr.code ?? "-");
      return json({ error: "os_query_failed" }, 502);
    }
    const members = (mems ?? []) as OsMember[];
    if (!members.length) {
      return json({ ok: true, linked: false, ready: false, enrolled: false, reason: "not_linked" });
    }
    // 같은 사람이 여러 지점에 있으면 앱 프로필 지점과 같은 지점 회원 → 없으면 가장 최근 회원
    let member = members[0];
    const appBranch = String((prof as { branch_name?: string | null } | null)?.branch_name ?? "").trim();
    if (members.length > 1 && appBranch) {
      const { data: bs } = await os.from("branches").select("id, name").in("id", members.map((m) => m.branch_id));
      const hit = ((bs ?? []) as { id: string; name: string }[]).find((b) => String(b.name).trim() === appBranch);
      if (hit) member = members.find((m) => m.branch_id === hit.id) ?? member;
    }

    const [{ data: br }, { data: keyRow }] = await Promise.all([
      os.from("branches").select("name").eq("id", member.branch_id).maybeSingle(),
      os.from("internal_config").select("value").eq("key", `${KEY_PREFIX}${member.branch_id}`).maybeSingle(),
    ]);
    const branchName = (br as { name?: string } | null)?.name ?? null;
    const kioskKey = typeof (keyRow as { value?: unknown } | null)?.value === "string" ? String((keyRow as { value: string }).value) : "";
    const age = ageOn((prof as { birth_date?: string | null } | null)?.birth_date ?? null) ?? ageOn(member.birth_date);
    const minor = age !== null && age < MINOR_AGE;

    const osFace = async (path: string, payload: Record<string, unknown>) => {
      const r = await fetch(`${OS_FACE_URL}/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-kiosk-key": kioskKey },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10_000),
      });
      const j = await r.json().catch(() => null) as { success?: boolean; data?: Record<string, unknown>; error?: { code?: string; message?: string } } | null;
      return { status: r.status, j };
    };

    // 워커가 암호화 판인지(설정 응답에 list_version 칸이 있는지) — 키가 있는 지점만 물어본다
    let ready = false;
    if (kioskKey) {
      try {
        const s = await osFace("settings", {});
        ready = s.status === 200 && !!s.j?.success && !!s.j?.data && Object.prototype.hasOwnProperty.call(s.j.data, "list_version");
      } catch {
        ready = false;
      }
    }

    const enrolledInfo = async () => {
      const { data, count } = await os.from("face_profiles")
        .select("created_at", { count: "exact" })
        .eq("member_id", member.id).eq("active", true)
        .order("created_at", { ascending: false }).limit(1);
      return { enrolled: (count ?? 0) > 0, enrolled_at: (data as { created_at?: string }[] | null)?.[0]?.created_at ?? null };
    };

    if (action === "status") {
      const info = await enrolledInfo();
      return json({
        ok: true, linked: true, branch_name: branchName, kiosk: !!kioskKey, ready, minor, ...info,
        consent_version: CONSENT_VERSION,
      });
    }

    if (action === "revoke") {
      const { error: delErr } = await os.from("face_profiles").delete().eq("member_id", member.id);
      if (delErr) {
        console.error("face-enroll revoke delete", tag, delErr.code ?? "-");
        return json({ error: "revoke_failed" }, 502);
      }
      const { error: cErr } = await os.from("consent_records")
        .update({ revoked_at: new Date().toISOString() })
        .eq("member_id", member.id).eq("consent_type", "face_recognition").is("revoked_at", null);
      if (cErr) console.error("face-enroll revoke consent", tag, cErr.code ?? "-");
      console.log(`face-enroll revoke user=${tag} branch=${branchName ?? "-"}`);
      return json({ ok: true, enrolled: false });
    }

    if (action === "enroll") {
      if (minor) return json({ error: "minor", message: "만 14세 미만은 보호자와 함께 데스크에서 등록해 주세요." }, 403);
      if (!kioskKey) return json({ error: "no_kiosk", message: "이 지점은 아직 얼굴 출석을 쓰지 않아요." }, 409);
      if (!ready) return json({ error: "not_ready", message: "얼굴 등록을 준비하고 있어요. 잠시 뒤에 다시 해 주세요." }, 503);
      if (body?.consent !== true || body?.consent_version !== CONSENT_VERSION) {
        return json({ error: "consent_required", message: "생체정보 수집 · 이용 동의가 필요해요." }, 400);
      }
      const embs = body?.embeddings as unknown;
      if (!Array.isArray(embs) || embs.length < MIN_SHOTS || embs.length > MAX_SHOTS || !embs.every(isEmbedding)) {
        return json({ error: "bad_input", message: "사진을 다시 찍어 주세요." }, 400);
      }
      const shots = embs as number[][];
      for (let i = 0; i < shots.length; i++) {
        for (let k = i + 1; k < shots.length; k++) {
          if (dist(shots[i], shots[k]) >= SAME_PERSON_MAX) {
            return json({ error: "mixed_faces", message: "다른 얼굴이 섞인 것 같아요. 혼자 화면에 나오게 다시 찍어 주세요." }, 422);
          }
        }
      }
      // 하루 등록 횟수
      const { count: todayCount } = await os.from("consent_records")
        .select("id", { count: "exact", head: true })
        .eq("member_id", member.id).eq("consent_type", "face_recognition")
        .gte("agreed_at", `${kstToday()}T00:00:00+09:00`);
      if ((todayCount ?? 0) >= DAILY_LIMIT) {
        return json({ error: "too_many", message: "오늘은 등록을 여러 번 했어요. 내일 다시 하거나 데스크에 말씀해 주세요." }, 429);
      }
      // 같은 지점 다른 회원과 겹치는 얼굴인지(키오스크가 헷갈리지 않게)
      const listRes = await osFace("list", {});
      if (listRes.status !== 200 || !listRes.j?.success) {
        console.error("face-enroll list", tag, listRes.status);
        return json({ error: "os_unavailable", message: "잠시 뒤에 다시 해 주세요." }, 502);
      }
      const others = ((listRes.j?.data?.profiles ?? []) as { member_id: string; embedding: number[] }[])
        .filter((p) => p.member_id !== member.id && isEmbedding(p.embedding));
      const clash = others.some((p) => shots.some((s) => dist(s, p.embedding) < OTHER_MEMBER_MIN));
      if (clash) {
        console.log(`face-enroll clash user=${tag} branch=${branchName ?? "-"}`);
        return json({ error: "face_clash", message: "다른 회원 얼굴과 너무 비슷해서 앱에서는 등록할 수 없어요. 데스크에 말씀해 주세요." }, 409);
      }
      const r = await osFace("enroll", { member_id: member.id, embeddings: shots, consent: true });
      if (r.status !== 200 || !r.j?.success) {
        console.error("face-enroll enroll", tag, r.status, r.j?.error?.code ?? "-");
        return json({ error: r.j?.error?.code === "NO_KEY" ? "not_ready" : "enroll_failed", message: "등록하지 못했어요. 잠시 뒤에 다시 해 주세요." }, 502);
      }
      console.log(`face-enroll enroll user=${tag} branch=${branchName ?? "-"} shots=${shots.length}`);
      const info = await enrolledInfo();
      return json({ ok: true, ...info });
    }

    return json({ error: "unknown_action" }, 400);
  } catch (e) {
    console.error("face-enroll", tag, e instanceof Error ? e.name : "error");
    return json({ error: "server_error" }, 500);
  }
});

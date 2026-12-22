// 출입문 사진 링크 문자 (문서 97 · 2026-12-22 대표님 「오늘 3개월 주3회 수강권 등록하신 회원님들 사진찍는걸안내를안해드려서
//   이런경우는 안면인식 사진등록할수있는 링크와 안내를 문자로 드리고 문자안에 링크에 사진을 업로드 하거나 찍어서 업로드 하면
//   마이복서153프로필 사진에 등록되고 브로제이에도 등록될수있게」 → 고름 「단추 + 자동」 · 「세 곳 모두」 · 「완성되면 바로」).
//
// POST { action, … } · verify_jwt = false — 링크 화면(로그인 없음) · 크론(x-auto-key)이 부르고, 사람 요청은 여기서 확인한다.
//   upload : { token, photo_b64, consent_version, use_avatar } — 링크 화면(public/photo/index.html). 열쇠만으로.
//            저장소 avatars/<회원>/avatar.jpg(프로필) · coach-photos/<회원>/face.jpg(코치 확인 사진 · 그 지점이 켰을 때)에 올리고
//            DB face_link_commit 이 한 번에: 출입문 대기열(broj_face_photos → 로봇 07:12 · 23:12) · 프로필 주소 · 코치 확인 사진 기록.
//   send   : { member_id } — 코치(로그인 토큰 · 그 지점 지도진 · 본사 — DB face_link_issue 가 확인) 또는
//            서버(x-auto-key + staff_id). 링크(쓸 수 있는 게 있으면 그대로) + 153OS 선릉 문자(낮 8~21시 · 밤이면 아침 8시).
//   auto   : (크론 · x-auto-key) 문자 결과 맞추기 + 낮에만 face_link_auto_targets(선릉 앱 수강권 결제 2시간 뒤 · 출입문 사진 없음 ·
//            진흥회 · 지도진 빼고 · 30일에 한 번)에게 같은 문자.
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-auto-key",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

/** 153OS 선릉점(branches.id) */
const OS_BRANCH_ID = "5a4e9165-38b6-4e4e-8e6d-62d5cf1ce850";
const LINK_BASE = "https://myboxer153.com/photo?t=";
export const CONSENT_VERSION = "link-photo-2026-12-22";
const KST_MS = 9 * 3600_000;
const DAY_FROM = 8; // 문자는 아침 8시부터
const DAY_UNTIL = 21; // 밤 9시 전까지
const RESEND_GAP_MS = 60 * 60_000; // 같은 회원에게 1시간 안에 다시 보내지 않기

const MESSAGES: Record<string, string> = {
  NOT_FOUND: "링크가 맞지 않아요. 문자에 온 링크를 다시 눌러 주세요.",
  EXPIRED: "링크 기간(14일)이 지났어요. 체육관에 말씀해 주시면 새 링크를 보내 드려요.",
  TOO_MANY: "오늘은 더 올릴 수 없어요. 내일 다시 해 주세요.",
  PHOTO_SIZE: "사진이 제대로 올라오지 않았어요. 밝은 곳에서 다시 찍어 주세요.",
  PHOTO_FORMAT: "사진이 제대로 올라오지 않았어요. 밝은 곳에서 다시 찍어 주세요.",
  PHOTO_SMALL: "사진이 너무 작아요. 얼굴이 크게 나오게 다시 찍어 주세요.",
  CONSENT_VERSION: "화면을 새로 고친 뒤 다시 해 주세요.",
  STORAGE: "사진을 저장하지 못했어요. 잠시 뒤 다시 해 주세요.",
  NO_ACCESS: "그 지점 지도진과 본사만 보낼 수 있어요.",
  NOT_ELIGIBLE: "출입문 사진을 받는 회원이 아니에요(선릉 만 18세 이상 · 진흥회).",
  NO_PHONE: "회원 휴대폰 번호가 없어요.",
  NO_OS_MEMBER: "153OS에 아직 없는 회원이에요. 브로제이 등록이 153OS에 들어온 뒤(보통 그날 밤) 다시 보내 주세요.",
  BUSY: "방금 보냈어요. 1시간 뒤에 다시 보낼 수 있어요.",
  OS_FAILED: "문자 예약을 못 했어요. 잠시 뒤 다시 눌러 주세요.",
};
const CODES = Object.keys(MESSAGES);
/** DB 가 raise 한 코드(메시지 안 글자)를 찾는다 */
const codeOf = (raw: unknown): string => {
  const m = String((raw as any)?.message ?? raw ?? "");
  return CODES.find((c) => m.includes(c)) ?? "FAILED";
};
const fail = (code: string, extra: Record<string, unknown> = {}) =>
  json({ ok: false, code, message: MESSAGES[code] ?? "잠시 뒤 다시 해 주세요.", ...extra });

// ── 시간 · 번호 ────────────────────────────────────────────────────────────
const kstHour = (d: Date): number => new Date(d.getTime() + KST_MS).getUTCHours();
const kstDay = (d: Date): string => new Date(d.getTime() + KST_MS).toISOString().slice(0, 10);
export const isDaytime = (d: Date): boolean => {
  const h = kstHour(d);
  return h >= DAY_FROM && h < DAY_UNTIL;
};
/** 낮이면 지금, 밤 9시 ~ 아침 8시면 다음 아침 8시(KST) */
export function nextSendAt(now: Date): Date {
  if (isDaytime(now)) return now;
  let day = kstDay(now);
  if (kstHour(now) >= DAY_UNTIL) day = kstDay(new Date(now.getTime() + 24 * 3600_000));
  return new Date(`${day}T0${DAY_FROM}:00:00+09:00`);
}
/** 「1분 안에」 · 「내일 오전 8시에」 */
export function sendWhenKo(at: Date, now: Date): string {
  if (at.getTime() <= now.getTime() + 60_000) return "1분 안에";
  return `${kstDay(at) === kstDay(now) ? "" : "내일 "}오전 ${DAY_FROM}시에`;
}
const normPhone = (s: unknown): string => String(s ?? "").replace(/\D/g, "");
const fmtPhone = (d: string): string => (d.length === 11 ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : d);
export const maskName = (name: string): string => {
  const n = String(name ?? "").trim();
  if (n.length <= 1) return n || "회원";
  if (n.length === 2) return `${n[0]}*`;
  return `${n[0]}${"*".repeat(n.length - 2)}${n[n.length - 1]}`;
};

/** 문자 — 대표님 12/22 17:0x 고르신 초안 그대로(링크만 사람마다) */
export function buildPhotoLinkSms(name: string, token: string): string {
  return [
    `[153복싱짐 선릉역점] ${name}님, 출입문 얼굴 사진 등록 안내예요.`,
    "아래 링크에서 정면 사진 한 장을 찍거나 앨범에서 골라 올려 주세요. 로그인은 필요 없어요.",
    `${LINK_BASE}${token}`,
    "",
    "올려 주신 사진은 2층 출입문 얼굴 인식(문이 자동으로 열려요)과 마이복서153 프로필 사진에 함께 등록돼요. 링크는 14일 동안 쓸 수 있어요.",
    "",
    "153 건강과 행복. 153복싱짐 선릉역점",
  ].join("\n");
}

/** JPEG 가로 · 세로(SOF 표시) — 못 읽으면 null */
export function jpegSize(b: Uint8Array): { w: number; h: number } | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xff) {
      i += 1; // 채움 바이트
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const len = (b[i + 2] << 8) | b[i + 3];
    if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf)) {
      return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8] };
    }
    i += 2 + len;
  }
  return null;
}

type Ctx = { app: any; os: any; now: Date; url: string };

/** 링크 하나 + 153OS 문자 한 통 */
async function sendLink(ctx: Ctx, staff: string | null, member: string, source: "staff" | "auto") {
  const { app, os, now } = ctx;
  const { data: iss, error } = await app.rpc("face_link_issue", { p_staff: staff, p_member: member, p_source: source });
  if (error || !iss?.ok) return { ok: false, code: codeOf(error ?? "NOT_FOUND") };
  const last = iss.sms_at ? new Date(iss.sms_at).getTime() : 0;
  if ((iss.sms_status === "queued" || iss.sms_status === "sent") && last > now.getTime() - RESEND_GAP_MS) {
    return { ok: false, code: "BUSY", name: iss.name };
  }
  const phone = normPhone(iss.phone);
  const { data: mems } = await os.from("members").select("id, status")
    .eq("branch_id", OS_BRANCH_ID).is("deleted_at", null).in("phone", [phone, fmtPhone(phone)]);
  const osMember = (mems ?? []).sort((a: any, b: any) => (a.status === "active" ? 0 : 1) - (b.status === "active" ? 0 : 1))[0];
  if (!osMember) return { ok: false, code: "NO_OS_MEMBER", name: iss.name };

  const at = nextSendAt(now);
  const { data: msg, error: insErr } = await os.from("scheduled_messages").insert({
    branch_id: OS_BRANCH_ID,
    name: `선릉 출입문 사진 링크 · ${maskName(iss.name)}`,
    content: buildPhotoLinkSms(iss.name, iss.token),
    channel: "sms",
    target_type: "member",
    target_member_id: osMember.id,
    scheduled_at: at.toISOString(),
    status: "pending",
  }).select("id").single();
  if (insErr || !msg) {
    await app.from("face_photo_links").update({ sms_status: "failed", sms_error: String(insErr?.message ?? "insert").slice(0, 200) })
      .eq("token", iss.token);
    return { ok: false, code: "OS_FAILED", name: iss.name };
  }
  await app.from("face_photo_links").update({
    sms_msg_id: msg.id, sms_at: at.toISOString(), sms_status: "queued", sms_error: null,
  }).eq("token", iss.token);
  return { ok: true, name: iss.name, at: at.toISOString(), when: sendWhenKo(at, now) };
}

/** 예약된 문자 결과(보냄 · 실패)를 153OS 에서 읽어 맞춘다 */
async function syncSms(ctx: Ctx): Promise<number> {
  const { app, os } = ctx;
  const since = new Date(ctx.now.getTime() - 3 * 24 * 3600_000).toISOString();
  const { data: rows } = await app.from("face_photo_links").select("token, sms_msg_id")
    .eq("sms_status", "queued").not("sms_msg_id", "is", null).gte("sms_at", since).limit(200);
  if (!rows?.length) return 0;
  const { data: msgs } = await os.from("scheduled_messages").select("id, status, error_message")
    .in("id", rows.map((r: any) => r.sms_msg_id));
  let n = 0;
  for (const m of msgs ?? []) {
    if (m.status !== "sent" && m.status !== "failed" && m.status !== "cancelled") continue;
    const r = rows.find((x: any) => x.sms_msg_id === m.id);
    if (!r) continue;
    await app.from("face_photo_links").update({
      sms_status: m.status === "sent" ? "sent" : "failed",
      sms_error: m.status === "sent" ? null : String(m.error_message ?? m.status).slice(0, 200),
    }).eq("token", r.token);
    n++;
  }
  return n;
}

const b64ToBytes = (b64: string): Uint8Array => {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, code: "method" }, 405);
  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const OS_URL = Deno.env.get("OS_SUPABASE_URL") || "https://tbxdrfowanyksgdicryl.supabase.co";
    const OS_KEY = Deno.env.get("OS_SERVICE_KEY") || "";
    const app = createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
    const os = OS_KEY ? createClient(OS_URL, OS_KEY, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
    const ctx: Ctx = { app, os, now: new Date(), url: SUPABASE_URL };
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action ?? "");

    // ── 링크 화면: 사진 올리기 (열쇠만) ──────────────────────────────────
    if (action === "upload") {
      const token = String(body?.token ?? "");
      if (!/^[A-Za-z0-9]{12}$/.test(token)) return fail("NOT_FOUND");
      if (body?.consent_version !== CONSENT_VERSION) return fail("CONSENT_VERSION");
      const b64 = String(body?.photo_b64 ?? "").replace(/^data:image\/jpeg;base64,/, "").replace(/\s/g, "");
      if (!b64 || b64.length > 900000) return fail("PHOTO_SIZE");
      let bytes: Uint8Array;
      try {
        bytes = b64ToBytes(b64);
      } catch {
        return fail("PHOTO_FORMAT");
      }
      if (bytes.length < 8000 || bytes.length > 650000) return fail("PHOTO_SIZE");
      if (!(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) return fail("PHOTO_FORMAT");
      const dim = jpegSize(bytes);
      if (!dim || dim.w < 200 || dim.h < 200) return fail("PHOTO_SMALL");

      const { data: chk, error: chkErr } = await app.rpc("face_link_check", { p_token: token });
      if (chkErr) return fail(codeOf(chkErr));
      if (!chk?.ok) return fail(chk?.code ?? "NOT_FOUND");
      if (chk.today >= 10) return fail("TOO_MANY");
      const uid = String(chk.user_id);

      let avatarUrl: string | null = null;
      if (body?.use_avatar !== false) {
        const path = `${uid}/avatar.jpg`;
        const up = await app.storage.from("avatars").upload(path, bytes, { upsert: true, contentType: "image/jpeg", cacheControl: "60" });
        if (up.error) return fail("STORAGE");
        avatarUrl = `${SUPABASE_URL}/storage/v1/object/public/avatars/${path}?t=${Date.now()}`;
      }
      let coachPath: string | null = null;
      if (chk.coach) {
        const path = `${uid}/face.jpg`;
        const up = await app.storage.from("coach-photos").upload(path, bytes, { upsert: true, contentType: "image/jpeg" });
        if (!up.error) coachPath = path; // 코치 확인 사진이 안 올라가도 프로필 · 출입문은 그대로 진행
      }
      const { data: res, error } = await app.rpc("face_link_commit", {
        p_token: token, p_photo_b64: b64, p_consent_version: CONSENT_VERSION, p_avatar_url: avatarUrl, p_coach_path: coachPath,
      });
      if (error) return fail(codeOf(error));
      console.log(`face-photo-link upload ok door=${res?.door} coach=${res?.coach} avatar=${res?.avatar} bytes=${bytes.length}`);
      return json({ ok: true, door: !!res?.door, coach: !!res?.coach, avatar: !!res?.avatar });
    }

    // ── 크론 · 서버 ─────────────────────────────────────────────────────
    const autoKey = req.headers.get("x-auto-key") || "";
    if (autoKey) {
      const { data: cfg } = await app.from("internal_sync_config").select("value").eq("key", "auto_sync_key").maybeSingle();
      if (!cfg?.value || cfg.value !== autoKey) return json({ ok: false, code: "unauthorized" }, 401);
      if (!os) return json({ ok: false, code: "OS_NOT_CONFIGURED" }, 500);
      if (action === "send") {
        const member = String(body?.member_id ?? "");
        const staff = body?.staff_id ? String(body.staff_id) : null;
        const r = await sendLink(ctx, staff, member, "staff");
        return json(r.ok ? r : { ...r, message: MESSAGES[r.code ?? ""] ?? "" });
      }
      if (action !== "auto") return json({ ok: false, code: "bad_action" }, 400);
      const synced = await syncSms(ctx);
      const sent: string[] = [];
      const skipped: string[] = [];
      if (isDaytime(ctx.now)) {
        const { data: targets } = await app.rpc("face_link_auto_targets");
        for (const t of (targets ?? []).slice(0, 20)) {
          const r = await sendLink(ctx, null, String(t.user_id), "auto");
          if (r.ok) sent.push(maskName(r.name ?? ""));
          else skipped.push(`${maskName(r.name ?? "")}:${r.code}`);
        }
      }
      console.log(`face-photo-link auto synced=${synced} sent=${sent.length} skipped=${skipped.length}`);
      return json({ ok: true, synced, sent, skipped });
    }

    // ── 코치 · 본사 (로그인 토큰) ─────────────────────────────────────────
    if (action === "send") {
      if (!os) return json({ ok: false, code: "OS_NOT_CONFIGURED", message: "153OS 연결 키가 없어요" }, 500);
      const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
      const { data: who } = jwt ? await app.auth.getUser(jwt) : { data: null };
      const staff = (who as any)?.user?.id as string | undefined;
      if (!staff) return fail("NO_ACCESS");
      const member = String(body?.member_id ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(member)) return fail("NOT_FOUND");
      const r = await sendLink(ctx, staff, member, "staff");
      if (!r.ok) return fail(r.code ?? "FAILED");
      return json({ ok: true, at: r.at, message: `${r.name}님께 사진 링크 문자를 예약했어요 · ${r.when} 가요` });
    }

    return json({ ok: false, code: "bad_action" }, 400);
  } catch (e) {
    console.error("face-photo-link error", (e as Error)?.message);
    return json({ ok: false, code: "FAILED", message: "잠시 뒤 다시 해 주세요." }, 500);
  }
});

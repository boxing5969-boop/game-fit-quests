// 🔔 os-owner-alert — 153OS 워커 → 마이복서153: 대표님(본사) 앱 알림 한 건 (2026-12-22 대표님 「문자말고 마이복서 153 알림으로 알려줘 문자는안해도되」)
//   153OS 운동 후 설문 낮은 점수(0~6점) 알림을 문자 대신 이 앱 알림으로 받는다(153OS 68단계 · 문서 34).
//   notifications 에 넣으면 트리거(notifications_push_after_insert)가 휴대폰 알림을 켠 기기로 보낸다 — 기존 알림 길 그대로.
//
// verify_jwt = false — 대신 X-Partner-Key 를 확인한다(시크릿 OS_PARTNER_KEY = 153OS 워커 PARTNER_API_KEY 와 같은 값 · os-mileage 와 같다).
// POST { phone: "010…", title, body?, link?: "/survey?inbox=1&tab=workout", dry_run?: true }
//   → 200 { ok: true, sent: n }  프로필 번호가 같은 본사 계정(super_admin · admin)에게만 넣는다 — 회원에게는 보낼 수 없다.
//   → 404 { ok: false, code: "NO_ACCOUNT" }  그런 계정이 없을 때(153OS 는 실패로 센다)
//   dry_run: true → 넣지 않고 찾은 계정 수만(found).
//   link 는 앱 안 주소만(push-send safePath 와 같은 모양) — 바깥 주소는 400.
// 이름 · 번호 · 글은 로그에 찍지 않는다. 숫자만.
import { createClient } from "npm:@supabase/supabase-js@2";

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

const TITLE_MAX = 60;
const BODY_MAX = 600;
const digits = (v: unknown): string => (typeof v === "string" ? v.replace(/\D/g, "") : "");
const hyphenate = (p: string) => (p.length === 11 ? `${p.slice(0, 3)}-${p.slice(3, 7)}-${p.slice(7)}` : p);
/** 글자(코드포인트) 수로 자르고 말줄임 */
const clip = (v: unknown, max: number): string => {
  const cs = [...(typeof v === "string" ? v.trim() : "")];
  return cs.length > max ? `${cs.slice(0, max - 1).join("")}…` : cs.join("");
};
/** 앱 안 주소만 — '/' 로 시작하고 '//' 가 아니며 빈칸 · 역슬래시 없음 */
const safePath = (v: unknown): string | null =>
  typeof v === "string" && v.length <= 300 && /^\/([^/\\\s][^\\\s]*)?$/.test(v) ? v : null;

/** 길이가 달라도 끝까지 비교 — 키 맞추기에 걸린 시간으로 키를 짐작하지 못하게 */
function sameKey(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, code: "METHOD" }, 405);
  const want = Deno.env.get("OS_PARTNER_KEY") || "";
  const got = req.headers.get("X-Partner-Key") || "";
  if (!want || !got || !sameKey(got, want)) return json({ ok: false, code: "INVALID_PARTNER_KEY" }, 401);

  let body: { phone?: unknown; title?: unknown; body?: unknown; link?: unknown; dry_run?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, code: "INVALID_REQUEST" }, 400);
  }
  const phone = digits(body.phone);
  const title = clip(body.title, TITLE_MAX);
  const text = clip(body.body, BODY_MAX);
  const link = body.link == null ? null : safePath(body.link);
  if (phone.length < 10 || phone.length > 11 || !title || (body.link != null && !link)) {
    return json({ ok: false, code: "INVALID_REQUEST" }, 400);
  }

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const { data: rows, error } = await db
    .from("profiles")
    .select("user_id")
    .in("phone_number", [phone, hyphenate(phone)])
    .not("user_id", "is", null)
    .limit(20);
  if (error) {
    console.error("[os-owner-alert] 계정 조회 실패", error.code);
    return json({ ok: false, code: "LOOKUP_FAILED" }, 500);
  }
  const ids = [...new Set(((rows ?? []) as { user_id: string | null }[]).map((r) => r.user_id).filter((v): v is string => !!v))];
  let owners: string[] = [];
  if (ids.length) {
    const { data: roles, error: re } = await db.from("user_roles").select("user_id").in("user_id", ids).in("role", ["super_admin", "admin"]);
    if (re) {
      console.error("[os-owner-alert] 권한 조회 실패", re.code);
      return json({ ok: false, code: "LOOKUP_FAILED" }, 500);
    }
    owners = [...new Set(((roles ?? []) as { user_id: string }[]).map((r) => r.user_id))];
  }
  if (!owners.length) {
    console.log("[os-owner-alert] 받을 본사 계정 없음");
    return json({ ok: false, code: "NO_ACCOUNT" }, 404);
  }
  if (body.dry_run === true) return json({ ok: true, dry_run: true, found: owners.length });

  const { error: ie } = await db.from("notifications").insert(owners.map((user_id) => ({ user_id, title, body: text, link })));
  if (ie) {
    console.error("[os-owner-alert] 알림 넣기 실패", ie.code);
    return json({ ok: false, code: "INSERT_FAILED" }, 500);
  }
  console.log(`[os-owner-alert] 보냄 ${owners.length}`);
  return json({ ok: true, sent: owners.length });
});

// 📨 os-consent — 153OS 워커 → 마이복서153: 번호별 광고 수신 동의 (2026-12-17 대표님 「추천대로 하자」 · 문서 93)
//   153OS 가 광고 문자(· 나중엔 카톡)를 보내기 직전에 부른다. 앱에서 동의 화면에 답한 회원은 앱 답이 이긴다
//   (앱에서 「문자 안 받음」을 고르면 브로제이 동의가 있어도 광고 문자를 보내지 않는다).
//
// verify_jwt = false — 대신 X-Partner-Key 를 확인한다(시크릿 OS_PARTNER_KEY = 153OS 워커 PARTNER_API_KEY 와 같은 값 · os-mileage 와 같은 키).
// POST { branch: "153복싱짐 선릉역점", phones: ["01012345678", …] (최대 50) }
//   → 200 { ok: true, consents: { "01012345678": { answered: true, push: false, sms: true, kakao: false }, … } }
//   그 지점 앱 계정이 하나로 이어진 번호만(같은 번호가 둘이면 뺀다) · 동의 화면에 아직 답하지 않은 회원은 answered false(나머지 false).
// 이름 · 번호는 로그에 찍지 않는다. 숫자(요청 수 · 찾은 수)만.
import { createClient } from "npm:@supabase/supabase-js@2";

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

const MAX_PHONES = 50;
const digits = (v: unknown): string => (typeof v === "string" ? v.replace(/\D/g, "") : "");
const hyphenate = (p: string) => (p.length === 11 ? `${p.slice(0, 3)}-${p.slice(3, 7)}-${p.slice(7)}` : p);

/** 길이가 달라도 끝까지 비교 — 키 맞추기에 걸린 시간으로 키를 짐작하지 못하게 */
function sameKey(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

type Consent = { answered: boolean; push: boolean; sms: boolean; kakao: boolean };

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, code: "METHOD" }, 405);
  const want = Deno.env.get("OS_PARTNER_KEY") || "";
  const got = req.headers.get("X-Partner-Key") || "";
  if (!want || !got || !sameKey(got, want)) return json({ ok: false, code: "INVALID_PARTNER_KEY" }, 401);

  let body: { branch?: unknown; phones?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, code: "INVALID_REQUEST" }, 400);
  }
  const branch = typeof body.branch === "string" ? body.branch.trim().slice(0, 60) : "";
  const phones = [...new Set((Array.isArray(body.phones) ? body.phones : []).map(digits).filter((p) => p.length >= 10 && p.length <= 11))]
    .slice(0, MAX_PHONES);
  if (!branch || !phones.length) return json({ ok: true, consents: {} });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const variants = [...new Set(phones.flatMap((p) => [p, hyphenate(p)]))];
  const { data: rows, error } = await db
    .from("profiles")
    .select("user_id, phone_number")
    .eq("branch_name", branch)
    .in("phone_number", variants)
    .not("user_id", "is", null)
    .limit(200);
  if (error) {
    console.error("[os-consent] 회원 조회 실패", error.code);
    return json({ ok: false, code: "LOOKUP_FAILED" }, 500);
  }

  // 번호 → 앱 계정 (같은 번호가 둘 이상이면 누구 동의인지 모르니 뺀다)
  const owner = new Map<string, string | null>();
  for (const r of (rows as { user_id: string | null; phone_number: string | null }[] | null) ?? []) {
    const p = digits(r.phone_number);
    if (!p || !r.user_id) continue;
    owner.set(p, owner.has(p) && owner.get(p) !== r.user_id ? null : r.user_id);
  }
  const uids = [...new Set([...owner.values()].filter((v): v is string => !!v))];

  const byUid = new Map<string, Consent>();
  if (uids.length) {
    const { data: cs, error: ce } = await db
      .from("marketing_consents")
      .select("user_id, push, sms, kakao")
      .in("user_id", uids);
    if (ce) {
      console.error("[os-consent] 동의 조회 실패", ce.code);
      return json({ ok: false, code: "LOOKUP_FAILED" }, 500);
    }
    for (const c of (cs as { user_id: string; push: boolean; sms: boolean; kakao: boolean }[] | null) ?? []) {
      byUid.set(c.user_id, { answered: true, push: c.push === true, sms: c.sms === true, kakao: c.kakao === true });
    }
  }

  const consents: Record<string, Consent> = {};
  for (const [p, uid] of owner) {
    if (!uid) continue;
    consents[p] = byUid.get(uid) ?? { answered: false, push: false, sms: false, kakao: false };
  }
  console.log(`[os-consent] 요청 ${phones.length} · 앱 계정 ${Object.keys(consents).length} · 답함 ${byUid.size}`);
  return json({ ok: true, consents });
});

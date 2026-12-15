// 🪙 os-mileage — 153OS 워커 → 마이복서153: 번호별 153 마일리지 잔액 (2026-12-15 대표님 「적용」 · 문서 91)
//   153OS 만료 안내 광고 문자(광고 수신 동의 회원만)의 #{마일리지} · #{할인가능액} 을 채우려고 부른다.
//   153OS 는 마일리지를 모른다(원장은 이 DB) — 앱 알림 {마일리지} 는 os_push_receive 가 채우지만 문자는 워커가 바로 보내서 여기서 받는다.
//
// verify_jwt = false — 대신 X-Partner-Key 를 확인한다(시크릿 OS_PARTNER_KEY = 153OS 워커 PARTNER_API_KEY 와 같은 값,
//   os-app-content · payssam-callback 이 153OS 를 부를 때 쓰는 그 키). 키가 없거나 다르면 401.
// POST { branch: "153복싱짐 선릉역점", phones: ["01012345678", …] (최대 50) }
//   → 200 { ok: true, balances: { "01012345678": 8100, … } }  (그 지점 앱 계정이 하나로 이어진 번호만 · 같은 번호가 둘이면 뺀다)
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
  if (!branch || !phones.length) return json({ ok: true, balances: {} });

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
    console.error("[os-mileage] 회원 조회 실패", error.code);
    return json({ ok: false, code: "LOOKUP_FAILED" }, 500);
  }

  // 번호 → 앱 계정 (같은 번호가 둘 이상이면 누구 잔액인지 모르니 뺀다)
  const owner = new Map<string, string | null>();
  for (const r of (rows as { user_id: string | null; phone_number: string | null }[] | null) ?? []) {
    const p = digits(r.phone_number);
    if (!p || !r.user_id) continue;
    owner.set(p, owner.has(p) && owner.get(p) !== r.user_id ? null : r.user_id);
  }

  const balances: Record<string, number> = {};
  for (const [p, uid] of owner) {
    if (!uid) continue;
    const { data: bal, error: be } = await db.rpc("mileage_balance", { _uid: uid });
    if (be) continue;
    const n = Number(bal);
    if (Number.isFinite(n)) balances[p] = Math.max(0, Math.floor(n));
  }
  console.log(`[os-mileage] 요청 ${phones.length} · 찾음 ${Object.keys(balances).length}`);
  return json({ ok: true, balances });
});

// 153 마켓 비회원 주문 — 공개 엔드포인트 (2026-12-07 대표님 「153마켓은 회원가입없이 쇼핑가능하게 하자 … 공유가능하게 …
//   상품마다 홍보를 통해 전국민에게 판매하자」 · 같은 날 고른 것: 결제선생 카톡 결제 링크 · 택배 + 지점 수령 · 만들고 확인 뒤 켜기)
//
// ⚠️ verify_jwt=false 로 배포한다 — 로그인 없는 손님과 결제선생 서버가 부른다. 운영진 동작(bill · staff_cancel)은 안에서 로그인을 확인한다.
//
// action (POST JSON):
//   otp_send     {phone}                       — 그 번호로 6자리 인증번호(153OS 문자 · 판매 지점 발신 · 번호당 60초 · 하루 5번 · 접속지 하루 10번)
//   order        {phone, code | proof, name, items[], method, pickup?, zip?, addr1?, addr2?, ship_memo?, note?, ref?, agree}
//                — 인증번호(또는 30분짜리 인증 표)를 확인하고 서버 키로 _market_guest_order_create. 답에 proof(30분)를 함께 준다.
//   lookup       {order_no, phone} | {proof}   — 주문 하나 | 인증한 번호의 주문 모두 (접속지당 한 시간에 20번 틀리면 잠깐 막음)
//   cancel       {order_no, phone}             — 결제 전 주문만. 결제 링크가 나갔으면 결제선생 청구서도 파기한다.
//   bill         {order_id}            (운영진) — 결제선생 카톡 청구서(sendType TALK) 보내기 · 이미 보냈으면 다시 보내기(/bill/resend)
//   staff_cancel {order_id, reason}    (운영진) — 취소하고, 결제 전에 나간 청구서는 파기한다(결제한 주문의 환불은 결제선생에서)
// 경로 …/market-guest/callback — 결제선생 결제 결과(F 승인 · C 취소). payssam-callback 과 같은 확인: 열쇠가 맞게 실려 오거나,
//   없으면 결제선생 /bill/read 로 상태 · 금액을 다시 물어 맞을 때만 반영 · 발신지 IP 목록(PAYSSAM_ALLOWED_IPS).
//
// 기존 결제(payssam-create-bill · payssam-callback · payment_orders)는 손대지 않는다 — 비회원 주문은 market_guest_orders 에만.
// 시크릿: PAYSSAM_API_KEY · PAYSSAM_MERCHANT · PAYSSAM_MEMBER(있으면) · PAYSSAM_BASE_URL · OS_API_URL · OS_PARTNER_KEY · APP_URL (기존과 같은 것)
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
  GUEST_MESSAGES,
  LOOKUP_FAILS_PER_HOUR,
  ORDER_NO_RE,
  OTP_MAX_TRIES,
  OTP_TTL_MS,
  billProductName,
  ipKey,
  isCancelState,
  isMobile,
  isPaidState,
  makeCode,
  maskPhone,
  newBillId,
  onlyDigits,
  otpLimitReason,
  sameText,
  sanitizeOrderInput,
  signProof,
  verifyProof,
  type GuestMessageKey,
} from "./rules.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const fail = (code: GuestMessageKey | string, message?: string, s = 200) =>
  json({ ok: false, code, message: message ?? (GUEST_MESSAGES as Record<string, string>)[code] ?? GUEST_MESSAGES.server }, s);

// 결제선생 정상 수신 응답 — 문서 규격 그대로(payssam-callback 과 같다)
const PAY_OK = { code: "0000", msg: "성공하였습니다." };
// 결제선생 발신 서버 IP — payssam-callback 과 같은 목록 · 바뀌면 PAYSSAM_ALLOWED_IPS(쉼표)로 덮는다
const DEFAULT_PAYSSAM_IPS = [
  "52.78.118.82", "52.78.236.125", "52.79.214.146",
  "3.36.243.225", "3.39.97.44", "13.209.0.172", "13.209.248.179",
];

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const PAY_KEY = Deno.env.get("PAYSSAM_API_KEY") ?? "";
const PAY_MERCHANT = Deno.env.get("PAYSSAM_MERCHANT") ?? "";
const PAY_MEMBER = Deno.env.get("PAYSSAM_MEMBER") ?? "";
const PAY_BASE = Deno.env.get("PAYSSAM_BASE_URL") || "https://sandbox.paymint.co.kr/partner";
const APP_URL_RAW = Deno.env.get("APP_URL") || "";
const APP_URL = !APP_URL_RAW || APP_URL_RAW.includes("game-fit-quests.pages.dev") ? "https://myboxer153.com" : APP_URL_RAW.replace(/\/+$/, "");

const admin = () => createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

let hmacKey: CryptoKey | null = null;
/** 번호 · 접속지 · 인증번호는 HMAC 으로만 남긴다(평문 없음) */
async function hashOf(kind: string, value: string): Promise<string> {
  if (!hmacKey) {
    hmacKey = await crypto.subtle.importKey("raw", new TextEncoder().encode("153mguest:" + SERVICE_KEY), { name: "HMAC", hash: "SHA-256" }, false, [
      "sign",
    ]);
  }
  const sig = await crypto.subtle.sign("HMAC", hmacKey, new TextEncoder().encode(kind + ":" + value));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** 손님 접속지 — 방문자가 바꿀 수 없는 머리글만(claim-member-account 와 같다) */
const clientIp = (req: Request): string => (req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") || "").trim();
/** 결제선생 콜백 발신지 — payssam-callback 과 같이 x-forwarded-for 첫 주소 */
const callerIp = (req: Request): string => {
  const first = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim();
  return first || req.headers.get("x-real-ip") || req.headers.get("cf-connecting-ip") || "";
};

const pick = (o: Record<string, unknown>, ...keys: string[]): string => {
  for (const k of keys) {
    const v = o?.[k];
    if (v !== undefined && v !== null && String(v) !== "") return String(v);
  }
  return "";
};

type Conf = { on?: boolean; branch?: string };
async function readConf(db: SupabaseClient): Promise<Conf> {
  const { data } = await db.from("app_settings").select("value").eq("key", "market_public").maybeSingle();
  return ((data?.value ?? {}) as Conf) || {};
}

// 153OS 워커가 판매 지점 문자(NCP SENS)로 보낸다 — claim-member-account 와 같은 통로(문구는 153OS 가 정한다)
async function sendOtpSms(branchName: string, phone: string, code: string): Promise<boolean> {
  const base = (Deno.env.get("OS_API_URL") || "https://153-boxing-os-api.boxing5969.workers.dev").replace(/\/+$/, "");
  const key = Deno.env.get("OS_PARTNER_KEY") || "";
  if (!key) {
    console.error("market-guest otp: OS_PARTNER_KEY 없음");
    return false;
  }
  try {
    const res = await fetch(`${base}/api/external/otp-sms`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Partner-Key": key },
      body: JSON.stringify({ branch_name: branchName, phone, code }),
      signal: AbortSignal.timeout(10_000),
    });
    const j = (await res.json().catch(() => null)) as { success?: boolean; error?: { code?: string } } | null;
    if (!res.ok || j?.success !== true) console.error("market-guest otp failed:", res.status, j?.error?.code ?? "");
    return res.ok && j?.success === true;
  } catch (e) {
    console.error("market-guest otp error:", e instanceof Error ? e.message : e);
    return false;
  }
}

/** 결제선생 요청 — 응답의 운영 API 키는 버리고 돌려준다 */
async function payssam(path: string, bill: Record<string, unknown>, member: string): Promise<{ ok: boolean; out: Record<string, unknown> }> {
  try {
    const res = await fetch(`${PAY_BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey: PAY_KEY, member, merchant: PAY_MERCHANT, bill }),
      signal: AbortSignal.timeout(12_000),
    });
    const out = ((await res.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
    delete out.apiKey;
    const ok = res.ok && (String(out.code ?? "") === "0000" || !!(out.data as Record<string, unknown> | undefined)?.shortUrl);
    return { ok, out };
  } catch (e) {
    console.error(`market-guest payssam ${path} error:`, e instanceof Error ? e.message : e);
    return { ok: false, out: {} };
  }
}

/** 결제 전 청구서 파기 — 실패해도 주문 취소는 그대로(운영진이 결제선생에서 파기) */
async function destroyBill(billId: string, phone: string, amount: number, member: string | null): Promise<boolean> {
  if (!PAY_KEY || !PAY_MERCHANT || !billId) return false;
  const price = String(amount);
  const r = await payssam("/bill/destroy", { billId, price, hash: await sha256hex(`${billId},${phone},${price}`) }, PAY_MEMBER || member || "");
  if (!r.ok) console.warn("market-guest destroy failed:", billId, r.out.code ?? "", r.out.msg ?? r.out.message ?? "");
  return r.ok;
}

/** 결제선생 /bill/read — 청구서의 지금 상태 · 금액(payssam-callback 과 같은 요청) */
async function readBill(billId: string, member: string): Promise<{ state: string; price: number | null } | null> {
  if (!PAY_KEY || !PAY_MERCHANT) return null;
  const r = await payssam("/bill/read", { billId }, PAY_MEMBER || member);
  if (String(r.out.code ?? "") !== "0000" || !r.out.data || typeof r.out.data !== "object") return null;
  const d = r.out.data as Record<string, unknown>;
  const pr = d.apprPrice ?? d.appr_price ?? d.price;
  const price = pr == null || String(pr) === "" ? null : Number(pr);
  return { state: String(d.apprState ?? d.appr_state ?? "").toUpperCase(), price: Number.isFinite(price as number) ? (price as number) : null };
}

async function staffUser(req: Request): Promise<{ id: string; db: SupabaseClient } | null> {
  const auth = req.headers.get("Authorization") || "";
  if (!/^Bearer\s+\S+/.test(auth)) return null;
  const db = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await db.auth.getUser();
  if (error || !data?.user) return null;
  return { id: data.user.id, db };
}

async function tooManyLookups(db: SupabaseClient, ipHash: string | null): Promise<boolean> {
  if (!ipHash) return false;
  const { count } = await db
    .from("market_guest_hits")
    .select("id", { count: "exact", head: true })
    .eq("ip_hash", ipHash)
    .eq("ok", false)
    .gte("created_at", new Date(Date.now() - 3600_000).toISOString());
  return (count ?? 0) >= LOOKUP_FAILS_PER_HOUR;
}

// ───────────────────────── 결제선생 콜백 ─────────────────────────

async function handleCallback(req: Request): Promise<Response> {
  const ct = req.headers.get("content-type") || "";
  let body: Record<string, unknown> = {};
  try {
    body = ct.includes("application/json")
      ? (((await req.json()) ?? {}) as Record<string, unknown>)
      : Object.fromEntries(new URLSearchParams(await req.text()));
  } catch {
    body = {};
  }
  const apiKey = pick(body, "apiKey", "apikey", "api_key");
  const billId = pick(body, "billId", "bill_id");
  let state = pick(body, "apprState", "appr_state").toUpperCase();
  const priceRaw = pick(body, "apprPrice", "appr_price", "price");
  let price = priceRaw === "" ? null : Number(priceRaw);
  if (price !== null && !Number.isFinite(price)) price = null;

  // 인증 1 — 열쇠가 실려 왔으면 반드시 맞아야 한다
  if (PAY_KEY && apiKey && !sameText(apiKey, PAY_KEY)) return json({ code: "9999", message: "invalid apiKey" }, 401);
  const keyOk = !!PAY_KEY && !!apiKey && sameText(apiKey, PAY_KEY);
  // 인증 2 — 발신지 IP(위조 가능하니 열쇠 · 다시 조회와 함께)
  const ip = callerIp(req);
  const allowed = (Deno.env.get("PAYSSAM_ALLOWED_IPS") || DEFAULT_PAYSSAM_IPS.join(",")).split(",").map((s) => s.trim()).filter(Boolean);
  const enforce = (Deno.env.get("PAYSSAM_IP_ENFORCE") || "true").toLowerCase() !== "false";
  console.log(`[market-guest/callback] ip=${ip} allowed=${allowed.includes(ip)} billId=${billId} state=${state}`);
  if (enforce && !allowed.includes(ip) && !keyOk) return json({ code: "9997", message: "forbidden" }, 403);
  if (!billId || !/^[A-Za-z0-9]{6,20}$/.test(billId)) return json(PAY_OK);

  const db = admin();
  const { data: row } = await db.from("market_guest_orders").select("id, amount, pay_member").eq("bill_id", billId).maybeSingle();
  if (!row) {
    console.warn("[market-guest/callback] 모르는 청구서:", billId);
    return json(PAY_OK);
  }
  if (!isPaidState(state) && !isCancelState(state)) return json(PAY_OK);

  // 열쇠 없이 온 승인 · 취소는 결제선생에 다시 묻고, 맞을 때만 반영한다
  if (!keyOk) {
    const real = await readBill(billId, String(row.pay_member ?? ""));
    if (!real) return json({ code: "9998", message: "verify failed" }, 502);
    const stateOk = isPaidState(state) ? isPaidState(real.state) : isCancelState(real.state);
    if (!stateOk) {
      console.warn(`[market-guest/callback] 상태 다름 — 콜백 ${state} · 실제 ${real.state}`);
      return json(PAY_OK);
    }
    state = real.state;
    if (real.price !== null) price = real.price;
  }

  const { data, error } = await db.rpc("_market_guest_pay_result", { p_bill_id: billId, p_state: state, p_price: price });
  if (error) {
    console.error("[market-guest/callback] 반영 실패:", error.message);
    return json({ code: "9996", message: "retry" }, 500);
  }
  console.log("[market-guest/callback] 결과:", JSON.stringify(data));
  return json(PAY_OK);
}

// ───────────────────────── 손님 · 운영진 ─────────────────────────

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = new URL(req.url);
  if (url.pathname.replace(/\/+$/, "").endsWith("/callback")) {
    if (req.method !== "POST") return json(PAY_OK);
    return await handleCallback(req);
  }
  if (req.method !== "POST") return fail("method", "허용되지 않은 요청이에요", 405);
  if (!SUPABASE_URL || !SERVICE_KEY) return fail("server", undefined, 500);

  let body: Record<string, unknown>;
  try {
    body = ((await req.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return fail("input", "요청을 읽지 못했어요", 400);
  }
  const action = String(body.action ?? "");
  const db = admin();
  const ip = clientIp(req);
  const ipHash = ip ? await hashOf("ip", ipKey(ip)) : null;

  try {
    // ── 인증번호 보내기 ──
    if (action === "otp_send") {
      const phone = onlyDigits(body.phone);
      if (!isMobile(phone)) return fail("phone");
      const conf = await readConf(db);
      if (conf.on !== true || !conf.branch) return fail("off");
      const phoneHash = await hashOf("phone", phone);
      const dayAgo = new Date(Date.now() - 24 * 3600_000).toISOString();
      const countSince = async (col: "phone_hash" | "ip_hash" | null, val: string | null) => {
        let q = db.from("market_guest_sms").select("id", { count: "exact", head: true }).gte("created_at", dayAgo);
        if (col && val) q = q.eq(col, val);
        const { count } = await q;
        return count ?? 0;
      };
      const { data: last } = await db
        .from("market_guest_sms").select("created_at").eq("phone_hash", phoneHash)
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      const reason = otpLimitReason({
        secSinceLastToPhone: last?.created_at ? (Date.now() - Date.parse(last.created_at)) / 1000 : null,
        phoneDay: await countSince("phone_hash", phoneHash),
        ipDay: ipHash ? await countSince("ip_hash", ipHash) : 0,
        allDay: await countSince(null, null),
      });
      if (reason) return fail(reason);
      await db.from("market_guest_sms").delete().lt("created_at", new Date(Date.now() - 3 * 24 * 3600_000).toISOString());
      const code = makeCode();
      const { data: row, error } = await db
        .from("market_guest_sms")
        .insert({
          phone_hash: phoneHash,
          code_hash: await hashOf("code", `${phone}:${code}`),
          ip_hash: ipHash,
          expires_at: new Date(Date.now() + OTP_TTL_MS).toISOString(),
        })
        .select("id")
        .single();
      if (error || !row) return fail("server", undefined, 500);
      if (!(await sendOtpSms(conf.branch, phone, code))) {
        await db.from("market_guest_sms").update({ used_at: new Date().toISOString() }).eq("id", row.id);
        return fail("send_failed");
      }
      return json({ ok: true, masked: maskPhone(phone), ttl: OTP_TTL_MS / 1000, message: GUEST_MESSAGES.sent });
    }

    // ── 주문 넣기 (인증번호 또는 30분짜리 인증 표) ──
    if (action === "order") {
      const phone = onlyDigits(body.phone);
      if (!isMobile(phone)) return fail("phone");
      let proof: string | null = null;
      const fromProof = await verifyProof(SERVICE_KEY, body.proof);
      if (fromProof && fromProof === phone) {
        proof = String(body.proof);
      } else {
        const code = onlyDigits(body.code);
        if (code.length !== 6) return fail("need_code");
        const phoneHash = await hashOf("phone", phone);
        const { data: rows } = await db
          .from("market_guest_sms").select("id, code_hash, attempts, expires_at, used_at")
          .eq("phone_hash", phoneHash).order("created_at", { ascending: false }).limit(1);
        const c = (rows ?? [])[0] as { id: string; code_hash: string; attempts: number; expires_at: string; used_at: string | null } | undefined;
        if (!c || c.used_at || Date.parse(c.expires_at) < Date.now() || c.attempts >= OTP_MAX_TRIES) return fail("code_expired");
        if ((await hashOf("code", `${phone}:${code}`)) !== c.code_hash) {
          await db.from("market_guest_sms").update({ attempts: c.attempts + 1 }).eq("id", c.id);
          return fail("code_wrong");
        }
        const { data: used } = await db
          .from("market_guest_sms").update({ used_at: new Date().toISOString() })
          .eq("id", c.id).is("used_at", null).select("id");
        if (!used || used.length === 0) return fail("code_expired");
        proof = await signProof(SERVICE_KEY, phone);
      }
      const input = sanitizeOrderInput(body);
      const { data, error } = await db.rpc("_market_guest_order_create", { p: { ...input, phone } });
      await db.from("market_guest_hits").insert({ kind: "order", ip_hash: ipHash, phone_hash: await hashOf("phone", phone), ok: !error && data?.ok === true });
      if (error) {
        console.error("market-guest order:", error.message);
        return json({ ok: false, code: "server", message: GUEST_MESSAGES.server, proof });
      }
      return json({ ...(data as Record<string, unknown>), proof });
    }

    // ── 주문 보기 ──
    if (action === "lookup") {
      if (await tooManyLookups(db, ipHash)) return fail("too_many");
      const fromProof = await verifyProof(SERVICE_KEY, body.proof);
      if (fromProof) {
        const { data, error } = await db.rpc("_market_guest_orders_of", { p_phone: fromProof });
        if (error) return fail("server", undefined, 500);
        return json({ ...(data as Record<string, unknown>), masked: maskPhone(fromProof) });
      }
      const orderNo = String(body.order_no ?? "").trim().toUpperCase();
      const phone = onlyDigits(body.phone);
      if (!ORDER_NO_RE.test(orderNo)) return fail("order_no");
      if (!isMobile(phone)) return fail("phone");
      const { data, error } = await db.rpc("_market_guest_order_view", { p_no: orderNo, p_phone: phone });
      if (error) return fail("server", undefined, 500);
      await db.from("market_guest_hits").insert({ kind: "lookup", ip_hash: ipHash, ok: (data as { ok?: boolean })?.ok === true });
      return json(data);
    }

    // ── 결제 전 취소 (손님) ──
    if (action === "cancel") {
      if (await tooManyLookups(db, ipHash)) return fail("too_many");
      const orderNo = String(body.order_no ?? "").trim().toUpperCase();
      const phone = onlyDigits(body.phone);
      if (!ORDER_NO_RE.test(orderNo)) return fail("order_no");
      if (!isMobile(phone)) return fail("phone");
      const { data, error } = await db.rpc("_market_guest_order_cancel", { p_no: orderNo, p_phone: phone });
      if (error) return fail("server", undefined, 500);
      const r = (data ?? {}) as { ok?: boolean; bill?: string | null; phone?: string; amount?: number; pay_member?: string | null; order?: unknown };
      await db.from("market_guest_hits").insert({ kind: "cancel", ip_hash: ipHash, ok: r.ok === true });
      if (r.ok && r.bill && r.phone && typeof r.amount === "number") await destroyBill(r.bill, r.phone, r.amount, r.pay_member ?? null);
      return json({ ok: r.ok === true, order: r.order ?? null, code: (data as { code?: string })?.code, message: (data as { message?: string })?.message });
    }

    // ── 결제 링크 보내기 (운영진) ──
    if (action === "bill") {
      const staff = await staffUser(req);
      if (!staff) return fail("login", undefined, 401);
      const orderId = String(body.order_id ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(orderId)) return fail("input", "주문을 다시 골라 주세요");
      const { data: prep, error: pErr } = await staff.db.rpc("market_admin_guest_bill_prep", { p_id: orderId });
      if (pErr) return fail("auth", pErr.message, 403);
      const p = (prep ?? {}) as {
        ok?: boolean; code?: string; message?: string; id?: string; order_no?: string; phone?: string; name?: string;
        amount?: number; status?: string; bill_id?: string | null; pay_member?: string | null; title?: string;
      };
      if (!p.ok || !p.id || !p.phone || typeof p.amount !== "number") return json(prep);
      if (!PAY_KEY || !PAY_MERCHANT) return fail("pay_not_ready");

      // 이미 보낸 청구서 — 카톡 다시 보내기(쌤포인트가 다시 든다)
      if (p.bill_id && p.status === "billed") {
        const member = PAY_MEMBER || p.pay_member || `mg-${p.id}`.slice(0, 60);
        const r = await payssam("/bill/resend", { billId: p.bill_id }, member);
        if (!r.ok) return fail("pay", `결제 링크를 다시 보내지 못했어요 (${String(r.out.msg ?? r.out.message ?? r.out.code ?? "결제선생")})`);
        const { data: done } = await db.rpc("_market_guest_bill_done", { p_id: p.id, p_bill_id: p.bill_id, p_url: null, p_member: member, p_by: staff.id });
        return json({ ...(done as Record<string, unknown>), resent: true });
      }

      const billId = newBillId();
      const member = PAY_MEMBER || `mg-${p.id}`.slice(0, 60);
      const price = String(p.amount);
      const r = await payssam("/bill", {
        billId,
        sendType: "TALK",
        billIssuer: "153복싱짐",
        productName: billProductName(p.title ?? ""),
        price,
        memberName: (p.name ?? "고객").slice(0, 30),
        phone: p.phone,
        message: `153마켓 주문 ${p.order_no} 결제 요청이에요`,
        hash: await sha256hex(`${billId},${p.phone},${price}`),
        callbackUrl: `${SUPABASE_URL}/functions/v1/market-guest/callback`,
        pageRedirectUrl: `${APP_URL}/market?paid=1&no=${encodeURIComponent(p.order_no ?? "")}`,
      }, member);
      if (!r.ok) return fail("pay", `결제 링크를 보내지 못했어요 (${String(r.out.msg ?? r.out.message ?? r.out.code ?? "결제선생")})`);
      const shortUrl = String((r.out.data as Record<string, unknown> | undefined)?.shortUrl ?? "");
      const { data: done, error: dErr } = await db.rpc("_market_guest_bill_done", {
        p_id: p.id, p_bill_id: billId, p_url: shortUrl || null, p_member: member, p_by: staff.id,
      });
      if (dErr) {
        console.error("market-guest bill_done:", dErr.message, billId);
        return fail("server", "결제 링크는 보냈는데 기록하지 못했어요. 새로고침해 주세요", 500);
      }
      return json(done);
    }

    // ── 취소 (운영진) — 결제 전 청구서는 파기 ──
    if (action === "staff_cancel") {
      const staff = await staffUser(req);
      if (!staff) return fail("login", undefined, 401);
      const orderId = String(body.order_id ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(orderId)) return fail("input", "주문을 다시 골라 주세요");
      const { data: prep } = await staff.db.rpc("market_admin_guest_bill_prep", { p_id: orderId });
      const p = (prep ?? {}) as { ok?: boolean; bill_id?: string | null; status?: string; phone?: string; amount?: number; pay_member?: string | null };
      const { data, error } = await staff.db.rpc("market_admin_guest_set", {
        p_id: orderId, p_status: "canceled", p_memo: null, p_reason: typeof body.reason === "string" ? body.reason : null,
        p_company: null, p_track: null,
      });
      if (error) return fail("auth", error.message, 403);
      const res = (data ?? {}) as { ok?: boolean };
      let destroyed: boolean | null = null;
      if (res.ok && p.ok && p.status === "billed" && p.bill_id && p.phone && typeof p.amount === "number") {
        destroyed = await destroyBill(p.bill_id, p.phone, p.amount, p.pay_member ?? null);
      }
      return json({ ...(data as Record<string, unknown>), destroyed });
    }

    return fail("input", "알 수 없는 요청이에요", 400);
  } catch (e) {
    console.error("market-guest error:", e instanceof Error ? e.message : e);
    return fail("server", undefined, 500);
  }
});

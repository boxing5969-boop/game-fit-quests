// 결제선생(Payssam) 결제 승인·취소 콜백 수신 — 공개 엔드포인트.
// 결제선생이 결제 승인/취소 결과를 이 URL 로 POST 한다. (청구서 생성 시 callbackUrl 로 등록)
// 승인(apprState=F) 이면 주문을 paid 처리하고 수강권 만료일을 duration_days 만큼 연장,
// 회원 누적 결제금액(payment_total)을 가산한다.
// 취소(apprState=C) 이면 그 반대로 전부 되돌린다.
// ⚠️ 이 함수는 결제선생 서버가 호출하므로 JWT 없이 접근 가능해야 한다 → Supabase 에서 verify_jwt=false 설정 필요.
//
// 인증 (2026-08-04 수정):
//   실제 수신된 콜백 payload 를 확인한 결과 필드는 billId/apprState/apprPrice 뿐이고
//   **apiKey 는 오지 않는다**. 기존 apiKey 검사는 "있는데 틀릴 때만" 거부하는 형태라
//   한 번도 작동한 적이 없었다 → 청구서번호만 알면 누구나 결제완료를 위조할 수 있었다.
//   결제선생이 공개한 발신 서버 IP 로 발신지를 검증한다(현재 유일한 실효 인증수단).
//   apiKey 가 오는 경우엔 기존대로 함께 검증한다.
//   ※ 2026-09-18 실결제 검증 결과, 콜백에는 apiKey 가 실제로 실려 온다(발신 IP 3.39.97.44).
//
// 2026-09-18 수정 (3건) — 첫 실결제·취소 검증에서 드러난 문제들.
//   ① API 키 저장 금지: raw 에 결제선생 운영 API 키가 그대로 저장되고 있었다.
//      payment_orders 는 'own orders select' 정책으로 회원이 자기 주문을 읽으므로
//      회원이 결제 API 키를 꺼내볼 수 있었다. 저장 전에 제거한다
//      (청구서 생성 함수에는 이미 있던 방어가 콜백에만 빠져 있었다).
//   ② 취소가 아무것도 되돌리지 않았다: status 글자만 바꾸고 수강권 만료일·누적결제액은
//      그대로 두고, CRM 이용권·출입권한도 살아 있었다. 환불받은 회원이 계속 다닐 수 있었다.
//      이제 승인 때 한 일을 역순으로 전부 되돌린다.
//   ③ 멱등성: 이미 canceled 인 주문에 취소 콜백이 또 오면 만료일을 두 번 깎지 않는다.
//
// 2026-09-28: 앱 가입 승인(is_approved)을 청구서 생성 시점에서 결제 완료(apprState=F) 시점으로 옮겼다.
//   예전엔 '결제하기'만 눌러도(결제 전) 승인돼, 결제창을 닫아도 지점 승인 없이 앱을 쓸 수 있었다.
//
// 2026-10-27 장바구니 주문 (payssam-create-bill 의 body.cart): 주문에 항목(payment_order_items)이 있으면
//   반영 · 되돌리기를 DB apply_payment_order / revert_payment_order 가 항목마다 한다
//   (수강권 = membership_end · 운동복 = sportswear_end · 락카 = locker_end, 누적 결제액은 수강권 금액만).
//   153OS(sync-paid · sync-refunded)에는 수강권 항목만 보낸다 — 운동복 · 락카가 수강권으로 잡히지 않게.
//   항목이 없는 예전 주문은 아래 예전 그대로.
//
// 2026-11-20 시작일 고르기 (대표님: "회원님들이 수강권 결제할때 시작일을 지정할수있게하자"):
//   · 장바구니 항목의 start_date(회원이 고른 날)를 apply_payment_order 가 반영한다(끝나는 날 = 시작일 + N개월 − 1일, 브로제이와 같은 식).
//   · 153OS 이용권 · 출입권한도 같은 날로 — sync-paid 가 만든 이용권(오늘부터)을 153OS app_set_paid_membership_start 로 옮긴다
//     (서버 키 OS_SERVICE_KEY — payssam-sync-cancels 와 같은 길). 미리 결제(이어서)도 같이 맞춰진다(예전엔 153OS 가 오늘부터로 겹쳐 잡았다).
//     결과는 주문 raw._os_start — 못 옮겼으면 payssam-sync-cancels 가 30분마다 다시 해 본다.
//   · 예전 주문(항목 없음)은 수강권 상품일 때만 153OS 에 보낸다 — 예전엔 운동복 · 1일권 같은 것도 '1개월 수강권'으로 들어갔다.
//
// 2026-12-03 검수(풀파워) 수정:
//   ① 위조 막기 — apiKey 가 없이 온 콜백은 IP(x-forwarded-for 첫 주소 · 위조 가능)만 믿지 않고 결제선생 /bill/read 로
//      그 청구서의 실제 상태(F 승인 · C 취소)와 금액을 다시 조회해 맞을 때만 반영한다. apiKey 가 맞게 실려 온 실결제 콜백은 그대로.
//   ② 상태 바꾸기를 조건부로 — 승인은 paid · canceled 가 아닌 주문만(취소된 주문이 승인 콜백으로 되살아나 일수가 다시 더해지던 것,
//      같은 승인 콜백 두 번에 예전 주문 일수가 두 번 더해지던 것), 금액이 다른 승인 콜백은 이미 paid · canceled 인 주문을 'failed' 로 덮지 않는다
//      (덮으면 뒤의 진짜 취소가 되돌리기를 건너뛰었다), 취소도 읽은 상태 그대로일 때만.
//   ③ 수험생 할인 두 번 — 행사 상품 주문이 paid 가 될 때 같은 회원 · 같은 행사의 다른 paid 주문이 있으면 raw._promo_dup 표시 + 경고 로그
//      (돈은 이미 결제됐으니 막지 않고 관장님이 환불 · 정리).
//
// 2026-12-19 보안 점검(시큐리티 오딧 F-326f3fd7cf · 대표님 「고치자」):
//   ① 위조 막기 마무리 — apiKey 없이 온 승인 · 취소 콜백은 결제선생 조회가 실패하면(청구서 오류 · 결제선생 장애 · 8초 넘김)
//      예전엔 IP 확인만으로 반영했다. 그 IP 는 x-forwarded-for 첫 주소라 보내는 쪽이 지어 넣을 수 있어서,
//      청구서 번호만 알면 돈 없이 '결제 완료'(수강 기간 · 가입 승인 · 153OS 출입)를 만들 수 있었다.
//      이제 조회가 안 되면 반영하지 않고 9999(503)로 답한다 — 결제선생은 정상 응답(0000)을 못 받으면
//      24시간 동안 매시간 다시 보낸다(결제선생 승인동기화 문서). 조회가 되는 때 다시 온 콜백이 반영된다.
//   ② IP 는 인증이 아니다 — 모르는 곳에서 오는 잡음을 거르는 앞문일 뿐이다. 반영은 apiKey 일치 또는 결제선생 조회 일치일 때만.
//   ③ 기록 — 로그 한 줄에 key=ok|bad|none 을 남겨 실제 콜백에 키가 실려 오는지 볼 수 있게.
import { createClient } from "npm:@supabase/supabase-js@2";
import { cancelAppSale, recordAppSale } from "../_shared/appSale.ts";

type OrderItem = { kind: string; product_name: string; months: number; amount: number; duration_days: number };

/** 한국 날짜 'YYYY-MM-DD' */
const kstToday = (now: number = Date.now()): string => new Date(now + 9 * 3600 * 1000).toISOString().slice(0, 10);
const addDays = (d: string, n: number): string => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

// 결제선생 발신 서버 IP — 2026-08 서버 이전 공지 기준.
// 목록이 바뀌면 코드 수정 없이 PAYSSAM_ALLOWED_IPS 환경변수로 덮어쓴다(쉼표 구분).
const DEFAULT_PAYSSAM_IPS = [
  "52.78.118.82", "52.78.236.125", "52.79.214.146",
  "3.36.243.225", "3.39.97.44", "13.209.0.172", "13.209.248.179",
];

/** 프록시를 거쳐 오므로 x-forwarded-for 의 첫 주소가 발신지로 보인다.
 *  ⚠️ 이 값은 보내는 쪽이 지어 넣을 수 있다 — 인증으로 쓰지 않는다(2026-12-19). 앞문 거르기와 기록용. */
const clientIp = (req: Request): string => {
  const xff = req.headers.get("x-forwarded-for") || "";
  const first = xff.split(",")[0].trim();
  return first || req.headers.get("x-real-ip") || req.headers.get("cf-connecting-ip") || "";
};

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const DAY = 86400000;
// 페이민트 승인동기화 정상 수신 응답 — 문서 규격 그대로 반환해야 검수가 완료된다.
const OK = { code: "0000", msg: "성공하였습니다." };
// 페이민트 콜백은 snake_case(appr_state 등), OpenAPI 스키마는 camelCase — 양쪽 모두 수용.
const pick = (o: Record<string, unknown>, ...keys: string[]): string => {
  for (const k of keys) {
    const v = o?.[k];
    if (v !== undefined && v !== null && String(v) !== "") return String(v);
  }
  return "";
};

/** 결제선생 응답·콜백에는 운영 API 키가 실려 온다. DB 에 남기기 전에 반드시 제거한다. */
const scrub = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(scrub);
  if (v && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (k === "apiKey" || k === "apikey" || k === "api_key") continue;
      o[k] = scrub(val);
    }
    return o;
  }
  return v;
};

/** 결제선생 /bill/read — 청구서의 지금 상태. 실패하면 null (payssam-sync-cancels 와 같은 요청) */
async function readBill(billId: string, userId: string): Promise<{ state: string; price: number | null } | null> {
  const key = Deno.env.get("PAYSSAM_API_KEY") || "";
  const merchant = Deno.env.get("PAYSSAM_MERCHANT") || "";
  const member = Deno.env.get("PAYSSAM_MEMBER") || userId;
  const base = Deno.env.get("PAYSSAM_BASE_URL") || "https://sandbox.paymint.co.kr/partner";
  if (!key || !merchant) return null;
  try {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 8000);
    const res = await fetch(`${base}/bill/read`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey: key, member, merchant, bill: { billId } }),
      signal: ac.signal,
    });
    clearTimeout(timer);
    const out = await res.json().catch(() => ({}));
    if (String(out?.code ?? "") !== "0000" || !out?.data || typeof out.data !== "object") return null;
    const d = out.data as Record<string, unknown>;
    const state = String(d.apprState ?? d.appr_state ?? "").toUpperCase();
    const pr = d.apprPrice ?? d.appr_price ?? d.price;
    const price = pr == null || String(pr) === "" ? null : Number(pr);
    return { state, price: Number.isFinite(price as number) ? (price as number) : null };
  } catch {
    return null;
  }
}

/** 상수 시간 문자열 비교 */
const sameText = (a: string, b: string): boolean => {
  if (a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const PAYSSAM_API_KEY = Deno.env.get("PAYSSAM_API_KEY") || "";
    const admin = createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const billId = pick(body, "billId", "bill_id");
    const apiKey = pick(body, "apiKey", "apikey", "api_key");
    const apprState = pick(body, "apprState", "appr_state");
    const apprPrice = pick(body, "apprPrice", "appr_price");

    // 인증 1 — apiKey 가 실려 온 경우엔 반드시 일치해야 한다.
    if (PAYSSAM_API_KEY && apiKey && !sameText(apiKey, PAYSSAM_API_KEY)) {
      return json({ code: "9999", message: "invalid apiKey" }, 401);
    }
    // apiKey 가 맞게 실려 왔는가 — 없으면 아래에서 결제선생에 다시 물어본다(①)
    const keyOk = !!PAYSSAM_API_KEY && !!apiKey && sameText(apiKey, PAYSSAM_API_KEY);

    // 인증 2 — 발신지 IP.
    //   · 정상 호출이 막히면 PAYSSAM_ALLOWED_IPS 에 그 IP 를 추가하면 즉시 풀린다.
    //   · 급하면 PAYSSAM_IP_ENFORCE=false 로 차단을 끌 수 있다(기록은 계속 남는다).
    const allowed = new Set(
      (Deno.env.get("PAYSSAM_ALLOWED_IPS") || DEFAULT_PAYSSAM_IPS.join(","))
        .split(",").map((v) => v.trim()).filter(Boolean),
    );
    const enforce = (Deno.env.get("PAYSSAM_IP_ENFORCE") || "true").toLowerCase() !== "false";
    const srcIp = clientIp(req);
    const ipOk = allowed.has(srcIp);
    const keyState = keyOk ? "ok" : apiKey ? "bad" : "none";
    console.log(`[payssam-callback] ip=${srcIp} allowed=${ipOk} enforce=${enforce} key=${keyState} billId=${billId} apprState=${apprState}`);
    if (!ipOk) {
      if (enforce) {
        // 정상 호출이 잘못 막혔을 때 손으로 복구할 수 있도록 payload 를 통째로 남긴다(키는 제외).
        console.error(
          `[payssam-callback] 차단 — 미등록 IP ${srcIp}. 정상 호출이었다면 PAYSSAM_ALLOWED_IPS 에 추가하세요. payload=`,
          JSON.stringify(scrub(body)),
        );
        return json({ code: "9999", message: "forbidden" }, 403);
      }
      console.warn(`[payssam-callback] 미등록 IP ${srcIp} — 기록만 하고 통과(PAYSSAM_IP_ENFORCE=false)`);
    }

    if (!billId) return json({ code: "9999", message: "no billId" }, 400);

    // DB 에 남길 payload — API 키는 절대 포함하지 않는다.
    const safeRaw = { ...(scrub(body) as Record<string, unknown>), _src_ip: srcIp, _ip_ok: ipOk };

    const { data: order, error: orderErr } = await admin.from("payment_orders").select("*").eq("bill_id", billId).maybeSingle();
    // DB 가 잠깐 안 되면 '모르는 청구서'로 넘기지 않는다 — 9999 로 답하면 결제선생이 다시 보낸다 (2026-12-28 검수)
    if (orderErr) {
      console.error(`[payssam-callback] 주문 조회 실패 — 다시 받기. bill_id=${billId}`, orderErr.message);
      return json({ code: "9999", msg: "retry later" }, 503);
    }
    if (!order) return json(OK); // 모르는 청구서(검수 테스트 등)는 멱등 무시 — 그래도 0000 정상응답

    // 장바구니 주문이면 항목 (2026-10-27) — 없으면 예전 주문
    const { data: itemRows, error: itemErr } = await admin
      .from("payment_order_items")
      .select("kind, product_name, months, amount, duration_days, product_id")
      .eq("order_id", order.id);
    if (itemErr) {
      console.error(`[payssam-callback] 항목 조회 실패 — 다시 받기. order_id=${order.id}`, itemErr.message);
      return json({ code: "9999", msg: "retry later" }, 503);
    }
    const items = (itemRows || []) as OrderItem[];
    const memItem = items.find((i) => i.kind === "membership") || null;

    // ① apiKey 없이 온 승인 · 취소 콜백은 결제선생에 그 청구서 상태를 다시 묻는다 — 맞지 않으면 반영하지 않는다
    if (!keyOk && (apprState === "F" || apprState === "C")) {
      const real = await readBill(billId, String(order.user_id));
      if (real) {
        const stateOk = apprState === "F" ? real.state === "F" : ["C", "PC", "CANCEL", "CANCELED", "CANCELLED"].includes(real.state);
        const priceOk = apprState !== "F" || real.price == null || real.price === Number(order.amount);
        if (!stateOk || !priceOk) {
          console.error(
            `[payssam-callback] 차단 — apiKey 없이 온 ${apprState} 콜백이 결제선생 조회와 다름. bill_id=${billId} order_id=${order.id} 조회=${JSON.stringify(real)}`,
          );
          return json({ code: "9999", message: "unverified" }, 403);
        }
      } else {
        // 조회가 안 되면(설정 · 네트워크 · 결제선생 장애) 반영하지 않는다 — IP 는 지어 넣을 수 있어 인증이 못 된다(2026-12-19).
        // 9999 로 답하면 결제선생이 24시간 동안 매시간 다시 보낸다 → 조회가 되는 때 반영된다. 주문은 건드리지 않는다.
        console.error(
          `[payssam-callback] 보류 — apiKey 없이 온 ${apprState} 콜백 · 결제선생 조회 실패라 반영하지 않음(결제선생이 다시 보냄). bill_id=${billId} order_id=${order.id} ip=${srcIp} ip_ok=${ipOk} key=${keyState}`,
        );
        return json({ code: "9999", msg: "verify failed, retry later" }, 503);
      }
    }

    if (apprState === "F") {
      // 금액 검증 — 이미 paid · canceled 인 주문은 'failed' 로 덮지 않는다(②)
      if (apprPrice && Number(apprPrice) !== Number(order.amount)) {
        await admin.from("payment_orders").update({ status: "failed", raw: safeRaw }).eq("id", order.id).not("status", "in", "(paid,canceled)");
        return json(OK);
      }
      if (order.status !== "paid" && order.status !== "canceled") {
        // ② 조건부로 paid — 같은 콜백이 동시에 두 번 와도 한 번만 반영된다
        const { data: won, error: wonErr } = await admin
          .from("payment_orders")
          .update({
            status: "paid",
            paid_at: new Date().toISOString(),
            appr_num: pick(body, "apprNum", "appr_num"),
            appr_card: pick(body, "apprIssuer", "appr_issuer", "apprCardType", "appr_card_type", "apprPayType", "appr_pay_type"),
            raw: safeRaw,
          })
          .eq("id", order.id)
          .not("status", "in", "(paid,canceled)")
          .select("id");
        if (wonErr) {
          console.error(`[payssam-callback] 결제 완료 저장 실패 — 다시 받기. order_id=${order.id}`, wonErr.message);
          return json({ code: "9999", msg: "retry later" }, 503);
        }
        if (!won || won.length === 0) return json(OK);

        // ③ 수험생 할인 두 번 — 같은 회원 · 같은 행사의 다른 paid 주문이 있으면 표시 · 경고(막지는 않는다)
        try {
          const pids = [order.product_id, ...(itemRows || []).map((i: { product_id?: string }) => i.product_id)].filter(Boolean);
          const { data: promoRows } = pids.length
            ? await admin.from("membership_products").select("id, promo").in("id", pids as string[]).not("promo", "is", null)
            : { data: [] as { id: string; promo: string }[] };
          for (const pr of (promoRows || []) as { id: string; promo: string }[]) {
            const { data: sameIds } = await admin.from("membership_products").select("id").eq("promo", pr.promo);
            const ids = ((sameIds || []) as { id: string }[]).map((x) => x.id);
            const { count } = await admin
              .from("payment_orders")
              .select("id", { count: "exact", head: true })
              .eq("user_id", order.user_id)
              .eq("status", "paid")
              .neq("id", order.id)
              .in("product_id", ids);
            if ((count ?? 0) > 0) {
              console.error(`[payssam-callback] ⚠️ 수험생 할인 두 번 결제 — 관장님 확인 · 환불 필요. order_id=${order.id} promo=${pr.promo}`);
              await admin.from("payment_orders").update({ raw: { ...safeRaw, _promo_dup: pr.promo } }).eq("id", order.id);
            }
          }
        } catch (e) {
          console.error("[payssam-callback] 할인 중복 확인 실패:", e);
        }

        const { data: prof } = await admin
          .from("profiles")
          .select("membership_end, payment_total, name, phone_number")
          .eq("user_id", order.user_id)
          .maybeSingle();
        // 153OS 이용권을 옮길 시작일 (2026-11-20) — 장바구니는 apply_payment_order 가 정한 날, 예전 수강권 주문은 이어서(한국 날짜)
        let osStart: string | null = null;
        // 예전 주문(항목 없음)은 수강권 상품일 때만 153OS 에 보낸다
        let legacyMembership = false;
        if (items.length > 0) {
          // 장바구니 주문 — 항목마다 반영(수강권 · 운동복 · 락카) + 가입 승인
          const { data: applied, error: aErr } = await admin.rpc("apply_payment_order", { p_order_id: order.id });
          if (aErr) console.error("[payssam-callback] ⚠️ 항목 반영 실패 — 손으로 반영 필요:", `order_id=${order.id}`, aErr.message);
          const ms = (applied as { membership_start?: unknown } | null)?.membership_start;
          if (typeof ms === "string" && /^\d{4}-\d{2}-\d{2}$/.test(ms)) osStart = ms;
        } else {
          if (order.product_id) {
            const { data: prod } = await admin.from("membership_products").select("category").eq("id", order.product_id).maybeSingle();
            legacyMembership = prod?.category === "membership";
          }
          if (legacyMembership) {
            const t = kstToday();
            const curEnd = typeof prof?.membership_end === "string" ? prof.membership_end.slice(0, 10) : null;
            osStart = curEnd && curEnd >= t ? addDays(curEnd, 1) : t;
          }
          // 수강권 만료일 연장 + 누적 결제금액 가산
          const days = Number(order.duration_days || 0);
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          const cur = prof?.membership_end ? new Date(prof.membership_end + "T00:00:00") : null;
          const base = cur && cur.getTime() > today.getTime() ? cur : today;
          const updates: Record<string, unknown> = {
            payment_total: Number(prof?.payment_total || 0) + Number(order.amount),
            // 결제가 실제로 끝났을 때 가입을 승인한다. 이미 승인된 회원은 그대로다.
            is_approved: true,
          };
          if (days > 0) {
            updates.membership_end = new Date(base.getTime() + days * DAY).toISOString().slice(0, 10);
          }
          await admin.from("profiles").update(updates).eq("user_id", order.user_id);
        }

        // 153OS(CRM 두뇌) 동기화 — 회원·이용권·출입권한 생성 + 브로제이 단말 동기화 큐잉.
        // 외부주문ID(order.id)로 멱등. 실패해도 결제 처리엔 영향 없게 비차단(try/catch).
        // 장바구니 주문은 수강권 항목만 보낸다 — 운동복 · 락카만 산 주문은 보내지 않는다 (2026-10-27).
        try {
          const OS_API_URL = Deno.env.get("OS_API_URL") || "https://153-boxing-os-api.boxing5969.workers.dev";
          const OS_PARTNER_KEY = Deno.env.get("OS_PARTNER_KEY") || "";
          if (OS_PARTNER_KEY && (items.length > 0 ? !!memItem : legacyMembership)) {
            const osDays = memItem ? Number(memItem.duration_days || 0) : Number(order.duration_days || 0);
            const months = memItem ? Math.max(1, Number(memItem.months || 0)) : Math.max(1, Math.round(osDays / 30));
            const ac = new AbortController();
            const timer = setTimeout(() => ac.abort(), 6000);
            const r = await fetch(`${OS_API_URL}/api/external/me/sync-paid`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "X-Partner-Key": OS_PARTNER_KEY,
                "X-Ranking-User-Id": String(order.user_id),
              },
              body: JSON.stringify({
                ext_order_id: String(order.id),
                plan_name: String((memItem ? memItem.product_name : order.product_name) || "수강권"),
                amount: Number((memItem ? memItem.amount : order.amount) || 0),
                months,
                name: prof?.name || undefined,
                phone: prof?.phone_number || undefined,
              }),
              signal: ac.signal,
            });
            clearTimeout(timer);
            if (!r.ok) console.error("153OS sync-paid failed:", r.status, await r.text().catch(() => ""));
            // 153OS 이용권 · 출입권한을 앱과 같은 시작일로 (2026-11-20) — sync-paid 는 늘 '오늘부터'로 만든다
            const OS_KEY = Deno.env.get("OS_SERVICE_KEY") || "";
            if (r.ok && osStart && OS_KEY) {
              const os = createClient(Deno.env.get("OS_SUPABASE_URL") || "https://tbxdrfowanyksgdicryl.supabase.co", OS_KEY, {
                auth: { persistSession: false, autoRefreshToken: false },
              });
              const { data: mv, error: mvErr } = await os.rpc("app_set_paid_membership_start", {
                _ext_order_id: String(order.id),
                _start: osStart,
              });
              if (mvErr) {
                console.error("[payssam-callback] 153OS 시작일 맞추기 실패 — payssam-sync-cancels 가 다시 해 본다:", `order_id=${order.id}`, mvErr.message);
              } else {
                const res = (mv ?? {}) as { ok?: boolean; already?: boolean; reason?: string };
                const mark = res.already ? "already" : res.ok ? "moved" : res.reason || "none";
                await admin
                  .from("payment_orders")
                  .update({ raw: { ...safeRaw, _os_start: mark, _os_start_date: osStart, _os_start_at: new Date().toISOString() } })
                  .eq("id", order.id);
              }
            }
          }
        } catch (e) {
          console.error("153OS sync-paid error:", e);
        }

        // 153OS 매출(sales_entries · source='app')에 바로 — 2026-12-23. 못 넣으면 payssam-sync-cancels 가 다시.
        {
          const mark = await recordAppSale(admin, { ...order, paid_at: order.paid_at || new Date().toISOString() }, items);
          if (mark !== "ok" && mark !== "already") console.error("[payssam-callback] 153OS 매출 넣기:", `order_id=${order.id}`, mark);
          const { data: cur } = await admin.from("payment_orders").select("raw").eq("id", order.id).maybeSingle();
          await admin.from("payment_orders")
            .update({ raw: { ...((cur?.raw ?? safeRaw) as Record<string, unknown>), _os_sale: mark, _os_sale_at: new Date().toISOString() } })
            .eq("id", order.id);
        }
      }
    } else if (apprState === "C") {
      // ── 취소 ─────────────────────────────────────────────────────────────
      // 예전에는 여기서 주문 status 만 바꿨다. 그래서 환불된 회원의 수강권 만료일도,
      // CRM 이용권도, 출입권한도 전부 살아 있었다. 승인 때 한 일을 역순으로 되돌린다.
      // 이미 canceled 면 아무것도 하지 않는다(취소 콜백 중복 수신 시 이중 차감 방지).
      if (order.status === "canceled") return json(OK);
      const wasPaid = order.status === "paid";

      // ② 읽은 상태 그대로일 때만 취소 — 같은 취소가 동시에 두 번 와도 한 번만 되돌린다
      const { data: cut } = await admin
        .from("payment_orders")
        .update({ status: "canceled", raw: safeRaw })
        .eq("id", order.id)
        .eq("status", order.status)
        .select("id");
      if (!cut || cut.length === 0) return json(OK);

      if (wasPaid) {
        if (items.length > 0) {
          // 1) 장바구니 주문 — 항목마다 되돌리기(수강권 · 운동복 · 락카, 누적결제액은 수강권 금액만)
          const { error: rErr } = await admin.rpc("revert_payment_order", { p_order_id: order.id });
          if (rErr) console.error("[payssam-callback] ⚠️ 항목 되돌리기 실패 — 손으로 되돌려야 합니다:", `order_id=${order.id}`, rErr.message);
        } else {
          // 1) 앱 프로필 되돌리기 — 연장했던 일수만큼 빼고, 누적결제액에서 차감.
          const days = Number(order.duration_days || 0);
          const { data: prof } = await admin
            .from("profiles")
            .select("membership_end, payment_total")
            .eq("user_id", order.user_id)
            .maybeSingle();
          const updates: Record<string, unknown> = {
            payment_total: Math.max(0, Number(prof?.payment_total || 0) - Number(order.amount)) || null,
          };
          if (days > 0 && prof?.membership_end) {
            const back = new Date(new Date(prof.membership_end + "T00:00:00").getTime() - days * DAY);
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            // 되돌린 날짜가 오늘보다 과거면 수강권이 없는 상태로 본다.
            updates.membership_end = back.getTime() > today.getTime() ? back.toISOString().slice(0, 10) : null;
          }
          await admin.from("profiles").update(updates).eq("user_id", order.user_id);
        }

        // 2) CRM 이용권·출입권한 해지 — 승인 때 만든 것을 같은 주문ID로 되돌린다.
        //    실패해도 취소 처리 자체는 막지 않는다(비차단). 실패 시 로그로 남겨 손으로 복구한다.
        //    장바구니 주문은 수강권 항목이 있을 때만(153OS 에는 수강권만 보냈다).
        try {
          const OS_API_URL = Deno.env.get("OS_API_URL") || "https://153-boxing-os-api.boxing5969.workers.dev";
          const OS_PARTNER_KEY = Deno.env.get("OS_PARTNER_KEY") || "";
          if (OS_PARTNER_KEY && (items.length === 0 || memItem)) {
            const ac = new AbortController();
            const timer = setTimeout(() => ac.abort(), 6000);
            const r = await fetch(`${OS_API_URL}/api/external/me/sync-refunded`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "X-Partner-Key": OS_PARTNER_KEY,
                "X-Ranking-User-Id": String(order.user_id),
              },
              body: JSON.stringify({
                ext_order_id: String(order.id),
                amount: Number((memItem ? memItem.amount : order.amount) || 0),
                reason: "결제선생 결제 취소",
              }),
              signal: ac.signal,
            });
            clearTimeout(timer);
            if (!r.ok) {
              // 워커에 아직 취소 엔드포인트가 없을 수 있다. 그 경우 수동 처리가 필요하다는 것을
              // 확실히 남긴다 — 조용히 넘어가면 환불된 회원이 계속 출입하게 된다.
              console.error(
                `[payssam-callback] ⚠️ CRM 취소 반영 실패 (${r.status}) — 이용권·출입권한을 데스크에서 직접 해지해야 합니다.`,
                `order_id=${order.id} bill_id=${billId}`,
                await r.text().catch(() => ""),
              );
            }
          }
        } catch (e) {
          console.error("[payssam-callback] ⚠️ CRM 취소 반영 오류 — 수동 해지 필요:", `order_id=${order.id}`, e);
        }

        // 153OS 매출 — 아직 브로제이로 바뀌지 않은 앱 줄을 지운다(브로제이 줄은 데스크 환불 기록이 맡는다)
        const cmark = await cancelAppSale(String(order.id));
        if (cmark !== "ok") console.error("[payssam-callback] 153OS 앱 매출 지우기 실패:", `order_id=${order.id}`, cmark);
      }
    }

    return json(OK);
  } catch (e) {
    console.error("payssam-callback error:", e);
    return json({ code: "9999" }, 500);
  }
});

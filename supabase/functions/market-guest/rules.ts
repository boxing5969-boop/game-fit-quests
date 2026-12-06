// 153 마켓 비회원 주문 — Edge Function market-guest 의 순수 규칙 (2026-12-07 대표님 「153마켓은 회원가입없이 쇼핑가능하게 하자」)
//
// 휴대폰 인증번호(번호 · 하루 횟수) · 인증 통과 표(30분) · 결제선생 청구서 번호 · 주문 입력 다듬기 · 화면 문구.
// Deno 전용 기능 없이 웹 표준(crypto.subtle · btoa)만 쓴다 — src/lib/marketGuestEdge.test.ts 가 시험한다.

export const OTP_TTL_MS = 5 * 60_000; // 인증번호 5분
export const OTP_MAX_TRIES = 5; // 인증번호 하나에 틀릴 수 있는 횟수
/** 보내기 제한 — 번호당 60초에 1번 · 하루 5번, 접속지당 하루 10번, 전체 하루 300번 */
export const OTP_LIMITS = { phoneGapSec: 60, phonePerDay: 5, ipPerDay: 10, allPerDay: 300 } as const;
/** 주문 조회 · 취소를 한 시간에 이만큼 틀리면 그 접속지는 잠깐 막는다(주문 번호 무작위 대입 막기) */
export const LOOKUP_FAILS_PER_HOUR = 20;
/** 인증을 한 번 통과하면 30분 동안은 같은 번호로 주문 · 조회할 때 인증번호를 다시 받지 않는다 */
export const PROOF_TTL_MS = 30 * 60_000;

export const ORDER_NO_RE = /^G\d{6}-[0-9A-F]{4}$/;

export const onlyDigits = (s: unknown): string => String(s ?? "").replace(/[^0-9]/g, "");

/** 휴대폰 번호(숫자만)인가 — 010 · 011 · 016 · 017 · 018 · 019 */
export const isMobile = (digits: string): boolean => /^01[016789]\d{7,8}$/.test(digits);

/** 010-****-5678 */
export function maskPhone(phone: string): string {
  const d = onlyDigits(phone);
  if (d.length < 10) return "***";
  return `${d.slice(0, 3)}-****-${d.slice(-4)}`;
}

/** 6자리 인증번호 — 0~999999 고르게(나머지 치우침 없이) */
export function makeCode(rand: (buf: Uint32Array) => Uint32Array = (b) => crypto.getRandomValues(b)): string {
  const LIMIT = 4_294_000_000; // 1,000,000 의 배수 — 이 밑에서만 써서 치우침을 없앤다
  const buf = new Uint32Array(1);
  for (let i = 0; i < 20; i++) {
    const v = rand(buf)[0];
    if (v < LIMIT) return String(v % 1_000_000).padStart(6, "0");
  }
  throw new Error("random source failed");
}

export type OtpLimitReason = "wait" | "phone_day" | "ip_day" | "all_day";

/** 보내기 전 횟수 확인. 막을 이유가 없으면 null */
export function otpLimitReason(c: {
  secSinceLastToPhone: number | null;
  phoneDay: number;
  ipDay: number;
  allDay: number;
}): OtpLimitReason | null {
  if (c.allDay >= OTP_LIMITS.allPerDay) return "all_day";
  if (c.phoneDay >= OTP_LIMITS.phonePerDay) return "phone_day";
  if (c.ipDay >= OTP_LIMITS.ipPerDay) return "ip_day";
  if (c.secSinceLastToPhone !== null && c.secSinceLastToPhone < OTP_LIMITS.phoneGapSec) return "wait";
  return null;
}

export const GUEST_MESSAGES = {
  off: "153 마켓 비회원 주문은 아직 준비 중이에요",
  phone: "휴대폰 번호를 다시 확인해 주세요",
  sent: "인증번호를 보냈어요. 문자로 받은 6자리를 5분 안에 넣어 주세요",
  wait: "인증번호를 방금 보냈어요. 1분 뒤에 다시 받을 수 있어요",
  phone_day: "오늘은 이 번호로 인증번호를 더 보낼 수 없어요. 내일 다시 해 주세요",
  ip_day: "오늘은 이 기기에서 인증번호를 더 보낼 수 없어요. 내일 다시 해 주세요",
  all_day: "지금은 인증번호를 보낼 수 없어요. 잠시 뒤 다시 해 주세요",
  send_failed: "인증번호 문자를 보내지 못했어요. 잠시 뒤 다시 해 주세요",
  need_code: "휴대폰으로 받은 인증번호 6자리를 넣어 주세요",
  code_wrong: "인증번호가 맞지 않아요. 문자로 받은 6자리를 다시 확인해 주세요",
  code_expired: "인증번호가 만료됐어요. 인증번호를 다시 받아 주세요",
  too_many: "조회를 너무 많이 했어요. 한 시간 뒤에 다시 해 주세요",
  order_no: "주문 번호를 다시 확인해 주세요 (예: G261207-1A2B)",
  server: "잠시 연결이 끊겼어요. 다시 눌러 주세요",
  login: "로그인한 운영진만 할 수 있어요",
  pay_not_ready: "결제선생 연결 정보가 없어요 — 대표님께 알려 주세요",
} as const;

export type GuestMessageKey = keyof typeof GUEST_MESSAGES;

// ── 인증 통과 표 — base64url(JSON {p 번호, e 만료 ms}) + "." + HMAC-SHA256 ──────────

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]{1,400}$/.test(s)) return null;
  try {
    const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
    return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

async function proofKey(secret: string): Promise<CryptoKey> {
  // 계정 넘겨받기 표(153smsproof:) · 이어받기 표와 열쇠를 다르게 — 한쪽 표를 다른 쪽에 쓸 수 없다
  return await crypto.subtle.importKey("raw", enc.encode("153mgproof:" + secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

export async function signProof(secret: string, phone: string, now = Date.now()): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify({ p: phone, e: now + PROOF_TTL_MS })));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await proofKey(secret), enc.encode(body)));
  return `${body}.${b64url(sig)}`;
}

/** 서명 · 만료 · 모양이 모두 맞으면 번호(숫자만), 아니면 null */
export async function verifyProof(secret: string, proof: unknown, now = Date.now()): Promise<string | null> {
  if (typeof proof !== "string" || proof.length > 600) return null;
  const parts = proof.split(".");
  if (parts.length !== 2) return null;
  const raw = fromB64url(parts[0]);
  const sig = fromB64url(parts[1]);
  if (!raw || !sig) return null;
  if (!(await crypto.subtle.verify("HMAC", await proofKey(secret), sig as BufferSource, enc.encode(parts[0])))) return null;
  try {
    const v = JSON.parse(new TextDecoder().decode(raw)) as { p?: unknown; e?: unknown };
    if (typeof v.p !== "string" || !isMobile(v.p)) return null;
    if (typeof v.e !== "number" || !Number.isFinite(v.e) || v.e < now) return null;
    return v.p;
  } catch {
    return null;
  }
}

// ── 결제선생 ─────────────────────────────────────────────

/** 청구서 번호 — 'mg' + 시각 + 무작위 · 20자 안 · 영문 숫자만(결제선생 billId 최대 20자 · 겹치면 9800) */
export function newBillId(now = Date.now(), rand: () => number = Math.random): string {
  const r = Math.floor(rand() * 36 ** 4).toString(36).padStart(4, "0");
  return ("mg" + now.toString(36) + r).replace(/[^a-z0-9]/gi, "").slice(0, 20);
}

/** 결제선생 청구서 상품 이름 — 첫 상품 + 외 n개 · 40자 안 */
export function billProductName(title: string): string {
  const t = String(title ?? "").replace(/\s+/g, " ").trim() || "153마켓 주문";
  return t.length > 40 ? `${t.slice(0, 39)}…` : t;
}

// ── 주문 입력 다듬기 — 서버(_market_guest_order_create)가 다시 검사한다 ─────────────

export interface GuestOrderInput {
  name: string;
  items: { product_id: string; option: string | null; qty: number }[];
  method: string;
  pickup: string | null;
  zip: string | null;
  addr1: string | null;
  addr2: string | null;
  ship_memo: string | null;
  note: string | null;
  ref: string | null;
  agree: { privacy: boolean; terms: boolean; v: string };
}

const txt = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
};

/** 화면에서 온 값을 서버로 보낼 모양으로 — 모르는 칸은 버리고 길이를 자른다(검사는 DB 가 한다) */
export function sanitizeOrderInput(body: Record<string, unknown>): GuestOrderInput {
  const rawItems = Array.isArray(body.items) ? body.items.slice(0, 11) : [];
  const items = rawItems
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x))
    .map((x) => ({
      product_id: typeof x.product_id === "string" ? x.product_id.slice(0, 40) : "",
      option: txt(x.option, 40),
      qty: typeof x.qty === "number" && Number.isFinite(x.qty) ? Math.max(0, Math.min(99, Math.round(x.qty))) : 0,
    }));
  const agree = (body.agree && typeof body.agree === "object" ? body.agree : {}) as Record<string, unknown>;
  const ref = typeof body.ref === "string" && /^[A-Za-z0-9]{6,12}$/.test(body.ref.trim()) ? body.ref.trim().toUpperCase() : null;
  return {
    name: txt(body.name, 40) ?? "",
    items,
    method: body.method === "pickup" ? "pickup" : body.method === "ship" ? "ship" : "",
    pickup: txt(body.pickup, 60),
    zip: txt(body.zip, 10),
    addr1: txt(body.addr1, 140),
    addr2: txt(body.addr2, 100),
    ship_memo: txt(body.ship_memo, 80),
    note: txt(body.note, 120),
    ref,
    agree: { privacy: agree.privacy === true, terms: agree.terms === true, v: txt(agree.v, 10) ?? "" },
  };
}

/** 결제선생 콜백 승인 · 취소 상태 */
export const isPaidState = (s: string): boolean => s.toUpperCase() === "F";
export const isCancelState = (s: string): boolean => ["C", "PC", "CANCEL", "CANCELED", "CANCELLED"].includes(s.toUpperCase());

/** 상수 시간 문자열 비교 */
export const sameText = (a: string, b: string): boolean => {
  if (a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
};

/** 잠금 단위 — IPv4 는 주소 그대로, IPv6 는 앞 64비트(claim-member-account 와 같은 식) */
export function ipKey(ip: string): string {
  const v = ip.trim().toLowerCase();
  const mapped = v.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mapped) return mapped[1];
  if (!v.includes(":")) return v;
  const [head, tail = ""] = v.split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const full = [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t];
  return full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "") || "0").join(":") + "::/64";
}

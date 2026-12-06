/**
 * 🛍 153 마켓 2단계 — 비회원 판매 읽고 쓰기 (2026-12-07 대표님 「153마켓은 회원가입없이 쇼핑가능하게 하자 … 공유가능하게 …」)
 *   공개 목록: DB market_public_home (로그인 없이 · 일반가) · 공유 셈 market_share_log
 *   비회원 주문: Edge Function market-guest (인증번호 · 주문 · 조회 · 취소) — 서버 키로만 주문 표를 만진다
 *   운영진: market_admin_guest_board · market_admin_guest_set · market_admin_public_save + Edge market-guest(bill · staff_cancel)
 *   계산 · 글은 src/lib/marketGuest.ts. 예시(?demo=1)는 서버를 부르지 않는다 — lib/marketSample 의 비회원 예시.
 *   캐시 열쇠는 "153market" 아래 — 회원 마켓 열쇠와 같은 집.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { translateError } from "@/lib/errorMessages";
import {
  CART_KEY,
  GUEST_BOARD_OFF,
  MARKET_PUBLIC_OFF,
  normalizeGuestBoard,
  normalizeGuestOrder,
  normalizePublicHome,
  orderPayload,
  parseCart,
  type CartLine,
  type CheckoutForm,
  type GuestBoard,
  type GuestOrder,
  type GuestOrderStatus,
  type MarketPublicHome,
} from "@/lib/marketGuest";
import { todayKst } from "@/lib/market153";
import { isMarketDemo } from "@/services/marketOn";

export const MARKET_PUBLIC_KEY = ["153market", "public"] as const;
const GUEST_BOARD_KEY = ["153market", "guest-board"] as const;

const sample = () => import("@/lib/marketSample");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (name: string, args?: Record<string, unknown>) => (supabase.rpc as any)(name, args);
type RpcError = { code?: string; message?: string } | null;
const isMissingFn = (e: RpcError) =>
  !!e && (e.code === "PGRST202" || e.code === "42883" || /could not find the function/i.test(e.message ?? ""));

// ── 비회원 화면 미리 보기 (?guest=1 — 로그인해도 비회원 화면 · 예시 ?demo=1&guest=1) ─────────────

const GUEST_VIEW_KEY = "153market:guest-view";

/**
 * 로그인한 사람이 비회원 화면을 볼지 — 주소에 ?guest=1 이 한 번 있었으면 이 창(탭)을 닫을 때까지 · ?guest=0 으로 끔.
 *   대표님 · 관리자는 스위치가 꺼져 있어도 미리 본다(주문은 못 함) · 운영진 주문함 「비회원」 칸의 「비회원 화면 보기」.
 */
export function wantsGuestView(): boolean {
  if (typeof window === "undefined") return false;
  const here = /^\/market(\/|$)/.test(window.location.pathname);
  const g = here ? new URLSearchParams(window.location.search).get("guest") : null;
  try {
    if (g === "1") window.sessionStorage.setItem(GUEST_VIEW_KEY, "1");
    if (g === "0") window.sessionStorage.removeItem(GUEST_VIEW_KEY);
    return window.sessionStorage.getItem(GUEST_VIEW_KEY) === "1";
  } catch {
    return g === "1";
  }
}

// ── 장바구니 · 인증 표 · 내 주문 번호 (이 기기에만) ─────────────────────

export function readCart(): CartLine[] {
  try {
    return parseCart(window.localStorage.getItem(CART_KEY));
  } catch {
    return [];
  }
}

export function writeCart(cart: readonly CartLine[]): void {
  try {
    if (cart.length === 0) window.localStorage.removeItem(CART_KEY);
    else window.localStorage.setItem(CART_KEY, JSON.stringify(cart));
  } catch {
    /* 저장이 막힌 기기 — 이 화면에서만 담긴다 */
  }
}

const PROOF_KEY = "153market:proof";
const MY_ORDERS_KEY = "153market:guest-orders:v1";

/** 인증을 통과한 번호 · 표(30분) — 이 창(탭)에만 */
export function readProof(): { phone: string; proof: string } | null {
  try {
    const v = JSON.parse(window.sessionStorage.getItem(PROOF_KEY) ?? "null") as { phone?: unknown; proof?: unknown; at?: unknown } | null;
    if (!v || typeof v.phone !== "string" || typeof v.proof !== "string" || typeof v.at !== "number") return null;
    if (Date.now() - v.at > 29 * 60_000) return null;
    return { phone: v.phone, proof: v.proof };
  } catch {
    return null;
  }
}

function saveProof(phone: string, proof: unknown) {
  if (typeof proof !== "string" || !proof) return;
  try {
    window.sessionStorage.setItem(PROOF_KEY, JSON.stringify({ phone, proof, at: Date.now() }));
  } catch {
    /* noop */
  }
}

/** 이 기기에서 넣은 비회원 주문 번호(번호만 · 최근 10개) — 주문 조회 칸을 미리 채운다 */
export function readMyOrderNos(): string[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(MY_ORDERS_KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && /^G\d{6}-[0-9A-F]{4}$/.test(x)).slice(0, 10) : [];
  } catch {
    return [];
  }
}

function rememberOrderNo(no: string) {
  if (!/^G\d{6}-[0-9A-F]{4}$/.test(no)) return;
  try {
    window.localStorage.setItem(MY_ORDERS_KEY, JSON.stringify([no, ...readMyOrderNos().filter((x) => x !== no)].slice(0, 10)));
  } catch {
    /* noop */
  }
}

// ── Edge Function market-guest ──────────────────────────────────

interface GuestReply {
  ok?: boolean;
  code?: string;
  message?: string;
  again?: boolean;
  order?: unknown;
  orders?: unknown;
  proof?: string;
  masked?: string;
  destroyed?: boolean | null;
  resent?: boolean;
}

async function callGuest(action: string, body: Record<string, unknown>, fallback: string): Promise<GuestReply> {
  const { data, error } = await supabase.functions.invoke("market-guest", { body: { action, ...body } });
  if (error) {
    const res = (error as { context?: unknown }).context instanceof Response ? ((error as { context: Response }).context as Response) : null;
    const j = res ? ((await res.clone().json().catch(() => null)) as GuestReply | null) : null;
    if (j?.message) throw new Error(j.message);
    if (res?.status === 404) throw new Error("아직 준비 중이에요");
    if (res?.status === 401) throw new Error("다시 로그인해 주세요");
    throw new Error(fallback);
  }
  return (data ?? {}) as GuestReply;
}

// ───────────────────────── 손님 ─────────────────────────

let openCounted = false;

/** 공개 마켓 — 로그인 없이(일반가). view · ref 는 공유 링크로 처음 열 때 한 번만 보낸다(열어 봄 셈) */
export const usePublicMarket = (opts: { enabled: boolean; view: string | null; ref: string | null }) => {
  const { user } = useAuth();
  const demo = isMarketDemo();
  return useQuery({
    queryKey: [...MARKET_PUBLIC_KEY, demo ? "demo" : (user?.id ?? "anon")],
    enabled: demo || opts.enabled,
    staleTime: demo ? Infinity : 60_000,
    retry: false,
    queryFn: async (): Promise<MarketPublicHome> => {
      if (demo) return (await sample()).buildPublicHomeSample();
      const view = openCounted ? null : opts.view;
      const ref = openCounted ? null : opts.ref;
      openCounted = true;
      const { data, error } = await rpc("market_public_home", { p_view: view, p_ref: ref });
      if (error) {
        if (isMissingFn(error)) return { ...MARKET_PUBLIC_OFF, today: todayKst() };
        throw new Error(translateError(error, "마켓을 불러오지 못했어요"));
      }
      return normalizePublicHome(data);
    },
  });
};

/** 공유 단추를 눌렀다 — 셈만(실패해도 공유는 그대로) */
export function logMarketShare(productId: string | null): void {
  if (isMarketDemo()) return;
  void rpc("market_share_log", { p_product: productId && /^[0-9a-f-]{36}$/i.test(productId) ? productId : null }).then(
    () => undefined,
    () => undefined,
  );
}

export interface PlaceGuestInput {
  form: CheckoutForm;
  cart: readonly CartLine[];
  ref: string | null;
  home: MarketPublicHome;
}

export const useGuestCheckout = () => {
  const demo = isMarketDemo();

  const sendCode = useMutation({
    mutationFn: async (phone: string): Promise<{ masked: string }> => {
      if (demo) return { masked: phone };
      const r = await callGuest("otp_send", { phone }, "인증번호를 보내지 못했어요");
      if (r.ok !== true) throw new Error(r.message || "인증번호를 보내지 못했어요");
      return { masked: r.masked ?? phone };
    },
  });

  const place = useMutation({
    mutationFn: async (input: PlaceGuestInput): Promise<{ order: GuestOrder; again: boolean }> => {
      const body = orderPayload(input.form, input.cart, input.ref);
      if (demo) {
        const { placeDemoGuestOrder } = await sample();
        const order = placeDemoGuestOrder(input.home, input.cart, {
          name: String(body.name),
          phone: String(body.phone),
          method: input.form.method,
          pickup: (body.pickup as string | null) ?? null,
          addr: [body.addr1, body.addr2].filter(Boolean).join(" ") || null,
          note: (body.note as string | null) ?? null,
        });
        rememberOrderNo(order.orderNo);
        return { order, again: false };
      }
      const saved = readProof();
      const phone = String(body.phone);
      const r = await callGuest(
        "order",
        { ...body, code: input.form.code.replace(/[^0-9]/g, ""), proof: saved && saved.phone === phone ? saved.proof : null },
        "주문하지 못했어요",
      );
      if (r.proof) saveProof(phone, r.proof);
      if (r.ok !== true) throw new Error(r.message || "주문하지 못했어요");
      const order = normalizeGuestOrder(r.order);
      if (!order) throw new Error("주문은 들어갔는데 화면에 못 그렸어요. 주문 조회로 확인해 주세요");
      rememberOrderNo(order.orderNo);
      return { order, again: r.again === true };
    },
  });

  return { sendCode, place, demo };
};

/** 주문 조회 — 주문 번호 + 휴대폰 번호, 또는 이 창에서 인증한 번호의 주문 모두 */
export async function lookupGuestOrders(q: { orderNo?: string; phone?: string; useProof?: boolean }): Promise<GuestOrder[]> {
  if (isMarketDemo()) {
    const { readDemoGuestOrders } = await sample();
    const all = readDemoGuestOrders();
    return q.orderNo ? all.filter((o) => o.orderNo === q.orderNo?.toUpperCase()) : all;
  }
  const saved = q.useProof ? readProof() : null;
  if (saved) {
    const r = await callGuest("lookup", { proof: saved.proof }, "주문을 불러오지 못했어요");
    if (r.ok !== true) throw new Error(r.message || "주문을 불러오지 못했어요");
    return (Array.isArray(r.orders) ? r.orders : []).map(normalizeGuestOrder).filter((o): o is GuestOrder => !!o);
  }
  const r = await callGuest("lookup", { order_no: q.orderNo ?? "", phone: q.phone ?? "" }, "주문을 찾지 못했어요");
  if (r.ok !== true) throw new Error(r.message || "주문을 찾지 못했어요");
  const o = normalizeGuestOrder(r.order);
  return o ? [o] : [];
}

/** 결제 전 취소 — 결제 링크가 나갔으면 서버가 결제선생 청구서도 파기한다 */
export async function cancelGuestOrder(orderNo: string, phone: string): Promise<GuestOrder | null> {
  if (isMarketDemo()) {
    const { cancelDemoGuestOrder } = await sample();
    const o = cancelDemoGuestOrder(orderNo);
    if (!o) throw new Error("결제 전 주문만 취소할 수 있어요");
    return o;
  }
  const r = await callGuest("cancel", { order_no: orderNo, phone }, "취소하지 못했어요");
  if (r.ok !== true) throw new Error(r.message || "취소하지 못했어요");
  return normalizeGuestOrder(r.order);
}

/** 이 창에서 인증한 번호 — 주문 조회 칸을 미리 채운다 */
export const provedPhone = (): string | null => readProof()?.phone ?? null;

// ───────────────────────── 운영진 ─────────────────────────

const boardKey = (uid: string | null | undefined, branch: string | null, demo: boolean) =>
  [...GUEST_BOARD_KEY, demo ? "demo" : (uid ?? "anon"), branch ?? "*"] as const;

/** 비회원 주문함 · 스위치 · 공유 숫자 — 함수가 없는 DB(적용 전 · 옛 DB 미리보기)는 available:false */
export const useGuestBoard = (branch: string | null, enabled = true) => {
  const { user } = useAuth();
  const demo = isMarketDemo();
  return useQuery({
    queryKey: boardKey(user?.id, branch, demo),
    enabled: demo || (enabled && !!user),
    staleTime: demo ? Infinity : 20_000,
    refetchInterval: demo ? false : 2 * 60_000,
    retry: false,
    queryFn: async (): Promise<GuestBoard> => {
      if (demo) return (await sample()).buildGuestBoardSample();
      const { data, error } = await rpc("market_admin_guest_board", { p_branch: branch });
      if (error) {
        if (isMissingFn(error)) return { ...GUEST_BOARD_OFF, today: todayKst() };
        throw new Error(translateError(error, "비회원 주문을 불러오지 못했어요"));
      }
      return normalizeGuestBoard(data);
    },
  });
};

export interface GuestSetInput {
  id: string;
  status?: GuestOrderStatus | null;
  memo?: string | null;
  reason?: string | null;
  company?: string | null;
  track?: string | null;
}

export const useGuestAdminActions = (branch: string | null) => {
  const { user } = useAuth();
  const qc = useQueryClient();
  const demo = isMarketDemo();
  const key = boardKey(user?.id, branch, demo);

  const demoApply = async (a: Parameters<Awaited<ReturnType<typeof sample>>["applyGuestBoardDemo"]>[1]): Promise<GuestOrder | null> => {
    const { applyGuestBoardDemo, buildGuestBoardSample } = await sample();
    const board = qc.getQueryData<GuestBoard>(key) ?? buildGuestBoardSample();
    const r = applyGuestBoardDemo(board, a);
    if (!r.ok) throw new Error(r.message ?? "바꾸지 못했어요");
    qc.setQueryData<GuestBoard>(key, r.next);
    return r.order ?? null;
  };
  const patch = (order: GuestOrder | null) => {
    if (order) qc.setQueryData<GuestBoard>(key, (b) => (b ? { ...b, orders: b.orders.map((o) => (o.id === order.id ? order : o)) } : b));
    if (!demo) void qc.invalidateQueries({ queryKey: GUEST_BOARD_KEY });
  };

  const setOrder = useMutation({
    mutationFn: async (input: GuestSetInput): Promise<GuestOrder | null> => {
      if (demo) {
        if (!input.status) return demoApply({ type: "memo", id: input.id, memo: input.memo ?? "" });
        return demoApply({ type: "set", id: input.id, to: input.status, memo: input.memo, company: input.company, track: input.track });
      }
      const { data, error } = await rpc("market_admin_guest_set", {
        p_id: input.id,
        p_status: input.status ?? null,
        p_memo: input.memo ?? null,
        p_reason: input.reason ?? null,
        p_company: input.company ?? null,
        p_track: input.track ?? null,
      });
      if (error) throw new Error(translateError(error, "바꾸지 못했어요"));
      const r = (data ?? {}) as { ok?: boolean; message?: string; order?: unknown };
      if (r.ok !== true) throw new Error(r.message || "바꾸지 못했어요");
      return normalizeGuestOrder(r.order);
    },
    onSuccess: patch,
  });

  const sendBill = useMutation({
    mutationFn: async (id: string): Promise<{ order: GuestOrder | null; resent: boolean }> => {
      if (demo) return { order: await demoApply({ type: "bill", id }), resent: false };
      const r = await callGuest("bill", { order_id: id }, "결제 링크를 보내지 못했어요");
      if (r.ok !== true) throw new Error(r.message || "결제 링크를 보내지 못했어요");
      return { order: normalizeGuestOrder(r.order), resent: r.resent === true };
    },
    onSuccess: (r) => patch(r.order),
  });

  const staffCancel = useMutation({
    mutationFn: async (input: { id: string; reason: string }): Promise<{ order: GuestOrder | null; destroyed: boolean | null }> => {
      if (demo) return { order: await demoApply({ type: "cancel", id: input.id, reason: input.reason }), destroyed: null };
      const r = await callGuest("staff_cancel", { order_id: input.id, reason: input.reason }, "취소하지 못했어요");
      if (r.ok !== true) throw new Error(r.message || "취소하지 못했어요");
      return { order: normalizeGuestOrder(r.order), destroyed: r.destroyed ?? null };
    },
    onSuccess: (r) => patch(r.order),
  });

  const savePublic = useMutation({
    mutationFn: async (p: Record<string, unknown>): Promise<void> => {
      if (demo) {
        await demoApply({ type: "public", patch: p });
        return;
      }
      const { data, error } = await rpc("market_admin_public_save", { p });
      if (error) throw new Error(translateError(error, "저장하지 못했어요"));
      const r = (data ?? {}) as { ok?: boolean; message?: string };
      if (r.ok !== true) throw new Error(r.message || "저장하지 못했어요");
    },
    onSuccess: () => {
      if (demo) return;
      void qc.invalidateQueries({ queryKey: GUEST_BOARD_KEY });
      void qc.invalidateQueries({ queryKey: MARKET_PUBLIC_KEY });
    },
  });

  return { setOrder, sendBill, staffCancel, savePublic, demo };
};

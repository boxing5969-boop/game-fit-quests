/**
 * 내가 앱에서 결제한 수강권 — 환불 예상액용 (2026-12-31 · 계산은 lib/passRefund)
 *   RLS: 회원은 자기 주문 · 항목만 읽힌다. 지도진은 같은 지점 회원 줄도 읽히므로 user_id 로 꼭 거른다.
 */
import { supabase } from "@/integrations/supabase/client";
import { addDays, validYmd } from "@/lib/cartPricing";
import type { PaidPass } from "@/lib/passRefund";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;

interface RawItem {
  kind: string;
  product_name: string | null;
  amount: unknown;
  start_date: string | null;
  end_date: string | null;
  prev_end: string | null;
  applied_at: string | null;
  reverted_at: string | null;
}
export interface RawPaidOrder {
  product_name: string | null;
  amount: unknown;
  duration_days: number | null;
  paid_at: string | null;
  os_start: string | null;
  payment_order_items: RawItem[] | null;
}

/** 결제 끝난 주문 → 수강권만. PT · 용품 · 운동복 · 락카는 뺀다 */
export function paidPassesOf(rows: readonly RawPaidOrder[]): PaidPass[] {
  const out: PaidPass[] = [];
  for (const o of rows) {
    if (!o.paid_at) continue;
    const items = o.payment_order_items ?? [];
    for (const it of items) {
      const start = validYmd(it.start_date);
      const end = validYmd(it.end_date);
      if (it.kind !== "membership" || !it.applied_at || it.reverted_at || !start || !end) continue;
      out.push({ name: it.product_name || "수강권", amount: Number(it.amount) || 0, start, end, prevEnd: validYmd(it.prev_end), paidAt: o.paid_at });
    }
    // 장바구니 전의 주문은 항목이 없고 수강권만 기간(duration_days)이 있다 — 시작일은 153OS 에 맞춘 날, 없으면 결제한 날
    const days = o.duration_days ?? 0;
    if (!items.length && days > 0) {
      const start = validYmd(o.os_start) ?? new Date(Date.parse(o.paid_at) + 9 * 3_600_000).toISOString().slice(0, 10);
      out.push({ name: o.product_name || "수강권", amount: Number(o.amount) || 0, start, end: addDays(start, days - 1), prevEnd: null, paidAt: o.paid_at });
    }
  }
  return out.filter((p) => p.amount > 0);
}

export async function fetchPaidPasses(userId: string): Promise<PaidPass[]> {
  const { data, error } = await sb
    .from("payment_orders")
    .select(
      "product_name, amount, duration_days, paid_at, os_start:raw->>_os_start_date, payment_order_items(kind, product_name, amount, start_date, end_date, prev_end, applied_at, reverted_at)",
    )
    .eq("user_id", userId)
    .eq("status", "paid")
    .order("paid_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return paidPassesOf((data ?? []) as RawPaidOrder[]);
}

// 앱 결제 → 153OS 매출(sales_entries · source='app') 바로 넣기 (2026-12-23 대표님 「시작」)
//   · 금액 = 실결제(마일리지 뺀 카드 금액) · 이름은 153OS 함수가 브로제이 이름으로 바꾼다(같은 지점 · 번호)
//   · 밤 브로제이 매출 동기화에 같은 회원 줄이 들어오면 153OS 트리거가 앱 줄을 지운다(두 번 세지 않음)
//   · 결제 취소면 아직 남은 앱 줄을 지운다
// 결과는 주문 raw._os_sale 에 남기고, 못 넣었으면 payssam-sync-cancels 가 30분마다 다시 해 본다.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

import { saleDayKst, saleLines, type SaleItem, type SaleOrder } from "./appSaleLines.ts";
export { saleDayKst, saleLines, saleNeedsRetry, type SaleItem, type SaleLine, type SaleOrder } from "./appSaleLines.ts";

export function osClient(): SupabaseClient | null {
  const key = Deno.env.get("OS_SERVICE_KEY") || "";
  if (!key) return null;
  return createClient(Deno.env.get("OS_SUPABASE_URL") || "https://tbxdrfowanyksgdicryl.supabase.co", key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** 넣고 결과 표시(ok · already · skipped · 실패 사유)를 돌려준다. 예외를 던지지 않는다. */
export async function recordAppSale(
  app: SupabaseClient,
  order: SaleOrder & { user_id: string; branch_name?: string | null },
  items: SaleItem[],
): Promise<string> {
  try {
    const os = osClient();
    if (!os) return "no_key";
    const lines = saleLines(order, items);
    if (lines.length === 0) return "no_lines";
    const { data: prof } = await app.from("profiles")
      .select("name, phone_number, branch_name").eq("user_id", order.user_id).maybeSingle();
    const { data, error } = await os.rpc("app_sale_record", {
      p_order_id: String(order.id),
      p_branch_name: String(order.branch_name || prof?.branch_name || ""),
      p_phone: String(prof?.phone_number || ""),
      p_app_name: String(prof?.name || ""),
      p_sale_date: saleDayKst(order.paid_at),
      p_method: "카드",
      p_lines: lines,
    });
    if (error) return `err:${error.message}`.slice(0, 120);
    const r = (data ?? {}) as { ok?: boolean; already?: boolean; skipped?: string; reason?: string };
    if (!r.ok) return r.reason || "fail";
    return r.already ? "already" : r.skipped ? `skipped:${r.skipped}` : "ok";
  } catch (e) {
    return `err:${(e as Error)?.message || e}`.slice(0, 120);
  }
}

export async function cancelAppSale(orderId: string): Promise<string> {
  try {
    const os = osClient();
    if (!os) return "no_key";
    const { error } = await os.rpc("app_sale_cancel", { p_order_id: String(orderId) });
    return error ? `err:${error.message}`.slice(0, 120) : "ok";
  } catch (e) {
    return `err:${(e as Error)?.message || e}`.slice(0, 120);
  }
}

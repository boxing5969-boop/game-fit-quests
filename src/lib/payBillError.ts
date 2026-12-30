/**
 * 결제 링크 만들기(payssam-create-bill) 오류 → 화면 말 (2026-11-20).
 *   서버는 막을 때 4xx 와 함께 {error: "…", code?: "…"} 를 준다. supabase-js 는 2xx 가 아니면 본문을 error.context 에 두고
 *   message 는 늘 영어('Edge Function returned a non-2xx status code')라, 예전 화면은 회원에게 그 영어를 보여 줬다.
 *   이제 서버가 쓴 말(마일리지 한도 · 시작일 범위 · 데스크 결제 지점 …)을 그대로 보여 준다.
 */
import { FunctionsFetchError, FunctionsHttpError } from "@supabase/supabase-js";

export interface PayBillError {
  message: string;
  /** 서버가 붙인 까닭 — "START_DATE" = 시작일이 고를 수 있는 날을 벗어남(남은 기간이 그사이 바뀜) */
  code: string | null;
}

const FALLBACK = "결제 링크를 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.";
/** 결제선생이 거절한 까닭(「포인트가 부족합니다」 등)은 회원 일이 아니다 — 원문은 주문 기록에 남고 화면에는 이 말만 (2026-12-31) */
const PAYSSAM_DOWN = "지금은 결제창을 열 수 없어요. 잠시 뒤 다시 하거나 데스크에 말씀해 주세요.";

export async function payBillError(error: unknown): Promise<PayBillError> {
  if (error instanceof FunctionsFetchError) {
    const late = (error.context as { name?: string } | null | undefined)?.name === "AbortError"; // lib/payPage PAY_BILL_TIMEOUT_MS
    return { message: late ? "결제창을 여는 데 오래 걸려요. 다시 한번 눌러 주세요." : "인터넷 연결을 확인하고 다시 시도해 주세요.", code: null };
  }
  if (error instanceof FunctionsHttpError) {
    const res = error.context instanceof Response ? error.context : null;
    const j = res ? ((await res.clone().json().catch(() => null)) as { error?: unknown; code?: unknown } | null) : null;
    const message = j && typeof j.error === "string" && j.error.trim() ? j.error.trim() : null;
    const code = j && typeof j.code === "string" && j.code ? j.code : null;
    if (message?.startsWith("결제 요청 실패")) return { message: PAYSSAM_DOWN, code };
    if (message) return { message, code };
    if (res?.status === 401) return { message: "다시 로그인해 주세요.", code: null };
  }
  return { message: FALLBACK, code: null };
}

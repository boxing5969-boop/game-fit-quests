/**
 * 회사 제출용 결제 확인서 — 서버에 물어보기만 (2026-12-08)
 *
 * Edge Function `member-pay-cert` 가 앱 DB(본인 · 발급기관 · 앱 결제)와 153OS 매출을 합쳐 돌려준다.
 * 바디로 user_id 를 보내지 않는다 — 서버가 토큰의 본인으로만 찾는다.
 */
import { supabase } from "@/integrations/supabase/client";
import type { CertPeriod, PayCertResult } from "@/lib/payCert";

interface InvokeBody {
  from: string;
  to: string;
  action: "preview" | "issue";
  show_birth: boolean;
}

const call = async (body: InvokeBody): Promise<PayCertResult> => {
  const { data, error } = await supabase.functions.invoke("member-pay-cert", { body });
  if (error) {
    // 서버가 401 · 502 로 답하면 invoke 가 error 로 준다 — 본문의 why 를 살려서 화면 말로 바꾼다
    let why = "unavailable";
    const res = (error as { context?: Response }).context;
    if (res && typeof res.json === "function") {
      try {
        const j = await res.json();
        if (j?.why) why = String(j.why);
      } catch {
        /* 본문이 없으면 기본 말로 */
      }
    }
    if (why === "unavailable" && /Failed to fetch|NetworkError/i.test(error.message ?? "")) {
      return { ok: false, why: "network" };
    }
    return { ok: false, why };
  }
  if (!data || typeof data !== "object") return { ok: false, why: "unavailable" };
  return data as PayCertResult;
};

/** 미리 보기 — 발급 기록을 남기지 않는다 */
export const previewPayCert = (p: CertPeriod, showBirth: boolean) =>
  call({ from: p.from, to: p.to, action: "preview", show_birth: showBirth });

/** 발급 — 문서번호를 받는다(합계는 서버가 센 값으로 기록된다) */
export const issuePayCert = (p: CertPeriod, showBirth: boolean) =>
  call({ from: p.from, to: p.to, action: "issue", show_birth: showBirth });

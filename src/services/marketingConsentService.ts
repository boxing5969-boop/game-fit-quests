/**
 * 📨 이용 동의 · 광고 수신 동의 — 서버 호출 (get_my_marketing_consent · set_my_marketing_consent · 문서 93)
 *   표(marketing_consents · marketing_consent_log)는 화면이 직접 쓰지 못한다. 기록 · 처리 결과 알림은 서버가 한다.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { parseMarketingConsent, type ConsentChoice, type MarketingConsent } from "@/lib/marketingConsent";

export const CONSENT_KEY = ["153consent", "mine"] as const;

export type ConsentSource = "first" | "settings" | "reconfirm";

// 새 함수는 types.ts 재생성 전 — 다른 파일과 같은 캐스트
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (fn: string, args?: Record<string, unknown>) => (supabase.rpc as any)(fn, args) as Promise<{ data: unknown; error: unknown }>;

export async function fetchMyConsent(): Promise<MarketingConsent> {
  const { data, error } = await rpc("get_my_marketing_consent");
  if (error) throw error;
  return parseMarketingConsent(data);
}

/** 내 동의 — 계정이 바뀌면 새로 읽는다 */
export function useMyConsent(uid: string | null, enabled: boolean) {
  return useQuery({
    queryKey: [...CONSENT_KEY, uid],
    enabled: enabled && !!uid,
    staleTime: 5 * 60_000,
    retry: 1,
    queryFn: fetchMyConsent,
  });
}

/**
 * 저장 — 처음 · 다시 확인은 네 칸 모두 · 설정은 바꾼 칸만(나머지 null = 그대로).
 * 실패하면 throw (부르는 쪽이 「저장하지 못했어요」).
 */
export async function saveMyConsent(choice: Partial<ConsentChoice>, source: ConsentSource): Promise<MarketingConsent> {
  const { data, error } = await rpc("set_my_marketing_consent", {
    p_privacy: choice.privacy ?? null,
    p_push: choice.push ?? null,
    p_sms: choice.sms ?? null,
    p_kakao: choice.kakao ?? null,
    p_source: source,
  });
  if (error) throw error;
  return parseMarketingConsent(data);
}

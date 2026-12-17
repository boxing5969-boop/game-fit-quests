/**
 * 🎁 수강권에 딸린 운동복 · 락카 서비스 — 규칙 + 내 서비스 기간 (DB rental_gift_info · 2026-12-17)
 *   읽지 못하면(함수 오류 · 로그인 전) 빈 값 → 화면은 예전처럼 결제 줄만 보인다.
 */
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { EMPTY_GIFT_INFO, parseGiftInfo, type GiftInfo } from "@/lib/rentalGift";

type RpcClient = { rpc: (fn: string) => PromiseLike<{ data: unknown; error: unknown }> };

export function useRentalGift(enabled = true) {
  const { user } = useAuth();
  return useQuery<GiftInfo>({
    queryKey: ["rental-gift", user?.id ?? "anon"],
    enabled: enabled && !!user?.id,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as unknown as RpcClient).rpc("rental_gift_info");
      return error ? EMPTY_GIFT_INFO : parseGiftInfo(data);
    },
  });
}

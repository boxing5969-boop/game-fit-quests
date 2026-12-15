/**
 * 이 지점에서 가장 싼 수강권 값 — 만료 3일 전 안내(문서 91)에서 마일리지 금액 앞에 '최대'를 붙일지 정한다.
 *   가장 싼 수강권의 10% 한도 안이면 어느 수강권이든 그 금액이 그대로 쓰이므로 '최대'를 빼고 말한다. 모르면 null('최대').
 *   캐시 키는 "153renew" 로 시작 — 다른 도메인 키와 겹치지 않게.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function useRenewalMinPrice(branch: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ["153renew", "min-membership-price", branch ?? "-"],
    enabled: enabled && !!branch,
    staleTime: 30 * 60 * 1000,
    queryFn: async (): Promise<number | null> => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("membership_products")
        .select("price, branch_name")
        .eq("is_active", true)
        .eq("category", "membership")
        .order("price", { ascending: true })
        .limit(40);
      if (error) return null;
      const rows = ((data as { price: number; branch_name: string | null }[]) || []).filter(
        (p) => (p.branch_name === null || p.branch_name === branch) && Number(p.price) > 0,
      );
      return rows.length ? Number(rows[0].price) : null;
    },
  });
}

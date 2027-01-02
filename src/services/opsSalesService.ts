/**
 * 153운영본부 「매출」 — 서버 부르기 (2026-11-03)
 *   ops_sales_scope() — 매출을 볼 수 있는 지점(돈을 보는 분: 대표님 · 회계매니저). 비어 있으면 탭이 없다.
 *   Edge Function ops-sales — 고른 지점 · 달의 매출(일반 수강권 · PT · 그 밖) · 최근 6달 흐름 · 내역.
 */
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { isNoServerThing } from "@/lib/noServerThing";
import { supabase } from "@/integrations/supabase/client";
import { SALES_ERROR, type SalesReport } from "@/lib/opsSales";
import { OPS_KEY } from "./opsService";

const KEY = [...OPS_KEY, "sales"] as const;

interface SalesScope {
  branches: string[];
  /** 매출만 보는 지점(역삼 · 잠실 — 운영본부 근무 · 비용은 없음 · 본사만 · 2026-12-22) */
  viewOnly: string[];
}
const strs = (v: unknown) => (Array.isArray(v) ? (v as unknown[]).map(String) : []);
const scopeQuery = (userId?: string) => ({
  queryKey: [...KEY, "scope", userId],
  enabled: !!userId,
  staleTime: 300_000,
  retry: false,
  queryFn: async (): Promise<SalesScope> => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase.rpc as any)("ops_sales_scope");
    if (isNoServerThing(error)) return { branches: [], viewOnly: [] };
    if (error) throw error;
    const d = (data as { branches?: unknown; view_only?: unknown } | null) ?? {};
    return { branches: strs(d.branches), viewOnly: strs(d.view_only) };
  },
});

export const useOpsSalesScope = (enabled = true) => {
  const { user } = useAuth();
  return useQuery({ ...scopeQuery(enabled ? user?.id : undefined), select: (d: SalesScope) => d.branches });
};
export const useOpsSalesViewOnly = () => {
  const { user } = useAuth();
  return useQuery({ ...scopeQuery(user?.id), select: (d: SalesScope) => d.viewOnly });
};

export const fetchOpsSales = async (branch: string | null, month: string, months: number): Promise<SalesReport> => {
  const { data, error } = await supabase.functions.invoke("ops-sales", { body: { branch, month, months } });
  if (error) throw new Error("인터넷 연결을 확인하고 다시 시도해 주세요");
  const d = data as ({ ok: true } & SalesReport) | { ok: false; code?: string } | null;
  if (!d || d.ok !== true) throw new Error(SALES_ERROR[(d as { code?: string } | null)?.code ?? ""] ?? "매출 자료를 읽지 못했어요");
  return { ...d, rows: d.rows ?? [], trend: d.trend ?? [] };
};

export const useOpsSales = (branch: string | null, month: string, months = 6) => {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...KEY, "report", branch, month, months, user?.id],
    enabled: !!branch && !!user?.id,
    staleTime: 60_000,
    retry: 1,
    queryFn: () => fetchOpsSales(branch, month, months),
  });
};

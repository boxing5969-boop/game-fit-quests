/**
 * 153운영본부 · 근무 — 급여 명세 서버 함수 감싸기 (2026-12-04, DB 20261204143128_ops_pay_statement.sql)
 *   ops_pay_sheet(지점, 달) — 계약서 조건(주휴일 · 4대보험) · 소득세 확정 금액 (돈을 보는 분은 지점 전체 · 근무자는 본인 것만)
 *   ops_pay_confirm — 소득세 확정 · 취소 (대표님 · 회계매니저)
 *   ops_durunuri_list · ops_durunuri_set — 두루누리 체크(그 달부터 36개월 · 2026-12-04 DB 20261204114706_ops_durunuri.sql)
 *   계산은 src/lib/opsPayroll.ts
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { translateError } from "@/lib/errorMessages";
import type { PayConfirm, PayInsurance } from "@/lib/opsPayroll";
import { OPS_KEY } from "./opsService";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (name: string, args?: Record<string, unknown>) => (supabase.rpc as any)(name, args);

export interface OpsPayTerms {
  staff_id: string;
  contract_id: string;
  weekly_holiday: number | null;
  insurance: (PayInsurance & { accident?: boolean }) | null;
}

export interface OpsDurunuri {
  staff_id: string;
  /** 체크한 달 YYYY-MM-01 */
  from_month: string;
}

export interface OpsPaySheet {
  pay: boolean;
  terms: OpsPayTerms[];
  confirms: PayConfirm[];
  /** 두루누리 체크 — 서버에 함수가 없으면(배포 전) 빈 목록 */
  durunuri: OpsDurunuri[];
}

const KEY = [...OPS_KEY, "pay"] as const;

export const useOpsPaySheet = (branch: string | null, month: string, enabled = true) =>
  useQuery({
    queryKey: [...KEY, branch, month],
    enabled: enabled && !!branch,
    staleTime: 30_000,
    retry: false,
    queryFn: async (): Promise<OpsPaySheet> => {
      const [{ data, error }, dr] = await Promise.all([
        rpc("ops_pay_sheet", { p_branch: branch, p_month: month }),
        rpc("ops_durunuri_list", { p_branch: branch }),
      ]);
      const durunuri = !dr.error && Array.isArray(dr.data) ? (dr.data as OpsDurunuri[]).filter((x) => x && typeof x.staff_id === "string") : [];
      // 서버에 함수가 아직 없으면(배포 전) 빈 값 — 화면은 시간표 기준으로 계산한다
      if (error) return { pay: false, terms: [], confirms: [], durunuri };
      const d = (data ?? {}) as Partial<OpsPaySheet>;
      return { pay: !!d.pay, terms: d.terms ?? [], confirms: d.confirms ?? [], durunuri };
    },
  });

export const useOpsPayConfirm = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { staffId: string; month: string; incomeTax: number | null; localTax?: number | null; dependents?: number; note?: string | null }) => {
      const { data, error } = await rpc("ops_pay_confirm", {
        p_staff: v.staffId,
        p_month: v.month,
        p_income_tax: v.incomeTax,
        p_local_tax: v.localTax ?? null,
        p_dependents: v.dependents ?? 1,
        p_note: v.note ?? null,
      });
      if (error) throw new Error(translateError(error, "확정하지 못했어요"));
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
};

/** 두루누리 체크 · 해제 (대표님 · 회계매니저) — on 이면 from(YYYY-MM-01) 달부터 36개월 */
export const useOpsDurunuriSet = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { staffId: string; on: boolean; from: string }) => {
      const { data, error } = await rpc("ops_durunuri_set", { p_staff: v.staffId, p_on: v.on, p_from: v.from });
      if (error) throw new Error(translateError(error, "두루누리를 저장하지 못했어요"));
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
};

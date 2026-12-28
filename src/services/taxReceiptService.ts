/**
 * 세금 · 영수증 — 서버 부르기 (2026-12-28 · DB *_tax_receipts.sql · 문서 docs/features/106-세금-영수증.md)
 *   tax_scope(켠 지점) · tax_home(기간) · tax_receipt_save · tax_receipt_cancel · tax_sale_skip · tax_due_set · tax_todo_add
 *   보는 분은 서버가 확인한다(대표님 · 회계매니저). 함수가 아직 없으면 칸이 보이지 않는다.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { translateError } from "@/lib/errorMessages";
import type { ReceiptKind, SaleMark, TaxReceipt, TaxTodo } from "@/lib/taxReceipts";
import { OPS_KEY } from "./opsService";

const KEY = [...OPS_KEY, "tax"] as const;

async function call<T>(name: string, args: Record<string, unknown>, fallback: string): Promise<T> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.rpc as any)(name, args);
  if (error) throw new Error(translateError(error, fallback));
  return data as T;
}

export interface TaxHome {
  since: string;
  marks: SaleMark[];
  receipts: TaxReceipt[];
  done: string[];
  todos: TaxTodo[];
}

export const useTaxScope = (enabled = true) =>
  useQuery({
    queryKey: [...KEY, "scope"],
    enabled,
    staleTime: 300_000,
    retry: false,
    queryFn: async (): Promise<string[]> => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase.rpc as any)("tax_scope");
      const b = (data as { branches?: unknown } | null)?.branches;
      return error || !Array.isArray(b) ? [] : b.map(String);
    },
  });

export const useTaxHome = (branch: string | null, from: string, to: string, enabled: boolean) =>
  useQuery({
    queryKey: [...KEY, "home", branch, from, to],
    enabled: !!branch && enabled,
    staleTime: 30_000,
    retry: false,
    queryFn: async (): Promise<TaxHome> => {
      const d = await call<TaxHome>("tax_home", { p_branch: branch, p_from: from, p_to: to }, "영수증 장부를 불러오지 못했어요");
      return {
        since: d.since,
        marks: (d.marks ?? []).map((m) => ({ ...m, amount: Number(m.amount) })),
        receipts: (d.receipts ?? []).map((r) => ({ ...r, amount: Number(r.amount), covered: Number(r.covered), covered_n: Number(r.covered_n) })),
        done: d.done ?? [],
        todos: d.todos ?? [],
      };
    },
  });

export interface ReceiptSave {
  id?: string;
  branch: string;
  kind: ReceiptKind;
  issued_on: string;
  amount: number;
  buyer_name: string;
  buyer_no: string;
  approval_no: string;
  memo: string;
  sales?: Array<{ key: string; day: string; amount: number }>;
}

/** 저장 · 취소 · 표시 — 한 묶음. 끝나면 장부를 새로 읽는다 */
export const useTaxActions = () => {
  const qc = useQueryClient();
  const onSuccess = () => void qc.invalidateQueries({ queryKey: KEY });
  return {
    save: useMutation({ mutationFn: (p: ReceiptSave) => call<{ id: string }>("tax_receipt_save", { p }, "저장하지 못했어요"), onSuccess }),
    cancel: useMutation({
      mutationFn: (p: { id: string; day: string | null; no: string; wrong: boolean }) =>
        call("tax_receipt_cancel", { p_id: p.id, p_day: p.day, p_no: p.no, p_void: p.wrong }, "취소하지 못했어요"),
      onSuccess,
    }),
    skip: useMutation({
      mutationFn: (p: { branch: string; key: string; day: string; amount: number; note: string; on: boolean }) =>
        call("tax_sale_skip", { p_branch: p.branch, p_key: p.key, p_day: p.day, p_amount: p.amount, p_note: p.note, p_on: p.on }, "표시하지 못했어요"),
      onSuccess,
    }),
    due: useMutation({
      mutationFn: (p: { branch: string; key: string; done: boolean }) => call("tax_due_set", { p_branch: p.branch, p_key: p.key, p_done: p.done }, "표시하지 못했어요"),
      onSuccess,
    }),
    todo: useMutation({
      mutationFn: (p: { branch: string; title: string; due: string; memo: string }) =>
        call("tax_todo_add", { p_branch: p.branch, p_title: p.title, p_due: p.due, p_memo: p.memo }, "할 일을 넣지 못했어요"),
      onSuccess,
    }),
  };
};

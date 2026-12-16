/**
 * 153운영본부 근무자 카드 「정보」 탭 — 계좌번호 (2026-12-16 대표님 「나만 보면 돼」)
 * 서버(ops_staff_bank_get)가 대표님(본사)일 때만 내용을 준다 — 아니면 칸을 그리지 않는다.
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Lock } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { OpsButton, OpsLabel, opsInput } from "./OpsParts";

interface BankRow {
  allowed: boolean;
  bank?: string | null;
  account_no?: string | null;
  holder?: string | null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (name: string, args: Record<string, unknown>) => (supabase.rpc as any)(name, args);

const OpsStaffBank = ({ staffId, staffName }: { staffId: string; staffName: string }) => {
  const qc = useQueryClient();
  const key = ["ops-staff-bank", staffId];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await rpc("ops_staff_bank_get", { p_staff: staffId });
      if (error) return { allowed: false } as BankRow;
      return (data ?? { allowed: false }) as BankRow;
    },
    staleTime: 60_000,
  });
  const [edit, setEdit] = useState(false);
  const [bank, setBank] = useState("");
  const [acc, setAcc] = useState("");
  const [holder, setHolder] = useState("");

  useEffect(() => {
    setBank(q.data?.bank ?? "");
    setAcc(q.data?.account_no ?? "");
    setHolder(q.data?.holder ?? staffName);
    setEdit(false);
  }, [q.data, staffName]);

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await rpc("ops_staff_bank_set", { p_staff: staffId, p_bank: bank, p_account: acc, p_holder: holder });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success(acc.trim() ? "계좌를 저장했어요" : "계좌를 지웠어요");
      qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast.error((e as Error).message),
  });

  if (!q.data?.allowed) return null;
  const has = !!q.data.account_no;

  return (
    <div className="mt-4 rounded-2xl border border-border bg-secondary/40 p-3">
      <p className="flex items-center gap-1.5 text-label font-bold text-muted-foreground">
        <Lock className="h-3.5 w-3.5" /> 계좌 (대표님만 보여요)
      </p>
      {!edit && has && (
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className="text-body text-foreground">
            {q.data.bank} <span className="font-bold tabular-nums">{q.data.account_no}</span>
            {q.data.holder ? <span className="text-muted-foreground"> · {q.data.holder}</span> : null}
          </p>
          <div className="flex shrink-0 gap-1.5">
            <button
              type="button"
              className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-label"
              onClick={() => {
                navigator.clipboard?.writeText(`${q.data?.bank} ${q.data?.account_no}`).then(
                  () => toast.success("계좌를 복사했어요"),
                  () => toast.error("복사하지 못했어요"),
                );
              }}
            >
              <Copy className="h-3.5 w-3.5" /> 복사
            </button>
            <button type="button" className="rounded-lg border border-border px-2 py-1 text-label" onClick={() => setEdit(true)}>
              고치기
            </button>
          </div>
        </div>
      )}
      {!edit && !has && (
        <button type="button" className="mt-2 text-body font-bold text-primary" onClick={() => setEdit(true)}>
          + 계좌 넣기
        </button>
      )}
      {edit && (
        <>
          <OpsLabel>은행</OpsLabel>
          <input value={bank} onChange={(e) => setBank(e.target.value.slice(0, 30))} className={opsInput} placeholder="예: KB국민은행" />
          <OpsLabel>계좌번호 (비우고 저장하면 지워요)</OpsLabel>
          <input inputMode="numeric" value={acc} onChange={(e) => setAcc(e.target.value.replace(/[^0-9-]/g, "").slice(0, 24))} className={opsInput} />
          <OpsLabel>예금주</OpsLabel>
          <input value={holder} onChange={(e) => setHolder(e.target.value.slice(0, 40))} className={opsInput} />
          <div className="mt-3 grid grid-cols-2 gap-2">
            <OpsButton tone="plain" onClick={() => setEdit(false)}>
              취소
            </OpsButton>
            <OpsButton disabled={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: () => setEdit(false) })}>
              저장
            </OpsButton>
          </div>
        </>
      )}
    </div>
  );
};

export default OpsStaffBank;

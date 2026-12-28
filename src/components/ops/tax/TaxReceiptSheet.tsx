/**
 * 세금 · 영수증 › 영수증 끊기 (2026-12-28 · 문서 docs/features/106-세금-영수증.md)
 *   ① 이 영수증으로 끊을 매출 · 종류 · 번호 · 금액 → ② 홈택스에 넣을 값 복사 · 홈택스 열기 → ③ 승인번호 저장 → 보낼 글 복사
 *   발급은 홈택스에서 사람이 한다. 휴대폰 번호는 복사할 때만 쓰고 뒤 4자리만 저장한다.
 */
import { useEffect, useMemo, useState } from "react";
import { Copy, ExternalLink } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { fmtWon } from "@/lib/opsWork";
import {
  RECEIPT_KIND_LABEL,
  SELF_ISSUE_NO,
  buyerNoToSave,
  digitsOf,
  fmtBizNo,
  receiptError,
  receiptMessage,
  type ReceiptKind,
  type SaleGroup,
} from "@/lib/taxReceipts";
import type { ReceiptSave } from "@/services/taxReceiptService";
import { OpsButton, OpsLabel, OpsSheet, fmtDay, opsInput } from "../OpsParts";

const KINDS: ReceiptKind[] = ["cash_personal", "cash_biz", "cash_self", "invoice"];

export const copyText = async (text: string, what: string) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} 복사했어요`);
  } catch {
    toast.error("복사하지 못했어요. 길게 눌러 복사해 주세요");
  }
};

const TaxReceiptSheet = ({
  open,
  onClose,
  branch,
  today,
  groups,
  picked,
  onSave,
  saving,
}: {
  open: boolean;
  onClose: () => void;
  branch: string;
  today: string;
  /** 아직 안 끊은 현금 매출 */
  groups: SaleGroup[];
  /** 처음부터 고른 매출 열쇠 */
  picked: string | null;
  onSave: (p: ReceiptSave) => Promise<void>;
  saving: boolean;
}) => {
  const [keys, setKeys] = useState<Set<string>>(new Set());
  const [kind, setKind] = useState<ReceiptKind>("cash_personal");
  const [no, setNo] = useState("");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [touched, setTouched] = useState(false);
  const [approval, setApproval] = useState("");
  const [day, setDay] = useState(today);
  const [memo, setMemo] = useState("");
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setKeys(new Set(picked ? [picked] : []));
    setKind("cash_personal");
    setNo("");
    setName("");
    setAmount("");
    setTouched(false);
    setApproval("");
    setDay(today);
    setMemo("");
    setDone(null);
  }, [open, picked, today]);

  const chosen = useMemo(() => groups.filter((g) => keys.has(g.key)), [groups, keys]);
  const sum = chosen.reduce((t, g) => t + g.amount, 0);
  const amt = touched ? Number(amount) || 0 : sum;
  const isInvoice = kind === "invoice";
  const isBiz = kind === "cash_biz" || isInvoice;
  const copyNo = kind === "cash_self" ? SELF_ISSUE_NO : isBiz ? fmtBizNo(no) : no;

  const toggle = (k: string) =>
    setKeys((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  const submit = async () => {
    const err = receiptError({ kind, amount: amt, no, approval, day, today });
    if (err) return void toast.error(err);
    const p: ReceiptSave = {
      branch,
      kind,
      issued_on: day,
      amount: amt,
      buyer_name: name.trim(),
      buyer_no: buyerNoToSave(kind, no),
      approval_no: approval.trim(),
      memo: memo.trim(),
      sales: chosen.map((g) => ({ key: g.key, day: g.day, amount: g.amount })),
    };
    try {
      await onSave(p);
      setDone(receiptMessage(p, branch));
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  if (done)
    return (
      <OpsSheet
        open={open}
        onClose={onClose}
        title="장부에 적었어요"
        sub="받는 분께 이 글을 보내 주세요"
        footer={
          <OpsButton tone="dark" onClick={() => void copyText(done, "보낼 글을")}>
            <Copy className="h-5 w-5" /> 글 복사
          </OpsButton>
        }
      >
        <p className="whitespace-pre-wrap break-keep rounded-xl bg-secondary/60 p-4 text-body text-foreground">{done}</p>
      </OpsSheet>
    );

  return (
    <OpsSheet
      open={open}
      onClose={onClose}
      title="영수증 끊기"
      sub={branch}
      footer={
        <OpsButton tone="dark" onClick={() => void submit()} disabled={saving}>
          {saving ? "저장하는 중…" : "승인번호 저장"}
        </OpsButton>
      }
    >
      {groups.length > 0 && (
        <>
          <OpsLabel>어느 매출인가요 (여러 건을 한 장으로 묶어도 돼요)</OpsLabel>
          <ul className="max-h-48 space-y-1.5 overflow-y-auto">
            {groups.map((g) => (
              <li key={g.key}>
                <label
                  className={cn(
                    "flex items-center gap-3 rounded-xl border px-3 py-2.5",
                    keys.has(g.key) ? "border-foreground bg-secondary/60" : "border-border bg-background",
                  )}
                >
                  <input type="checkbox" checked={keys.has(g.key)} onChange={() => toggle(g.key)} className="h-5 w-5 shrink-0 accent-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-bold text-foreground">{g.member || "이름 없음"}</span>
                    <span className="block text-label text-muted-foreground">{fmtDay(g.day)}</span>
                  </span>
                  <span className="shrink-0 text-body font-black tabular-nums text-foreground">{fmtWon(g.amount)}</span>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}

      <OpsLabel>종류</OpsLabel>
      <div className="grid grid-cols-2 gap-1.5">
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
            className={cn(
              "min-h-11 break-keep rounded-xl border px-2 py-2 text-label font-bold active:scale-[0.98]",
              kind === k ? "border-foreground bg-foreground text-background" : "border-border bg-background text-foreground",
            )}
          >
            {RECEIPT_KIND_LABEL[k]}
          </button>
        ))}
      </div>

      {kind === "cash_self" ? (
        <p className="mt-3 break-keep rounded-xl bg-secondary/60 px-3 py-2.5 text-label text-foreground">
          홈택스에서 「자진발급 여부」를 「여」로 고르면 {SELF_ISSUE_NO}가 저절로 들어가요.
        </p>
      ) : (
        <>
          <OpsLabel>{isBiz ? "받는 곳 사업자번호" : "받는 분 휴대폰 번호 (뒤 4자리만 저장돼요)"}</OpsLabel>
          <input
            value={no}
            onChange={(e) => setNo(e.target.value.replace(/[^\d-]/g, "").slice(0, 13))}
            inputMode="numeric"
            autoComplete="off"
            placeholder={isBiz ? "000-00-00000" : "010-0000-0000"}
            className={opsInput}
          />
        </>
      )}
      {isBiz && (
        <>
          <OpsLabel>받는 곳 이름</OpsLabel>
          <input value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} className={opsInput} />
        </>
      )}
      <OpsLabel>금액 (실제로 받은 돈)</OpsLabel>
      <input
        value={amt ? amt.toLocaleString("ko-KR") : ""}
        onChange={(e) => {
          setTouched(true);
          setAmount(digitsOf(e.target.value).slice(0, 10));
        }}
        inputMode="numeric"
        placeholder="0"
        className={cn(opsInput, "font-black tabular-nums")}
      />
      {touched && sum > 0 && amt !== sum && (
        <p className="mt-1.5 text-label text-muted-foreground">
          고른 매출은 {fmtWon(sum)}이에요. {amt < sum ? `덜 받은 ${fmtWon(sum - amt)}은 받을 때 따로 끊어 주세요.` : "더 받은 금액을 확인해 주세요."}
        </p>
      )}
      {chosen.some((g) => g.mixed) && <p className="mt-1.5 text-label font-bold text-destructive">카드와 섞인 매출이에요. 현금으로 받은 금액만 적어 주세요.</p>}

      <div className="mt-5 rounded-2xl border border-border p-4">
        <p className="text-body font-black text-foreground">홈택스에 이렇게 넣어요</p>
        <p className="mt-0.5 break-keep text-label text-muted-foreground">
          {isInvoice ? "전자(세금)계산서 건별발급 › 계산서(면세)" : "현금영수증(가맹점) › 발급 › 현금영수증 건별 발급"}
        </p>
        <dl className="mt-2 divide-y divide-border">
          {!isInvoice && <CopyRow label="용도구분" value={kind === "cash_biz" ? "지출증빙" : "소득공제"} />}
          <CopyRow label={isInvoice ? "등록번호" : "발급수단번호"} value={copyNo} copy />
          <CopyRow label={isInvoice ? "공급가액" : "총 거래금액"} value={amt ? amt.toLocaleString("ko-KR") : ""} raw={String(amt)} copy />
        </dl>
        <a
          href="https://hometax.go.kr"
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 flex h-11 items-center justify-center gap-1.5 rounded-xl bg-secondary text-body font-bold text-foreground active:scale-[0.99]"
        >
          홈택스 열기 <ExternalLink className="h-4 w-4" />
        </a>
      </div>

      <OpsLabel>승인번호</OpsLabel>
      <input value={approval} onChange={(e) => setApproval(e.target.value.slice(0, 40))} autoComplete="off" placeholder="발급 뒤 화면에 나와요" className={opsInput} />
      <OpsLabel>발급한 날</OpsLabel>
      <input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} className={opsInput} />
      <OpsLabel>메모</OpsLabel>
      <input value={memo} onChange={(e) => setMemo(e.target.value.slice(0, 200))} placeholder="예: 70% 먼저 받음" className={opsInput} />
      <p className="mt-3 break-keep text-label text-muted-foreground">같은 돈으로 카드 단말기 영수증이나 계산서를 또 끊지 마세요.</p>
    </OpsSheet>
  );
};

const CopyRow = ({ label, value, raw, copy }: { label: string; value: string; raw?: string; copy?: boolean }) => (
  <div className="flex min-h-11 items-center justify-between gap-3 py-1">
    <dt className="text-label text-muted-foreground">{label}</dt>
    <dd className="flex items-center gap-2 text-body font-black tabular-nums text-foreground">
      {value || "아직 비어 있음"}
      {copy && value && (
        <button
          type="button"
          onClick={() => void copyText(raw ?? digitsOf(value), `${label}을(를)`)}
          aria-label={`${label} 복사`}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary active:scale-95"
        >
          <Copy className="h-4 w-4" />
        </button>
      )}
    </dd>
  </div>
);

export default TaxReceiptSheet;

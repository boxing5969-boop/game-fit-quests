/**
 * 세금 · 영수증 — 화면 쪽 글 · 달 정리 (2026-12-28 · 문서 docs/features/105-세금-영수증.md)
 *   셈 규칙은 supabase/functions/_shared/taxReceipts.ts 한 곳(알림 tax-watch 와 같이 쓴다).
 */
import {
  RECEIPT_MIN,
  SELF_ISSUE_NO,
  cashGroups,
  groupState,
  payClass,
  type SaleGroup,
  type SaleMark,
  type TaxSaleRow,
} from "../../supabase/functions/_shared/taxReceipts.ts";

export * from "../../supabase/functions/_shared/taxReceipts.ts";

export type ReceiptKind = "cash_biz" | "cash_personal" | "cash_self" | "invoice";
export const RECEIPT_KIND_LABEL: Record<ReceiptKind, string> = {
  cash_biz: "사업자 (지출증빙)",
  cash_personal: "개인 (소득공제)",
  cash_self: "번호 모름 (자진발급)",
  invoice: "전자계산서 (면세)",
};

export interface TaxReceipt {
  id: string;
  kind: ReceiptKind;
  issued_on: string;
  amount: number;
  buyer_name: string;
  /** 사업자번호 10자리만 온전히 · 휴대폰은 뒤 4자리만 저장한다 */
  buyer_no: string;
  approval_no: string;
  memo: string;
  status: "issued" | "canceled";
  canceled_on: string | null;
  cancel_no: string;
  /** 이 영수증에 묶은 매출 합계 · 건수 */
  covered: number;
  covered_n: number;
}

export const digitsOf = (s: string) => s.replace(/\D/g, "");

/** 저장할 번호 — 사업자번호는 그대로, 휴대폰은 뒤 4자리만, 자진발급은 비움 */
export const buyerNoToSave = (kind: ReceiptKind, raw: string) =>
  kind === "cash_self" ? "" : kind === "cash_personal" ? digitsOf(raw).slice(-4) : digitsOf(raw).slice(0, 10);

export const fmtBizNo = (s: string) => {
  const d = digitsOf(s);
  return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}` : s;
};

/** 사업자등록번호 검사(끝자리) — 홈택스는 3번 틀리면 막으므로 넣기 전에 본다 */
export const validBizNo = (s: string): boolean => {
  const d = digitsOf(s);
  if (d.length !== 10) return false;
  const w = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  let t = 0;
  for (let i = 0; i < 9; i++) t += Number(d[i]) * w[i];
  t += Math.floor((Number(d[8]) * 5) / 10);
  return (10 - (t % 10)) % 10 === Number(d[9]);
};

export const receiptError = (p: { kind: ReceiptKind; amount: number; no: string; approval: string; day: string; today: string }): string | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.day)) return "발급한 날을 골라 주세요";
  if (p.day > p.today) return "아직 오지 않은 날이에요";
  if (!(p.amount > 0)) return "금액을 적어 주세요";
  const n = digitsOf(p.no);
  if ((p.kind === "cash_biz" || p.kind === "invoice") && !validBizNo(n)) return "사업자번호 10자리를 다시 확인해 주세요";
  if (p.kind === "cash_personal" && n.length < 4) return "휴대폰 번호를 적어 주세요 (뒤 4자리만 저장돼요)";
  if (!p.approval.trim()) return "승인번호를 적어 주세요";
  return null;
};

const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;
const md = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;

/** 끊은 뒤 받는 분께 보낼 글 */
export const receiptMessage = (r: Pick<TaxReceipt, "kind" | "issued_on" | "amount" | "approval_no" | "buyer_no">, branch: string) => {
  const what = r.kind === "invoice" ? "전자계산서(면세)" : r.kind === "cash_biz" ? "현금영수증(지출증빙용)" : "현금영수증";
  const no = r.kind === "cash_biz" || r.kind === "invoice" ? ` 사업자등록번호는 ${fmtBizNo(r.buyer_no)}입니다.` : "";
  return `안녕하세요, ${branch}입니다. ${won(r.amount)}에 대한 ${what}을 ${md(r.issued_on)}에 발행해 드렸습니다. 승인번호는 ${r.approval_no}입니다.${no} 확인 부탁드립니다. 감사합니다.`
    .replace("(면세)을", "(면세)를");
};

export interface TaxMonth {
  card: number;
  cash: number;
  mixed: number;
  app: number;
  etc: number;
  total: number;
  receipts: number;
  receiptsN: number;
  must: SaleGroup[];
  ask: SaleGroup[];
  mustSum: number;
}

/** 한 달 정리 — 매출 줄(환불 포함) + 표시 + 그 달에 끊은 영수증 */
export function summarizeTaxMonth(rows: readonly TaxSaleRow[], marks: ReadonlyMap<string, SaleMark>, receipts: readonly TaxReceipt[]): TaxMonth {
  const s: TaxMonth = { card: 0, cash: 0, mixed: 0, app: 0, etc: 0, total: 0, receipts: 0, receiptsN: 0, must: [], ask: [], mustSum: 0 };
  for (const r of rows) {
    s[payClass(r.method, r.src)] += r.amount;
    s.total += r.amount;
  }
  for (const r of receipts) {
    if (r.status !== "issued") continue;
    s.receipts += r.amount;
    s.receiptsN += 1;
  }
  for (const g of cashGroups(rows)) {
    const st = groupState(g, marks.get(g.key));
    if (st === "must") {
      s.must.push(g);
      s.mustSum += g.amount;
    } else if (st === "ask") s.ask.push(g);
  }
  return s;
}

/** 세무 담당자께 보낼 글 — 회원 이름은 넣지 않는다 */
export function accountantText(p: { branch: string; month: string; s: TaxMonth; receipts: readonly TaxReceipt[] }): string {
  const { s } = p;
  const [y, m] = p.month.split("-").map(Number);
  const L = [`[${p.branch}] ${y}년 ${m}월 매출 자료`, "", `매출 합계 ${won(s.total)} (환불 뺀 금액)`, `카드 ${won(s.card)}`, `앱 카드 결제 ${won(s.app)}`, `현금 · 계좌이체 ${won(s.cash)}`];
  if (s.mixed) L.push(`카드 + 현금 섞임 ${won(s.mixed)} (나눈 금액 확인 필요)`);
  if (s.etc) L.push(`그 밖 ${won(s.etc)}`);
  const ok = p.receipts.filter((r) => r.status === "issued");
  L.push("", `현금영수증 · 계산서 발급 ${s.receiptsN}건 ${won(s.receipts)}`);
  for (const r of ok) L.push(`- ${md(r.issued_on)} ${RECEIPT_KIND_LABEL[r.kind]} ${won(r.amount)} 승인 ${r.approval_no}`);
  for (const r of p.receipts.filter((x) => x.status === "canceled")) L.push(`- ${md(r.issued_on)} 발급분 취소 ${won(r.amount)} 승인 ${r.approval_no}`);
  if (s.must.length) L.push("", `아직 안 끊은 10만 원 이상 현금 매출 ${s.must.length}건 ${won(s.mustSum)}`);
  return L.join("\n");
}

export { RECEIPT_MIN, SELF_ISSUE_NO };

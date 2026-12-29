/**
 * 세금 · 영수증 › 신고 준비 — 1년 정리 셈 (2026-12-29 대표님 「다음 업그레이드 하자」 → 계획 「올려」 · 문서 docs/features/106-세금-영수증.md)
 *   매출(운영본부 매출 자료) · 비용(사업자 가계부) · 지난 현금 매출 표시 · 빠진 자료 · 세무 담당자께 보낼 엑셀 네 장.
 *   엑셀과 글에는 회원 이름을 넣지 않는다.
 */
import { summarizeMonth, type BizEntry } from "./bizLedger";
import { RECEIPT_KIND_LABEL, cashGroups, summarizeTaxMonth, type SaleGroup, type SaleMark, type TaxReceipt, type TaxSaleRow } from "./taxReceipts";

/** 지금 준비할 해 — 5월(종합소득세)까지는 지난해, 그 뒤는 올해 */
export const prepYear = (today: string): number => Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) <= 5 ? 1 : 0);

/** 그 해 달 목록 — 아직 오지 않은 달은 뺀다 */
export const yearMonths = (year: number, today: string): string[] =>
  Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`).filter((m) => m <= today.slice(0, 7));

export interface YearRaw {
  sales: Array<{ month: string; rows: TaxSaleRow[] }>;
  /** 가계부를 아직 잇지 않은 지점은 null */
  costs: Array<{ month: string; entries: BizEntry[] }> | null;
}

export interface YearSaleMonth {
  month: string;
  card: number;
  app: number;
  cash: number;
  /** 카드 + 현금 섞임 · 그 밖 */
  other: number;
  /** 환불(음수) — 위 금액에서 이미 뺀 것 */
  refund: number;
  total: number;
}

export interface YearCostCat {
  k: string;
  label: string;
  amount: number;
  by: Record<string, number>;
}

/** 지난 현금 매출 표시 — 서버 표시(skip)의 메모 글자로 남긴다 */
export const CASH_NOTE = { done: "끊었음", no: "안 끊었음", wait: "확인 중" } as const;
export type CashState = "receipt" | "done" | "no" | "wait" | "none" | "skip";
export const CASH_STATE_LABEL: Record<CashState, string> = {
  receipt: "승인번호 있음",
  done: CASH_NOTE.done,
  no: CASH_NOTE.no,
  wait: CASH_NOTE.wait,
  none: "아직 확인 안 함",
  skip: "안 끊어도 됨",
};

export function cashState(g: SaleGroup, m: SaleMark | undefined): CashState {
  if (!m || g.amount > m.amount) return "none";
  if (m.state === "receipt") return "receipt";
  return m.note === CASH_NOTE.done ? "done" : m.note === CASH_NOTE.no ? "no" : m.note === CASH_NOTE.wait ? "wait" : "skip";
}

export interface YearCash {
  g: SaleGroup;
  state: CashState;
  note: string;
}

export interface YearSummary {
  year: number;
  months: YearSaleMonth[];
  sum: YearSaleMonth;
  cats: YearCostCat[];
  costBy: Record<string, number>;
  cost: number;
  /** 가계부에 적힌 지원금 — 매출과 따로 */
  subsidy: number;
  hasBook: boolean;
  cash: YearCash[];
  missing: string[];
}

const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;
const mm = (m: string) => `${Number(m.slice(5, 7))}월`;
/** 달마다 나가는 게 보통인 항목 — 반 넘는 달에 있는데 비어 있으면 알린다 */
const REGULAR = ["bpay", "brent", "butil", "bclean"];

export function summarizeYear(year: number, raw: YearRaw, marks: ReadonlyMap<string, SaleMark>, receipts: readonly TaxReceipt[]): YearSummary {
  const months = raw.sales.map(({ month, rows }): YearSaleMonth => {
    const s = summarizeTaxMonth(rows, marks, []);
    return { month, card: s.card, app: s.app, cash: s.cash, other: s.mixed + s.etc, refund: rows.reduce((t, r) => t + Math.min(0, r.amount), 0), total: s.total };
  });
  const sum = months.reduce<YearSaleMonth>(
    (t, m) => ({ month: "", card: t.card + m.card, app: t.app + m.app, cash: t.cash + m.cash, other: t.other + m.other, refund: t.refund + m.refund, total: t.total + m.total }),
    { month: "", card: 0, app: 0, cash: 0, other: 0, refund: 0, total: 0 },
  );

  const cats = new Map<string, YearCostCat>();
  const costBy: Record<string, number> = {};
  let review = 0;
  let subsidy = 0;
  for (const { month, entries } of raw.costs ?? []) {
    const s = summarizeMonth(entries);
    costBy[month] = s.cost;
    review += s.review;
    for (const e of entries) if (e.kind === "in" && e.cat === "subsidy") subsidy += e.amount;
    for (const c of s.cats) {
      const x = cats.get(c.k) ?? { k: c.k, label: c.label, amount: 0, by: {} };
      x.amount += c.amount;
      x.by[month] = c.amount;
      cats.set(c.k, x);
    }
  }
  const catList = [...cats.values()].sort((a, b) => b.amount - a.amount);

  const cash = cashGroups(raw.sales.flatMap((m) => m.rows)).map((g): YearCash => {
    const m = marks.get(g.key);
    return { g, state: cashState(g, m), note: m?.note ?? "" };
  });

  const missing: string[] = [];
  const noSale = months.filter((m) => m.total === 0).map((m) => mm(m.month));
  if (noSale.length) missing.push(`${noSale.join(" · ")} 매출이 비어 있어요`);
  if (!raw.costs) missing.push("사업자 가계부가 이어져 있지 않아 비용을 넣지 못했어요");
  else {
    const filled = raw.costs.filter((c) => costBy[c.month] !== 0).map((c) => c.month);
    const empty = raw.costs.filter((c) => costBy[c.month] === 0).map((c) => mm(c.month));
    if (empty.length) missing.push(`${empty.join(" · ")} 비용이 비어 있어요`);
    for (const k of REGULAR) {
      const c = cats.get(k);
      if (!c) continue;
      const gone = filled.filter((m) => !c.by[m]);
      if (gone.length && gone.length < filled.length / 2) missing.push(`${gone.map(mm).join(" · ")} ${c.label}가 안 보여요`.replace("렌탈가", "렌탈이").replace("방역가", "방역이"));
    }
    if (review) missing.push(`가계부에 「확인 필요」 줄이 ${review}개 있어요`);
  }
  const open = cash.filter((c) => c.g.amount >= 100_000 && (c.state === "none" || c.state === "wait"));
  if (open.length) missing.push(`현금영수증을 끊었는지 확인할 매출이 ${open.length}건 있어요`);
  const late = cash.filter((c) => c.state === "no");
  if (late.length) missing.push(`안 끊은 현금 매출 ${late.length}건은 세무 담당자께 먼저 물어봐 주세요`);
  for (const r of receipts) {
    const left = r.covered - r.amount;
    if (r.status === "issued" && left > 0)
      missing.push(`${r.buyer_name || "영수증"} 매출 가운데 아직 안 받은 ${won(left)}을 ${year}년 매출에 넣을지 세무 담당자께 물어봐 주세요`);
  }
  return { year, months, sum, cats: catList, costBy, cost: catList.reduce((t, c) => t + c.amount, 0), subsidy, hasBook: !!raw.costs, cash, missing };
}

export type Cell = string | number;
export interface YearSheet {
  name: string;
  rows: Cell[][];
  widths: number[];
}

/** 엑셀 네 장 — 매출 · 비용 · 현금 매출과 영수증 · 확인할 것 */
export function yearSheets(branch: string, y: YearSummary, receipts: readonly TaxReceipt[], made: string): YearSheet[] {
  const line = (label: string, m: YearSaleMonth): Cell[] => [label, m.card, m.app, m.cash, m.other, m.total, m.refund];
  const cols = y.months.map((m) => m.month);
  const out: YearSheet[] = [
    {
      name: "매출",
      widths: [12, 15, 15, 15, 15, 16, 18],
      rows: [
        [`${branch} ${y.year}년 매출`],
        [`${made} 기준 · 금액은 환불을 뺀 것`],
        [],
        ["달", "카드", "앱 카드 결제", "현금 · 계좌이체", "섞임 · 그 밖", "합계", "뺀 환불(참고)"],
        ...y.months.map((m) => line(mm(m.month), m)),
        line("합계", y.sum),
      ],
    },
    {
      name: "비용",
      widths: [24, 16, ...cols.map(() => 13)],
      rows: y.hasBook
        ? [
            [`${branch} ${y.year}년 비용 (사업자 가계부)`],
            ["통장 · 카드 내역을 나눈 것이라 증빙(계산서 · 카드 전표)은 따로 맞춰야 함"],
            [],
            ["항목", "합계", ...cols.map(mm)],
            ...y.cats.map((c) => [c.label, c.amount, ...cols.map((m) => c.by[m] ?? 0)]),
            ["합계", y.cost, ...cols.map((m) => y.costBy[m] ?? 0)],
            ...(y.subsidy ? [[], ["지원금 받은 것(수입)", y.subsidy]] : []),
          ]
        : [["가계부가 이어져 있지 않음"]],
    },
    {
      name: "현금 매출 · 영수증",
      widths: [14, 16, 22, 44],
      rows: [
        ["현금 · 계좌이체로 받은 매출"],
        ["받은 날", "금액", "현금영수증", "내용"],
        ...y.cash.map((c) => [c.g.day, c.g.amount, CASH_STATE_LABEL[c.state], c.g.products[0] ?? ""]),
        [],
        ["앱 장부에 적힌 현금영수증 · 계산서"],
        ["발급한 날", "금액", "승인번호", "종류"],
        ...receipts.map((r) => [r.issued_on, r.amount, r.approval_no, `${RECEIPT_KIND_LABEL[r.kind]}${r.status === "canceled" ? " · 취소" : ""}`]),
      ],
    },
    { name: "확인할 것", widths: [80], rows: [["신고 전에 확인할 것"], ...(y.missing.length ? y.missing.map((m) => [m]) : [["없음"]])] },
  ];
  return out;
}

/** 세무 담당자께 보낼 짧은 글 */
export const yearText = (branch: string, y: YearSummary): string =>
  [
    `[${branch}] ${y.year}년 사업장현황신고 자료 보내드립니다.`,
    "",
    `매출 합계 ${won(y.sum.total)} (환불 뺀 금액)`,
    `카드 ${won(y.sum.card)} · 앱 카드 결제 ${won(y.sum.app)} · 현금/계좌이체 ${won(y.sum.cash)}`,
    ...(y.sum.other ? [`섞임 · 그 밖 ${won(y.sum.other)}`] : []),
    ...(y.hasBook ? [`비용 합계 ${won(y.cost)} (사업자 가계부 기준)`] : []),
    ...(y.missing.length ? ["", "확인이 필요한 점", ...y.missing.map((m) => `- ${m}`)] : []),
    "",
    "달별 금액은 엑셀 파일에 있습니다. 더 필요한 자료가 있으면 알려 주세요.",
  ].join("\n");

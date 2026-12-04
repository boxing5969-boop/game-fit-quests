/**
 * 153운영본부 「매출 · 순이익」 — 인건비 · 세금까지 뺀 순이익과 「매출 100원 중」 나눔 (2026-12-04 대표님
 *   「매출 순이익 탭에 인건비 세금 모두 합산해서 계산하자」 → 인건비 = 근무 탭 인건비(일한 달 기준) · 세금 = 사업주 4대보험 · 퇴직금 · 소득세,
 *   「총 매출 대비 인건비 몇 % 인지 임대료 몇 % 인지 등등 … 한눈에 볼 수 있게」)
 *
 *   인건비(그 달) = 근무 탭과 같은 값(기본급 + 주휴수당 + PT 수당 — 세전)
 *                 + 사업주 4대보험(회사 몫) + 퇴직금 적립(1/12)
 *     · 소득세 · 지방소득세 · 프리랜서 3.3% 는 급여에서 떼어 회사가 대신 내는 돈 — 세전 인건비 안에 이미 들어 있다(따로 더하면 두 번).
 *       화면에는 「그중 소득세」로 따로 보여 준다.
 *   비용(그 달) = 사업자 가계부 · 통장 내역 합계(ops_costs). 근무 탭 인건비를 넣는 달은 가계부의 '인건비'(bpay) 줄을 뺀다(두 번 빼지 않게).
 *
 *   순수 함수만 — src/lib/opsProfit.test.ts (지어낸 숫자만 · 저장소는 공개)
 */
import { PAY_RATES_2026, afterDurunuri, floor10, insuranceDeduction, type PayInsurance, type PayStatement } from "./opsPayroll";

/**
 * 사업주만 내는 몫 (2026년). 국민연금 · 건강보험 · 장기요양 · 고용보험 실업급여는 근로자와 같은 요율(PAY_RATES_2026).
 *   · 고용안정 · 직업능력개발 — 150인 미만 0.25%
 *   · 산재보험 — 업종 요율 '예상'(체육시설 업종 요율은 근로복지공단 고지서로 확인 · 바꾸면 여기 한 곳) + 출퇴근재해 0.06%
 *   · 임금채권부담금 0.06%
 */
export const EMPLOYER_RATES_2026 = {
  employmentExtra: 0.0025,
  accident: 0.009,
  commute: 0.0006,
  wageClaim: 0.0006,
} as const;

/** 산재 · 임금채권 합친 요율(%) — 화면 안내 글 */
export const ACCIDENT_PCT_LABEL = `${+((EMPLOYER_RATES_2026.accident + EMPLOYER_RATES_2026.commute) * 100).toFixed(2)}%`;

export interface EmployerInsurance {
  pension: number;
  health: number;
  ltc: number;
  employment: number;
  /** 산재 + 출퇴근재해 + 임금채권부담금 */
  accident: number;
  total: number;
}

const ZERO_INS: EmployerInsurance = { pension: 0, health: 0, ltc: 0, employment: 0, accident: 0, total: 0 };

/** 한 사람 한 달 사업주 4대보험(예상) — 업무위탁(프리랜서)은 없음 */
export function employerInsurance(st: PayStatement, ins: PayInsurance, month: string, startDate: string | null): EmployerInsurance {
  if (st.freelance || st.gross <= 0) return { ...ZERO_INS };
  const r = EMPLOYER_RATES_2026;
  // 국민연금 · 건강보험 · 장기요양은 근로자 몫과 같은 금액(입사한 달 규칙 · 두루누리도 같다)
  const durunuri = !!st.insurance.durunuri;
  const same = insuranceDeduction(st.gross, ins, month, startDate, durunuri);
  // 고용보험 — 실업급여 0.9%(두루누리면 20% 만) + 고용안정 · 직업능력개발 0.25%(두루누리 지원 없음)
  const unemp = floor10(st.gross * PAY_RATES_2026.employment);
  const employment = ins.employment ? (durunuri ? afterDurunuri(unemp) : unemp) + floor10(st.gross * r.employmentExtra) : 0;
  // 산재 · 임금채권부담금은 근로자라면 시간과 상관없이 모두
  const accident = floor10(st.gross * (r.accident + r.commute + r.wageClaim));
  const total = same.pension + same.health + same.ltc + employment + accident;
  return { pension: same.pension, health: same.health, ltc: same.ltc, employment, accident, total };
}

/** 퇴직금 적립(한 달) — 주 15시간 이상 근로자만 · 세전 급여의 1/12 (1년을 채워야 실제로 나간다 — '적립') */
export const severanceAccrual = (gross: number, weeklyMin: number, freelance: boolean): number =>
  !freelance && gross > 0 && weeklyMin >= 15 * 60 ? Math.round(gross / 12) : 0;

export interface LaborLine {
  id: string;
  name: string;
  /** 기본급 */
  basePay: number;
  holidayPay: number;
  /** PT 수당(3.3% 전) */
  ptPay: number;
  employer: EmployerInsurance;
  severance: number;
  /** 급여에서 떼어 회사가 대신 내는 세금 — 소득세 · 지방소득세 · 3.3% (세전 안에 들어 있음) */
  withheldTax: number;
}

export interface LaborCost {
  basePay: number;
  holidayPay: number;
  ptPay: number;
  /** 세전 급여 합계 = 기본급 + 주휴 + PT */
  wages: number;
  employer: EmployerInsurance;
  severance: number;
  withheldTax: number;
  /** 회사가 쓰는 인건비 전부 = 세전 + 사업주 4대보험 + 퇴직금 적립 */
  total: number;
  /** 급여가 있는 사람 수 */
  people: number;
}

export function laborCostOf(lines: LaborLine[]): LaborCost {
  const sum = (f: (l: LaborLine) => number) => lines.reduce((s, l) => s + f(l), 0);
  const employer: EmployerInsurance = {
    pension: sum((l) => l.employer.pension),
    health: sum((l) => l.employer.health),
    ltc: sum((l) => l.employer.ltc),
    employment: sum((l) => l.employer.employment),
    accident: sum((l) => l.employer.accident),
    total: sum((l) => l.employer.total),
  };
  const basePay = sum((l) => l.basePay);
  const holidayPay = sum((l) => l.holidayPay);
  const ptPay = sum((l) => l.ptPay);
  const wages = basePay + holidayPay + ptPay;
  const severance = sum((l) => l.severance);
  return {
    basePay,
    holidayPay,
    ptPay,
    wages,
    employer,
    severance,
    withheldTax: sum((l) => l.withheldTax),
    total: wages + employer.total + severance,
    people: lines.filter((l) => l.basePay + l.holidayPay + l.ptPay > 0).length,
  };
}

/** PT 3.3% (소득세 3% + 지방소득세 0.3%, 10원 미만 버림) */
export const pt33 = (gross: number) => {
  const income = floor10(gross * 0.03);
  return income + floor10(income * 0.1);
};

// ── 매출 100원 중 ─────────────────────────────────────────

export const LABOR_KEY = "labor";
/**
 * 가계부에서 인건비 · 4대보험으로 적은 줄 — 근무 탭 인건비(세전 + 사업주 4대보험)를 넣는 달엔 뺀다(두 번 빼지 않게).
 *   'bsend'(인건비 · 시설 개인 송금)는 시설 돈이 섞여 있어 그대로 둔다.
 */
export const LEDGER_LABOR_KEYS: readonly string[] = ["bpay", "bins"];

export interface ProfitSlice {
  k: string;
  label: string;
  amount: number;
  /** 매출 대비 % (매출이 0 이하면 null) */
  pct: number | null;
}

export interface ProfitView {
  sales: number;
  slices: ProfitSlice[];
  costTotal: number;
  profit: number;
  profitPct: number | null;
  /** 근무 탭 인건비로 바꾸느라 뺀 가계부 인건비 · 4대보험 금액 */
  ledgerPayReplaced: number;
}

const pctOf = (n: number, sales: number) => (sales > 0 ? Math.round((n / sales) * 1000) / 10 : null);

/**
 * 한 달 순이익 나눔 — 큰 것부터. labor 가 있으면 '인건비' 한 칸(세전 + 사업주 4대보험 + 퇴직금)으로 넣고 가계부 인건비 · 4대보험 줄은 뺀다.
 *   labor 가 없으면(근무 자료가 없는 달) 가계부 줄 그대로.
 */
export function profitView(opts: {
  sales: number;
  rows: Array<{ k: string; label: string; amount: number }>;
  labor: LaborCost | null;
}): ProfitView {
  const { sales, labor } = opts;
  let ledgerPayReplaced = 0;
  const merged = new Map<string, { k: string; label: string; amount: number }>();
  for (const r of opts.rows) {
    if (!r.amount) continue;
    if (labor && LEDGER_LABOR_KEYS.includes(r.k)) {
      ledgerPayReplaced += r.amount;
      continue;
    }
    const prev = merged.get(r.k);
    if (prev) prev.amount += r.amount;
    else merged.set(r.k, { ...r });
  }
  if (labor && labor.total > 0) merged.set(LABOR_KEY, { k: LABOR_KEY, label: "인건비", amount: labor.total });
  const slices = [...merged.values()]
    .sort((a, b) => b.amount - a.amount)
    .map((s) => ({ ...s, pct: pctOf(s.amount, sales) }));
  const costTotal = slices.reduce((t, s) => t + s.amount, 0);
  const profit = sales - costTotal;
  return { sales, slices, costTotal, profit, profitPct: pctOf(profit, sales), ledgerPayReplaced };
}

export interface ProfitBarSeg {
  k: string;
  label: string;
  /** 막대 안 너비 % */
  width: number;
}

/**
 * 「매출 100원 중」 막대 — 비용 칸들 + 남는 돈(순이익). 비용이 매출보다 크면 비용 합계를 100으로 놓고 적자 표시.
 *   막대에서 1.5% 보다 작은 칸은 '그 밖' 하나로 묶는다(목록에는 그대로).
 */
export function profitBar(v: ProfitView, minWidth = 1.5): { segs: ProfitBarSeg[]; profitWidth: number; loss: boolean } {
  const base = Math.max(v.sales, v.costTotal, 1);
  const segs: ProfitBarSeg[] = [];
  let rest = 0;
  for (const s of v.slices) {
    const w = (Math.max(0, s.amount) / base) * 100;
    if (w < minWidth) rest += w;
    else segs.push({ k: s.k, label: s.label, width: w });
  }
  if (rest > 0) segs.push({ k: "rest", label: "그 밖", width: rest });
  const loss = v.profit < 0;
  return { segs, profitWidth: loss ? 0 : (v.profit / base) * 100, loss };
}

/** 칸 색 — 같은 항목은 어느 달이든 같은 색 (막대 · 목록 점) */
export const SLICE_COLOR: Record<string, string> = {
  labor: "bg-sky-500",
  brent: "bg-amber-400",
  bad: "bg-violet-500",
  bsend: "bg-indigo-300",
  butil: "bg-teal-400",
  bclean: "bg-cyan-300",
  bsupply: "bg-orange-400",
  bfee: "bg-slate-500",
  house: "bg-stone-400",
  insure: "bg-pink-400",
  tax: "bg-rose-400",
  bins: "bg-lime-500",
  phone: "bg-fuchsia-400",
  rest: "bg-slate-300",
};
export const sliceColor = (k: string) => SLICE_COLOR[k] ?? "bg-slate-300";
export const PROFIT_COLOR = "bg-emerald-500";

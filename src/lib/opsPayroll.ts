/**
 * 153운영본부 · 근무 — 급여 명세 (2026-12-04 대표님 「주휴수당이랑 4대보험 공제 … 근로자도 정확히 알 수 있도록」 · 「추천대로」)
 *
 *   세전 = 기본급(인정 시간 × 시급 · 월급) + 주휴수당
 *   공제 = 4대보험(근로자 몫) + 소득세 · 지방소득세  →  실수령
 *
 *   · 주휴수당: 주휴일(서명한 근로계약서의 요일 · 없으면 일요일)이 그 달에 있는 주마다.
 *     그 주 = 주휴일 앞 6일. 주 소정근로시간(시간표) 15시간 이상 + 그 주 결근(출근 기록 없는 날) 없음 →
 *     (주 소정 ÷ 40, 8시간까지) × 시급. 월급제는 월급에 주휴가 들어 있어 따로 안 셈.
 *   · 4대보험(2026년): 국민연금 4.75% · 건강보험 3.595% · 장기요양 = 건강보험료 × 13.14% · 고용보험 0.9% (10원 미만 버림).
 *     입사한 달은 1일 입사가 아니면 국민연금 · 건강보험 · 장기요양을 떼지 않는다(다음 달부터 · 고용보험은 뗀다).
 *     실제 국민연금 · 건강보험은 입사 때 신고한 월 보수로 고지된다 — 그래서 '예상'.
 *   · 소득세: 국세청 근로소득 간이세액표 계산식(부양가족 = 본인 포함 기본 1명)으로 '예상' →
 *     회계매니저 · 대표님이 확정한 달은 확정 금액(ops_pay_confirm)이 이긴다.
 *   · 업무위탁(프리랜서 · PT 위탁): 3.3%(소득세 3% + 지방소득세 0.3%).
 *   · 두루누리(2026-12-04 대표님 「두루누리 체크 버튼 · 체크하면 적용 · 안 하면 적용 안 함」): 체크한 근무자는 그 달부터 36개월
 *     국민연금 · 고용보험(실업급여) 근로자 몫 · 사업주 몫의 80% 를 나라가 낸다 → 공제는 20% 만. 건강보험 · 장기요양은 그대로.
 *
 *   순수 함수만 — src/lib/opsPayroll.test.ts
 */
import { daysFromRules, defaultInsurance, defaultWeeklyHoliday, weeklyHolidayMin, weeklyWorkMin } from "./opsContract";
import type { OpsDay, OpsMonthSummary, OpsRule, OpsStaff } from "./opsWork";

export const PAY_RATES_2026 = {
  pension: 0.0475,
  health: 0.03595,
  ltcOfHealth: 0.1314,
  employment: 0.009,
  /** 국민연금 기준소득월액 하한 · 상한 (2025-07 ~ 2026-06) */
  pensionMin: 400_000,
  pensionMax: 6_370_000,
  /** 두루누리 — 국민연금 · 고용보험(실업급여) 지원 몫 · 지원 기간(개월) */
  durunuriRate: 0.8,
  durunuriMonths: 36,
} as const;

/** 두루누리가 그 달에 적용되나 — 체크한 달(from)부터 36개월 */
export function durunuriActive(month: string, from: string | null | undefined): boolean {
  if (!from) return false;
  const ym = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
  const d = ym(month) - ym(from);
  return d >= 0 && d < PAY_RATES_2026.durunuriMonths;
}

/** 두루누리 지원 끝나는 달 "YYYY-MM" (36개월째) */
export function durunuriEnd(from: string): string {
  const t = Number(from.slice(0, 4)) * 12 + Number(from.slice(5, 7)) - 1 + PAY_RATES_2026.durunuriMonths - 1;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}

/** 두루누리 뒤 내는 금액 — 원래 보험료에서 지원 80%(10원 미만 버림)를 뺀다 */
export const afterDurunuri = (premium: number) => premium - floor10(premium * PAY_RATES_2026.durunuriRate);

export interface PayInsurance {
  employment: boolean;
  pension: boolean;
  health: boolean;
}

/** 10원 미만 버림 */
export const floor10 = (n: number) => Math.max(0, Math.floor(n / 10) * 10);

const addDays = (iso: string, d: number) => {
  const t = new Date(`${iso}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + d);
  return t.toISOString().slice(0, 10);
};
const weekdayOfIso = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
const monthDays = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month.slice(0, 7)}-${String(i + 1).padStart(2, "0")}`);
};

export type HolidayWeekState = "paid" | "absent" | "short" | "notyet" | "before_start" | "after_end";

export interface HolidayWeek {
  /** 주휴일 (그 주의 마지막 날) */
  holiday: string;
  from: string;
  to: string;
  /** 그 주 소정근로시간(분) — 시간표 */
  scheduledMin: number;
  state: HolidayWeekState;
  /** 결근한 날 (state = absent) */
  absentDays: string[];
  pay: number;
}

/**
 * 그 달의 주휴수당 — 주휴일이 그 달에 있는 주마다 한 줄.
 *   weeklyScheduledMinAt(date) = 그 주에 쓰는 시간표의 한 주 시간(분).
 *   days = computeStaffMonth 의 그 달 날짜(앞 달 날짜는 없어서 결근 판단에서 빠진다).
 */
export function holidayWeeks(opts: {
  month: string;
  today: string;
  holidayWeekday: number;
  hourly: number;
  startDate: string | null;
  endDate: string | null;
  days: Pick<OpsDay, "date" | "status" | "scheduledMin">[];
  weeklyScheduledMinAt: (date: string) => number;
}): HolidayWeek[] {
  const byDate = new Map(opts.days.map((d) => [d.date, d]));
  const out: HolidayWeek[] = [];
  for (const h of monthDays(opts.month)) {
    if (weekdayOfIso(h) !== opts.holidayWeekday) continue;
    const from = addDays(h, -6);
    const to = addDays(h, -1);
    const scheduledMin = opts.weeklyScheduledMinAt(from);
    const absentDays = [];
    for (let i = 0; i < 6; i++) {
      const d = byDate.get(addDays(from, i));
      if (d && d.status === "missing" && d.scheduledMin > 0) absentDays.push(d.date);
    }
    let state: HolidayWeekState;
    if (opts.startDate && opts.startDate > from) state = "before_start";
    else if (opts.endDate && opts.endDate < h) state = "after_end";
    else if (scheduledMin < 15 * 60) state = "short";
    else if (h > opts.today) state = "notyet";
    else if (absentDays.length > 0) state = "absent";
    else state = "paid";
    const amount = Math.round((weeklyHolidayMin(scheduledMin) / 60) * opts.hourly);
    out.push({ holiday: h, from, to, scheduledMin, state, absentDays, pay: state === "paid" || state === "notyet" ? amount : 0 });
  }
  return out;
}

/** 이번 달 주휴수당 합계 — 이미 지난 주(paid)만 · 아직 안 온 주(notyet)는 따로 */
export const holidayPayTotal = (weeks: HolidayWeek[]) => ({
  earned: weeks.filter((w) => w.state === "paid").reduce((s, w) => s + w.pay, 0),
  upcoming: weeks.filter((w) => w.state === "notyet").reduce((s, w) => s + w.pay, 0),
});

export interface InsuranceDeduction {
  pension: number;
  health: number;
  ltc: number;
  employment: number;
  total: number;
  /** 입사한 달이라 국민연금 · 건강보험을 안 뗌 */
  firstMonthSkip: boolean;
  /** 두루누리 적용 — 국민연금 · 고용보험은 20% 만 */
  durunuri: boolean;
  /** 두루누리로 덜 낸 금액(이 몫) */
  durunuriSaved: number;
}

export function insuranceDeduction(gross: number, ins: PayInsurance, month: string, startDate: string | null, durunuri = false): InsuranceDeduction {
  const firstMonthSkip = !!startDate && startDate.slice(0, 7) === month.slice(0, 7) && startDate.slice(8, 10) !== "01";
  const r = PAY_RATES_2026;
  const pBase = Math.min(r.pensionMax, Math.max(r.pensionMin, Math.floor(gross / 1000) * 1000));
  const pension0 = ins.pension && !firstMonthSkip && gross > 0 ? floor10(pBase * r.pension) : 0;
  const health = ins.health && !firstMonthSkip && gross > 0 ? floor10(gross * r.health) : 0;
  const ltc = health > 0 ? floor10(health * r.ltcOfHealth) : 0;
  const employment0 = ins.employment && gross > 0 ? floor10(gross * r.employment) : 0;
  const pension = durunuri ? afterDurunuri(pension0) : pension0;
  const employment = durunuri ? afterDurunuri(employment0) : employment0;
  return {
    pension,
    health,
    ltc,
    employment,
    total: pension + health + ltc + employment,
    firstMonthSkip,
    durunuri,
    durunuriSaved: pension0 - pension + (employment0 - employment),
  };
}

/** 근로소득공제 (소득세법 47조) */
const earnedIncomeDeduction = (g: number) => {
  if (g <= 5_000_000) return g * 0.7;
  if (g <= 15_000_000) return 3_500_000 + (g - 5_000_000) * 0.4;
  if (g <= 45_000_000) return 7_500_000 + (g - 15_000_000) * 0.15;
  if (g <= 100_000_000) return 12_000_000 + (g - 45_000_000) * 0.05;
  return Math.min(20_000_000, 14_750_000 + (g - 100_000_000) * 0.02);
};
/** 간이세액표 특별소득공제 등 (시행령 별표2 — 공제대상가족 1명 · 2명 · 3명 이상) */
const specialDeduction = (g: number, fam: number) => {
  if (fam >= 3) {
    // 3명 이상 — 500만 + 총급여 7% 구간부터 (근사 · 확정 금액이 이긴다)
    if (g <= 30_000_000) return 5_000_000 + g * 0.07;
    if (g <= 45_000_000) return 5_000_000 + g * 0.07 - (g - 30_000_000) * 0.05;
    if (g <= 70_000_000) return 5_000_000 + g * 0.05;
    if (g <= 120_000_000) return 5_000_000 + g * 0.03;
    return 5_000_000;
  }
  const base = fam === 2 ? 3_600_000 : 3_100_000;
  if (g <= 30_000_000) return base + g * 0.04;
  if (g <= 45_000_000) return base + g * 0.04 - (g - 30_000_000) * 0.05;
  if (g <= 70_000_000) return base + g * 0.015;
  if (g <= 120_000_000) return base + g * 0.005;
  return base;
};
/** 종합소득 기본세율 */
const baseTax = (t: number) => {
  const brackets: Array<[number, number, number]> = [
    [14_000_000, 0.06, 0],
    [50_000_000, 0.15, 1_260_000],
    [88_000_000, 0.24, 5_760_000],
    [150_000_000, 0.35, 15_440_000],
    [300_000_000, 0.38, 19_940_000],
    [500_000_000, 0.4, 25_940_000],
    [1_000_000_000, 0.42, 35_940_000],
    [Infinity, 0.45, 65_940_000],
  ];
  for (const [cap, rate, minus] of brackets) if (t <= cap) return Math.max(0, t * rate - minus);
  return 0;
};
/** 근로소득세액공제 + 한도 */
const earnedTaxCredit = (tax: number, g: number) => {
  const credit = tax <= 1_300_000 ? tax * 0.55 : 715_000 + (tax - 1_300_000) * 0.3;
  const cap =
    g <= 33_000_000
      ? 740_000
      : g <= 70_000_000
        ? Math.max(660_000, 740_000 - (g - 33_000_000) * 0.008)
        : g <= 120_000_000
          ? Math.max(500_000, 660_000 - (g - 70_000_000) * 0.5)
          : Math.max(200_000, 500_000 - (g - 120_000_000) * 0.5);
  return Math.min(credit, cap);
};

/** 근로소득 간이세액표 계산식으로 한 달 소득세(예상) · 지방소득세 — 부양가족(본인 포함) 기본 1명 */
export function estimateIncomeTax(monthlyTaxable: number, dependents = 1): { income: number; local: number } {
  if (monthlyTaxable <= 0) return { income: 0, local: 0 };
  const g = monthlyTaxable * 12;
  const fam = Math.max(1, Math.round(dependents));
  const earned = g - earnedIncomeDeduction(g);
  const pension = Math.min(PAY_RATES_2026.pensionMax, Math.max(PAY_RATES_2026.pensionMin, monthlyTaxable)) * PAY_RATES_2026.pension * 12;
  const taxBase = Math.max(0, earned - 1_500_000 * fam - pension - specialDeduction(g, fam));
  const calc = baseTax(taxBase);
  const annual = Math.max(0, calc - earnedTaxCredit(calc, g));
  // 1,000원 미만은 떼지 않는다(소액부징수)
  const raw = floor10(annual / 12);
  const income = raw < 1000 ? 0 : raw;
  return { income, local: floor10(income * 0.1) };
}

export interface PayStatement {
  basePay: number;
  holidayPay: number;
  holidayUpcoming: number;
  gross: number;
  insurance: InsuranceDeduction;
  incomeTax: number;
  localTax: number;
  /** 소득세가 회계매니저 · 대표님이 확정한 금액인가 */
  taxConfirmed: boolean;
  dependents: number;
  deductTotal: number;
  net: number;
  freelance: boolean;
}

export interface PayConfirm {
  staff_id: string;
  month: string;
  income_tax: number;
  local_tax: number;
  dependents: number;
  note: string | null;
  confirmed_at: string;
  confirmed_by_name?: string | null;
}

/** 한 사람 한 달 명세 */
export function buildPayStatement(opts: {
  basePay: number;
  holidayPay: number;
  holidayUpcoming?: number;
  freelance: boolean;
  insurance: PayInsurance;
  month: string;
  startDate: string | null;
  confirm?: PayConfirm | null;
  /** 두루누리 적용(그 달) — 국민연금 · 고용보험 20% 만 */
  durunuri?: boolean;
}): PayStatement {
  const gross = Math.max(0, Math.round(opts.basePay + opts.holidayPay));
  const dependents = opts.confirm?.dependents ?? 1;
  if (opts.freelance) {
    const income = floor10(gross * 0.03);
    const local = floor10(income * 0.1);
    const none = { pension: 0, health: 0, ltc: 0, employment: 0, total: 0, firstMonthSkip: false, durunuri: false, durunuriSaved: 0 };
    return {
      basePay: opts.basePay,
      holidayPay: opts.holidayPay,
      holidayUpcoming: opts.holidayUpcoming ?? 0,
      gross,
      insurance: none,
      incomeTax: income,
      localTax: local,
      taxConfirmed: false,
      dependents,
      deductTotal: income + local,
      net: gross - income - local,
      freelance: true,
    };
  }
  const insurance = insuranceDeduction(gross, opts.insurance, opts.month, opts.startDate, !!opts.durunuri);
  const est = estimateIncomeTax(gross, dependents);
  const incomeTax = opts.confirm ? opts.confirm.income_tax : est.income;
  const localTax = opts.confirm ? opts.confirm.local_tax : est.local;
  const deductTotal = insurance.total + incomeTax + localTax;
  return {
    basePay: opts.basePay,
    holidayPay: opts.holidayPay,
    holidayUpcoming: opts.holidayUpcoming ?? 0,
    gross,
    insurance,
    incomeTax,
    localTax,
    taxConfirmed: !!opts.confirm,
    dependents,
    deductTotal,
    net: gross - deductTotal,
    freelance: false,
  };
}

export interface StaffPayTerms {
  weekly_holiday: number | null;
  insurance: PayInsurance | null;
}

export interface StaffPay {
  /** 계약서 조건으로 셈했나(아니면 시간표 기준 기본값) */
  fromContract: boolean;
  holidayWeekday: number | null;
  insurance: PayInsurance;
  weeks: HolidayWeek[];
  statement: PayStatement;
  /** 두루누리를 체크한 달(YYYY-MM-01) — 없으면 null */
  durunuriFrom: string | null;
}

/** 근무자 한 사람 · 한 달 — 화면(근무자 카드 · 코치님 「이번 달」 · 인건비 합계)이 함께 쓴다. 금액을 볼 수 없으면 null */
export function staffPay(opts: {
  staff: OpsStaff;
  rules: OpsRule[];
  summary: Pick<OpsMonthSummary, "days" | "basePay">;
  month: string;
  today: string;
  terms?: StaffPayTerms | null;
  confirm?: PayConfirm | null;
  /** 두루누리를 체크한 달(YYYY-MM-01) — 그 달부터 36개월 적용 */
  durunuriFrom?: string | null;
}): StaffPay | null {
  const { staff, rules, summary, month, today } = opts;
  if (summary.basePay == null || staff.kind === "volunteer" || staff.pay_type === "none") return null;
  const ref = today.slice(0, 7) === month.slice(0, 7) ? today : month;
  const days = daysFromRules(staff.id, rules, ref);
  const fromContract = !!opts.terms;
  const holidayWeekday = opts.terms ? (opts.terms.weekly_holiday ?? null) : defaultWeeklyHoliday(days);
  const ins0 = opts.terms?.insurance ?? defaultInsurance(days);
  const insurance: PayInsurance = { employment: !!ins0.employment, pension: !!ins0.pension, health: !!ins0.health };
  const freelance = staff.kind === "freelancer";
  const hourly = staff.pay_type === "hourly" && staff.hourly_wage != null && !freelance;
  const weeks =
    hourly && holidayWeekday != null
      ? holidayWeeks({
          month,
          today,
          holidayWeekday,
          hourly: staff.hourly_wage ?? 0,
          startDate: staff.start_date,
          endDate: staff.end_date,
          days: summary.days,
          weeklyScheduledMinAt: (date) => weeklyWorkMin(daysFromRules(staff.id, rules, date)),
        })
      : [];
  const hp = holidayPayTotal(weeks);
  const statement = buildPayStatement({
    basePay: summary.basePay,
    holidayPay: hp.earned,
    holidayUpcoming: hp.upcoming,
    freelance,
    insurance,
    month,
    startDate: staff.start_date,
    confirm: opts.confirm ?? null,
    durunuri: !freelance && durunuriActive(month, opts.durunuriFrom),
  });
  return { fromContract, holidayWeekday, insurance, weeks, statement, durunuriFrom: opts.durunuriFrom ?? null };
}

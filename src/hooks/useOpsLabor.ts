/**
 * 153운영본부 — 그 달 근무 · PT 수당 · 급여 명세를 한 곳에서 (근무 탭 · 매출 탭 순이익이 같은 값을 쓴다)
 *   2026-12-04 대표님 「매출 순이익 탭에 인건비 세금 모두 합산해서 계산하자」 — 근무 탭에서 꺼내 옮김(계산은 그대로).
 *
 *   · useOpsStaffMonths — 근무자마다 그 달 인정 시간 · 기본급(computeStaffMonth)
 *   · useOpsPtPay       — PT 위탁 코치 수당(전환 달부터 「기록 + 차감」 · 마감 승인본, 그 앞 달은 차감 기록 기준)
 *   · buildPayMap       — 급여 명세(주휴수당 · 4대보험 · 소득세)
 *   · useOpsLaborCost   — 위 셋으로 그 달 회사 인건비(세전 + 사업주 4대보험 + 퇴직금 적립) — lib/opsProfit
 */
import { useMemo } from "react";

import { computeStaffMonth, type OpsMonthSummary, type OpsStaff } from "@/lib/opsWork";
import { staffPay, type StaffPay } from "@/lib/opsPayroll";
import { computePtMonth, withPtLabels, type OpsPtSummary } from "@/lib/opsPt";
import { ptPayBasis, ptPayMonth, ptPayMonthCovered } from "@/lib/opsPtPay";
import { matchPtRecord } from "@/lib/opsPtRecord";
import { employerInsurance, laborCostOf, pt33, severanceAccrual, type LaborCost, type LaborLine } from "@/lib/opsProfit";
import { useOpsMonth, useOpsPtMonth, type OpsMonthData } from "@/services/opsService";
import { useOpsPtRecord } from "@/services/opsPtRecordService";
import { useOpsPaySheet, type OpsPaySheet } from "@/services/opsPayService";
import { usePtCloseBook } from "@/components/ops/OpsPtClose";

/** 근무자마다 급여 명세(주휴수당 · 공제 · 실수령) — 2026-12-04 · src/lib/opsPayroll.ts */
export const buildPayMap = (data: OpsMonthData, months: Map<string, OpsMonthSummary>, sheet: OpsPaySheet | undefined) => {
  const m = new Map<string, StaffPay>();
  for (const st of data.staff) {
    const summary = months.get(st.id);
    if (!summary) continue;
    const terms = sheet?.terms.find((t) => t.staff_id === st.id) ?? null;
    const confirm = sheet?.confirms.find((c) => c.staff_id === st.id) ?? null;
    const durunuriFrom = sheet?.durunuri?.find((d) => d.staff_id === st.id)?.from_month ?? null;
    const p = staffPay({ staff: st, rules: data.rules, summary, month: data.month, today: data.today, terms, confirm, durunuriFrom });
    if (p) m.set(st.id, p);
  }
  return m;
};

/** 대타 이름을 찾으려면 동료도 넣는다(코치님 화면에는 내 카드만 온다) */
export const buildStaffById = (data: OpsMonthData) => {
  const m = new Map<string, OpsStaff>();
  for (const c of data.colleagues)
    m.set(c.id, {
      id: c.id,
      user_id: null,
      name: c.name,
      kind: "parttime",
      pay_type: "hourly",
      hourly_wage: null,
      monthly_salary: null,
      pt_freelancer: false,
      checkin_required: true,
      start_date: null,
      end_date: null,
      active: true,
    });
  for (const s of data.staff) m.set(s.id, s);
  return m;
};

const EMPTY_MONTHS = new Map<string, OpsMonthSummary>();
const NO_EMPLOYER = { pension: 0, health: 0, ltc: 0, employment: 0, accident: 0, total: 0 };

/** 근무자마다 그 달 요약 — data 가 없으면 빈 지도 */
export function useOpsStaffMonths(data: OpsMonthData | undefined) {
  const byId = useMemo(() => (data ? buildStaffById(data) : new Map<string, OpsStaff>()), [data]);
  const ctx = useMemo(
    () =>
      data
        ? { rules: data.rules, entries: data.entries, checkins: data.checkins, staffById: byId, today: data.today, nowHm: data.now_hm }
        : null,
    [data, byId],
  );
  const months = useMemo(() => {
    if (!data || !ctx) return EMPTY_MONTHS;
    const m = new Map<string, OpsMonthSummary>();
    for (const s of data.staff) m.set(s.id, computeStaffMonth(s, data.month, ctx));
    return m;
  }, [data, ctx]);
  return { byId, ctx, months };
}

/**
 * PT 위탁 코치 수당 — 근무 탭과 매출 탭이 같은 길로 셈한다.
 *   전환 달부터는 「기록 + 차감」이 그 달 수당(마감 승인본이 있으면 그것), 그 앞 달은 차감 기록 기준(computePtMonth).
 */
export function useOpsPtPay(data: OpsMonthData | undefined, opts: { canPay: boolean; ptDemo?: boolean; enabled?: boolean }) {
  const ptDemo = !!opts.ptDemo;
  const on = opts.enabled !== false && !!data;
  const branch = data?.branch ?? null;
  const month = data?.month ?? "";
  const staff = data?.staff;
  const ptCoaches = useMemo(() => (staff ?? []).filter((s) => s.pt_freelancer), [staff]);
  const ptCoachesOn = useMemo(() => ptCoaches.filter((c) => c.active), [ptCoaches]);
  const ptQ = useOpsPtMonth(branch, month, on && ptCoaches.length > 0);
  // PT 기록(2026-11-11) — 켠 지점만: 코치별 확인 필요(사유 없는 차감 · 차감 대기 · 기록 없는 입장 · 늦은 기록)
  const ptRecQ = useOpsPtRecord(branch, { enabled: on && ptCoaches.length > 0, demo: ptDemo, demoManage: true });
  // 회원 이름은 PT 이름표로(2026-11-26 대표님 「이름이 이상하게 나와」 — 앱 이름이 기호 · 자음인 회원) · 화면 글자만, 계산 그대로
  const pt = useMemo(() => withPtLabels(ptQ.data, ptRecQ.data?.members), [ptQ.data, ptRecQ.data]);
  const ptPay = !!pt && (pt.pay ?? pt.manage) && opts.canPay;
  const ptByCoach = useMemo(() => {
    const m = new Map<string, OpsPtSummary>();
    if (!pt) return m;
    for (const c of ptCoaches) m.set(c.id, computePtMonth(pt.events, pt.members, ptPay ? pt.rates : null, c.id));
    return m;
  }, [pt, ptCoaches, ptPay]);
  const ptRec = useMemo(() => (ptRecQ.data?.on ? matchPtRecord(ptRecQ.data) : null), [ptRecQ.data]);
  // PT 수당 2단계(2026-11-16) — 전환 달부터는 「기록 + 차감」이 그 달 수당이다. 그 앞 달은 차감 기록 기준 그대로(미리 보기만)
  const ptRecordBasis = !ptDemo && !!ptRec && ptPayBasis(month, ptRec.startedOn) === "record";
  //   넉 달이 지난 달은 받은 자료에 그 달 기록이 일부만 있다 — 셈하지 않고 PT 수당 줄을 비운다(닫은 달은 2-2 월 마감 기록에서)
  const ptRecordCovered = ptRecordBasis && !!ptRecQ.data && ptPayMonthCovered(month, ptRecQ.data);
  // PT 월 마감(2026-11-16 2-2) — 서버에 마감 함수가 있을 때만. 잠긴 달은 승인본, 열린 달은 지금 줄(이미 지급한 수업은 빼고 보정 · 정산을 더한다)
  const ptCloseCtx = usePtCloseBook(branch, ptPay && pt ? pt.rates : null, { enabled: on && ptCoaches.length > 0 && !ptDemo, manage: true });
  const ptRowByCoach = useMemo(() => {
    const m = new Map<string, { uses: number; gross: number | null; hold: number }>();
    if (!ptRecordBasis || !ptRec || !ptRecQ.data) return m;
    for (const c of ptCoaches) {
      const st = ptCloseCtx?.book.statement(c.id, month, pt?.events) ?? null;
      if (st) m.set(c.id, { uses: st.uses, gross: st.gross, hold: st.hold });
      else if (ptRecordCovered) {
        const p = ptPayMonth(ptRec, ptRecQ.data.events ?? [], ptPay && pt ? pt.rates : null, month, c.id, pt?.events);
        m.set(c.id, { uses: p.paidUses, gross: p.gross, hold: p.hold.total });
      }
    }
    return m;
  }, [ptRecordBasis, ptRecordCovered, ptRec, ptRecQ.data, pt, ptCoaches, month, ptPay, ptCloseCtx]);
  /** 코치 한 사람의 그 달 PT 수당(3.3% 전) */
  const ptGrossOf = (coachId: string) =>
    (ptRecordBasis ? ptRowByCoach.get(coachId)?.gross : ptByCoach.get(coachId)?.gross) ?? 0;
  const ptGross = ptRecordBasis
    ? [...ptRowByCoach.values()].reduce((s, x) => s + (x.gross ?? 0), 0)
    : [...ptByCoach.values()].reduce((s, x) => s + (x.gross ?? 0), 0);
  const ptLoading = ptCoaches.length > 0 && (ptQ.isLoading || ptRecQ.isLoading);
  return {
    ptCoaches,
    ptCoachesOn,
    ptQ,
    ptRecQ,
    pt,
    ptPay,
    ptByCoach,
    ptRec,
    ptRecordBasis,
    ptRecordCovered,
    ptCloseCtx,
    ptRowByCoach,
    ptGross,
    ptGrossOf,
    ptLoading,
  };
}

/** 그 달 급여가 있는 근무자 — 근무 안 함(active=false)이어도 그 달에 일했으면 넣는다(그만둔 달 인건비가 빠지지 않게) */
export const paidStaffOf = (staff: OpsStaff[], months: Map<string, OpsMonthSummary>, ptGrossOf: (id: string) => number) =>
  staff.filter((s) => s.active || (months.get(s.id)?.basePay ?? 0) > 0 || (s.pt_freelancer && ptGrossOf(s.id) > 0));

/** 근무자 한 사람의 인건비 줄 — 급여 명세 + PT 수당 → 사업주 4대보험 · 퇴직금 적립 · 대신 내는 세금 */
export function laborLines(
  data: OpsMonthData,
  months: Map<string, OpsMonthSummary>,
  payMap: Map<string, StaffPay>,
  ptGrossOf: (id: string) => number,
): LaborLine[] {
  const out: LaborLine[] = [];
  for (const s of paidStaffOf(data.staff, months, ptGrossOf)) {
    const pay = payMap.get(s.id);
    const sum = months.get(s.id);
    const ptPayAmt = s.pt_freelancer ? ptGrossOf(s.id) : 0;
    const st = pay?.statement;
    const basePay = st ? st.basePay : sum?.basePay ?? 0;
    const holidayPay = st ? st.holidayPay : 0;
    if (basePay + holidayPay + ptPayAmt <= 0) continue;
    out.push({
      id: s.id,
      name: s.name,
      basePay,
      holidayPay,
      ptPay: ptPayAmt,
      // 급여 명세가 없는 사람(봉사 · 급여 없음)은 PT 수당만 — 위탁이라 4대보험 없음
      employer: st && pay ? employerInsurance(st, pay.insurance, data.month, s.start_date) : NO_EMPLOYER,
      severance: severanceAccrual(basePay + holidayPay, sum?.weeklyScheduledMin ?? 0, s.kind === "freelancer"),
      withheldTax: (st ? st.incomeTax + st.localTax : 0) + pt33(ptPayAmt),
    });
  }
  return out;
}

/**
 * 매출 탭 순이익 — 그 달 회사 인건비(근무 탭과 같은 세전 + 사업주 4대보험 + 퇴직금 적립).
 *   돈을 보는 분(대표님 · 회계매니저)만 · 근무 자료가 없는 지점 · 달은 null.
 */
export function useOpsLaborCost(branch: string | null, month: string, enabled = true): { labor: LaborCost | null; loading: boolean } {
  const q = useOpsMonth(branch, month, enabled);
  const data = q.data;
  const canPay = !!data && (data.pay ?? data.manage);
  const { months } = useOpsStaffMonths(data);
  const paySheetQ = useOpsPaySheet(data?.branch ?? null, data?.month ?? month, enabled && canPay);
  const ptp = useOpsPtPay(data, { canPay, enabled: enabled && canPay });
  const ready = !!data && canPay && !paySheetQ.isLoading && !ptp.ptLoading;
  const labor = useMemo(() => {
    if (!ready || !data) return null;
    const payMap = buildPayMap(data, months, paySheetQ.data);
    const lines = laborLines(data, months, payMap, ptp.ptGrossOf);
    if (!lines.length) return null;
    return laborCostOf(lines);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, data, months, paySheetQ.data, ptp.ptRowByCoach, ptp.ptByCoach, ptp.ptRecordBasis]);
  return { labor, loading: enabled && (q.isLoading || (!!data && canPay && !ready)) };
}

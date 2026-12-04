// 세무 담당자 급여 카톡 글 (2026-12-04)
// 지난달 근무 기록 → 근무자별 시간 · 기본급 · 주휴 · 세전 · 공제 · 실수령 → 1,200자 안 카톡 한 통.
// 화면(근무 탭 급여 명세)과 같은 셈(computeStaffMonth · staffPay)을 그대로 쓴다 — 숫자 이원화 금지.
// 서버(Edge Function ops-pay-tax)는 이 파일을 묶어서(bun build) 쓴다. PT 수당은 넣지 않는다(따로 정산).
import { computeStaffMonth, type OpsCheckin, type OpsEntry, type OpsRule, type OpsStaff } from "./opsWork";
import { staffPay, type PayConfirm, type StaffPayTerms } from "./opsPayroll";

export const PAY_TAX_MAX_CHARS = 1200;

export interface PayTaxInput {
  branch: string;
  /** 그 달 1일 "YYYY-MM-01" */
  month: string;
  today: string;
  staff: OpsStaff[];
  rules: OpsRule[];
  entries: OpsEntry[];
  checkins: OpsCheckin[];
  terms: (StaffPayTerms & { staff_id: string })[];
  confirms: PayConfirm[];
}

export interface PayTaxResult {
  text: string;
  people: number;
  gross: number;
  net: number;
}

const won = (n: number) => Math.round(n).toLocaleString("ko-KR");
const hours = (min: number) => {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h}시간 ${m}분` : `${h}시간`;
};

interface Line {
  name: string;
  freelance: boolean;
  min: number;
  base: number;
  holiday: number;
  gross: number;
  ins: number;
  tax: number;
  taxConfirmed: boolean;
  net: number;
  firstMonthSkip: boolean;
}

export function buildPayTaxText(input: PayTaxInput, kind: "draft" | "final"): PayTaxResult | null {
  const byId = new Map<string, OpsStaff>();
  for (const s of input.staff) byId.set(s.id, s);
  const ctx = { rules: input.rules, entries: input.entries, checkins: input.checkins, staffById: byId, today: input.today };
  const lines: Line[] = [];
  for (const st of input.staff) {
    const summary = computeStaffMonth(st, input.month, ctx);
    const terms = input.terms.find((t) => t.staff_id === st.id) ?? null;
    const confirm = input.confirms.find((c) => c.staff_id === st.id) ?? null;
    const p = staffPay({ staff: st, rules: input.rules, summary, month: input.month, today: input.today, terms, confirm });
    if (!p || p.statement.gross <= 0) continue;
    const s = p.statement;
    lines.push({
      name: st.name,
      freelance: s.freelance,
      min: summary.creditedMin,
      base: s.basePay,
      holiday: s.holidayPay,
      gross: s.gross,
      ins: s.insurance.total,
      tax: s.incomeTax + s.localTax,
      taxConfirmed: s.taxConfirmed,
      net: s.net,
      firstMonthSkip: s.insurance.firstMonthSkip,
    });
  }
  if (!lines.length) return null;

  const mm = Number(input.month.slice(5, 7));
  const yy = input.month.slice(0, 4);
  const head = `[${input.branch}] ${yy}년 ${mm}월 급여 내역 (${kind === "final" ? "확정" : "초안"})`;
  const sub =
    kind === "final"
      ? "근무자 전원 명세 확정을 마쳤어요."
      : "근무 기록 기준 초안이에요. 소득세는 확정 전 예상치예요.";

  const full = (l: Line) =>
    l.freelance
      ? [`■ ${l.name} (프리랜서)`, `${hours(l.min)} · 지급 ${won(l.gross)} · 3.3% ${won(l.tax)} · 실지급 ${won(l.net)}`]
      : [
          `■ ${l.name}`,
          `${hours(l.min)} · 기본급 ${won(l.base)} · 주휴 ${won(l.holiday)} · 세전 ${won(l.gross)}`,
          `4대보험 ${won(l.ins)}${l.firstMonthSkip ? "(입사월)" : ""} · 소득세 ${won(l.tax)}${l.taxConfirmed ? "" : "(예상)"} · 실수령 ${won(l.net)}`,
        ];
  const short = (l: Line) =>
    l.freelance
      ? [`■ ${l.name}(3.3%) 지급 ${won(l.gross)} · 실 ${won(l.net)}`]
      : [`■ ${l.name} 세전 ${won(l.gross)} · 공제 ${won(l.ins + l.tax)} · 실 ${won(l.net)}`];

  const gross = lines.reduce((a, l) => a + l.gross, 0);
  const net = lines.reduce((a, l) => a + l.net, 0);
  const tail = [
    `합계 ${lines.length}명 · 세전 ${won(gross)} · 실수령 ${won(net)}`,
    "PT 수당은 별도 정산이라 빠져 있어요.",
  ];

  const compose = (fmt: (l: Line) => string[]) => [head, sub, "", ...lines.flatMap(fmt), "", ...tail].join("\n");
  let text = compose(full);
  if (text.length > PAY_TAX_MAX_CHARS) text = compose(short);
  if (text.length > PAY_TAX_MAX_CHARS) {
    // 그래도 넘치면(근무자가 아주 많을 때) 앞사람부터 넣고 나머지는 앱에서
    const more = "…(나머지는 마이복서153 운영본부 > 근무)";
    const body: string[] = [head, sub, ""];
    for (const l of lines) {
      const next = [...body, ...short(l)];
      if ([...next, "", ...tail, more].join("\n").length > PAY_TAX_MAX_CHARS) break;
      body.push(...short(l));
    }
    text = [...body, more, "", ...tail].join("\n");
  }
  return { text, people: lines.length, gross, net };
}

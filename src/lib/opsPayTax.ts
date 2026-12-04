// 세무 담당자 급여 카톡 글 (2026-12-04)
// 지난달 근무 기록 → 근무자별 시간 · 기본급 · 주휴 · 세전 · 공제 · 실수령 → 1,200자 안 카톡 한 통.
// 화면(근무 탭 급여 명세)과 같은 셈(computeStaffMonth · staffPay)을 그대로 쓴다 — 숫자 이원화 금지.
// 서버(Edge Function ops-pay-tax)는 이 파일을 묶어서(bun build) 쓴다.
// PT 수당(2026-12-04 대표님 「PT 금액도 같이 보내줘」): 근무 탭과 같은 차감 기록 기준(computePtMonth) · 3.3%(withholding33) — 따로 한 묶음.
import { computeStaffMonth, type OpsCheckin, type OpsEntry, type OpsRule, type OpsStaff } from "./opsWork";
import { staffPay, type PayConfirm, type StaffPayTerms } from "./opsPayroll";
import { applyPtModes, computePtMonth, withholding33, type OpsPtEvent, type OpsPtMember, type OpsPtMemberMode, type OpsPtRate } from "./opsPt";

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
  /** 두루누리 체크(ops_staff_durunuri) — 그 달부터 36개월 국민연금 · 고용보험 80% (2026-12-04) */
  durunuri?: Array<{ staff_id: string; from_month: string }> | null;
  /** PT 위탁 코치 수당 자료(ops_pt_month 와 같은 모양) — 없으면 PT 칸 없음 */
  pt?: { events: OpsPtEvent[]; members: OpsPtMember[]; rates: OpsPtRate[]; modes?: OpsPtMemberMode[] } | null;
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
  durunuri: boolean;
}

interface PtLine {
  name: string;
  uses: number;
  gross: number;
  tax: number;
  net: number;
}

export function buildPayTaxText(input: PayTaxInput, opts: { revised?: boolean } = {}): PayTaxResult | null {
  const byId = new Map<string, OpsStaff>();
  for (const s of input.staff) byId.set(s.id, s);
  const ctx = { rules: input.rules, entries: input.entries, checkins: input.checkins, staffById: byId, today: input.today };
  const lines: Line[] = [];
  for (const st of input.staff) {
    const summary = computeStaffMonth(st, input.month, ctx);
    const terms = input.terms.find((t) => t.staff_id === st.id) ?? null;
    const confirm = input.confirms.find((c) => c.staff_id === st.id) ?? null;
    const durunuriFrom = input.durunuri?.find((d) => d.staff_id === st.id)?.from_month ?? null;
    const p = staffPay({ staff: st, rules: input.rules, summary, month: input.month, today: input.today, terms, confirm, durunuriFrom });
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
      durunuri: s.insurance.durunuri,
    });
  }
  const pts: PtLine[] = [];
  if (input.pt && input.pt.rates.length) {
    // 2:1 PT 회원 — 근무 탭(useOpsPtMonth)과 똑같이 수업권 이름에 「2:1」을 입힌 뒤 셈한다(2026-12-04 · 빠뜨려 240만 원이 더 크게 나갔다)
    const pt = applyPtModes({ members: input.pt.members, events: input.pt.events }, input.pt.modes ?? [], input.today);
    for (const st of input.staff.filter((x) => x.pt_freelancer)) {
      const sum = computePtMonth(pt.events ?? [], pt.members ?? [], input.pt.rates, st.id);
      const g = sum.gross ?? 0;
      if (g <= 0) continue;
      const w = withholding33(g);
      pts.push({ name: st.name, uses: sum.uses, gross: g, tax: w.total, net: w.net });
    }
  }
  if (!lines.length && !pts.length) return null;

  const mm = Number(input.month.slice(5, 7));
  const yy = input.month.slice(0, 4);
  const head = `[${input.branch}] ${yy}년 ${mm}월 급여 지급 내역${opts.revised ? " (수정본)" : ""}`;
  const sub = opts.revised
    ? "앞서 보낸 내역을 고쳤어요. 이 내역으로 신고해 주세요."
    : "마이복서153 근무 기록으로 셈한 지급액이에요. 이 금액대로 입금했어요.";

  // 입금액을 맨 앞에 — 세무 담당자는 이 금액으로 신고한다(2026-12-04 대표님)
  const full = (l: Line) =>
    l.freelance
      ? [`■ ${l.name} (프리랜서 3.3%)`, `입금 ${won(l.net)} · 지급 ${won(l.gross)} · 원천 ${won(l.tax)} · ${hours(l.min)}`]
      : [
          `■ ${l.name}`,
          `입금 ${won(l.net)} · 세전 ${won(l.gross)} · ${hours(l.min)}`,
          `기본급 ${won(l.base)} · 주휴 ${won(l.holiday)} · 4대보험 ${won(l.ins)}${l.firstMonthSkip ? "(입사월)" : ""}${l.durunuri ? "(두루누리)" : ""} · 소득세 ${won(l.tax)}`,
        ];
  const short = (l: Line) =>
    l.freelance
      ? [`■ ${l.name}(3.3%) 입금 ${won(l.net)} · 지급 ${won(l.gross)}`]
      : [`■ ${l.name} 입금 ${won(l.net)} · 세전 ${won(l.gross)}`];

  const ptFull = (p: PtLine) => [`■ ${p.name} PT ${p.uses}회`, `입금 ${won(p.net)} · 수당 ${won(p.gross)} · 3.3% ${won(p.tax)}`];
  const ptShort = (p: PtLine) => [`■ ${p.name} PT ${p.uses}회 입금 ${won(p.net)} · 수당 ${won(p.gross)}`];
  const ptBlock = (fmt: (p: PtLine) => string[]) => (pts.length ? ["", "[PT 수당 · 프리랜서 3.3%]", ...pts.flatMap(fmt)] : []);

  const payGross = lines.reduce((a, l) => a + l.gross, 0);
  const payNet = lines.reduce((a, l) => a + l.net, 0);
  const ptGross = pts.reduce((a, p) => a + p.gross, 0);
  const ptNet = pts.reduce((a, p) => a + p.net, 0);
  const gross = payGross + ptGross;
  const net = payNet + ptNet;
  const tail = pts.length
    ? [`급여 ${lines.length}명 입금 ${won(payNet)} · PT ${pts.length}명 입금 ${won(ptNet)}`, `총 입금 ${won(net)} · 세전 ${won(gross)}`]
    : [`합계 ${lines.length}명 · 입금 ${won(net)} · 세전 ${won(gross)}`];

  const compose = (fmt: (l: Line) => string[], pf: (p: PtLine) => string[] = ptFull) =>
    [head, sub, "", ...lines.flatMap(fmt), ...ptBlock(pf), "", ...tail].join("\n");
  let text = compose(full);
  if (text.length > PAY_TAX_MAX_CHARS) text = compose(short, ptShort);
  if (text.length > PAY_TAX_MAX_CHARS) {
    // 그래도 넘치면(근무자가 아주 많을 때) 앞사람부터 넣고 나머지는 앱에서
    const more = "…(나머지는 마이복서153 운영본부 > 근무)";
    const body: string[] = [head, sub, ""];
    for (const l of lines) {
      const next = [...body, ...short(l)];
      if ([...next, "", ...tail, more].join("\n").length > PAY_TAX_MAX_CHARS) break;
      body.push(...short(l));
    }
    text = [...body, more, ...ptBlock(ptShort), "", ...tail].join("\n");
  }
  return { text, people: lines.length + pts.length, gross, net };
}

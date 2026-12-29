// 세금 · 영수증 — 셈 규칙 (화면 src/components/ops/tax/ 와 Edge Function tax-watch 가 같이 쓴다 · 문서 docs/features/106-세금-영수증.md)
//   2026-12-28 대표님 「운영본부에 현금영수증 끊고 세금관리하는 기능 만들자」 → 계획 「그래 추천대로」
//
//   현금 매출 = 결제수단에 현금 · 이체 · 계좌 · 송금 · 무통장이 든 줄. 브로제이는 한 번 결제를 상품마다 나눠 적으므로
//   같은 날 같은 사람 줄을 한 건으로 묶은 뒤 10만 원 이상인지 본다(풀세트 10만 원 = 3만 + 1만 + 3만 + 3만).
//   줄 아이디는 매출 동기화 때마다 바뀌어 쓰지 않는다 — 묶음 열쇠 = 날짜|이름.
//   10만 원 이상은 손님이 말하지 않아도 끊는다. 손님 정보를 모르면 5일 안에 국세청 번호 010-000-1234 로.

export const RECEIPT_MIN = 100_000;
export const RECEIPT_DAYS = 5;
export const SELF_ISSUE_NO = "010-000-1234";

export type PayClass = "card" | "cash" | "mixed" | "app" | "etc";

export interface TaxSaleRow {
  day: string; // YYYY-MM-DD
  member: string;
  product: string;
  amount: number; // 환불은 음수
  method: string;
  src?: string;
}

const CASH_RE = /현금|이체|계좌|송금|무통장/;
const CARD_RE = /카드/;

/** 결제수단 글 → 갈래. 앱 결제는 카드사 결제라 현금영수증 대상이 아니다 */
export function payClass(method: string | null | undefined, src?: string): PayClass {
  if (src === "app") return "app";
  const m = (method ?? "").trim();
  const cash = CASH_RE.test(m);
  const card = CARD_RE.test(m);
  if (cash && card) return "mixed";
  if (cash) return "cash";
  if (card) return "card";
  return "etc";
}

const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();

/** 묶음 열쇠 — 서버 표 tax_sale_marks.sale_key 와 같은 글자 */
export const saleKey = (r: Pick<TaxSaleRow, "day" | "member">) => `${r.day}|${norm(r.member) || "-"}`.slice(0, 80);

export interface SaleGroup {
  key: string;
  day: string;
  member: string;
  products: string[];
  amount: number;
  /** 카드와 섞인 줄이 있다 — 현금으로 받은 금액만 끊어야 한다 */
  mixed: boolean;
}

/** 현금 매출을 한 건씩 — 환불을 뺀 금액이 0 이하이면 뺀다. 오래된 것부터 */
export function cashGroups(rows: readonly TaxSaleRow[]): SaleGroup[] {
  const m = new Map<string, SaleGroup>();
  for (const r of rows) {
    const c = payClass(r.method, r.src);
    if (c !== "cash" && c !== "mixed") continue;
    const key = saleKey(r);
    const g = m.get(key) ?? { key, day: r.day, member: r.member.trim(), products: [], amount: 0, mixed: false };
    g.amount += Math.round(r.amount);
    if (r.amount > 0 && r.product && !g.products.includes(r.product)) g.products.push(r.product);
    if (c === "mixed") g.mixed = true;
    m.set(key, g);
  }
  return [...m.values()].filter((g) => g.amount > 0).sort((a, b) => (a.day === b.day ? a.key.localeCompare(b.key) : a.day < b.day ? -1 : 1));
}

export interface SaleMark {
  key: string;
  state: "receipt" | "skip";
  /** 표시할 때의 금액 — 그 뒤 같은 날 더 받으면 다시 '안 끊음'으로 돌아온다 */
  amount: number;
  receipt_id: string | null;
  note: string;
}

/** must = 10만 원 이상(말 안 해도 끊기) · ask = 10만 원 미만(달라고 하면) · done = 끊음 · skip = 안 끊어도 되는 것으로 표시 */
export type GroupState = "must" | "ask" | "done" | "skip";

export function groupState(g: SaleGroup, mark: SaleMark | undefined): GroupState {
  if (mark && g.amount <= mark.amount) return mark.state === "receipt" ? "done" : "skip";
  return g.amount >= RECEIPT_MIN ? "must" : "ask";
}

const DAY = 86_400_000;
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const addDay = (d: string, n: number) => new Date(ms(d) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((ms(to) - ms(from)) / DAY);

/** 끊어야 하는 마지막 날 = 받은 날 + 5일 */
export const receiptDue = (day: string) => addDay(day, RECEIPT_DAYS);

export const dLeftText = (left: number) => (left < 0 ? `${-left}일 지남` : left === 0 ? "오늘까지" : `${left}일 남음`);

// ───────────────────────── 세금 달력 ─────────────────────────

export interface TaxDue {
  key: string;
  title: string;
  /** 법에 적힌 날 */
  day: string;
  /** 쉬는 날이면 다음 평일 */
  due: string;
  desc: string;
}

/** 토 · 일 · 공휴일이면 다음 평일로 */
export function shiftDue(day: string, isHoliday: (d: string) => boolean = () => false): string {
  let d = day;
  for (let i = 0; i < 12; i++) {
    const w = new Date(ms(d)).getUTCDay();
    if (w !== 0 && w !== 6 && !isHoliday(d)) return d;
    d = addDay(d, 1);
  }
  return d;
}

/** 면세 개인사업자 달력 — from 부터 to 까지(법에 적힌 날 기준) */
export function taxDues(from: string, to: string, isHoliday?: (d: string) => boolean): TaxDue[] {
  const out: TaxDue[] = [];
  const push = (key: string, title: string, day: string, desc: string) => {
    const due = shiftDue(day, isHoliday);
    if (due >= from && day <= to) out.push({ key, title, day, due, desc });
  };
  let [y, m] = from.slice(0, 7).split("-").map(Number);
  // 앞달 10일이 연휴로 밀렸을 수 있어 한 달 앞부터
  if (--m === 0) {
    m = 12;
    y -= 1;
  }
  for (let i = 0; i < 30; i++) {
    const ym = `${y}-${String(m).padStart(2, "0")}`;
    if (`${ym}-01` > to) break;
    const prev = m === 1 ? 12 : m - 1;
    push(`wht:${ym}`, "원천세 신고 · 납부", `${ym}-10`, `${prev}월에 준 급여 · 3.3% 몫`);
    // 사업장현황신고 준비 두 가지 — 법에 적힌 날이 아니라 우리가 정한 날(2026-12-29 「신고 준비」)
    if (m === 1) push(`prep:${ym}`, "세무 담당자께 1년 자료 보내기", `${ym}-15`, `${y - 1}년 매출 · 비용 · 신고 준비에서 받아요`);
    if (m === 1) push(`ask:${ym}`, "신고 내용 확인하기", `${ym}-29`, "세무 담당자와 금액 맞추기");
    if (m === 2) push(`exempt:${ym}`, "사업장현황신고", `${ym}-10`, `${y - 1}년 1년 매출 · 면세사업자`);
    if (m === 5) push(`income:${ym}`, "종합소득세 신고 · 납부", `${ym}-31`, `${y - 1}년 소득 · 성실신고 대상이면 6월 30일`);
    if (++m === 13) {
      m = 1;
      y += 1;
    }
  }
  return out.sort((a, b) => (a.due === b.due ? a.key.localeCompare(b.key) : a.due < b.due ? -1 : 1));
}

// ───────────────────────── 알림 (tax-watch) ─────────────────────────

export interface TaxTodo {
  id: string;
  title: string;
  due_on: string;
  memo: string;
}

export interface WatchMsg {
  keys: string[];
  title: string;
  body: string;
}

/**
 * 오늘 보낼 알림 — 같은 건은 단계마다 한 번만(new 처음 · last 하루 남음 · over 지남).
 * 달력은 일주일 전 · 하루 전. 쉬는 날로 밀린 것은 셈하지 않고 법에 적힌 날로 본다(먼저 알리는 쪽).
 */
export function watchMessages(p: {
  today: string;
  branchShort: string;
  groups: readonly SaleGroup[];
  marks: ReadonlyMap<string, SaleMark>;
  dues: readonly TaxDue[];
  doneDues: ReadonlySet<string>;
  todos: readonly TaxTodo[];
  sent: ReadonlySet<string>;
}): WatchMsg[] {
  const out: WatchMsg[] = [];
  const open = p.groups.filter((g) => groupState(g, p.marks.get(g.key)) === "must");
  const fresh: string[] = [];
  for (const g of open) {
    const left = daysBetween(p.today, receiptDue(g.day));
    const stage = left < 0 ? "over" : left <= 1 ? "last" : "new";
    const k = `sale:${g.key}:${stage}`;
    if (!p.sent.has(k)) fresh.push(k);
  }
  if (fresh.length) {
    const first = Math.min(...open.map((g) => daysBetween(p.today, receiptDue(g.day))));
    const sum = open.reduce((t, g) => t + g.amount, 0);
    out.push({
      keys: fresh,
      title: `🧾 현금영수증 안 끊은 매출 ${open.length}건 · ${p.branchShort}`,
      body: `${sum.toLocaleString("ko-KR")}원 · 가장 급한 것은 ${dLeftText(first)}`,
    });
  }
  const cal = [
    ...p.dues.filter((d) => !p.doneDues.has(d.key)).map((d) => ({ key: d.key, title: d.title, day: d.day, desc: d.desc })),
    ...p.todos.map((t) => ({ key: `todo:${t.id}`, title: t.title, day: t.due_on, desc: t.memo })),
  ];
  for (const c of cal) {
    const left = daysBetween(p.today, c.day);
    const stage = left >= 0 && left <= 1 ? "d1" : left > 1 && left <= 7 ? "d7" : null;
    if (!stage) continue;
    const k = `due:${c.key}:${stage}`;
    if (p.sent.has(k)) continue;
    out.push({
      keys: [k],
      title: `📅 ${c.title} ${dLeftText(left)} · ${p.branchShort}`,
      body: `${Number(c.day.slice(5, 7))}월 ${Number(c.day.slice(8, 10))}일까지${c.desc ? ` · ${c.desc}` : ""}`,
    });
  }
  return out;
}

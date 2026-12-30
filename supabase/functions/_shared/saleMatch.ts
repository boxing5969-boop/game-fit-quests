/**
 * 앱 결제 ↔ 체육관 기록(브로제이 · 다짐) 짝짓기 — 같은 결제를 두 번 세지 않게 (2026-12-31 · 문서 109)
 *
 * 결제 확인서(member-pay-cert)와 운영본부 「매출」(ops-sales)이 같이 쓴다.
 * 한 회원의 줄만 넣는다 · 환불 줄은 넣지 않는다. 시험: src/lib/saleMatch.test.ts
 */

export interface MatchRow {
  /** YYYY-MM-DD (한국 날짜) */
  day: string;
  product: string;
  amount: number;
}

/** 앱 결제 하나와 같은 결제인 체육관 줄 */
export interface SaleMatch<D> {
  desk: D[];
  /** 금액이 그대로(세트는 합계가 그대로) · false = 금액이 조금 다르거나 늦게 적은 줄 */
  exact: boolean;
}

/** 체육관이 늦게 적은 줄을 찾는 날 수 — 부르는 쪽은 이만큼 뒤까지 읽어 온다 */
export const LATE_DAYS = 14;

/**
 * 상품 이름 → 무엇을 얼마나. 앱과 체육관이 이름을 다르게 적어도 같은 상품이면 같은 값이 나온다.
 *   "주5회 기간권 5개월" = "153복싱짐 프리미엄 무제한 5개월 수강권+운동복5개월 서비스" = "m5:5"
 *   "개인 PT 20회" = "퍼스널 트레이닝 20회권" = "pt:20" · "락카 3개월" = "개인락커 3개월" = "locker:3"
 * 세트 상품 · 모르는 이름은 null.
 */
export function productKey(name: string): string | null {
  const s = name.replace(/\s/g, "");
  if (s.includes("세트")) return null;
  const months = /(\d+)년/.test(s) ? Number(/(\d+)년/.exec(s)![1]) * 12 : Number(/(\d+)개월/.exec(s)?.[1] ?? 0);
  if (/PT|퍼스널/i.test(s)) {
    const n = /(\d+)회/.exec(s)?.[1];
    return n ? `pt:${n}` : null;
  }
  const week = /주(\d)회/.exec(s)?.[1] ?? (s.includes("무제한") ? "5" : null);
  if (week) return months ? `m${week}:${months}` : null;
  if (!months) return null;
  if (/락[카커]/.test(s)) return `locker:${months}`;
  return s.includes("운동복") ? `wear:${months}` : null;
}

/** 더하면 꼭 want 가 되는 줄 묶음(두 줄 이상) — 없으면 null */
function sumTo<D extends MatchRow>(rows: D[], want: number): D[] | null {
  const list = rows.slice(0, 10);
  for (let mask = 1; mask < 1 << list.length; mask++) {
    const pick = list.filter((_, i) => mask & (1 << i));
    if (pick.length > 1 && pick.reduce((n, r) => n + r.amount, 0) === want) return pick;
  }
  return null;
}

/** from 에서 to 까지 며칠 */
const daysTo = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/**
 * 한 회원의 앱 결제마다 같은 결제인 체육관 줄을 찾는다. 체육관 줄 하나는 앱 결제 하나하고만 짝짓는다.
 * @param before 체육관이 앱 결제보다 며칠 먼저 적은 줄까지 볼까
 */
export function matchSales<A extends MatchRow, D extends MatchRow>(app: A[], desk: D[], before = 3): Map<A, SaleMatch<D>> {
  const found = new Map<A, SaleMatch<D>>();
  const free = new Set(desk);
  const near = (day: string, after = 3) =>
    [...free]
      .filter((o) => daysTo(day, o.day) >= -before && daysTo(day, o.day) <= after)
      .sort((x, y) => Math.abs(daysTo(day, x.day)) - Math.abs(daysTo(day, y.day)));
  const pair = (a: A, rows: D[], exact: boolean) => {
    rows.forEach((o) => free.delete(o));
    found.set(a, { desk: rows, exact });
  };

  // ① 같은 금액(사흘 뒤까지). 상품까지 같은 줄을 먼저 짝짓는다(같은 값의 락카 · 운동복이 바뀌지 않게)
  for (const sameProduct of [true, false]) {
    for (const a of app) {
      if (found.has(a)) continue;
      const hit = near(a.day).find((o) => o.amount === a.amount && (!sameProduct || productKey(o.product) === productKey(a.product)));
      if (hit) pair(a, [hit], true);
    }
  }

  for (const a of app) {
    if (found.has(a)) continue;
    const key = productKey(a.product);
    const close = near(a.day);
    if (!key) {
      // ② 세트 상품 — 체육관은 글러브 · 붕대 · 운동복 · 락카를 한 줄씩 적는다: 같은 날 줄들의 합이 그 금액
      const goods = (d: string) => close.filter((o) => o.day === d && !/^(m\d|pt):/.test(productKey(o.product) ?? ""));
      const parts = [...new Set(close.map((o) => o.day))].map((d) => sumTo(goods(d), a.amount)).find(Boolean);
      if (parts) pair(a, parts, true);
      continue;
    }
    // ③ 같은 상품인데 체육관이 조금 다른 금액(10%까지 — 마일리지 할인 전 값 등)을 적었거나, 기간 상품을 같은 금액으로 늦게 적음
    //    앱 결제보다 먼저 적힌 줄(그 전 등록)과 횟수로 쓰는 PT(금방 다시 살 수 있다)는 늦은 줄로 보지 않는다
    const copy =
      close.find((o) => productKey(o.product) === key && Math.abs(o.amount - a.amount) <= Math.max(o.amount, a.amount) * 0.1) ??
      near(a.day, LATE_DAYS).find((o) => o.day > a.day && !key.startsWith("pt:") && productKey(o.product) === key && o.amount === a.amount);
    if (copy) pair(a, [copy], false);
  }
  return found;
}

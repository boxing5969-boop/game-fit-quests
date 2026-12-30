/**
 * 회사 제출용 결제 확인서 — 화면 없는 계산 한 곳 (2026-12-08)
 *
 * 153OS member_sales_history 는 기간을 안 받고 최근 200줄을 돌려준다 → 기간은 여기서 자른다.
 * 환불은 금액이 음수로 온다(브로제이 41건 · 다짐 11건) → 빼지 않고 그대로 더해 순액을 만든다.
 * 앱 결제는 153OS 에도 들어갈 수 있어 한 번만 센다 — 같은 금액(±3일) · 세트 상품은 체육관 여러 줄의 합 ·
 *   금액이 조금 다르거나 늦게 적은 줄은 이름과 기간으로 짝짓고 실제 결제(앱) 금액을 쓴다 (2026-12-31).
 */

export type CertSrc = "broj" | "dagym" | "app" | "none";

export interface CertRow {
  /** YYYY-MM-DD (한국 날짜) */
  day: string;
  product: string;
  /** 원 — 환불은 음수 */
  amount: number;
  method?: string | null;
  /** 환불 · 앱 결제 같은 꼬리표 */
  tag?: string | null;
}

export interface OsMatched {
  by?: string;
  name?: string | null;
  branch?: string | null;
  same_name?: number | null;
  /** 같은 이름인데 데스크가 아직 안 찍은 매출 줄 수 (153OS sales_entries.member_id · 2026-12-08) */
  untagged?: number | null;
  src?: string | null;
  synced_at?: string | null;
}

export const digits = (s: unknown): string => String(s ?? "").replace(/[^0-9]/g, "");

/** 'YYYY-MM-DD' 두 날의 차이(일) */
export const dayGap = (a: string, b: string): number => {
  const t1 = Date.parse(`${a}T00:00:00Z`);
  const t2 = Date.parse(`${b}T00:00:00Z`);
  if (Number.isNaN(t1) || Number.isNaN(t2)) return 9999;
  return Math.abs(Math.round((t1 - t2) / 86400000));
};

export const inRange = (day: string, from: string, to: string): boolean =>
  typeof day === "string" && day >= from && day <= to;

/** 날짜 칸이 'YYYY-MM-DD' 인지 (153OS 가 돌려준 값을 믿지 않는다) */
const asDay = (v: unknown): string | null => {
  const s = String(v ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
};

const asMoney = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : 0;
};

const clean = (v: unknown, fallback: string): string => {
  const s = String(v ?? "").trim();
  return s === "" ? fallback : s.slice(0, 60);
};

/**
 * 발급을 막아야 하나?
 *   · no_match  — 153OS 에서 그 회원을 못 찾았다
 *   · same_name — 같은 지점에 같은 이름이 있고, 매출을 이름으로만 찾는 자료다(브로제이)
 *                 → 남의 결제가 섞일 수 있어 공식 서류로 낼 수 없다
 */
export function blockReason(matched: OsMatched | null | undefined, phoneOk: boolean): "no_match" | "same_name" | null {
  const by = matched?.by ?? "none";
  if (!matched || by === "none") return "no_match";
  const same = Number(matched.same_name ?? 0);
  const src = matched.src ?? "";
  if (same > 1) {
    // 다짐(칠금)은 전화번호로 매출을 찾는다 — 번호가 있으면 동명이인이어도 안전하다
    if (src === "dagym" && phoneOk) return null;
    // 같은 이름 줄을 데스크가 전부 찍어 줬으면 섞일 일이 없다 (153OS sales_entries.member_id · 2026-12-08)
    if (matched.untagged != null && Number(matched.untagged) === 0) return null;
    return "same_name";
  }
  return null;
}

export interface BuildInput {
  from: string;
  to: string;
  /** 153OS member_sales_history 의 broj 배열 */
  broj?: unknown;
  /** 153OS member_sales_history 의 dagym 배열 */
  dagym?: unknown;
  /** 앱 DB my_payment_cert 의 app 배열 */
  app?: unknown;
  src: CertSrc;
}

export interface BuildResult {
  rows: CertRow[];
  /** 순액(환불 반영) */
  total: number;
  /** 153OS 에 이미 있어서 뺀 앱 결제 건수 */
  appMerged: number;
}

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
function sumTo(rows: CertRow[], want: number): CertRow[] | null {
  const list = rows.slice(0, 10);
  for (let mask = 1; mask < 1 << list.length; mask++) {
    const pick = list.filter((_, i) => mask & (1 << i));
    if (pick.length > 1 && pick.reduce((n, r) => n + r.amount, 0) === want) return pick;
  }
  return null;
}

/** 기간 안으로 자르고 · 환불을 반영하고 · 앱 결제 중복을 뺀 줄 목록 */
export function buildRows(input: BuildInput): BuildResult {
  const { from, to } = input;
  const osRows: CertRow[] = [];

  const pushOs = (list: unknown, isDagym: boolean) => {
    if (!Array.isArray(list)) return;
    for (const raw of list) {
      const r = (raw ?? {}) as Record<string, unknown>;
      const day = asDay(r.day);
      if (!day || !inRange(day, from, to)) continue;
      const amount = asMoney(r.amount);
      const product = clean(r.product, clean(r.category, "수강권"));
      const refunded = isDagym ? String(r.status ?? "") === "refunded" : amount < 0;
      osRows.push({
        day,
        product,
        amount,
        method: r.method ? clean(r.method, "") : null,
        tag: refunded || amount < 0 ? "환불" : null,
      });
    }
  };
  pushOs(input.broj, false);
  pushOs(input.dagym, true);

  // 앱 결제 — 체육관 기록에 이미 들어 있으면 한 번만 센다. 체육관 줄 하나는 앱 결제 하나하고만 짝짓는다.
  const appRows: CertRow[] = [];
  let appMerged = 0;
  const free = new Set(osRows.filter((o) => o.amount > 0));
  const near = (day: string, days: number) =>
    [...free].filter((o) => dayGap(o.day, day) <= days).sort((x, y) => dayGap(x.day, day) - dayGap(y.day, day));

  let left: CertRow[] = [];
  for (const raw of Array.isArray(input.app) ? input.app : []) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const day = asDay(r.day);
    if (!day || !inRange(day, from, to)) continue;
    left.push({
      day,
      product: clean(r.product, "수강권"),
      amount: asMoney(r.amount),
      method: r.method ? clean(r.method, "") : "카드",
      tag: "앱 결제",
    });
  }

  // ① 같은 금액(±3일) — 체육관 줄을 그대로 둔다. 상품까지 같은 줄을 먼저 짝짓는다(같은 값의 락카 · 운동복이 바뀌지 않게)
  for (const sameProduct of [true, false]) {
    left = left.filter((row) => {
      const hit = near(row.day, 3).find((o) => o.amount === row.amount && (!sameProduct || productKey(o.product) === productKey(row.product)));
      if (!hit) return true;
      free.delete(hit);
      appMerged += 1;
      return false;
    });
  }

  for (const row of left) {
    const key = productKey(row.product);
    const close = near(row.day, 3);
    if (!key) {
      // ② 세트 상품 — 체육관은 글러브 · 붕대 · 운동복 · 락카를 한 줄씩 적는다: 같은 날 줄들의 합이 그 금액
      const days = [...new Set(close.map((o) => o.day))];
      const goods = (d: string) => close.filter((o) => o.day === d && !/^(m\d|pt):/.test(productKey(o.product) ?? ""));
      const parts = days.map((d) => sumTo(goods(d), row.amount)).find(Boolean);
      if (!parts) {
        appRows.push(row);
        continue;
      }
      parts.forEach((o) => free.delete(o));
      appMerged += 1;
      continue;
    }
    // ③ 같은 상품인데 체육관이 조금 다른 금액(10%까지 — 마일리지 할인 전 값 등)을 적었거나, 기간 상품을 같은 금액으로 늦게(14일까지) 적음 → 실제 결제인 앱 줄을 쓴다
    //    앱 결제보다 먼저 적힌 줄(그 전 등록)과 횟수로 쓰는 PT(금방 다시 살 수 있다)는 늦은 줄로 보지 않는다
    const copy =
      close.find((o) => productKey(o.product) === key && Math.abs(o.amount - row.amount) <= Math.max(o.amount, row.amount) * 0.1) ??
      near(row.day, 14).find((o) => o.day > row.day && !key.startsWith("pt:") && productKey(o.product) === key && o.amount === row.amount);
    if (copy) {
      free.delete(copy);
      osRows.splice(osRows.indexOf(copy), 1);
      appMerged += 1;
    }
    appRows.push(row);
  }

  const rows = [...osRows, ...appRows].sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
  const total = rows.reduce((n, r) => n + r.amount, 0);
  return { rows, total, appMerged };
}

/** 153OS 가 알려 준 자료 출처 → 우리 말 */
export function srcOf(matched: OsMatched | null | undefined, hasApp: boolean): CertSrc {
  const s = matched?.src ?? "";
  if (s === "dagym") return "dagym";
  if (s === "broj") return "broj";
  return hasApp ? "app" : "none";
}

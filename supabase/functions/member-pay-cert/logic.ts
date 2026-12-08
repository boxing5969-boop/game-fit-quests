/**
 * 회사 제출용 결제 확인서 — 화면 없는 계산 한 곳 (2026-12-08)
 *
 * 153OS member_sales_history 는 기간을 안 받고 최근 200줄을 돌려준다 → 기간은 여기서 자른다.
 * 환불은 금액이 음수로 온다(브로제이 41건 · 다짐 11건) → 빼지 않고 그대로 더해 순액을 만든다.
 * 앱 결제는 153OS 에도 들어갈 수 있어 같은 날(±3일) · 같은 금액이면 한 건으로 본다.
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

  // 앱 결제 — 153OS 에 같은 날(±3일) · 같은 금액이 있으면 거기 이미 들어간 것으로 본다
  const appRows: CertRow[] = [];
  let appMerged = 0;
  if (Array.isArray(input.app)) {
    for (const raw of input.app) {
      const r = (raw ?? {}) as Record<string, unknown>;
      const day = asDay(r.day);
      if (!day || !inRange(day, from, to)) continue;
      const amount = asMoney(r.amount);
      const dup = osRows.some((o) => o.amount === amount && dayGap(o.day, day) <= 3);
      if (dup) {
        appMerged += 1;
        continue;
      }
      appRows.push({
        day,
        product: clean(r.product, "수강권"),
        amount,
        method: r.method ? clean(r.method, "") : "카드",
        tag: "앱 결제",
      });
    }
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

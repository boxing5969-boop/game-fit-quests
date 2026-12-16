/**
 * 💳 앱 결제 모아 보기 — 관리자 대시보드 「앱 결제」 칸 (2026-12-02 대표님 「마이복서 153에서 결제한 회원정보와 언제 결제했는지 정보들을 볼수있게 해줘 관리자가」)
 *
 *   · 데이터: payment_orders(+ payment_order_items) — RLS 「staff orders select」가 admin · super_admin 에게 전 지점을 읽게 한다(DB 변경 없음).
 *   · 이름 · 전화: profiles(user_id) — 회원 상세(/manager/member/:id)로 바로 간다.
 *   · 결제 대기(sent)는 기본으로 숨긴다(결제선생 링크만 만든 것 · 대부분 결제 안 함). 예전 모의 시험 주문(TEST-…)은 뺀다.
 *   숫자 · 글은 여기 한 곳 — 2026-12-16 부터 화면은 「앱 현황」 칸(components/admin/AppActivityBoard.tsx · lib/appActivity.ts)이 이 기간 · 글 함수를 쓴다.
 */
import type { BrojEntryLite } from "./brojEntry";

export type AppPayStatus = "paid" | "canceled" | "sent";
export type AppPayPeriod = "today" | "week" | "month" | "last_month" | "three_months" | "all";

export const APP_PAY_PERIODS: { key: AppPayPeriod; label: string }[] = [
  { key: "today", label: "오늘" },
  { key: "week", label: "최근 7일" },
  { key: "month", label: "이번 달" },
  { key: "last_month", label: "지난달" },
  { key: "three_months", label: "최근 3개월" },
  { key: "all", label: "전체" },
];

export const APP_PAY_STATUS: Record<AppPayStatus, string> = { paid: "결제 완료", canceled: "취소(환불)", sent: "결제 대기" };
export const APP_PAY_KIND: Record<string, string> = { membership: "수강권", sportswear: "운동복", locker: "락카" };

export interface AppPayItem {
  kind: string;
  productName: string;
  months: number | null;
  amount: number;
  startDate: string | null;
  endDate: string | null;
  reverted: boolean;
}

export interface AppPayRow {
  id: string;
  userId: string;
  memberName: string;
  phoneTail: string | null;
  branch: string;
  productName: string;
  amount: number;
  listPrice: number;
  mileageUsed: number;
  status: AppPayStatus;
  /** 결제 완료 시각(없으면 만든 시각) */
  at: string;
  paidAt: string | null;
  card: string | null;
  approval: string | null;
  /** 보호자 등 다른 사람이 대신 결제 */
  paidByOther: boolean;
  items: AppPayItem[];
  /** 브로제이 자동 입력 결과(선릉역점 · 문서 82) — 아직 없으면 null */
  broj?: BrojEntryLite | null;
}

const KST = 9 * 3600_000;
const kstYmd = (ms: number) => new Date(ms + KST).toISOString().slice(0, 10);

/** 기간 시작(한국 날짜 0시 · ISO) — 'all' 은 null */
export function appPayFrom(period: AppPayPeriod, now: number = Date.now()): string | null {
  const today = kstYmd(now);
  const [y, m] = today.split("-").map(Number);
  const startOf = (ymd: string) => new Date(`${ymd}T00:00:00+09:00`).toISOString();
  switch (period) {
    case "today":
      return startOf(today);
    case "week":
      return startOf(kstYmd(now - 6 * 86_400_000));
    case "month":
      return startOf(`${today.slice(0, 7)}-01`);
    case "last_month": {
      const py = m === 1 ? y - 1 : y;
      const pm = m === 1 ? 12 : m - 1;
      return startOf(`${py}-${String(pm).padStart(2, "0")}-01`);
    }
    case "three_months":
      return startOf(kstYmd(now - 89 * 86_400_000));
    case "all":
      return null;
  }
}

/** 기간 끝(그 시각 전까지) — 지난달만 이번 달 1일, 나머지는 없음 */
export function appPayTo(period: AppPayPeriod, now: number = Date.now()): string | null {
  if (period !== "last_month") return null;
  return new Date(`${kstYmd(now).slice(0, 7)}-01T00:00:00+09:00`).toISOString();
}

export interface AppPaySum {
  paidCount: number;
  paidAmount: number;
  mileage: number;
  members: number;
  canceledCount: number;
  canceledAmount: number;
  pendingCount: number;
}

export function sumAppPay(rows: readonly AppPayRow[]): AppPaySum {
  const paid = rows.filter((r) => r.status === "paid");
  const canceled = rows.filter((r) => r.status === "canceled");
  return {
    paidCount: paid.length,
    paidAmount: paid.reduce((s, r) => s + r.amount, 0),
    mileage: paid.reduce((s, r) => s + r.mileageUsed, 0),
    members: new Set(paid.map((r) => r.userId)).size,
    canceledCount: canceled.length,
    canceledAmount: canceled.reduce((s, r) => s + r.amount, 0),
    pendingCount: rows.filter((r) => r.status === "sent").length,
  };
}

/** '12/2(수) 오후 3:05' — 한국 시각 */
export function appPayWhen(iso: string): string {
  const d = new Date(new Date(iso).getTime() + KST);
  const wd = "일월화수목금토"[d.getUTCDay()];
  const h = d.getUTCHours();
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${wd}) ${h < 12 ? "오전" : "오후"} ${h % 12 === 0 ? 12 : h % 12}:${mm}`;
}

export const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;

/** 전화 뒷자리 4개(없으면 null) */
export function phoneTail(phone: string | null | undefined): string | null {
  const d = (phone ?? "").replace(/\D/g, "");
  return d.length >= 4 ? d.slice(-4) : null;
}

/** 항목 한 줄 — '수강권 3개월 · 12/3~3/2' */
export function itemLine(i: AppPayItem): string {
  const kind = APP_PAY_KIND[i.kind] ?? i.productName;
  const months = i.months ? ` ${i.months}개월` : "";
  const md = (s: string) => `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}`;
  const term = i.startDate && i.endDate ? ` · ${md(i.startDate)}~${md(i.endDate)}` : "";
  return `${kind}${months}${term}${i.reverted ? " (되돌림)" : ""}`;
}

// 저장 없는 시험용 주문 모양(test/probe-shapes.json) → 로봇 판매 일(job). 화면을 만지지 않는 순수 함수(시험 test/shapes.test.mjs).
// 실제 앱 결제 · 진흥회 · 네이버 주문에서 회원 정보를 빼고 상품 줄만 남긴 모양이다(12/17 · 문서 82).
// 날짜: "+7" = 오늘부터 7일 뒤 · "-3" = 3일 전 · 끝 = 시작 + 개월 − 1일(브로제이 상품 기간과 같은 셈).
import { addDays, cardName, kstDay, payDayFor } from "./plan.mjs";

/** YYYY-MM-DD 에 달 더하기 — 그달에 없는 날이면 그달 마지막 날 */
export function addMonths(ymd, n) {
  const [y, m, d] = String(ymd).slice(0, 10).split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + Number(n), 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, lastDay));
  return first.toISOString().slice(0, 10);
}

/** "+7" · "-3" · "+0" → 오늘(한국) 기준 날짜 */
export function relDay(rel, now = new Date()) {
  const m = /^([+-])(\d+)$/.exec(String(rel ?? "").trim());
  if (!m) throw new Error(`날짜 모양이 이상함: ${rel}`);
  const n = Number(m[2]) * (m[1] === "-" ? -1 : 1);
  return addDays(kstDay(now), n);
}

/** 지난달 15일(한국) — 결제일이 지난달인 주문 시험용 */
export function lastMonthDay(now = new Date()) {
  const t = kstDay(now);
  return `${addMonths(`${t.slice(0, 7)}-15`, -1)}`;
}

/**
 * 모양 하나 → 판매 일. member = 시험에 쓸 브로제이 기존 고객(번호 · 이름).
 * 결제는 하지 않는다 — 시험은 결제 창을 채우고 총 결제금액만 확인한 뒤 닫는다.
 */
export function shapeToJob(shape, member, now = new Date()) {
  const today = kstDay(now);
  const lines = (shape.lines ?? []).map((l) => {
    const out = {
      type: l.type, product: l.product, price: l.price, discount: l.discount ?? 0, amount: l.amount,
      custom: l.custom === true, app_months: l.app_months ?? null, start: null, end: null,
      set_price: l.set_price === true,
    };
    if (l.start != null) {
      let start = relDay(l.start, now);
      if (l.startAfterMonths) start = addMonths(start, l.startAfterMonths);
      out.start = start;
      out.end = addDays(addMonths(start, l.months ?? 1), -1);
    }
    return out;
  });
  const total = lines.reduce((s, l) => s + Number(l.amount ?? 0), 0);
  // 결제일: "today" · "lastmonth"(지난달 15일) · "-1"(1일 전 — 이번 달이면 결제창 달력 시험) — 실제 회차와 같은 payDayFor 로
  const paidDay = shape.paid === "lastmonth" ? lastMonthDay(now) : /^[+-]\d+$/.test(String(shape.paid ?? "")) ? relDay(shape.paid, now) : today;
  const base = {
    kind: shape.kind ?? "order",
    probe: shape.key,
    id: `probe:${shape.key}`,
    member: { name: member?.name ?? "", phone: member?.phone ?? "", gender: member?.gender ?? "", birth: null },
    lines,
    total,
    paidDay,
    payDay: shape.kind === "kwsa" ? null : payDayFor(paidDay, now),
    memo: `로봇 시험(저장 안 함) · ${shape.key}`,
    customerNote: "로봇 시험",
    dupMemo: `로봇 시험(저장 안 함) · ${shape.key}`,
    attempts: 0,
    checks: [],
  };
  if (shape.kind === "kwsa") return { ...base, method: "계좌이체", card: null, appr: null };
  if (shape.kind === "naver") return { ...base, method: "네이버페이", card: null, appr: null };
  return { ...base, method: "카드", card: cardName(shape.card), cardCode: shape.card ?? null, appr: "00000000" };
}

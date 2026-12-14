// 브로제이 입력 계획 — 화면을 만지지 않는 순수 함수들(시험 test/plan.test.mjs).
// 정본 지시문: docs/features/82-예약작업-지시문.md (클로드 예약 작업과 같은 규칙).

/** 앱 결제 카드사 코드 → 브로제이 결제 창 카드사 이름 (없으면 '직접입력') */
const CARD_NAMES = {
  KB: "KB국민카드",
  HANA: "하나카드",
  WOORI: "우리카드",
  SAMSUNG: "삼성카드",
  HYUNDAI: "현대카드",
  SHINHAN: "신한카드",
  LOTTE: "롯데카드",
  BC: "BC카드",
  NH: "NH농협카드",
};

export function cardName(code) {
  const k = String(code ?? "").trim().toUpperCase();
  return CARD_NAMES[k] ?? "직접입력";
}

/** 할인 키패드 누를 순서 — 숫자 뒤 0 은 000 · 00 · 0 단추로 묶는다(예 378000 → 3 7 8 000) */
export function keypadKeys(amount) {
  const n = Math.round(Number(amount));
  if (!Number.isFinite(n) || n <= 0) return [];
  const s = String(n);
  const head = s.replace(/0+$/, "");
  let zeros = s.length - head.length;
  const keys = head.split("");
  // 브로제이 할인 숫자판은 1~9 · 00 · 0 · ← (「000」 단추 없음 — 12/15 시험)
  while (zeros >= 2) { keys.push("00"); zeros -= 2; }
  while (zeros >= 1) { keys.push("0"); zeros -= 1; }
  return keys;
}

/** 한국 날짜 YYYY-MM-DD */
export function kstDay(now = new Date()) {
  return new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

/** 결제일이 이번 달(한국)인가 — 아니면 결제 창 「현재 시간」 그대로(153OS 매출 동기화가 이번 달만 받음) */
export function isThisMonthKst(day, now = new Date()) {
  if (!day) return false;
  return String(day).slice(0, 7) === kstDay(now).slice(0, 7);
}

export function mmdd(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(day ?? ""));
  return m ? `${m[2]}/${m[3]}` : "";
}

export function won(n) {
  return Number(n ?? 0).toLocaleString("ko-KR");
}

/** 알림 · 기록에 쓰는 이름 — 첫 글자 + ○○ */
export function maskName(name) {
  const s = String(name ?? "").trim();
  return s ? `${[...s][0]}○○` : "회원";
}

export function last4(phone) {
  return String(phone ?? "").replace(/\D/g, "").slice(-4);
}

/** 브로제이 전화번호 칸은 010- 이 이미 있다 → 뒤 8자리만 */
export function phoneTail8(phone) {
  const d = String(phone ?? "").replace(/\D/g, "");
  return d.startsWith("010") ? d.slice(3) : d.slice(-8);
}

const isEmpty = (a) => !Array.isArray(a) || a.length === 0;

/**
 * DB 할 일(broj_entry_pending · kwsa_broj_pending · naver_broj_pending · 사진 수)을
 * 로봇이 할 일 목록으로 나눈다. desk 는 브로제이에 넣지 않고 기록만 한다.
 */
export function splitPending({ q, kwsa, naver, photos }) {
  const orders = Array.isArray(q?.orders) ? q.orders : [];
  const kRows = Array.isArray(kwsa?.rows) ? kwsa.rows : [];
  const nRows = Array.isArray(naver?.rows) ? naver.rows : [];
  const photoOn = q?.photo_enabled === true;
  const photoRows = photoOn && Array.isArray(photos) ? photos : [];
  return {
    orders: orders.filter((o) => isEmpty(o.desk)),
    orderDesk: orders.filter((o) => !isEmpty(o.desk)),
    cancels: Array.isArray(q?.cancels) ? q.cancels : [],
    refunds: Array.isArray(q?.refunds) ? q.refunds : [],
    kwsa: kRows.filter((r) => String(r.gender ?? "").trim() !== ""),
    kwsaDesk: kRows.filter((r) => String(r.gender ?? "").trim() === ""),
    naver: nRows.filter((r) => isEmpty(r.desk)),
    naverDesk: nRows.filter((r) => !isEmpty(r.desk)),
    photos: photoRows.filter((p) => p.r_photo_b64),
    withdraws: photoRows.filter((p) => p.r_withdraw === true),
  };
}

export function isIdle(s) {
  return (
    s.orders.length + s.orderDesk.length + s.cancels.length + s.refunds.length +
    s.kwsa.length + s.kwsaDesk.length + s.naver.length + s.naverDesk.length +
    s.photos.length + s.withdraws.length
  ) === 0;
}

/** 크롬 일이 있는가(desk · 취소 알림은 크롬 없이 끝난다) */
export function needsBrowser(s, { refundMode = "skip" } = {}) {
  return (
    s.orders.length + s.kwsa.length + s.naver.length + s.photos.length + s.withdraws.length +
    (refundMode === "auto" ? s.refunds.length : 0)
  ) > 0;
}

/**
 * 판매 한 건 — 앱 결제 · 네이버 결제 · 진흥회 3개월을 같은 모양으로.
 * dupMemo = 다시 시도(attempts ≥ 1)일 때 매출내역에서 찾는 글.
 */
export function toSaleJob(kind, row, now = new Date()) {
  if (kind === "kwsa") {
    return {
      kind,
      id: row.phone,
      member: { name: row.name, phone: row.phone, birth: row.birth ?? null, gender: row.gender },
      lines: [{
        product: row.product, start: row.start, end: row.end,
        price: row.list_price, discount: row.discount, amount: row.amount, custom: false, app_months: null,
      }],
      total: row.amount,
      method: "계좌이체",
      card: null,
      appr: null,
      payDay: null,
      memo: `${row.memo} · 클로드 없이 자동 입력`,
      customerNote: row.customer_note,
      dupMemo: "생활건강체육진흥회 3개월",
      attempts: Number(row.attempts ?? 0),
      checks: [],
    };
  }
  const paidDay = row.paid_day ?? null;
  const base = {
    kind,
    id: kind === "naver" ? row.id : row.order_id,
    member: row.member ?? {},
    lines: Array.isArray(row.lines) ? row.lines : [],
    total: Number(row.pay?.total ?? 0),
    payDay: isThisMonthKst(paidDay, now) ? String(paidDay).slice(0, 10) : null,
    paidDay,
    memo: `${row.memo} · 클로드 없이 자동 입력`,
    attempts: Number(row.attempts ?? 0),
    checks: Array.isArray(row.checks) ? row.checks : [],
  };
  if (kind === "naver") {
    return {
      ...base,
      method: "네이버페이",
      card: null,
      appr: null,
      customerNote: `마이복서153 앱 가입 · 네이버 예약 결제 ${mmdd(paidDay)}`,
      dupMemo: "네이버 예약 결제",
    };
  }
  return {
    ...base,
    method: "카드",
    card: cardName(row.pay?.card),
    appr: row.pay?.appr_num ?? null,
    customerNote: `마이복서153 앱 가입 · 앱 결제 ${mmdd(paidDay)}`,
    dupMemo: row.pay?.appr_num ? `승인번호 ${row.pay.appr_num}` : "마이복서153 앱 결제",
  };
}

/** 글 속 날짜를 모두 YYYY-MM-DD 로 (2026.12.12 · 2026-12-12 · 2026/12/12 · 26.12.12) */
export function datesIn(text) {
  const out = new Set();
  const re = /(\d{2,4})[.\-/년]\s?(\d{1,2})[.\-/월]\s?(\d{1,2})/g;
  let m;
  while ((m = re.exec(String(text ?? "")))) {
    let y = m[1];
    if (y.length === 2) y = `20${y}`;
    out.add(`${y}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`);
  }
  return out;
}

/**
 * 고객 줄 글에 계획의 줄들이 이미 있나 — 'all' · 'some' · 'none'.
 * 상품 이름이 있고 시작 · 끝 날짜가 줄 글에 있으면 있는 것으로 본다(월요일 실제 줄 글로 확인할 곳).
 */
export function existingCoverage(rowText, lines) {
  const text = String(rowText ?? "");
  const dates = datesIn(text);
  let hit = 0;
  for (const l of lines) {
    const named = l.product && text.includes(l.product);
    const dated = !l.start || (dates.has(String(l.start).slice(0, 10)) && (!l.end || dates.has(String(l.end).slice(0, 10))));
    if (named && dated) hit += 1;
  }
  if (lines.length > 0 && hit === lines.length) return "all";
  return hit > 0 ? "some" : "none";
}

/** 「결제하기」 · 「총 결제금액」 글에서 금액(원) 꺼내기 */
export function amountAfter(text, label) {
  const i = String(text ?? "").lastIndexOf(label);
  if (i < 0) return null;
  const m = /([\d,]{1,15})\s*원?/.exec(String(text).slice(i + label.length));
  return m ? Number(m[1].replace(/,/g, "")) : null;
}

/** 「검색 수: N」 */
export function searchCount(text) {
  const m = /검색\s*수\s*[:：]?\s*(\d+)/.exec(String(text ?? ""));
  return m ? Number(m[1]) : null;
}

/** 기록 한 줄 — 상품 · 기간 · 금액 · 결제수단 · 결제일 */
export function doneNote(job, { isNew = false } = {}) {
  const lines = job.lines
    .map((l) => `${l.product}${l.start ? ` ${l.start}~${l.end ?? ""}` : ""} ${won(l.amount)}`)
    .join(" / ");
  const pay = job.method === "카드" ? `${job.card} 승인 ${job.appr ?? "-"}` : job.method;
  const day = job.payDay ?? `현재 시간(원래 ${job.paidDay ?? "-"})`;
  const checks = job.checks.length ? ` · 확인: ${job.checks.join(" · ")}` : "";
  return `${lines} · 합계 ${won(job.total)}원 · ${pay} · 결제일 ${job.kind === "kwsa" ? "현재 시간" : day} · ${isNew ? "새 고객" : "기존 고객"} · 프로그램${checks}`;
}

/** 휴대폰 알림 글 — 넣은 것 · 데스크 · 실패가 있을 때만 */
export function summaryText(r) {
  const parts = [];
  if (r.done.length) parts.push(`넣음 ${r.done.length}건(${r.done.slice(0, 3).join(" · ")}${r.done.length > 3 ? " …" : ""})`);
  if (r.naver.length) parts.push(`네이버 결제 ${r.naver.length}명(${r.naver.slice(0, 3).join(" · ")})`);
  if (r.kwsa.length) parts.push(`진흥회 3개월 ${r.kwsa.length}명`);
  if (r.photos) parts.push(`출입문 사진 ${r.photos}장`);
  if (r.refunds) parts.push(`환불 기록 ${r.refunds}건`);
  if (r.desk.length) parts.push(`데스크 확인 ${r.desk.length}건(${r.desk.slice(0, 3).join(" · ")})`);
  if (r.failed.length) parts.push(`실패 ${r.failed.length}건(${r.failed.slice(0, 3).join(" · ")} — 다음 회차에 다시)`);
  if (r.extra.length) parts.push(...r.extra);
  if (r.locker) parts.push("락카 번호는 첫날 데스크에서 정해 주세요");
  return parts.join(" · ");
}

export function newResult() {
  return { done: [], naver: [], kwsa: [], desk: [], failed: [], skipped: 0, photos: 0, refunds: 0, extra: [], locker: false };
}

/** run_finish 결과 칸 — 0 은 뺀다 */
export function finishCounts(r) {
  const c = {
    done: r.done.length,
    skipped: r.skipped,
    desk: r.desk.length,
    failed: r.failed.length,
    kwsa: r.kwsa.length,
    naver: r.naver.length,
    photos: r.photos,
    refunds: r.refunds,
  };
  return Object.fromEntries(Object.entries(c).filter(([, v]) => v > 0));
}

/** 누르면 안 되는 단추 글 — 이 단어가 든 단추는 프로그램이 누르지 않는다(환불 단계의 「환불」만 예외) */
export const FORBIDDEN_BUTTONS = [
  "삭제", "수정", "홀딩", "OPEN", "문자", "쿠폰", "마일리지 사용", "결제 취소", "승인 취소",
  "전체동의", "전체 동의", "광고", "제어센터", "단말기 연동",
];

export function isForbiddenButton(label, { allowRefund = false } = {}) {
  const t = String(label ?? "").replace(/\s+/g, " ").trim();
  if (!allowRefund && t.includes("환불")) return true;
  return FORBIDDEN_BUTTONS.some((w) => t.includes(w));
}

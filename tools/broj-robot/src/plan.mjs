// 브로제이 입력 계획 — 화면을 만지지 않는 순수 함수들(시험 test/plan.test.mjs).
// 정본 지시문: docs/features/82-예약작업-지시문.md (클로드 예약 작업과 같은 규칙).

/**
 * 앱 결제 카드사 코드 → 브로제이 결제 창 카드사 이름.
 * 12/17 결제 창 카드사 목록(실제 화면 · 13곳 + 직접입력): 신한카드 · KB국민카드 · 삼성카드 · 현대카드 · 롯데카드 · 우리카드 ·
 * 하나카드 · NH농협카드 · BC카드 · 씨티카드 · 카카오뱅크 · 케이뱅크 · 토스뱅크.
 */
export const BROJ_CARD_LIST = [
  "신한카드", "KB국민카드", "삼성카드", "현대카드", "롯데카드", "우리카드", "하나카드",
  "NH농협카드", "BC카드", "씨티카드", "카카오뱅크", "케이뱅크", "토스뱅크",
];
const CARD_NAMES = {
  KB: "KB국민카드",
  KOOKMIN: "KB국민카드",
  HANA: "하나카드",
  KEB: "하나카드",
  WOORI: "우리카드",
  SAMSUNG: "삼성카드",
  HYUNDAI: "현대카드",
  SHINHAN: "신한카드",
  LOTTE: "롯데카드",
  BC: "BC카드",
  NH: "NH농협카드",
  NONGHYUP: "NH농협카드",
  CITI: "씨티카드",
  KAKAOBANK: "카카오뱅크",
  KBANK: "케이뱅크",
  TOSSBANK: "토스뱅크",
};

/**
 * 브로제이 목록에 있는 카드사 이름 — 목록에 없거나 코드가 비면 null.
 * null 이면 카드사 칸은 「선택」 그대로 두고 기록에 「카드사 확인」을 남긴다(12/17: 「직접입력」은 이름을 새로 만드는 창이 떠서 쓰지 않는다).
 */
export function cardName(code) {
  const raw = String(code ?? "").trim();
  if (!raw) return null;
  if (BROJ_CARD_LIST.includes(raw)) return raw; // 이미 브로제이 이름(시험 --probe-card=삼성카드)
  return CARD_NAMES[raw.toUpperCase()] ?? null;
}

/** 옵션 창 · 장바구니 글에서 「이용일 YYYY-MM-DD ~ YYYY-MM-DD」(첫 번째) — 없으면 null */
export function periodFrom(text) {
  const m = /이용일\s*[\n|]*\s*(\d{4}-\d{2}-\d{2})\s*[\n|]*\s*~\s*[\n|]*\s*(\d{4}-\d{2}-\d{2})/.exec(String(text ?? ""));
  return m ? { start: m[1], end: m[2] } : null;
}

/** 정가 칸 글(예 「50,000」)을 숫자로 */
export function wonNumber(text) {
  const d = String(text ?? "").replace(/[^\d]/g, "");
  return d ? Number(d) : null;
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

/**
 * 결제창에서 고를 결제일 — null 이면 결제창 「현재 시간」 그대로.
 * 오늘 결제는 null(12/17: 당일 결제인데도 결제일을 바꾸려다 결제일 단계에서 막혔다) · 이번 달 지난 날만 달력에서 고른다 · 지난달은 null.
 */
export function payDayFor(paidDay, now = new Date()) {
  if (!paidDay || !isThisMonthKst(paidDay, now)) return null;
  const d = String(paidDay).slice(0, 10);
  return d === kstDay(now) ? null : d;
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

/** 전화번호 11자리(숫자만) — 010 으로 시작하는 11자리가 아니면 null */
export function phoneDigits11(phone) {
  const d = String(phone ?? "").replace(/\D/g, "");
  return /^010\d{8}$/.test(d) ? d : null;
}

/** 브로제이 전화번호 칸에 보이는 모양 — 010-1234-5678 (12/15 실제 화면: 칸 글을 다 골라 11자리를 치면 이렇게 바뀐다) */
export function phoneDashed(phone) {
  const d = phoneDigits11(phone);
  return d ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : null;
}

/** 브로제이 전화번호 칸은 010- 이 이미 있다 → 뒤 8자리만 (예전 · 클로드 로봇 지시문 방식 — 프로그램은 phoneDigits11 을 쓴다) */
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
    // 홀딩(문서 82 5-5) — 앱에서 승인한 홀딩. hold_enabled 가 꺼져 있으면 DB 가 비워 준다
    holds: (Array.isArray(q?.holds) ? q.holds : []).filter((h) => h && isEmpty(h.desk)),
    holdDesk: (Array.isArray(q?.holds) ? q.holds : []).filter((h) => h && !isEmpty(h.desk)),
    // 양도(12/17) — 앱에서 승인한 양도. transfer_enabled 가 꺼져 있으면 DB 가 비워 준다
    transfers: (Array.isArray(q?.transfers) ? q.transfers : []).filter((t) => t && isEmpty(t.desk)),
    transferDesk: (Array.isArray(q?.transfers) ? q.transfers : []).filter((t) => t && !isEmpty(t.desk)),
  };
}

export function isIdle(s) {
  return (
    s.orders.length + s.orderDesk.length + s.cancels.length + s.refunds.length +
    s.kwsa.length + s.kwsaDesk.length + s.naver.length + s.naverDesk.length +
    s.photos.length + s.withdraws.length + (s.holds?.length ?? 0) + (s.holdDesk?.length ?? 0) +
    (s.transfers?.length ?? 0) + (s.transferDesk?.length ?? 0)
  ) === 0;
}

/** 크롬 일이 있는가(desk · 취소 알림은 크롬 없이 끝난다) */
export function needsBrowser(s, { refundMode = "skip" } = {}) {
  return (
    s.orders.length + s.kwsa.length + s.naver.length + s.photos.length + s.withdraws.length + (s.holds?.length ?? 0) +
    (s.transfers?.length ?? 0) + (refundMode === "auto" ? s.refunds.length : 0)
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
    payDay: payDayFor(paidDay, now),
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
    cardCode: row.pay?.card ?? null,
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

/**
 * 글자 앞의 금액 — 장바구니 단추는 「₩580,000 결제하기」처럼 금액이 앞에 붙는다(12/17: amountAfter 로 읽으면 늘 빈 값이라
 * 장바구니 합계 확인이 한 번도 안 돌았다).
 */
export function amountBefore(text, label) {
  const s = String(text ?? "");
  const i = s.lastIndexOf(label);
  if (i < 0) return null;
  const m = /([\d,]{1,15})[^\d]*$/.exec(s.slice(0, i));
  return m ? Number(m[1].replace(/,/g, "")) : null;
}

/** 「검색 수: N」 */
export function searchCount(text) {
  const m = /검색\s*수\s*[:：]?\s*(\d+)/.exec(String(text ?? ""));
  return m ? Number(m[1]) : null;
}

/**
 * 고객 검색 결과를 믿어도 되나(12/28) — 「검색 수」가 바뀌기 전 전체 인원(734명)을 「같은 번호」로 세던 것을 막는다.
 * count = 검색 수 · matched = 그 번호가 보이는 줄 수 · stableMs = 같은 값이 이어진 시간.
 * 1명: 그 번호 줄이 보여야 · 여럿: 모든 줄이 그 번호여야 · 0명: 3초 이어져야(잠깐 비었을 때 새 고객으로 잘못 등록하지 않게).
 */
export function searchSettled({ count, matched, stableMs }) {
  if (count == null) return false;
  if (count === 0) return stableMs >= 3000;
  return matched >= count && stableMs >= 500;
}

/** 기록 한 줄 — 상품 · 기간 · 금액 · 결제수단 · 결제일 */
export function doneNote(job, { isNew = false } = {}) {
  const lines = job.lines
    .map((l) => `${l.product}${l.start ? ` ${l.start}~${l.end ?? ""}` : ""} ${won(l.amount)}`)
    .join(" / ");
  const cardTxt = job.card ?? `카드사 확인(코드 ${job.cardCode || "없음"})`;
  const pay = job.method === "카드" ? `${cardTxt} 승인 ${job.appr ?? "-"}` : job.method;
  const day = job.payDay ?? `현재 시간(원래 ${job.paidDay ?? "-"})`;
  const checks = job.checks.length ? ` · 확인: ${job.checks.join(" · ")}` : "";
  return `${lines} · 합계 ${won(job.total)}원 · ${pay} · 결제일 ${job.kind === "kwsa" ? "현재 시간" : day} · ${isNew ? "새 고객" : "기존 고객"} · 프로그램${checks}`;
}

/** 휴대폰 알림 글 — 넣은 것 · 데스크 · 실패가 있을 때만 */
export function summaryText(r, { handoff = false } = {}) {
  const parts = [];
  if (r.done.length) parts.push(`넣음 ${r.done.length}건(${r.done.slice(0, 3).join(" · ")}${r.done.length > 3 ? " …" : ""})`);
  if (r.naver.length) parts.push(`네이버 결제 ${r.naver.length}명(${r.naver.slice(0, 3).join(" · ")})`);
  if (r.kwsa.length) parts.push(`진흥회 3개월 ${r.kwsa.length}명`);
  if (r.holds.length) parts.push(`홀딩 ${r.holds.length}건(${r.holds.slice(0, 3).join(" · ")})`);
  if (r.transfers?.length) parts.push(`양도 ${r.transfers.length}건(${r.transfers.slice(0, 3).join(" · ")}) — 양도 수수료는 데스크에서 받아 주세요`);
  if (r.photos) parts.push(`출입문 사진 ${r.photos}장`);
  if (r.refunds) parts.push(`환불 기록 ${r.refunds}건`);
  if (r.desk.length) parts.push(`데스크 확인 ${r.desk.length}건(${r.desk.slice(0, 3).join(" · ")})`);
  if (r.failed.length) {
    const next = handoff ? "클로드 크롬이 바로 이어서 넣어요 · 끝나면 다시 알려 드려요" : "다음 회차에 다시";
    parts.push(`실패 ${r.failed.length}건(${r.failed.slice(0, 3).join(" · ")} — ${next})`);
  }
  if (r.extra.length) parts.push(...r.extra);
  if (r.locker) parts.push("락카 번호는 첫날 데스크에서 정해 주세요");
  return parts.join(" · ");
}

export function newResult() {
  return { done: [], naver: [], kwsa: [], holds: [], transfers: [], desk: [], failed: [], skipped: 0, photos: 0, refunds: 0, extra: [], locker: false };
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
    holds: r.holds.length,
    transfers: r.transfers?.length ?? 0,
    photos: r.photos,
    refunds: r.refunds,
  };
  return Object.fromEntries(Object.entries(c).filter(([, v]) => v > 0));
}

/** 누르면 안 되는 단추 글 — 이 단어가 든 단추는 프로그램이 누르지 않는다(환불 단계의 「환불」만 예외) */
export const FORBIDDEN_BUTTONS = [
  "삭제", "수정", "홀딩", "양도", "양수인", "OPEN", "문자", "쿠폰", "마일리지 사용", "결제 취소", "승인 취소",
  "전체동의", "전체 동의", "광고", "제어센터", "단말기 연동",
];

export function isForbiddenButton(label, { allowRefund = false, allowHold = false, allowTransfer = false } = {}) {
  const t = String(label ?? "").replace(/\s+/g, " ").trim();
  if (!allowRefund && t.includes("환불")) return true;
  // 홀딩 단계(문서 82 5-5)의 「홀딩하기」만 예외 — 「홀딩 취소」 · 그 밖의 홀딩 단추는 늘 막는다
  if (allowHold && t === "홀딩하기") return false;
  // 양도 단계(12/17)의 「양도하기」만 예외 — 「계약서 작성 후 양도」 · 양도 취소 같은 단추는 늘 막는다
  if (allowTransfer && t === "양도하기") return false;
  return FORBIDDEN_BUTTONS.some((w) => t.includes(w));
}

// ── 홀딩(문서 82 5-5) ────────────────────────────────────────────

/** YYYY-MM-DD 에 날 더하기 */
export function addDays(ymd, n) {
  const d = new Date(`${String(ymd).slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + Number(n));
  return d.toISOString().slice(0, 10);
}

/**
 * 홀딩 창 1단계 글에서 상품 묶음 읽기 — 「멤버십」 · 「락커」 · 「대여권」 제목 아래
 * 상품마다 「지금 시작 ~ 지금 끝 … ↳ 시작 ~ 새 끝」 날짜 두 쌍(12/15 시험 화면).
 */
export function parseHoldProducts(text) {
  const lines = String(text ?? "").split(/\n/).map((l) => l.trim()).filter(Boolean);
  const kinds = { "멤버십": "membership", "락커": "locker", "대여권": "sportswear" };
  const out = [];
  let kind = null;
  for (const l of lines) {
    if (kinds[l]) { kind = kinds[l]; continue; }
    const m = /(\d{4}-\d{2}-\d{2})\s*~\s*(\d{4}-\d{2}-\d{2})/.exec(l);
    if (!m || !kind) continue;
    const last = out[out.length - 1];
    if (last && last.kind === kind && !last.newEnd) { last.newEnd = m[2]; continue; }
    out.push({ kind, start: m[1], end: m[2], newEnd: null });
  }
  return out;
}

/** 홀딩 표 줄들(줄마다 innerText)에 같은 시작일 · 같은 일수 줄이 이미 있나(데스크가 먼저 넣었으면 skipped) */
export function holdAlreadyIn(rows, start, days) {
  return (rows ?? []).some((r) => {
    const cells = String(r).split(/[\t\n]+/).map((c) => c.trim());
    return cells.includes(String(start)) && cells.some((c) => c === String(days) || c === `${days}일`);
  });
}

/** 홀딩 기록 한 줄 */
export function holdNote(h, items, mem) {
  const names = { membership: "수강권", locker: "락커", sportswear: "운동복" };
  const what = items.map((k) => names[k] ?? k).join(" · ");
  const memTxt = mem ? ` · 수강권 끝 ${mem.end}→${mem.newEnd}` : "";
  return `${h.kind_label} ${h.days}일 · ${h.start}~${h.end} · ${what}${memTxt} · 프로그램`;
}

// ── 양도(12/17 · 문서 82 「양도 자동 입력」) ─────────────────────────

/**
 * 양도 표에 이미 넣은 줄이 있나 — 같은 양수인 이름 · 같은 날(처리일시 YYYY-MM-DD).
 * 앞 회차가 저장은 했는데 확인에서 막혔을 때 두 번 넣지 않게.
 */
export function transferAlreadyIn(rows, toName, day) {
  const name = String(toName ?? "").trim();
  if (!name) return false;
  return (rows ?? []).some((r) => String(r).includes(name) && String(r).includes(String(day).slice(0, 10)));
}

/** 양도 기록 한 줄 — 「1개월 주3회 기간권 8일 → 황○○(4723) 2027-03-27~04-03 · 프로그램」 */
export function transferNote(t, items, toName) {
  const who = `${maskName(toName || t?.to?.name)}(${last4(t?.to?.phone)})`;
  const what = (items ?? []).map((i) => `${String(i.product ?? "").replace(/^153복싱짐\s*/, "")} ${i.days}일${i.newStart ? ` ${i.newStart}~${String(i.newEnd ?? "").slice(5)}` : ""}`);
  return `양도 ${what.join(" / ") || "수강권"} → ${who} · 양도 비용 0원(수수료는 데스크) · 프로그램`;
}

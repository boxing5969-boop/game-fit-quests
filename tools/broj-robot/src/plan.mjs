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

/**
 * 우리가 모르는 옵션 — 하나라도 있으면 아무것도 하지 않는다(12/30: 「--dry」 같은 오타가 진짜 회차로 돌던 것).
 */
const KNOWN_ARGS = /^--(dry-run|show|no-pull|again|rental-sync|selftest|probe-lists|probe-all|(only|steps|probe|probe-[a-z]+)=.*)$/s;
export function strangeArgs(args) {
  return (args ?? []).filter((a) => !KNOWN_ARGS.test(String(a)));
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

/** 지난달 결제를 그날로 적어도 되는 날 수 — 153OS 매출 동기화는 밤 00:05 에 「이번 결산월 + 최근 3일」을 받는다 → 오늘 넣으면 그제까지 들어간다 */
export const PAY_BACK_DAYS = 2;

/** 두 날(YYYY-MM-DD) 사이의 날 수 */
export function daysBetween(a, b) {
  return Math.round((Date.parse(`${String(b).slice(0, 10)}T00:00:00Z`) - Date.parse(`${String(a).slice(0, 10)}T00:00:00Z`)) / 86400e3);
}

/**
 * 결제창에서 고를 결제일 — null 이면 결제창 「현재 시간」 그대로.
 * 오늘 결제는 null(12/17: 당일 결제인데도 결제일을 바꾸려다 결제일 단계에서 막혔다) · 이번 달 지난 날은 달력에서 고른다.
 * 12/30: 말일 밤 결제를 1일 아침에 넣으면 「현재 시간」이 되어 매출이 다음 달로 갔다 → 이틀 안이면 지난달이라도 그날로(달력을 한 달 앞으로).
 */
export function payDayFor(paidDay, now = new Date()) {
  const d = String(paidDay ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const today = kstDay(now);
  if (d >= today) return null;
  if (isThisMonthKst(d, now)) return d;
  return daysBetween(d, today) <= PAY_BACK_DAYS ? d : null;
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

/** 알림 · 기록 글에서 전화번호를 뒤 4자리만 — 오류 글에 번호가 통째로 실려 휴대폰 알림에 뜨던 것(12/30) */
export function scrub(text) {
  return String(text ?? "")
    .replace(/(?<!\d)01\d[-\s]?\d{3,4}[-\s]?(\d{4})(?!\d)/g, "…$1")
    // 화면 찾기 오류 글에는 번호가 정규식 모양(010[-\s]?1234[-\s]?5678)으로 실린다
    .replace(/(?<!\d)01\d\[[^\]]{1,12}\][?*]?\d{3,4}\[[^\]]{1,12}\][?*]?(\d{4})(?!\d)/g, "…$1");
}

/** 오류 글 — 첫 줄만(Playwright 는 뒤에 화면 조각 · 찾던 글을 길게 붙인다) · 번호는 가림 */
export const errText = (e) => scrub(String(e?.message ?? e ?? "").split("\n")[0]);

/** 무엇을 기다리다 막혔나 — 로그에만(Playwright 는 둘째 줄에 적는다). 번호 · 회원 이름은 가린다. 첫 줄만 남기면 「locator.click: Timeout」뿐이라 어느 단추인지 몰랐다(12/31) */
export function errMore(e, names = []) {
  const line = String(e?.message ?? "").split("\n").slice(1).map((x) => x.trim()).find((x) => /waiting for|locator|getBy/i.test(x)) ?? "";
  return names.map((n) => String(n ?? "").trim()).filter((n) => n.length >= 2).reduce((t, n) => t.split(n).join(maskName(n)), scrub(line)).slice(0, 200);
}

/**
 * 「두 번 넣을까 봐 · 다른 분에게 넣을까 봐」 멈춘 까닭 — 이런 실패는 클로드 크롬 대타에게 넘기지 않는다(12/31 · DB broj_claude_handoff 와 같은 글).
 * 대타의 지시문(12/14 판)에는 「데스크가 먼저 넣은 것」 확인이 없어, 넘기면 바로 그 두 번 넣기가 된다. 로봇이 20분 뒤 다시 하고 세 번이면 데스크로 간다.
 */
export const SAFETY_STOP = /두 번 넣지 않게|누가 넣은 것인지|단말기 연동결제|못 만듦|누르지 않고 멈춤|매출내역 확인|고객 찾기|고객 창|다른 고객/;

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

/** 화면에서 찾을 때 — 010-1234-5678 · 01012345678 둘 다(뒤 4자리만 같은 다른 회원을 잡지 않게 · 12/30) */
export function phoneRegex(phone) {
  const d = String(phone ?? "").replace(/\D/g, "");
  const m = /^(01\d)(\d{3,4})(\d{4})$/.exec(d);
  return m ? new RegExp(`(?<!\\d)${m[1]}[-\\s]?${m[2]}[-\\s]?${m[3]}(?!\\d)`) : new RegExp(`(?<!\\d)${d || "(?!)"}(?!\\d)`);
}

/**
 * 그 결제만의 번호 — 결제 메모 끝에 「입력번호 ab12cd34」로 남긴다(12/30).
 * 예전엔 다시 시도할 때 「네이버 예약 결제」 · 「마이복서153 앱 결제」 같은 흔한 글로 매출내역을 찾아서,
 * 같은 달에 산 다른 결제를 이번 것으로 보고 「이미 있음」으로 넘길 수 있었다.
 */
export function entryCode(kind, row) {
  if (kind === "kwsa") return `K${String(row?.start ?? "").replace(/\D/g, "").slice(2)}${last4(row?.phone)}`;
  const id = String((kind === "naver" ? row?.id : row?.order_id) ?? "").replace(/[^0-9a-z]/gi, "").toLowerCase();
  return id.slice(0, 8);
}

const isEmpty = (a) => !Array.isArray(a) || a.length === 0;

/**
 * DB 할 일(broj_entry_pending · kwsa_broj_pending · naver_broj_pending · 사진 수)을
 * 로봇이 할 일 목록으로 나눈다. desk 는 브로제이에 넣지 않고 기록만 한다.
 */
export function splitPending({ q, kwsa, naver, photos }) {
  const orders = (Array.isArray(q?.orders) ? q.orders : []).filter(Boolean);
  const kRows = (Array.isArray(kwsa?.rows) ? kwsa.rows : []).filter(Boolean);
  const nRows = (Array.isArray(naver?.rows) ? naver.rows : []).filter(Boolean);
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

/** 전에 넣어 본 적이 있나 — 관리자 「다시 시도」는 attempts 를 0 으로 돌리지만 지난 기록(last_note)은 남는다(12/30: 0 만 보고 매출 확인을 건너뛰면 두 번 넣는다) */
const triedBefore = (row) => Number(row.attempts ?? 0) >= 1 || Boolean(String(row.last_note ?? "").trim());

/** 결제 메모 — 예전 끝말(「클로드 없이 자동 입력」)을 입력번호로 바꿔 길이를 그대로 뒀다(브로제이 메모 칸이 받아 준 것을 본 길이 · 12/30) */
const memoWithCode = (memo, code) => (code ? `${memo} · 입력번호 ${code}` : `${memo} · 자동 입력`);

/** 매출내역에서 이 결제를 찾는 글들 — 입력번호(이 프로그램) · DB 가 만든 메모 그대로(클로드 크롬이 넣은 것 · 날짜 · 시각이 들어 있다) · 승인번호 */
const needles = (code, ...more) => [code ? `입력번호 ${code}` : null, ...more]
  .map((x) => String(x ?? "").replace(/\s+/g, " ").trim()).filter((x) => x.length >= 6);

/** 로봇(프로그램 · 클로드)이 남긴 매출 메모인가 — 「자동 입력」만으로는 보지 않는다(데스크가 「로봇 자동 입력 안 돼서 직접 넣음」이라고 적으면 로봇 것으로 읽혔다) */
const ROBOT_MEMO = /입력번호 |마이복서153 (앱 결제|데스크 확인|진흥회 명단)/;

/**
 * 사람이 확인해 달라고 데스크로 넘기는 까닭(12/30). 관리자가 그 글을 보고 「다시 시도」를 누르면 그 확인 하나만 건너뛴다 —
 * 다른 까닭(화면 막힘 · 성별 없음)으로 누른 「다시 시도」가 이 확인까지 끄지 않게, 기록 글에 그 말이 들어 있을 때만.
 */
export const ASK = {
  twin: "같은 금액 매출이 이미 있음",
  goods: "데스크에서 따로 넣은 매출이 있음",
  near: "비슷한 이용권이 이미 있음",
  twice: "다른 앱 결제로 이미 들어 있음",
  part: "금액이 달라 일부만 들어간 것일 수 있음",
  unknown: "들어갔는지 확인 못 함",
  follow: "어디에 이어 넣을지 정해야 함",
  cancel: "취소분이 브로제이에 남아 있을 수 있음", // DB broj_entry_pending 이 적는 글 — 확인한 것을 다음 기록에도 이어 적으려고(12/30)
};
const RETRIED = /다시 시도\(/;
const askedIn = (row) => { const n = String(row?.last_note ?? ""); return RETRIED.test(n) ? Object.keys(ASK).filter((k) => n.includes(ASK[k])) : []; };
/** 그때 사람이 본 데스크 매출 수 — 「다시 시도」를 누른 뒤 화면이 막힌 사이 데스크가 또 넣었으면(수가 늘었으면) 다시 묻는다. 안 적혀 있으면 null */
const askedHandIn = (row) => { const m = [...String(row?.last_note ?? "").matchAll(/데스크 매출 (\d+)건/g)].map((x) => Number(x[1])); return m.length ? Math.max(...m) : null; };
/** 확인을 마친 건이 다시 막히면 그 확인을 기록에 이어 적는다 — 막힌 글이 앞 글을 덮어 다음 회차에 또 묻지 않게 */
export const carryAsk = (job) => (job.asked?.length ? ` · 확인됨: ${job.asked.map((k) => ASK[k]).join(" / ")}${job.askedHand ? ` · 데스크 매출 ${job.askedHand}건` : ""} · 다시 시도(앞에서 확인)` : "");

/** 고객 정보에 안 보일 수 있는 줄 — 글러브 · 붕대, 락커(번호를 안 정하면 「미배정 락커」로 고객 창에만 나온다) */
export const unseen = (l) => !l.start || l.type === "락커";

/** 결제한 날 며칠 전부터 데스크 매출을 볼까 — 데스크가 먼저 넣고 회원이 나중에 앱에서 결제하기도 한다 */
const HAND_DAYS = 3;
const nearDays = 7;

/**
 * 데스크가 손으로 먼저 넣은 것 같은 매출(12/30) — 로봇 메모가 없는 주문 가운데 { why: 'twin' 같은 금액 · 'goods' 용품만 산 결제인데 금액이 다름, order }.
 * 앱 결제가 들어오면 관리자에게도 「브로제이에 입력해 주세요」 알림이 가서 손으로 먼저 넣는 일이 있다(PT 두 건 — 둘 다 금액이 앱과 달랐다).
 * 글러브 · 붕대, 그리고 번호를 안 정한 락커는 고객 정보에 안 보여 이용권으로는 알아볼 수 없다 → 그런 것만 산 결제는 금액이 달라도 묻는다.
 * 다만 금액이 너무 다르면(수강권 180,000 · 음료 5,000) 이 결제를 손으로 넣은 것일 수 없으니 묻지 않는다 — 결제액의 절반 ~ 정가의 한 배 반까지만(12/31).
 * n = 그런 데스크 매출 수(확인한 뒤에 늘었는지 보려고 · 용품은 금액이 다른 것까지 센다 — 확인한 뒤 데스크가 정가로 넣으면 같은 금액은 안 늘어 또 넣었다)
 */
export function deskTwin(orders, job) {
  const total = Number(job.total);
  if (!(total > 0)) return null;
  const from = job.paidDay ? addDays(job.paidDay, -HAND_DAYS) : "";
  const blind = (job.lines ?? []).every(unseen);
  const most = Math.max(total, (job.lines ?? []).reduce((n, l) => n + Number(l.price ?? l.amount ?? 0), 0)) * 1.5;
  const like = (orders ?? []).filter((o) => o.paid > 0 && !ROBOT_MEMO.test(String(o.memo)) && (!from || !o.at || o.at >= from)
    && (o.paid === total || (blind && o.paid >= total / 2 && o.paid <= most)));
  if (!like.length) return null;
  const same = like.find((o) => o.paid === total);
  return { why: same ? "twin" : "goods", order: same ?? like[0], n: like.length };
}

/** 이 금액 매출이 몇 건인가(로봇 · 데스크 모두 · 결제한 날 사흘 전부터) — 같은 상품을 여러 번 산 결제가 다 들어갔는지 세려고 */
export function sameSales(orders, job) {
  const from = job.paidDay ? addDays(job.paidDay, -HAND_DAYS) : "";
  return (orders ?? []).filter((o) => o.paid === Number(job.total) && (!from || !o.at || o.at >= from)).length;
}

/**
 * 시작일이 며칠 다른 같은 이용권(12/30) — 데스크가 하루 이틀 다르게 넣었으면 기간이 안 같아 「이미 있음」으로 안 보인다.
 * 같은 종류 · 같은 상품(락커는 이름이 없어 종류만)이고 시작일이 7일 안쪽인 살아 있는 이용권. 기간이 똑같은 것은 coverage 가 본다.
 * 이름이 달라도 종류가 같고 시작 · 끝이 하루 안이면 같은 것으로 묻는다 — 데스크가 「운동복 1개월」을 석 달로 늘려 넣는 일이 있다(예약권 PT 는 뺀다).
 */
export function nearPass(lines, tickets) {
  for (const l of lines ?? []) {
    if (!l.start) continue;
    const type = !l.type || l.type === "수강권" ? "멤버십" : l.type;
    const [s, e] = [String(l.start).slice(0, 10), String(l.end ?? "").slice(0, 10)];
    const name = String(l.product ?? "").replace(/\s+/g, " ").trim();
    const t = (tickets ?? []).find((x) => x.type === type && alive(x) && x.start && (type === "락커" || x.name === name
      ? Math.abs(daysBetween(x.start, s)) <= nearDays && !(x.start === s && (!e || x.end === e))
      : type !== "예약권" && Boolean(e && x.end) && Math.abs(daysBetween(x.start, s)) <= 1 && Math.abs(daysBetween(x.end, e)) <= 1));
    if (t) return { line: l, ticket: t };
  }
  return null;
}

/**
 * 고객 정보에 보이는 이용권이 「다른 결제」로 로봇이 넣은 것인가(12/30) — 같은 상품을 같은 날 두 번 샀거나, 취소하고 다시 산 경우.
 * 그때 「이미 있음」으로 넘기면 두 번째 결제가 빠지고, 첫 결제를 환불하면 수강권이 사라진다.
 * 마일리지를 쓰거나 상품 하나를 빼고 다시 사면 금액이 다르다 → 결제한 날 앞뒤 14일의 로봇 매출이면 금액이 달라도 묻는다.
 */
export function otherPayment(orders, job) {
  const mine = (o) => job.dupNeedles.some((n) => String(o.memo).includes(n));
  if ((orders ?? []).some((o) => o.paid === Number(job.total) && !ROBOT_MEMO.test(String(o.memo)))) return null; // 데스크가 넣은 것이 따로 있다
  const from = job.paidDay ? addDays(job.paidDay, -14) : "";
  return (orders ?? []).find((o) => ROBOT_MEMO.test(String(o.memo)) && !mine(o) && (o.paid === Number(job.total) || !from || !o.at || o.at >= from)) ?? null;
}

/** 진흥회 3개월은 석 달에 한 번 — 이미 넣은 것이 있으면(명단에서 빼고 시작일을 바꿔 다시 넣은 경우) 다시 넣지 않는다.
 *  석 달을 마치고 다시 등록한 것(앞 매출에서 80일 넘게 뒤에 시작)은 새 결제다 — 예전엔 「날짜만 고쳐 주세요」로 넘겨 162,000원이 빠질 뻔했다(12/31) */
export function kwsaAgain(orders, job) {
  if (job.kind !== "kwsa") return null;
  const start = job.lines?.[0]?.start;
  return (orders ?? []).find((o) => o.paid === Number(job.total) && /진흥회/.test(String(o.memo)) && !(o.at && start && daysBetween(o.at, start) >= 80)) ?? null;
}

/** 장바구니 글이 계획과 다른 점 하나 — 없으면 null: 상품 이름 · 기간 · 줄 수 · 결제하기 금액 */
export function cartProblem(text, job) {
  const flat = String(text ?? "").replace(/\s+/g, " ");
  for (const l of job.lines) {
    if (!flat.includes(String(l.product).replace(/\s+/g, " "))) return `없는 줄: ${l.product}`;
    // 기간이 있는 줄은 장바구니에도 그 시작 · 끝이 보여야 한다(12/17 — 옵션 창에서 바꾼 날짜가 실제로 들어갔는지)
    if (l.start && !flat.includes(String(l.start).slice(0, 10))) return `${l.product} 시작 ${l.start} 가 장바구니에 없음`;
    if (l.end && !flat.includes(String(l.end).slice(0, 10))) return `${l.product} 끝 ${l.end} 가 장바구니에 없음`;
  }
  // 장바구니 줄 수 = 계획 줄 수(멤버십은 한 장바구니에 하나만 담긴다 — 두 번째를 담으면 앞의 것이 바뀐다 · 12/17 화면)
  const n = /장바구니\s*(\d+)/.exec(String(text ?? ""));
  if (!n) return "장바구니 줄 수를 못 읽음";
  if (Number(n[1]) !== job.lines.length) return `장바구니 ${n[1]}줄 ≠ 계획 ${job.lines.length}줄`;
  const pay = amountBefore(text, "결제하기");
  if (pay !== Number(job.total)) return pay == null ? "결제하기 금액을 못 읽음" : `결제하기 ${pay} ≠ ${job.total}`;
  return null;
}

/**
 * 매출내역을 몇 달 앞까지 볼까(12/30) — 매출내역 화면은 이번 달만 보여서, 1일이 되면 말일에 넣은 결제를 못 보고 또 넣을 수 있었다.
 * 결제한 달 · 지난번에 누른 달까지, 월초(7일까지)에는 늘 지난달까지. 최대 3달.
 */
export function monthsBack(days, now = new Date()) {
  const today = kstDay(now);
  const no = (d) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7));
  const far = (days ?? []).filter((d) => /^\d{4}-\d{2}/.test(String(d ?? ""))).map((d) => no(today) - no(String(d)));
  return Math.min(3, Math.max(0, Number(today.slice(8, 10)) <= 7 ? 1 : 0, ...far));
}

/** 「2026-12-01 ~ 2026-12-31」의 한 달 앞이 「2026-11-01 ~ 2026-11-30」인가 — 화면이 정말 앞 달로 넘어갔나 */
export function isMonthBefore(was, now) {
  const m = (t) => /^\s*(\d{4}-\d{2})-\d{2}\s*~/.exec(String(t ?? ""))?.[1] ?? null;
  return Boolean(m(was) && m(now)) && addMonths(`${m(was)}-01`, -1).slice(0, 7) === m(now);
}

/**
 * 매출내역 주문들(tap.ordersFrom) 가운데 이 결제가 이미 있나.
 * 다른 결제의 입력번호가 적힌 주문은 아니다 — 네이버는 예약번호가 없으면 같은 날 확인한 두 건의 메모가 똑같아, 둘째가 「이미 있음」으로 빠졌다(12/30).
 * (진흥회 입력번호는 시작일이 들어 있어, 시작일만 바꿔 다시 넣은 것을 알아보려고 빼지 않는다)
 */
export function findOrder(orders, job) {
  const others = (o) => { const m = /입력번호 ([0-9A-Za-z]+)/.exec(String(o.memo)); return Boolean(m && job.kind !== "kwsa" && job.code && m[1] !== job.code); };
  return (orders ?? []).find((o) => !others(o) && job.dupNeedles.some((n) => String(o.memo).includes(n))) ?? null;
}

/** 앱 이름과 브로제이 이름이 서로 다른 사람 것인가(부모 번호로 가입한 자녀 등) — 빈칸 · 괄호는 빼고, 한쪽이 다른 쪽을 품으면(홍길동 · 홍길동A) 같은 사람으로 본다 */
export function otherName(app, broj) {
  const n = (v) => String(v ?? "").replace(/[\s()·.,_-]/g, "").toLowerCase();
  const [a, b] = [n(app), n(broj)];
  return Boolean(a && b) && !a.includes(b) && !b.includes(a);
}

/**
 * 판매 한 건 — 앱 결제 · 네이버 결제 · 진흥회 3개월을 같은 모양으로.
 * dupNeedles = 다시 시도(attempts ≥ 1)일 때 매출내역에서 찾는 글들.
 */
export function toSaleJob(kind, row, now = new Date()) {
  if (kind === "kwsa") {
    return {
      kind,
      id: row.phone,
      member: { name: row.name, phone: row.phone, birth: row.birth ?? null, gender: row.gender },
      lines: [{
        type: "멤버십", product: row.product, start: row.start, end: row.end,
        price: row.list_price, discount: row.discount, amount: row.amount, custom: false, app_months: null,
      }],
      total: row.amount,
      method: "계좌이체",
      card: null,
      appr: null,
      payDay: null,
      memo: memoWithCode(row.memo, entryCode(kind, row)),
      customerNote: row.customer_note,
      dupNeedles: needles(entryCode(kind, row), row.memo),
      code: entryCode(kind, row),
      attempts: Number(row.attempts ?? 0),
      tried: triedBefore(row),
      asked: askedIn(row),
      askedHand: askedHandIn(row),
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
    memo: memoWithCode(row.memo, entryCode(kind, row)),
    code: entryCode(kind, row),
    attempts: Number(row.attempts ?? 0),
    tried: triedBefore(row),
    asked: askedIn(row),
    askedHand: askedHandIn(row),
    samePaid: Number(row.same_paid ?? 0) || 0, // 같은 회원이 이틀 안에 같은 상품을 산 다른 앱 결제 가운데 브로제이에 있다고 적힌 수(DB)
    checks: Array.isArray(row.checks) ? row.checks : [],
  };
  if (kind === "naver") {
    return {
      ...base,
      method: "네이버페이",
      card: null,
      appr: null,
      customerNote: `마이복서153 앱 가입 · 네이버 예약 결제 ${mmdd(paidDay)}`,
      dupNeedles: needles(entryCode(kind, row), row.memo),
    };
  }
  return {
    ...base,
    method: "카드",
    card: cardName(row.pay?.card),
    cardCode: row.pay?.card ?? null,
    appr: row.pay?.appr_num ?? null,
    customerNote: `마이복서153 앱 가입 · 앱 결제 ${mmdd(paidDay)}`,
    dupNeedles: needles(entryCode(kind, row), row.memo, row.pay?.appr_num ? `승인번호 ${row.pay.appr_num}` : null),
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
 * 고객 줄 글에 계획의 줄들이 이미 있나 — 'all' · 'some' · 'none'. (브로제이 데이터를 못 읽을 때만 쓰는 예전 방식 — 평소엔 tap.coverage)
 * 상품 이름 바로 뒤에 붙은 「시작 ~ 끝」과 견준다. 12/30: 줄 전체에서 날짜를 모으면 다른 상품의 날짜(끝난 운동복 · 새 수강권)와 섞여
 * 없는 것을 「이미 있음」으로 봤다.
 */
export function existingCoverage(rowText, lines) {
  const text = String(rowText ?? "").replace(/\s+/g, " ");
  const d = (v) => String(v).slice(0, 10);
  let hit = 0;
  for (const l of lines) {
    const name = String(l.product ?? "").replace(/\s+/g, " ").trim();
    if (!name) continue;
    if (!l.start) { if (text.includes(name)) hit += 1; continue; }
    for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + 1)) {
      const m = /^\s*(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})\s*~\s*(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})/.exec(text.slice(at + name.length));
      if (!m) continue;
      const day = (y, mo, da) => `${y}-${mo.padStart(2, "0")}-${da.padStart(2, "0")}`;
      if (day(m[1], m[2], m[3]) === d(l.start) && (!l.end || day(m[4], m[5], m[6]) === d(l.end))) { hit += 1; break; }
    }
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
  // 12/30: 「1,002」의 쉼표에서 끊겨 1 로 읽으면 전체 목록을 「딱 한 명」으로 본다(고객 738명 — 1,000명이 되기 전에 고침)
  const m = /검색\s*수\s*[:：]?\s*(\d[\d,]*)/.exec(String(text ?? ""));
  return m ? Number(m[1].replace(/,/g, "")) : null;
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

/** 실패한 건이 언제 다시 되나 — 문지기는 07~23시에 20분마다 다시 본다 */
export function nextTry(now = new Date()) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Seoul", hour: "2-digit", hourCycle: "h23" }).format(now));
  return h >= 22 || h < 7 ? "아침 7시쯤 다시 해요" : "20분쯤 뒤 다시 해요";
}

/** 알림을 300자 안쪽 여러 통으로 — DB 가 300자에서 자르면 맨 뒤의 취소 안내가 사라진다(12/30) */
export function packNotices(parts, max = 290) {
  const out = [];
  for (const p of parts.map((x) => scrub(x).trim()).filter(Boolean)) {
    const part = p.length > max ? `${p.slice(0, max - 1)}…` : p;
    const last = out[out.length - 1];
    if (last != null && last.length + 3 + part.length <= max) out[out.length - 1] = `${last} · ${part}`;
    else out.push(part);
  }
  return out;
}

export function summaryText(r, opts) { return summaryParts(r, opts).join(" · "); }

/** 휴대폰 알림 글 — 넣은 것 · 데스크 · 실패가 있을 때만 */
export function summaryParts(r, { handoff = false, now = new Date() } = {}) {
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
    const next = handoff ? "클로드 크롬이 이어서 해 봐요 · 끝나면 다시 알려 드려요" : nextTry(now);
    parts.push(`실패 ${r.failed.length}건(${r.failed.slice(0, 3).join(" · ")} — ${next})`);
  }
  if (r.extra.length) parts.push(...r.extra);
  if (r.locker) parts.push("락카 번호는 첫날 데스크에서 정해 주세요");
  return parts;
}

export function newResult() {
  return { done: [], naver: [], kwsa: [], holds: [], transfers: [], desk: [], failed: [], skipped: 0, photos: 0, refunds: 0, extra: [], locker: false, osSync: false, noHandoff: false };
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

/** YYYY-MM-DD 에 달 더하기 — 그 달에 없는 날이면 말일(1/31 + 1개월 = 2/28 · 앱 DB 와 같은 방식) */
export function addMonths(ymd, n) {
  const [y, m, d] = String(ymd).slice(0, 10).split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + Number(n), 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, lastDay));
  return first.toISOString().slice(0, 10);
}

/** 시작 ~ 끝이 딱 몇 개월인가(시작 + m개월 − 1일 = 끝) — 아니면 null */
export function monthsBetween(start, end) {
  for (let m = 1; m <= 24; m += 1) if (addDays(addMonths(start, m), -1) === String(end).slice(0, 10)) return m;
  return null;
}

/** 살아 있는 표(이용 중 · 예정 · 임박 · 홀딩) */
const alive = (t) => ["ACTIVE", "SOON_ACTIVE", "SOON_INACTIVE", "HOLDING"].includes(t.status);

/**
 * 락커 · 운동복이 아직 남아 있는데 그 안에 새로 시작하는 줄 → 끝난 다음 날부터로 민다(개월 수 그대로 · 12/30).
 * 앱에 적힌 끝이 브로제이보다 짧으면 앱은 남은 기간 안에서 새 기간을 판다 → 그대로 넣으면 산 날이 겹쳐 사라진다(12/18 락커).
 * 12/11 에 넣은 락커도 브로제이 끝에 이어 넣었다(「51번 이어서」) — 끝 다음 날은 브로제이가 옵션 창에 제안하는 날이라 쓰던 번호도 이어진다.
 * 이용 중 다음에 예정까지 잡혀 있으면 겹치지 않을 때까지 민다. 지금은 비어 있고 뒤에 예정만 있거나 락커를 두 칸 쓰면 어디에 이을지 알 수 없다 → ask(사람이 정함).
 */
export function followOn(lines, tickets) {
  const moved = [];
  let ask = null;
  const out = (lines ?? []).map((l) => {
    if (!l.start || !l.end || (l.type !== "락커" && l.type !== "대여권")) return l;
    const what = l.type === "락커" ? "락커" : "운동복";
    const [s0, e0] = [String(l.start).slice(0, 10), String(l.end).slice(0, 10)];
    const mine = (tickets ?? []).filter((t) => t.type === l.type && alive(t) && t.start && t.end && (l.type === "락커" || /운동복/.test(t.name) === /운동복/.test(l.product)));
    // 같은 때 두 칸을 쓰는 회원 — 한 칸이 끝나 연장한 것인지 다른 칸을 더 쓰는 것인지 알 수 없다
    const two = l.type === "락커" && mine.some((a, i) => mine.some((b, k) => k > i && a.start <= b.end && b.start <= a.end));
    const m = monthsBetween(s0, e0);
    const endFrom = (s) => (m ? addDays(addMonths(s, m), -1) : addDays(e0, daysBetween(s0, s)));
    let [s, e] = [s0, e0];
    let last = null;
    for (let i = 0; i < 12; i += 1) {
      const hit = mine.filter((t) => t.start <= e && t.end >= s);
      if (!hit.length) break;
      const cover = hit.filter((t) => t.start <= s);
      if (!cover.length || two) {
        ask ??= `${what} ${two ? "두 칸을 쓰고 있어" : `예정(${mmdd(hit[0].start)}~${mmdd(hit[0].end)})과 겹쳐`} ${ASK.follow}`;
        return l;
      }
      last = cover.map((t) => t.end).sort().pop();
      s = addDays(last, 1);
      e = endFrom(s);
    }
    if (s === s0) return l;
    moved.push(`${what}${what === "락커" ? "가" : "이"} ${mmdd(last)}까지 남아 있어 ${mmdd(s)}~${mmdd(e)}로 이어 넣음(앱은 ${mmdd(s0)}~${mmdd(e0)})`);
    return { ...l, start: s, end: e };
  });
  return { lines: out, moved, ask };
}

/** 남은 수강권과 겹치는 수강권 줄 — 넣기는 하되 알린다(회원이 시작일을 앞당겨 골랐을 수 있다) */
export function passOverlap(lines, tickets) {
  return (lines ?? []).filter((l) => l.start && (l.type === "멤버십" || l.type === "수강권")).flatMap((l) => {
    const s = String(l.start).slice(0, 10);
    const e = String(l.end ?? l.start).slice(0, 10);
    const live = (tickets ?? []).filter((x) => x.type === "멤버십" && alive(x) && x.start && x.end);
    const t = live.find((x) => x.start <= s && x.end >= s);
    if (t) return [`수강권이 ${mmdd(t.end)}까지 남아 있는데 ${mmdd(s)}부터 넣음 — ${daysBetween(s, t.end) + 1}일 겹쳐요`];
    const f = live.find((x) => x.start > s && x.start <= e); // 뒤에 예정된 수강권과도 겹칠 수 있다(12/30)
    return f ? [`${mmdd(f.start)}부터 예정된 수강권이 있는데 ${mmdd(s)}~${mmdd(e)}로 넣음 — ${daysBetween(f.start, f.end < e ? f.end : e) + 1}일 겹쳐요`] : [];
  });
}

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
  // 「이용권」 · 「예약권」(PT) 칸이 있으면 따로 둔다 — 그 날짜를 앞 칸(수강권 · 운동복) 것으로 읽지 않게(12/30)
  const kinds = { "멤버십": "membership", "락커": "locker", "대여권": "sportswear", "이용권": "other", "예약권": "other" };
  const out = [];
  let kind = null;
  for (const l of lines) {
    if (kinds[l]) { kind = kinds[l]; continue; }
    const m = /(\d{4}-\d{2}-\d{2})\s*~\s*(\d{4}-\d{2}-\d{2})/.exec(l);
    if (!m || !kind) continue;
    const last = out[out.length - 1];
    if (last && last.kind === kind && !last.newEnd) { last.newStart = m[1]; last.newEnd = m[2]; continue; }
    out.push({ kind, start: m[1], end: m[2], newStart: null, newEnd: null });
  }
  return out;
}

/**
 * 홀딩 창 미리보기가 맞나 — 돌려줌: { mem(가장 늦게 끝나는 수강권), items, ends } · { wait } 아직 덜 뜸 · { desk: 까닭 } 사람이 봐야 함.
 * 수강권이 둘(이용 중 + 예정)이면 브로제이가 뒤 수강권도 같은 일수만큼 민다(12/30 실제 화면: 3/27~4/3 → 4/11~4/18) — 정말 그런지 날짜로 확인한다.
 *   passes = 고객 정보에서 본 산 수강권 수(창에 덜 보이면 하나만 밀리는 것이라 넣지 않는다)
 */
export function holdPreview(prods, days, passes = 0) {
  const mems = (prods ?? []).filter((p) => p.kind === "membership").sort((a, b) => a.start.localeCompare(b.start));
  if (!mems.length) return { wait: true, why: "홀딩할 수강권이 없음" };
  if (mems.length < passes) return { wait: true, why: `수강권이 ${passes}개인데 홀딩 창에는 ${mems.length}개만 보임` };
  const blank = mems.filter((p) => !p.newEnd).length;
  if (blank === mems.length) return { wait: true, why: null }; // 아직 하나도 안 뜸
  if (blank) return { wait: true, why: `수강권 ${mems.length}개 가운데 ${blank}개는 새 날짜가 안 뜸` };
  const off = mems.find((p) => p.newEnd !== addDays(p.end, days));
  if (off) return { wait: true, why: `수강권 새 끝 ${off.newEnd} ≠ ${off.end} + ${days}일` };
  for (let i = 1; i < mems.length; i += 1) {
    // 홀딩 전부터 겹쳐 있던 둘은 그대로 겹치는 것이 맞다
    if (mems[i].start > mems[i - 1].end && (mems[i].newStart ?? mems[i].start) <= mems[i - 1].newEnd) return { desk: `뒤 수강권(${mems[i].start}~)이 같이 안 밀려 날짜가 겹침` };
  }
  // 락커 · 운동복의 새 끝도 그대로 넘긴다 — 앱 날짜에 일수만 더하면 앱에 적힌 날이 틀렸을 때 같이 틀린다(두 건이 7일 · 46일 짧았다)
  const ends = {};
  for (const p of prods) if ((p.kind === "locker" || p.kind === "sportswear") && p.newEnd && !(ends[p.kind] >= p.newEnd)) ends[p.kind] = p.newEnd;
  const mem = mems.reduce((a, b) => (b.end > a.end ? b : a));
  return { mem, items: [...new Set(prods.filter((p) => p.newEnd && p.kind !== "other").map((p) => p.kind))], ends };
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

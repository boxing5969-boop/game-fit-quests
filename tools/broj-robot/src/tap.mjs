// 브로제이 화면이 스스로 받아 오는 목록 데이터(JSON)를 옆에서 읽는다(2026-12-30 대표님 「최고성능의 브로제이 로봇 검수 최적화 업데이트하자」).
// 화면 글을 긁는 대신 브로제이 서버가 화면에 준 값으로 「그 고객이 맞나 · 이미 들어 있나 · 결제가 정말 들어갔나」를 본다.
// 요청을 새로 만들지 않는다 — 화면이 부른 응답만 읽는다(읽기 전용). 이름 · 번호는 로그에 찍지 않는다.
//
// 12/30 대표님 크롬으로 확인한 응답(값이 아니라 모양):
//   고객 검색   POST …/groups/{지점}/customers            본문 {"keyword":"01012345678","segment":[]}  → result[고객]
//               고객 = key(고객 열쇠) · name · phone_number(숫자 11자리) · total_payment_amount(누적 결제) · memberships · expired_memberships ·
//               renewed_memberships · rental_tickets · expired_rental_tickets · lesson_tickets · expired_lesson_tickets · lockers
//   홀딩 내역   GET  …/customers/{고객 열쇠}/holding-histories → start_at · end_at · days · ticket_type(MEMBER_TICKET …) · is_deleted
//   매출내역    GET  …/sales/history/orders?keyword=&start_date=&end_date= → order_memo · total_payment_price · ordered_at · phone_number
//   락커 목록   GET  …/lockers?page_index=&size=100      → phone_number · index(0부터 · 화면 번호 = +1) · locker_room_name · start_at · end_at · rental_status
//   대여권 목록 GET  …/rental-tickets?page_index=&size=100 → phone_number · name · start_at · end_at · ticket_status
// 번호를 아직 안 정한 락커(「미배정 락커」)는 고객 목록 · 락커 목록 어느 데이터에도 없다 — 고객 창 「상품내역」에만 보인다(12/30 화면).
//   그래서 락커가 안 보인다고 「안 샀다 · 끝났다」고 보지 않는다(앱에서 산 분은 DB broj_rental_sync 가 unassigned 로 가른다).
// 날짜는 ms 숫자: 이용권 · 대여권은 한국 0시 ~ 23:59:59.999, 락커 · 홀딩은 자정(UTC 0시 또는 한국 0시) → 한국 날짜로 바꾸면 모두 화면과 같다.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const KINDS = [
  ["customersCount", /\/groups\/\d+\/customers\/count$/],
  ["customers", /\/groups\/\d+\/customers$/],
  ["holdings", /\/groups\/\d+\/customers\/(\d+)\/holding-histories$/],
  ["lockersCount", /\/groups\/\d+\/lockers\/count$/],
  ["lockers", /\/groups\/\d+\/lockers$/],
  ["rentalsCount", /\/groups\/\d+\/rental-tickets\/count$/],
  ["rentals", /\/groups\/\d+\/rental-tickets$/],
  ["orders", /\/groups\/\d+\/sales\/history\/orders$/],
  ["member", /\/groups\/\d+\/group-members\/(\d+)$/],
];

/** 주소 → { kind, key, query } · 우리가 읽지 않는 주소면 null */
export function tapKind(url) {
  let u;
  try { u = new URL(String(url)); } catch { return null; }
  if (!/(^|\.)brojserver\.broj\.co\.kr$/i.test(u.hostname)) return null;
  for (const [kind, re] of KINDS) {
    const m = re.exec(u.pathname);
    if (m) return { kind, key: m[1] ?? null, query: Object.fromEntries(u.searchParams.entries()) };
  }
  return null;
}

/** 화면 옆에서 듣기 — 응답마다 { kind, key, query, keyword, no(요청 순서), status, json } 로 모은다 */
export class Tap {
  constructor(page, { keep = 80 } = {}) {
    this.items = [];
    this.keep = keep;
    this.no = 0;
    this.order = new WeakMap();
    if (!page?.on) return;
    page.on("request", (req) => {
      if (req.method() === "OPTIONS" || !tapKind(req.url())) return;
      this.no += 1;
      this.order.set(req, this.no);
    });
    page.on("response", (res) => { void this.take(res); });
  }

  async take(res) {
    const req = res.request();
    if (req.method() === "OPTIONS") return;
    const hit = tapKind(res.url());
    if (!hit) return;
    const no = this.order.get(req) ?? (this.no += 1);
    let json = null;
    try { json = JSON.parse(await res.text()); } catch { /* 본문을 못 읽으면 null — 기다리는 쪽이 판단 */ }
    let keyword = hit.query.keyword ?? null;
    if (keyword == null) {
      try { keyword = JSON.parse(req.postData() || "{}").keyword ?? null; } catch { /* 본문이 JSON 이 아님 */ }
    }
    this.push({ ...hit, keyword, no, status: res.status(), json });
  }

  push(item) {
    this.items.push(item);
    if (this.items.length > this.keep) this.items.splice(0, this.items.length - this.keep);
  }

  /** 지금까지 나간 요청 번호 — 이 뒤에 나간 요청의 응답만 기다리려고 */
  mark() { return this.no; }

  find(kind, { after = 0, test = () => true } = {}) {
    return this.items.find((x) => x.kind === kind && x.no > after && test(x)) ?? null;
  }

  all(kind, { after = 0, test = () => true } = {}) {
    return this.items.filter((x) => x.kind === kind && x.no > after && test(x));
  }

  /** 그 응답이 올 때까지 — 시간 안에 안 오면 null. 401 은 토큰을 새로 받아 다시 부르는 일이 있어 다음 답을 기다린다(끝까지 401 뿐이면 그것) */
  async wait(kind, { after = 0, test = () => true, timeout = 12000 } = {}) {
    const end = Date.now() + timeout;
    for (;;) {
      const hit = this.find(kind, { after, test: (x) => x.status !== 401 && test(x) });
      if (hit) return hit;
      if (Date.now() >= end) return this.find(kind, { after, test });
      await sleep(80);
    }
  }
}

// ── 읽은 값 → 우리가 쓰는 모양 ────────────────────────────────────

export const digits = (v) => String(v ?? "").replace(/\D/g, "");
const squash = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

/** ms 숫자(또는 날짜 글) → 한국 날짜 YYYY-MM-DD · 없으면 null */
export function kstDate(v) {
  if (v == null || v === "") return null;
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) {
    if (!/T/.test(v)) return v.slice(0, 10);
    const t = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(v) ? v : `${v}+09:00`);
    return Number.isFinite(t) ? new Date(t + 9 * 3600e3).toISOString().slice(0, 10) : v.slice(0, 10);
  }
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0 || n > 253402268399999) return null; // 9999년이 넘는 날짜(끝 없음 표시 등)는 날짜로 보지 않는다 — 한 줄 때문에 맞추기 전체가 멈췄다
  return new Date(n + 9 * 3600e3).toISOString().slice(0, 10);
}

/** 응답 본문의 줄들 — result 배열 · 아니면 null(모양이 바뀌었거나 못 읽음) */
export function rowsOf(item) {
  if (!item || item.status >= 400) return null;
  const r = item.json?.result ?? item.json?.data ?? null;
  if (Array.isArray(r)) return r;
  if (Array.isArray(r?.content)) return r.content;
  return null;
}

/** 응답 본문의 숫자 하나(…/count) */
export function countOf(item) {
  if (!item || item.status >= 400) return null;
  return num(item.json?.result ?? item.json?.data);
}

/** 이용 중 · 예정 · 임박 · 홀딩 — 그 밖(INACTIVE = 끝남 · 환불)은 산 것으로 보지 않는다 */
export const LIVE = new Set(["ACTIVE", "SOON_ACTIVE", "SOON_INACTIVE", "HOLDING"]);

/** 고객 한 줄 → { key, name, phone, totalPaid, tickets[], holding } */
export function customerFrom(row) {
  const tickets = [];
  const add = (type, list) => {
    for (const t of Array.isArray(list) ? list : []) {
      if (!t) continue;
      tickets.push({
        type,
        name: squash(t.name),
        start: kstDate(t.start_at),
        end: kstDate(t.end_at),
        status: t.ticket_status ?? t.rental_status ?? null,
        price: num(t.membership_price ?? t.rental_ticket_price ?? t.lesson_ticket_price ?? t.locker_price ?? t.price),
      });
    }
  };
  add("멤버십", row?.memberships);
  add("멤버십", row?.renewed_memberships);
  add("멤버십", row?.expired_memberships);
  add("대여권", row?.rental_tickets);
  add("대여권", row?.expired_rental_tickets);
  add("예약권", row?.lesson_tickets);
  add("예약권", row?.expired_lesson_tickets);
  add("락커", row?.lockers);
  return {
    key: row?.key == null ? null : String(row.key),
    name: squash(row?.name),
    phone: digits(row?.phone_number),
    totalPaid: num(row?.total_payment_amount),
    photo: row?.preview_image_path || null,
    photoKnown: row != null && Object.prototype.hasOwnProperty.call(row, "preview_image_path"), // 사진 칸이 데이터에 있나 — 칸 이름이 바뀐 것을 「사진 없음」으로 보지 않게(12/31)
    holding: tickets.some((t) => t.type === "멤버십" && t.status === "HOLDING"),
    tickets,
  };
}

/** 살아 있는 수강권(이용 중 · 예정 · 임박 · 홀딩) — 둘 이상이면 홀딩 창이 하나만 미는지 알 수 없어 데스크가 넣는다(12/30) */
export function liveMemberships(cust, today = kstDate(Date.now())) {
  return (cust?.tickets ?? []).filter((t) => t.type === "멤버십" && LIVE.has(t.status) && (!t.end || t.end >= today));
}

const lineType = (l) => (l?.type === "수강권" ? "멤버십" : l?.type ?? null);
const day10 = (v) => String(v ?? "").slice(0, 10);

/**
 * 계획의 줄들이 브로제이에 이미 있나 — 'all' · 'some' · 'none' · 'unknown'(기간이 있는 줄이 하나도 없어 알 수 없음).
 * 기간이 있는 줄만 본다(글러브 · 붕대 같은 일반상품은 고객 정보에 안 나온다). 락커는 상품 이름이 없어 종류 · 날짜로.
 * 같은 이용권 하나를 두 줄이 같이 쓰지 않는다. 환불(INACTIVE 인데 끝이 아직 안 지남)은 없는 것으로 본다.
 */
export function coverage(lines, tickets, today = kstDate(Date.now())) {
  const dated = (lines ?? []).filter((l) => l?.start);
  if (!dated.length) return "unknown";
  const pool = (tickets ?? []).filter((t) => !(t.status === "INACTIVE" && t.end && t.end >= today));
  const used = new Set();
  let hit = 0;
  for (const l of dated) {
    const type = lineType(l);
    const i = pool.findIndex((t, k) => !used.has(k)
      && (!type || t.type === type)
      && (t.type === "락커" || t.name === squash(l.product))
      && t.start === day10(l.start)
      && (!l.end || t.end === day10(l.end)));
    if (i >= 0) { used.add(i); hit += 1; }
  }
  return hit === dated.length ? "all" : hit > 0 ? "some" : "none";
}

/** 매출내역 주문 줄 → { memo, paid, at(한국 날짜), phone, status } */
export function ordersFrom(rows) {
  return (rows ?? []).map((o) => ({
    memo: squash(o?.order_memo),
    paid: num(o?.total_payment_price) ?? 0,
    at: kstDate(o?.ordered_at),
    phone: digits(o?.phone_number),
    status: o?.order_status ?? null,
  }));
}

/** 홀딩 내역 줄 → { type, start, end, days, deleted } */
export function holdingsFrom(rows) {
  return (rows ?? []).map((h) => ({
    type: h?.ticket_type ?? null,
    start: kstDate(h?.start_at),
    end: kstDate(h?.end_at),
    days: num(h?.days),
    deleted: h?.is_deleted === true,
  }));
}

/**
 * 넣으려는 홀딩이 이미 있나 — 'same'(같은 시작일 · 같은 일수) · { overlap: 'MM/DD~MM/DD' }(날짜가 겹치는 다른 홀딩) · null.
 * 수강권(MEMBER_TICKET) 줄만 본다 — 운동복 · 락커는 수강권 홀딩에 딸려 같은 날짜로 생긴다.
 */
export function holdConflict(rows, h) {
  const mine = (rows ?? []).filter((r) => !r.deleted && r.start && (r.type == null || r.type === "MEMBER_TICKET"));
  if (mine.some((r) => r.start === h.start && Number(r.days) === Number(h.days))) return "same";
  const hit = mine.find((r) => r.end && r.start <= h.end && r.end >= h.start);
  if (!hit) return null;
  const s = (d) => `${d.slice(5, 7)}/${d.slice(8, 10)}`;
  return { overlap: `${s(hit.start)}~${s(hit.end)}` };
}

/**
 * 락커 목록 + 대여권(운동복) 목록 → 번호마다 한 줄.
 *   live = 이용 중 · 예정 · 임박 · 홀딩 중 가장 늦은 끝 · past = 이미 끝난 것 중 가장 늦은 끝(산 것이 없을 때 쓰라고)
 *   끝이 아직 안 지났는데 INACTIVE 인 줄(환불 · 해지)은 void 로만 표시한다 — 앱에만 남아 있는 것을 알아보라고(12/30).
 *   locker_no = 지금 쓰는 칸 번호(예정만 있으면 그 번호) — 다음 달 칸 번호로 지금 번호를 덮지 않게.
 */
export function rentalRows(lockers, rentals, today = kstDate(Date.now())) {
  const by = new Map();
  const at = (phone) => {
    if (!by.has(phone)) by.set(phone, { phone, locker_live: null, locker_past: null, locker_no: null, wear_live: null, wear_past: null, locker_void: false, wear_void: false });
    return by.get(phone);
  };
  const who = new Map(); // 번호 → 그 번호를 쓰는 브로제이 고객 열쇠들
  const seen = (phone, x) => {
    const key = x?.group_member_key ?? x?.member_key ?? null;
    if (key != null) who.set(phone, (who.get(phone) ?? new Set()).add(String(key)));
  };
  const later = (a, b) => (a && a >= b ? a : b);
  const put = (row, kind, end, status) => {
    const [live, past] = [`${kind}_live`, `${kind}_past`];
    if (LIVE.has(status)) { if (end >= today) row[live] = later(row[live], end); else row[past] = later(row[past], end); return end >= today; }
    if (end < today) row[past] = later(row[past], end);
    else row[`${kind}_void`] = true;
    return false;
  };
  const using = new Map(); // 번호를 고른 칸 — 지금 쓰는 칸이 예정보다 먼저, 같으면 늦게 끝나는 것
  for (const l of lockers ?? []) {
    const phone = digits(l?.phone_number);
    const end = kstDate(l?.end_at);
    if (!/^01\d{8,9}$/.test(phone) || !end) continue;
    const row = at(phone);
    seen(phone, l);
    if (put(row, "locker", end, l?.rental_status)) {
      const start = kstDate(l?.start_at);
      const rank = `${l?.rental_status === "SOON_ACTIVE" || (start && start > today) ? 0 : 1}${end}`;
      if (rank > (using.get(phone) ?? "")) {
        using.set(phone, rank);
        const room = squash(l?.locker_room_name);
        // 브로제이 데이터의 index 는 0부터 센다 — 화면 번호 = index + 1(12/30: 그대로 적어 75명 번호가 하나씩 작게 들어갔다.
        //   확인: 데스크가 적어 둔 5명 모두 +1 · 6월에 내려받은 회원 명부의 번호와 +1 로 18명 일치 · 그대로는 0명)
        const no = Number.isInteger(l?.index) && l.index >= 0 ? String(l.index + 1) : "";
        row.locker_no = no ? (room ? `${room} / ${no}` : no) : null;
      }
    }
  }
  for (const r of rentals ?? []) {
    if (!/운동복/.test(String(r?.name ?? ""))) continue;
    const phone = digits(r?.phone_number);
    const end = kstDate(r?.end_at);
    if (!/^01\d{8,9}$/.test(phone) || !end) continue;
    seen(phone, r);
    put(at(phone), "wear", end, r?.ticket_status);
  }
  // 브로제이에 같은 번호 고객이 둘(부모 · 자녀 등)이면 누구 락카 · 운동복인지 모른다 → dup 만 달아 보내고 DB 는 고치지 않는다(12/30)
  for (const [phone, keys] of who) if (keys.size > 1) by.get(phone).dup = true;
  return [...by.values()];
}

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  countOf, coverage, customerFrom, holdConflict, holdingsFrom, kstDate, ordersFrom, rentalRows, rowsOf, Tap, tapKind,
} from "../src/tap.mjs";
import { searchCount } from "../src/plan.mjs";

const G = "https://brojserver.broj.co.kr/BroJServer/v1/admin/groups/506929840";
const day0 = (ymd) => Date.parse(`${ymd}T00:00:00+09:00`); // 이용권 시작(한국 0시)
const day9 = (ymd) => Date.parse(`${ymd}T23:59:59.999+09:00`); // 이용권 끝
const utc0 = (ymd) => Date.parse(`${ymd}T00:00:00Z`); // 락커(UTC 0시)
const TODAY = "2026-12-30";

test("주소 → 종류 — 우리가 읽는 것만", () => {
  assert.equal(tapKind(`${G}/customers?page_index=0&size=100`).kind, "customers");
  assert.equal(tapKind(`${G}/customers/count`).kind, "customersCount");
  assert.deepEqual(tapKind(`${G}/customers/507/holding-histories?size=20`).key, "507");
  assert.equal(tapKind("https://brojserver.broj.co.kr/BroJServer/read/v1/admin/groups/506929840/lockers?page_index=1").kind, "lockers");
  assert.equal(tapKind(`${G}/rental-tickets?page_index=4`).query.page_index, "4");
  assert.equal(tapKind(`${G}/sales/history/orders?keyword=01012345678`).query.keyword, "01012345678");
  assert.equal(tapKind(`${G}/group-members/507`).key, "507");
  assert.equal(tapKind(`${G}/group-members/507/tickets`), null);
  assert.equal(tapKind("https://evil.example.com/groups/1/customers"), null);
  assert.equal(tapKind("https://xbrojserver.broj.co.kr.evil.com/groups/1/customers"), null);
  assert.equal(tapKind("not a url"), null);
});

test("날짜 — 이용권(한국 하루) · 락커(UTC 0시) 모두 화면과 같은 날", () => {
  assert.equal(kstDate(day0("2026-12-30")), "2026-12-30");
  assert.equal(kstDate(day9("2027-03-29")), "2027-03-29");
  assert.equal(kstDate(utc0("2027-02-22")), "2027-02-22");
  assert.equal(kstDate("2027-02-22"), "2027-02-22");
  assert.equal(kstDate("2026-12-31T15:00:00Z"), "2027-01-01");
  for (const v of [null, undefined, "", 0, -1, "없음"]) assert.equal(kstDate(v), null);
});

test("검색 수 — 쉼표(1,000명 넘어도)", () => {
  assert.equal(searchCount("검색 수: 1,002"), 1002);
  assert.equal(searchCount("검색 수 : 1"), 1);
  assert.equal(searchCount("검색 수 738 명"), 738);
  assert.equal(searchCount("전체 738"), null);
});

const row = {
  key: 507, name: " 홍 길동 ", phone_number: "01012345678", total_payment_amount: 162000,
  memberships: [{ name: "153복싱짐 1개월 주3회 기간권 ", start_at: day0("2026-12-23"), end_at: day9("2027-01-22"), ticket_status: "HOLDING", membership_price: 174000 }],
  expired_memberships: [{ name: "153복싱짐 프리미엄 무제한 3개월 수강권", start_at: day0("2026-09-01"), end_at: day9("2026-11-30"), ticket_status: "INACTIVE" }],
  rental_tickets: [{ name: "운동복 3개월", start_at: day0("2026-12-30"), end_at: day9("2027-03-29"), ticket_status: "ACTIVE" }],
  lesson_tickets: [{ name: "퍼스널 트레이닝 20회권", start_at: day0("2026-12-22"), end_at: day9("2027-04-21"), ticket_status: "ACTIVE" }],
  lockers: [{ index: 158, locker_room_name: "추가 락카", start_at: utc0("2026-12-30"), end_at: utc0("2027-03-29"), rental_status: "ACTIVE" }],
};

test("고객 한 줄 → 이용권 · 누적 결제", () => {
  const c = customerFrom(row);
  assert.equal(c.key, "507");
  assert.equal(c.name, "홍 길동");
  assert.equal(c.totalPaid, 162000);
  assert.equal(c.holding, true);
  assert.equal(c.tickets.length, 5);
  assert.deepEqual(customerFrom({ key: 1 }).tickets, []);
  assert.equal(customerFrom({ key: 1 }).totalPaid, null);
});

test("이미 있나 — 상품 · 기간이 같은 것만 · 락커는 종류와 날짜 · 용품은 따지지 않는다", () => {
  const { tickets } = customerFrom(row);
  const glove = { product: "복싱 12온스 글러브", type: "일반상품" };
  const wear = { product: "운동복 3개월", type: "대여권", start: "2026-12-30", end: "2027-03-29" };
  const locker = { product: "개인락커 3개월", type: "락커", start: "2026-12-30", end: "2027-03-29" };
  assert.equal(coverage([glove, wear, locker], tickets, TODAY), "all");
  assert.equal(coverage([glove], tickets, TODAY), "unknown");
  assert.equal(coverage([wear, { ...locker, start: "2026-12-31" }], tickets, TODAY), "some");
  assert.equal(coverage([{ ...wear, start: "2027-03-30", end: "2027-06-29" }], tickets, TODAY), "none");
  assert.equal(coverage([locker, locker], tickets, TODAY), "some"); // 하나를 두 줄이 같이 쓰지 않는다
  assert.equal(coverage([{ product: "퍼스널 트레이닝 20회권", type: "예약권", start: "2026-12-22", end: "2027-04-21" }], tickets, TODAY), "all");
  // 진흥회 줄은 종류가 없다 → 이름 · 기간으로
  assert.equal(coverage([{ product: "153복싱짐 1개월 주3회 기간권", start: "2026-12-23", end: "2027-01-22" }], tickets, TODAY), "all");
  // 환불된 것(끝이 안 지났는데 INACTIVE)은 없는 것으로
  assert.equal(coverage([wear], [{ type: "대여권", name: "운동복 3개월", start: "2026-12-30", end: "2027-03-29", status: "INACTIVE" }], TODAY), "none");
});

test("홀딩 — 같은 것 · 겹치는 것 · 지운 것 · 운동복 줄", () => {
  const h = { start: "2026-12-28", end: "2027-01-17", days: 21 };
  const hold = (s, e, days, more = {}) => ({ ticket_type: "MEMBER_TICKET", start_at: day0(s), end_at: day0(e), days, is_deleted: false, ...more });
  assert.equal(holdConflict(holdingsFrom([hold("2026-12-28", "2027-01-17", 21)]), h), "same");
  assert.deepEqual(holdConflict(holdingsFrom([hold("2026-12-27", "2027-01-16", 21)]), h), { overlap: "12/27~01/16" });
  assert.equal(holdConflict(holdingsFrom([hold("2026-12-01", "2026-12-14", 14)]), h), null);
  assert.equal(holdConflict(holdingsFrom([hold("2026-12-28", "2027-01-17", 21, { is_deleted: true })]), h), null);
  assert.equal(holdConflict(holdingsFrom([hold("2026-12-28", "2027-01-17", 21, { ticket_type: "SPORTS_TICKET" })]), h), null);
  assert.equal(holdConflict([], h), null);
});

test("매출내역 · 응답 본문 — 못 읽으면 null(「없음」과 다르다)", () => {
  assert.deepEqual(rowsOf({ status: 200, json: { result: [] } }), []);
  assert.equal(rowsOf(null), null);
  assert.equal(rowsOf({ status: 500, json: { result: [] } }), null);
  assert.equal(rowsOf({ status: 200, json: null }), null);
  assert.equal(countOf({ status: 200, json: { result: 137 } }), 137);
  assert.equal(countOf({ status: 200, json: {} }), null);
  const [o] = ordersFrom([{ order_memo: "마이복서153 앱 결제 12/22 13:10  · 승인번호 123", total_payment_price: 100000, ordered_at: day0("2026-12-22"), phone_number: "01012345678" }]);
  assert.deepEqual(o, { memo: "마이복서153 앱 결제 12/22 13:10 · 승인번호 123", paid: 100000, at: "2026-12-22", phone: "01012345678", status: null });
});

test("락커 · 운동복 — 번호마다 가장 늦은 끝 · 예정 포함 · 환불 제외 · 지난 것은 past 로", () => {
  const L = (phone, end, status, index = 1, room = "개인락카") => ({ phone_number: phone, end_at: utc0(end), start_at: utc0("2026-10-01"), rental_status: status, index, locker_room_name: room });
  const R = (phone, end, status, name = "운동복 3개월") => ({ phone_number: phone, end_at: day9(end), ticket_status: status, name });
  const A = "01011110001"; const B = "01011110002"; const C = "01011110003";
  const rows = rentalRows(
    [L(A, "2027-01-10", "ACTIVE", 15), L(A, "2027-04-10", "SOON_ACTIVE", 16), L(B, "2026-12-25", "INACTIVE", 34), L(C, "2027-05-01", "INACTIVE", 40), L("", "2027-01-01", "ACTIVE")],
    [R(A, "2027-01-01", "SOON_INACTIVE"), R(B, "2027-02-01", "HOLDING", "운동복 1개월권"), R(C, "2027-02-01", "ACTIVE", "수건")],
    TODAY,
  );
  const by = Object.fromEntries(rows.map((r) => [r.phone, r]));
  // 끝은 예정까지 본 가장 늦은 날 · 번호는 지금 쓰는 칸(index 15 = 화면 16번) — 다음 달 칸으로 덮지 않는다
  assert.deepEqual(by[A], { phone: A, locker_live: "2027-04-10", locker_past: null, locker_no: "개인락카 / 16", wear_live: "2027-01-01", wear_past: null, locker_void: false, wear_void: false });
  assert.deepEqual(by[B], { phone: B, locker_live: null, locker_past: "2026-12-25", locker_no: null, wear_live: "2027-02-01", wear_past: null, locker_void: false, wear_void: false });
  // C: 락커는 환불(끝이 안 지났는데 INACTIVE) · 대여권은 운동복이 아님 → 날짜는 모두 빈칸이고 환불 표시만
  assert.deepEqual(by[C], { phone: C, locker_live: null, locker_past: null, locker_no: null, wear_live: null, wear_past: null, locker_void: true, wear_void: false });
  assert.equal(rows.length, 3);
});

test("옆에서 듣기 — 검색한 뒤에 나간 요청의 답만 믿는다(옛 목록을 새 답으로 보지 않게)", async () => {
  const on = {};
  const tap = new Tap({ on: (k, f) => { on[k] = f; } });
  const req = (keyword) => ({ method: () => "POST", url: () => `${G}/customers?page_index=0`, postData: () => JSON.stringify({ keyword, segment: [] }) });
  const answer = (r, result) => ({ url: () => r.url(), request: () => r, status: () => 200, text: async () => JSON.stringify({ result }) });
  const old = req("01012345678");
  on.request(old);
  const after = tap.mark();
  await tap.take(answer(old, [{ key: 1 }])); // 검색 전에 나간 요청의 늦은 답
  assert.equal(await tap.wait("customers", { after, timeout: 50 }), null);
  const now = req("01012345678");
  on.request(now);
  setTimeout(() => { void tap.take(answer(now, [{ key: 2 }])); }, 30);
  const hit = await tap.wait("customers", { after, test: (x) => x.keyword === "01012345678", timeout: 1000 });
  assert.equal(hit.json.result[0].key, 2);
  // OPTIONS(사전 확인) · 다른 주소는 세지 않는다
  const n = tap.mark();
  on.request({ method: () => "OPTIONS", url: () => `${G}/customers` });
  on.request({ method: () => "GET", url: () => "https://cdn.channel.io/a.js" });
  assert.equal(tap.mark(), n);
});

test("브로제이에 같은 번호 고객이 둘(부모 · 자녀) — 누구 것인지 몰라 표시한다 · 한 사람 것이 여러 줄인 것은 표시하지 않는다", () => {
  const L = (who, phone, index) => ({ group_member_key: who, phone_number: phone, end_at: utc0("2027-05-31"), start_at: utc0("2026-12-01"), rental_status: "ACTIVE", index, locker_room_name: "개인락카" });
  const R = (who, phone) => ({ group_member_key: who, phone_number: phone, end_at: day9("2027-01-15"), ticket_status: "ACTIVE", name: "운동복 1개월" });
  const [A, B, C] = ["01011110001", "01011110002", "01011110003"];
  const by = Object.fromEntries(rentalRows([L(1, A, 3), L(3, B, 4), L(4, C, 5), L(5, C, 6)], [R(2, A), R(3, B)], TODAY).map((r) => [r.phone, r]));
  assert.equal(by[A].dup, true); // 락커는 자녀 · 운동복은 부모
  assert.equal(by[C].dup, true); // 락커 두 칸이 서로 다른 사람
  assert.equal("dup" in by[B], false); // 한 사람의 락커 + 운동복
});

test("락커 번호 — 예정만 있으면 그 번호 · 두 칸을 쓰면 늦게 끝나는 칸", () => {
  const L = (end, status, index, start = "2026-10-01") => ({ phone_number: "01011110009", end_at: utc0(end), start_at: utc0(start), rental_status: status, index, locker_room_name: "개인락카" });
  assert.equal(rentalRows([L("2027-03-31", "SOON_ACTIVE", 9, "2027-01-01")], [], TODAY)[0].locker_no, "개인락카 / 10");
  assert.equal(rentalRows([L("2027-01-10", "ACTIVE", 3), L("2027-05-31", "ACTIVE", 4)], [], TODAY)[0].locker_no, "개인락카 / 5");
  // 브로제이 데이터의 index 는 0부터 센다 — 화면 번호는 하나 크다(12/30 밤 75명 번호가 하나씩 작게 들어갔다가 되돌림)
  assert.equal(rentalRows([L("2027-05-31", "ACTIVE", 0)], [], TODAY)[0].locker_no, "개인락카 / 1");
  assert.equal(rentalRows([L("2027-05-31", "ACTIVE", 157)], [], TODAY)[0].locker_no, "개인락카 / 158");
  for (const bad of [null, undefined, "", "12", -1, 3.5]) assert.equal(rentalRows([L("2027-05-31", "ACTIVE", bad)], [], TODAY)[0].locker_no, null);
});

test("토큰이 막 끝난 날 — 401 다음에 온 답을 쓴다 · 끝까지 401 뿐이면 그것", async () => {
  const tap = new Tap(null);
  const url = "https://brojserver.broj.co.kr/api/groups/1/customers";
  const at = (status, json) => { tap.no += 1; tap.push({ ...tapKind(url), keyword: "1", no: tap.no, status, json }); };
  at(401, null);
  setTimeout(() => at(200, { result: [] }), 60);
  assert.equal((await tap.wait("customers", { timeout: 1000 })).status, 200);
  const t2 = new Tap(null);
  t2.push({ ...tapKind(url), keyword: "1", no: 1, status: 401, json: null });
  assert.equal((await t2.wait("customers", { timeout: 100 })).status, 401);
});

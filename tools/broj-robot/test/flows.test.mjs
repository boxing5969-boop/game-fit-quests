// 사고 상황 시험 — 가짜 브로제이(고객 · 매출을 기억함) · 가짜 앱 DB 로 결제 · 홀딩 흐름을 그대로 돌린다.
// 가장 중요한 약속: 무슨 일이 있어도 한 결제는 브로제이에 한 번만 들어간다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BrojError } from "../src/broj.mjs";
import { makeFlows } from "../src/flows.mjs";
import { Journal } from "../src/journal.mjs";
import { newResult, toSaleJob } from "../src/plan.mjs";

const PHONE = "01012345678";
const KEY = "a1b2c3d4-0000-4000-8000-000000000001";
const mou = (more = {}) => ({
  order_id: KEY, attempts: 0, paid_day: "2026-12-30",
  memo: "마이복서153 앱 결제 12/30 17:48 · 승인번호 87654321",
  member: { name: "홍길동", phone: PHONE, gender: "남성" },
  pay: { total: 100000, card: "HANA", appr_num: "87654321" },
  lines: [
    { product: "복싱 12온스 글러브", type: "일반상품", start: null, end: null, amount: 30000 },
    { product: "복싱 붕대", type: "일반상품", start: null, end: null, amount: 10000 },
    { product: "운동복 3개월", type: "대여권", start: "2026-12-30", end: "2027-03-29", amount: 30000 },
    { product: "개인락커 3개월", type: "락커", start: "2026-12-30", end: "2027-03-29", amount: 30000 },
  ],
  ...more,
});

class FakeBroj {
  constructor() {
    this.people = new Map();
    this.orders = [];
    this.pays = 0; // 실제로 장부에 들어간 결제 수
    this.pay_ = "ok";
    this.blind = false; // 확인 화면이 안 열림
    this.lockerReleased = false;
  }

  add(phone, c = {}) { this.people.set(phone, { key: "1", name: "홍길동", phone, totalPaid: 162000, tickets: [], ...c }); }
  nameOf(f, fb) { return f?.cust?.name ?? fb; }
  async searchCustomer(phone) {
    if (this.blind) throw new BrojError("고객 찾기", "안 열림");
    const c = this.people.get(phone);
    return { count: c ? 1 : 0, cust: c ? { ...c, tickets: [...c.tickets] } : null, rowText: "" };
  }

  // 진짜 화면처럼 이번 달만 보인다 — back 만큼 앞 달까지
  async ordersOf(phone, { back = 0 } = {}) {
    if (this.blind || this.noSales) throw new BrojError("매출내역 확인", "안 열림");
    const no = (d) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7));
    return this.orders.filter((o) => o.phone === phone && (!this.today || no(this.today) - no(o.at) <= back));
  }

  async registerCustomer(m) { this.add(m.phone, { name: m.name, totalPaid: 0 }); return this.searchCustomer(m.phone); }
  async openSale(f, phone) { this.at = phone; }
  async addLine(l) { (this.added ??= []).push(l); if (this.pay_ === "stuck-before") throw new Error("locator.click: Timeout 15000ms exceeded."); }
  async setOptions() {}
  async checkCart() {}
  async pay(job, { onPress } = {}) {
    if ((await onPress()) === false) throw new BrojError("결제", "기록 못 남김");
    const commit = () => {
      this.pays += 1;
      const c = this.people.get(this.at);
      c.totalPaid += job.total;
      for (const l of job.lines) if (l.start) c.tickets.push({ type: l.type ?? "멤버십", name: l.product, start: l.start, end: l.end, status: "ACTIVE" });
      this.orders.push({ phone: this.at, memo: job.memo, paid: job.total, at: job.payDay ?? this.today ?? "2026-12-30" });
    };
    if (this.pay_ === "ok") { commit(); return { paid: true }; }
    if (this.pay_ === "hang-committed") commit();
    if (this.pay_ === "hang-blind") { commit(); this.blind = true; }
    throw Object.assign(new Error("Timeout 30000ms exceeded."), { pressed: true });
  }

  async closeSale() {}
  async resetPage() {}
  async shot() {}
}

class FakeDb {
  constructor() { this.marks = []; this.down = false; }
  async markJob(job, status, note) {
    if (this.down) throw new Error("fetch failed");
    this.marks.push({ id: job.id, status, note });
    return { ok: this.taken !== true };
  }
  async holdMark(id, status, note, customer, detail) { this.marks.push({ id, status, note, detail }); return { ok: true }; }
  get last() { return this.marks.at(-1); }
}

const setup = ({ now = () => new Date("2026-12-30T09:00:00Z") } = {}) => {
  const journal = new Journal(join(mkdtempSync(join(tmpdir(), "broj-flow-")), "journal.json"));
  const flows = makeFlows({ log: () => {}, journal, sleep: async () => {}, waits: [0, 0], now });
  return { broj: new FakeBroj(), db: new FakeDb(), res: newResult(), journal, flows };
};
const order = (more) => toSaleJob("order", mou(more), new Date("2026-12-30T09:00:00Z"));

test("보통 결제(글러브 세트) — 한 번 넣고 · 매출로 확인하고 · 헛알림 없음", async () => {
  const { broj, db, res, journal, flows } = setup();
  broj.add(PHONE);
  await flows.saleOne(db, broj, order(), res);
  assert.equal(broj.pays, 1);
  assert.equal(db.marks.length, 1);
  assert.equal(db.last.status, "done");
  assert.match(db.last.note, /매출 확인됨\(누적 결제 162,000 → 262,000원\)/);
  assert.doesNotMatch(db.last.note, /확인 필요/);
  assert.deepEqual(res.extra, []);
  assert.equal(res.done.length, 1);
  assert.equal(res.locker, true);
  assert.equal(res.osSync, false); // 수강권이 없는 결제는 명부를 안 맞춘다
  assert.equal(journal.get("order:a1b2c3d4"), null);
});

test("결제는 됐는데 완료 화면이 안 뜸 → 「실패」가 아니라 넣음 · 다시 넣지 않음", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE);
  broj.pay_ = "hang-committed";
  await flows.saleOne(db, broj, order(), res);
  assert.equal(broj.pays, 1);
  assert.equal(db.marks.length, 1);
  assert.equal(db.last.status, "done");
  assert.equal(res.failed.length, 0);
});

test("결제 단추가 안 먹음(장부에도 없음) → 실패로 적고, 다음 회차에 한 번만 넣음", async () => {
  const { broj, db, res, journal, flows } = setup();
  broj.add(PHONE);
  broj.pay_ = "hang-not-committed";
  await flows.saleOne(db, broj, order(), res);
  assert.equal(broj.pays, 0);
  assert.equal(db.last.status, "failed");
  assert.equal(journal.get("order:a1b2c3d4"), null);
  broj.pay_ = "ok";
  await flows.saleOne(db, broj, order({ attempts: 1 }), res);
  assert.equal(broj.pays, 1);
  assert.equal(db.last.status, "done");
});

test("누른 뒤 화면이 다 멈춰 알 수 없음 → 다시 넣지 않고 데스크로", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE);
  broj.pay_ = "hang-blind";
  await flows.saleOne(db, broj, order(), res);
  assert.equal(broj.pays, 1);
  assert.equal(db.last.status, "desk");
  assert.match(res.desk[0], /들어갔는지 확인 필요/);
});

test("결제 뒤 인터넷이 끊겨 앱 기록을 못 남김 → 다음 회차는 매출에서 찾아 기록만 하고 다시 넣지 않음", async () => {
  const { broj, db, res, journal, flows } = setup();
  broj.add(PHONE);
  const pay = broj.pay.bind(broj);
  broj.pay = async (...a) => { const r = await pay(...a); db.down = true; return r; };
  await flows.saleOne(db, broj, order(), res);
  assert.equal(broj.pays, 1);
  assert.equal(db.marks.length, 0);
  assert.equal(journal.get("order:a1b2c3d4").s, "paid");
  assert.match(res.extra[0], /앱 기록을 못 남김/);
  // 다음 회차 — DB 는 처음 보는 결제로 준다(attempts 0)
  db.down = false;
  const res2 = newResult();
  await flows.saleOne(db, broj, order(), res2);
  assert.equal(broj.pays, 1);
  assert.equal(db.last.status, "done");
  assert.match(db.last.note, /매출내역에 이미 있음\(100,000원/);
  assert.equal(journal.get("order:a1b2c3d4"), null);
});

test("결제 완료를 봤다고 적혀 있는데 매출에 없음 → 다시 넣지 않고 데스크로", async () => {
  const { broj, db, res, journal, flows } = setup();
  broj.add(PHONE);
  journal.put("order:a1b2c3d4", "paid", 100000);
  await flows.saleOne(db, broj, order(), res);
  assert.equal(broj.pays, 0);
  assert.equal(db.last.status, "desk");
  assert.equal(journal.get("order:a1b2c3d4").s, "paid"); // 모르는 건은 노트북 기록을 지우지 않는다
  // 관리자가 그 글을 보고 「다시 시도」 → 매출에 정말 없으면 한 번 넣는다
  await flows.saleOne(db, broj, order({ last_note: `${db.last.note} · 다시 시도(대표)` }), newResult());
  assert.equal(broj.pays, 1);
  assert.equal(db.last.status, "done");
  assert.equal(journal.get("order:a1b2c3d4"), null);
});

test("결제 직전 기록을 못 남기면 결제하지 않는다", async () => {
  const { broj, db, res, journal, flows } = setup();
  broj.add(PHONE);
  journal.put = () => false;
  await flows.saleOne(db, broj, order(), res);
  assert.equal(broj.pays, 0);
  assert.equal(db.last.status, "failed");
});

test("데스크가 먼저 넣음 — 건너뛰되 금액이 다르면 알린다(PT 두 건이 실제로 달랐다)", async () => {
  const pt = { lines: [{ product: "퍼스널 트레이닝 20회권", type: "예약권", start: "2026-12-22", end: "2027-04-21", amount: 978000 }], pay: { total: 978000, card: "KB", appr_num: "1" } };
  const t = { type: "예약권", name: "퍼스널 트레이닝 20회권", start: "2026-12-22", end: "2027-04-21", status: "ACTIVE" };
  for (const [paid, warn] of [[1000000, true], [978000, false]]) {
    const { broj, db, res, flows } = setup();
    broj.add(PHONE, { tickets: [t] });
    broj.orders.push({ phone: PHONE, memo: "", paid, at: "2026-12-22" });
    await flows.saleOne(db, broj, order(pt), res);
    assert.equal(broj.pays, 0);
    assert.equal(db.last.status, "skipped");
    assert.equal(res.extra.length, warn ? 1 : 0);
    if (warn) assert.match(res.extra[0], /금액이 앱\(978,000원\)과 달라요/);
  }
});

test("일부만 이미 있음 · 같은 번호 여럿 · 새 고객 성별 없음 → 데스크", async () => {
  const a = setup();
  a.broj.add(PHONE, { tickets: [{ type: "대여권", name: "운동복 3개월", start: "2026-12-30", end: "2027-03-29", status: "ACTIVE" }] });
  await a.flows.saleOne(a.db, a.broj, order(), a.res);
  assert.equal(a.db.last.status, "desk");
  const b = setup();
  b.broj.searchCustomer = async () => ({ count: 2, cust: null, rowText: "" });
  await b.flows.saleOne(b.db, b.broj, order(), b.res);
  assert.match(b.db.last.note, /같은 번호 고객이 2명/);
  const c = setup();
  await c.flows.saleOne(c.db, c.broj, order({ member: { name: "홍길동", phone: PHONE } }), c.res);
  assert.match(c.db.last.note, /성별 없음/);
  assert.equal(a.broj.pays + b.broj.pays + c.broj.pays, 0);
});

test("세 번째 실패 — 「다음 회차에 다시」가 아니라 데스크로", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE);
  broj.pay_ = "stuck-before";
  await flows.saleOne(db, broj, order({ attempts: 2 }), res);
  assert.deepEqual(db.marks.map((m) => m.status), ["failed", "desk"]);
  assert.equal(res.failed.length, 0);
  assert.match(res.desk[0], /3번 실패/);
  const r2 = newResult();
  await flows.saleOne(db, broj, order({ attempts: 1 }), r2);
  assert.equal(r2.failed.length, 1);
});

test("진흥회 새 고객 · 수강권 결제 — 등록 뒤 한 번 · 명부 맞추기 표시", async () => {
  const { broj, db, res, flows } = setup();
  const k = toSaleJob("kwsa", {
    phone: PHONE, name: "이영희", gender: "여성", start: "2026-12-30", end: "2027-03-29", product: "153복싱짐 프리미엄 무제한 3개월 수강권",
    list_price: 540000, discount: 378000, amount: 162000, memo: "생활건강체육진흥회 3개월 · 명단 12/30", customer_note: "x", attempts: 0,
  });
  await flows.saleOne(db, broj, k, res);
  assert.equal(broj.pays, 1);
  assert.equal(res.kwsa.length, 1);
  assert.match(db.last.note, /새 고객/);
  const m = setup();
  m.broj.add(PHONE);
  await m.flows.saleOne(m.db, m.broj, order({ lines: [{ product: "153복싱짐 주3회 기간권 3개월", type: "멤버십", start: "2026-12-30", end: "2027-03-29", amount: 100000 }] }), m.res);
  assert.equal(m.res.osSync, true);
});

test("같은 회원의 결제 두 건이 한 회차에 — 둘 다 한 번씩", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE);
  await flows.saleOne(db, broj, order(), res);
  await flows.saleOne(db, broj, order({ order_id: "ffff0000-1", memo: "마이복서153 앱 결제 12/30 18:00 · 승인번호 5", pay: { total: 50000, card: "KB", appr_num: "5" }, lines: [{ product: "복싱 붕대", type: "일반상품", amount: 50000 }] }), res);
  assert.equal(broj.pays, 2);
  assert.deepEqual(db.marks.map((x) => x.status), ["done", "done"]);
});

const hold = { request_id: "h1", kind_label: "일반 홀딩", days: 15, start: "2026-12-30", end: "2027-01-13", member: { name: "홍길동", phone: PHONE }, memo: "x", attempts: 0 };

test("홀딩 — 단추 뒤 막힘: 수강권 끝 날짜로 확인해 넣음, 모르면 데스크(확인 없이 「넣음」이라 하지 않는다)", async () => {
  const mem = { end: "2027-03-22", newEnd: "2027-04-06" };
  for (const landed of [true, false]) {
    const { broj, db, res, flows } = setup();
    broj.add(PHONE, { tickets: [{ type: "멤버십", name: "3개월", start: "2026-12-23", end: landed ? mem.newEnd : mem.end, status: "HOLDING" }] });
    broj.openCustomer = async () => {};
    broj.hold = async () => { throw Object.assign(new BrojError("홀딩", "홀딩 표에 새 줄이 안 보임"), { maybeDone: true, mem, items: ["membership"] }); };
    await flows.holdOne(db, broj, hold, res);
    assert.equal(db.marks.length, 1);
    assert.equal(db.last.status, landed ? "done" : "desk");
    assert.equal(res.holds.length, landed ? 1 : 0);
    assert.equal(res.desk.length, landed ? 0 : 1);
  }
});

test("홀딩 — 이미 있음 · 날짜 겹침(데스크) · 세 번째 실패", async () => {
  const run = async (fn, h = hold) => {
    const x = setup();
    x.broj.add(PHONE);
    x.broj.openCustomer = async () => {};
    x.broj.hold = fn;
    await x.flows.holdOne(x.db, x.broj, h, x.res);
    return x;
  };
  assert.equal((await run(async () => ({ already: true }))).db.last.status, "skipped");
  const over = await run(async () => { throw Object.assign(new BrojError("홀딩", "12/29~01/12 홀딩과 날짜가 겹침"), { desk: true }); });
  assert.equal(over.db.last.status, "desk");
  const third = await run(async () => { throw new Error("Timeout"); }, { ...hold, attempts: 2 });
  assert.equal(third.db.last.status, "failed");
  assert.match(third.res.desk[0], /3번 실패/);
});

test("락커 · 운동복 맞추기 — 목록을 덜 읽으면 보내지 않고, 회차는 계속된다", async () => {
  const { broj, flows } = setup();
  let sent = null;
  const db = { rentalSync: async (rows) => { sent = rows; return { ok: true, mode: "report", diffs: 3 }; } };
  broj.readList = async (path) => { if (path.includes("rental")) throw new BrojError("목록 읽기", "300/470줄만 읽음"); return []; };
  assert.match(await flows.rentalStep(db, broj, { due: true }, []), /못 읽음/);
  assert.equal(sent, null);
  broj.readList = async (path) => (path.includes("locker") ? [{ phone_number: PHONE, end_at: Date.parse("2027-03-29T00:00:00Z"), rental_status: "ACTIVE", index: 7, locker_room_name: "개인락카" }] : []);
  assert.match(await flows.rentalStep(db, broj, { due: true }, []), /보기만\(다른 곳 3\)/);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].locker_no, "개인락카 / 8"); // index 7 = 화면 8번
});

// ── 12/30 전수 검수에서 나온 사고 상황 ──────────────────────────────

test("관리자 「다시 시도」(시도 수가 0 으로 돌아감) — 이미 들어간 결제면 매출에서 찾아 기록만", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE);
  broj.orders.push({ phone: PHONE, memo: "마이복서153 앱 결제 12/30 17:48 · 승인번호 87654321 · 클로드 자동 입력", paid: 100000, at: "2026-12-30" });
  await flows.saleOne(db, broj, order({ attempts: 0, last_note: "결제: Timeout · 다시 시도(대표)" }), res);
  assert.equal(broj.pays, 0);
  assert.equal(db.last.status, "done");
  assert.match(db.last.note, /매출내역에 이미 있음/);
});

test("데스크가 손으로 먼저 넣은 글러브 세트(메모 없음) → 또 넣지 않고 데스크 확인 · 「다시 시도」를 누르면 그때 한 번", async () => {
  const { broj, db, res, flows } = setup();
  const goods = { lines: mou().lines.slice(0, 2), pay: { total: 40000, card: "HANA", appr_num: "87654321" } };
  broj.add(PHONE);
  broj.orders.push({ phone: PHONE, memo: "", paid: 40000, at: "2026-12-30" });
  await flows.saleOne(db, broj, order(goods), res);
  assert.equal(broj.pays, 0);
  assert.equal(db.last.status, "desk");
  assert.match(db.last.note, /같은 금액 매출이 이미 있음\(40,000원 · 12\/30 · 데스크 매출 1건\)/);
  await flows.saleOne(db, broj, order({ ...goods, last_note: `${db.last.note} · 다시 시도(대표)` }), res);
  assert.equal(broj.pays, 1);
  assert.equal(db.last.status, "done");
});

test("결제하기 전 날짜의 같은 금액 매출은 다른 결제 — 그대로 넣는다", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE);
  broj.orders.push({ phone: PHONE, memo: "", paid: 100000, at: "2026-12-03" });
  await flows.saleOne(db, broj, order(), res);
  assert.equal(broj.pays, 1);
  assert.equal(db.last.status, "done");
});

test("매출내역이 안 열림 — 글러브가 든 결제는 멈추고, 기간으로 알아볼 수 있는 첫 결제는 이어 간다", async () => {
  const a = setup();
  a.broj.add(PHONE);
  a.broj.noSales = true;
  await a.flows.saleOne(a.db, a.broj, order(), a.res);
  assert.equal(a.broj.pays, 0);
  assert.equal(a.db.last.status, "failed");
  const b = setup();
  b.broj.add(PHONE);
  b.broj.noSales = true;
  const pass = { lines: [{ product: "153복싱짐 주3회 기간권 3개월", type: "멤버십", start: "2026-12-30", end: "2027-03-29", amount: 100000 }] };
  await b.flows.saleOne(b.db, b.broj, order(pass), b.res);
  assert.equal(b.broj.pays, 1);
  const c = setup(); // 다시 시도면 멈춘다
  c.broj.add(PHONE);
  c.broj.noSales = true;
  await c.flows.saleOne(c.db, c.broj, order({ ...pass, attempts: 1 }), c.res);
  assert.equal(c.broj.pays, 0);
});

test("같은 상품을 같은 날 두 번 결제(또는 취소 뒤 다시 결제) → 「이미 있음」으로 빠뜨리지 않고 데스크", async () => {
  const { broj, db, res, flows } = setup();
  const pass = { lines: [{ product: "153복싱짐 주3회 기간권 3개월", type: "멤버십", start: "2026-12-30", end: "2027-03-29", amount: 100000 }] };
  broj.add(PHONE);
  await flows.saleOne(db, broj, order(pass), res);
  assert.equal(broj.pays, 1);
  await flows.saleOne(db, broj, order({ ...pass, order_id: "eeee0000-1", memo: "마이복서153 앱 결제 12/30 19:00 · 승인번호 5", pay: { total: 100000, card: "KB", appr_num: "5" } }), res);
  assert.equal(broj.pays, 1);
  assert.equal(db.last.status, "desk");
  assert.match(db.last.note, /다른 앱 결제로 이미 들어 있음/);
});

test("진흥회 명단에서 빼고 시작일을 바꿔 다시 넣음 → 162,000원을 또 넣지 않는다", async () => {
  const { broj, db, res, flows } = setup();
  const k = (start, end) => toSaleJob("kwsa", {
    phone: PHONE, name: "이영희", gender: "여성", start, end, product: "153복싱짐 프리미엄 무제한 3개월 수강권",
    list_price: 540000, discount: 378000, amount: 162000, memo: "생활건강체육진흥회 3개월(진흥회 결제 · 계좌이체) · 마이복서153 진흥회 명단 12/30", customer_note: "x", attempts: 0,
  });
  await flows.saleOne(db, broj, k("2026-12-30", "2027-03-29"), res);
  assert.equal(broj.pays, 1);
  await flows.saleOne(db, broj, k("2027-01-04", "2027-04-03"), res);
  assert.equal(broj.pays, 1);
  assert.equal(db.last.status, "desk");
  assert.match(db.last.note, /기간이 명단\(2027-01-04~\)과 다름/);
});

test("락커가 아직 남아 있음 → 끝난 다음 날부터 이어 넣고 알린다(산 날이 겹쳐 사라지지 않게)", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE, { tickets: [{ type: "락커", name: "개인락커 3개월", start: "2026-10-02", end: "2027-01-01", status: "ACTIVE" }] });
  await flows.saleOne(db, broj, order({ lines: [mou().lines[3]], pay: { total: 30000, card: "HANA", appr_num: "87654321" } }), res);
  assert.equal(broj.pays, 1);
  assert.deepEqual([broj.added[0].start, broj.added[0].end], ["2027-01-02", "2027-04-01"]);
  assert.match(db.last.note, /2027-01-02~2027-04-01/);
  assert.match(res.extra.join(" "), /락커가 01\/01까지 남아 있어 01\/02~04\/01로 이어 넣음\(앱은 12\/30~03\/29\)/);
});

test("수강권이 겹치면 넣되 알린다", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE, { tickets: [{ type: "멤버십", name: "153복싱짐 1개월 주3회 기간권", start: "2026-12-10", end: "2027-01-09", status: "ACTIVE" }] });
  await flows.saleOne(db, broj, order({ lines: [{ product: "153복싱짐 프리미엄 무제한 3개월 수강권", type: "멤버십", start: "2026-12-30", end: "2027-03-29", amount: 100000 }] }), res);
  assert.equal(broj.pays, 1);
  assert.match(res.extra.join(" "), /01\/09까지 남아 있는데 12\/30부터 넣음 — 11일 겹쳐요/);
});

test("결제하는 사이 다른 쪽이 먼저 「넣음」으로 적음 → 두 번 들어갔을 수 있다고 알린다", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE);
  db.taken = true;
  await flows.saleOne(db, broj, order(), res);
  assert.match(res.extra.join(" "), /100,000원이 두 번 들어갔을 수 있어요/);
});

test("사람이 해야 하는 확인(이용횟수 · 증정 · 강사)은 알림에도 나온다", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE);
  await flows.saleOne(db, broj, order({ checks: ["이용횟수 36회 → 48회 확인 · 글러브·붕대 증정", "네이버 예약자(홍길순) 번호가 회원 번호와 다름"] }), res);
  assert.match(res.extra.join(" "), /해 주실 것\(홍○○\): 이용횟수 36회 → 48회 확인/);
  assert.doesNotMatch(res.extra.join(" "), /홍길순/);
});

test("홀딩 — 산 수강권 수를 넘겨 확인하게 함 · 앱 끝과 다르면 알림 · 락커 새 끝을 그대로 넘김", async () => {
  const x = setup();
  x.broj.add(PHONE, { tickets: [
    { type: "멤버십", name: "1개월", start: "2026-12-10", end: "2027-01-09", status: "ACTIVE" },
    { type: "멤버십", name: "3개월", start: "2027-01-10", end: "2027-04-09", status: "SOON_ACTIVE" },
  ] });
  let asked = null;
  x.broj.openCustomer = async () => {};
  x.broj.hold = async (h, o) => { asked = o; return { items: ["membership"], mem: { end: "2027-04-09", newEnd: "2027-04-24" }, ends: {} }; };
  await x.flows.holdOne(x.db, x.broj, { ...hold, app: { membership_end: "2027-04-24" } }, x.res);
  assert.equal(asked.passes, 2);
  assert.equal(x.db.last.status, "done");
  assert.deepEqual(x.res.extra, []);
  const y = setup();
  y.broj.add(PHONE, { tickets: [{ type: "멤버십", name: "3개월", start: "2026-12-10", end: "2027-03-09", status: "ACTIVE" }] });
  y.broj.openCustomer = async () => {};
  y.broj.hold = async () => ({ items: ["membership", "locker"], mem: { end: "2027-03-09", newEnd: "2027-03-24" }, ends: { locker: "2027-03-24" } });
  await y.flows.holdOne(y.db, y.broj, { ...hold, app: { membership_end: "2027-03-20" } }, y.res);
  assert.equal(y.db.last.status, "done");
  assert.deepEqual(y.db.last.detail, { items: ["membership", "locker"], ends: { locker: "2027-03-24" } });
  assert.match(y.res.extra[0], /수강권 끝이 앱 03\/20 · 브로제이 03\/24/);
});

test("오류 글에 전화번호가 통째로 실리지 않는다", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE);
  broj.openSale = async () => { throw new BrojError("고객 등록", `등록한 고객(${PHONE} · 010-1234-5678)이 검색에 안 보임`); };
  await flows.saleOne(db, broj, order(), res);
  assert.doesNotMatch(JSON.stringify([db.marks, res]), /01012345678|010-1234-5678/);
  assert.match(db.last.note, /…5678/);
});

test("없는 번호라 등록했는데 예전 기록이 있는 고객이 나옴 → 넣지 않고 다음 회차에 처음부터(확인을 건너뛰지 않게)", async () => {
  const { broj, db, res, flows } = setup();
  broj.registerCustomer = async (m) => { broj.add(m.phone, { totalPaid: 360000, tickets: [{ type: "멤버십", name: "3개월", start: "2026-12-01", end: "2027-02-28", status: "ACTIVE" }] }); return broj.searchCustomer(m.phone); };
  await flows.saleOne(db, broj, order(), res);
  assert.equal(broj.pays, 0);
  assert.equal(db.last.status, "failed");
  assert.match(db.last.note, /예전 기록이 있는 고객/);
  await flows.saleOne(db, broj, order({ attempts: 1 }), newResult()); // 다음 회차 — 이제 1명으로 보이고 확인을 다 거친다
  assert.equal(broj.pays, 1);
  assert.equal(db.last.status, "done");
});

// ── 12/30 두 번째 검수(반박)가 찾은 구멍 ─────────────────────────────
const pass3 = (more = {}) => ({
  order_id: "b1b2c3d4-0000-4000-8000-000000000002", attempts: 0, paid_day: "2026-12-30", memo: "마이복서153 앱 결제 12/30 18:00 · 승인번호 22222222",
  member: { name: "홍길동", phone: PHONE, gender: "남성" }, pay: { total: 462000, card: "HANA", appr_num: "22222222" },
  lines: [{ product: "153복싱짐 3개월 주3회 기간권", type: "멤버십", start: "2026-12-30", end: "2027-03-29", amount: 462000 }], ...more,
});
const asJob = (row, now = "2026-12-30T09:00:00Z") => toSaleJob("order", row, new Date(now));

test("취소하고 마일리지를 써서 다시 결제 — 앞 결제 이용권을 보고 「이미 있음」으로 넘기지 않는다", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE, { totalPaid: 480000, tickets: [{ type: "멤버십", name: "153복싱짐 3개월 주3회 기간권", start: "2026-12-30", end: "2027-03-29", status: "ACTIVE" }] });
  broj.orders.push({ phone: PHONE, memo: "마이복서153 앱 결제 12/30 17:00 · 승인번호 11111111 · 입력번호 aaaaaaaa", paid: 480000, at: "2026-12-30" });
  await flows.saleOne(db, broj, asJob(pass3()), res);
  assert.equal(broj.pays, 0);
  assert.equal(db.last.status, "desk");
  assert.match(db.last.note, /다른 앱 결제로 이미 들어 있음\(480,000원/);
});

test("매출내역이 안 열린 날 같은 이용권이 보임 → 넘기지 않고 다음에 다시", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE, { tickets: [{ type: "멤버십", name: "153복싱짐 3개월 주3회 기간권", start: "2026-12-30", end: "2027-03-29", status: "ACTIVE" }] });
  broj.noSales = true;
  await flows.saleOne(db, broj, asJob(pass3()), res);
  assert.equal(broj.pays, 0);
  assert.equal(db.last.status, "failed");
});

test("데스크가 하루 다르게 · 다른 금액으로 먼저 넣은 PT → 또 넣지 않고 묻는다 · 「다시 시도」면 넣는다", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE, { tickets: [{ type: "예약권", name: "퍼스널 트레이닝 20회권", start: "2026-12-29", end: "2027-04-28", status: "ACTIVE" }] });
  broj.orders.push({ phone: PHONE, memo: "", paid: 990000, at: "2026-12-29" });
  const pt = pass3({ pay: { total: 1000000, card: "HANA", appr_num: "22222222" }, lines: [{ product: "퍼스널 트레이닝 20회권", type: "예약권", start: "2026-12-30", end: "2027-04-29", amount: 1000000 }] });
  await flows.saleOne(db, broj, asJob(pt), res);
  assert.equal(broj.pays, 0);
  assert.equal(db.last.status, "desk");
  assert.match(db.last.note, /비슷한 이용권이 이미 있음\(퍼스널 트레이닝 20회권 12\/29~04\/28/);
  await flows.saleOne(db, broj, asJob({ ...pt, last_note: `${db.last.note} · 다시 시도(대표)` }), newResult());
  assert.equal(broj.pays, 1);
});

test("데스크가 풀세트 가운데 운동복 · 락커만 넣음 → 글러브 · 붕대를 빠뜨리지 않는다", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE, { tickets: [{ type: "대여권", name: "운동복 3개월", start: "2026-12-30", end: "2027-03-29", status: "ACTIVE" }, { type: "락커", name: "", start: "2026-12-30", end: "2027-03-29", status: "ACTIVE" }] });
  broj.orders.push({ phone: PHONE, memo: "", paid: 60000, at: "2026-12-30" });
  await flows.saleOne(db, broj, order(), res);
  assert.equal(broj.pays, 0);
  assert.equal(db.last.status, "desk");
  assert.match(db.last.note, /일부만 들어간 것일 수 있음/);
});

test("달이 바뀐 뒤 — 12/31 에 넣고 기록만 못 한 것 · 데스크가 먼저 넣은 것을 1/1 에 또 넣지 않는다", async () => {
  const jan = { now: () => new Date("2027-01-01T00:00:00Z") };
  const nye = (more) => toSaleJob("order", mou({ paid_day: "2026-12-31", ...more }), new Date("2027-01-01T00:00:00Z"));
  // ① 말일에 로봇이 넣었는데 DB 기록이 끊김
  const a = setup(jan); a.broj.today = "2027-01-01"; a.broj.add(PHONE);
  a.broj.orders.push({ phone: PHONE, memo: nye().memo, paid: 100000, at: "2026-12-31" });
  await a.flows.saleOne(a.db, a.broj, nye(), a.res);
  assert.equal(a.broj.pays, 0); assert.equal(a.db.last.status, "done");
  // ② 말일에 데스크가 손으로 넣음
  const b = setup(jan); b.broj.today = "2027-01-01"; b.broj.add(PHONE);
  b.broj.orders.push({ phone: PHONE, memo: "", paid: 100000, at: "2026-12-31" });
  await b.flows.saleOne(b.db, b.broj, nye(), b.res);
  assert.equal(b.broj.pays, 0); assert.equal(b.db.last.status, "desk");
  // ③ 1/1 에 결제일 12/31 로 누른 직후 꺼짐 → 다음 회차가 지난달 매출에서 찾는다
  const c = setup(jan); c.broj.today = "2027-01-01"; c.broj.add(PHONE);
  c.journal.put("order:a1b2c3d4", "pressed", 100000);
  c.broj.orders.push({ phone: PHONE, memo: nye().memo, paid: 100000, at: "2026-12-31" });
  await c.flows.saleOne(c.db, c.broj, nye(), c.res);
  assert.equal(c.broj.pays, 0); assert.equal(c.db.last.status, "done");
  // ④ 정말 아직 안 넣은 말일 결제는 한 번 넣는다
  const d = setup(jan); d.broj.today = "2027-01-01"; d.broj.add(PHONE);
  await d.flows.saleOne(d.db, d.broj, nye(), d.res);
  assert.equal(d.broj.pays, 1); assert.equal(d.db.last.status, "done");
});

test("락커를 두 칸 쓰는 회원의 연장 → 어디에 이을지 묻고, 넣지 않는다", async () => {
  const { broj, db, res, flows } = setup();
  const L = (end) => ({ type: "락커", name: "", start: "2026-10-01", end, status: "ACTIVE" });
  broj.add(PHONE, { tickets: [L("2027-01-10"), L("2027-05-31")] });
  await flows.saleOne(db, broj, asJob(pass3({ pay: { total: 30000, card: "HANA", appr_num: "3" }, lines: [{ product: "개인락커 3개월", type: "락커", start: "2027-01-11", end: "2027-04-10", amount: 30000 }] })), res);
  assert.equal(broj.pays, 0);
  assert.equal(db.last.status, "desk");
  assert.match(db.last.note, /락커 두 칸을 쓰고 있어 어디에 이어 넣을지 정해야 함/);
});

test("기록은 됐는데 답만 끊김 → 두 번 들어갔다는 헛알림을 보내지 않는다", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE);
  let n = 0;
  db.markJob = async (job, status, note) => { n += 1; db.marks.push({ id: job.id, status, note }); if (n === 1) throw new Error("fetch failed"); return { ok: false }; };
  await flows.saleOne(db, broj, order(), res);
  assert.equal(n, 2);
  assert.deepEqual(res.extra, []);
});

test("밤에 승인한 홀딩 — 앱 끝이 명부 맞추기로 홀딩 전 날로 되돌아가 있어도 「다름」 알림을 보내지 않는다", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE);
  broj.openCustomer = async () => {};
  broj.hold = async () => ({ items: ["membership"], mem: { end: "2027-03-09", newEnd: "2027-03-24" }, ends: {} });
  const h = { request_id: "h9", kind_label: "일반 홀딩", days: 15, start: "2026-12-30", end: "2027-01-13", member: { name: "홍길동", phone: PHONE }, app: { membership_end: "2027-03-09" }, attempts: 0 };
  await flows.holdOne(db, broj, h, res);
  assert.equal(db.last.status, "done");
  assert.deepEqual(res.extra, []);
});

// ── 같은 회차에서 한 번 더(12/30 · 노트북이 바쁘면 창이 늦게 떠 막힌다) ──────────────

/** 앞의 n 번은 그 동작에서 막힌다 */
const failFirst = (broj, name, n, make = () => new BrojError("옵션 변경", "옵션 변경 창이 안 열림")) => {
  const real = broj[name].bind(broj);
  let left = n;
  broj.tries = 0;
  broj[name] = async (...a) => { broj.tries += 1; if (left > 0) { left -= 1; throw make(); } return real(...a); };
};

test("창이 늦게 떠 한 번 막힘 → 같은 회차에서 다시 해서 넣음(실패 기록 없음 · 한 번만)", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE);
  failFirst(broj, "openSale", 1);
  await flows.saleOne(db, broj, order(), res);
  assert.equal(broj.tries, 2);
  assert.equal(broj.pays, 1);
  assert.deepEqual(db.marks.map((m) => m.status), ["done"]);
  assert.deepEqual([res.done.length, res.failed.length, res.desk.length], [1, 0, 0]);
});

test("두 번 다 막힘 → 실패 기록은 한 번 · 넣은 것 없음(20분 뒤 다시)", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE);
  failFirst(broj, "openSale", 9);
  await flows.saleOne(db, broj, order(), res);
  assert.equal(broj.tries, 2);
  assert.equal(broj.pays, 0);
  assert.deepEqual(db.marks.map((m) => m.status), ["failed"]);
  assert.equal(res.failed.length, 1);
});

test("한 번 더 하기 전에 데스크가 먼저 넣었으면 → 다시 볼 때 알아보고 안 넣음", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE);
  failFirst(broj, "openSale", 1, () => { broj.orders.push({ phone: PHONE, memo: "현장 결제", paid: 100000, at: "2026-12-30" }); return new BrojError("판매 창 열기", "늦음"); });
  await flows.saleOne(db, broj, order(), res);
  assert.equal(broj.pays, 0);
  assert.deepEqual(db.marks.map((m) => m.status), ["desk"]);
});

test("새 고객 등록을 누른 뒤 막힘 → 바로 다시 하지 않음(같은 고객을 두 번 만들지 않게)", async () => {
  const { broj, db, res, flows } = setup();
  let made = 0;
  broj.registerCustomer = async () => { made += 1; throw Object.assign(new BrojError("새 고객 등록", "등록 뒤 검색 수 0"), { later: true }); };
  await flows.saleOne(db, broj, order(), res);
  assert.equal(made, 1);
  assert.deepEqual(db.marks.map((m) => m.status), ["failed"]);
});

test("결제 단추를 누른 뒤 막혔고 브로제이에 없음 → 바로 다시 누르지 않음", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE);
  broj.pay_ = "hang"; // 누른 뒤 막힘 · 장부에는 없음
  let presses = 0;
  const pay = broj.pay.bind(broj);
  broj.pay = async (...a) => { presses += 1; return pay(...a); };
  await flows.saleOne(db, broj, order(), res);
  assert.equal(presses, 1);
  assert.deepEqual(db.marks.map((m) => m.status), ["failed"]);
});

test("크롬이 닫혔으면 다시 하지 않음", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE);
  failFirst(broj, "openSale", 9, () => { broj.dead = true; return new Error("Target page, context or browser has been closed"); });
  await flows.saleOne(db, broj, order(), res);
  assert.equal(broj.tries, 1);
});

test("홀딩도 저장 전에 막히면 같은 회차에서 한 번 더", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE, { tickets: [{ type: "멤버십", name: "M", start: "2026-12-01", end: "2027-02-28", status: "ACTIVE" }] });
  broj.openCustomer = async () => {};
  let n = 0;
  broj.hold = async () => {
    n += 1;
    if (n === 1) throw new BrojError("홀딩", "홀딩 창이 안 열림");
    return { items: ["membership"], mem: { end: "2027-02-28", newEnd: "2027-03-14" }, ends: {} };
  };
  const h = { request_id: "h1", kind_label: "일반 홀딩", days: 14, start: "2026-12-30", end: "2027-01-12", member: { name: "홍길동", phone: PHONE }, memo: "m", attempts: 0 };
  await flows.holdOne(db, broj, h, res);
  assert.equal(n, 2);
  assert.deepEqual(db.marks.map((m) => m.status), ["done"]);
  assert.equal(res.holds.length, 1);
  assert.equal(res.failed.length, 0);
});

test("시험(dry)은 막힌 것을 숨기지 않게 한 번만", async () => {
  const flows = makeFlows({ log: () => {}, journal: { get: () => null, put: () => true, done: () => true }, dry: true, sleep: async () => {}, waits: [0] });
  const broj = new FakeBroj();
  broj.add(PHONE);
  failFirst(broj, "openSale", 9);
  await flows.saleOne(null, broj, order(), newResult());
  assert.equal(broj.tries, 1);
});

test("락커만 안 보임(번호를 안 정한 락커는 목록에 안 나온다) → 「일부만」이 아니라 상품내역을 보라고 데스크로", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE, { tickets: [{ type: "대여권", name: "운동복 3개월", start: "2026-12-30", end: "2027-03-29", status: "ACTIVE" }] });
  await flows.saleOne(db, broj, order(), res);
  assert.equal(broj.pays, 0);
  assert.equal(db.last.status, "desk");
  assert.match(db.last.note, /락커 말고는 이미 있음.*미배정 락커/);
  const x = setup();
  x.broj.add(PHONE, { tickets: [{ type: "락커", name: "", start: "2026-12-30", end: "2027-03-29", status: "ACTIVE" }] }); // 운동복이 빠짐
  await x.flows.saleOne(x.db, x.broj, order(), x.res);
  assert.match(x.db.last.note, /일부만 이미 있음/);
});

// ── 12/30 두 번째 검수 ──────────────────────────────────────────────

/** 관리자 「다시 시도」와 같은 글(DB broj_entry_action) — 상태 failed · 시도 수 0 · 앞 글 뒤에 붙임 */
const pressed = (db) => ({ attempts: 0, last_note: `${db.last.note} · 다시 시도(관리자)` });
const PASS1 = { product: "153복싱짐 1개월 주3회 기간권", type: "멤버십", start: "2026-12-30", end: "2027-01-29", amount: 160000 };
const one = (more = {}) => order({ lines: [PASS1], pay: { total: 160000, card: "HANA", appr_num: "87654321" }, ...more });

test("같은 상품을 정말 두 번 산 것 — 확인하고 「다시 시도」를 누르면 「이미 있음」으로 끝내지 않고 한 번 넣는다", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE, { totalPaid: 160000, tickets: [{ type: "멤버십", name: PASS1.product, start: PASS1.start, end: PASS1.end, status: "ACTIVE" }] });
  broj.orders.push({ phone: PHONE, memo: "마이복서153 앱 결제 12/30 10:01 · 승인번호 11112222 · 입력번호 ffffffff", paid: 160000, at: "2026-12-30" });
  await flows.saleOne(db, broj, one(), res);
  assert.equal(db.last.status, "desk");
  assert.match(db.last.note, /다른 앱 결제로 이미 들어 있음/);
  await flows.saleOne(db, broj, one(pressed(db)), res);
  assert.equal(broj.pays, 1);
  assert.equal(db.last.status, "done");
});

test("확인이 둘 필요한 결제 — 「다시 시도」 두 번이면 끝난다(두 까닭 사이를 끝없이 오가지 않는다)", async () => {
  const { broj, db, res, flows } = setup();
  // 데스크가 하루 다르게 · 같은 금액으로 먼저 넣어 둔 것과 별개로 산 결제
  broj.add(PHONE, { totalPaid: 160000, tickets: [{ type: "멤버십", name: PASS1.product, start: "2026-12-29", end: "2027-01-28", status: "ACTIVE" }] });
  broj.orders.push({ phone: PHONE, memo: "", paid: 160000, at: "2026-12-29" });
  await flows.saleOne(db, broj, one(), res);
  assert.match(db.last.note, /같은 금액 매출이 이미 있음/);
  await flows.saleOne(db, broj, one(pressed(db)), res);
  assert.equal(db.last.status, "desk");
  assert.match(db.last.note, /비슷한 이용권이 이미 있음.*확인됨: 같은 금액 매출이 이미 있음/);
  await flows.saleOne(db, broj, one(pressed(db)), res);
  assert.equal(db.last.status, "done");
  assert.equal(broj.pays, 1);
});

test("취소하고 다시 산 결제 — DB 가 물은 「취소분」 확인도 다음 까닭에 이어 적는다", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE, { totalPaid: 160000, tickets: [{ type: "멤버십", name: PASS1.product, start: PASS1.start, end: PASS1.end, status: "ACTIVE" }] });
  broj.orders.push({ phone: PHONE, memo: "마이복서153 앱 결제 12/30 10:01 · 승인번호 11112222 · 입력번호 ffffffff", paid: 160000, at: "2026-12-30" });
  // broj_entry_pending 이 적는 글 그대로
  const why = "앞 결제(12/30 160,000원) 취소분이 브로제이에 남아 있을 수 있음 — 환불 기록부터 하고 「다시 시도」를 눌러 주세요";
  await flows.saleOne(db, broj, one({ attempts: 0, last_note: `${why} · 다시 시도(관리자)` }), res);
  assert.equal(db.last.status, "desk");
  assert.match(db.last.note, /다른 앱 결제로 이미 들어 있음.*확인됨: .*취소분이 브로제이에 남아 있을 수 있음/);
  await flows.saleOne(db, broj, one(pressed(db)), res);
  assert.equal(broj.pays, 1);
  assert.equal(db.last.status, "done");
});

test("결제 직후 꺼진 건을 다음 회차가 매출에서 찾음 → 사람이 할 일과 락커 번호도 같이 알린다", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE);
  broj.orders.push({ phone: PHONE, memo: "마이복서153 앱 결제 12/30 17:48 · 승인번호 87654321 · 입력번호 a1b2c3d4", paid: 100000, at: "2026-12-30" });
  await flows.saleOne(db, broj, order({ checks: ["PT 이용횟수 11회로 고쳐 주세요"] }), res);
  assert.equal(broj.pays, 0);
  assert.equal(db.last.status, "done");
  assert.equal(res.locker, true);
  assert.match(res.extra.join(" "), /해 주실 것\(홍○○\): PT 이용횟수 11회/);
});

test("한 번 막혔다가 같은 회차에 다시 할 때 — 결제 창이 덧붙인 확인할 일이 두 번 적히지 않는다", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE);
  const real = broj.pay.bind(broj);
  let n = 0;
  broj.pay = async (job, opt) => { job.checks.push("할부 6개월은 브로제이에 없어 일시불로 넣음"); n += 1; if (n === 1) throw new Error("locator.click: Timeout 15000ms exceeded."); return real(job, opt); };
  const job = order();
  await flows.saleOne(db, broj, job, res);
  assert.equal(broj.pays, 1);
  assert.equal(db.last.note.match(/할부 6개월/g).length, 1);
  assert.equal(job.checks.filter((c) => /할부/.test(c)).length, 0); // 받은 일은 그대로
});

// ── 무작위 · 경계값 검수에서 나온 것(12/30 밤) ─────────────────────

test("진흥회 — 12월에 넣고 명단에서 뺐다가 1월에 시작일을 바꿔 다시 올림 → 석 달 앞 매출까지 보고 또 넣지 않는다", async () => {
  for (const day of ["2027-01-07", "2027-01-08", "2027-02-20"]) {
    let t = "2026-12-28";
    const { broj, db, res, flows } = setup({ now: () => new Date(`${t}T01:00:00Z`) });
    const k = (start, end) => toSaleJob("kwsa", {
      phone: PHONE, name: "이영희", gender: "여성", start, end, product: "153복싱짐 프리미엄 무제한 3개월 수강권",
      list_price: 540000, discount: 378000, amount: 162000, memo: `생활건강체육진흥회 3개월(진흥회 결제 · 계좌이체) · 마이복서153 진흥회 명단 ${t.slice(5).replace("-", "/")}`, customer_note: "x", attempts: 0,
    });
    broj.today = t;
    await flows.saleOne(db, broj, k("2026-12-28", "2027-03-27"), res);
    assert.equal(broj.pays, 1);
    t = day; broj.today = day;
    await flows.saleOne(db, broj, k("2027-03-01", "2027-05-31"), res);
    assert.equal(broj.pays, 1, day);
    assert.equal(db.last.status, "desk");
  }
});

test("번호를 안 정한 락커는 고객 정보에 안 보인다 → 데스크가 다른 금액으로 먼저 넣었으면 묻고, 매출을 못 본 날은 멈춘다", async () => {
  const locker = order({ lines: [{ ...mou().lines[3], amount: 27000 }], pay: { total: 27000, card: "HANA", appr_num: "87654321" } });
  const a = setup();
  a.broj.add(PHONE);
  a.broj.orders.push({ phone: PHONE, memo: "", paid: 30000, at: "2026-12-30" });
  await a.flows.saleOne(a.db, a.broj, locker, a.res);
  assert.equal(a.broj.pays, 0);
  assert.match(a.db.last.note, /데스크에서 따로 넣은 매출이 있음/);
  const b = setup();
  b.broj.add(PHONE);
  b.broj.noSales = true;
  await b.flows.saleOne(b.db, b.broj, locker, b.res);
  assert.equal(b.broj.pays, 0);
  assert.equal(b.db.last.status, "failed");
});

test("데스크가 다른 상품 이름으로 같은 기간을 먼저 넣음 → 뒤로 밀어 또 넣지 않고 묻는다", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE, { tickets: [{ type: "대여권", name: "운동복 1개월", start: "2026-12-30", end: "2027-03-29", status: "ACTIVE" }] });
  await flows.saleOne(db, broj, order({ lines: [{ ...mou().lines[2], amount: 27000 }], pay: { total: 27000, card: "HANA", appr_num: "87654321" } }), res);
  assert.equal(broj.pays, 0);
  assert.match(db.last.note, /비슷한 이용권이 이미 있음\(운동복 1개월/);
});

test("같은 번호인데 브로제이 고객 이름이 다름(부모 번호로 가입한 자녀) → 넣되 알린다 · 별칭 · 빈칸 차이는 조용히", async () => {
  const run = async (name) => {
    const x = setup();
    x.broj.add(PHONE, { name });
    await x.flows.saleOne(x.db, x.broj, order(), x.res);
    assert.equal(x.broj.pays, 1);
    return x.res.extra.join(" ");
  };
  assert.match(await run("김부모"), /앱 이름은 홍○○인데 브로제이의 이 번호 고객은 김○○/);
  for (const same of ["홍길동", "홍 길동", "홍길동A", "홍길동(9월)"]) assert.equal(await run(same), "", same);
});

test("확인하고 「다시 시도」를 눌렀는데 화면이 막힌 사이 데스크가 또 넣음 → 확인한 수보다 늘었으니 다시 묻는다", async () => {
  const { broj, db, res, flows } = setup();
  const band = { lines: [mou().lines[1]], pay: { total: 10000, card: "HANA", appr_num: "87654321" } };
  broj.add(PHONE);
  broj.orders.push({ phone: PHONE, memo: "", paid: 10000, at: "2026-12-29" });
  await flows.saleOne(db, broj, order(band), res);
  assert.match(db.last.note, /데스크 매출 1건/);
  broj.pay_ = "stuck-before";
  await flows.saleOne(db, broj, order({ ...band, ...pressed(db) }), res);
  assert.equal(db.last.status, "failed");
  assert.match(db.last.note, /확인됨: 같은 금액 매출이 이미 있음 · 데스크 매출 1건/);
  broj.pay_ = "ok";
  // 그대로면 이어서 넣고, 데스크가 하나 더 넣었으면 묻는다
  broj.orders.push({ phone: PHONE, memo: "", paid: 10000, at: "2026-12-30" });
  await flows.saleOne(db, broj, order({ ...band, attempts: 1, last_note: db.last.note }), res);
  assert.equal(broj.pays, 0);
  assert.equal(db.last.status, "desk");
  assert.match(db.last.note, /데스크 매출 2건/);
  await flows.saleOne(db, broj, order({ ...band, ...pressed(db) }), res);
  assert.equal(broj.pays, 1);
});

test("데스크가 메모에 「자동 입력 안 돼서 직접 넣음」이라고 적음 → 로봇이 넣은 것으로 읽지 않는다", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE);
  broj.orders.push({ phone: PHONE, memo: "로봇 자동 입력 안 돼서 직접 넣음", paid: 10000, at: "2026-12-30" });
  await flows.saleOne(db, broj, order({ lines: [mou().lines[1]], pay: { total: 10000, card: "HANA", appr_num: "87654321" } }), res);
  assert.equal(broj.pays, 0);
  assert.equal(db.last.status, "desk");
});

test("네이버 — 예약번호 없이 같은 날 확인한 두 건(메모가 같음) → 둘째도 들어간다 · 같은 건을 다시 하면 안 들어간다", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE);
  const n = (id, start, end) => toSaleJob("naver", {
    id, paid_day: "2026-12-30", memo: "네이버 예약 결제 12/30 · 마이복서153 데스크 확인 12/30", member: { name: "홍길동", phone: PHONE, gender: "남성" },
    pay: { total: 198000 }, lines: [{ product: "153복싱짐 1개월 주3회 기간권", type: "멤버십", start, end, amount: 198000 }], attempts: 0,
  }, new Date("2026-12-30T09:00:00Z"));
  await flows.saleOne(db, broj, n("7f3a91c2-1111", "2026-12-30", "2027-01-29"), res);
  await flows.saleOne(db, broj, n("c04be8d7-2222", "2027-01-30", "2027-02-27"), res);
  assert.equal(broj.pays, 2);
  await flows.saleOne(db, broj, n("c04be8d7-2222", "2027-01-30", "2027-02-27"), res);
  assert.equal(broj.pays, 2);
  assert.match(db.last.note, /매출내역에 이미 있음/);
});

test("뒤에 예정된 수강권과 겹쳐도 알린다", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE, { tickets: [{ type: "멤버십", name: "153복싱짐 1개월 주3회 기간권", start: "2027-01-10", end: "2027-04-09", status: "SOON_ACTIVE" }] });
  await flows.saleOne(db, broj, order({ lines: [{ product: "153복싱짐 프리미엄 무제한 3개월 수강권", type: "멤버십", start: "2026-12-30", end: "2027-03-29", amount: 100000 }] }), res);
  assert.equal(broj.pays, 1);
  assert.match(res.extra.join(" "), /01\/10부터 예정된 수강권이 있는데 12\/30~03\/29로 넣음 — 79일 겹쳐요/);
});

// ── 12/31 반박 · 사각 검수 ──────────────────────────────────────────

const PT = { product: "퍼스널 트레이닝 10회권", type: "예약권", start: "2026-12-30", end: "2027-02-27", price: 700000, amount: 700000 };
const live = (l) => ({ type: l.type, name: l.product, start: l.start, end: l.end, status: "ACTIVE" });
const kwsaJob = (start, end, day, more = {}) => toSaleJob("kwsa", {
  phone: PHONE, name: "이영희", gender: "여성", start, end, product: "153복싱짐 프리미엄 무제한 3개월 수강권",
  list_price: 540000, discount: 378000, amount: 162000, memo: `생활건강체육진흥회 3개월(진흥회 결제 · 계좌이체) · 마이복서153 진흥회 명단 ${day}`, customer_note: "x", attempts: 0, ...more,
});

test("「두 번 산 것이 맞다」고 누른 뒤 로봇이 넣기 전에 데스크가 손으로 넣음(금액이 달라도) → 또 넣지 않는다", async () => {
  for (const [line, paid] of [[PASS1, 160000], [PASS1, 152000], [PT, 700000], [PT, 665000]]) {
    const { broj, db, res, flows } = setup();
    broj.add(PHONE, { tickets: [live(line)] });
    broj.orders.push({ phone: PHONE, memo: "마이복서153 앱 결제 12/30 10:01 · 승인번호 11112222 · 입력번호 ffffffff", paid: line.amount, at: "2026-12-30" });
    const job = (more = {}) => order({ lines: [line], pay: { total: line.amount, card: "HANA", appr_num: "87654321" }, same_paid: 1, ...more });
    await flows.saleOne(db, broj, job(), res);
    assert.match(db.last.note, /다른 앱 결제로 이미 들어 있음/);
    // 누른 사이 데스크가 넣음
    broj.people.get(PHONE).tickets.push(live(line));
    broj.orders.push({ phone: PHONE, memo: "", paid, at: "2026-12-30" });
    await flows.saleOne(db, broj, job(pressed(db)), res);
    assert.equal(broj.pays, 0, `${line.product} ${paid}`);
    assert.equal(db.last.status, "skipped");
  }
});

test("첫 건은 로봇 · 둘째는 데스크가 넣은 같은 상품 두 번 → 「매출은 1건」이라고 틀리게 묻지 않고 이미 있음", async () => {
  const { broj, db, res, flows } = setup();
  broj.add(PHONE, { tickets: [live(PT), live(PT)] });
  broj.orders.push({ phone: PHONE, memo: "마이복서153 앱 결제 12/30 10:01 · 승인번호 11112222 · 입력번호 ffffffff", paid: 700000, at: "2026-12-30" });
  broj.orders.push({ phone: PHONE, memo: "", paid: 700000, at: "2026-12-30" });
  await flows.saleOne(db, broj, order({ lines: [PT], pay: { total: 700000, card: "HANA", appr_num: "87654321" }, same_paid: 1 }), res);
  assert.equal(broj.pays, 0);
  assert.equal(db.last.status, "skipped");
});

test("용품만 산 결제 — 확인한 뒤 데스크가 정가로 넣어도 늘어난 것을 알아본다 · 금액이 아주 다른 매출은 묻지 않는다", async () => {
  const goods = { lines: [{ ...mou().lines[0], price: 50000, amount: 40000 }, { ...mou().lines[1], price: 10000 }], pay: { total: 50000, card: "HANA", appr_num: "87654321" } };
  const { broj, db, res, flows } = setup();
  broj.add(PHONE);
  broj.orders.push({ phone: PHONE, memo: "글러브(가족 것)", paid: 50000, at: "2026-12-29" });
  await flows.saleOne(db, broj, order(goods), res);
  assert.match(db.last.note, /데스크 매출 1건/);
  broj.orders.push({ phone: PHONE, memo: "", paid: 60000, at: "2026-12-30" }); // 누른 사이 정가로 넣음
  await flows.saleOne(db, broj, order({ ...goods, ...pressed(db) }), res);
  assert.equal(broj.pays, 0);
  assert.match(db.last.note, /데스크 매출 2건/);
  // 어제 데스크에서 산 수강권 180,000 · 음료 5,000 은 락커 결제와 상관없다
  const b = setup();
  b.broj.add(PHONE);
  b.broj.orders.push({ phone: PHONE, memo: "", paid: 180000, at: "2026-12-29" }, { phone: PHONE, memo: "", paid: 5000, at: "2026-12-30" });
  await b.flows.saleOne(b.db, b.broj, order({ lines: [{ ...mou().lines[3], price: 30000 }], pay: { total: 30000, card: "HANA", appr_num: "87654321" } }), b.res);
  assert.equal(b.broj.pays, 1);
});

test("진흥회 — 매출을 못 본 날은 기간만 보고 넣지 않는다 · 석 달을 마치고 다시 등록한 것은 새 결제", async () => {
  const a = setup();
  a.broj.add(PHONE);
  a.broj.noSales = true;
  await a.flows.saleOne(a.db, a.broj, kwsaJob("2026-12-30", "2027-03-29", "12/30"), a.res);
  assert.equal(a.broj.pays, 0);
  assert.equal(a.db.last.status, "failed");
  assert.equal(a.res.noHandoff, true); // 클로드 크롬 대타에게 넘기지 않는다
  let t = "2026-12-28";
  const b = setup({ now: () => new Date(`${t}T01:00:00Z`) });
  b.broj.today = t;
  await b.flows.saleOne(b.db, b.broj, kwsaJob("2026-12-28", "2027-03-27", "12/28"), b.res);
  t = "2027-03-20"; b.broj.today = t;
  await b.flows.saleOne(b.db, b.broj, kwsaJob("2027-03-28", "2027-06-27", "03/20"), b.res);
  assert.equal(b.broj.pays, 2);
  assert.equal(b.db.last.status, "done");
  // 진흥회는 석 달을 보되 꼭 봐야 하는 달은 따로 넘긴다(먼 달 하나가 안 열려도 이번 달 것은 본다)
  const asked = [];
  const c = setup({ now: () => new Date("2026-12-28T01:00:00Z") });
  c.broj.add(PHONE);
  c.broj.ordersOf = async (p, o) => { asked.push(o); return []; };
  await c.flows.saleOne(c.db, c.broj, kwsaJob("2026-12-28", "2027-03-27", "12/28"), c.res);
  assert.deepEqual(asked[0], { back: 3, need: 0 });
});

test("회차가 너무 길어졌으면(노트북이 잠들었다 깸) 결제 단추를 누르지 않는다", async () => {
  const journal = new Journal(join(mkdtempSync(join(tmpdir(), "broj-flow-")), "journal.json"));
  const flows = makeFlows({ log: () => {}, journal, sleep: async () => {}, waits: [0], now: () => new Date("2026-12-30T09:00:00Z"), expired: () => true });
  const [broj, db, res] = [new FakeBroj(), new FakeDb(), newResult()];
  broj.add(PHONE);
  await flows.saleOne(db, broj, order(), res);
  assert.equal(broj.pays, 0);
  assert.equal(db.last.status, "failed");
  assert.match(db.last.note, /누르지 않고 멈춤/);
  assert.equal(journal.get("order:a1b2c3d4"), null);
});

test("막힌 까닭의 자세한 줄은 로그에만 — 이름 · 번호는 가린다", async () => {
  const said = [];
  const journal = new Journal(join(mkdtempSync(join(tmpdir(), "broj-flow-")), "journal.json"));
  const flows = makeFlows({ log: (...x) => said.push(x.join(" ")), journal, sleep: async () => {}, waits: [0], now: () => new Date("2026-12-30T09:00:00Z") });
  const [broj, db, res] = [new FakeBroj(), new FakeDb(), newResult()];
  broj.add(PHONE);
  broj.addLine = async () => { throw new Error("locator.click: Timeout 15000ms exceeded.\nCall log:\n  - waiting for getByRole('button', { name: '홍길동 (남) 010-1234-5678' })"); };
  await flows.saleOne(db, broj, order(), res);
  const all = said.join("\n");
  assert.match(all, /waiting for getByRole\('button', \{ name: '홍○○ \(남\) …5678' \}\)/);
  assert.doesNotMatch(all, /홍길동|1234-5678/);
  assert.doesNotMatch(db.last.note, /waiting for/);
});

test("데스크 몫 — 한 줄의 기록이 거절돼도 나머지를 적고 회차가 이어진다 · DB 가 끊긴 것이면 멈춘다", async () => {
  const { flows, res } = setup();
  const marks = [];
  const no = (status) => Object.assign(new Error(`DB broj_entry_mark ${status}: BAD`), { status });
  const o = (id, why, attempts = 0) => ({ order_id: id, desk: [why], attempts, member: { name: "홍길동" } });
  const db = { entryMark: async (id, status, why) => { if (id === "bad") throw no(400); marks.push([id, status, why]); return { ok: true }; } };
  await flows.deskWork(db, { cancels: [], orderDesk: [o("bad", "상품 짝 없음"), o("ok", "상품 짝 없음"), o("odd", "넣을 내용을 못 만듦(x)"), o("odd3", "넣을 내용을 못 만듦(x)", 2)] }, res, []);
  // 못 만든 계획은 실패로 적어 저절로 다시 하고, 세 번째부터 데스크로
  assert.deepEqual(marks.map((m) => m.slice(0, 2)), [["ok", "desk"], ["odd", "failed"], ["odd3", "desk"]]);
  assert.match(res.extra.join(" "), /앱 결제 한 건을 앱에 못 적었어요/);
  assert.equal(res.noHandoff, true);
  await assert.rejects(flows.deskWork({ entryMark: async () => { throw no(503); } }, { orderDesk: [o("a", "x")] }, newResult(), []), /503/);
});

test("양도 — 「양도하기」를 누른 뒤 확인이 안 되면 「끝」도 「실패」도 아니고 데스크", async () => {
  const { flows, res } = setup();
  const marks = [];
  const db = { transferMark: async (id, status, note) => { marks.push([status, note]); return { ok: true }; } };
  const broj = {
    nameOf: (f, n) => n, searchCustomer: async () => ({ count: 1 }), openCustomer: async () => {}, resetPage: async () => {}, shot: async () => {},
    transfer: async () => { throw Object.assign(new BrojError("양도", "「양도하기」 뒤에도 창이 남아 있음"), { maybeDone: true }); },
  };
  await flows.transferOne(db, broj, { request_id: "t1", member: { name: "김양도", phone: PHONE }, to: { name: "이양수", phone: "01099998888" } }, res);
  assert.equal(marks.length, 1);
  assert.equal(marks[0][0], "desk");
  assert.match(marks[0][1], /양도 단추까지 눌렀는데 들어갔는지 확인 못 함/);
  assert.equal(res.transfers.length, 0);
  assert.equal(res.desk.length, 1);
});

test("출입문 사진 — 올리는 사이 지웠으면 바로 지움 · 못 찾는 분은 이틀 · 열흘에 알림 · 데스크가 지운 것은 요청을 닫음", async () => {
  const { flows, res } = setup();
  const dir = join(mkdtempSync(join(tmpdir(), "broj-photo-")), "photos");
  const told = new Set();
  const once = (k) => { if (told.has(k)) return false; told.add(k); return true; };
  const lines = [];
  const calls = [];
  const photo = (id, phone, sent) => ({ r_user_id: id, r_name: "홍길동", r_phone: phone, r_photo_b64: "AAAA", r_sent_at: sent });
  const broj = {
    resetPage: async () => {},
    searchCustomer: async (p) => ({ count: { "01000000002": 0, "01000000003": 2 }[p] ?? 1, cust: p === "01000000005" ? { photoKnown: true, photo: null } : { photoKnown: true, photo: "x.jpg" } }),
    uploadPhoto: async (f, p) => { calls.push(`up ${p.slice(-1)}`); },
    removePhoto: async (f, p) => { calls.push(`rm ${p.slice(-1)}`); return p === "01000000001"; },
  };
  const db = {
    photoUploaded: async (id, sent) => { calls.push(`mark ${id} ${sent.slice(0, 10)}`); return id === "gone" ? { ok: false, why: "gone" } : id === "new" ? { ok: false, why: "changed" } : { ok: true }; },
    photoWithdrawDone: async (id) => { calls.push(`done ${id}`); return { ok: true }; },
  };
  const s = {
    photos: [
      photo("a", "01000000009", "2026-12-30T01:00:00.123456+00:00"), photo("gone", "01000000001", "2026-12-30T01:00:00+00:00"), photo("new", "01000000008", "2026-12-30T01:00:00+00:00"),
      photo("none1", "01000000002", "2026-12-30T01:00:00+00:00"), photo("none2", "01000000002", "2026-12-27T01:00:00+00:00"), photo("two10", "01000000003", "2026-12-19T01:00:00+00:00"),
    ],
    withdraws: [photo("byhand", "01000000005"), photo("noBtn", "01000000006"), photo("lost", "01000000002")],
  };
  const opt = { dir, onceADay: once, onceEver: once };
  assert.equal(await flows.photoWork(db, broj, s, res, lines, opt), 0);
  assert.equal(res.photos, 1); // 지웠거나 새로 보낸 것은 「올림」으로 세지 않는다
  assert.ok(calls.includes("rm 1") && calls.includes("done gone")); // 올리는 사이 지운 분 — 같은 회차에 바로 지움
  assert.ok(!calls.includes("rm 8")); // 새로 찍어 보낸 분은 지우지 않는다(다음 회차에 새것을 올림)
  assert.ok(calls.includes("done byhand") && !calls.includes("rm 5")); // 이미 사진이 없으면 요청을 닫는다
  const text = lines.join("\n");
  assert.match(text, /이 번호 고객이 없어서 3일째 못 올렸어요/);
  assert.match(text, /이 번호 고객이 2명이라 11일째 못 올렸어요/);
  assert.match(text, /지우기 요청 홍○○ — 브로제이에서 손으로 지워 주세요/);
  assert.match(text, /지우기 요청 홍○○ — 브로제이에 이 번호 고객이 없어요/);
  assert.equal(lines.length, 4); // 오늘 보낸 분(none1)은 아직 알리지 않는다
  await flows.photoWork(db, broj, { photos: s.photos.slice(3), withdraws: s.withdraws.slice(1) }, newResult(), lines, opt);
  assert.equal(lines.length, 4); // 같은 부탁을 되풀이하지 않는다
});

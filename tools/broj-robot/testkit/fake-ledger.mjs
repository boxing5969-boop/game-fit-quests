// 가짜 브로제이 장부(12/30 밤) — 무작위 시험(test/fuzz.test.mjs)이 쓴다. 진짜처럼 군다:
//   ① 번호를 안 정한 락커(미배정)는 고객 정보에 안 보인다 ② 매출내역은 이번 달만(back 만큼 앞 달) ③ 넣은 매출 · 이용권을 기억한다(누가 넣었는지도)
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BrojError } from "../src/broj.mjs";
import { makeFlows } from "../src/flows.mjs";
import { Journal } from "../src/journal.mjs";
import * as P from "../src/plan.mjs";

export { P };
export const PHONE = "01012345678";
export class Real {
  constructor(now) { this.now = now; this.people = new Map(); this.orders = []; this.log = []; this.mode = "ok"; }
  get today() { return P.kstDay(this.now()); }
  add(phone = PHONE, c = {}) { this.people.set(phone, { key: "1", name: "홍길동", phone, totalPaid: 0, tickets: [], ...c }); return this; }
  // 데스크가 손으로 넣음 — number 를 안 정한 락커는 안 보임
  hand(phone, { lines = [], paid, at = this.today, memo = "", number = true }) {
    const c = this.people.get(phone); c.totalPaid += paid;
    for (const l of lines) c.tickets.push({ type: l.type, name: P.scrub(l.product).replace(/\s+/g, " ").trim(), start: l.start, end: l.end, status: l.status ?? "ACTIVE", hidden: l.type === "락커" && !number });
    this.orders.push({ phone, memo: memo.replace(/\s+/g, " ").trim(), paid, at, by: "desk", what: lines.map((l) => l.product).join("+") });
  }
  nameOf(f, fb) { return f?.cust?.name ?? fb; }
  async searchCustomer(phone) {
    const c = this.people.get(phone);
    return { count: c ? 1 : 0, cust: c ? { ...c, tickets: c.tickets.filter((t) => !t.hidden).map((t) => ({ ...t })) } : null, rowText: "" };
  }
  async ordersOf(phone, { back = 0 } = {}) {
    const no = (d) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7));
    return this.orders.filter((o) => o.phone === phone && no(this.today) - no(o.at) <= back && no(this.today) >= no(o.at)).map((o) => ({ ...o }));
  }
  async registerCustomer(m) { this.add(m.phone, { name: m.name }); return this.searchCustomer(m.phone); }
  async openSale(f, phone) { this.at = phone; } async addLine() {} async setOptions() {} async checkCart() {}
  async pay(job, { onPress } = {}) {
    if ((await onPress()) === false) throw new BrojError("결제", "기록 못 남김");
    if (this.mode === "nocommit") throw Object.assign(new Error("Timeout"), { pressed: true });
    const c = this.people.get(this.at); c.totalPaid += job.total;
    for (const l of job.lines) if (l.start) c.tickets.push({ type: l.type === "수강권" ? "멤버십" : l.type ?? "멤버십", name: String(l.product).replace(/\s+/g, " ").trim(), start: l.start, end: l.end, status: "ACTIVE", hidden: l.type === "락커" });
    this.orders.push({ phone: this.at, memo: job.memo, paid: job.total, at: job.payDay ?? this.today, by: "robot", id: job.id, lines: job.lines, what: job.lines.map((l) => l.product).join("+") });
    return { paid: true };
  }
  async closeSale() {} async resetPage() {} async shot() {}
}
export class Db { constructor() { this.marks = []; } async markJob(job, status, note, customer, detail) { this.marks.push({ id: job.id, status, note, customer, detail }); return { ok: true }; } get last() { return this.marks.at(-1); } }
export function rig(nowIso) {
  let t = Date.parse(nowIso); const now = () => new Date(t);
  const dir = mkdtempSync(join(tmpdir(), "broj-fuzz-")); const journal = new Journal(join(dir, "journal.json"), () => t);
  const flows = makeFlows({ log: () => {}, journal, sleep: async () => {}, waits: [0], now });
  const broj = new Real(now); const db = new Db();
  const run = async (kind, row) => { const res = P.newResult(); await flows.saleOne(db, broj, P.toSaleJob(kind, row, now()), res); return res; };
  return { broj, db, journal, run, now, dir, set: (iso) => { t = Date.parse(iso); } };
}

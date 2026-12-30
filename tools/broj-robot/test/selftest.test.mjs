// 자체 점검(selftest.mjs) — 시험할 회원 고르기 · 시험 옵션이 진짜 회차로 새지 않는지
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pickPeople, selfTest } from "../src/selftest.mjs";
import { customerFrom } from "../src/tap.mjs";

const at = (d) => Date.parse(`${d}T00:00:00+09:00`);
const row = (key, phone, passes) => ({
  key, name: "홍길동", phone_number: phone,
  memberships: passes.map(([s, e, st]) => ({ name: "153복싱짐 프리미엄 무제한 3개월 수강권", start_at: at(s), end_at: at(e) + 86399999, ticket_status: st })),
});

test("시험할 회원 — 이용 중 하나 · 이용 중 + 예정 · 홀딩 · 곧 끝남 · 같은 번호 둘은 뺀다", () => {
  const rows = [
    row(1, "01000000001", [["2026-12-01", "2026-12-31", "SOON_INACTIVE"]]),
    row(2, "01000000002", [["2026-12-01", "2027-02-28", "HOLDING"]]),
    row(3, "01000000003", [["2026-12-01", "2027-02-28", "ACTIVE"]]),
    row(4, "01000000003", [["2026-12-01", "2027-02-28", "ACTIVE"]]),
    row(5, "01000000005", [["2026-12-01", "2027-02-28", "ACTIVE"], ["2027-03-01", "2027-05-31", "SOON_ACTIVE"]]),
    row(6, "01000000006", [["2026-12-01", "2027-02-28", "ACTIVE"]]),
    row(7, "", [["2026-12-01", "2027-02-28", "ACTIVE"]]),
  ];
  const p = pickPeople(rows, "2026-12-30");
  assert.equal(p.one.key, "6");
  assert.equal(p.two.key, "5");
  assert.equal(p.total, 7);
  assert.equal(pickPeople([], "2026-12-30").one, null);
});

test("번호를 빠뜨린 시험 옵션 · 오타는 아무것도 하지 않는다(예전엔 진짜 회차로 돌았다)", () => {
  const home = mkdtempSync(join(tmpdir(), "broj-home-"));
  writeFileSync(join(home, "export-key.txt"), "k".repeat(40));
  writeFileSync(join(home, "robot.json"), JSON.stringify({ supabaseUrl: "http://127.0.0.1:9" }));
  for (const opt of ["--probe-all", "--probe=", "--probe-hold=0101", "--probe-photo", "--probe-something", "--dry", "--probe 01012345678"]) {
    const r = spawnSync(process.execPath, ["src/run.mjs", opt], { env: { ...process.env, BROJ_HOME: home }, encoding: "utf8", timeout: 20000 });
    assert.ok(r.status === 1 || r.status === 2, `${opt}: ${r.status} ${r.stdout}${r.stderr}`);
    assert.match(r.stdout, /아무것도 하지 않음/);
    assert.doesNotMatch(r.stdout, /회차 시작|할 일:/);
  }
});

/** 점검이 부르는 화면만 흉내 낸 가짜 브로제이 — 결제 · 홀딩은 반드시 dryRun 으로 불려야 한다 */
const fakeScreen = () => {
  const one = { ...row(6, "01000000006", [["2026-12-01", "2027-02-28", "ACTIVE"]]), total_payment_amount: 1 };
  const c = customerFrom(one);
  return {
    saved: 0, tap: { mark: () => 0, all: () => [{ key: "6" }] }, saleHow: "번호 + 열쇠",
    readList: async (path) => (path.includes("customer/customer") ? [one] : []),
    resetPage: async () => {}, closeSale: async () => {}, shot: async () => {},
    searchCustomer: async (p) => (p === "01000000006" ? { count: 1, cust: c, rowText: "x" } : { count: 0, cust: null }),
    ordersOf: async () => [{ at: "2026-12-30", memo: "", paid: 1, status: "COMPLETE" }], openSale: async () => {}, saleCustomerOk: async () => { throw new Error("다름"); },
    addLine: async () => {}, setOptions: async () => {}, checkCart: async () => {}, openCustomer: async () => {}, holdRows: async () => ({ list: [] }), photoProbe: async () => "칸 1",
    async pay(job, { dryRun } = {}) { if (!dryRun) this.saved += 1; },
    async hold(h, { dryRun } = {}) { if (!dryRun) this.saved += 1; return { items: ["membership"], ends: {}, mem: { end: "2027-02-28", newEnd: "2027-03-15" }, prods: [] }; },
  };
};
const { shapes } = JSON.parse(readFileSync(new URL("./probe-shapes.json", import.meta.url), "utf8"));
const run = (b, more = {}) => selfTest(b, { log: () => {}, shapes, setAllOptions: async () => {}, now: new Date("2026-12-30T10:00:00Z"), ...more });

test("자체 점검 — 모든 단계가 저장 없이 돌고 · 막힌 단계가 있어도 끝까지 본다", async () => {
  const b = fakeScreen();
  const r = await run(b);
  assert.equal(r.bad, 0, r.out.filter((x) => !x.ok).map((x) => `${x.name}: ${x.note}`).join(" / "));
  assert.equal(b.saved, 0);
  assert.ok(r.out.length >= shapes.length + 8);
  assert.equal(r.stopped, false);
  const broken = fakeScreen();
  broken.addLine = async (l) => { if (/락커/.test(l.product)) throw new Error("상품 카드 없음"); };
  const r2 = await run(broken);
  assert.ok(r2.bad >= 1);
  assert.equal(r2.out.length, r.out.length);
  assert.equal(broken.saved, 0);
});

test("자체 점검 중 새 결제가 오면 바로 멈추고 비켜 준다", async () => {
  let asked = 0;
  const r = await run(fakeScreen(), { stop: async () => { asked += 1; return asked > 5; } });
  assert.equal(r.stopped, true);
  assert.equal(r.out.length, 5);
  assert.equal(asked, 6); // 멈춘 뒤에는 더 묻지 않는다
});

// 자체 점검(selftest.mjs) — 시험할 회원 고르기 · 시험 옵션이 진짜 회차로 새지 않는지
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Broj } from "../src/broj.mjs";
import { packNotices } from "../src/plan.mjs";
import { checkupNotice, pickPeople, selfTest } from "../src/selftest.mjs";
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
    saved: 0, monthsSeen: 3, tap: { mark: () => 0, all: () => [{ key: "6" }] }, saleHow: "번호 + 열쇠",
    readList: async (path) => (path.includes("customer/customer") ? [one] : []),
    resetPage: async () => {}, closeSale: async () => {}, shot: async () => {},
    searchCustomer: async (p) => (p === "01000000006" ? { count: 1, cust: c, rowText: "x" } : { count: 0, cust: null }),
    ordersOf: async () => [{ at: "2026-12-30", memo: "", paid: 1, status: "COMPLETE" }], openSale: async () => {}, saleCustomerOk: async () => { throw new Error("다름"); },
    addLine: async () => {}, setOptions: async () => {}, checkCart: async () => {}, openCustomer: async () => {}, holdRows: async () => [], photoProbe: async () => "칸 1",
    async registerCustomer(m, note, { dryRun } = {}) { if (!dryRun) this.saved += 1; return null; },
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

test("자체 점검 — 한 번 막힌 단계는 한 번 더 해 본다 · 두 번째에 되면 막힌 것이 아니다", async () => {
  const b = fakeScreen();
  let n = 0;
  b.ordersOf = async () => { n += 1; if (n === 1) throw new Error("화면이 안 열림"); return []; };
  let resets = 0;
  b.resetPage = async () => { resets += 1; };
  const r = await run(b, { only: ["매출내역"] });
  assert.equal(r.bad, 0);
  assert.deepEqual(r.again, ["매출내역"]);
  assert.equal(r.out.length, 3); // 매출내역 · 매출내역 지난달 · 매출내역 석 달 앞
  assert.equal(n, 4);
  assert.equal(resets, 1 + 4); // 회원 고르기 뒤 한 번 + 해 볼 때마다 깨끗한 화면에서
  // 두 번 다 막히면 막힌 것 — 두 번 넘게는 하지 않는다
  const c = fakeScreen();
  let m = 0;
  c.photoProbe = async () => { m += 1; throw new Error("사진 칸 없음"); };
  const r2 = await run(c, { only: ["사진"] });
  assert.equal(r2.bad, 1);
  assert.deepEqual(r2.again, []);
  assert.equal(m, 2);
});

test("점검 알림 — 회원 결제가 막힌 것처럼 읽히지 않는다(12/30 「결제 창 mou-full」을 회원 결제창으로 읽으셨다)", () => {
  const text = checkupNotice(1);
  assert.match(text, /^회원 결제와 상관없는 로봇 연습 점검에서 1곳을 통과하지 못했어요\./);
  assert.doesNotMatch(text, /결제 ?창|막혔|막힘/);
  assert.match(text, /「브로제이 로봇 점검 결과 봐 줘」/);
  // 번호 가리기 · 300자 나누기를 거쳐도 그대로 한 통
  assert.deepEqual(packNotices([text]), [text]);
  // 회차가 보내는 글도 이것 하나 — run.mjs 에 단계 이름을 넣은 옛 글이 되살아나지 않게
  const src = readFileSync(new URL("../src/run.mjs", import.meta.url), "utf8");
  assert.match(src, /notifyLines\.push\(checkupNotice\(names\.length\)\)/);
  assert.doesNotMatch(src, /화면 점검에서 \$\{/);
});

test("자체 점검 중 크롬이 닫히면 남은 단계마다 「막힘」을 쌓지 않고 그만둔다", async () => {
  const b = fakeScreen();
  b.photoProbe = async () => { b.dead = true; throw new Error("Target closed"); };
  await assert.rejects(run(b, { only: ["사진", "이미 있음"] }), /크롬이 닫혔어요/);
});

test("화면 열기 — 안 열리면 한 번 더 · 두 번 다 안 되면 오류 · 크롬이 닫혔으면 더 안 한다", async () => {
  const make = (fails) => {
    const calls = [];
    const page = { on() {}, goto: async (url, o) => { calls.push([url, o.timeout]); if (calls.length <= fails) throw new Error("page.goto: Timeout 30000ms exceeded.\nCall log: 자세한 글"); } };
    const said = [];
    const b = new Broj({}, page, { brojBase: "https://b.example" }, (...x) => said.push(x.join(" ")));
    let marks = 0;
    b.tap.mark = () => { marks += 1; return marks; };
    return { b, calls, said };
  };
  const ok = make(0);
  assert.equal(await ok.b.openPage("/sales/history", "매출내역 확인"), 1);
  assert.deepEqual(ok.calls, [["https://b.example/sales/history", 30000]]);
  const slow = make(1);
  assert.equal(await slow.b.openPage("/sales/history", "매출내역 확인"), 2); // 두 번째에 연 때의 표시
  assert.equal(slow.calls.length, 2);
  assert.match(slow.said[0], /매출내역 확인: 화면이 안 열려 한 번 더/);
  const stuck = make(9);
  await assert.rejects(stuck.b.openPage("/sales/history", "매출내역 확인"), (e) => /매출내역 확인/.test(e.message) && /화면이 안 열림/.test(e.message) && !/자세한 글/.test(e.message) && !e.desk && !e.pressed);
  assert.equal(stuck.calls.length, 2);
  const dead = make(9);
  dead.b.dead = true;
  await assert.rejects(dead.b.openPage("/customer/customer", "고객 목록"));
  assert.equal(dead.calls.length, 1);
});

test("자체 점검 — 끝에 시험 회원의 누적 결제 · 이용권을 견줘 저장된 것이 있으면 막힘으로 센다 · 석 달 앞을 못 보면 막힘(12/31)", async () => {
  const said = [];
  const good = fakeScreen();
  const r = await run(good, { log: (...x) => said.push(x.join(" ")) });
  assert.equal(r.out.at(-1).name, "저장한 것 없음 확인");
  assert.equal(r.out.at(-1).ok, true);
  assert.match(said.at(-1), /저장한 것 없음\(견줘 봄\)/);
  const bad = fakeScreen();
  const real = bad.searchCustomer;
  let paid = false;
  bad.photoProbe = async () => { paid = true; return "칸 1"; }; // 시험하는 사이 고객 정보가 바뀜
  bad.searchCustomer = async (p) => { const f = await real(p); return paid && f.cust ? { ...f, cust: { ...f.cust, totalPaid: 99 } } : f; };
  const r2 = await run(bad, { log: (...x) => said.push(x.join(" ")) });
  assert.equal(r2.out.at(-1).ok, false);
  assert.equal(r2.bad, 1);
  assert.doesNotMatch(r2.out.at(-1).note, /01000000006/); // 번호는 뒤 4자리만
  assert.match(said.at(-1), /저장된 것이 있을 수 있음/);
  const near = fakeScreen();
  near.monthsSeen = 1;
  const r3 = await run(near, { only: ["매출내역 석 달"] });
  assert.equal(r3.bad, 1);
});

test("자체 점검 중 새 결제가 오면 바로 멈추고 비켜 준다", async () => {
  let asked = 0;
  const r = await run(fakeScreen(), { stop: async () => { asked += 1; return asked > 5; } });
  assert.equal(r.stopped, true);
  assert.equal(r.out.length, 5);
  assert.equal(asked, 6); // 멈춘 뒤에는 더 묻지 않는다
});

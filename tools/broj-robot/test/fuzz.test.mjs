// 무작위 시험(12/30 밤 두 번째 검수) — 가짜 장부에 결제 · 데스크 손입력 · 화면 멈춤 · 기록 끊김을 마구 섞고, 결제마다 장부에 들어간 횟수를 센다.
// 약속: 끝난 결제는 장부에 딱 한 번 — 두 번(회원 돈이 두 번 적힘)도, 빠짐(「넣음 · 이미 있음」인데 없음)도 없다.
// 씨앗이 고정이라 늘 같은 세계가 나온다. 깨지면 그 세계의 이야기를 그대로 보여 준다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { P, PHONE, rig } from "../testkit/fake-ledger.mjs";

const random = (seed) => {
  let s = (seed * 2654435761) >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
};
const PASS = [["153복싱짐 1개월 주3회 기간권", 1, 180000], ["153복싱짐 프리미엄 무제한 1개월 수강권", 1, 220000], ["153복싱짐 프리미엄 무제한 3개월 수강권", 3, 540000], ["153복싱짐 주3회 기간권 3개월", 3, 480000]];
const STARTS = ["2026-12-28T09:00:00+09:00", "2026-12-30T12:00:00+09:00", "2026-12-31T20:00:00+09:00", "2027-01-02T10:00:00+09:00", "2027-01-30T18:00:00+09:00"];

/** 한 세계 — 회원 하나가 1~3번 결제한다 → { orders, story } */
async function world(rnd) {
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const chance = (p) => rnd() < p;
  const hex = () => Array.from({ length: 8 }, () => Math.floor(rnd() * 16).toString(16)).join("");
  const pass = () => { const [product, m, price] = pick(PASS); return [{ product, type: "멤버십", m, price }]; };
  const locker = () => { const m = pick([1, 3, 5]); return [{ product: `개인락커 ${m}개월`, type: "락커", m, price: m * 10000 }]; };
  const wear = () => { const m = pick([1, 3]); return [{ product: `운동복 ${m}개월`, type: "대여권", m, price: m * 10000 }]; };
  const glove = { product: "복싱 12온스 글러브", type: "일반상품", price: 50000 };
  const band = { product: "복싱 붕대", type: "일반상품", price: 10000 };
  const kinds = {
    pass, locker, wear, goods: () => pick([[band], [glove], [glove, band]]),
    set: () => [glove, band, { product: "운동복 3개월", type: "대여권", m: 3, price: 30000 }, { product: "개인락커 3개월", type: "락커", m: 3, price: 30000 }],
    cart: () => [...pass(), ...(chance(0.7) ? locker() : []), ...(chance(0.7) ? wear() : [])],
    pt: () => [{ product: "퍼스널 트레이닝 10회권", type: "예약권", m: 2, price: 700000, today: true }],
  };
  let t = Date.parse(pick(STARTS));
  const x = rig(new Date(t).toISOString());
  x.broj.add();
  const day = () => P.kstDay(new Date(t));
  const appEnd = {}; // 앱이 아는 끝
  const orders = [];
  const story = [];
  const tick = (min) => { t += min * 60e3; x.set(new Date(t).toISOString()); };

  // 데스크가 앱 모르게 판 기간 — 앱 날짜와 어긋난다(오늘 판 것은 뺀다: 같은 날 같은 상품이면 「앱 결제를 먼저 넣은 것」과 구별할 길이 없다)
  if (chance(0.25)) {
    const [type, product] = pick([["락커", "개인락커 3개월"], ["대여권", "운동복 3개월"], ["멤버십", "153복싱짐 주3회 기간권 3개월"]]);
    const start = P.addDays(day(), -1 - Math.floor(rnd() * 79));
    const end = P.addDays(P.addMonths(start, 3), -1);
    x.broj.hand(PHONE, { lines: [{ product, type, start, end }], paid: 30000, at: start });
    story.push(`앱이 모르는 ${product} ${start}~${end}`);
    if (chance(0.5)) appEnd[type] = end;
  }

  /** 로봇 한 회차 — 가끔 결제 뒤 화면이 멈추고 · 가끔 앱 기록이 끊긴다 */
  const robot = async (o) => {
    const [pay, mark] = [x.broj.pay.bind(x.broj), x.db.markJob.bind(x.db)];
    const hang = chance(0.05);
    const down = chance(0.05);
    if (hang) x.broj.pay = async (...a) => { await pay(...a); throw Object.assign(new Error("Timeout"), { pressed: true }); };
    if (down) x.db.markJob = async () => { throw new Error("fetch failed"); };
    const n = x.db.marks.length;
    // DB(broj_entry_pending)가 붙여 주는 값 — 같은 상품을 산 다른 결제 가운데 브로제이에 있다고 적힌 수
    const same_paid = orders.filter((y) => y !== o && ["done", "skipped"].includes(y.status) && y.kind === o.kind && y.lines[0].product === o.lines[0].product).length;
    await x.run("order", { ...o, same_paid });
    Object.assign(x.broj, { pay });
    Object.assign(x.db, { markJob: mark });
    const m = x.db.marks.length > n ? x.db.last : null;
    story.push(`   로봇 → ${m ? `${m.status} · ${m.note.slice(0, 130)}` : "기록 못 남김"}${hang ? " (결제 뒤 멈춤)" : ""}`);
    if (!m) return;
    Object.assign(o, { status: m.status, last_note: m.note, attempts: o.attempts + (m.status === "failed" ? 1 : 0) });
    o.open = m.status === "failed";
  };
  /** 데스크로 온 것 — 사람은 사실대로 누른다: 먼저 넣었으면 「건너뛰기」 · 아니면 「다시 시도」 · 다시 시도를 권하지 않는 글이면 손으로 넣고 「건너뛰기」 */
  const person = async (o) => {
    o.pressed ??= 0;
    while (o.status === "desk" && o.pressed < 6) {
      if (o.desk) { o.status = "skipped"; story.push("   사람 → 건너뛰기(먼저 넣었음)"); return; }
      if (!/「다시 시도」/.test(o.last_note)) {
        x.broj.hand(PHONE, { lines: o.lines.filter((l) => l.start), paid: o.pay.total });
        Object.assign(o, { desk: 1, status: "skipped" });
        story.push("   사람 → 손으로 넣고 건너뛰기");
        return;
      }
      o.pressed += 1;
      Object.assign(o, { status: "failed", attempts: 0, last_note: `${o.last_note} · 다시 시도(관리자)`, open: true });
      story.push("   사람 → 다시 시도");
      // 누른 뒤 로봇이 넣기 전에 데스크가 손으로 넣어 버린다(12/31 반박 검수 — 예전 코드는 셋에 하나꼴로 또 넣었다)
      if (!o.raced && chance(0.3)) {
        o.raced = 1;
        const list = o.lines.reduce((a, l) => a + l.price, 0);
        const paid = chance(0.5) ? o.pay.total : Math.round((list * 0.95) / 1000) * 1000;
        x.broj.hand(PHONE, { lines: o.lines.filter((l) => l.start), paid, number: chance(0.8) });
        o.desk = 1;
        story.push(`   누른 뒤 데스크가 손으로 넣음(${paid}원)`);
      }
      tick(3);
      while (o.open) await robot(o);
    }
  };

  for (let k = 1 + Math.floor(rnd() * 3); k > 0; k -= 1) {
    tick(Math.floor(rnd() * 60 * 26));
    const kind = pick(Object.keys(kinds));
    const lines = kinds[kind]().map((l) => {
      if (!l.m) return { ...l, start: null, end: null, discount: 0, amount: l.price };
      const cur = appEnd[l.type];
      const start = !l.today && cur >= day() ? P.addDays(cur, 1) : day();
      const end = P.addDays(P.addMonths(start, l.m), -1);
      if (!l.today) appEnd[l.type] = end;
      return { ...l, start, end, discount: 0, amount: l.price };
    });
    const list = lines.reduce((a, l) => a + l.price, 0);
    const mileage = chance(0.3) ? Math.min(Math.floor(list / 10000), 1 + Math.floor(rnd() * 20)) * 1000 : 0;
    lines[0].discount = mileage;
    lines[0].amount -= mileage;
    const total = list - mileage;
    const appr = String(10000000 + Math.floor(rnd() * 89999999));
    const hm = new Date(t + 9 * 3600e3).toISOString();
    const o = {
      order_id: `${hex()}-0000-4000-8000-000000000001`, attempts: 0, last_note: null, paid_day: day(), kind, desk: 0, open: true, lines, checks: [],
      memo: `마이복서153 앱 결제 ${hm.slice(5, 7)}/${hm.slice(8, 10)} ${hm.slice(11, 16)} · 승인번호 ${appr}`,
      member: { name: "홍길동", phone: PHONE, gender: "남성" }, pay: { total, card: "HANA", appr_num: appr },
    };
    orders.push(o);
    story.push(`${hm.slice(5, 16)} 앱 결제 ${kind} · ${lines.map((l) => `${l.product} ${l.start ?? ""}~${l.end ?? ""}`).join(" + ")} · ${total}원`);
    // 데스크가 앱 결제 알림을 보고 먼저 손으로 넣는다 — 그대로 · 정가로 · 하루 다르게 · 다른 금액으로 · 락커 번호를 안 정하고
    if (chance(0.35)) {
      const how = pick(["그대로", "그대로", "정가로", "하루 다르게", "다른 금액으로"]);
      const shift = how === "하루 다르게" ? pick([-1, 1]) : 0;
      const number = chance(0.8);
      const paid = how === "정가로" ? list : how === "다른 금액으로" ? Math.round((total * 0.9) / 1000) * 1000 : total;
      x.broj.hand(PHONE, { lines: lines.filter((l) => l.start).map((l) => ({ ...l, start: P.addDays(l.start, shift), end: P.addDays(l.end, shift) })), paid, number });
      o.desk = 1;
      story.push(`   데스크가 먼저 넣음(${how}${number ? "" : " · 락커 번호 없이"} · ${paid}원)`);
    }
    tick(chance(0.75) ? 1 : 60 * 12); // 바로 · 가끔은 다음 회차에
    for (const y of orders) { if (y.open) await robot(y); await person(y); }
  }
  // 남은 것(기록이 끊긴 것 · 실패)은 다음 회차들이 마저 한다
  for (let i = 0; i < 4; i += 1) { tick(20); for (const y of orders) { if (y.open) await robot(y); await person(y); } }
  for (const o of orders) o.times = x.broj.orders.filter((y) => y.by === "robot" && y.id === o.order_id).length + o.desk;
  return { orders, story };
}

test("무작위 결제 1,500 세계 — 끝난 결제는 장부에 딱 한 번 · 물음은 세 번 안에 끝난다", async () => {
  const rnd = random(153);
  const n = { orders: 0, asked: 0, raced: 0 };
  for (let w = 0; w < 1500; w += 1) {
    const { orders, story } = await world(rnd);
    for (const o of orders) {
      n.orders += 1;
      if (o.pressed) n.asked += 1; // 사람이 「다시 시도」를 누른 결제
      if (o.raced) n.raced += 1;
      const tale = `\n세계 ${w}\n  ${story.join("\n  ")}`;
      assert.ok(["done", "skipped"].includes(o.status), `안 끝난 결제(${o.kind} · ${o.status})${tale}`);
      assert.equal(o.times, 1, `${o.times > 1 ? "두 번 들어감" : "빠짐"}(${o.kind})${tale}`);
      assert.ok((o.pressed ?? 0) <= 3, `「다시 시도」를 ${o.pressed}번 눌러야 끝남(${o.kind})${tale}`);
    }
  }
  assert.ok(n.orders > 2500 && n.asked > 50 && n.raced > 15, `세계가 너무 단조로움 ${JSON.stringify(n)}`);
});

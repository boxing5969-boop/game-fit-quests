// 화면 조작(broj.mjs)을 가짜 화면으로 — 12/30 두 번째 검수에서 찾은 길들이 다시 열리지 않게
import { test } from "node:test";
import assert from "node:assert/strict";
import { turnOrder } from "../src/broj.mjs";
import { clock, make, makeFlows, memJournal, plan, virtual } from "../testkit/fake-screen.mjs";

virtual();
const PHONE = "01012345678";
const NOW = new Date("2026-12-30T09:00:00Z");
const at = (d) => Date.parse(`${d}T00:00:00+09:00`);

// ── 홀딩 ────────────────────────────────────────────────────────
const H = (s, e, days) => ({ ticket_type: "MEMBER_TICKET", start_at: at(s), end_at: at(e), days, is_deleted: false });
const hold = { request_id: "h1", kind_label: "일반 홀딩", days: 15, start: "2026-12-30", end: "2027-01-13", member: { name: "홍길동", phone: PHONE }, memo: "m", attempts: 0 };
const pass = { name: "3개월", start_at: at("2026-12-01"), end_at: at("2027-02-28") + 86399999, ticket_status: "ACTIVE" };
const DESK = H("2026-12-29", "2027-01-12", 15); // 데스크가 시작일을 하루 다르게 먼저 넣은 홀딩

async function holding(prep, h = hold) {
  clock.t = 0;
  const { w, b, said } = make({ people: [{ key: 507, name: "홍길동", phone_number: PHONE, total_payment_amount: 1, memberships: [pass] }] });
  w.extra.op = (d, m, a, ww) => {
    if (!(d.includes("role=button[홀딩하기]") && d.includes("last") && m === "click")) return undefined;
    ww.saved += 1; // 마지막 「홀딩하기」 = 저장 → 브로제이가 내역을 다시 부른다
    setImmediate(() => ww.net("GET", `/customers/${ww.key}/holding-histories?size=20`, null, [H(h.start, h.end, h.days)]));
    return null;
  };
  prep(w, b);
  const marks = [];
  const res = plan.newResult();
  await makeFlows({ log: (...x) => said.push(x.join(" ")), journal: memJournal(), sleep: async () => {} })
    .holdOne({ holdMark: async (id, s, n) => { marks.push(`${s}: ${n}`); return { ok: true }; } }, b, h, res);
  return { w, marks, res };
}

test("홀딩 — 내역이 비어 있으면 한 번 저장 · 똑같은 것이 있으면 안 함(명부는 맞춤)", async () => {
  const a = await holding((w) => { w.holdings = [H("2026-05-01", "2026-05-07", 7)]; });
  assert.equal(a.w.saved, 1, a.marks.join(" / "));
  assert.match(a.marks[0], /^done/);
  const b = await holding((w) => { w.holdings = [H(hold.start, hold.end, 15)]; });
  assert.equal(b.w.saved, 0);
  assert.match(b.marks[0], /^skipped/);
  assert.equal(b.res.osSync, true);
});

test("홀딩 — 내역 데이터를 못 받으면 저장하지 않는다(예전엔 화면 글로 넘어가 겹침을 못 보고 저장했다)", async () => {
  const r = await holding((w) => { w.holdings = null; w.rowTexts = ["1\t3개월\t멤버십\t2026-12-29\t2027-01-12\t15\t1"]; });
  assert.equal(r.w.saved, 0);
  assert.match(r.marks[0], /^failed: .*홀딩 내역을 못 받아/);
});

test("홀딩 — 마지막에 온 답이 401 이거나 답이 두 쪽이어도 겹치는 홀딩을 알아본다", async () => {
  const late401 = await holding((w) => {
    w.holdings = [DESK];
    w.extra.onTab = (ww) => ww.net("GET", `/customers/${ww.key}/holding-histories?size=20`, null, null, { status: 401 });
  });
  assert.equal(late401.w.saved, 0);
  assert.match(late401.marks[0], /^desk: .*날짜가 겹침/);
  const pages = await holding((w) => {
    w.holdings = [DESK, ...Array.from({ length: 19 }, () => H("2026-01-01", "2026-01-05", 5))];
    w.extra.onTab = (ww) => ww.net("GET", `/customers/${ww.key}/holding-histories?size=20&page_index=1`, null, [H("2025-05-01", "2025-05-07", 7)]);
  });
  assert.equal(pages.w.saved, 0);
  assert.match(pages.marks[0], /^desk: .*날짜가 겹침/);
});

/**
 * 열린 달력 흉내 — steps = 넘기는 단추(왼쪽부터)를 한 번 누르면 가는 달 수 · sides = 머리글의 왼쪽(-1) · 오른쪽(1).
 * 단추를 화면에서 찾는 일(turners)은 진짜 브라우저가 있어야 해서 여기서는 목록을 그대로 준다.
 */
const fakeCalendar = (w, b, month, { steps = [-1, 1], sides = [-1, 1], more = [], dayOff = false, onPick = () => {} } = {}) => {
  let at0 = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
  const cal = { turns: 0, open: true };
  const cell = (d, side) => ({
    evaluate: async () => dayOff,
    click: async () => { cal.picked = `${Math.floor(at0 / 12)}-${String((at0 % 12) + 1).padStart(2, "0")}-${d.padStart(2, "0")}`; cal.side = side; cal.open = false; onPick(cal.picked); },
  });
  Object.assign(cal, {
    waitFor: async () => {},
    isVisible: async () => cal.open,
    innerText: async () => `${Math.floor(at0 / 12)}년 ${(at0 % 12) + 1}월\n일 월 화 수 목 금 토`,
    getByText: (d) => ({ count: async () => 1, first: () => cell(d, "첫째"), last: () => cell(d, "마지막") }),
  });
  b.calendar = () => cal;
  b.turners = async () => steps.map((_, n) => ({ n, after: 0, side: sides[n], hint: 0, off: false, look: "button", ...more[n] }));
  const op = w.extra.op;
  w.extra.op = (d, m, a, ww) => {
    if (d.startsWith("ph=시작일") && m === "click") { cal.open = true; return null; } // 칸을 누르면 (다시) 열린다
    const n = /data-r153-turn="(\d+)"/.exec(d)?.[1];
    if (n === undefined || m !== "click") return op?.(d, m, a, ww);
    cal.turns += 1;
    at0 += steps[n];
    return null;
  };
  return cal;
};
const pickDay = async (month, ymd, opt, shape) => {
  const { w, b, said } = make();
  const cal = fakeCalendar(w, b, month, shape);
  const err = await b.clickCalendarDay(ymd, "달력", opt).then(() => null, (e) => e);
  return { cal, err, said };
};

test("달력 — 홀딩 시작일은 다음 달 · 해를 넘겨서도 고른다 · 14일까지는 첫째 칸, 15일부터는 마지막 칸", async () => {
  const next = await pickDay("2026-12", "2027-01-05", { ahead: 24 });
  assert.equal(next.err, null);
  assert.deepEqual([next.cal.picked, next.cal.turns, next.cal.side], ["2027-01-05", 1, "첫째"]);
  const far = await pickDay("2026-12", "2027-03-29", { ahead: 24 });
  assert.deepEqual([far.cal.picked, far.cal.turns, far.cal.side], ["2027-03-29", 3, "마지막"]);
  const same = await pickDay("2026-12", "2026-12-31", { ahead: 24 });
  assert.deepEqual([same.cal.picked, same.cal.turns], ["2026-12-31", 0]);
});

test("달력 — 결제일은 바로 앞 달까지만 · 앞날로는 넘기지 않고 데스크로", async () => {
  // 결제일 달력 모양: 「2026년 12월」 「오늘」 ‹ › (12/30 화면)
  const pay = { sides: [1, 1], more: [{ after: 1 }, { after: 2 }] };
  const back = await pickDay("2027-01", "2026-12-31", undefined, pay);
  assert.deepEqual([back.err, back.cal.picked, back.cal.turns], [null, "2026-12-31", 1]);
  for (const [month, ymd, opt] of [["2027-01", "2026-11-30"], ["2026-12", "2027-01-01"], ["2026-12", "2029-02-01", { ahead: 24 }]]) {
    const r = await pickDay(month, ymd, opt, pay);
    assert.equal(r.err?.desk, true, `${month} → ${ymd}`);
    assert.deepEqual([r.cal.picked, r.cal.turns], [undefined, 0]);
  }
});

test("달력 — 단추 모양이 달라도 몇 달 움직였는지 재서 맞는 단추를 찾는다(12/31 홀딩 창에서 막힌 것)", async () => {
  const shapes = {
    "한 해씩 가는 단추까지 넷": { steps: [-12, -1, 1, 12], sides: [-1, -1, 1, 1] },
    "오른쪽에 거꾸로 놓임": { steps: [1, -1], sides: [1, 1] },
    "안 움직이는 단추가 섞임": { steps: [-1, 1, 0], sides: [1, 1, 1] },
    "이름이 거꾸로 붙음": { steps: [-1, 1], sides: [-1, 1], more: [{ hint: 1 }, { hint: -1 }] },
  };
  for (const [name, shape] of Object.entries(shapes)) {
    const r = await pickDay("2026-12", "2027-03-05", { ahead: 24 }, shape);
    assert.equal(r.err, null, name);
    assert.equal(r.cal.picked, "2027-03-05", name);
    assert.ok(r.cal.turns <= 8, `${name} ${r.cal.turns}번`);
  }
});

test("달력 — 넘길 단추가 없거나 꺼졌거나 안 움직이면, 또 그날이 꺼져 있으면 날을 누르지 않고 데스크로", async () => {
  const shapes = {
    "단추 없음": { steps: [], sides: [] },
    "둘 다 꺼짐": { more: [{ off: true }, { off: true }] },
    "안 움직임": { steps: [0, 0] },
    "두 달씩만 감": { steps: [-2, 2] },
    "그날이 꺼짐": { dayOff: true },
  };
  for (const [name, shape] of Object.entries(shapes)) {
    const r = await pickDay("2026-12", "2027-01-05", { ahead: 24 }, shape);
    assert.equal(r.err?.desk, true, name);
    assert.equal(r.cal.picked, undefined, name);
    assert.ok(r.cal.turns <= 6, `${name} ${r.cal.turns}번`);
    if (!shape.dayOff) assert.match(r.said.join("\n"), /2027년 1월로 못 넘김 — 단추/, name); // 무엇을 눌러 봤는지 로그에 남는다
  }
});

test("달력 — 넘길 만한 순서: 「오늘」 뒤 자리 → 이름 → 머리글과의 자리", () => {
  const t = (n, side, more = {}) => ({ n, side, after: 0, hint: 0, ...more });
  const order = (list, dir) => turnOrder(list, dir).map((x) => x.n);
  assert.deepEqual(order([t(0, -1), t(1, -1), t(2, 1), t(3, 1)], 1), [2, 3, 0, 1]); // « ‹ 달 › »
  assert.deepEqual(order([t(0, -1), t(1, -1), t(2, 1), t(3, 1)], -1), [1, 0, 3, 2]);
  assert.deepEqual(order([t(0, 1), t(1, 1)], 1), [1, 0]); // 달 ‹ ›
  assert.deepEqual(order([t(0, 1), t(1, 1)], -1), [0, 1]);
  assert.deepEqual(order([t(0, 1, { hint: 1 }), t(1, 1, { hint: -1 })], 1), [0, 1]); // 이름이 말해 주면 이름대로
  assert.deepEqual(order([t(0, 1, { after: 1 }), t(1, 1, { after: 2 }), t(2, 1)], -1), [0, 2, 1]);
});

test("홀딩 — 회원이 고른 다음 달 시작일로 넣는다 · 엉뚱한 날이 골라지면 저장하지 않는다 · 막히면 창을 닫기 전에 사진", async () => {
  const later = { ...hold, start: "2027-01-05", end: "2027-01-19" };
  const ok = await holding((w, b) => fakeCalendar(w, b, "2026-12", { onPick: (d) => { w.holdStart = d; } }), later);
  assert.equal(ok.w.saved, 1, ok.marks.join(" / "));
  assert.match(ok.marks[0], /^done: 일반 홀딩 15일 · 2027-01-05~2027-01-19/);
  const shots = [];
  const wrong = await holding((w, b) => { fakeCalendar(w, b, "2026-12", { onPick: () => { w.holdStart = "2027-01-06"; } }); b.shot = async (n) => { shots.push(`${n} ${w.holdWin}`); }; }, later);
  assert.equal(wrong.w.saved, 0);
  assert.match(wrong.marks[0], /^failed: .*끝 날짜 2027-01-20 ≠ 2027-01-19/);
  assert.equal(shots[0], "홀딩-막힘 1");
  const closed = await holding((w, b) => fakeCalendar(w, b, "2026-12", { dayOff: true }), later);
  assert.equal(closed.w.saved, 0);
  assert.match(closed.marks[0], /^desk: .*2027-01-05 이 꺼져 있어 고를 수 없음/);
});

// ── 결제 ────────────────────────────────────────────────────────
const line = { product: "복싱 12온스 글러브", type: "일반상품", start: null, end: null, price: 30000, discount: 0, amount: 30000 };
const row = (more = {}) => ({ order_id: "a1b2c3d4-0000-4000-8000-000000000001", id: "n1", attempts: 0, paid_day: "2026-12-30", memo: "마이복서153 앱 결제 12/30 17:48 · 승인번호 87654321",
  member: { name: "홍길동", phone: PHONE, gender: "남성" }, pay: { total: 30000, card: "HANA", appr_num: "87654321" }, lines: [line], ...more });
const ready = async (w, b) => { w.catalog = [line]; await b.resetPage(); const f = await b.searchCustomer(PHONE); await b.openSale(f, PHONE, ""); await b.addLine(line); };
const job = (more) => plan.toSaleJob("order", row(more), NOW);

async function sale(prep, more = {}, now = NOW) {
  clock.t = 0;
  const { w, b, said } = make();
  w.catalog = [line];
  prep(w, b);
  const marks = [];
  const res = plan.newResult();
  const journal = memJournal();
  const at0 = w.log.length;
  await makeFlows({ log: (...x) => said.push(x.join(" ")), journal, now: () => now })
    .saleOne({ markJob: async (j, s, n) => { marks.push(`${s}: ${n}`); return { ok: true }; } }, b, plan.toSaleJob("order", row(more), now), res);
  return { w, marks, res, said, journal, opened: w.log.slice(at0).filter((x) => x.startsWith("goto")) };
}

test("결제 — 보통 날은 한 번 결제하고 매출을 확인해 적는다", async () => {
  const r = await sale(() => {});
  assert.equal(r.w.saved, 1, r.marks.join(" / "));
  assert.match(r.marks[0], /^done: .*매출 확인됨/);
  assert.deepEqual(r.journal.puts, ["pressed", "paid"]);
  // 매출내역 → 고객 목록(찾기) → 결제 뒤 고객 목록(확인). 다 끝난 뒤 한 번 더 열지 않는다
  assert.deepEqual(r.opened, ["goto /sales/history", "goto /customer/customer", "goto /customer/customer"]);
});

test("결제가 막히면 끝에 화면을 새로 연다 — 남은 판매 창이 다음 홀딩을 막지 않게", async () => {
  const r = await sale((w) => { w.goButton = false; });
  assert.equal(r.w.saved, 0);
  assert.equal(r.opened.at(-1), "goto /customer/customer");
  assert.equal(r.w.sale, false);
});

test("바꿀 것이 없는 상품(글러브)은 옵션 창을 열지 않는다 · 할인이 있으면 연다", async () => {
  const { w, b } = make();
  await ready(w, b);
  await b.setOptions(0, line);
  assert.equal(w.clicks.some((d) => d.includes("옵션 변경")), false);
  await b.setOptions(0, { ...line, discount: 5000, amount: 25000 });
  assert.equal(w.clicks.some((d) => d.includes("옵션 변경")), true);
  assert.equal(w.cart[0].amount, 25000);
});

test("결제 단추가 없거나 꺼져 있거나 단말기가 켜져 있으면 점검(dryRun)도 통과하지 않는다", async () => {
  for (const [why, prep] of [["없음", (w) => { w.goButton = false; }], ["꺼짐", (w) => { w.goEnabled = false; }], ["가려짐", (w) => { w.goCovered = true; }], ["단말기 켜짐", (w) => { w.terminal = true; }], ["단말기 못 읽음", (w) => { w.terminal = null; }]]) {
    const { w, b } = make();
    await ready(w, b);
    prep(w);
    await assert.rejects(b.pay(job(), { dryRun: true }), undefined, why);
    assert.equal(w.saved, 0);
  }
  const { w, b } = make();
  await ready(w, b);
  assert.deepEqual(await b.pay(job(), { dryRun: true }), { dry: true });
  assert.equal(w.saved, 0);
});

test("단추가 가려져 못 누른 것은 「눌렀다」가 아니다 — 같은 회차에 한 번 더 하고, 그래도 안 되면 실패로 남아 다시 한다", async () => {
  const always = await sale((w) => { w.goCovered = true; });
  assert.equal(always.w.saved, 0);
  assert.match(always.marks.at(-1), /^failed: /);
  assert.doesNotMatch(always.marks.join(" "), /들어갔는지 확인 못 함/);
  assert.deepEqual(always.journal.puts, []); // 「눌렀다」고 적지 않는다
  let n = 0;
  const once = await sale((w) => {
    w.extra.op = (d, m) => { if (d.includes("계약서 미작성") && m === "hover") { n += 1; if (n === 1) return new Error("locator.hover: Timeout 15000ms exceeded."); } return undefined; };
  });
  assert.equal(once.w.saved, 1, once.marks.join(" / "));
  assert.match(once.marks[0], /^done/);
});

test("단말기 스위치를 못 읽으면 결제하지 않는다", async () => {
  const r = await sale((w) => { w.terminal = null; });
  assert.equal(r.w.saved, 0);
  assert.match(r.marks.at(-1), /못 읽어 멈춤/);
});

test("결제일을 고른 뒤 채널을 바꾸다 「현재 시간」으로 돌아가면 누르지 않는다", async () => {
  for (const back of [true, false]) {
    const { w, b } = make();
    await ready(w, b);
    b.setPayDay = async (d) => { w.pay.day = d; };
    b.payDayShown = async (d) => ({ ok: w.pay.day === d, text: w.pay.day ?? "현재 시간" });
    const pick = b.pickFromList.bind(b);
    b.pickFromList = async (s, l, v, wh) => { await pick(s, l, v, wh); if (back && l === "카드사") w.pay.day = null; };
    const r = b.pay(job({ paid_day: "2026-12-27" }), { onPress: () => true });
    if (back) { await assert.rejects(r, /결제일 2026-12-27 이 그대로가 아님/); assert.equal(w.saved, 0); } else { assert.deepEqual(await r, { paid: true }); assert.equal(w.saved, 1); }
  }
});

test("1월 초 — 「‹」 뒤에 이번 달을 다시 물은 답이 먼저 와도 지난달 매출을 보고 두 번 넣지 않는다", async () => {
  const jan = new Date("2027-01-02T00:00:00Z");
  const memo = "마이복서153 앱 결제 12/31 17:48 · 승인번호 87654321";
  const r = await sale((w, b) => {
    const go = w.goto.bind(w);
    w.goto = (u) => { go(u); w.range = "2027-01-01 ~ 2027-01-31"; };
    w.orders = [{ phone_number: PHONE, order_memo: plan.toSaleJob("order", row({ paid_day: "2026-12-31", memo }), jan).memo, total_payment_price: 30000, ordered_at: at("2026-12-31"), day: "2026-12-31" }];
    w.extra.back = (ww) => {
      const dec = ww.range;
      ww.range = "2027-01-01 ~ 2027-01-31"; ww.askOrders(); // 이번 달을 한 번 더 물은 답이 먼저
      ww.range = dec;
      const send = ww.askOrders({ delay: -1 }); // 지난달 답은 늦게(그사이 화면 코드는 몇 번 더 살핀다)
      const later = (n) => setImmediate(() => (n ? later(n - 1) : send()));
      later(20);
    };
    b.setPayDay = async () => {};
    b.payDayShown = async () => ({ ok: true, text: "" });
  }, { paid_day: "2026-12-31", memo }, jan);
  assert.equal(r.w.saved, 0, r.marks.join(" / "));
  assert.match(r.marks[0], /^done: 매출내역에 이미 있음/);
});

test("누르기 — 이름표는 괜찮아도 화면에 보이는 글이 금지 단추면 누르지 않는다", async () => {
  const { w, b } = make();
  let clicked = 0;
  const btn = (text) => ({ innerText: async () => text, click: async () => { clicked += 1; } });
  await assert.rejects(b.press(btn("홀딩 취소"), "확인", "시험"), /누르지 않는 단추: 홀딩 취소/);
  await assert.rejects(b.press(btn("회원 삭제"), "확인", "시험"), /누르지 않는 단추/);
  assert.equal(clicked, 0);
  await b.press(btn("확인"), "확인", "시험");
  await b.press(btn("₩162,000 결제하기"), "결제하기", "시험");
  b.allowHold = true;
  await b.press(btn("홀딩하기"), "홀딩하기", "시험");
  assert.equal(clicked, 3);
  assert.equal(w.saved, 0);
});

test("매출내역 — 꼭 봐야 하는 달까지 봤으면 먼 달이 안 열려도 본 데까지 돌려준다 · 꼭 봐야 하는 달이면 멈춘다(12/31)", async () => {
  const sold = (day, memo) => ({ phone_number: PHONE, order_memo: memo, total_payment_price: 162000, ordered_at: at(day), day });
  const run = async (stopAt, opt) => {
    const { w, b } = make();
    w.orders = [sold("2026-12-28", "이번 달"), sold("2026-11-20", "지난달"), sold("2026-10-20", "두 달 앞"), sold("2026-09-20", "석 달 앞")];
    let n = 0;
    w.extra.back = (ww) => { n += 1; if (n === stopAt) { ww.range = "2026-12-01 ~ 2026-12-31"; ww.askOrders(); } else ww.askOrders(); };
    const wait = b.tap.wait.bind(b.tap); // 안 오는 답을 12초씩 기다리지 않게
    b.tap.wait = (k, o) => wait(k, { ...o, timeout: Math.min(o.timeout ?? 0, 60) });
    const got = await b.ordersOf(PHONE, opt).then((o) => o.map((x) => x.memo), (e) => e.message);
    return { got, seen: b.monthsSeen };
  };
  assert.deepEqual(await run(0, { back: 3, need: 0 }), { got: ["이번 달", "지난달", "두 달 앞", "석 달 앞"], seen: 3 });
  assert.deepEqual(await run(2, { back: 3, need: 1 }), { got: ["이번 달", "지난달"], seen: 1 });
  assert.match((await run(1, { back: 3, need: 1 })).got, /지난달 매출내역을 못 봐 두 번 넣지 않게 멈춤/);
  assert.match((await run(1, { back: 1 })).got, /못 봐 두 번 넣지 않게 멈춤/); // need 를 안 주면 모두 꼭 봐야 하는 달
});

test("사진 지우기 — 누른 뒤 다시 찾아 사진이 없을 때만 「지웠다」(예전엔 0.8초 뒤 바로 지운 것으로 봤다)", async () => {
  const run = async (after) => {
    const { b } = make();
    b.openSidePanel = async () => {};
    b.resetPage = async () => {};
    b.searchCustomer = async () => ({ cust: after });
    b.page.getByRole = () => ({ first: () => ({ count: async () => 1, click: async () => {} }) });
    return b.removePhoto({}, PHONE);
  };
  assert.equal(await run({ photoKnown: true, photo: null }), true);
  assert.equal(await run({ photoKnown: true, photo: "x.jpg" }), false);
  assert.equal(await run({ photoKnown: false, photo: null }), false); // 사진 칸 이름이 바뀐 날
  assert.equal(await run(null), false);
});

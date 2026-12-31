// 저장 없는 자체 점검(2026-12-30) — node src/run.mjs --selftest (windows\selftest.cmd)
// 로봇이 쓰는 화면을 처음부터 끝까지 따라가 보고 닫는다: 고객 찾기 → 매출내역 → 판매 창 → 새 고객 등록 창 → 상품 · 옵션 · 장바구니 → 결제 창 → 홀딩 창 사유까지 → 사진 칸 → 락커 · 대여권 목록.
// 결제 · 고객 등록 · 홀딩 · 사진 올리기 · DB 기록 · 알림은 하지 않는다.
// 시험할 회원은 브로제이 고객 목록에서 로봇이 스스로 고른다 — 번호를 사람이 적지 않고, 이름 · 번호를 로그에 찍지 않는다.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { BrojError } from "./broj.mjs";
import { errMore, errText, kstDay, last4 } from "./plan.mjs";
import { addDays, shapeToJob } from "./shapes.mjs";
import { coverage, customerFrom, digits, liveMemberships, rentalRows, rowsOf } from "./tap.mjs";

/** 시험하기 좋은 회원 고르기 — one: 이용 중 수강권 하나 · 홀딩 아님 · 20일 넘게 남음 / two: 이용 중 + 예정 / held: 지금 홀딩 중 */
export function pickPeople(rows, today = kstDay()) {
  const seen = new Map();
  const all = (rows ?? []).map(customerFrom).filter((c) => /^010\d{8}$/.test(c.phone) && c.key);
  for (const c of all) seen.set(c.phone, (seen.get(c.phone) ?? 0) + 1);
  const ok = all.filter((c) => seen.get(c.phone) === 1);
  const far = addDays(today, 20);
  const one = ok.find((c) => { const m = liveMemberships(c, today); return m.length === 1 && m[0].status === "ACTIVE" && m[0].start < today && m[0].end > far && !c.holding; });
  const two = ok.find((c) => { const m = liveMemberships(c, today); return m.length >= 2 && !c.holding && m.some((t) => t.status === "ACTIVE" && t.start < today && t.end > addDays(today, 1)); });
  const held = ok.find((c) => c.holding && liveMemberships(c, today).length === 1);
  const count = {};
  for (const c of ok) { const n = liveMemberships(c, today).length; count[n >= 3 ? "3+" : n] = (count[n >= 3 ? "3+" : n] ?? 0) + 1; }
  return { total: rows?.length ?? 0, usable: ok.length, one: one ?? null, two: two ?? null, held: held ?? null, count };
}

/** 지난달 마지막 날 */
const lastDayBefore = (today) => addDays(`${today.slice(0, 7)}-01`, -1);

/** 클로드 크롬 대타(claude-robot-start.ps1 + robot-prompt.md)가 있나 · 지시문에 요즘 단계가 다 있나 — 글 내용은 찍지 않는다 */
export function fallbackState(homeDir) {
  const prompt = join(homeDir, "robot-prompt.md");
  if (!existsSync(join(homeDir, "claude-robot-start.ps1"))) return { 시작파일: "없음" };
  if (!existsSync(prompt)) return { 시작파일: "있음", 지시문: "없음" };
  const text = readFileSync(prompt, "utf8");
  const has = (k) => (text.includes(k) ? "있음" : "없음");
  return { 시작파일: "있음", 지시문: `${statSync(prompt).mtime.toISOString().slice(0, 10)} · ${text.length}자`, 홀딩: has("5-5)"), 네이버: has("5-4)"), PT: has("퍼스널 트레이닝"), 검색확인: has("검색이 안 먹은 경우"), 먼저확인: has("데스크가 손으로 먼저") };
}

/** 두 번 다 막힌 곳이 있을 때 휴대폰 알림 — 단계 이름은 넣지 않는다.
 *    12/30 20:53 「1곳이 막혔어요(결제 창 mou-full)」을 받은 대표님이 회원 결제창이 막힌 줄 아셨다. 어디서 막혔는지는 실행 기록에 남는다.
 *    다른 알림 뒤에 이어 붙을 수 있어(packNotices) 「회원 결제와 상관없는」이 점검에 바로 걸리게 쓴다 */
export const checkupNotice = (n) => `회원 결제와 상관없는 로봇 연습 점검에서 ${n}곳을 통과하지 못했어요. 클로드에게 「브로제이 로봇 점검 결과 봐 줘」라고 말해 주세요`;

/** stop = 단계마다 물어보는 「그만할까」(진짜 회차에 붙여 돌 때 새 결제가 오면 비켜 준다 — 점검이 10분 걸리는 날도 있다) */
export async function selfTest(b, { log, shapes, setAllOptions, only = [], now = new Date(), homeDir = null, stop = null }) {
  const today = kstDay(now);
  const out = [];
  let stopped = false;
  let names = []; // 시험 회원 이름 — 오류 글에서 가릴 때만 쓴다
  const step = async (name, fn) => {
    if (stopped || (only.length && !only.some((k) => name.startsWith(k)))) return null;
    if (stop && (await stop())) {
      stopped = true;
      log("새 할 일이 와서 점검을 여기서 멈춤");
      return null;
    }
    // 진짜 결제 · 홀딩도 막히면 같은 회차에 한 번 더 한다(flows.once) → 점검도 똑같이. 두 번 다 막힌 것만 「막힘」
    //   (12/30 21:24 노트북이 바빠 화면이 한 번 늦게 열린 것으로 대표님 휴대폰에 「막혔어요」가 갔다)
    let r = null;
    for (let i = 0; i < 2 && !r?.ok; i += 1) {
      if (b.dead) throw new BrojError("자체 점검", "로봇 크롬이 닫혔어요");
      const t0 = Date.now();
      try {
        const note = await fn();
        r = { name, ok: true, again: i > 0, note: typeof note === "string" ? note : note == null ? "" : JSON.stringify(note) };
      } catch (e) {
        await b.shot(`점검-${name.replace(/[^\p{L}\p{N}]+/gu, "_")}`).catch(() => {});
        // 첫 줄은 「locator.click: Timeout …」뿐일 때가 있다 → 무엇을 기다렸는지도(번호 · 시험 회원 이름은 가림 · 12/31)
        r = { name, ok: false, again: i > 0, note: [errText(e).slice(0, 200), errMore(e, names)].filter(Boolean).join(" · ") };
      }
      r.sec = Math.round((Date.now() - t0) / 100) / 10;
      log(`${r.ok ? "✓" : i ? "✗" : "…"} ${r.name} (${r.sec}초)${r.again ? " · 두 번째" : ""}${r.note ? ` — ${r.note}` : ""}${r.ok || i ? "" : " → 한 번 더"}`);
      await b.closeSale().catch(() => {});
      await b.resetPage().catch(() => {});
    }
    out.push(r);
    return r.ok;
  };

  // 0) 시험할 회원
  const rows = await b.readList("/customer/customer", "customers", "customersCount");
  const who = pickPeople(rows, today);
  log("시험할 회원 고름:", { 고객: who.total, 쓸수있는: who.usable, 산수강권수: who.count, 한개: Boolean(who.one), 두개: Boolean(who.two), 홀딩중: Boolean(who.held) });
  await b.resetPage();
  if (!who.one) throw new BrojError("자체 점검", "시험할 회원을 못 고름(이용 중 수강권 하나인 고객이 없음)");
  const A = who.one.phone;
  // 「저장한 것 없음」을 말로만 하지 않게 — 시험에 쓴 회원들의 누적 결제 · 이용권 · 락커를 처음과 끝에 견준다(12/31)
  const people = [who.one, who.two, who.held].filter(Boolean);
  names = people.map((c) => c.name);
  const face = (c) => JSON.stringify([c?.totalPaid ?? null, c?.tickets ?? null]);

  if (homeDir) await step("클로드 대타", async () => fallbackState(homeDir));

  // 1) 고객 찾기 — 목록 데이터로 찾은 고객이 화면에서 연 고객과 같은 사람인가
  await step("고객 찾기", async () => {
    const f = await b.searchCustomer(A);
    if (f.count !== 1 || !f.cust) throw new Error(`검색 수 ${f.count} · 데이터 ${f.cust ? "있음" : "없음"}`);
    if (f.cust.key !== who.one.key) throw new Error("목록과 검색의 고객 열쇠가 다름");
    if (!f.rowText) throw new Error("줄 글을 못 읽음");
    return { 누적결제: f.cust.totalPaid != null, 이용권: f.cust.tickets.length, 이름칸: Boolean(f.cust.name) };
  });
  await step("없는 번호", async () => {
    const f = await b.searchCustomer("01000000000");
    if (f.count !== 0) throw new Error(`검색 수 ${f.count}`);
    return "0명으로 읽음";
  });
  await step("매출내역", async () => {
    const o = await b.ordersOf(A);
    // 검색 전에 화면이 받은 전체 목록 — 한 번에 몇 줄이 오고 무엇을 물었나(값 없이 줄 수 · 칸 이름만). 밤마다 앱 결제와 한 줄씩 맞춰 볼 수 있는지 보려고
    const all = b.tap.all("orders").find((x) => !digits(x.keyword));
    return { 이번달: o.length, 상태: [...new Set(o.map((x) => x.status))], 날짜있음: o.every((x) => x.at), 메모있음: o.filter((x) => x.memo).length, 전체목록: rowsOf(all)?.length ?? null, 물은칸: Object.keys(all?.query ?? {}).join(",") };
  });
  await step("매출내역 지난달", async () => {
    // 월초에는 지난달까지 봐야 말일 결제를 두 번 넣지 않는다 — 기간 칸 옆 「‹」가 정말 한 달 앞으로 가는가
    const o = await b.ordersOf(A, { back: 1 });
    const first = `${today.slice(0, 7)}-01`;
    // 물은 기간의 모양(값은 날짜뿐) — 「지난달을 정말 물었나」를 주소로도 보려고(12/30)
    const q = b.tap.all("orders").pop()?.query ?? {};
    const asked = Object.fromEntries(Object.entries(q).filter(([k]) => /date|start|end/i.test(k)));
    return { 이번달: o.filter((x) => x.at >= first).length, 지난달: o.filter((x) => x.at < first).length, 물은기간: asked };
  });
  // 진흥회는 석 달 앞까지 본다(명단에서 빼고 다음 달에 다시 올리는 일) — 「‹」를 세 번 눌러 정말 석 달 앞까지 가는가(12/31)
  await step("매출내역 석 달 앞", async () => {
    const o = await b.ordersOf(A, { back: 3, need: 1 });
    if (!(b.monthsSeen >= 3)) throw new Error(`${b.monthsSeen ?? 0}달 앞까지만 봄`);
    return { 석달치: o.length };
  });
  await step("판매 창 고객 확인", async () => {
    const f = await b.searchCustomer(A);
    const after = b.tap.mark();
    await b.openSale(f, A, "");
    const asked = [...new Set(b.tap.all("member", { after }).map((x) => x.key))];
    if (asked.length && !asked.includes(f.cust.key)) throw new Error("판매 창이 부른 고객 열쇠가 찾은 고객과 다름");
    // 일부러 다른 고객이라고 하면 막는가
    const wrong = await b.saleCustomerOk({ cust: { key: "1" } }, "01000000000", after, "시험").then(() => "안 막음", () => "막음");
    if (wrong !== "막음") throw new Error("다른 고객인데 안 막음");
    return { 열쇠: asked.length ? "같음" : "안 부름(번호로 확인)", 방법: b.saleHow ?? "?", 다른고객: wrong };
  });

  // 새 고객 등록 창 — 칸을 다 채워 보고 「등록하기」 대신 닫는다(12/15 이 창을 시험한 적이 없어 첫 등록이 막혔다)
  await step("새 고객 등록 창", async () => {
    await b.registerCustomer({ name: "로봇시험", gender: "여성", phone: "01000000000", birth: "1990-01-01" }, "로봇 시험(저장 안 함)", { dryRun: true });
    const f = await b.searchCustomer("01000000000");
    if (f.count !== 0) throw new Error("시험인데 고객이 생김 — 브로제이에서 010-0000-0000 을 확인해 주세요");
    return "다 채우고 닫음 · 저장 안 됨";
  });

  // 2) 실제 주문 모양마다 결제 창까지
  for (const shape of shapes) {
    await step(`결제 창 ${shape.key}`, async () => {
      const job = shapeToJob(shape, { phone: A }, now);
      if (shape.payDay === "지난달말일") job.payDay = lastDayBefore(today);
      const f = await b.searchCustomer(A);
      if (f.count !== 1) throw new Error(`검색 수 ${f.count}`);
      await b.openSale(f, A, "");
      for (const l of job.lines) await b.addLine(l);
      await setAllOptions(b, job);
      await b.checkCart(job);
      await b.pay(job, { dryRun: true });
      return [job.payDay ? `결제일 ${job.payDay}` : "", ...job.checks].filter(Boolean).join(" · ");
    });
  }

  // 3) 홀딩 창 — 사유 칸까지
  const holdOf = (days = 15, start = today) => ({
    kind_label: "일반 홀딩", days, start, end: addDays(start, days - 1), memo: "화면 시험 · 저장하지 않음",
  });
  await step("고객 창 · 홀딩 내역", async () => {
    const f = await b.searchCustomer(A);
    await b.openCustomer(f, A);
    const r = await b.holdRows();
    return { 홀딩줄: r.length };
  });
  await step("홀딩 창", async () => {
    const f = await b.searchCustomer(A);
    await b.openCustomer(f, A);
    const r = await b.hold(holdOf(), { dryRun: true, passes: 1 });
    return r.already ? "같은 홀딩이 이미 있음" : { 상품: r.items, 끝: r.ends, 수강권: `${r.mem.end}→${r.mem.newEnd}` };
  });
  // 밤에 승인한 홀딩은 다음 날 아침에 「어제 시작」으로 넣는다 — 시작일을 달력에서 고르는 길(12/30)
  await step("홀딩 창 · 어제 시작", async () => {
    const f = await b.searchCustomer(A);
    await b.openCustomer(f, A);
    // 고른 회원의 앞 홀딩이 어제 끝났으면 겹친다고 막는 것이 맞다 — 점검 실패가 아니다
    const r = await b.hold(holdOf(7, addDays(today, -1)), { dryRun: true, passes: 1 }).catch((e) => { if (e.desk && /겹침/.test(e.message)) return { already: true }; throw e; });
    return r.already ? "앞 홀딩과 겹쳐 막음" : `${r.mem.end}→${r.mem.newEnd}`;
  });
  // 회원이 앞날 시작일을 고를 수 있다(12/31) — 달력을 다음 달로 넘기는 길. 시험 회원 수강권이 다음 달 전에 끝나면 내일로
  await step("홀딩 창 · 앞날 시작", async () => {
    const f = await b.searchCustomer(A);
    await b.openCustomer(f, A);
    const next = addDays(`${today.slice(0, 7)}-01`, 32).slice(0, 7) + "-03";
    const start = next < liveMemberships(who.one, today)[0].end ? next : addDays(today, 1);
    const r = await b.hold(holdOf(7, start), { dryRun: true, passes: 1 }).catch((e) => { if (e.desk && /겹침/.test(e.message)) return { already: true }; throw e; });
    return [start, r.already ? "다른 홀딩과 겹쳐 막음" : `${r.mem.end}→${r.mem.newEnd}`, b.turnNote].filter(Boolean).join(" · ");
  });
  if (who.two) {
    // 이용 중 + 예정 수강권 — 브로제이가 뒤 수강권도 같이 미는지
    await step("홀딩 창 · 수강권 둘", async () => {
      const f = await b.searchCustomer(who.two.phone);
      await b.openCustomer(f, who.two.phone);
      const live = liveMemberships(f.cust, today);
      const r = await b.hold(holdOf(), { dryRun: true, passes: live.length });
      return r.already ? "같은 홀딩이 이미 있음" : r.prods.filter((p) => p.kind === "membership").map((p) => `${p.start}~${p.end} → ${p.newStart}~${p.newEnd}`).join(" / ");
    });
  }

  if (who.held) {
    // 지금 홀딩 중인 회원 — 내역이 정말 읽히고, 날짜가 겹치는 홀딩은 창을 열기 전에 막는가
    await step("홀딩 내역 · 홀딩 중", async () => {
      const f = await b.searchCustomer(who.held.phone);
      await b.openCustomer(f, who.held.phone);
      const r = await b.holdRows();
      const now1 = r.filter((x) => !x.deleted && x.type === "MEMBER_TICKET" && x.start <= today && x.end >= today);
      if (!now1.length) throw new Error(`홀딩 중인데 오늘을 덮는 줄이 없음(줄 ${r.length}개)`);
      const stop = await b.hold(holdOf(), { dryRun: true, passes: 1 }).then((x) => (x.already ? "이미 있음" : "안 막음"), (e) => (e.desk && /겹침/.test(e.message) ? "겹침으로 막음" : e.message));
      if (stop === "안 막음") throw new Error("겹치는 홀딩인데 안 막음");
      return { 내역줄: r.length, 오늘홀딩: now1.map((x) => `${x.start}~${x.end}(${x.days}일)`), 겹치는홀딩: stop };
    });
  }

  // 4) 사진 칸
  await step("사진 칸", async () => b.photoProbe(await b.searchCustomer(A), A));

  // 5) 락커 · 대여권 목록
  await step("락커 · 대여권 목록", async () => {
    const lockers = await b.readList("/customer/locker", "lockers", "lockersCount");
    const rentals = await b.readList("/customer/rental", "rentals", "rentalsCount");
    const tally = (list, k) => list.reduce((o, r) => ({ ...o, [r[k]]: (o[r[k]] ?? 0) + 1 }), {});
    const got = rentalRows(lockers, rentals);
    return {
      락커: lockers.length, 락커상태: tally(lockers, "rental_status"), 대여권: rentals.length, 대여권상태: tally(rentals, "ticket_status"),
      락커칸: Object.keys(lockers[0] ?? {}).join(","), 대여권칸: Object.keys(rentals[0] ?? {}).join(","), // 칸 이름만(값 없음)
      번호: got.length, 같은번호고객둘: got.filter((r) => r.dup).length, 락커이용중: got.filter((r) => r.locker_live).length, 락커번호: got.filter((r) => r.locker_no).length, 운동복이용중: got.filter((r) => r.wear_live).length,
    };
  });

  // 6) 고객 정보의 이용권과 「이미 있음」 판단이 맞물리는가 — 지금 수강권을 그대로 산다고 치면 all 이어야 한다
  await step("이미 있음 판단", async () => {
    const f = await b.searchCustomer(A);
    const t = liveMemberships(f.cust, today)[0];
    const c = coverage([{ type: "멤버십", product: t.name, start: t.start, end: t.end }], f.cust.tickets, today);
    if (c !== "all") throw new Error(`판단 ${c}`);
    return c;
  });

  // 7) 시험이 정말 아무것도 저장하지 않았나(새 결제가 와서 비켜 줄 때는 건너뛴다)
  let clean = null;
  if (!only.length && !stopped) {
    try {
      const diff = [];
      for (const c of people) { const f = await b.searchCustomer(c.phone); if (face(f.cust) !== face(c)) diff.push(last4(c.phone)); }
      clean = diff.length === 0;
      out.push({ name: "저장한 것 없음 확인", ok: clean, again: false, note: clean ? `${people.length}명 그대로` : `처음과 달라진 회원 ${diff.length}명(뒤 4자리 ${diff.join(" · ")}) — 브로제이에서 확인 필요`, sec: 0 });
      log(`${clean ? "✓" : "✗"} 저장한 것 없음 확인 — ${out.at(-1).note}`);
    } catch (e) {
      log("저장한 것 없음 확인을 못 함:", String(e.message).slice(0, 120));
    }
  }

  const bad = out.filter((r) => !r.ok);
  const again = out.filter((r) => r.ok && r.again).map((r) => r.name);
  log(`자체 점검 끝: ${out.length - bad.length}/${out.length} 통과 · ${clean ? "저장한 것 없음(견줘 봄)" : clean === false ? "저장된 것이 있을 수 있음" : "저장 여부 못 견줌"}${bad.length ? ` · 막힌 것: ${bad.map((r) => r.name).join(" · ")}` : ""}${again.length ? ` · 두 번째에 된 것: ${again.join(" · ")}` : ""}${stopped ? " · 도중에 비켜 줌" : ""}`);
  return { out, bad: bad.length, again, stopped };
}

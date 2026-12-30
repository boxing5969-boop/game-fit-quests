// 가짜 브로제이 화면(12/30) — 진짜 src/broj.mjs · flows.mjs 를 브라우저 없이 그대로 돌려 본다(시험 test/screen.test.mjs).
// DOM 은 없다: 로케이터가 「무엇을 찾는지」를 글로 이어 붙이고(예: "role=button[홀딩하기] > last"), World.op 가 그 글과 동작을 보고 답한다.
// 시계도 가짜라 기다림(sleep)은 바로 끝나고 시간만 흐른다. 실제 화면이 바뀌면 여기가 아니라 자체 점검(--selftest)이 먼저 안다.
import { Broj } from "../src/broj.mjs";
import { makeFlows } from "../src/flows.mjs";
import * as plan from "../src/plan.mjs";

export { Broj, makeFlows, plan };

// ── 가상 시계: sleep(ms) 는 바로 끝나고 시간만 흐른다. 어느 줄에서 얼마나 잤는지 센다 ──
export const clock = { t: 0, real: globalThis.setTimeout };
const base = Date.parse("2026-12-30T09:00:00Z");
export function virtual() {
  Date.now = () => base + clock.t;
  globalThis.setTimeout = (fn, ms = 0) => {
    clock.t += ms;
    return setImmediate(fn);
  };
}
const tick = () => new Promise((r) => setImmediate(r));

const G = "https://brojserver.broj.co.kr/BroJServer/v1/admin/groups/1";
const ms = (d) => Date.parse(`${d}T00:00:00+09:00`);

class Loc {
  constructor(page, d) { this.p = page; this.d = d; }
  sub(x) { return new Loc(this.p, `${this.d} > ${x}`); }
  locator(s) { return this.sub(`css=${s}`); }
  getByText(t) { return this.sub(`text=${t}`); }
  getByRole(r, o) { return this.sub(`role=${r}[${o?.name ?? ""}]`); }
  getByPlaceholder(t) { return this.sub(`ph=${t}`); }
  getByLabel(t) { return this.sub(`label=${t}`); }
  filter(o) { return this.sub(`f(${o.hasText ?? (o.has ? `has ${o.has.d}` : o.visible ? "visible" : "")})`); }
  or(o) { return new Loc(this.p, `(${this.d}) | (${o.d})`); }
  first() { return this.sub("first"); }
  last() { return this.sub("last"); }
  nth(i) { return this.sub(`nth${i}`); }
}
for (const m of ["click", "fill", "press", "waitFor", "innerText", "inputValue", "isVisible", "count", "getAttribute", "isDisabled", "isEnabled", "isEditable",
  "isChecked", "check", "hover", "evaluateAll", "evaluate", "pressSequentially", "selectText", "setInputFiles"]) {
  Loc.prototype[m] = async function op(...a) { await tick(); return this.p.w.op(this.d, m, a); };
}
const timeout = (d, m) => Object.assign(new Error(`locator.${m}: Timeout 15000ms exceeded. (${d.slice(-80)})`), { name: "TimeoutError" });

export class FakePage {
  constructor(w) { this.w = w; w.page = this; this.h = {}; this.u = "about:blank"; this.keyboard = { press: async (k) => { w.log.push(`key ${k}`); w.key(k); } }; }
  on(k, f) { (this.h[k] ??= []).push(f); }
  off() {}
  emit(k, v) { for (const f of this.h[k] ?? []) f(v); }
  url() { return this.u; }
  async goto(u) { this.u = u; this.w.goto(u); }
  async screenshot() {}
  async evaluate(fn, a) { return this.w.evaluate(fn, a); }
  locator(s) { return new Loc(this, `css=${s}`); }
  getByText(t) { return new Loc(this, `text=${t}`); }
  getByRole(r, o) { return new Loc(this, `role=${r}[${o?.name ?? ""}]`); }
  getByPlaceholder(t) { return new Loc(this, `ph=${t}`); }
  getByLabel(t) { return new Loc(this, `label=${t}`); }
}

export class World {
  constructor({ phone = "01012345678", key = "507", people = null } = {}) {
    this.phone = phone; this.key = key; this.log = []; this.clicks = [];
    this.people = people ?? [{ key: Number(key), name: "홍길동", phone_number: phone, total_payment_amount: 162000, memberships: [], lockers: [], rental_tickets: [] }];
    this.orders = []; this.shown = []; this.search = ""; this.range = "2026-12-01 ~ 2026-12-31";
    this.sale = false; this.cart = []; this.opt = null; this.pad = null; this.pay = null; this.done = false; this.cal = false;
    this.cust = false; this.holdTab = false; this.holdWin = 0; this.holdings = []; this.saved = 0; this.holdStart = "2026-12-30";
    this.terminal = false; this.goButton = true; this.goEnabled = true; this.goCovered = false; this.extra = {};
  }
  // 네트워크 — 화면이 부른 요청과 답(tap.mjs 가 옆에서 듣는다)
  net(method, path, body, result, { delay = 0, status = 200 } = {}) {
    const req = { method: () => method, url: () => `${G}${path}`, postData: () => (body ? JSON.stringify(body) : null) };
    this.page.emit("request", req);
    const send = () => this.page.emit("response", { request: () => req, url: () => req.url(), status: () => status, text: async () => JSON.stringify({ result }) });
    if (delay < 0) return send; // 나중에 손으로
    setImmediate(send);
    return null;
  }
  goto(u) {
    Object.assign(this, { sale: false, cart: [], opt: null, pad: null, pay: null, done: false, cust: false, holdTab: false, holdWin: 0, search: "", range: "2026-12-01 ~ 2026-12-31" });
    this.log.push(`goto ${u.replace(/^https?:\/\/[^/]+/, "")}`);
    if (u.includes("/customer/customer")) { this.shown = this.people; this.net("POST", "/customers?page_index=0&size=100", { keyword: "", segment: [] }, this.people); }
    if (u.includes("/sales/history")) this.net("GET", "/sales/history/orders?keyword=&start_date=2026-12-01&end_date=2026-12-31", null, this.orders);
  }
  month() { return this.range.slice(0, 7); }
  askOrders(opt) {
    const m = this.month();
    return this.net("GET", `/sales/history/orders?keyword=${this.search}&start_date=${m}-01&end_date=${m}-31`, null, this.orders.filter((o) => o.phone_number === this.search && o.day.startsWith(m)), opt);
  }
  key_() { return this.key; }
  key(k) { if (k === "Escape") { this.opt = null; this.pay = null; this.holdWin = 0; } }
  body() {
    return [`검색 수: ${this.shown.length}`, this.phone.replace(/(\d{3})(\d{4})(\d{4})/, "$1-$2-$3"), this.sale ? `장바구니 ${this.cart.length}` : "", this.pay ? `총 결제금액 ₩${this.sum().toLocaleString()}` : ""].join("\n");
  }
  sum() { return this.cart.reduce((s, l) => s + l.amount, 0); }
  evaluate(fn, a) {
    if (a && typeof a === "object" && "product" in a) { const hits = this.cart.map((l, i) => [l, i]).filter(([l]) => l.product === a.product).map(([, i]) => i); return { total: this.cart.length, hits, use: hits[a.nth] ?? null }; }
    if (String(fn).includes("단말기")) return this.terminal;
    return "진단";
  }
  op(d, m, a) {
    const x = this.extra.op?.(d, m, a, this);
    if (x !== undefined) { if (x instanceof Error) throw x; return x; }
    if (m === "click" && !a[0]?.trial) this.clicks.push(d);
    // ── 매출내역
    if (d.includes('input[placeholder*="고객명, 연락처"]')) {
      if (m === "fill") { this.search = a[0]; return; }
      if (m === "press") { this.askOrders(); return; }
      if (m === "waitFor") return;
    }
    if (d.startsWith('css=input[placeholder="YYYY-MM-DD"]:visible')) {
      if (m === "inputValue") return this.range;
      if (m === "click") { const y = plan.addMonths(`${this.month()}-01`, -1); this.range = `${y} ~ ${plan.addDays(plan.addMonths(y, 1), -1)}`; this.extra.back ? this.extra.back(this) : this.askOrders(); return; }
    }
    // ── 고객 목록
    if (d.startsWith("ph=고객명, 연락처, 운톡")) {
      if (m === "fill") { this.search = a[0]; return; }
      if (m === "press") { this.shown = this.people.filter((p) => p.phone_number === this.search); this.net("POST", "/customers?page_index=0&size=100", { keyword: this.search, segment: [] }, this.shown); return; }
      if (m === "waitFor") return; if (m === "isVisible") return true;
    }
    if (d.startsWith("css=body")) return this.body();
    if (d.includes("data-customer-dashboard")) return m === "isVisible" ? false : 0;
    if (d.startsWith("css=[role=row]:visible > f(")) {
      if (m === "isVisible") return this.shown.length > 0; if (m === "waitFor") return; if (m === "getAttribute") return "0"; if (m === "hover") return;
      if (m === "innerText") return "남성\n010"; if (m === "count") return this.shown.length;
    }
    if (d.includes('[col-id="name"]')) { if (m === "count") return 1; if (m === "click") { this.net("GET", `/group-members/${this.key}`, null, {}); return; } if (m === "innerText") return "홍길동"; }
    // ── 판매 창
    if (d.includes("상품구매")) { if (m === "click") { this.sale = true; return; } return m === "isVisible" ? true : undefined; }
    if (d.startsWith("ph=상품명 입력")) return m === "isVisible" ? this.sale : undefined;
    if (d.includes("가이드 닫기")) return false;
    if (d.includes("\\*{3,4}")) return this.sale;
    if (d.startsWith('css=button:visible:text-is("오늘")')) return this.cal ? 1 : 0;
    if (d.includes("옵션 변경")) { if (m === "click") { const i = Number(/nth(\d+)/.exec(d)[1]); this.opt = this.cart[i]; } return; }
    if (d.includes("f(변경 완료) > f(결제담당자) > f(정가) > last")) return this.option(d.split("f(정가) > last")[1], m, a);
    if (d.includes("f(할인 적용)")) return this.padOp(d, m, a);
    if (d.includes("f(장바구니) > f(결제하기)")) return `장바구니 ${this.cart.length}\n${this.cart.map((l) => `${l.product}\n${l.start ? `${l.start} ~ ${l.end}` : ""}\n₩${l.amount}`).join("\n")}\n₩${this.sum().toLocaleString()} 결제하기`;
    if (d.includes("결제하기$")) { if (m === "click") this.pay = { 결제채널: "카드", 할부개월: "일시불", 카드사: "선택", appr: "", memo: "", day: null }; return; }
    if (this.pay) { const v = this.payOp(d, m, a); if (v !== undefined) return v === null ? undefined : v; }
    if (d.startsWith("role=dialog")) return m === "count" ? 0 : undefined;
    if (d.includes("뒤로가기") || d.includes("전체삭제")) return m === "count" ? 0 : undefined;
    // 상품 카드
    const line = this.catalog?.find((l) => d.startsWith(`text=${l.product}`));
    if (line) { if (m === "count") return 1; if (m === "isVisible") return true; if (m === "click") { if (!a[0]?.trial) this.cart.push({ ...line, start: line.start ? "2026-12-30" : null, end: line.start ? "2027-03-29" : null, amount: line.price }); return; } }
    // ── 고객 창 · 홀딩
    const h = this.holdOp(d, m, a);
    if (h !== undefined) return h === null ? undefined : h;
    if (["isVisible"].includes(m)) return false;
    if (m === "count") return 0;
    throw timeout(d, m);
  }
  option(rest, m, a) {
    const l = this.opt;
    if (rest === "") { if (m === "waitFor") { if (!l) throw timeout("옵션 창", m); return; } if (m === "isVisible") return !!l; if (m === "innerText") return `${l.product}\n이용일\n${l.start} ~ ${l.end}`; }
    if (rest.includes('input[placeholder="YYYY-MM-DD"]')) {
      if (m === "count") return 2; if (m === "isDisabled") return false; if (m === "click") { this.cal = true; return; }
      if (m === "fill") { if (rest.includes("nth0")) { l.start = a[0]; const w = this.catalog.find((c) => c.product === l.product); l.end = a[0] === w.start ? w.end : l.end; } else l.end = a[0]; return; }
      if (m === "press") return;
    }
    if (rest.includes("금액을 입력해 주세요")) { if (m === "click") this.pad = { l, typed: "" }; return; }
    if (rest.includes("role=button[변경 완료]")) { if (m === "click") this.opt = null; return; }
    if (rest.includes(`text=${l?.product}`)) { this.cal = false; return; }
    if (m === "count") return 0;
    throw timeout(`옵션 ${rest}`, m);
  }
  padOp(d, m, a) {
    const k = /role=button\[(\d+)\]/.exec(d)?.[1];
    if (m === "waitFor") return;
    if (k) { if (m === "count") return 1; if (m === "click") { this.pad.typed += k; return; } }
    if (d.includes("role=button[적용하기]")) { if (m !== "click") return undefined; this.pad.l.amount = this.pad.l.price - Number(this.pad.typed); this.pad = null; return; }
    if (m === "innerText") return `할인 적용\n최종 결제금액\n${(this.pad.l.price - Number(this.pad.typed || 0)).toLocaleString()}\n적용하기`;
    return undefined;
  }
  payOp(d, m, a) {
    const p = this.pay;
    if (d.includes("총 결제금액")) return null;
    if (d.includes("text=단일")) return null;
    for (const lab of ["결제채널", "할부개월", "카드사"]) if (d.includes(`text=${lab} > first`)) {
      if (m === "count") return 1;
      if (d.includes("following::*")) { if (m === "innerText") return p[lab]; if (m === "click") { this.open = lab; return null; } }
    }
    if (d.includes("승인번호 입력")) { if (m === "fill") { p.appr = a[0]; return null; } if (m === "inputValue") return p.appr; }
    if (d.includes("메모")) { if (m === "fill") { p.memo = a[0]; return null; } if (m === "inputValue") return p.memo; }
    if (d.includes("계약서 미작성")) {
      if (!this.goButton) { if (m === "isVisible") return false; throw timeout("계약서 미작성", m); }
      if (m === "isEnabled") return this.goEnabled;
      if (this.goCovered && ["hover", "click"].includes(m)) throw timeout("계약서 미작성 — 다른 것이 가림", m);
      if (m === "click") { this.commit(); return null; } return m === "isVisible" ? true : null;
    }
    if (d.includes("결제가 완료되었습니다")) return this.done ? null : undefined;
    if (d.includes("확인") && this.done) return null;
    if (this.open && d.startsWith("text=") && d.endsWith("> last")) { if (m === "isVisible") return true; if (m === "click") { p[this.open] = d.slice(5, d.indexOf(" > ")); this.open = null; return null; } }
    return undefined;
  }
  commit() {
    this.done = true; this.saved += 1;
    this.people[0].total_payment_amount += this.sum();
    this.orders.push({ phone_number: this.phone, order_memo: this.pay.memo, total_payment_price: this.sum(), ordered_at: ms("2026-12-30"), day: "2026-12-30" });
  }
  holdOp(d, m, a) {
    if (d === "text=열기 > first") { if (m === "click") { this.cust = true; this.net("GET", `/group-members/${this.key}`, null, {}); if (this.holdings) this.net("GET", `/customers/${this.key}/holding-histories?size=20`, null, this.holdings); this.extra.onOpen?.(this); return null; } return m === "isVisible" ? true : null; }
    if (d.includes("홀딩.연장.양도")) { if (m === "click") { this.holdTab = true; this.extra.onTab?.(this); } return null; }
    if (d.startsWith("css=[role=row]") && m === "evaluateAll") return this.rowTexts ?? [];
    if (d.includes("검색 결과가 없습니다")) return m === "isVisible" ? !!this.emptyShown : null;
    if (d.includes("role=button[홀딩하기]")) { if (m === "click") { if (d.includes("first")) this.holdWin = 1; else { this.saved += 1; this.log.push("홀딩 저장"); } } return null; }
    if (this.holdWin) {
      if (d.startsWith("ph=시작일")) return m === "inputValue" ? this.holdStart : null; // 칸에 바로 못 쓰는 달력 칸
      if (d.startsWith("ph=만료일")) {
        if (d.includes("@type='checkbox'")) return m === "isChecked" ? true : null;
        if (d.includes("following::input[1]")) { if (m === "fill") this.hEnd = plan.addDays(this.holdStart, Number(a[0]) - 1); return null; }
        return m === "inputValue" ? this.hEnd ?? "" : m === "isVisible" ? true : null;
      }
      if (d.includes("f(홀딩 기간 설정) > f(홀딩 상품 선택)")) return "멤버십\n3개월\n2026-12-01 ~ 2027-02-28\n2026-12-01 ~ 2027-03-15";
      if (d.includes("role=button[다음]")) { this.holdWin = 2; return null; }
      if (d.includes("사유를 입력해 주세요")) return m === "isVisible" ? this.holdWin === 2 : null;
      if (d.includes("홀딩 기간 설정")) return m === "isVisible" ? true : null;
    }
    return undefined;
  }
}

export function make(opt = {}) {
  const w = new World(opt);
  const page = new FakePage(w);
  const said = [];
  const log = (...x) => said.push(x.map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join(" "));
  const b = new Broj({ on() {} }, page, { brojBase: "https://crm.example" }, log);
  b.shot = async () => {};
  return { w, page, b, said };
}
/** 노트북 결제 기록 흉내 — puts = 적은 순서 */
export const memJournal = () => { const m = new Map(); const puts = []; return { m, puts, get: (k) => m.get(k) ?? null, put: (k, s) => { puts.push(s); m.set(k, { s, at: Date.now() }); return true; }, done: (k) => m.delete(k) }; };

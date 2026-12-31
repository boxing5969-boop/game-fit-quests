// 브로제이(crm.broj.co.kr) 화면 다루기 — Playwright.
// 칸 이름 · 단추 글은 지시문(docs/features/82-예약작업-지시문.md)에 적힌 글 그대로 찾는다.
// 「확인:」 주석 = 실제 화면을 아직 못 본 곳 → 월요일 --dry-run 시험에서 맞출 곳(README 「월요일 시험」).
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  addMonths, amountAfter, cartProblem, holdAlreadyIn, isForbiddenButton, isThisMonthKst, keypadKeys, kstDay, last4, holdPreview, isMonthBefore, parseHoldProducts, periodFrom, phoneDashed,
  phoneDigits11, phoneRegex, searchCount, searchSettled, transferAlreadyIn, wonNumber,
} from "./plan.mjs";
import { countOf, customerFrom, digits, holdConflict, holdingsFrom, ordersFrom, rowsOf, Tap } from "./tap.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * 그렇게 될 때까지 되풀이해 본다(최대 ms) → 마지막으로 본 값.
 * 12/30 자체 점검: 노트북이 바쁠 때는 창이 뜨고 글이 바뀌는 데 두 배가 걸렸다 — 정해 둔 시간 뒤 한 번만 보면 멀쩡한 결제를 「막힘」으로 적는다.
 */
export async function until(look, ms = 8000, every = 150) {
  for (const end = Date.now() + ms; ; await sleep(every)) {
    const v = await Promise.resolve().then(look).catch(() => null);
    if (v || Date.now() >= end) return v;
  }
}

/**
 * 아직 안 눌러 본 단추 가운데 그쪽(dir: 1 앞날 · -1 지난날)으로 넘길 만한 순서 — 「오늘」 뒤 자리 → 이름 → 머리글과의 자리.
 * 머리글 양쪽에 있으면(‹ 2026년 12월 ›) 그쪽에서 가까운 것(먼 것은 한 해씩 가는 «»), 한쪽에 몰려 있으면(2026년 12월 ‹ ›) 앞날은 오른쪽 끝부터.
 */
export function turnOrder(list, dir) {
  const both = list.some((t) => t.side < 0) && list.some((t) => t.side > 0);
  const rank = (t) => (t.after ? (t.after === (dir > 0 ? 2 : 1) ? 0 : 5) : t.hint ? (t.hint === dir ? 1 : 6) : both && t.side !== dir ? 4 : 2);
  const far = both ? dir : -dir;
  return [...list].sort((p, q) => rank(p) - rank(q) || (p.n - q.n) * far);
}

export class BrojError extends Error {
  constructor(where, what) {
    super(`${where}: ${what}`);
    this.where = where;
  }
}

export class Broj {
  constructor(context, page, cfg, log) {
    this.ctx = context;
    this.page = page;
    this.cfg = cfg;
    this.log = log;
    this.base = cfg.brojBase.replace(/\/$/, "");
    this.dialogSeen = null;
    this.allowRefund = false;
    this.allowHold = false;
    this.allowTransfer = false;
    this.dead = false;
    this.tap = new Tap(page); // 화면이 받아 온 목록 데이터(12/30 · tap.mjs)
  }

  /**
   * 화면 열기 → 그때의 표시(tap.mark). 노트북이 바쁘면 15초로 모자란 날이 있다(12/30 21:24 매출내역이 한 번 안 열림) →
   * 30초까지 기다리고, 그래도 안 열리면 한 번 더 연다. 보기만 하는 요청이라 다시 열어도 저장되는 것은 없다.
   * 두 번째에 열렸으면 표시도 두 번째 것 — 첫 번째에 받다 만 목록을 새 목록으로 보지 않게.
   */
  async openPage(path, where) {
    for (let i = 0; ; i += 1) {
      const after = this.tap.mark();
      try {
        await this.page.goto(`${this.base}${path}`, { waitUntil: "domcontentloaded", timeout: 30000 });
        return after;
      } catch (e) {
        const why = String(e.message).split("\n")[0].slice(0, 100);
        if (i >= 1 || this.dead) throw new BrojError(where, `화면이 안 열림(${why})`);
        this.log(`${where}: 화면이 안 열려 한 번 더 열어 봄 — ${why}`);
      }
    }
  }

  /** 고객 목록의 검색칸 */
  searchBox() {
    return this.page.getByPlaceholder("고객명, 연락처, 운톡 아이디 검색").first();
  }

  static async open(cfg, log, { headless = cfg.headless } = {}) {
    let chromium;
    try {
      ({ chromium } = await import("playwright"));
    } catch {
      throw new BrojError("시작", "playwright 가 설치돼 있지 않아요 — tools/broj-robot 에서 npm install");
    }
    mkdirSync(cfg.profileDir, { recursive: true });
    const ctx = await chromium.launchPersistentContext(cfg.profileDir, {
      channel: cfg.browserChannel || undefined,
      headless,
      slowMo: cfg.slowMoMs || 0,
      viewport: { width: 1600, height: 1000 },
      locale: "ko-KR",
      timezoneId: "Asia/Seoul",
    });
    const page = ctx.pages()[0] ?? (await ctx.newPage());
    page.setDefaultTimeout(cfg.stepTimeoutMs);
    const b = new Broj(ctx, page, cfg, log);
    // 크롬이 닫히거나 화면이 죽으면 표시 — 남은 건을 하나씩 「실패」로 적지 않게(run.mjs)
    page.on("crash", () => { b.dead = true; });
    page.on("close", () => { b.dead = true; });
    ctx.on("close", () => { b.dead = true; });
    // 브라우저 확인 창(alert · confirm)은 누르지 않는다 — 닫고(취소) 그 동작을 실패로 본다.
    page.on("dialog", async (d) => {
      // 「이 페이지를 나가시겠습니까」(beforeunload)는 나간다 — 취소하면 화면을 새로 여는 것이 막혀 앞 건의 창이 그대로 남는다(12/30)
      if (d.type() === "beforeunload") { await d.accept().catch(() => {}); return; }
      b.dialogSeen = d.message().slice(0, 80);
      log("확인 창이 떠서 취소로 닫음:", b.dialogSeen);
      await d.dismiss().catch(() => {});
    });
    return b;
  }

  async close() {
    // 멈춘 크롬을 끝없이 기다리지 않는다(10초 · 프로그램이 끝나면 크롬도 닫힌다)
    await Promise.race([this.ctx.close().catch(() => {}), sleep(10000)]);
  }

  async shot(name) {
    try {
      mkdirSync(this.cfg.shotDir, { recursive: true });
      const f = join(this.cfg.shotDir, `${Date.now()}-${name}.png`);
      await this.page.screenshot({ path: f, fullPage: false });
      this.log("화면 저장:", f);
    } catch { /* 무시 */ }
  }

  /** 누르기 — 금지 단추면 누르지 않고 멈춘다 */
  async press(locator, label, where) {
    const allow = { allowRefund: this.allowRefund, allowHold: this.allowHold, allowTransfer: this.allowTransfer };
    // 코드에 적은 이름표만 보지 않고, 짧은 단추면 화면에 보이는 글도 같이 본다(12/30 — 이름은 「확인」인데 실제 글이 「홀딩 취소」면 눌렸다)
    const shown = String((await locator.innerText({ timeout: 1500 }).catch(() => "")) ?? "").replace(/\s+/g, " ").trim();
    for (const t of [label, shown.length <= 20 ? shown : ""]) {
      if (t && isForbiddenButton(t, allow)) throw new BrojError(where, `누르지 않는 단추: ${t}`);
    }
    this.dialogSeen = null;
    await locator.click();
    await sleep(300);
    if (this.dialogSeen) throw new BrojError(where, `확인 창이 떠서 멈춤(${label})`);
  }

  button(scope, name, exact = true) {
    return scope.getByRole("button", { name, exact }).or(scope.getByText(name, { exact })).first();
  }

  async bodyText() {
    return this.page.locator("body").innerText();
  }

  /**
   * 로그인 상태 — 로그인 화면이면 false (아이디 · 비밀번호는 넣지 않는다).
   * 12/30: 2.5초만 보고 판단하면 느린 날 로그인 풀림을 못 알아보고 할 일마다 실패(3번)를 쌓는다 →
   *   고객 목록 데이터가 오거나(로그인됨) 로그인 칸이 보일 때까지 기다린다. 40초 안에 둘 다 아니면 오류(할 일은 그대로 남는다).
   */
  async isLoggedIn() {
    const after = await this.openPage("/customer/customer", "로그인 확인");
    const pw = this.page.locator("input[type=password]:visible");
    let boxAt = null;
    let deniedAt = null;
    for (const end = Date.now() + 40000; Date.now() < end; await sleep(150)) {
      if (/login|signin|auth/i.test(this.page.url()) || (await pw.count().catch(() => 0)) > 0) return false;
      if (this.tap.find("customers", { after, test: (x) => rowsOf(x) != null })) return true;
      // 토큰이 막 끝났으면 401 다음에 새 토큰으로 다시 부른다 → 8초는 기다려 보고 풀렸다고 한다
      if (this.tap.find("customers", { after, test: (x) => x.status === 401 || x.status === 403 })) {
        deniedAt ??= Date.now();
        if (Date.now() - deniedAt > 8000) return false;
        continue;
      }
      // 데이터 주소가 바뀌었을 때를 위해: 검색칸이 6초 넘게 보이면 로그인된 것으로 본다(예전 방식)
      if (await this.searchBox().isVisible().catch(() => false)) {
        boxAt ??= Date.now();
        if (Date.now() - boxAt > 6000) return true;
      } else boxAt = null;
    }
    throw new BrojError("로그인 확인", "브로제이 화면이 40초 안에 안 열림");
  }

  // ── 고객 찾기 · 등록 ─────────────────────────────────────────────

  /**
   * 번호로 고객 찾기 → { count, cust, row, rowText }.
   * 12/30: 화면 글(「검색 수」 · 줄 글)이 아니라 브로제이가 검색에 답한 데이터로 센다 — 번호 11자리가 똑같은 고객만.
   *   cust = { key, name, phone, totalPaid(누적 결제), tickets(회원권 · 운동복 · 락커 · PT 기간) }. 데이터를 못 받으면 예전 화면 글 방식으로.
   */
  async searchCustomer(phone) {
    const want = digits(phone);
    // 12/15 15:26: 신규 등록 직후 브로제이가 새 고객 대시보드(data-customer-dashboard)를 띄워 두면, 그 안의 표 줄이 먼저 잡히고
    // 목록 줄을 누르면 가려졌다 → 대시보드가 보이면 고객 목록을 새로 연다.
    const dashOpen = await this.page.locator("[data-customer-dashboard]").first().isVisible().catch(() => false);
    if (dashOpen || !this.page.url().includes("/customer/customer")) await this.resetPage();
    const box = this.searchBox();
    let rows = null;
    for (let attempt = 1; attempt <= 2 && !rows; attempt += 1) {
      const after = this.tap.mark();
      await box.fill("");
      await box.fill(want);
      await box.press("Enter");
      const hit = await this.tap.wait("customers", { after, test: (x) => digits(x.keyword) === want && Number(x.query.page_index ?? 0) === 0, timeout: 12000 });
      rows = rowsOf(hit);
      if (!rows) {
        this.log(`고객 검색 답이 ${hit ? `이상함(${hit.status})` : "12초 안에 안 옴"}(${attempt}번째) — ${await this.gridDiag(phone)}`);
        if (attempt === 1) await this.resetPage(); // 목록을 새로 열고 한 번 더
      }
    }
    if (!rows) return this.searchByScreen(phone);
    const mine = rows.filter((r) => digits(r?.phone_number) === want);
    if (rows.length && !mine.length) throw new BrojError("고객 찾기", `찾은 ${rows.length}명 가운데 같은 번호가 없음 — 다음 회차에 다시`);
    // 화면도 새 목록으로 바뀐 뒤에 줄을 잡는다(옛 목록의 줄을 누르지 않게)
    for (const end = Date.now() + 5000; Date.now() < end; await sleep(120)) {
      if (searchCount(await this.bodyText()) === rows.length) break;
    }
    const row = this.page.locator("[role=row]:visible").filter({ hasText: phoneRegex(want) }).first();
    let rowText = "";
    if (mine.length === 1) {
      await row.waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
      rowText = await row.innerText({ timeout: 2000 }).catch(() => "");
    }
    return { count: mine.length, cust: mine.length === 1 ? customerFrom(mine[0]) : null, rowText, row };
  }

  /** 예전 방식 — 화면 글로 찾기(브로제이 데이터 주소가 바뀌어 못 읽을 때만) */
  async searchByScreen(phone) {
    this.log("고객 목록 데이터를 못 읽어 화면 글로 찾음");
    const box = this.searchBox();
    const rows = this.page.locator("[role=row]:visible").filter({ hasText: phoneRegex(phone) });
    // 12/28: 1.8초만 기다리고 읽어서, 목록이 늦게 뜨는 날은 검색 전 전체 인원을 「같은 번호 734명」으로 세고 데스크로 넘겼다
    // (12/21 · 22 · 24 · 28 네 건) → 그 번호로 바뀐 것이 확인될 때까지 기다린다. 검색이 안 먹었으면 한 번 더 넣고, 그래도면 failed(자동 재시도).
    let count = null;
    let settled = false;
    for (let attempt = 1; attempt <= 2 && !settled; attempt += 1) {
      await box.fill("");
      await box.fill(digits(phone));
      await box.press("Enter");
      const begin = Date.now();
      let key = null;
      let since = begin;
      while (Date.now() - begin < 12000) {
        await sleep(400);
        count = searchCount(await this.bodyText());
        const matched = await rows.count();
        const k = `${count}/${matched}`;
        if (k !== key) { key = k; since = Date.now(); }
        // 넣자마자 읽은 값은 아직 옛 목록일 수 있다 → 1초는 지나고 본다
        if (Date.now() - begin >= 1000 && searchSettled({ count, matched, stableMs: Date.now() - since })) { settled = true; break; }
      }
      if (!settled) {
        this.log(`고객 검색이 안 바뀜(${attempt}번째 · 검색 수 ${count ?? "없음"}) — ${await this.gridDiag(phone)}`);
        if (attempt === 1) await this.resetPage(); // 목록을 새로 열고 한 번 더
      }
    }
    if (count == null) throw new BrojError("고객 찾기", "「검색 수」 글을 못 찾음");
    if (!settled) throw new BrojError("고객 찾기", `검색이 안 먹음(검색 수 ${count}) — 다음 회차에 다시`);
    // 12/18: 줄이 늦게 그려지면 innerText 가 단계 시간(15초)을 다 기다렸다 → 보일 때까지 5초만 기다리고 읽는다(못 읽으면 빈 글)
    if (count === 1) await rows.first().waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
    let rowText = count === 1 ? await rows.first().innerText({ timeout: 2000 }).catch(() => "") : "";
    if (count === 1) {
      // ag-grid: 한 줄이 왼쪽 고정 칸(번호 · 상태 · 고객명)과 가운데 칸(성별 · 연락처 · 멤버십 …)으로 나뉜다. 번호로 잡히는 건 가운데 칸이라
      // 글이 「남성」으로 시작해 brojNameFrom 이 성별을 이름으로 잡았다(12/15) → 같은 row-index 의 고객명을 줄 글 맨 앞에 붙인다.
      const nm = await this.nameCell(rows.first()).then((c) => (c ? c.innerText() : "")).catch(() => "");
      if (nm.trim()) rowText = `${nm.trim()}\n${rowText}`;
    }
    return { count, cust: null, rowText, row: rows.first() };
  }

  /** 같은 줄(row-index)의 고객명 칸 — 없으면 null */
  async nameCell(row) {
    const idx = await row.getAttribute("row-index").catch(() => null);
    if (idx == null) return null;
    const cell = this.page.locator(`[role=row][row-index="${idx}"] [col-id="name"]:visible`).first();
    return (await cell.count()) ? cell : null;
  }

  /**
   * 고객 줄 누르기 — 고객명 칸을 누르면 오른쪽 옆 창(「상품구매」 · 사진)이 열린다(12/15 크롬으로 확인). 고객명 칸을 못 찾으면 예전처럼 둘째 칸.
   * 12/18 16:54: 새 고객 등록 직후 「검색 수 1」인데 번호가 든 줄이 하나도 안 보여 15초 멈춤(12/15 15:26 도 같은 자리 · 다음 회차엔 됨).
   * → 줄이 안 보이면 고객 목록을 새로 열고 다시 찾는다. 그래도 안 보이면 화면 상태(숫자 · 머리글만 — 이름 · 번호 없음)를 오류 글에 담는다.
   */
  async clickRow(found, phone = null) {
    const shown = (r) => r.isVisible().catch(() => false);
    let row = found.row;
    if (!(await shown(row))) await row.waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
    if (!(await shown(row)) && phone) {
      const before = await this.gridDiag(phone);
      this.log(`고객 줄이 안 보여 고객 목록을 새로 열고 다시 찾음 — ${before}`);
      await this.page.keyboard.press("Escape").catch(() => {});
      await this.resetPage();
      const again = await this.searchCustomer(phone);
      if (again.count !== 1) throw new BrojError("고객 줄", `다시 찾은 검색 수 ${again.count} · 처음 ${before}`);
      row = again.row;
      await row.waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
      if (!(await shown(row))) throw new BrojError("고객 줄", `번호 줄이 안 보임 · 처음 ${before} · 다시 ${await this.gridDiag(phone)}`);
      found.row = row;
      if (again.rowText) found.rowText = again.rowText;
      if (again.cust) found.cust = again.cust;
      this.log("다시 찾으니 고객 줄이 보임");
    }
    const cell = await this.nameCell(row);
    if (cell) await cell.click();
    else await row.locator("[role=gridcell], [role=cell], td").nth(1).click();
  }

  /** 고객 목록 화면 상태 한 줄(오류 글용) — 주소 · 검색 수 · 줄 수 · 번호 뒤 4자리가 든 줄 수 · 대시보드 · 가로 스크롤 · 보이는 머리글. 이름 · 번호는 넣지 않는다 */
  async gridDiag(phone) {
    return this.page
      .evaluate((l4) => {
        const vis = (e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden";
        };
        const rows = [...document.querySelectorAll("[role=row]")];
        const mine = rows.filter((r) => (r.textContent || "").includes(l4));
        const dash = [...document.querySelectorAll("[data-customer-dashboard]")].filter(vis).length;
        const vp = document.querySelector(".ag-center-cols-viewport, .ag-body-horizontal-scroll-viewport");
        const head = [...document.querySelectorAll(".ag-header-cell")].filter(vis).map((h) => (h.textContent || "").trim()).filter(Boolean).slice(0, 10).join("/");
        const cnt = (/검색 수\s*:?\s*([\d,]+)/.exec(document.body.innerText) || [])[1] || "?";
        return `주소 ${location.pathname} · 검색 수 ${cnt} · 줄 ${rows.length}(보임 ${rows.filter(vis).length}) · 번호 줄 ${mine.length}(보임 ${mine.filter(vis).length}) · 대시보드 ${dash} · 가로 ${vp ? Math.round(vp.scrollLeft) : "-"} · 머리글 ${head || "-"}`;
      }, last4(phone))
      .catch((e) => `진단 실패(${String(e.message).slice(0, 60)})`);
  }

  /** 브로제이에 적힌 이름 — 데이터에서 · 없으면 줄 글에서 */
  nameOf(found, fallback) {
    return found?.cust?.name || this.brojNameFrom(found?.rowText, fallback);
  }

  /** 줄 글 첫 칸에서 브로제이 이름 — 확인: 줄 글 모양 */
  brojNameFrom(rowText, fallback) {
    const first = String(rowText ?? "").split(/\n|\t/).map((s) => s.trim()).find((s) => /^[가-힣A-Za-z][가-힣A-Za-z\s]{0,19}$/.test(s));
    return first || fallback || "";
  }

  /**
   * 브로제이 「신규 등록」 창 — role=dialog 가 아니다. 제목 「신규 등록」 · 이름 칸(placeholder 「홍길동」) · 「등록하기」 단추가
   * 다 든 가장 안쪽 칸. (12/15 14:01 첫 실제 등록에서 「이름」 칸을 못 찾아 진흥회 2명이 failed → 크롬으로 실제 창을 열어 맞춤 · 저장 안 함)
   */
  registerForm() {
    const p = this.page;
    return p
      .locator("div")
      .filter({ has: p.getByText("신규 등록", { exact: true }) })
      .filter({ has: p.getByPlaceholder("홍길동") })
      .filter({ has: p.getByRole("button", { name: "등록하기", exact: true }) })
      .last();
  }

  /**
   * 새 고객 등록. dryRun 이면 칸을 다 채우고 맞는지 본 뒤 「등록하기」 대신 Escape(저장 안 함 — 12/15 Escape 로 닫히는 것 확인).
   * 12/15 실제 창 모양: 이름 = 「홍길동」 칸 · 성별 = role=radio 단추(남성 · 여성, 남성이 기본) · 전화번호 = tel 칸(「010-」이 들어 있음 —
   * 칸 글을 다 골라 11자리를 치면 010-0000-0000, 회원번호는 뒤 4자리로 저절로) · 생년월일 = 「YYYY-MM-DD」 · 방문경로 = 「선택안함」
   * 펼침 목록(목록은 body 에 따로 붙고 맨 끝이 「기타」) · 특이사항 = input 「특이사항을 입력해 주세요」(textarea 아님) · 약관 = label 붙은 체크칸.
   * 뒤 고객 목록에도 남성 · 여성 · 기타 · 선택 안함 글이 많다 → 칸은 모두 이 창 안에서만 찾는다.
   */
  async registerCustomer(m, note, { dryRun = false } = {}) {
    const where = "새 고객 등록";
    if (!m.gender) throw new BrojError(where, "성별 없음");
    const digits = phoneDigits11(m.phone);
    if (!digits) throw new BrojError(where, "전화번호가 010 11자리가 아님");
    await this.press(this.button(this.page, "고객 추가"), "고객 추가", where);
    const form = this.registerForm();
    await form.waitFor({ state: "visible" });
    // 이름
    const name = form.getByPlaceholder("홍길동");
    await name.fill(m.name);
    if ((await name.inputValue()) !== m.name) throw new BrojError(where, "이름 칸이 안 채워짐");
    // 성별(남성이 기본이라 여성만 바뀌지만 둘 다 눌러 둔다)
    const radio = form.getByRole("radio", { name: m.gender, exact: true });
    await radio.click();
    if (!(await until(async () => (await radio.getAttribute("aria-checked")) !== "false", 3000))) throw new BrojError(where, `성별 ${m.gender} 이 안 골라짐`);
    // 전화번호 — 칸 글(「010-」)을 다 골라 11자리를 친다
    const tel = form.locator('input[type=tel][placeholder="010-"]');
    await tel.click();
    await tel.selectText();
    await tel.pressSequentially(digits, { delay: 40 });
    const telNow = await tel.inputValue();
    if (telNow !== phoneDashed(m.phone)) throw new BrojError(where, `전화번호 칸이 ${telNow} — 등록하지 않음`);
    if (m.birth) {
      await form.getByPlaceholder("YYYY-MM-DD").fill(String(m.birth)).catch(() => {
        this.log("생년월일 칸을 못 채움(그대로 진행)");
      });
    }
    // 방문경로 「기타」 — 이 창의 첫 「선택안함」(방문경로 · 그다음이 운동목적)을 눌러 펼치고, 「건물직원」 · 「기타」가 든 목록에서 「기타」
    await form.getByText("선택안함", { exact: true }).first().click();
    const list = this.page
      .locator("div")
      .filter({ has: this.page.getByText("건물직원", { exact: true }) })
      .filter({ has: this.page.getByText("기타", { exact: true }) })
      .last();
    await list.getByText("기타", { exact: true }).click();
    await sleep(300);
    if (!(await until(() => form.getByText("기타", { exact: true }).count(), 3000))) throw new BrojError(where, "방문경로 「기타」가 안 골라짐");
    // 특이사항
    await form.getByPlaceholder("특이사항을 입력해 주세요").fill(note);
    // 가입약관은 [필수] 두 줄만(전체동의 · [선택] 광고성 수신은 누르지 않는다 — 대표님 12/07 방식)
    for (const t of ["[필수] 개인정보 수집 및 이용에 동의합니다.", "[필수] 서비스 이용약관에 동의합니다."]) {
      const cb = form.getByLabel(t, { exact: true });
      if (!(await cb.isChecked().catch(() => false))) await form.getByText(t, { exact: true }).click();
      if (!(await until(() => cb.isChecked(), 3000))) throw new BrojError(where, `약관이 안 골라짐: ${t}`);
    }
    if (dryRun) {
      await this.shot("시험-신규등록-채움");
      await this.page.keyboard.press("Escape");
      await sleep(600);
      if (await form.isVisible().catch(() => false)) throw new BrojError(where, "시험: Escape 로 창이 안 닫힘");
      this.log(`[시험] 신규 등록 창을 다 채워 봄(${m.gender} · 번호 ${telNow.slice(0, 4)}…${last4(m.phone)}) — 저장 안 하고 닫음`);
      return null;
    }
    try {
      await this.press(form.getByRole("button", { name: "등록하기", exact: true }), "등록하기", where);
    } catch (e) {
      throw Object.assign(e, { later: true }); // 눌렸는지 모른다 — 바로 다시 하면 같은 고객을 또 만들 수 있다(12/30)
    }
    // 12/18: 등록 직후 화면에서 바로 찾다가 두 번 멈췄다(12/15 15:26 · 12/18 16:54 — 다음 회차엔 됨) → 등록 창이 닫히길 기다린 뒤
    // 고객 목록을 새로 열고 찾는다(다음 회차와 같은 깨끗한 화면). 창이 안 닫혀도 검색 수로 저장 여부를 본다.
    await form.waitFor({ state: "hidden", timeout: 8000 }).catch(() => {});
    if (await form.isVisible().catch(() => false)) this.log("「등록하기」 뒤에도 등록 창이 보임 — 검색 수로 저장 여부 확인");
    await sleep(1000);
    try {
      let again = null;
      for (let i = 0; i < 3; i += 1) {
        if (i) await sleep(2000); // 방금 등록한 고객이 목록에 늦게 올라올 수 있다(12/30)
        await this.resetPage();
        again = await this.searchCustomer(m.phone);
        if (again.count >= 1) break;
      }
      if (again.count !== 1) throw new BrojError(where, `등록 뒤 검색 수 ${again.count}`);
      return again;
    } catch (e) {
      throw Object.assign(e, { later: true }); // 등록은 눌렀다 — 바로 다시 하면 같은 고객을 또 만들 수 있어 다음 회차에(flows 가 본다)
    }
  }

  // ── 판매 ─────────────────────────────────────────────────────────

  async openSale(found, phone, name) {
    const where = "판매 창 열기";
    let f = found;
    // 신규 등록 직후처럼 고객 대시보드가 떠 있으면 목록을 새로 열고 다시 찾는다(12/15 15:26 진흥회 2명 — 목록 줄 누르기가 대시보드에 가려짐)
    if (await this.page.locator("[data-customer-dashboard]").first().isVisible().catch(() => false)) {
      f = await this.searchCustomer(phone);
      if (f.count !== 1) throw new BrojError(where, `목록을 새로 열고 다시 찾은 검색 수 ${f.count}`);
    }
    // 고객명 칸을 눌러 옆 창 → 「상품구매」 (name 은 기록용 · 누르는 곳은 고객명 칸)
    void name;
    const after = this.tap.mark();
    await this.clickRow(f, phone);
    await sleep(500);
    await this.press(this.button(this.page, "상품구매"), "상품구매", where);
    await this.page.getByPlaceholder("상품명 입력").first().waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
    await sleep(500);
    await this.closeGuide();
    await this.saleCustomerOk(f, phone, after, where);
    const text = await this.bodyText();
    // 남은 장바구니가 있으면 비우고 시작(12/17: 막힌 건의 장바구니가 남으면 다음 시도의 금액 확인이 어긋난다)
    const left = /장바구니\s*(\d+)/.exec(text);
    if (left && Number(left[1]) > 0) {
      this.log(`장바구니에 남은 ${left[1]}줄 비움`);
      await this.clearCart();
      if (!(await until(async () => (await this.cartCount()) === 0, 5000))) throw new BrojError(where, `장바구니가 안 비워짐(${await this.cartCount()}줄)`);
    }
  }

  /**
   * 판매 창이 그 고객 것인가(12/30). 예전엔 화면 전체에서 뒤 4자리를 찾았는데, 뒤에 깔린 고객 목록에도 그 번호가 있어 늘 통과했다.
   * ① 고객 칸을 누른 뒤 브로제이가 부른 고객 열쇠가 찾은 고객과 다르면 멈춘다
   * ② 판매 창 머리의 「010-****-뒤4자리」(목록은 번호가 다 보여서 이 모양은 판매 창에만 있다)가 보이거나 ①이 같아야 통과.
   */
  async saleCustomerOk(found, phone, after, where) {
    const key = found?.cust?.key ?? null;
    const card = this.page.getByText(new RegExp(`01\\d-\\*{3,4}-${last4(phone)}(?!\\d)`)).filter({ visible: true }).first();
    let asked = null;
    for (const end = Date.now() + 12000; ; await sleep(150)) {
      asked = this.tap.all("member", { after }).pop()?.key ?? null;
      if (key && asked && asked !== key) throw new BrojError(where, "판매 창이 다른 고객 것으로 열림");
      if (await card.isVisible().catch(() => false)) { this.saleHow = asked ? "번호 + 열쇠" : "번호"; return; }
      if (Date.now() >= end) break;
    }
    if (key && asked === key) { this.saleHow = "열쇠"; return; }
    throw new BrojError(where, "판매 창 고객 번호가 안 맞음");
  }

  /** 장바구니에 담긴 줄 수 — 못 읽으면 0 */
  async cartCount() {
    return Number((/장바구니\s*(\d+)/.exec(await this.bodyText()) ?? [])[1] ?? 0);
  }

  /** 브로제이 「현장판매 Guide Book」 안내 창 — 새 브라우저 프로필에서 판매 창을 처음 열면 상품 카드를 덮는다(12/15 시험). 있으면 「가이드 닫기」 */
  async closeGuide() {
    for (let i = 0; i < 3; i += 1) {
      const close = this.page.getByText("가이드 닫기", { exact: true }).first();
      if (!(await close.isVisible().catch(() => false))) return;
      await close.click().catch(() => {});
      await sleep(500);
    }
  }

  async addLine(line) {
    await this.closeGuide();
    // 판매 창 「상품명 입력」으로 좁힌다 — 같은 이름이 판매 창 뒤 고객 목록 줄(멤버십 예정 칸)에도 있어서
    // 첫 번째 글자를 누르면 가려진 뒤쪽을 눌러 막힌다(12/15 시험). 실제로 눌리는(trial) 카드만 누른다.
    const search = this.page.getByPlaceholder("상품명 입력").first();
    if (await search.isVisible().catch(() => false)) {
      await search.fill(line.product);
      await sleep(500);
    }
    const before = await this.cartCount();
    const hits = this.page.getByText(line.product, { exact: true });
    // 12/30: 브로제이 이름에 빈칸이 두 개 든 상품(「153  복싱짐 프리미엄  1년 무제한 회원권」)은 이름 그대로 치면 검색에 안 걸린다
    //   → 2.5초 안에 카드가 안 뜨면 가장 긴 낱말로 다시 좁힌다(누르는 카드는 이름이 똑같은 것만)
    const word = String(line.product).split(/\s+/).sort((a, b) => b.length - a.length)[0];
    const began = Date.now();
    let wide = false;
    let n = 0;
    let clicked = false;
    // 12/30: 카드가 늦게 뜨는 날 「상품 카드 없음」으로 막히지 않게 14초까지 찾는다(뜨면 바로 누른다)
    for (const end = Date.now() + 14000; !clicked && Date.now() < end; await sleep(200)) {
      n = await hits.count();
      for (let i = n - 1; i >= 0 && !clicked; i -= 1) {
        const h = hits.nth(i);
        if (!(await h.isVisible().catch(() => false))) continue;
        const ok = await h.click({ trial: true, timeout: 1500 }).then(() => true, () => false);
        if (ok) { await h.click(); clicked = true; }
      }
      if (!clicked && !wide && word && word !== line.product && Date.now() - began > 2500 && (await search.isVisible().catch(() => false))) {
        wide = true;
        this.log(`「${line.product}」 이름으로 안 보여 「${word}」로 넓혀 찾음`);
        await search.fill(word);
      }
    }
    if (!clicked) throw new BrojError("상품 담기", `상품 카드${n ? "를 누를 수 없음" : " 없음"}: ${line.product}`);
    // 장바구니 줄이 늘어난 것까지(최대 5초 — 안 늘면 checkCart 가 줄 수로 잡는다)
    await until(async () => (await this.cartCount()) > before, 5000);
    if (await search.isVisible().catch(() => false)) await search.fill("").catch(() => {});
    await sleep(200);
  }

  /** 달력에서 날짜 고르기 — 칸에 바로 쓸 수 있으면 쓰고, 아니면 ‹ › 로 달을 옮겨 날을 누른다 */
  async pickDate(scope, input, ymd, where) {
    await input.click();
    await sleep(300);
    if (await input.isEditable().catch(() => false)) {
      await input.fill(ymd);
      await input.press("Enter").catch(() => {});
      await sleep(300);
      const v = await input.inputValue().catch(() => "");
      if (v.replace(/\D/g, "").includes(ymd.replace(/\D/g, ""))) return;
    }
    // 글자(「2026년 12월」 머리글 · 요일 「토」)로 찾은 달력을 먼저 쓰고, 안 보일 때만 클래스 이름으로 찾는다
    const byText = this.calendar();
    const cal = (await until(() => byText.isVisible(), 3000)) ? byText : this.page.locator("[class*=calendar], [class*=Calendar], [class*=picker], [class*=Picker]").last();
    await this.clickCalendarDay(ymd, where, { ahead: 24, cal }); // 홀딩은 회원이 앞날 시작일을 고른다(12/31)
  }

  /**
   * 옵션 변경 창 — role=dialog 가 아니다(12/15 · 12/17 시험). 「변경 완료」 · 「결제담당자」 · 「정가」가 다 든 가장 안쪽 칸.
   * (예전엔 「이용일」도 조건이라 일반상품(글러브 · 붕대) 옵션 창은 못 잡고 화면 전체를 썼다)
   */
  optionBox() {
    return this.page.locator("div:visible")
      .filter({ hasText: "변경 완료" })
      .filter({ hasText: "결제담당자" })
      .filter({ hasText: "정가" })
      .last();
  }

  /**
   * 장바구니에서 그 상품 줄의 「옵션 변경」 — 상품 이름으로 찾는다(12/17: 장바구니 순서가 담은 순서와 다를 수 있다 —
   * 멤버십은 하나만 담기고 새로 담으면 바뀌며 맨 뒤로 간다). 같은 상품이 여러 줄이면 nth 번째. 못 찾으면 예전처럼 순서(idx).
   */
  async openOptionFor(idx, line, nth, where) {
    const pick = await this.page.evaluate(({ product, nth: k }) => {
      const norm = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
      const btns = [...document.querySelectorAll("button")].filter((b) => b.offsetParent && norm(b.innerText) === "옵션 변경");
      const hits = [];
      btns.forEach((b, i) => {
        let el = b.parentElement;
        for (let d = 0; d < 8 && el; d += 1, el = el.parentElement) {
          const inside = [...el.querySelectorAll("button")].filter((x) => norm(x.innerText) === "옵션 변경").length;
          if (inside > 1) break; // 줄 하나를 넘어섰다
          const lines = String(el.innerText ?? "").split("\n").map(norm);
          if (lines.includes(norm(product))) { hits.push(i); return; }
        }
      });
      return { total: btns.length, hits, use: hits.length > k ? hits[k] : null };
    }, { product: line.product, nth });
    const all = this.page.getByRole("button", { name: "옵션 변경", exact: true });
    const at = pick.use ?? idx;
    if (pick.use == null) this.log(`옵션 변경: 「${line.product}」 줄을 이름으로 못 찾아 순서(${idx + 1}번째)로 엶`);
    await this.press(all.nth(at), "옵션 변경", where);
    const box = this.optionBox();
    const shown = (ms) => box.waitFor({ state: "visible", timeout: ms }).then(() => true, () => false);
    if (!(await shown(8000))) {
      // 12/30 자체 점검: 노트북이 바쁠 때 5초 안에 안 떠 막혔다 → 누른 것이 묻혔으면 한 번 더(창이 이미 떠 있으면 단추가 가려져 안 눌린다)
      this.log("옵션 변경 창이 늦음 — 한 번 더 누름");
      await all.nth(at).click({ timeout: 3000 }).catch(() => {});
      if (!(await shown(12000))) throw new BrojError(where, "옵션 변경 창이 안 열림");
    }
    await sleep(300);
    let head = "";
    const mine = async () => { head = await box.innerText(); return head.replace(/\s+/g, " ").includes(String(line.product).replace(/\s+/g, " ")); };
    if (!(await until(mine, 3000))) throw new BrojError(where, `다른 상품의 옵션 창이 열림(${String(head).split("\n").slice(0, 3).join(" ").slice(0, 40)})`);
    return box;
  }

  /** 열린 달력(「오늘」 단추)이 있으면 닫는다 — 옵션 창 제목(상품 이름)을 눌러서(Escape 는 옵션 창까지 닫을 수 있어 쓰지 않는다) */
  async closeCalendar(box, line) {
    const today = this.page.locator('button:visible:text-is("오늘")');
    if (!(await today.count())) return;
    await box.getByText(line.product, { exact: true }).first().click().catch(() => {});
    await sleep(300);
  }

  /**
   * 개월 수(custom 줄 — 1개월 상품 × N): 수량 칸에 N(12/17 화면: input[aria-label=수량] · +/− 단추는 글이 없는 그림 단추).
   * 수량을 바꾸면 이용일 끝 · 정가가 저절로 N배 — 정가가 계획(price)과 같은지 본다.
   */
  async setQty(box, n, line, where) {
    const q = box.locator('input[aria-label="수량"]').first();
    if (!(await q.count())) throw new BrojError(where, "수량 칸이 없음");
    await q.click();
    await q.fill(String(n));
    await q.press("Tab");
    let v = null;
    if (!(await until(async () => { v = Number(String(await q.inputValue()).replace(/\D/g, "")); return v === n; }, 5000))) throw new BrojError(where, `수량이 ${n} 로 안 바뀜(${v})`);
    const priceIn = box.locator('input[aria-label="정가"]').first();
    if (Number(line.price) > 0 && (await priceIn.count())) {
      let p = null;
      if (!(await until(async () => { p = wonNumber(await priceIn.inputValue()); return p === Number(line.price); }, 5000))) throw new BrojError(where, `수량 ${n} 뒤 정가 ${p} ≠ ${line.price}`);
    }
  }

  /**
   * 이용일 — 시작 · 끝 칸(placeholder YYYY-MM-DD)에 직접 쳐서 넣고, 창 머리글 「이용일 X ~ Y」(브로제이가 실제로 받은 값)로 확인.
   * 12/17 화면: 칸에 치고 Enter 하면 머리글이 바뀌고 끝은 상품 기간만큼 저절로 바뀐다 · 끝 칸도 직접 칠 수 있다(수험생 3+1개월처럼
   * 앱 끝이 상품 기간과 다를 때). 달력의 ‹ › 는 글 없는 그림 단추라 쳐 넣는 쪽이 달 넘기기보다 확실하다.
   */
  async setPeriod(box, line, start, end, where) {
    const ins = box.locator('input[placeholder="YYYY-MM-DD"]');
    if ((await ins.count()) < 2) throw new BrojError(where, "이용일 칸이 없음");
    // 12/18 11:28 노트북 실패(locator.click 15초): 회원이 쓰는 락커가 있으면 브로제이가 옵션 창에 그 번호(「개인락카 1번」)를
    //   자동으로 붙이고 이용일을 그 락커 끝 다음 날부터로 잡은 채 시작일 칸을 잠근다(disabled). 「해제」를 누르면 번호가 빠지고
    //   이용일이 오늘부터로 돌아오며 칸이 풀린다(12/18 실제 화면 확인). 시작일을 바꿔야 할 때만 해제 — 번호는 데스크가 정한다.
    const curStart = periodFrom(await box.innerText())?.start ?? null;
    if (curStart !== start && (await ins.nth(0).isDisabled().catch(() => false))) await this.releaseAutoLocker(box, ins, where);
    let p = periodFrom(await box.innerText());
    const typeDate = async (inp, ymd, side) => {
      await inp.click();
      await inp.fill(ymd);
      await inp.press("Enter");
      await sleep(400);
      await this.closeCalendar(box, line);
      await until(async () => { p = periodFrom(await box.innerText()); return p?.[side] === ymd; }, 5000); // 머리글이 바뀔 때까지
    };
    if (!p || p.start !== start) await typeDate(ins.nth(0), start, "start");
    if (!p || p.start !== start) throw new BrojError(where, `시작이 ${start} 로 안 바뀜(${p?.start ?? "?"})`);
    if (end && p.end !== end) {
      await typeDate(ins.nth(1), end, "end");
      if (!p || p.end !== end) throw new BrojError(where, `끝나는 날이 ${end} 로 안 바뀜(${p?.end ?? "?"})`);
    }
    return p;
  }

  /** 옵션 창에 저절로 붙은 락커 번호 「해제」 — 시작일 칸이 풀렸는지까지 본다(누른 뒤에도 잠겨 있으면 멈춘다) */
  async releaseAutoLocker(box, ins, where) {
    const rel = box.getByRole("button", { name: "해제", exact: true });
    if (!(await rel.count())) throw new BrojError(where, "이용일 시작 칸이 잠겨 있는데 락커 「해제」 단추가 없음");
    await this.press(rel.first(), "해제", where);
    await sleep(500);
    if (!(await until(async () => !(await ins.nth(0).isDisabled()), 5000))) throw new BrojError(where, "락커 「해제」 뒤에도 이용일 시작 칸이 잠겨 있음");
    this.lockerReleased = true;
    this.log("옵션 창: 회원이 쓰던 락커 번호가 저절로 붙어 「해제」함(번호는 데스크가 정함)");
  }

  /**
   * 장바구니 한 줄의 옵션 — 개월 수 · 이용일 · 할인 · 변경 완료. nth = 같은 상품이 앞에 몇 줄 있었나.
   * 락커 줄: 락커 번호 · 비밀번호는 비워 둔다(데스크가 정함).
   */
  async setOptions(idx, line, nth = 0) {
    // 바꿀 것이 없는 줄(글러브 · 붕대처럼 기간 · 할인 · 정가 변경이 없는 것)은 창을 열지 않는다(12/30 — 줄마다 2~3초 · 여는 창이 줄면 막힐 곳도 준다).
    //   담긴 상품 · 줄 수 · 합계 금액은 바로 뒤 checkCart 가 본다
    if (!line.custom && !line.start && !line.set_price && !(Number(line.discount) > 0)) return;
    const where = `옵션 변경(${line.product})`;
    let box = await this.openOptionFor(idx, line, nth, where);
    if (line.custom && Number(line.app_months) > 1) await this.setQty(box, Number(line.app_months), line, where);
    if (line.start) {
      await this.setPeriod(box, line, String(line.start).slice(0, 10), line.end ? String(line.end).slice(0, 10) : null, where);
    }
    // 12/20 PT(예약권): 브로제이 정가(10회 690,000 · 20회 990,000)와 앱 가격이 달라 이 주문만 정가를 앱 가격으로 바꾼다.
    // 정가를 바꾸면 할인이 초기화될 수 있어(브로제이 안내 「상품할인 금액도 초기화」) 정가 변경을 먼저 마치고, 할인은 창을 다시 열어 넣는다.
    if (line.set_price && (await this.setListPrice(box, Number(line.price), where))) {
      await this.press(this.button(box, "변경 완료"), "변경 완료", where);
      await sleep(500);
      await this.confirmPriceChange(Number(line.price), where);
      if (!(await this.gone(this.optionBox()))) throw new BrojError(where, "정가 변경 뒤에도 옵션 창이 열려 있음");
      if (!(Number(line.discount) > 0)) return;
      box = await this.openOptionFor(idx, line, nth, where);
    }
    const scope = box;
    if (Number(line.discount) > 0) {
      // 할인 칸은 input 이 아니라 「금액을 입력해 주세요」 단추(placeholder 「금액을 입력해 주세요」인 input 은 정가 칸 — 12/15 시험)
      await scope.getByRole("button", { name: "금액을 입력해 주세요", exact: true }).or(scope.getByText("금액을 입력해 주세요", { exact: true })).last().click();
      await sleep(600);
      const padDlg = this.page.getByRole("dialog").last();
      const padBox = this.page.locator("div").filter({ hasText: "할인 적용" }).filter({ hasText: "최종 결제금액" }).filter({ hasText: "적용하기" }).last();
      await padBox.waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
      const pad = (await padDlg.count()) ? padDlg : padBox;
      for (const k of keypadKeys(line.discount)) {
        // 12/30: 단추를 먼저 찾는다 — 글로 찾으면 방금 친 「2」가 보이는 표시 칸을 누를 수 있다(할인 22,000)
        const key = pad.getByRole("button", { name: k, exact: true });
        await ((await key.count()) ? key : pad.getByText(k, { exact: true })).last().click();
        await sleep(120);
      }
      let finalAmt = null;
      if (!(await until(async () => { finalAmt = amountAfter(await pad.innerText(), "최종 결제금액"); return finalAmt === Number(line.amount); }, 4000))) throw new BrojError(where, `최종 결제금액 ${finalAmt} ≠ ${line.amount}`);
      await this.press(this.button(pad, "적용하기"), "적용하기", where);
      await sleep(400);
    }
    // 락커 줄: 락커 선택은 하지 않는다(비밀번호 · 번호 비움 — 데스크가 정함)
    await this.press(this.button(scope, "변경 완료"), "변경 완료", where);
    if (!(await this.gone(this.optionBox()))) throw new BrojError(where, "「변경 완료」 뒤에도 옵션 창이 열려 있음");
    await sleep(200);
  }

  /** 창이 닫힐 때까지(최대 ms) — 닫혔으면 true */
  async gone(box, ms = 8000) {
    return Boolean(await until(async () => !(await box.isVisible()), ms));
  }

  /**
   * 옵션 창 정가 칸(input placeholder 「금액을 입력해 주세요」 — 할인은 같은 글의 단추)을 price 로. 이미 같으면 그대로(false).
   * 12/20 크롬으로 확인: 칸을 골라 숫자를 치면 「1,000,000」으로 바뀌고, 「변경 완료」를 누르면 「상품의 정가가 변경되었습니다」 창이 한 번 더 뜬다.
   */
  async setListPrice(box, price, where) {
    if (!(price > 0)) throw new BrojError(where, `바꿀 정가가 이상함: ${price}`);
    const input = box.locator('input[placeholder="금액을 입력해 주세요"]').first();
    if (!(await input.count())) throw new BrojError(where, "정가 칸이 없음");
    const digits = async () => Number(String(await input.inputValue().catch(() => "")).replace(/\D/g, "")) || 0;
    const before = await digits();
    if (before === price) return false;
    await input.click();
    await input.selectText().catch(() => {});
    await input.pressSequentially(String(price), { delay: 30 });
    if (!(await until(async () => (await digits()) === price, 4000))) throw new BrojError(where, `정가 칸이 ${await digits()} — ${price} 로 안 바뀜`);
    this.log(`옵션 창: 정가 ${before.toLocaleString("ko-KR")} → ${price.toLocaleString("ko-KR")}(이 주문만 · 상품 가격은 그대로)`);
    return true;
  }

  /** 「상품의 정가가 변경되었습니다」 창 — 변경 정가가 맞는지 보고 그 창의 「변경 완료」 */
  async confirmPriceChange(price, where) {
    const p = this.page;
    const dlg = p
      .locator("div")
      .filter({ has: p.getByText("상품의 정가가 변경되었습니다", { exact: true }) })
      .filter({ has: p.getByRole("button", { name: "변경 완료", exact: true }) })
      .last();
    await dlg.waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
    if (!(await dlg.isVisible().catch(() => false))) throw new BrojError(where, "정가를 바꿨는데 「상품의 정가가 변경되었습니다」 창이 안 뜸");
    let shown = null;
    if (!(await until(async () => { shown = amountAfter(await dlg.innerText(), "변경 정가"); return shown === price; }, 3000))) throw new BrojError(where, `정가 변경 창의 변경 정가 ${shown} ≠ ${price}`);
    await this.press(dlg.getByRole("button", { name: "변경 완료", exact: true }).last(), "변경 완료", where);
    if (!(await this.gone(dlg))) throw new BrojError(where, "정가 변경 창이 안 닫힘");
    await sleep(300);
  }

  async cartText() {
    return this.page.locator("aside, section, div").filter({ hasText: "장바구니" }).filter({ hasText: "결제하기" }).last().innerText();
  }

  async clearCart() {
    // 판매 창의 장바구니에서만 — 다른 화면(락커 · 대여권 목록 등)에 같은 글이 있어도 누르지 않게(12/30)
    if (!(await this.page.getByText("장바구니", { exact: false }).filter({ visible: true }).first().isVisible().catch(() => false))) return;
    const b = this.button(this.page, "전체삭제");
    if (await b.count()) {
      this.dialogSeen = null;
      await b.click().catch(() => {});
      await sleep(400);
    }
  }

  async closeSale() {
    // 결제 창에서 막혔으면 「뒤로가기」로 장바구니 화면부터(12/17: 결제 창에는 「전체삭제」가 없어 판매 창이 그대로 남았다)
    const back = this.page.locator(':text-is("뒤로가기"):visible').first();
    if (await back.count()) {
      await back.click().catch(() => {});
      await sleep(700);
    }
    await this.clearCart();
    await this.page.keyboard.press("Escape").catch(() => {});
    await sleep(300);
  }

  /** 고객 목록을 새로 연다 — 건마다 깨끗한 화면에서 시작(12/17: 앞 건이 막힌 뒤 남은 판매 창이 다음 홀딩까지 막았다) */
  async resetPage() {
    const after = await this.openPage("/customer/customer", "고객 목록").catch(() => this.tap.mark());
    // 첫 목록이 온 뒤에 검색해야 글이 지워지지 않는다(12/30 — 1.5초 고정 대기 대신 올 때까지 · 최대 8초)
    await this.searchBox().waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
    await this.tap.wait("customers", { after, timeout: 5000 });
    await sleep(150);
  }

  /** 장바구니가 계획과 같은가 — 상품 이름 · 금액 · 결제하기 금액 */
  async checkCart(job) {
    let t = "";
    let wrong = "장바구니를 못 읽음";
    await until(async () => { t = await this.cartText(); wrong = cartProblem(t, job); return !wrong; }, 6000); // 옵션을 바꾼 뒤 금액이 늦게 바뀌는 날이 있다
    if (wrong) throw new BrojError("장바구니 확인", wrong);
    return t;
  }

  /** 결제 창의 펼침 목록 — 이름표(결제채널 · 카드사 · 할부개월) 다음 칸을 눌러 열고 value 를 누른다. 이미 그 값이면 그대로 */
  async pickFromList(scope, label, value, where) {
    const tag = scope.getByText(label, { exact: true }).first();
    if (!(await until(() => tag.count(), 5000))) throw new BrojError(where, `결제 창에 ${label} 칸이 없음`);
    // 결제채널 이름표 바로 뒤에는 「단일 · 다중」 단추가 있다 — 건너뛴다(12/15 시험)
    const opener = tag.locator("xpath=following::*[normalize-space(text())!='' and normalize-space(text())!='단일' and normalize-space(text())!='다중'][1]");
    const now = ((await opener.first().innerText().catch(() => "")) || "").trim();
    if (now === value) return;
    await opener.first().click();
    await sleep(400);
    const opt = this.page.getByText(value, { exact: true }).last();
    if (!(await until(() => opt.isVisible(), 5000))) throw new BrojError(where, `${label} 목록에 ${value} 가 없음`);
    await opt.click();
    let after = "";
    if (!(await until(async () => { after = (await opener.first().innerText()).trim(); return after === value; }, 4000))) throw new BrojError(where, `${label} 이 ${value} 로 안 바뀜(${after})`);
  }

  /** 지금 열린 달력 — 「2026년 12월」 머리글과 요일 「토」가 함께 든 가장 안쪽 칸(12/17 결제일 달력 화면으로 확인) */
  calendar() {
    return this.page.locator("div:visible")
      .filter({ hasText: /\d{4}\s*년\s*\d{1,2}\s*월/ })
      .filter({ has: this.page.getByText("토", { exact: true }) })
      .last();
  }

  /** 열린 달력의 머리글 → [해, 달] · 못 읽으면 null */
  async calendarMonth(cal) {
    const t = await cal.innerText().catch(() => "");
    const m = /(\d{4})\s*년\s*(\d{1,2})\s*월/.exec(t) ?? /(\d{4})\s*[.\-/]\s*(\d{1,2})/.exec(t);
    return m ? [Number(m[1]), Number(m[2])] : null;
  }

  /**
   * 달력을 넘길 만한 단추들(왼쪽부터) → [{ n, after, side, hint, off, look }] — 화면마다 모양이 달라 이름이 아니라 보이는 자리로 찾는다.
   * after = 「오늘」 바로 뒤 몇 번째(결제일 달력: 1 = ‹, 2 = › · 12/30 화면) · side = 머리글의 왼쪽(-1) · 오른쪽(1) · hint = 이름이나 그림 이름이 말하는 쪽.
   * 12/31 자체 점검: 홀딩 창 달력에서 「오늘」 뒤 둘째 단추를 15초 기다리다 막혔다 → 머리글과 같은 줄에 맨 위로 보이는 그림 단추도 본다.
   */
  async turners(cal) {
    return cal.evaluate((root) => {
      const text = (e) => String(e.textContent ?? "").replace(/\s+/g, "");
      const icon = (e) => /^[‹›<>«»〈〉←→]?$/.test(text(e));
      const mid = (e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; };
      const month = /\d{4}(년\d{1,2}월|[.\-/]\d{1,2})/;
      const title = [...root.querySelectorAll("*")].filter((e) => month.test(text(e)) && mid(e).w > 0).pop() ?? root;
      // 머리글 칸이 단추까지 감싸는 모양도 있다 → 자리는 글자가 있는 데로 잰다
      const words = document.createRange();
      words.selectNodeContents([...title.childNodes].find((c) => /\d{4}/.test(c.textContent)) ?? title);
      const head = words.getBoundingClientRect();
      const area = root.getBoundingClientRect();
      const press = 'button, [role="button"], a';
      const all = [...document.querySelectorAll(press)];
      const today = [...root.querySelectorAll(press)].find((e) => text(e) === "오늘");
      const after = today ? all.slice(all.indexOf(today) + 1, all.indexOf(today) + 3) : [];
      const found = new Set(after.filter((e) => icon(e) && mid(e).w > 0));
      // 넘기는 단추가 달력 칸 바깥에 있는 모양도 있다 → 감싼 칸까지. 달력 뒤에 깔린 것 · 옆 칸 것은 빼려고 맨 위에 보이는지와 자리를 본다
      let box = root;
      for (let i = 0; i < 4 && box.parentElement && box.parentElement !== document.body; i += 1) box = box.parentElement;
      for (const e of box.querySelectorAll(`${press}, svg, i, img, span, div`)) {
        const m = mid(e);
        if (m.w < 6 || m.h < 6 || m.w > 64 || m.h > 64) continue;
        if (Math.abs(m.y - (head.top + head.height / 2)) > head.height / 2 + 10 || m.x < area.left - 48 || m.x > area.right + 48) continue;
        const hit = e.closest(press) ?? (getComputedStyle(e).cursor === "pointer" ? e : null);
        if (!hit || hit.contains(title) || !icon(hit)) continue;
        const top = document.elementFromPoint(m.x, m.y);
        if (top && (hit.contains(top) || top.contains(hit))) found.add(hit);
      }
      document.querySelectorAll("[data-r153-turn]").forEach((e) => e.removeAttribute("data-r153-turn"));
      return [...found].filter((e) => ![...found].some((o) => o !== e && o.contains(e))).sort((p, q) => mid(p).x - mid(q).x).map((e, n) => {
        e.setAttribute("data-r153-turn", String(n));
        const name = [e.getAttribute("aria-label"), e.getAttribute("title"), text(e)].filter(Boolean).join(" ");
        const word = `${name} ${e.getAttribute("class") ?? ""} ${e.querySelector("svg")?.getAttribute("class") ?? ""}`;
        return {
          n, after: after.indexOf(e) + 1, side: mid(e).x < head.left ? -1 : mid(e).x > head.right ? 1 : 0,
          hint: /다음|next|(chevron|arrow)-?right|[›>»〉→]/i.test(word) ? 1 : /이전|prev|(chevron|arrow)-?left|[‹<«〈←]/i.test(word) ? -1 : 0,
          off: e.disabled === true || e.getAttribute("aria-disabled") === "true",
          look: `${e.tagName.toLowerCase()}${name ? `「${name.slice(0, 12)}」` : ""}`,
        };
      });
    }).catch(() => []);
  }

  /**
   * 열린 달력을 그달까지 넘긴다 → 마지막에 보인 [해, 달](못 읽으면 null). 누를 때마다 몇 달 움직였는지 머리글로 재서 맞는 단추만 계속 쓴다 —
   * 잘못 눌러도 달력만 움직일 뿐 저장되는 것은 없다. 무엇을 눌러 봤는지는 turnNote 에(로그 · 점검용 · 회원 정보 없음).
   */
  async turnTo(cal, y, mo) {
    const goal = y * 12 + mo;
    const read = async () => { const h = await this.calendarMonth(cal); return h ? h[0] * 12 + h[1] : null; };
    const moved = new Map(); // 단추 자리 → 한 번에 가는 달 수
    let list = [];
    let now = await read();
    for (let i = 0, stuck = 0; i < 60 && stuck < 3 && now !== null && now !== goal; i += 1) {
      const gap = goal - now;
      list = await this.turners(cal);
      const on = list.filter((t) => !t.off);
      const step = (t) => moved.get(`${t.n}/${list.length}`);
      const known = on.filter((t) => step(t) * gap > 0 && Math.abs(step(t)) <= Math.abs(gap)).sort((p, q) => Math.abs(step(q)) - Math.abs(step(p)))[0];
      const pick = known ?? turnOrder(on.filter((t) => step(t) === undefined), Math.sign(gap))[0];
      if (!pick) break;
      const was = now;
      const ok = await this.page.locator(`[data-r153-turn="${pick.n}"]`).click({ timeout: 3000 }).then(() => true, () => false);
      if (ok) await until(async () => { now = await read(); return now !== was; }, 3000);
      if (now === was && known) { stuck += 1; continue; } // 되던 단추가 한 번 안 먹은 것 — 노트북이 바쁜 날
      moved.set(`${pick.n}/${list.length}`, now === null ? 0 : now - was);
    }
    this.turnNote = `단추 ${list.length}개 ${list.map((t) => `${t.look}${t.after ? `(오늘 뒤 ${t.after})` : ""}${t.off ? "(꺼짐)" : ""}=${moved.get(`${t.n}/${list.length}`) ?? "?"}`).join(" ")}`;
    if (now !== goal) this.log(`달력을 ${y}년 ${mo}월로 못 넘김 —`, this.turnNote);
    return now === null ? null : [Math.floor((now - 1) / 12), ((now - 1) % 12) + 1];
  }

  /**
   * 열린 달력에서 그날 누르기. 지난 쪽은 바로 앞 달까지만 넘긴다(12/30: 말일 밤 결제를 1일에 넣을 때) ·
   * 앞날 쪽은 부르는 쪽이 허락한 달 수(ahead)까지 — 그보다 멀면 데스크로(err.desk).
   * 앞뒤 달 날짜도 같이 보여서(앞 달 29 · 30 / 다음 달 1 · 2) 14일까지는 첫째 칸, 15일부터는 마지막 칸이 이번 달이다.
   */
  async clickCalendarDay(ymd, where, { ahead = 0, cal = this.calendar() } = {}) {
    const [y, mo, d] = ymd.split("-").map(Number);
    const desk = (msg) => Object.assign(new BrojError(where, msg), { desk: true });
    this.turnNote = null;
    try {
      await cal.waitFor({ state: "visible", timeout: 10000 });
    } catch {
      throw new BrojError(where, "달력이 안 열림");
    }
    let head = await this.calendarMonth(cal);
    const far = head ? (y - head[0]) * 12 + (mo - head[1]) : null; // 보이는 달에서 몇 달 뒤인가(앞 달이면 음수)
    if (far && far >= -1 && far <= ahead) head = await this.turnTo(cal, y, mo);
    if (!head || head[0] !== y || head[1] !== mo) throw desk(`달력이 ${head ? `${head[0]}년 ${head[1]}월` : "?"}이라 ${ymd} 는 데스크에서`);
    const cells = cal.getByText(String(d), { exact: true });
    if (!(await cells.count())) throw new BrojError(where, `달력에 ${d}일이 없음`);
    const cell = d <= 14 ? cells.first() : cells.last();
    const off = await cell.evaluate((e) => {
      const b = e.closest('button, [role="button"], [role="gridcell"], td') ?? e;
      return b.disabled === true || b.getAttribute("aria-disabled") === "true" || getComputedStyle(e).pointerEvents === "none";
    }).catch(() => false);
    if (off) throw desk(`브로제이 달력에서 ${ymd} 이 꺼져 있어 고를 수 없음`);
    await cell.click();
    await sleep(700);
  }

  /**
   * 결제창 결제일 — 「현재 시간」 옆 「변경」 → 달력에서 그날.
   * 12/17: 결제일은 입력칸이 아니라 달력이 뜬다. 예전 코드는 입력칸을 찾다가 화면 맨 위 고객 검색칸을 잡아 15초 멈췄다.
   */
  async setPayDay(ymd, where) {
    const label = this.page.locator(':text-is("결제일"):visible').last();
    await label.waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
    if (!(await label.count())) throw new BrojError(where, "결제창에 결제일 칸이 없음");
    await this.press(this.button(this.page, "변경"), "변경", where);
    await sleep(600);
    await this.clickCalendarDay(ymd, where);
    const now = await this.payDayShown(ymd, 5000);
    if (!now.ok) throw new BrojError(where, `결제일이 ${ymd} 로 안 바뀜(${now.text.slice(0, 40)})`);
  }

  /**
   * 결제 창에 보이는 결제일이 ymd 인가 → { ok, text }.
   * 날짜를 누른 뒤: 「현재 시간」 글이 사라지고 결제일 · 결제채널 칸에 그날(「2026-12-16」)이 보인다.
   * 12/17 시험: 날짜를 고르면 「변경」 단추가 ↻(되돌리기)로 바뀐다 — 「변경」 글로 칸을 찾으면 안 된다.
   */
  async payDayShown(ymd, ms = 1500) {
    const [y, mo, d] = ymd.split("-").map(Number);
    const box = this.page.locator(':text-is("결제일"):visible').last().locator("xpath=ancestor::*[contains(normalize-space(.), '결제채널')][1]");
    // 날짜는 입력칸 값(value)이라 화면 글(innerText)에 안 나온다(12/17 시험) — 칸 값까지 같이 본다
    const ymd8 = `${y}${String(mo).padStart(2, "0")}${String(d).padStart(2, "0")}`;
    let text = "";
    const ok = await until(async () => {
      const vals = await box.locator("input").evaluateAll((els) => els.map((e) => e.value || "")).catch(() => []);
      text = `${((await box.innerText().catch(() => "")) || "").replace(/\s+/g, " ")} ${vals.join(" ")}`;
      if (await this.page.locator(':text-is("현재 시간"):visible').count()) return false;
      return text.replace(/\D/g, "").includes(ymd8) || new RegExp(`${mo}\\s*[월./-]\\s*0?${d}(?!\\d)`).test(text);
    }, ms);
    return { ok, text };
  }

  /** 결제 창 「단말기 연동결제」 스위치가 켜져 있나 — true · false · null(못 읽음) */
  async terminalOn() {
    return this.page.evaluate(() => {
      const tag = [...document.querySelectorAll("*")].filter((e) => e.children.length === 0 && /^단말기\s*연동\s*결제$/.test((e.textContent || "").trim()) && e.getBoundingClientRect().width > 0).pop();
      for (let el = tag?.parentElement, i = 0; el && i < 4; el = el.parentElement, i += 1) {
        const sw = el.querySelector('input[type="checkbox"], [role="switch"], [aria-checked], [data-state="checked"], [data-state="unchecked"]');
        if (!sw) continue;
        if (typeof sw.checked === "boolean") return sw.checked;
        const v = sw.getAttribute("aria-checked") ?? sw.getAttribute("data-state");
        return v === "true" || v === "checked" ? true : v === "false" || v === "unchecked" ? false : null;
      }
      return null;
    }).catch(() => null);
  }

  /**
   * 결제 창 — dryRun 이면 창만 열어 화면을 남기고 닫는다(결제하지 않음).
   * onPress = 결제 단추를 누르기 바로 앞에 부르는 일(노트북 기록) — false 면 누르지 않는다.
   * 12/30: 누른 다음에 막히면 오류에 pressed = true 를 단다 — 「안 됐다」가 아니라 「모른다」이므로 부르는 쪽이 매출을 확인한다(두 번 넣지 않게).
   */
  async pay(job, { dryRun = false, onPress = null } = {}) {
    const where = "결제";
    // 단추 글은 「₩162,000 결제하기」 — 금액이 앞에 붙는다(12/15 시험)
    await this.press(this.page.getByRole("button", { name: /결제하기$/ }).or(this.page.getByText(/결제하기$/)).last(), "결제하기", where);
    await this.page.getByText("총 결제금액", { exact: false }).filter({ visible: true }).first().waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
    await sleep(400);
    const dlg = this.page.getByRole("dialog").last();
    const scope = (await dlg.count()) ? dlg : this.page;
    // 결제일: 오늘 결제는 「현재 시간」 그대로(payDay 없음) · 이번 달 지난 날만 달력에서 고른다(12/17 · plan.payDayFor)
    if (job.payDay) await this.setPayDay(job.payDay, where);
    await scope.getByText("단일", { exact: true }).first().click().catch(() => {});
    // 결제채널 · 카드사는 select 가 아니라 누르면 펼쳐지는 목록(12/15 시험) — 이름표 다음의 지금 값을 눌러 열고 이름을 누른다
    await this.pickFromList(scope, "결제채널", job.method, where);
    if (job.method === "카드") {
      await this.pickFromList(scope, "할부개월", "일시불", where).catch(() => {});
      // 카드사: 브로제이 목록 13곳(plan.BROJ_CARD_LIST) 안이면 고른다. 목록 밖 · 빈 코드면 「선택」 그대로 두고 기록에 「카드사 확인」
      // (12/17: 「직접입력」은 카드사 이름을 새로 만드는 창이 떠서 프로그램은 쓰지 않는다)
      if (job.card) await this.pickFromList(scope, "카드사", job.card, where);
      else if (Array.isArray(job.checks)) job.checks.push(`카드사 확인(앱 코드 ${job.cardCode || "없음"} — 브로제이 목록에 없어 비워 둠)`);
      // 승인번호 칸은 카드 칸(위) · 현금영수증 칸(아래, 꺼져 있음) 두 개 — 켜져 있는 첫 칸
      const appr = scope.locator('input[placeholder="승인번호 입력"]:enabled').first();
      await appr.fill(String(job.appr ?? ""));
      if ((await appr.inputValue()) !== String(job.appr ?? "")) throw new BrojError(where, "승인번호 칸이 안 채워짐");
    } else if (job.method === "계좌이체") {
      const payer = scope.getByPlaceholder(/입금자/).or(scope.getByLabel(/입금자/)).first();
      if (await payer.count()) await payer.fill("생활건강체육진흥회");
    }
    const memo = scope.getByPlaceholder("메모를 입력해 주세요").or(scope.getByPlaceholder(/메모/)).first();
    await memo.fill(job.memo);
    if ((await memo.inputValue()) !== job.memo) throw new BrojError(where, "메모 칸이 안 채워짐");
    // 누르기 직전 확인 — 점검(dryRun)도 여기까지 똑같이 본다(12/30: 단추가 없어지거나 단말기가 켜져 있어도 점검은 통과했다)
    if (dryRun) await this.shot(`결제창-${job.kind}`);
    const total = amountAfter(await (scope === this.page ? this.bodyText() : scope.innerText()), "총 결제금액");
    if (total !== Number(job.total)) throw new BrojError(where, `총 결제금액 ${total} ≠ ${job.total}`);
    // 결제채널 · 카드사를 바꾸는 사이 결제일이 「현재 시간」으로 돌아가지 않았나
    if (job.payDay) {
      const day = await this.payDayShown(job.payDay);
      if (!day.ok) throw new BrojError(where, `결제일 ${job.payDay} 이 그대로가 아님(${day.text.slice(0, 40)})`);
    }
    // 단말기 스위치 — 「꺼짐」이라고 읽힐 때만 누른다(켜져 있으면 실제 단말기로 결제된다 · 지금까지 83번 모두 「꺼짐」으로 읽혔다)
    const terminal = await this.terminalOn();
    if (dryRun) this.log("단말기 연동결제:", { true: "켜짐", false: "꺼짐", null: "못 읽음" }[String(terminal)]);
    if (terminal !== false) throw Object.assign(new BrojError(where, terminal ? "「단말기 연동결제」가 켜져 있어 멈춤(실제 단말기로 결제됨)" : "「단말기 연동결제」 스위치를 못 읽어 멈춤"), { desk: terminal === true });
    const go = this.button(scope, "계약서 미작성");
    await go.waitFor({ state: "visible" });
    // 가려지거나 꺼진 단추면 여기서 막힌다(누르지 않음) — 안 눌렀는데 「눌렀다」로 적혀 데스크로 넘어가지 않게
    if (!(await until(() => go.isEnabled(), 5000))) throw new BrojError(where, "「계약서 미작성」 단추가 꺼져 있음");
    await go.hover();
    if (dryRun) {
      await this.page.keyboard.press("Escape").catch(() => {});
      return { dry: true };
    }
    if (onPress && (await onPress()) === false) throw new BrojError(where, "결제 직전 기록을 노트북에 못 남겨 멈춤");
    try {
      await this.press(go, "계약서 미작성", where);
      await this.page.getByText("결제가 완료되었습니다", { exact: false }).first().waitFor({ state: "visible", timeout: 30000 });
    } catch (e) {
      throw Object.assign(e, { pressed: true });
    }
    // 여기서부터는 결제가 끝난 것 — 「확인」을 못 눌러도 실패가 아니다(다음 화면은 새로 연다)
    await this.press(this.button(this.page, "확인"), "확인", where).catch((e) => this.log("완료 창 「확인」을 못 누름(결제는 끝남):", String(e.message).slice(0, 80)));
    return { paid: true };
  }

  // ── 홀딩(문서 82 5-5 · 12/15 시험 화면) ─────────────────────────

  /** 고객 줄에 마우스 → 「열기」 → 고객 창. 창 왼쪽에 번호 뒤 4자리가 보이는지 */
  async openCustomer(found, phone) {
    const where = "고객 창 열기";
    const after = this.tap.mark();
    this.custAt = { mark: after, key: found?.cust?.key ?? null }; // 홀딩 내역은 고객 창이 열릴 때 이미 온다(12/30 실제 화면) — holdRows 가 여기부터 본다
    const open = this.page.getByText("열기", { exact: true }).first();
    for (let i = 0; i < 5; i += 1) { // 마우스를 올려야 「열기」가 뜬다 — 줄이 다시 그려지면 한 번 더 올린다
      await found.row.hover();
      if (await open.waitFor({ state: "visible", timeout: 1500 }).then(() => true, () => false)) break;
    }
    if (!(await open.isVisible().catch(() => false))) throw new BrojError(where, "줄의 「열기」가 안 보임");
    await open.click();
    await this.page.getByText(/^홀딩.연장.양도$/).first().waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
    await sleep(500);
    if (!(await this.bodyText()).includes(last4(phone))) throw new BrojError(where, "고객 창 번호가 안 맞음");
    // 12/30: 뒤에 깔린 목록에도 번호가 있어 위 확인만으로는 모자라다 → 브로제이가 부른 고객 열쇠도 같은지
    const asked = this.tap.all("member", { after }).pop()?.key ?? null;
    if (found.cust?.key && asked && asked !== found.cust.key) throw new BrojError(where, "다른 고객 창이 열림");
  }

  /**
   * 고객 창 「홀딩·연장·양도」 → 홀딩 내역(데이터 — tap.holdingsFrom).
   * 12/30: 데이터를 못 받으면 표 글로 넘어가던 것을 뺐다 — 글로는 날짜 겹침도 누구 것인지도 볼 수 없어, 데스크가 하루 다르게 먼저 넣은
   *   홀딩 위에 또 저장할 수 있었다. 못 받으면 멈춘다(같은 회차에 한 번 더 · 그래도 안 되면 다음 회차). 여러 쪽으로 오면 모두 합친다.
   */
  async holdRows() {
    const { mark: after = this.tap.mark(), key = null } = this.custAt ?? {};
    await this.page.getByText(/^홀딩.연장.양도$/).first().click();
    const mine = (x) => (!key || x.key === key) && rowsOf(x) != null;
    await this.tap.wait("holdings", { after, test: mine, timeout: 12000 });
    await sleep(300);
    const got = this.tap.all("holdings", { after, test: mine });
    if (!got.length) throw new BrojError("홀딩", "홀딩 내역을 못 받아 두 번 넣지 않게 멈춤");
    return holdingsFrom(got.flatMap((x) => rowsOf(x)));
  }

  /**
   * 홀딩 표 줄 글들(머리줄 · 빈 표 글 빼고) — 저장한 뒤 데이터를 못 받을 때만(holdSaved).
   * 12/30: 표가 아직 안 뜬 것을 「홀딩 없음」으로 읽으면 두 번 넣는다 → 줄이나 「검색 결과가 없습니다」가 보일 때까지 기다리고, 둘 다 안 보이면 멈춘다
   */
  async holdRowTexts() {
    await sleep(1200);
    let rows = [];
    const ready = await until(async () => {
      rows = await this.page.locator("[role=row]").evaluateAll((els) => els.map((e) => e.innerText));
      rows = rows.filter((t) => !/홀딩 상품/.test(t) && /\d{4}-\d{2}-\d{2}/.test(t) && !/검색 결과가 없습니다/.test(t));
      return rows.length > 0 || this.page.getByText("검색 결과가 없습니다", { exact: false }).filter({ visible: true }).first().isVisible();
    }, 8000);
    if (!ready) throw new BrojError("홀딩", "홀딩 내역이 안 떠 두 번 넣지 않게 멈춤");
    return rows;
  }

  /** 저장한 홀딩이 내역에 보이나 — 저장하면 브로제이가 내역을 다시 부른다. 안 부르면 표 글로 본다 */
  async holdSaved(h, after) {
    const hit = (x) => holdConflict(holdingsFrom(rowsOf(x) ?? []), h) === "same";
    if (await this.tap.wait("holdings", { after, test: hit, timeout: 8000 })) return true;
    return holdAlreadyIn(await this.holdRowTexts(), h.start, h.days);
  }

  /**
   * 홀딩 넣기 — 열린 고객 창에서. h = broj_entry_pending holds 한 줄.
   * dryRun 이면 2단계 사유까지 채우고 마지막 「홀딩하기」만 누르지 않고 닫는다.
   * 돌려줌: { items, mem }  · 막히면 BrojError(desk 면 err.desk = true)
   */
  async hold(h, { dryRun = false, passes = 0 } = {}) {
    const where = "홀딩";
    const desk = (msg) => Object.assign(new BrojError(where, msg), { desk: true });
    const same = holdConflict(await this.holdRows(), h);
    if (same === "same") return { already: true };
    // 12/30: 데스크가 시작일을 하루 다르게 먼저 넣었으면 같은 줄로 안 보여 한 번 더 넣었다 → 날짜가 겹치면 넣지 않고 데스크로
    if (same?.overlap) throw desk(`${same.overlap} 홀딩과 날짜가 겹침 — 이미 넣은 것인지 데스크에서 확인`);
    this.allowHold = true;
    try {
      await this.press(this.page.getByRole("button", { name: "홀딩하기", exact: true }).first(), "홀딩하기", where);
      // 1단계 — 시작(오늘이 기본) · 일간 · 끝 확인
      const startIn = this.page.getByPlaceholder("시작일").last();
      const endIn = this.page.getByPlaceholder("만료일").last();
      if (!(await until(() => endIn.isVisible(), 10000))) throw new BrojError(where, "홀딩 창이 안 열림");
      await sleep(500);
      await until(async () => /\d{4}-\d{2}-\d{2}/.test(await startIn.inputValue()), 3000); // 오늘 날짜가 채워질 때까지
      if ((await startIn.inputValue()) !== h.start) {
        await this.pickDate(this.page, startIn, h.start, where);
        // 날을 눌러도 달력이 열린 채면 아래 「일간」 칸을 가린다 → 창 제목을 눌러 닫는다
        if (!(await until(async () => !(await this.calendar().isVisible()), 1500))) await this.page.getByText("홀딩 기간 설정").last().click({ timeout: 3000 }).catch(() => {});
      }
      const daysIn = endIn.locator("xpath=following::input[1]");
      await daysIn.click();
      await daysIn.fill(String(h.days));
      await daysIn.press("Tab");
      await sleep(500);
      let endNow = "";
      if (!(await until(async () => { endNow = await endIn.inputValue(); return endNow === h.end; }, 5000))) throw new BrojError(where, `끝 날짜 ${endNow} ≠ ${h.end}`);
      // 홀딩 제한 무시 켜기
      const tog = endIn.locator("xpath=following::input[@type='checkbox'][1]");
      if (!(await tog.isChecked().catch(() => false))) await tog.check({ force: true });
      const modal = this.page.locator("div").filter({ hasText: "홀딩 기간 설정" }).filter({ hasText: "홀딩 상품 선택" }).filter({ has: this.page.getByRole("button", { name: "다음", exact: true }) }).last();
      // 새 끝 날짜 미리보기가 다 뜰 때까지(최대 8초). 12/30: 0.8초만 보고 읽어, 늦은 날은 「새 끝 null」로 데스크에 넘겼다
      let t1 = "";
      let prods = [];
      let see = { wait: true, why: null };
      for (const end = Date.now() + 8000; see.wait && Date.now() < end;) {
        await sleep(400);
        t1 = await modal.innerText({ timeout: 3000 }).catch(() => "");
        prods = parseHoldProducts(t1);
        see = holdPreview(prods, h.days, passes);
      }
      await sleep(300); // 경고 글(「조정됩니다」)은 미리보기보다 조금 늦게 뜰 수 있다
      t1 = await modal.innerText({ timeout: 3000 }).catch(() => t1);
      if (/홀딩 가능한 상품이 없|조정됩니다/.test(t1)) throw desk(t1.match(/[^\n]*(홀딩 가능한 상품이 없|조정됩니다)[^\n]*/)?.[0] ?? "홀딩 창 경고");
      if (!t1) throw new BrojError(where, "홀딩 창 글을 못 읽음");
      if (see.wait && !see.why) throw new BrojError(where, "수강권 새 끝 날짜가 안 뜸");
      if (see.wait || see.desk) throw desk(see.desk ?? see.why);
      const { mem, items, ends } = see;
      await this.press(this.page.getByRole("button", { name: "다음", exact: true }).last(), "다음", where);
      // 2단계 — 사유 · 담당자 그대로
      const reason = this.page.getByPlaceholder("사유를 입력해 주세요.").last();
      if (!(await until(() => reason.isVisible(), 8000))) throw new BrojError(where, "사유 칸이 안 보임");
      await reason.fill(String(h.memo ?? "").slice(0, 2000));
      if (dryRun) {
        await this.shot("홀딩-사유");
        return { items, mem, ends, prods, dry: true };
      }
      const mark = this.tap.mark();
      try {
        await this.press(this.page.getByRole("button", { name: "홀딩하기", exact: true }).last(), "홀딩하기", where);
        if (!(await this.holdSaved(h, mark))) throw new BrojError(where, "홀딩 표에 새 줄이 안 보임");
      } catch (e) {
        throw Object.assign(e, { maybeDone: true, items, mem, ends }); // 누른 뒤 — 부르는 쪽이 수강권 끝 날짜로 확인한다
      }
      return { items, mem, ends };
    } catch (e) {
      await this.shot("홀딩-막힘"); // 창을 닫기 전에 — 닫은 뒤 사진에는 무엇에 막혔는지 안 보인다(12/31)
      throw e;
    } finally {
      this.allowHold = false;
      // 창이 남아 있으면 닫기(저장 안 된 창)
      for (let i = 0; i < 2; i += 1) {
        if (await this.page.getByText("홀딩 기간 설정").or(this.page.getByPlaceholder("사유를 입력해 주세요.")).first().isVisible().catch(() => false)) {
          await this.page.keyboard.press("Escape").catch(() => {});
          await sleep(400);
        }
      }
    }
  }

  // ── 양도(12/17 · 문서 82 「양도 자동 입력」) ───────────────────────────
  // 12/17 실제 화면(대표님 확인으로 황○○ → 딸 회원 첫 건을 손으로 넣으며 본 것 + 10:20 저장 없이 DOM 조사): 고객 창 「홀딩·연장·양도」 → 「양도」 →
  //   「양도하기」 4단계 창(dialog 아님 · 640px 칸 · Escape 로 닫힘 · 머리 오른쪽 X 는 글 없는 div+svg)
  //   ① 기본 설정 — 양도인(꺼진 칸) · 양수인 「이름 또는 전화번호로 검색」 · 양도일자(오늘) · 담당자.
  //      찾은 사람은 창 밖(body 바로 아래 떠 있는 칸)의 <button>「이름 (성) 010-…」 → 누르면 검색칸이 이름 글로 바뀐다.
  //   ② 양도 설정 — 칸 제목 「멤버십」 · 「이용권」 · 「대여권」 · 「락커」. 카드마다 <input type=checkbox> · 켜면 카드가 펼쳐져
  //      「양도 일수」(숫자 칸 = 남은 일수) · 「N일 양도 가능」. 하나도 안 켜면 「다음」이 꺼져 있다.
  //   ③ 양수 설정 — 받는 분 카드(성별 / - / 010-…) · 받는 분 수강권 뒤에 이어 붙인 「양도예정」 시작(쳐 넣는 칸) · 끝(꺼진 칸).
  //   ④ 사유 및 결제 — 사유 textarea · 「양도인 결제」 「양수인 결제」(둘 다 submit 단추 — 누르지 않는다) · 현금/카드 동그라미 ·
  //      양도 비용(숫자 칸 0) → 「양도하기」(마지막) · 「계약서 작성 후 양도」(누르지 않음).
  //   저장하면 양도 표(No 양도인 양수인 멤버십 … 사유 담당자 처리일시)에 줄 하나 — 멤버십 칸 「상품 / 양도 일수:N」 · 처리일시 「YYYY-MM-DD (요일) hh:mm:ss」.
  //   한글 이름을 자동 입력으로 치면 양수인 검색이 깨어나지 않는다 → 전화번호 숫자로 찾는다.

  /** 열린 고객 창 「홀딩·연장·양도」 → 「양도」 표 줄들(「양도 일수」가 든 줄만) */
  async transferRows() {
    await this.page.getByText(/^홀딩.연장.양도$/).filter({ visible: true }).first().click();
    await sleep(900);
    await this.page.getByText("양도", { exact: true }).filter({ visible: true }).first().click();
    await sleep(1100);
    const rows = await this.page.locator("[role=row]:visible").evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, " ")));
    return rows.filter((t) => /양도 일수/.test(t));
  }

  /**
   * 양도 창(4단계) — 단계 글 「기본 설정」과 「다음」 · 「양도하기」 단추를 함께 담은 가장 안쪽 칸.
   * 12/17 노트북 전 조사: 「기본 설정」 · 「사유 및 결제」 글만으로 찾으면 단계 머리줄만 잡혀 칸 · 단추를 못 찾았다.
   */
  transferModal() {
    return this.page.locator("div:visible")
      .filter({ has: this.page.getByText("기본 설정", { exact: true }) })
      .filter({ has: this.page.getByRole("button", { name: /^(다음|양도하기)$/ }) })
      .last();
  }

  /** 양도 창 닫기(저장 안 함) — Escape(12/17 확인: 창이 닫히고 표는 그대로). 두 번 해도 남으면 페이지를 새로 연다(저장 안 된 창은 사라진다) */
  async closeTransferModal() {
    for (let i = 0; i < 3; i += 1) {
      if (!(await this.transferModal().isVisible().catch(() => false))) return;
      if (i < 2) await this.page.keyboard.press("Escape").catch(() => {});
      else await this.openPage("/customer/customer", "양도 창 닫기").catch(() => {});
      await sleep(700);
    }
  }

  /**
   * 양도 넣기 — 열린 고객 창(양도하는 회원)에서. t = broj_entry_pending transfers 한 줄 · toName = 브로제이 양수인 이름.
   * dryRun 이면 ④ 사유까지 채우고 마지막 「양도하기」만 누르지 않고 창을 닫는다.
   * 돌려줌: { items: [{ product, days, newStart, newEnd }], already?, dry? } · 막히면 BrojError(데스크 몫이면 err.desk = true)
   */
  async transfer(t, { toName = null, dryRun = false } = {}) {
    const where = "양도";
    const desk = (msg) => Object.assign(new BrojError(where, msg), { desk: true });
    const toPhone = String(t?.to?.phone ?? "").replace(/\D/g, "");
    const toDash = phoneDashed(toPhone) ?? toPhone;
    const today = kstDay();
    if (toPhone.length < 10) throw desk("받는 분 번호가 없음");
    const before = await this.transferRows();
    if (transferAlreadyIn(before, toName, today)) return { already: true };
    this.allowTransfer = true;
    try {
      await this.press(this.page.getByRole("button", { name: "양도하기", exact: true }).first(), "양도하기", where);
      await sleep(1300);
      // ① 기본 설정 — 양수인(번호로) · 양도일자 오늘(기본)
      const m1 = this.transferModal();
      const search = m1.getByPlaceholder("이름 또는 전화번호로 검색");
      if (!(await search.isVisible().catch(() => false))) throw new BrojError(where, "양도 창이 안 열림");
      await search.click();
      await search.pressSequentially(toPhone, { delay: 40 });
      // 찾은 사람 단추는 창 밖(body 바로 아래)에 뜬다 — 번호(010-…)가 든 단추
      const opts = this.page.getByRole("button", { name: new RegExp(toDash.replace(/-/g, "\\-")) }).filter({ visible: true });
      let n = 0;
      for (let i = 0; i < 3 && n === 0; i += 1) {
        await sleep(1200);
        n = await opts.count();
      }
      if (n === 0) throw desk("받는 분이 브로제이 양수인 검색에 안 나옴(브로제이에 고객 등록 뒤 데스크에서)");
      if (n > 1) throw desk(`받는 분 번호로 ${n}명이 나옴`);
      await opts.first().click();
      await sleep(900);
      if (await m1.getByPlaceholder("이름 또는 전화번호로 검색").isVisible().catch(() => false)) throw new BrojError(where, "① 양수인이 안 골라짐");
      const t1 = (await m1.innerText()).replace(/\s+/g, " ");
      if (toName && !t1.includes(toName)) throw new BrojError(where, "① 양수인 칸 이름이 브로제이 고객 이름과 다름");
      const days1 = await m1.locator("input").evaluateAll((els) => els.map((e) => e.value));
      if (!days1.includes(today)) throw desk(`① 양도일자가 오늘(${today})이 아님`);
      await this.press(m1.getByRole("button", { name: "다음", exact: true }), "다음", where);
      await sleep(1300);
      // ② 양도 설정 — 멤버십(수강권) 전부 · 남은 일수 그대로(이용권 · 대여권 · 락커는 넘기지 않는다)
      const items = await this.tickTransferMemberships(where, desk);
      await this.press(this.transferModal().getByRole("button", { name: "다음", exact: true }), "다음", where);
      await sleep(1300);
      // ③ 양수 설정 — 받는 분 카드 번호 · 이어 붙인 기간
      const m3 = this.transferModal();
      const t3 = await m3.innerText();
      if (!/양수 상세 내역/.test(t3)) throw new BrojError(where, "③ 양수 설정 화면이 아님");
      if (!t3.includes(toDash)) throw new BrojError(where, "③ 받는 분 카드 번호가 안 맞음");
      const periods = (t3.match(/양도예정/g) ?? []).length;
      if (periods !== items.length) throw new BrojError(where, `③ 양도예정 ${periods}개 · 고른 수강권 ${items.length}개`);
      const dates3 = await m3.locator("input").evaluateAll((els) => els.map((e) => e.value).filter((v) => /^\d{4}-\d{2}-\d{2}$/.test(v)));
      // 양도예정 칸의 시작 · 끝(줄마다 두 칸) — 고른 순서대로 붙인다
      for (let i = 0; i < items.length; i += 1) {
        items[i].newStart = dates3[i * 2] ?? null;
        items[i].newEnd = dates3[i * 2 + 1] ?? null;
      }
      await this.press(m3.getByRole("button", { name: "다음", exact: true }), "다음", where);
      await sleep(1300);
      // ④ 사유 및 결제 — 사유 · 양도 비용 0원(수수료는 데스크에서 따로) · 결제 단추(양도인/양수인 결제)는 누르지 않는다
      const m4 = this.transferModal();
      const reason = m4.getByPlaceholder("사유를 입력해 주세요.");
      if (!(await reason.isVisible().catch(() => false))) throw new BrojError(where, "④ 사유 칸이 안 보임");
      await reason.fill(String(t.memo ?? "").slice(0, 1000));
      const t4 = (await m4.innerText()).replace(/\s+/g, " ");
      const sum4 = [...t4.matchAll(/(\d+)\s*일\s*양도(?!\s*가능)/g)].map((x) => Number(x[1]));
      if (sum4.length !== items.length || sum4.some((d, i) => d !== items[i].days)) {
        throw new BrojError(where, `④ 양도 내역 일수 ${sum4.join("+") || "없음"} · 고른 일수 ${items.map((i) => i.days).join("+")}`);
      }
      const cost = await m4.locator('input[inputmode="numeric"]').evaluateAll((els) => els.map((e) => e.value));
      if (cost.length !== 1 || !/^0?$/.test(String(cost[0]).replace(/[,\s원₩]/g, ""))) throw desk(`④ 양도 비용이 0이 아님(${cost.join(",")})`);
      if (dryRun) {
        await this.shot("양도-사유");
        await this.closeTransferModal();
        return { items, dry: true };
      }
      // 여기서부터는 누른 뒤 — 무엇이 막혀도 「안 됐다」가 아니라 「모른다」(maybeDone). 예전엔 창이 2초 안에 안 닫히면 「실패」로 적어 또 넘길 수 있었다(12/31)
      try {
        await this.press(m4.getByRole("button", { name: "양도하기", exact: true }), "양도하기", where);
        if (!(await until(async () => !(await this.transferModal().isVisible().catch(() => false)), 10000))) throw new BrojError(where, "「양도하기」 뒤에도 창이 남아 있음");
        // 저장 확인 — 양도 표에 오늘 그 양수인 줄(표가 늦게 새로 그려지면 탭을 다시 눌러 본다)
        let ok = false;
        for (let i = 0; i < 2 && !ok; i += 1) {
          const rows = i === 0
            ? (await this.page.locator("[role=row]:visible").evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, " ")))).filter((x) => /양도 일수/.test(x))
            : await this.transferRows();
          ok = transferAlreadyIn(rows, toName, today);
          if (!ok) await sleep(1500);
        }
        if (!ok) throw new BrojError(where, "양도 표에 새 줄이 안 보임");
      } catch (e) {
        throw Object.assign(e, { maybeDone: true });
      }
      return { items };
    } finally {
      this.allowTransfer = false;
      await this.closeTransferModal().catch(() => {});
    }
  }

  /**
   * ② 「멤버십」 칸의 체크를 모두 켠다 — 고른 것마다 { product, days }(「양도 일수」 칸 = 「N일 양도 가능」 N 이어야).
   * 카드 = 「멤버십」 칸 아래에서 체크 칸 하나만 담은 가장 큰 칸. 「이용권」 · 「대여권」 · 「락커」 칸의 체크는 건드리지 않는다.
   */
  async tickTransferMemberships(where, desk) {
    const m = this.transferModal();
    const t2 = await m.innerText();
    const sec = t2.split(/\n\s*이용권\s*\n/)[0];
    if (/양도 가능한 멤버십이 없습니다/.test(sec)) throw desk("양도할 수강권이 없음");
    // 멤버십 칸의 체크 칸 · 카드에 번호 표시(data-broj-tr · data-broj-trc) — 누를 때마다 다시 그려질 수 있어 매번 다시 단다
    const tag = () => m.evaluate((root) => {
      const out = [];
      for (const b of root.querySelectorAll('input[type="checkbox"]')) {
        // 가장 가까운 칸 제목(멤버십 · 이용권 · 대여권 · 락커) — 「멤버십」 칸 것만. 칸 넷을 다 담은 바깥 칸도 「멤버십」으로 시작하니 가장 가까운 것으로 본다
        let secEl = b.parentElement;
        while (secEl && secEl !== root && !/^\s*(멤버십|이용권|대여권|락커)\s*\n/.test(secEl.innerText)) secEl = secEl.parentElement;
        if (!secEl || secEl === root || !/^\s*멤버십\s*\n/.test(secEl.innerText)) continue;
        let card = b;
        while (card.parentElement && card.parentElement !== secEl && card.parentElement.querySelectorAll('input[type="checkbox"]').length === 1) card = card.parentElement;
        const k = out.length;
        b.setAttribute("data-broj-tr", String(k));
        card.setAttribute("data-broj-trc", String(k));
        out.push(card.innerText.replace(/\s+/g, " ").trim());
      }
      return out;
    });
    const first = await tag();
    if (!first.length) throw new BrojError(where, "② 멤버십 카드를 못 찾음");
    const items = [];
    for (let k = 0; k < first.length; k += 1) {
      const box = m.locator(`input[data-broj-tr="${k}"]`);
      if (!(await box.isChecked().catch(() => false))) await box.click({ force: true });
      await sleep(700);
      await tag();
      if (!(await m.locator(`input[data-broj-tr="${k}"]`).isChecked().catch(() => false))) throw new BrojError(where, `② ${k + 1}번째 수강권 체크가 안 켜짐`);
      const card = m.locator(`[data-broj-trc="${k}"]`);
      const tx = (await card.innerText()).replace(/\s+/g, " ");
      const can = Number((/(\d+)\s*일\s*양도\s*가능/.exec(tx) ?? [])[1] ?? NaN);
      const val = Number(await card.locator('input:not([type="checkbox"])').first().inputValue().catch(() => NaN));
      if (!(can > 0) || val !== can) throw new BrojError(where, `② 양도 일수 ${val} ≠ 양도 가능 ${can}`);
      items.push({ product: (/^(.*?)\s+\d{4}-\d{2}-\d{2}/.exec(tx)?.[1] ?? "").trim(), days: can });
    }
    return items;
  }

  /**
   * 화면에 보이는 「고객명, 연락처 …」 검색칸 — 숨은 칸은 건너뛴다.
   * 12/15 15:02 진흥회 2명 failed: /sales/history 의 첫 칸(「고객명, 연락처, 상품명 입력」)이 숨은 칸이라 fill 이 15초 멈춤 → 보이는 칸만 쓴다.
   */
  async visibleSearch(where, timeout = 8000) {
    const box = this.page.locator('input[placeholder*="고객명, 연락처"]:visible').first();
    try {
      await box.waitFor({ state: "visible", timeout });
    } catch {
      throw new BrojError(where, "보이는 검색칸이 없음(「고객명, 연락처」 칸이 숨어 있음)");
    }
    return box;
  }

  /**
   * 이번 달 매출내역에서 그 번호의 주문들 → [{ memo, paid, at, status }].
   * 12/30: 화면에 글이 안 보이면 「없음」으로 보던 것을 — 브로제이가 그 번호로 답한 데이터를 받았을 때만 믿는다.
   *   못 받으면 오류(「없음」으로 넘겨짚고 두 번 넣지 않게).
   */
  async ordersOf(phone, { back = 0, need = back, where = "매출내역 확인" } = {}) {
    const want = digits(phone);
    this.monthsSeen = 0; // 몇 달 앞까지 봤나(점검이 본다)
    const opened = await this.openPage("/sales/history", where);
    const box = await this.visibleSearch(where, 15000);
    await this.tap.wait("orders", { after: opened, timeout: 8000 }); // 첫 목록이 온 뒤에 검색
    /** act 뒤에 나간 요청 가운데 그 번호(와 그 달)로 찾은 답의 주문들 — 못 받으면 null */
    const ask = async (act, month = null) => {
      const after = this.tap.mark();
      await act();
      // 물은 기간이 「2026-11-01」 모양일 때만 달을 견준다 — 모양이 바뀌면 화면의 기간 칸(isMonthBefore)만 믿는다(12/31)
      const asked = (x) => /^\d{4}-\d{2}/.exec(String(x.query?.start_date ?? ""))?.[0] ?? null;
      const ours = (x) => digits(x.keyword) === want && (!month || !asked(x) || asked(x) === month);
      const rows = rowsOf(await this.tap.wait("orders", { after, test: ours, timeout: 12000 }));
      return rows ? ordersFrom(rows).filter((o) => !o.phone || o.phone === want) : null;
    };
    let out = null;
    for (let i = 0; i < 2 && !out; i += 1) out = await ask(async () => { await box.fill(""); await box.fill(want); await box.press("Enter"); });
    if (!out) throw new BrojError(where, "매출내역이 안 열려 두 번 넣지 않게 멈춤");
    // 이 화면은 이번 달만 보인다 → 필요하면 기간 칸 바로 옆 「‹」로 한 달씩 앞으로(12/30: 1월 1일이 되면 12월 31일에 넣은 것이 안 보여 또 넣을 수 있었다)
    const range = this.page.locator('input[placeholder="YYYY-MM-DD"]:visible').first();
    for (let m = 1; m <= back; m += 1) {
      const was = await range.inputValue().catch(() => "");
      // 화면이 이번 달을 한 번 더 물은 답을 지난달 것으로 받지 않게 — 물은 기간(start_date=2026-11-01)까지 맞는 답만(12/30)
      const month = /^\d{4}-\d{2}/.test(was) ? addMonths(`${was.slice(0, 7)}-01`, -1).slice(0, 7) : null;
      const more = await ask(() => range.locator("xpath=following::button[1]").click(), month).catch((e) => { if (m > need) return null; throw e; });
      const now = await range.inputValue().catch(() => "");
      if (!more || !isMonthBefore(was, now)) {
        if (m > need) { this.log(`매출내역 ${m}달 앞은 못 봄 — 본 데까지로 판단`); break; } // 꼭 봐야 하는 달은 이미 봤다
        throw new BrojError(where, `지난달 매출내역을 못 봐 두 번 넣지 않게 멈춤(${was.slice(0, 7) || "?"} → ${now.slice(0, 7) || "?"})`);
      }
      out.push(...more);
      this.monthsSeen = m;
    }
    return out;
  }

  // ── 락커 · 운동복 기간 읽기(12/30 · 보기만) ───────────────────────────
  /**
   * 목록 화면(락커 · 대여권)을 끝까지 읽는다. 화면이 100줄씩 받아 오므로 표를 아래로 내려 다음 쪽을 부르게 한다.
   * 브로제이가 말한 전체 수(…/count)만큼 다 받아야 돌려준다 — 덜 받으면 오류(반만 읽고 날짜를 고치지 않게).
   */
  async readList(path, kind, countKind) {
    const where = `목록 읽기(${path})`;
    const after = await this.openPage(path, where);
    const first = await this.tap.wait(kind, { after, timeout: 20000 });
    if (!rowsOf(first)) throw new BrojError(where, first ? `답이 이상함(${first.status})` : "목록이 안 열림");
    const total = countOf(await this.tap.wait(countKind, { after, test: (x) => countOf(x) != null, timeout: 10000 }));
    if (total == null) throw new BrojError(where, "전체 수를 못 읽음");
    const all = () => {
      const m = new Map();
      for (const x of this.tap.all(kind, { after })) for (const r of rowsOf(x) ?? []) m.set(String(r.locker_in_use_key ?? r.key), r);
      return m;
    };
    let seen = all().size;
    for (let still = 0; seen < total && still < 12;) {
      await this.page.locator(".ag-body-viewport").first().evaluate((el) => { el.scrollTop = 0; el.scrollTop = el.scrollHeight; }).catch(() => {});
      await sleep(500);
      const now = all().size;
      still = now > seen ? 0 : still + 1;
      seen = now;
    }
    if (seen < total) throw new BrojError(where, `${seen}/${total}줄만 읽음`);
    return [...all().values()];
  }

  // ── 환불 장부 기록(지시문 6) — 실제 카드 취소는 하지 않는다 ─────────────
  /**
   * 매출내역 주문 창 열기 — 이번 달 「주문내역」에서 번호로 찾고, needle(승인번호 등)이 든 주문 줄 하나에 마우스를 올려
   * 떠 있는 「열기」를 누른다. 창은 dialog 가 아니다.
   * 12/17 노트북 시험에서 「열기」가 안 뜬다고 멈춤 → 실제 화면: 「열기」는 마우스를 올린 줄의 No. 칸 위에 뜨는
   * <button><div/><span>열기</span></button> 이라 글자가 단추 바로 안에 없어 button:text-is 로는 안 잡혔다 → 단추 이름(role)으로 찾는다.
   * 돌려줌: { win, grid } 또는 { desk }
   */
  async openOrderWindow(phone, needle, where) {
    await this.openPage("/sales/history", where);
    await sleep(1500);
    await this.page.getByText("주문내역", { exact: true }).first().click();
    await sleep(800);
    const box = await this.visibleSearch(where);
    await box.fill(String(phone));
    await box.press("Enter");
    await sleep(1800);
    const rows = this.page.locator(".ag-center-cols-container [role=row]:visible").filter({ hasText: needle });
    const n = await rows.count();
    if (n !== 1) return { desk: `브로제이 주문을 하나로 못 찾음(${n}건 · ${needle})` };
    const ri = await rows.first().getAttribute("row-index");
    const openName = { name: "열기", exact: true };
    // 마우스를 올린 그 줄(가운데 · 왼쪽 고정 칸 어느 쪽이든 같은 row-index) 안의 「열기」를 먼저 — 없으면 화면에 하나뿐인 「열기」
    const inRow = this.page.locator(`[role=row][row-index="${ri}"]`).getByRole("button", openName).filter({ visible: true }).first();
    const anywhere = this.page.getByRole("button", openName).filter({ visible: true });
    let open = null;
    for (const target of [rows.first(), this.page.locator(`.ag-pinned-left-cols-container [role=row][row-index="${ri}"]`).first()]) {
      if (!(await target.count())) continue;
      await target.hover().catch(() => {});
      if (await inRow.waitFor({ state: "visible", timeout: 2500 }).then(() => true, () => false)) { open = inRow; break; }
      if ((await anywhere.count()) === 1) { open = anywhere.first(); break; }
    }
    if (!open) return { desk: "주문 줄의 「열기」가 안 뜸" };
    await open.click();
    await sleep(1500);
    const win = this.page.locator("div:visible").filter({ hasText: "결제 요약" }).filter({ hasText: "상품목록" }).filter({ hasText: "거래내역" }).last();
    try {
      await win.waitFor({ state: "visible", timeout: 6000 });
    } catch {
      return { desk: "주문 창이 안 열림" };
    }
    // 거래내역 표 = 「선택」 칸이 동그라미(radio)인 표. 그 아래 「상품 결제내역」 표에도 「선택」 칸(네모 체크)이 있어
    // col-id=select 만으로는 두 표가 잡힌다(12/17 실제 화면) → 동그라미로 가른다
    const grid = win.locator(".ag-root-wrapper").filter({ has: this.page.locator('[col-id="select"] [data-selection-control="radio"]') });
    const gn = await grid.count();
    if (gn !== 1) return { desk: `거래내역 표를 하나로 못 찾음(${gn}개)` };
    return { win, grid: grid.first() };
  }

  /**
   * 환불 장부 기록(지시문 6) — 실제 카드 취소는 하지 않는다.
   * probe 면 판매 거래 줄을 고르고 「환불」 단추가 있는 것까지만 보고 닫는다(환불 단추는 누르지 않음 · 12/17 --probe-refund).
   */
  async recordRefund(r, { probe = false } = {}) {
    const where = "환불 기록";
    const saleDay = String(r.detail?.sale_day ?? r.sale_day ?? r.paid_at ?? "").slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(saleDay) && !isThisMonthKst(saleDay)) {
      return { desk: `${saleDay.slice(0, 7)} 결제 — 매출내역 이번 달 화면 밖(달 넘기기는 아직 안 함)` };
    }
    const needle = r.appr_num ? `승인번호 ${r.appr_num}` : r.needle ?? "마이복서153 앱 결제";
    const o = await this.openOrderWindow(r.phone, needle, where);
    if (o.desk) return o;
    const { win, grid } = o;
    const deals = grid.locator(".ag-center-cols-container [role=row]");
    const texts = await deals.evaluateAll((els) => els.map((e) => ({ i: e.getAttribute("row-index"), t: e.innerText.replace(/\s+/g, " ") })));
    if (texts.some((x) => / 환불 /.test(` ${x.t} `))) return { done: "이미 환불 기록 있음" };
    const amt = Number(r.amount).toLocaleString("ko-KR");
    const sales = texts.filter((x) => / 판매 /.test(` ${x.t} `) && x.t.includes(amt));
    if (sales.length !== 1) return { desk: `판매 거래 줄을 하나로 못 찾음(${sales.length}줄)` };
    const pay = (/PAY-\d+/.exec(sales[0].t) ?? [])[0];
    if (!pay) return { desk: "판매 거래 줄의 거래번호(PAY-…)를 못 읽음" };
    // 「선택」은 체크칸이 아니라 왼쪽 고정 칸의 동그라미(div[data-selection-control=radio]) — 12/17 화면.
    // 브로제이는 고른 줄에 ag-row-selected 를 붙이지 않는다(첫 거래가 처음부터 골라져 있어도 class 그대로) →
    // 고르면 아래에 뜨는 「[거래번호 : PAY-…]」 + 「상품 결제내역」 칸이 그 거래로 바뀌는 것으로 확인한다
    const pick = grid.locator(`.ag-pinned-left-cols-container [role=row][row-index="${sales[0].i}"] [col-id="select"] [data-selection-control]`).first();
    if (!(await pick.count())) return { desk: "거래 줄 「선택」 칸을 못 찾음" };
    await pick.click({ force: true });
    await sleep(700);
    const refundName = { name: "환불", exact: true };
    // 「상품 결제내역」 칸 = 그 거래번호 글과 「환불」 단추를 함께 담은 가장 안쪽 칸.
    // 12/17 02:17 노트북 시험: 이 칸은 div 가 아니라 <section>(주문 창 바로 아래) — 태그를 가리지 않고 찾는다
    const box = win.locator("*").filter({ hasText: new RegExp(`거래번호\\s*[:：]\\s*${pay}`) }).filter({ has: this.page.getByRole("button", refundName) }).last();
    if (!(await box.count())) return { desk: `고른 거래(${pay})의 「상품 결제내역」 칸이 안 보임` };
    // 상품이 모두 체크(전액 환불)인지 — 머리 칸의 브로제이 전체 선택 체크(숨은 ag 기본 체크 칸 말고)
    const heads = await box.locator('.ag-header [col-id="select"] input[type=checkbox]:not(.ag-checkbox-input)').evaluateAll((els) => els.map((e) => e.checked));
    if (!heads.length || !heads.every(Boolean)) return { desk: "상품 결제내역 상품이 모두 체크돼 있지 않음(부분 환불은 데스크)" };
    const refundBtns = box.getByRole("button", refundName).filter({ visible: true });
    const rn = await refundBtns.count();
    if (rn !== 1) return { desk: `「환불」 단추를 하나로 못 찾음(${rn}개)` };
    const refundBtn = refundBtns.first();
    if (!(await refundBtn.isEnabled())) return { desk: "「환불」 단추가 꺼져 있음" };
    if (probe) return { probe: `판매 거래 ${pay}(${amt}원) 고름 · 상품 모두 체크 · 「환불」 단추 있음 — 누르지 않음` };
    this.allowRefund = true;
    try {
      await this.press(refundBtn, "환불", where);
      await sleep(1000);
      // 확인: 환불 창은 아직 아무도 못 봤다(12/17) — 「환불」 · 「금액」이 든 맨 위 창으로 보고, 조금이라도 다르면 데스크로
      const rf = this.page.locator("div:visible").filter({ hasText: "환불" }).filter({ hasText: /금액/ }).last();
      const txt = await rf.innerText();
      if (/승인\s*취소|PG|단말기/.test(txt)) {
        const real = rf.getByLabel(/승인\s*취소|PG|단말기/);
        if ((await real.count()) && (await real.first().isChecked().catch(() => false))) {
          await real.first().uncheck().catch(() => {});
          if (await real.first().isChecked().catch(() => true)) {
            await this.page.keyboard.press("Escape").catch(() => {});
            return { desk: "실제 카드 취소를 끌 수 없음" };
          }
        }
      }
      // 환불 금액을 못 읽거나 다르면 저장하지 않는다(창 모양이 처음 보는 것이라 읽을 수 있을 때만)
      const amtNow = amountAfter(txt, "환불 금액") ?? amountAfter(txt, "환불금액");
      if (amtNow !== Number(r.amount)) {
        return { desk: amtNow == null ? "환불 창에서 환불 금액을 못 읽음" : `환불 금액 ${amtNow} ≠ ${r.amount}` };
      }
      const memo = rf.getByPlaceholder(/메모/).or(rf.locator("textarea")).first();
      if (await memo.count()) await memo.fill(`앱 결제 취소(마이복서153) · 승인번호 ${r.appr_num ?? "-"} · 클로드 없이 자동 기록`);
      await this.press(rf.getByRole("button", { name: /^환불(하기| 확인)?$/ }).last(), "환불", where); // 확인: 환불 확인 단추 글
      await sleep(1500);
      // 주문 창 거래내역에 환불 줄이 생겼는지
      const after = await deals.evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, " ")));
      if (!after.some((t) => / 환불 /.test(` ${t} `))) return { failed: "거래내역에 환불 줄이 안 보임" };
      return { done: `환불 ${Number(r.amount).toLocaleString("ko-KR")}원 기록` };
    } finally {
      this.allowRefund = false;
    }
  }

  // ── 출입문 사진 ────────────────────────────────────────────────────
  async openSidePanel(found, phone) {
    const after = this.tap.mark();
    await this.clickRow(found);
    await this.button(this.page, "상품구매").waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
    await sleep(500);
    if (!(await this.bodyText()).includes(last4(phone))) throw new BrojError("옆 창", "번호 뒤 4자리가 안 보임");
    // 12/30: 뒤 목록에도 번호가 있어 위 확인은 늘 참 → 브로제이가 부른 고객 열쇠가 찾은 고객과 같아야 한다(다른 회원 사진을 바꾸지 않게)
    const key = found?.cust?.key ?? null;
    const asked = (await this.tap.wait("member", { after, timeout: 4000 })) ? this.tap.all("member", { after }).pop().key : null;
    if (key && asked !== key) throw new BrojError("옆 창", asked ? "다른 고객 창이 열림" : "고객 창을 확인 못 함");
  }

  async uploadPhoto(found, phone, file) {
    await this.openSidePanel(found, phone);
    const input = this.page.locator("input[type=file][accept*=image]").first();
    if (!(await input.count())) throw new BrojError("사진", "파일 칸을 못 찾음");
    // 올리기 요청의 답도 듣는다 — 같은 주소에 덮어쓰면 아래의 사진 주소가 안 바뀔 수 있다(12/30)
    let sent = null;
    const hear = (res) => {
      if (!/^(POST|PUT|PATCH)$/.test(res.request().method())) return;
      const u = new URL(res.url());
      if (/(^|\.)brojserver\.broj\.co\.kr$/i.test(u.hostname) && /image|photo|profile|file|upload|(customers|group-members)\/\d+/i.test(u.pathname)) sent = Math.max(sent ?? 0, res.status());
    };
    this.page.on("response", hear);
    try {
      await input.setInputFiles(file);
      for (const end = Date.now() + 10000; sent == null && Date.now() < end; await sleep(200));
      await sleep(800);
    } finally {
      this.page.off("response", hear);
    }
    if (sent >= 400) throw new BrojError("사진", `브로제이가 사진을 안 받음(${sent})`);
    // 12/30: 화면 그림이 하나라도 바뀌면(늦게 뜬 다른 그림도) 올라간 것으로 보고 앱 원본을 지웠다 →
    //   고객을 다시 찾아 브로제이에 적힌 사진 주소가 바뀌었을 때만 올라간 것으로 본다(최대 4번 · 올리기 답을 받았으면 2번)
    const old = found?.cust?.photo ?? null;
    for (let i = 0; i < (sent ? 2 : 4); i += 1) {
      await sleep(2000);
      await this.resetPage();
      const now = await this.searchCustomer(phone);
      if (now.cust?.photo && now.cust.photo !== old) return;
      if (sent && now.cust?.photo) { this.log("사진 주소는 그대로인데 올리기 답은 받음:", sent); return; } // 같은 주소에 덮어씀
    }
    throw new BrojError("사진", "브로제이 고객 사진이 바뀐 것을 못 봄");
  }

  /** 사진 시험(--probe-photo) — 옆 창을 열어 사진 파일 칸 · 「프로필 사진 변경」 단추가 있는지만 본다(올리지 않음 · 12/17 화면) */
  async photoProbe(found, phone) {
    await this.openSidePanel(found, phone);
    const files = await this.page.locator("input[type=file][accept*=image]").count();
    const btn = await this.page.getByRole("button", { name: "프로필 사진 변경", exact: true }).count();
    const del = await this.page.getByRole("button", { name: /프로필 사진 (삭제|지우기)/ }).count();
    if (!files) throw new BrojError("사진 시험", "옆 창에 사진 파일 칸이 없음");
    return `사진 파일 칸 ${files}개 · 「프로필 사진 변경」 단추 ${btn}개 · 지우기 단추 ${del}개(없으면 지우기 요청은 데스크 알림)`;
  }

  /** 프로필 사진 지우기 — 지우는 단추가 안 보이거나 지운 것을 못 보면 false(알림으로 넘김). 누르고 0.8초 뒤 바로 「지웠다」로 보던 것을, 다시 찾아 사진이 없을 때만으로(12/31) */
  async removePhoto(found, phone) {
    await this.openSidePanel(found, phone);
    const b = this.page.getByRole("button", { name: /프로필 사진 (삭제|지우기)/ }).first(); // 확인: 지우는 단추가 있는지
    if (!(await b.count())) return false;
    this.dialogSeen = null;
    await b.click();
    await sleep(800);
    if (this.dialogSeen) return false;
    await this.resetPage();
    const now = await this.searchCustomer(phone);
    return now.cust?.photoKnown === true && !now.cust.photo;
  }

  // ── 153OS 명부 맞추기(지시문 5-3) — 문자를 보내지 않는 요청 ─────────────
  async os153Sync() {
    const p = await this.ctx.newPage();
    try {
      const go = () => p.goto(this.cfg.os153Url, { waitUntil: "domcontentloaded" });
      await go().catch(go); // 느린 날 한 번 더(12/30)
      await sleep(3000);
      if ((await p.locator("input[type=password]").count()) > 0) return "LOGIN";
      const run = () => p.evaluate(async ({ url, branch }) => {
        const k = Object.keys(localStorage).find((x) => /^sb-.*-auth-token$/.test(x));
        if (!k) return "NO_SESSION";
        const rd = () => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
        let s = rd();
        if (!s || !s.access_token) return "NO_TOKEN";
        if ((s.expires_at || 0) * 1000 < Date.now() + 60000) {
          await new Promise((r) => setTimeout(r, 5000));
          s = rd();
          if (!s || !s.access_token) return "NO_TOKEN";
        }
        const r = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${s.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify({ branch_id: branch }), signal: AbortSignal.timeout(90000) }); // 끝없이 매달리면 회차 기록 · 알림이 안 나간다(12/30)
        const j = await r.json().catch(() => null);
        const b = j && j.data && j.data.branches && j.data.branches[0];
        return `${r.status} ${b ? `ok=${b.ok} fetched=${b.fetched} written=${b.written}` : String((j && j.error && j.error.message) || "").slice(0, 120)}`;
      }, { url: this.cfg.os153SyncUrl, branch: this.cfg.os153BranchId });
      let out = await run();
      if (String(out).startsWith("401")) { await p.reload(); await sleep(5000); out = await run(); }
      return out;
    } finally {
      await p.close().catch(() => {});
    }
  }
}


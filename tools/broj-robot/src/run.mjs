#!/usr/bin/env node
// 브로제이 자동 입력 — 클로드 없이 도는 프로그램 (2026-12-12 대표님 「프로그램으로 바꿔줘」).
// 클로드 예약 작업 「브로제이 자동 입력 (선릉)」(docs/features/82-예약작업-지시문.md)과 같은 일 · 같은 DB 함수 · 같은 안전 규칙.
//
//   node src/run.mjs              한 회차(작업 스케줄러 07:12 · 23:12 · 문지기)
//   node src/run.mjs --dry-run    결제 · 기록 없이 화면만 따라가 보기(월요일 시험) — 회차 기록도 안 남김
//   node src/run.mjs --probe=01012345678 --show   대기 건이 없을 때 화면 시험(그 번호 고객 · 장바구니까지 · 결제 없음)
//   node src/run.mjs --show       브라우저 창을 띄워서
//   node src/run.mjs --only=orders,naver,kwsa,refunds,photos   그 일만
import { existsSync, mkdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig, loadExportKey } from "./config.mjs";
import { Db } from "./db.mjs";
import { Broj, BrojError } from "./broj.mjs";
import { makeLogger } from "./log.mjs";
import {
  cardName, doneNote, existingCoverage, finishCounts, isIdle, kstDay, last4, maskName, needsBrowser, newResult,
  splitPending, summaryText, toSaleJob, won, holdNote,
} from "./plan.mjs";

const args = process.argv.slice(2);
// --probe=01012345678 : 대기 건이 없어도 그 번호 고객으로 진흥회 3개월 장바구니까지만 따라가 본다(결제 · 기록 없음)
const PROBE = (args.find((a) => a.startsWith("--probe=")) ?? "").slice(8).replace(/\D/g, "");
// --probe-hold=01012345678 : 그 번호 고객으로 홀딩 창 2단계(사유)까지 채워 보고 닫는다(저장 · 기록 없음)
const PROBE_HOLD = (args.find((a) => a.startsWith("--probe-hold=")) ?? "").slice(13).replace(/\D/g, "");
// --probe-day=2026-12-16 : 시험 판매의 결제일을 그날로(달력 시험) · --probe-card=삼성카드 : 카드 칸(카드사 · 승인번호)까지 시험 — 결제 · 기록 없음(12/17)
const PROBE_DAY = (args.find((a) => a.startsWith("--probe-day=")) ?? "").slice(12);
const PROBE_CARD = (args.find((a) => a.startsWith("--probe-card=")) ?? "").slice(13);
const DRY = args.includes("--dry-run") || PROBE.length >= 10 || PROBE_HOLD.length >= 10;
const SHOW = args.includes("--show");
const ONLY = (args.find((a) => a.startsWith("--only=")) ?? "").slice(7).split(",").filter(Boolean);
const want = (k) => ONLY.length === 0 || ONLY.includes(k);

const cfg = loadConfig();
const log = makeLogger(cfg.logDir);

// ── 잠금(PC 문지기와 같은 robot.lock · 45분 지나면 풀림) ───────────────
function takeLock() {
  mkdirSync(cfg.homeDir, { recursive: true });
  if (existsSync(cfg.lockFile)) {
    const age = Date.now() - Number(readFileSync(cfg.lockFile, "utf8").split(" ")[1] || 0);
    if (age < 45 * 60 * 1000) return false;
  }
  writeFileSync(cfg.lockFile, `${process.pid} ${Date.now()} program`, "utf8");
  return true;
}
function freeLock() {
  try { unlinkSync(cfg.lockFile); } catch { /* 없음 */ }
}

async function main() {
  if (!takeLock()) {
    log("다른 로봇이 돌고 있어 이번엔 쉼(robot.lock)");
    return 0;
  }
  const db = new Db(cfg, loadExportKey());
  const res = newResult();
  let runId = null;
  let note = null;
  let broj = null;
  let notifyLines = [];
  try {
    // 1) 차례 확인 — 시험(--dry-run)은 회차를 잡지 않는다
    if (!DRY) {
      // 실행 방식이 「클로드 크롬만」(처음 방식)이면 프로그램은 쉰다 — 문지기가 클로드 로봇을 깨운다(12/17 옵션)
      const mode = await db.robotMode().catch(() => "program");
      if (mode === "claude") {
        log("실행 방식이 「클로드 크롬만」이라 프로그램은 이번 회차를 쉼");
        return 0;
      }
      const b = await db.runBegin();
      if (!b?.go) {
        log("차례 아님:", b?.why ?? "?");
        return 0;
      }
      runId = b.run_id;
      log("회차 시작", b.manual ? "(문지기 · 지금)" : "(정시)");
    }

    if (PROBE) return await probe(PROBE);
    if (PROBE_HOLD) return await probeHold(PROBE_HOLD);

    // 2) 할 일 보기
    const [q, kwsa, naver] = await Promise.all([db.entryPending(), db.kwsaPending(), db.naverPending()]);
    const photos = q?.photo_enabled ? await db.photoPending() : [];
    const s = splitPending({ q, kwsa, naver, photos });
    log("할 일:", {
      orders: s.orders.length, orderDesk: s.orderDesk.length, cancels: s.cancels.length, refunds: s.refunds.length,
      kwsa: s.kwsa.length, kwsaDesk: s.kwsaDesk.length, naver: s.naver.length, naverDesk: s.naverDesk.length,
      photos: s.photos.length, withdraws: s.withdraws.length, holds: s.holds.length, holdDesk: s.holdDesk.length,
    });
    if (isIdle(s)) {
      note = "할 일 없음";
      return 0;
    }

    // 3) 크롬 없이 먼저 — 취소 알림 · 데스크 확인
    if (!DRY) await deskWork(db, s, res, notifyLines);

    if (!needsBrowser(s, cfg) || !(want("orders") || want("naver") || want("kwsa") || want("holds") || want("refunds") || want("photos"))) {
      if (s.refunds.length && cfg.refundMode !== "auto") notifyLines.push(`브로제이 환불 기록 ${s.refunds.length}건 대기(프로그램 시험 전이라 데스크 · 클로드 로봇 몫)`);
      return 0;
    }

    // 4) 브라우저(로봇 전용 프로필 · 대표님 평소 크롬과 따로라 화면 잠금이 필요 없다)
    broj = await Broj.open(cfg, log, { headless: SHOW ? false : cfg.headless });
    if (!(await broj.isLoggedIn())) {
      const n = `앱 결제 ${s.orders.length}건 · 네이버 ${s.naver.length}명 · 진흥회 ${s.kwsa.length}명 · 홀딩 ${s.holds.length}건 · 사진 ${s.photos.length}장 · 환불 ${s.refunds.length}건`;
      note = "브로제이 로그인 풀림";
      notifyLines.push(`브로제이 로그인이 풀려 있어요 — ${n} 대기 중. 노트북에서 「로그인 준비」(setup-login)를 한 번 해 주세요`);
      return 0;
    }

    // 5) 앱 결제 → 5-4) 네이버 → 5-2) 진흥회
    if (want("orders")) for (const o of s.orders) await saleOne(db, broj, toSaleJob("order", o), res);
    if (want("naver")) for (const r of s.naver) await saleOne(db, broj, toSaleJob("naver", r), res);
    if (want("kwsa")) for (const r of s.kwsa) await saleOne(db, broj, toSaleJob("kwsa", r), res);

    // 5-5) 홀딩(앱에서 승인한 것)
    if (want("holds")) for (const h of s.holds) await holdOne(db, broj, h, res);

    // 5-3) 153OS 명부 맞추기(진흥회 넣은 사람 · 홀딩이 있을 때만 — 앱 만료일이 153OS 이용권 끝으로 다시 맞춰지므로)
    if (!DRY && (res.kwsa.length > 0 || res.holds.length > 0)) {
      const out = await broj.os153Sync().catch((e) => `ERR ${e.message}`);
      log("153OS 명부 맞추기:", out);
      if (out === "LOGIN") notifyLines.push("153OS 로그인이 풀려 있어 명부 맞추기를 못 했어요(가입 링크 문자는 밤 00:05 동기화 뒤 다음 날 아침)");
      else if (!/^200 ok=true/.test(out)) notifyLines.push(`153OS 명부 맞추기 실패: ${String(out).slice(0, 60)}`);
      else res.extra.push("153OS 명부 맞춤 → 가입 링크 문자는 낮에 자동");
    }

    // 6) 환불 기록
    if (want("refunds") && s.refunds.length) {
      if (cfg.refundMode === "auto" && !DRY) {
        for (const r of s.refunds) await refundOne(db, broj, r, res);
      } else {
        notifyLines.push(`브로제이 환불 기록 ${s.refunds.length}건 대기(프로그램은 아직 환불을 넣지 않아요 — 데스크에서)`);
      }
    }

    // 7) 출입문 사진
    if (want("photos") && !DRY) await photoWork(db, broj, s, res, notifyLines);
    return 0;
  } catch (e) {
    note = `멈춤: ${String(e.message).slice(0, 200)}`;
    log("오류:", e.message);
    if (broj) await broj.shot("오류");
    notifyLines.push(`브로제이 자동 입력이 중간에 멈췄어요 — ${String(e.message).slice(0, 80)}`);
    return 1;
  } finally {
    if (broj) await broj.close();
    rmSync(cfg.photoDir, { recursive: true, force: true });
    // 8) 회차 기록 — go 였으면 무슨 일이 있어도
    if (runId) {
      const failNote = note ?? (res.failed.length ? `실패: ${res.failed.join(" · ")}` : null);
      await db.runFinish(runId, finishCounts(res), failNote).catch((e) => log("run_finish 실패:", e.message));
    }
    const text = [summaryText(res), ...notifyLines].filter(Boolean).join(" · ");
    if (text && !DRY) {
      const sent = await db.notify("🥊 브로제이 자동 입력", text);
      log(sent ? "알림 보냄" : "알림 못 보냄(앱 기록에만):", text);
    } else if (text) {
      log("시험 요약:", text);
    }
    freeLock();
    log("끝 · 로그:", log.file);
  }
}

/** 홀딩 한 건(문서 82 5-5) — 고객 찾기 → 고객 창 → 홀딩 표에 이미 있나 → 홀딩 창 → 기록 */
async function holdOne(db, broj, h, res) {
  const who = maskName(h.member?.name);
  const mark = (status, note, customer = null, detail = null) =>
    DRY ? Promise.resolve(log(`[시험] 기록 안 함: hold ${status} ${note}`)) : db.holdMark(h.request_id, status, note, customer, detail);
  log(`홀딩 ${who}(${last4(h.member?.phone)}) 시작 · ${h.kind_label} ${h.days}일 ${h.start}~${h.end}`);
  try {
    const found = await broj.searchCustomer(h.member?.phone);
    if (found.count === 0) { await mark("desk", "브로제이에 고객이 없음"); res.desk.push(`홀딩 ${who} 브로제이에 고객 없음`); return; }
    if (found.count !== 1) { await mark("desk", `같은 번호 고객이 ${found.count}명`); res.desk.push(`홀딩 ${who} 같은 번호 ${found.count}명`); return; }
    const brojName = broj.brojNameFrom(found.rowText, h.member?.name);
    const customer = `${brojName} · ${last4(h.member?.phone)}`;
    await broj.openCustomer(found, h.member?.phone);
    const r = await broj.hold(h, { dryRun: DRY });
    if (r.already) {
      await mark("skipped", `홀딩 표에 같은 시작일 ${h.start} · ${h.days}일 줄이 이미 있음`, customer);
      res.skipped += 1;
      return;
    }
    const note = holdNote(h, r.items, r.mem);
    if (DRY) { log(`[시험] 홀딩 ${who} 사유까지 맞음 — 저장은 안 함 · ${note}`); return; }
    await mark("done", note, customer, { items: r.items });
    res.holds.push(`${who} ${h.kind_label} ${h.days}일 ${h.start.slice(5).replace("-", "/")}~${h.end.slice(5).replace("-", "/")}`);
  } catch (e) {
    const msg = String(e.message).slice(0, 160);
    log(`홀딩 ${who} 막힘: ${msg}`);
    await broj.shot("막힘-홀딩");
    if (e.maybeDone) {
      await mark("done", `확인 필요: ${msg} · ${h.kind_label} ${h.days}일 · 프로그램`);
      res.holds.push(`${who} (확인 필요)`);
    } else if (e.desk) {
      await mark("desk", msg);
      res.desk.push(`홀딩 ${who} ${msg}`);
    } else {
      await mark("failed", msg);
      res.failed.push(`홀딩 ${who}`);
    }
  } finally {
    // 남은 창을 다 닫고 고객 목록으로
    await broj.page.goto(`${cfg.brojBase}/customer/customer`, { waitUntil: "domcontentloaded" }).catch(() => {});
    await new Promise((r) => setTimeout(r, 1500));
  }
}

/** 홀딩 화면 시험 — 기존 고객으로 오늘부터 15일 · 사유까지(저장 · 기록 없음) */
async function probeHold(phone) {
  const start = kstDay();
  const h = {
    request_id: "probe", kind_label: "일반 홀딩", days: 15, start, end: new Date(Date.parse(`${start}T00:00:00Z`) + 14 * 86400000).toISOString().slice(0, 10),
    member: { name: "", phone }, memo: "화면 시험 · 저장하지 않음",
  };
  const b = await Broj.open(cfg, log, { headless: SHOW ? false : cfg.headless });
  try {
    if (!(await b.isLoggedIn())) { log("브로제이 로그인 풀림 — npm run login"); return 1; }
    const res = newResult();
    await holdOne(null, b, h, res);
    log("결과:", JSON.stringify(res));
    return 0;
  } finally {
    await b.close();
  }
}

/** 화면 시험 — 기존 고객 한 명으로 판매 창 · 상품 · 옵션 · 장바구니 · 결제 창까지(결제 · 등록 · 기록 없음) */
async function probe(phone) {
  const start = kstDay();
  const end = new Date(Date.parse(`${start}T00:00:00Z`));
  end.setUTCMonth(end.getUTCMonth() + 3);
  end.setUTCDate(end.getUTCDate() - 1);
  const job = toSaleJob("kwsa", {
    phone, name: "", gender: "", birth: null, start, end: end.toISOString().slice(0, 10),
    product: "153복싱짐 프리미엄 무제한 3개월 수강권", list_price: 540000, discount: 378000, amount: 162000,
    memo: "화면 시험", customer_note: "화면 시험", attempts: 0,
  });
  if (/^\d{4}-\d{2}-\d{2}$/.test(PROBE_DAY)) job.payDay = PROBE_DAY;
  if (PROBE_CARD) Object.assign(job, { method: "카드", card: /[가-힣]/.test(PROBE_CARD) ? PROBE_CARD : cardName(PROBE_CARD), appr: "00000000" });
  log("시험 결제창:", job.method, job.card ?? "", job.payDay ? `결제일 ${job.payDay}` : "결제일 그대로");
  const b = await Broj.open(cfg, log, { headless: SHOW ? false : cfg.headless });
  try {
    if (!(await b.isLoggedIn())) { log("브로제이 로그인 풀림 — npm run login"); return 1; }
    const found = await b.searchCustomer(phone);
    log("검색 수:", found.count);
    await b.shot("시험-고객목록");
    if (found.count !== 1) { log("시험은 고객이 딱 1명인 번호로 해 주세요"); return 1; }
    log("줄 글(앞부분):", found.rowText.replace(/\s+/g, " ").slice(0, 160));
    await saleOne(null, b, job, newResult());
    return 0;
  } finally {
    await b.close();
  }
}

async function deskWork(db, s, res, notifyLines) {
  for (const c of s.cancels) {
    const r = await db.entryMark(c.order_id, "cancel_noticed", `${maskName(c.customer)} · ${won(c.amount)}원 · ${c.paid_at}`);
    if (r?.refund_mode === "confirm") notifyLines.push(`앱 결제 취소 — 마이복서153 「브로제이」 칸에서 「브로제이 환불 진행」을 눌러 주세요: ${won(c.amount)}원`);
    else if (r?.refund_mode === "off") notifyLines.push(`앱 결제 취소 ${won(c.amount)}원 — 브로제이 환불은 데스크에서`);
  }
  for (const o of s.orderDesk) {
    const why = o.desk.join(" · ");
    await db.entryMark(o.order_id, "desk", why);
    res.desk.push(`${maskName(o.member?.name)} ${why}`);
  }
  for (const r of s.naverDesk) {
    const why = r.desk.join(" · ");
    await db.naverMark(r.id, "desk", why);
    res.desk.push(`네이버 ${maskName(r.member?.name)} ${why}`);
  }
  for (const h of s.holdDesk) {
    const why = (h.desk ?? []).join(" · ");
    await db.holdMark(h.request_id, "desk", why);
    res.desk.push(`홀딩 ${maskName(h.member?.name)} ${why}`);
  }
  for (const r of s.kwsaDesk) {
    await db.kwsaMark(r.phone, "desk", "성별 없음 — 명단에서 빼고 성별을 골라 다시 넣어 주세요");
    res.desk.push(`진흥회 ${maskName(r.name)} 성별 없음`);
  }
}

/** 판매 한 건(앱 결제 · 네이버 · 진흥회) — 지시문 5) · 5-2) · 5-4) */
async function saleOne(db, broj, job, res) {
  const who = `${maskName(job.member.name)}(${last4(job.member.phone)})`;
  const tag = job.kind === "kwsa" ? "진흥회" : job.kind === "naver" ? "네이버" : "앱 결제";
  const mark = (status, n, customer = null, detail = null) => (DRY ? Promise.resolve(log(`[시험] 기록 안 함: ${status} ${n}`)) : db.markJob(job, status, n, customer, detail));
  let paid = false;
  try {
    log(`${tag} ${who} 시작 · ${job.lines.map((l) => l.product).join(" / ")} · ${won(job.total)}원`);
    let found = await broj.searchCustomer(job.member.phone);
    // 다시 시도면 매출내역에 같은 메모가 있는지 먼저 본다(두 번 넣지 않기).
    // 12/15: 브로제이에 그 번호 고객이 아직 없으면(앞 회차가 고객 등록 전에 막힘) 판매도 있을 수 없어서 매출내역은 보지 않는다.
    if (job.attempts >= 1 && found.count >= 1) {
      if (await broj.salesHistoryHas(job.member.phone, job.dupMemo)) {
        await mark("done", `매출내역에 이미 있음(${job.dupMemo}) · 프로그램`);
        res.skipped += 1;
        return;
      }
      found = await broj.searchCustomer(job.member.phone); // 매출내역 화면으로 옮겨 갔으니 고객 화면을 다시 연다
    }
    let isNew = false;
    if (found.count >= 2) {
      await mark("desk", `같은 번호 고객이 ${found.count}명`);
      res.desk.push(`${who} 같은 번호 ${found.count}명`);
      return;
    }
    if (found.count === 1) {
      const cover = existingCoverage(found.rowText, job.lines);
      if (cover === "all") {
        await mark("skipped", `이미 있음: ${job.lines.map((l) => `${l.product} ${l.start ?? ""}~${l.end ?? ""}`).join(" / ")}`, broj.brojNameFrom(found.rowText, job.member.name));
        res.skipped += 1;
        return;
      }
      if (cover === "some") {
        await mark("desk", "일부만 이미 있음");
        res.desk.push(`${who} 일부만 이미 있음`);
        return;
      }
    } else {
      if (!job.member.gender) {
        await mark("desk", "성별 없음");
        res.desk.push(`${who} 성별 없음`);
        return;
      }
      if (DRY) {
        // 시험: 신규 등록 창을 다 채워 보고 저장하지 않고 닫는다(12/15 — 이 창은 실제 등록 전에 시험한 적이 없어 첫 등록이 막혔다)
        await broj.registerCustomer(job.member, job.customerNote, { dryRun: true });
        log(`[시험] 새 고객 — 등록 창까지 맞음(저장 안 함): ${who}`);
        return;
      }
      found = await broj.registerCustomer(job.member, job.customerNote);
      isNew = true;
    }
    const brojName = broj.brojNameFrom(found.rowText, job.member.name);
    await broj.openSale(found, job.member.phone, brojName);
    for (const l of job.lines) await broj.addLine(l);
    for (let i = 0; i < job.lines.length; i += 1) await broj.setOptions(i, job.lines[i]);
    await broj.checkCart(job);
    if (DRY) {
      await broj.shot(`장바구니-${job.kind}`);
      await broj.pay(job, { dryRun: true });
      await broj.closeSale();
      log(`[시험] ${tag} ${who} 장바구니까지 맞음 — 결제는 안 함`);
      return;
    }
    await broj.pay(job);
    paid = true;
    // 확인: 누적 결제 금액은 화면에서 숫자로 읽기 어려우면 새 멤버십 줄만 본다
    const after = await broj.searchCustomer(job.member.phone);
    const ok = existingCoverage(after.rowText, job.lines.filter((l) => l.type !== "락커")) === "all";
    const n = doneNote(job, { isNew }) + (ok ? "" : " · 확인 필요: 고객 줄에 새 기간이 안 보임");
    const customer = `${broj.brojNameFrom(after.rowText, job.member.name)} · ${last4(job.member.phone)}`;
    await mark("done", n, customer, job.kind === "order" ? { sale_day: job.payDay ?? new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), total: job.total } : null);
    const line = `${maskName(job.member.name)} ${job.lines.map((l) => l.product.replace(/^153복싱짐\s*/, "")).join("+")} ${won(job.total)}원`;
    if (job.kind === "kwsa") res.kwsa.push(line);
    else if (job.kind === "naver") res.naver.push(line);
    else res.done.push(line);
    if (job.lines.some((l) => l.type === "락커")) res.locker = true;
    if (!ok) res.extra.push(`확인 필요: ${who}`);
  } catch (e) {
    const where = e instanceof BrojError ? e.message : `오류: ${e.message}`;
    log(`${tag} ${who} 막힘:`, where);
    await broj.shot(`막힘-${job.kind}`);
    if (paid) {
      await mark("done", `${doneNote(job)} · 확인 필요: ${where}`).catch(() => {});
      res.extra.push(`결제는 됐는데 확인이 애매함: ${who}`);
      return;
    }
    await broj.closeSale().catch(() => {});
    const desk = Boolean(e?.desk) || /칸이 없음|성별 없음/.test(where);
    await mark(desk ? "desk" : "failed", where.slice(0, 200)).catch(() => {});
    (desk ? res.desk : res.failed).push(`${who} ${where.slice(0, 40)}`);
  } finally {
    // 건마다 깨끗한 화면에서(12/17: 막힌 결제의 판매 창이 남아 바로 다음 홀딩까지 막혔다)
    await broj.resetPage().catch(() => {});
  }
}

async function refundOne(db, broj, r, res) {
  try {
    const out = await broj.recordRefund(r);
    if (out.done) { await db.entryMark(r.order_id, "refund_done", out.done); res.refunds += 1; }
    else if (out.desk) { await db.entryMark(r.order_id, "refund_desk", out.desk); res.desk.push(`환불 ${won(r.amount)}원 ${out.desk}`); }
    else { await db.entryMark(r.order_id, "refund_failed", out.failed); res.failed.push(`환불 ${won(r.amount)}원`); }
  } catch (e) {
    await broj.page.keyboard.press("Escape").catch(() => {});
    await db.entryMark(r.order_id, "refund_failed", String(e.message).slice(0, 200)).catch(() => {});
    res.failed.push(`환불 ${won(r.amount)}원`);
  }
}

async function photoWork(db, broj, s, res, notifyLines) {
  mkdirSync(cfg.photoDir, { recursive: true });
  for (const p of s.photos) {
    const file = join(cfg.photoDir, `${last4(p.r_phone)}.jpg`);
    try {
      writeFileSync(file, Buffer.from(p.r_photo_b64, "base64"));
      const found = await broj.searchCustomer(p.r_phone);
      if (found.count !== 1) { log("사진: 브로제이에 아직 고객이 없거나 여러 명 — 다음 회차", last4(p.r_phone)); continue; }
      await broj.uploadPhoto(found, p.r_phone, file);
      const ok = await db.photoUploaded(p.r_user_id);
      if (ok?.ok !== false) res.photos += 1;
    } catch (e) {
      log("사진 막힘:", e.message);
    } finally {
      rmSync(file, { force: true });
    }
  }
  for (const p of s.withdraws) {
    try {
      const found = await broj.searchCustomer(p.r_phone);
      if (found.count !== 1) continue;
      if (await broj.removePhoto(found, p.r_phone)) await db.photoWithdrawDone(p.r_user_id);
      else notifyLines.push(`출입문 사진 지우기 요청 ${maskName(p.r_name)} — 브로제이에서 손으로 지워 주세요`);
    } catch (e) {
      log("사진 지우기 막힘:", e.message);
    }
  }
}

main().then((code) => process.exit(code ?? 0)).catch((e) => {
  log("시작 실패:", e.message);
  freeLock();
  process.exit(2);
});

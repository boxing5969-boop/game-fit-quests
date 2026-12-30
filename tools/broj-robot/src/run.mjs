#!/usr/bin/env node
// 브로제이 자동 입력 — 클로드 없이 도는 프로그램 (2026-12-12 대표님 「프로그램으로 바꿔줘」).
// 클로드 예약 작업 「브로제이 자동 입력 (선릉)」(docs/features/82-예약작업-지시문.md)과 같은 일 · 같은 DB 함수 · 같은 안전 규칙.
//
//   node src/run.mjs              한 회차(작업 스케줄러 07:12 · 23:12 · 문지기)
//   node src/run.mjs --dry-run    결제 · 기록 없이 화면만 따라가 보기(월요일 시험) — 회차 기록도 안 남김
//   node src/run.mjs --probe=01012345678 --show   대기 건이 없을 때 화면 시험(그 번호 고객 · 장바구니까지 · 결제 없음)
//   node src/run.mjs --show       브라우저 창을 띄워서
//   node src/run.mjs --only=orders,naver,kwsa,refunds,photos   그 일만
//   node src/run.mjs --probe-all=01012345678 [--probe-shapes=mou-full,exam-3p1]   실제 주문 모양 8가지 결제 창까지(저장 없음 · 12/17)
//   node src/run.mjs --probe-refund=01012345678 [--probe-needle=승인번호 123]   환불 단추 직전까지 · --probe-photo=01012345678 사진 칸까지
//   node src/run.mjs --probe-transfer=01012345678:01087654321   양도 창 4단계(사유)까지 · 마지막 「양도하기」는 누르지 않음(12/17)
//   node src/run.mjs --probe-lists   락커 · 대여권 목록 읽기 시험(줄 수만 찍음 · 보내지 않음 · 12/30)
//   node src/run.mjs --selftest [--steps=결제 창 exam,홀딩]   저장 없는 전체 점검(시험할 회원도 로봇이 고름 · 고친 뒤마다 · 12/30)
//   node src/run.mjs --rental-sync   락커 · 운동복 날짜 맞추기를 지금 한 번(12/30 — 평소엔 밤 23:12 회차가 하루 한 번)
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig, loadExportKey } from "./config.mjs";
import { Db } from "./db.mjs";
import { Broj, BrojError } from "./broj.mjs";
import { makeFlows, sure } from "./flows.mjs";
import { Journal } from "./journal.mjs";
import { Lock } from "./lock.mjs";
import { makeLogger } from "./log.mjs";
import { checkupNotice, selfTest } from "./selftest.mjs";
import { shapeToJob } from "./shapes.mjs";
import { rentalRows } from "./tap.mjs";
import {
  cardName, finishCounts, isIdle, kstDay, last4, maskName, needsBrowser, newResult, packNotices, splitPending, strangeArgs, summaryParts, toSaleJob, won,
} from "./plan.mjs";

const args = process.argv.slice(2);
let cfgCache = null;
const cfg0 = () => (cfgCache ??= loadConfig());
// --probe=01012345678 : 대기 건이 없어도 그 번호 고객으로 진흥회 3개월 장바구니까지만 따라가 본다(결제 · 기록 없음)
const PROBE = (args.find((a) => a.startsWith("--probe=")) ?? "").slice(8).replace(/\D/g, "");
// --probe-hold=01012345678 : 그 번호 고객으로 홀딩 창 2단계(사유)까지 채워 보고 닫는다(저장 · 기록 없음)
const PROBE_HOLD = (args.find((a) => a.startsWith("--probe-hold=")) ?? "").slice(13).replace(/\D/g, "");
// --probe-day=2026-12-16 : 시험 판매의 결제일을 그날로(달력 시험) · --probe-card=삼성카드 : 카드 칸(카드사 · 승인번호)까지 시험 — 결제 · 기록 없음(12/17)
const PROBE_DAY = (args.find((a) => a.startsWith("--probe-day=")) ?? "").slice(12);
const PROBE_CARD = (args.find((a) => a.startsWith("--probe-card=")) ?? "").slice(13);
// --probe-all=01012345678 : 실제 주문 모양 8가지(test/probe-shapes.json)를 그 고객 판매 창에서 결제 창까지 차례로 채워 보고 닫는다(결제 · 등록 · 기록 없음 · 12/17)
//   --probe-shapes=mou-full,exam-3p1 : 그 모양만 · 번호를 안 주면 robot.json 의 probePhone
const argVal = (k) => (args.find((a) => a.startsWith(`${k}=`)) ?? "").slice(k.length + 1);
const PROBE_ALL = (args.includes("--probe-all") ? String(cfg0().probePhone ?? "") : argVal("--probe-all")).replace(/\D/g, "");
const PROBE_SHAPES = argVal("--probe-shapes").split(",").map((x) => x.trim()).filter(Boolean);
// --probe-refund=01012345678 : 그 고객의 이번 달 주문 창을 열어 판매 거래 줄을 고르고 「환불」 단추가 있는지까지만(누르지 않음)
//   --probe-needle=승인번호 12345678 : 주문 줄을 찾는 글(없으면 「클로드 자동 입력」)
const PROBE_REFUND = argVal("--probe-refund").replace(/\D/g, "");
const PROBE_NEEDLE = argVal("--probe-needle");
// --probe-photo=01012345678 : 옆 창 사진 파일 칸까지만(올리지 않음)
const PROBE_PHOTO = argVal("--probe-photo").replace(/\D/g, "");
// --probe-transfer=양도인번호:양수인번호 : 양도 창 ①~④(사유)까지 채워 보고 닫는다 — 마지막 「양도하기」 · 기록 없음(12/17)
const [PROBE_TR_FROM = "", PROBE_TR_TO = ""] = argVal("--probe-transfer").split(":").map((x) => x.replace(/\D/g, ""));
// --probe-lists : 락커 · 대여권 목록을 끝까지 읽어 줄 수만 본다 · --rental-sync : 날짜 맞추기를 지금 한 번(12/30)
const PROBE_LISTS = args.includes("--probe-lists");
const RENTAL_NOW = args.includes("--rental-sync");
const SELFTEST = args.includes("--selftest");
const STEPS = argVal("--steps").split(",").map((x) => x.trim()).filter(Boolean);
// 12/30: 시험 옵션이 하나라도 있으면 무조건 시험이다 — 번호를 빠뜨린 「--probe-all」이 진짜 회차로 돌던 것
const ANY_PROBE = SELFTEST || args.some((a) => a.startsWith("--probe"));
const DRY = args.includes("--dry-run") || ANY_PROBE;
const SHOW = args.includes("--show");
const ONLY = (args.find((a) => a.startsWith("--only=")) ?? "").slice(7).split(",").filter(Boolean);
const want = (k) => ONLY.length === 0 || ONLY.includes(k);

const cfg = cfg0();
const log = makeLogger(cfg.logDir);

const lock = new Lock(cfg.lockFile); // PC 문지기 · 클로드 크롬 로봇과 같은 robot.lock (lock.mjs)
const journal = new Journal(cfg.journalFile); // 결제 단추 기록(journal.mjs)
const told = new Journal(cfg.toldFile);
/** 같은 부탁은 하루 한 번만 — 앱에 완료 표시가 없는 일은 회차마다 같은 알림이 끝없이 갔다(12/30) */
const onceADay = (key) => {
  const today = kstDay();
  if (told.get(key)?.s === today) return false;
  if (!DRY) told.put(key, today, 0); // 시험은 적지 않는다 — 적으면 그날 진짜 부탁이 안 간다
  return true;
};
const { holdOne, transferOne, deskWork, setAllOptions, saleOne, rentalStep } = makeFlows({ log, journal, dry: DRY });

async function main() {
  const strange = strangeArgs(args);
  if (strange.length) {
    log("모르는 옵션이라 아무것도 하지 않음:", strange.join(" ").replace(/\d{4,}/g, "…"));
    return 2;
  }
  if (!lock.take()) {
    log(`다른 로봇이 돌고 있어 이번엔 쉼(robot.lock · ${lock.why ?? ""})`);
    return 0;
  }
  const db = new Db(cfg, loadExportKey());
  const res = newResult();
  let runId = null;
  let note = null;
  let broj = null;
  let notifyLines = [];
  let handoff = false; // 실패가 남으면 문지기가 바로 클로드 크롬을 띄우는 회차인가
  let checkupDue = false; // 이 회차 끝에 자체 점검을 하나(DB 에 적어 두었거나 일요일 밤 정시)
  let code = 0;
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
      // 넘김은 문지기가 부른 회차에만 있다(정시 07:12 · 23:12 에는 없음 · 하루 4번까지) — 정하는 것은 DB(broj_run_begin 의 handoff)
      handoff = mode === "program_claude" && (b.handoff ?? b.manual) === true;
      checkupDue = b.selftest === true;
      log("회차 시작", b.manual ? "(문지기 · 지금)" : "(정시)");
    }

    const phone = (v) => v.length >= 10; // 번호가 온전할 때만 시험한다
    if (phone(PROBE)) return await probe(PROBE);
    if (phone(PROBE_HOLD)) return await probeHold(PROBE_HOLD);
    if (phone(PROBE_ALL)) return await probeAll(PROBE_ALL);
    if (phone(PROBE_REFUND)) return await probeRefund(PROBE_REFUND);
    if (phone(PROBE_PHOTO)) return await probePhoto(PROBE_PHOTO);
    if (phone(PROBE_TR_FROM) && phone(PROBE_TR_TO)) return await probeTransfer(PROBE_TR_FROM, PROBE_TR_TO);
    if (PROBE_LISTS) return await probeLists();
    if (SELFTEST) return await runSelfTest();
    if (ANY_PROBE) { log("시험할 번호가 없거나 이상해서 아무것도 하지 않음:", args.join(" ").replace(/\d{4,}/g, "…")); return 1; }

    // 2) 할 일 보기
    //   앱 결제 · 홀딩(entryPending)을 못 읽으면 멈춘다. 나머지는 하나가 안 읽혀도 결제까지 멈추지 않는다(12/30)
    const q = await db.entryPending();
    const soft = (name, ask) => ask.catch((e) => { log(`${name} 할 일을 못 읽음:`, e.message); notifyLines.push(`${name} 할 일을 못 읽어 이번엔 건너뛰었어요`); return null; });
    const [kwsa, naver, photos] = await Promise.all([
      soft("진흥회", db.kwsaPending()), soft("네이버 결제", db.naverPending()), q?.photo_enabled ? soft("출입문 사진", db.photoPending()) : [],
    ]);
    const s = splitPending({ q, kwsa, naver, photos });
    log("할 일:", {
      orders: s.orders.length, orderDesk: s.orderDesk.length, cancels: s.cancels.length, refunds: s.refunds.length,
      kwsa: s.kwsa.length, kwsaDesk: s.kwsaDesk.length, naver: s.naver.length, naverDesk: s.naverDesk.length,
      photos: s.photos.length, withdraws: s.withdraws.length, holds: s.holds.length, holdDesk: s.holdDesk.length,
      transfers: s.transfers.length, transferDesk: s.transferDesk.length,
    });
    // 락커 · 운동복 날짜 맞추기(12/30) — 하루 한 번, 밤 22시 뒤 첫 회차(보통 23:12)에. 정하는 것은 DB(broj_rental_due)
    const rental = !DRY && want("rental") ? await db.rentalDue(RENTAL_NOW).catch((e) => { log("락커 · 운동복 차례 확인 실패:", e.message); return null; }) : null;
    const rentalDue = rental?.due === true;
    if (isIdle(s) && !rentalDue && !checkupDue) {
      note = "할 일 없음";
      return 0;
    }

    // 3) 크롬 없이 먼저 — 취소 알림 · 데스크 확인
    if (!DRY) await deskWork(db, s, res, notifyLines);

    if (!rentalDue && !checkupDue && (!needsBrowser(s, cfg) || !(want("orders") || want("naver") || want("kwsa") || want("holds") || want("transfers") || want("refunds") || want("photos")))) {
      askRefunds(s, notifyLines);
      return 0;
    }

    // 4) 브라우저(로봇 전용 프로필 · 대표님 평소 크롬과 따로라 화면 잠금이 필요 없다)
    broj = await Broj.open(cfg, log, { headless: SHOW ? false : cfg.headless });
    if (!(await broj.isLoggedIn())) {
      const n = `앱 결제 ${s.orders.length}건 · 네이버 ${s.naver.length}명 · 진흥회 ${s.kwsa.length}명 · 홀딩 ${s.holds.length}건 · 양도 ${s.transfers.length}건 · 사진 ${s.photos.length}장 · 환불 ${s.refunds.length}건`;
      note = "브로제이 로그인 풀림";
      notifyLines.push(`브로제이 로그인이 풀려 있어요 — ${isIdle(s) ? "지금 밀린 건은 없어요" : `${n} 대기 중`}. 노트북에서 「로그인 준비」(setup-login)를 한 번 해 주세요`);
      return 0;
    }

    // 크롬이 닫히거나 죽으면 남은 건에 실패를 쌓지 않고 멈춘다 — 할 일은 그대로 남고 문지기가 20분 뒤 다시 부른다(12/30)
    const each = async (list, one) => {
      for (const x of list) {
        if (broj.dead) throw new Error("로봇 크롬이 닫혔어요 — 남은 건은 다음 회차에");
        await one(x);
      }
    };
    // 5) 앱 결제 → 5-4) 네이버 → 5-2) 진흥회
    if (want("orders")) await each(s.orders, (o) => saleOne(db, broj, toSaleJob("order", o), res));
    if (want("naver")) await each(s.naver, (r) => saleOne(db, broj, toSaleJob("naver", r), res));
    if (want("kwsa")) await each(s.kwsa, (r) => saleOne(db, broj, toSaleJob("kwsa", r), res));

    // 5-5) 홀딩(앱에서 승인한 것)
    if (want("holds")) await each(s.holds, (h) => holdOne(db, broj, h, res));
    // 5-6) 양도(앱에서 승인한 것 · 12/17)
    if (want("transfers")) await each(s.transfers, (t) => transferOne(db, broj, t, res));

    // 5-3) 153OS 명부 맞추기 — 수강권 기간이 바뀌었을 때(진흥회 · 홀딩 · 양도 · 12/30 부터 앱 결제 · 네이버 수강권도).
    //   앱 만료일은 3시간마다 153OS 명부의 이용권 끝으로 다시 맞춰진다 → 명부를 안 맞추면 방금 산 수강권이 밤 00:05 까지 예전 날짜로 보인다
    if (!DRY && (res.osSync || res.kwsa.length > 0 || res.holds.length > 0 || res.transfers.length > 0)) {
      const out = await broj.os153Sync().catch((e) => `ERR ${e.message}`);
      log("153OS 명부 맞추기:", out);
      if (out === "LOGIN") notifyLines.push("153OS 로그인이 풀려 있어 명부 맞추기를 못 했어요(가입 링크 문자는 밤 00:05 동기화 뒤 다음 날 아침)");
      else if (!/^200 ok=true/.test(out)) notifyLines.push(`153OS 명부 맞추기 실패: ${String(out).slice(0, 60)}`);
      else if (res.kwsa.length > 0) res.extra.push("153OS 명부 맞춤 → 가입 링크 문자는 낮에 자동");
    }

    // 6) 환불 기록
    if (want("refunds") && s.refunds.length) {
      if (cfg.refundMode === "auto" && !DRY) {
        for (const r of s.refunds) await refundOne(db, broj, r, res);
      } else {
        askRefunds(s, notifyLines);
      }
    }

    // 7) 출입문 사진
    if (want("photos") && !DRY) {
      const bad = await photoWork(db, broj, s, res, notifyLines);
      if (bad) {
        note = [note, `출입문 사진 ${bad}장을 못 올림(다음 회차에 다시)`].filter(Boolean).join(" · ");
        if (onceADay("photo-fail")) notifyLines.push(`출입문 사진 ${bad}장을 브로제이에 못 올렸어요 — 다음 회차에 다시 해요. 내일도 이 알림이 오면 데스크에서 올려 주세요`);
      }
    }

    // 8) 락커 · 운동복 날짜 맞추기(12/30) — 결제 · 홀딩을 다 넣은 뒤에 읽어야 방금 넣은 것까지 맞다
    if (rentalDue) note = [note, await rentalStep(db, broj, rental, notifyLines)].filter(Boolean).join(" · ") || null;

    // 9) 자체 점검(저장 없음) — 고친 뒤 원격으로(DB selftest_at) · 일요일 밤마다. 브로제이 화면이 바뀐 것을 결제가 오기 전에 안다
    //   had = 이 회차가 처음에 받은 할 일 — 그 뒤에 온 결제가 있으면 점검을 바로 비켜 준다(12/30: 점검 시작 때 다시 읽어, 그사이 온 결제가 섞여 5~10분 기다렸다)
    if (checkupDue) note = [note, await checkup(db, broj, notifyLines, new Set(workIds(q)))].filter(Boolean).join(" · ");
    return 0;
  } catch (e) {
    note = `멈춤: ${String(e.message).slice(0, 200)}`;
    log("오류:", e.message);
    if (broj) await broj.shot("오류");
    notifyLines.push(`브로제이 자동 입력이 중간에 멈췄어요 — ${String(e.message).slice(0, 80)}`);
    code = 1;
    return code;
  } finally {
    // 10) 회차 기록 · 알림이 먼저 — 크롬 닫기나 사진 지우기에서 막혀도 기록과 알림은 나간다(12/30 — 순서가 거꾸로라 막히면 아무도 몰랐다)
    if (runId) {
      const failNote = [note, res.failed.length ? `실패: ${res.failed.join(" · ")}` : null].filter(Boolean).join(" · ") || null;
      await sure(() => db.runFinish(runId, finishCounts(res), failNote)).catch((e) => log("run_finish 실패:", e.message));
    }
    // 12/18 대표님 「크롬으로 해도 안 된 거야?」: 실패 알림만 가고 클로드 크롬 대타가 1분 뒤 끝낸 일을 몰랐다 →
    //   넘김이 있는 회차면 실패 줄을 「클로드 크롬이 이어서」로 쓴다(끝나면 broj_run_finish 가 「해결」 알림)
    for (const text of packNotices([...summaryParts(res, { handoff }), ...notifyLines])) {
      if (DRY) { log("시험 요약:", text); continue; }
      const sent = await db.notify("🥊 브로제이 자동 입력", text).catch(() => false);
      log(sent ? "알림 보냄" : "알림 못 보냄(앱 기록에만):", text);
    }
    if (broj) await broj.close().catch((e) => log("크롬 닫기 실패:", e.message));
    try { rmSync(cfg.photoDir, { recursive: true, force: true }); } catch (e) { log("사진 폴더 못 지움:", e.message); }
    prune();
    lock.free();
    log("끝 · 로그:", log.file);
  }
}

/** 할 일 목록의 결제 · 홀딩 번호들 */
const workIds = (q) => [...(q?.orders ?? []).map((o) => o.order_id), ...(q?.holds ?? []).map((h) => h.request_id)];

/** 환불 기록은 로봇이 넣지 않는다 — 데스크에 하루 한 번만 부탁한다 */
function askRefunds(s, notifyLines) {
  if (!s.refunds.length || cfg.refundMode === "auto" || !onceADay(`refund:${s.refunds.map((r) => r.order_id).sort().join(",")}`)) return;
  notifyLines.push(`브로제이 환불 기록 ${s.refunds.length}건 — 로봇은 환불을 넣지 않아요. 데스크에서 환불하고 「브로제이」 칸에서 「데스크가 환불했어요」를 눌러 주세요`);
}

/** 오래된 화면 사진 · 로그 지우기 — 화면 사진에는 회원 이름 · 번호가 보인다(12/30: 지우는 곳이 없어 계속 쌓였다) */
function prune() {
  for (const [dir, days, name] of [[cfg.shotDir, 14, /\.png$/], [cfg.logDir, 60, /^run-\d{8}-\d{4}\.log$/]]) {
    let n = 0;
    try {
      for (const f of readdirSync(dir)) {
        const at = join(dir, f);
        if (name.test(f) && Date.now() - statSync(at).mtimeMs > days * 86400e3) { rmSync(at, { force: true }); n += 1; }
      }
    } catch { /* 폴더가 아직 없음 */ }
    if (n) log(`오래된 파일 지움: ${n}개(${days}일 지난 것)`);
  }
}

const readShapes = () => JSON.parse(readFileSync(new URL("../test/probe-shapes.json", import.meta.url), "utf8")).shapes;

/** 회차 끝의 자체 점검 → 실행 기록에 남길 한 줄. 막힌 곳이 있으면 휴대폰으로 알린다 */
async function checkup(db, broj, notifyLines, had) {
  // 점검하는 사이 새 결제 · 홀딩이 오면 멈추고 끝낸다 → 1분 안에 문지기가 새 회차를 부른다
  const stop = async () => workIds(await db.entryPending().catch(() => null)).some((x) => !had.has(x));
  try {
    const r = await selfTest(broj, { log, shapes: readShapes(), setAllOptions, homeDir: cfg.homeDir, stop });
    const names = r.out.filter((x) => !x.ok).map((x) => x.name);
    if (names.length) notifyLines.push(checkupNotice(names.length));
    return `자체 점검 ${r.out.length - r.bad}/${r.out.length} 통과${names.length ? `(막힘: ${names.join(" · ")})` : ""}${r.again.length ? ` · 두 번째에 된 것: ${r.again.join(" · ")}` : ""}${r.stopped ? " · 새 할 일이 와서 도중에 멈춤" : ""}`;
  } catch (e) {
    log("자체 점검 못 함:", e.message);
    notifyLines.push(`브로제이 화면 점검을 못 했어요 — ${String(e.message).slice(0, 80)}`);
    return `자체 점검 못 함: ${String(e.message).slice(0, 80)}`;
  }
}

/** 저장 없는 전체 점검(--selftest · selftest.mjs) */
async function runSelfTest() {
  const shapes = readShapes();
  const b = await Broj.open(cfg, log, { headless: SHOW ? false : cfg.headless });
  try {
    if (!(await b.isLoggedIn())) { log("브로제이 로그인 풀림 — npm run login"); return 1; }
    const r = await selfTest(b, { log, shapes, setAllOptions, only: STEPS, homeDir: cfg.homeDir });
    return r.bad ? 1 : 0;
  } finally {
    await b.close();
  }
}

/** 양도 화면 시험 — 기존 두 고객으로 ①~④(사유)까지 · 마지막 「양도하기」는 누르지 않음(저장 · 기록 없음) */
async function probeTransfer(fromPhone, toPhone) {
  if (toPhone.length < 10) { log("양도 시험: --probe-transfer=양도인번호:양수인번호"); return 1; }
  const t = {
    request_id: "probe", member: { name: "", phone: fromPhone }, to: { name: "", phone: toPhone },
    memo: "로봇 시험(저장 안 함) · 양도 창 확인",
  };
  const b = await Broj.open(cfg, log, { headless: SHOW ? false : cfg.headless });
  try {
    if (!(await b.isLoggedIn())) { log("브로제이 로그인 풀림 — npm run login"); return 1; }
    const res = newResult();
    await transferOne(null, b, t, res);
    log("양도 시험 결과:", JSON.stringify({ desk: res.desk, failed: res.failed, skipped: res.skipped }));
    return res.failed.length || res.desk.length ? 1 : 0;
  } finally {
    await b.close();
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
    const c = found.cust;
    log("고객 정보:", c ? { 데이터: "읽음", 누적결제: c.totalPaid != null, 이용권: c.tickets.map((t) => `${t.type} ${t.start}~${t.end} ${t.status}`).slice(0, 8) } : "데이터 없음(화면 글 방식)");
    await saleOne(null, b, job, newResult());
    return 0;
  } finally {
    await b.close();
  }
}

async function refundOne(db, broj, r, res) {
  try {
    const out = await broj.recordRefund(r);
    if (out.desk || out.failed) log("환불 기록 막힘:", out.desk ?? out.failed);
    if (out.done) { await db.entryMark(r.order_id, "refund_done", out.done); res.refunds += 1; }
    else if (out.desk) { await db.entryMark(r.order_id, "refund_desk", out.desk); res.desk.push(`환불 ${won(r.amount)}원 ${out.desk}`); }
    else { await db.entryMark(r.order_id, "refund_failed", out.failed); res.failed.push(`환불 ${won(r.amount)}원`); }
  } catch (e) {
    await broj.page.keyboard.press("Escape").catch(() => {});
    await db.entryMark(r.order_id, "refund_failed", String(e.message).slice(0, 200)).catch(() => {});
    res.failed.push(`환불 ${won(r.amount)}원`);
  } finally {
    // 주문 창 · 환불 창이 남지 않게(12/17 — 건마다 깨끗한 화면)
    await broj.resetPage().catch(() => {});
  }
}

/**
 * 실제 주문 모양 시험(--probe-all) — 그 번호의 기존 고객 판매 창에서 모양마다: 상품 담기 → 옵션(개월 수 · 이용일 · 할인) →
 * 장바구니 확인 → 결제 창(결제일 · 결제채널 · 카드사 · 승인번호 · 메모 · 총 결제금액)까지 채우고 닫는다.
 * 결제 · 고객 등록 · DB 기록 · 알림 없음. 모양마다 깨끗한 화면에서(resetPage).
 */
async function probeAll(phone) {
  const all = readShapes();
  const shapes = PROBE_SHAPES.length ? all.filter((x) => PROBE_SHAPES.includes(x.key)) : all;
  if (!shapes.length) { log("시험할 모양이 없음:", PROBE_SHAPES.join(",")); return 1; }
  const b = await Broj.open(cfg, log, { headless: SHOW ? false : cfg.headless });
  const out = [];
  try {
    if (!(await b.isLoggedIn())) { log("브로제이 로그인 풀림 — npm run login"); return 1; }
    for (const shape of shapes) {
      const job = shapeToJob(shape, { phone }, new Date());
      const t0 = Date.now();
      try {
        log(`[모양 시험] ${shape.key} — ${shape.what}`);
        const found = await b.searchCustomer(phone);
        if (found.count !== 1) throw new BrojError("시험", `검색 수 ${found.count} — 고객이 딱 1명인 번호로`);
        await b.openSale(found, phone, "");
        for (const l of job.lines) await b.addLine(l);
        await setAllOptions(b, job);
        await b.checkCart(job);
        await b.pay(job, { dryRun: true });
        out.push({ key: shape.key, ok: true, sec: Math.round((Date.now() - t0) / 1000), note: job.checks.join(" · ") });
      } catch (e) {
        await b.shot(`모양시험-${shape.key}`);
        out.push({ key: shape.key, ok: false, sec: Math.round((Date.now() - t0) / 1000), note: String(e.message).slice(0, 160) });
      } finally {
        await b.closeSale().catch(() => {});
        await b.resetPage().catch(() => {});
      }
    }
  } finally {
    await b.close();
  }
  for (const r of out) log(`${r.ok ? "✓" : "✗"} ${r.key} (${r.sec}초)${r.note ? ` — ${r.note}` : ""}`);
  const bad = out.filter((r) => !r.ok).length;
  log(`모양 시험 끝: ${out.length - bad}/${out.length} 통과 · 결제 · 기록 없음`);
  return bad ? 1 : 0;
}

/** 환불 시험(--probe-refund) — 주문 창에서 판매 거래 줄 고르기 · 「환불」 단추 확인까지(누르지 않음) */
async function probeRefund(phone) {
  const b = await Broj.open(cfg, log, { headless: SHOW ? false : cfg.headless });
  try {
    if (!(await b.isLoggedIn())) { log("브로제이 로그인 풀림 — npm run login"); return 1; }
    const needle = PROBE_NEEDLE || "클로드 자동 입력";
    // 금액은 주문 줄에서 읽는다(이번 달 · needle 이 든 주문 하나)
    const o = await b.openOrderWindow(phone, needle, "환불 시험");
    if (o.desk) { log("환불 시험 막힘:", o.desk); return 1; }
    const rows = await o.grid.locator(".ag-center-cols-container [role=row]").evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, " ")));
    log("거래내역 줄:", rows.map((t) => t.slice(0, 80)));
    const sale = rows.find((t) => / 판매 /.test(` ${t} `));
    const amount = sale ? Number((/ (\d{1,3}(?:,\d{3})+) /.exec(` ${sale} `) ?? [])[1]?.replace(/,/g, "") ?? 0) : 0;
    await b.resetPage();
    const r = await b.recordRefund({ phone, needle, amount }, { probe: true });
    log("환불 시험:", r.probe ?? r.desk ?? r.done ?? r.failed);
    return r.probe ? 0 : 1;
  } finally {
    await b.resetPage().catch(() => {});
    await b.close();
  }
}

/** 사진 시험(--probe-photo) — 옆 창 사진 칸까지(올리지 않음) */
async function probePhoto(phone) {
  const b = await Broj.open(cfg, log, { headless: SHOW ? false : cfg.headless });
  try {
    if (!(await b.isLoggedIn())) { log("브로제이 로그인 풀림 — npm run login"); return 1; }
    const found = await b.searchCustomer(phone);
    if (found.count !== 1) { log("사진 시험: 검색 수", found.count); return 1; }
    log("사진 시험:", await b.photoProbe(found, phone));
    return 0;
  } finally {
    await b.close();
  }
}

/** 락커 · 대여권 목록 읽기 시험(--probe-lists) — 줄 수 · 상태만 찍는다(이름 · 번호 없음 · 아무 데도 보내지 않음) */
async function probeLists() {
  const b = await Broj.open(cfg, log, { headless: SHOW ? false : cfg.headless });
  try {
    if (!(await b.isLoggedIn())) { log("브로제이 로그인 풀림 — npm run login"); return 1; }
    const t0 = Date.now();
    const lockers = await b.readList("/customer/locker", "lockers", "lockersCount");
    const rentals = await b.readList("/customer/rental", "rentals", "rentalsCount");
    const count = (list, k) => list.reduce((o, r) => ({ ...o, [r[k]]: (o[r[k]] ?? 0) + 1 }), {});
    const rows = rentalRows(lockers, rentals);
    log("목록 읽기 시험:", {
      초: Math.round((Date.now() - t0) / 1000), 락커: lockers.length, 락커상태: count(lockers, "rental_status"), 대여권: rentals.length, 대여권상태: count(rentals, "ticket_status"),
      번호: rows.length, 락커이용중: rows.filter((r) => r.locker_live).length, 락커번호: rows.filter((r) => r.locker_no).length, 운동복이용중: rows.filter((r) => r.wear_live).length,
    });
    return 0;
  } finally {
    await b.close();
  }
}

/** 출입문 사진 올리기 · 지우기 요청 — 돌려줌: 못 올린 장 수(앱 실행 기록에 남긴다) */
async function photoWork(db, broj, s, res, notifyLines) {
  let bad = 0;
  mkdirSync(cfg.photoDir, { recursive: true });
  for (const p of s.photos) {
    const file = join(cfg.photoDir, `${last4(p.r_phone)}.jpg`);
    try {
      writeFileSync(file, Buffer.from(p.r_photo_b64, "base64"));
      await broj.resetPage(); // 앞 회원의 옆 창이 남은 채로 올리지 않게(12/30)
      const found = await broj.searchCustomer(p.r_phone);
      if (found.count !== 1) { log("사진: 브로제이에 아직 고객이 없거나 여러 명 — 다음 회차", last4(p.r_phone)); continue; }
      await broj.uploadPhoto(found, p.r_phone, file);
      const ok = await db.photoUploaded(p.r_user_id);
      if (ok?.ok !== false) res.photos += 1;
    } catch (e) {
      bad += 1;
      log("사진 막힘:", e.message);
    } finally {
      rmSync(file, { force: true });
    }
  }
  for (const p of s.withdraws) {
    try {
      await broj.resetPage();
      const found = await broj.searchCustomer(p.r_phone);
      if (found.count !== 1) continue;
      if (await broj.removePhoto(found, p.r_phone)) await db.photoWithdrawDone(p.r_user_id);
      else if (onceADay(`photo-withdraw:${p.r_user_id}`)) notifyLines.push(`출입문 사진 지우기 요청 ${maskName(p.r_name)} — 브로제이에서 손으로 지워 주세요`);
    } catch (e) {
      log("사진 지우기 막힘:", e.message);
    }
  }
  return bad;
}

main().then((code) => process.exit(code ?? 0)).catch((e) => {
  log("시작 실패:", e.message);
  lock.free();
  process.exit(2);
});

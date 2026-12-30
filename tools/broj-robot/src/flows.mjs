// 한 건씩 넣는 흐름(판매 · 홀딩 · 양도 · 데스크 기록 · 락커/운동복 날짜) — 2026-12-30 run.mjs 에서 떼어 냄.
// 화면(broj) · 앱 DB(db)를 밖에서 받아, 가짜 화면 · 가짜 DB 로 사고 상황을 그대로 시험할 수 있다(test/flows.test.mjs):
//   결제 단추 뒤 화면이 멈춤 · DB 기록이 끊김 · 데스크가 먼저 넣음 · 세 번째 실패 …
// 지키는 것: ① 결제 단추를 누른 건은 브로제이가 「없다」고 할 때만 다시 넣는다 ② 모르면 사람이 보게 데스크로 ③ 건마다 기록은 한 번.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BrojError } from "./broj.mjs";
import { coverage, liveMemberships, rentalRows } from "./tap.mjs";
import {
  ASK, carryAsk, deskTwin, doneNote, errMore, errText, existingCoverage, findOrder, followOn, holdNote, kstDay, kwsaAgain, last4, maskName, mmdd, monthsBack, nearPass,
  otherName, otherPayment, passOverlap, SAFETY_STOP, sameSales, scrub, transferNote, unseen, won,
} from "./plan.mjs";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** DB 기록은 잠깐 끊겨도 다시 한다(1 · 3 · 8초 뒤) — 결제한 뒤 기록이 빠지면 다음 회차가 또 넣는다(12/30) */
export async function sure(fn, waits = [0, 1000, 3000, 8000]) {
  let last = null;
  for (const ms of waits) {
    if (ms) await wait(ms);
    try {
      const r = await fn();
      // 앞에서 끊긴 요청이 사실은 적혀 있었다 → 두 번째는 「이미 적힘」(ok:false)으로 온다. 겹친 것이 아니다(12/30)
      return last && r?.ok === false ? { ...r, ok: true, again: true } : r;
    } catch (e) {
      last = e;
      if (e?.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429) break; // 다시 해도 같은 거절
    }
  }
  throw last;
}

/** 결제를 넣은 뒤 사람이 해야 하는 확인(이용횟수 · 증정 · 강사 · 카드사 …) — 기록에만 남기면 아무도 못 본다(12/30) */
const todoChecks = (checks) => (checks ?? []).filter((c) => !String(c).startsWith("네이버 예약자"));

/**
 * expired = 회차가 너무 길어졌나(노트북이 잠들었다 깸) — 그사이 다른 로봇이 같은 결제를 넣었을 수 있어 결제 단추를 누르지 않는다(12/31)
 * @param {{ log: Function, journal: { get, put, done }, dry?: boolean, sleep?: (ms: number) => Promise<void>, waits?: number[], now?: () => Date, expired?: () => boolean }} env
 */
export function makeFlows({ log, journal, dry: DRY = false, sleep = wait, waits, now = () => new Date(), expired = () => false } = {}) {
  const keep = (fn) => sure(fn, waits);
  /** 실패로 적을 때 — 두 번 넣을까 봐 멈춘 것이면 클로드 크롬 대타에게 넘긴다고 말하지 않는다(DB 도 넘기지 않는다) */
  const safety = (res, text) => { if (SAFETY_STOP.test(String(text))) res.noHandoff = true; };
  /**
   * 같은 회차에서 한 번 더 해 볼까(12/30) — 저장 단추를 누르기 전에 막힌 것만. 넣은 것이 없으니 처음부터 다시 확인하며 하면 된다.
   * 노트북이 잠깐 바쁘면 창이 늦게 떠 막힌다: 예전엔 20분 뒤에야 다시 하거나 클로드 크롬을 불렀다.
   * 안 하는 것: 시험 · 두 번째 · 데스크 몫 · 단추를 누른 뒤(pressed) · 새 고객 등록을 누른 뒤(later) · 크롬이 닫힘
   */
  const once = (e, again, broj) => !DRY && !again && !e?.desk && !e?.pressed && !e?.later && !broj.dead;

  /** 홀딩 한 건(문서 82 5-5) — 고객 찾기 → 고객 창 → 홀딩 표에 이미 있나 → 홀딩 창 → 기록 */
  async function holdOne(db, broj, h, res, again = false) {
    const who = maskName(h.member?.name);
    const mark = (status, note, customer = null, detail = null) =>
      DRY ? Promise.resolve(log(`[시험] 기록 안 함: hold ${status} ${note}`)) : keep(() => db.holdMark(h.request_id, status, note, customer, detail));
    log(`홀딩 ${who}(${last4(h.member?.phone)}) 시작 · ${h.kind_label} ${h.days}일 ${h.start}~${h.end}`);
    try {
      const found = await broj.searchCustomer(h.member?.phone);
      if (found.count === 0) { await mark("desk", "브로제이에 고객이 없음"); res.desk.push(`홀딩 ${who} 브로제이에 고객 없음`); return; }
      if (found.count !== 1) { await mark("desk", `같은 번호 고객이 ${found.count}명`); res.desk.push(`홀딩 ${who} 같은 번호 ${found.count}명`); return; }
      const customer = `${broj.nameOf(found, h.member?.name)} · ${last4(h.member?.phone)}`;
      await broj.openCustomer(found, h.member?.phone);
      // 수강권이 둘(이용 중 + 예정)이면 뒤 것까지 같이 밀리는지 홀딩 창에서 확인한다(12/30 · plan.holdPreview)
      const r = await broj.hold(h, { dryRun: DRY, passes: liveMemberships(found.cust).length });
      if (r.already) {
        await mark("skipped", `홀딩 표에 같은 시작일 ${h.start} · ${h.days}일 줄이 이미 있음`, customer);
        res.skipped += 1;
        res.osSync = true; // 데스크가 먼저 넣었거나, 넣고 나서 기록만 끊긴 것 — 앱 수강권 끝이 밤까지 옛 날짜로 남지 않게 명부를 맞춘다(12/30)
        return;
      }
      const note = holdNote(h, r.items, r.mem);
      if (DRY) { log(`[시험] 홀딩 ${who} 사유까지 맞음 — 저장은 안 함 · ${note}`); return; }
      // 앱이 계산한 끝과 다르면 알린다(기록은 그대로 — 앱 날짜는 곧 브로제이 쪽으로 맞춰진다)
      const appEnd = String(h.app?.membership_end ?? "").slice(0, 10);
      // 밤에 승인한 홀딩은 그사이 명부 맞추기가 앱 끝을 홀딩 전 날로 되돌려 놓는다 — 그건 다른 것이 아니다(이 회차 끝에 다시 맞춰진다)
      const gap = appEnd && r.mem?.newEnd && appEnd !== r.mem.newEnd && appEnd !== r.mem.end;
      const saved = await mark("done", gap ? `${note} · 앱 끝 ${appEnd} 과 다름` : note, customer, { items: r.items, ends: r.ends ?? {} });
      if (gap) res.extra.push(`확인: 홀딩 ${who} 수강권 끝이 앱 ${mmdd(appEnd)} · 브로제이 ${mmdd(r.mem.newEnd)}`);
      if (saved?.ok === false) res.extra.push(`확인 필요: 홀딩 ${who} 두 번 들어갔을 수 있어요`);
      if (otherName(h.member?.name, found.cust?.name)) res.extra.push(`확인 필요: 홀딩한 앱 회원은 ${who}인데 브로제이의 이 번호 고객은 ${maskName(found.cust.name)} — 맞는 분에게 들어갔는지 봐 주세요`);
      res.holds.push(`${who} ${h.kind_label} ${h.days}일 ${h.start.slice(5).replace("-", "/")}~${h.end.slice(5).replace("-", "/")}`);
    } catch (e) {
      const msg = errText(e).slice(0, 160);
      log(`홀딩 ${who} 막힘: ${msg}`, errMore(e, [h.member?.name]));
      await broj.shot("막힘-홀딩");
      if (e.maybeDone) {
        // 「홀딩하기」를 누른 뒤에 막힘 → 수강권 끝 날짜가 늘었는지로 확인(12/30 — 예전엔 확인 없이 「넣음 · 확인 필요」로 적었다)
        const seen = await holdLanded(broj, h, e.mem);
        if (seen) {
          await mark("done", `${holdNote(h, e.items ?? ["membership"], e.mem)} · 완료 화면은 못 봤지만 수강권 끝 날짜로 확인`, null, { items: e.items ?? [], ends: e.ends ?? {} });
          res.holds.push(`${who} ${h.kind_label} ${h.days}일 ${h.start.slice(5).replace("-", "/")}~${h.end.slice(5).replace("-", "/")}`);
        } else {
          await mark("desk", `홀딩 단추까지 눌렀는데 들어갔는지 확인 못 함 — 브로제이에서 확인해 주세요 · ${msg}`);
          res.desk.push(`홀딩 ${who} 들어갔는지 확인 필요`);
        }
      } else if (e.desk) {
        await mark("desk", msg);
        res.desk.push(`홀딩 ${who} ${msg}`);
      } else if (once(e, again, broj)) {
        log(`홀딩 ${who} 한 번 더 해 봄`);
        await broj.resetPage().catch(() => {});
        await holdOne(db, broj, h, res, true);
      } else {
        await mark("failed", msg);
        safety(res, msg);
        if (Number(h.attempts ?? 0) >= 2) res.desk.push(`홀딩 ${who} 3번 실패 — 데스크에서 넣어 주세요`); // DB 가 3번째 실패를 desk 로 바꾼다
        else res.failed.push(`홀딩 ${who}`);
      }
    } finally {
      // 남은 창을 다 닫고 고객 목록으로
      await broj.resetPage().catch(() => {});
    }
  }

  /** 홀딩 단추를 누른 뒤 — 수강권 끝이 계산한 새 끝으로 바뀌었나(고객 정보에서) */
  async function holdLanded(broj, h, mem) {
    if (!mem?.newEnd) return false;
    try {
      await broj.resetPage();
      for (let i = 0; i < 2; i += 1) {
        if (i) await sleep(2000);
        const f = await broj.searchCustomer(h.member?.phone);
        if (f.cust?.tickets.some((t) => t.type === "멤버십" && t.end === mem.newEnd)) return true;
      }
    } catch (e) {
      log("홀딩 확인 못 함:", e.message);
    }
    return false;
  }

  /**
   * 양도 한 건(12/17) — 받는 분을 먼저 번호로 찾고(브로제이에 없거나 여러 명이면 데스크) → 양도하는 회원 고객 창 → 양도 창 4단계 → 기록.
   * 양도 비용은 0원(수수료는 데스크에서 따로 — 알림에 적는다).
   */
  async function transferOne(db, broj, t, res) {
    const who = maskName(t.member?.name);
    const mark = (status, note, customer = null, detail = null) =>
      DRY ? Promise.resolve(log(`[시험] 기록 안 함: transfer ${status} ${note}`)) : keep(() => db.transferMark(t.request_id, status, note, customer, detail));
    log(`양도 ${who}(${last4(t.member?.phone)}) → ${maskName(t.to?.name)}(${last4(t.to?.phone)}) 시작`);
    try {
      const to = await broj.searchCustomer(t.to?.phone);
      if (to.count === 0) { await mark("desk", "받는 분이 브로제이에 없음 — 고객 등록 뒤 데스크에서 양도"); res.desk.push(`양도 ${who} 받는 분 브로제이에 없음`); return; }
      if (to.count !== 1) { await mark("desk", `받는 분 번호 고객이 ${to.count}명`); res.desk.push(`양도 ${who} 받는 분 같은 번호 ${to.count}명`); return; }
      const toName = broj.nameOf(to, t.to?.name);
      const found = await broj.searchCustomer(t.member?.phone);
      if (found.count === 0) { await mark("desk", "양도하는 회원이 브로제이에 없음"); res.desk.push(`양도 ${who} 브로제이에 고객 없음`); return; }
      if (found.count !== 1) { await mark("desk", `같은 번호 고객이 ${found.count}명`); res.desk.push(`양도 ${who} 같은 번호 ${found.count}명`); return; }
      const customer = `${broj.nameOf(found, t.member?.name)} · ${last4(t.member?.phone)} → ${toName} · ${last4(t.to?.phone)}`;
      await broj.openCustomer(found, t.member?.phone);
      const r = await broj.transfer(t, { toName, dryRun: DRY });
      if (r.already) {
        await mark("skipped", `양도 표에 오늘 ${toName} 님 줄이 이미 있음`, customer);
        res.skipped += 1;
        return;
      }
      const note = transferNote(t, r.items, toName);
      if (DRY) { log(`[시험] 양도 ${who} 사유까지 맞음 — 저장은 안 함 · ${note}`); return; }
      await mark("done", note, customer, { items: r.items });
      res.transfers.push(`${who} → ${maskName(toName)} ${r.items.map((i) => `${i.days}일`).join("+")}`);
    } catch (e) {
      const msg = errText(e).slice(0, 160);
      log(`양도 ${who} 막힘: ${msg}`, errMore(e, [t.member?.name, t.to?.name]));
      await broj.shot("막힘-양도");
      if (e.maybeDone) {
        // 「양도하기」를 누른 뒤 모름 — 「끝」으로 적으면 안 된 양도가 끝난 것으로 보이고, 「실패」로 적으면 또 넘긴다 → 사람이 본다(12/31)
        await mark("desk", `양도 단추까지 눌렀는데 들어갔는지 확인 못 함 — 브로제이 양도 표를 확인해 주세요 · ${msg}`);
        res.desk.push(`양도 ${who} 들어갔는지 확인 필요`);
      } else if (e.desk) {
        await mark("desk", msg);
        res.desk.push(`양도 ${who} ${msg}`);
      } else {
        await mark("failed", msg);
        safety(res, msg);
        res.failed.push(`양도 ${who}`);
      }
    } finally {
      await broj.resetPage().catch(() => {});
    }
  }

  /**
   * 크롬 없이 하는 기록 — 취소 알림 · 데스크 몫.
   * 한 줄의 기록이 거절돼도 나머지와 뒤의 결제까지 멈추지 않는다(12/31 — 이상한 줄 하나에 그 회차 결제가 모두 섰다). DB 가 끊긴 것이면 멈춘다.
   */
  async function deskWork(db, s, res, notifyLines) {
    const rows = async (list, what, one) => {
      for (const x of list ?? []) {
        try {
          await one(x);
        } catch (e) {
          if (!(e?.status >= 400 && e.status < 500)) throw e;
          log(`${what} 기록을 DB 가 안 받음:`, scrub(e.message).slice(0, 160));
          res.extra.push(`확인 필요: ${what} 한 건을 앱에 못 적었어요`);
        }
      }
    };
    await rows(s.cancels, "취소 알림", async (c) => {
      const r = await keep(() => db.entryMark(c.order_id, "cancel_noticed", `${maskName(c.customer)} · ${won(c.amount)}원 · ${c.paid_at}`));
      // 로봇은 환불을 넣지 않는다(환불 시험 전) — 예전 글은 「브로제이 환불 진행」을 누르라고 했는데, 눌러도 아무도 환불하지 않았다(12/30)
      if (r?.refund_mode === "confirm") notifyLines.push(`앱 결제 취소 ${maskName(c.customer)} ${won(c.amount)}원 — 데스크에서 브로제이 환불을 하고, 마이복서153 「브로제이」 칸에서 「데스크가 환불했어요」를 눌러 주세요`);
      else if (r?.refund_mode === "off") notifyLines.push(`앱 결제 취소 ${maskName(c.customer)} ${won(c.amount)}원 — 브로제이에 넣어 둔 결제면 데스크에서 환불 기록을 해 주세요`);
    });
    /**
     * 데스크 몫 한 줄. 까닭이 「넣을 내용을 못 만듦」이면 실패로 적는다 — 계획 함수가 잠깐 깨진 사이의 결제가 모두 데스크로 굳어,
     * 함수를 고쳐도 하나도 안 돌아왔다(12/31). 세 번(한 시간쯤) 못 만들면 그때 데스크로.
     */
    const give = async (x, why, who, mark) => {
      if (/못 만듦/.test(why) && Number(x.attempts ?? 0) < 2) {
        await keep(() => mark("failed", why));
        safety(res, why);
        res.failed.push(`${who} ${why}`.slice(0, 80));
        return;
      }
      await keep(() => mark("desk", why));
      res.desk.push(`${who} ${why}`);
    };
    await rows(s.orderDesk, "앱 결제", (o) => give(o, o.desk.join(" · "), maskName(o.member?.name), (st, why) => db.entryMark(o.order_id, st, why)));
    await rows(s.naverDesk, "네이버 결제", async (r) => {
      const why = r.desk.join(" · ");
      await keep(() => db.naverMark(r.id, "desk", why));
      res.desk.push(`네이버 ${maskName(r.member?.name)} ${why}`);
    });
    await rows(s.holdDesk, "홀딩", (h) => give(h, (h.desk ?? []).join(" · "), `홀딩 ${maskName(h.member?.name)}`, (st, why) => db.holdMark(h.request_id, st, why)));
    await rows(s.transferDesk, "양도", (t) => give(t, (t.desk ?? []).join(" · "), `양도 ${maskName(t.member?.name)}`, (st, why) => db.transferMark(t.request_id, st, why)));
    await rows(s.kwsaDesk, "진흥회", async (r) => {
      await keep(() => db.kwsaMark(r.phone, "desk", "성별 없음 — 명단에서 빼고 성별을 골라 다시 넣어 주세요"));
      res.desk.push(`진흥회 ${maskName(r.name)} 성별 없음`);
    });
  }

  /**
   * 출입문 사진 올리기 · 지우기 요청 — 돌려줌: 못 올린 장 수(앱 실행 기록에 남긴다).
   * 12/31: 지워 달라는데 브로제이에 남는 길을 막음 — ① 올리는 사이 회원이 지움 ② 그 번호 고객이 없거나 둘 ③ 데스크가 이미 지웠는데 요청이 안 닫힘
   *   onceADay(key) 하루 한 번 · onceEver(key) 한 번만
   */
  async function photoWork(db, broj, s, res, notifyLines, { dir, onceADay = () => true, onceEver = () => true }) {
    let bad = 0;
    const withdraws = [...(s.withdraws ?? [])];
    mkdirSync(dir, { recursive: true });
    for (const p of s.photos ?? []) {
      const who = maskName(p.r_name);
      const file = join(dir, `${last4(p.r_phone)}.jpg`);
      try {
        writeFileSync(file, Buffer.from(p.r_photo_b64, "base64"));
        await broj.resetPage(); // 앞 회원의 옆 창이 남은 채로 올리지 않게(12/30)
        const found = await broj.searchCustomer(p.r_phone);
        if (found.count !== 1) {
          log("사진: 브로제이에 아직 고객이 없거나 여러 명 — 다음 회차", last4(p.r_phone));
          // 사진은 14일이 지나면 저절로 지워진다 — 회원 화면은 그동안 「등록하고 있어요」인데 아무도 몰랐다(12/31)
          const days = Math.floor((now().getTime() - Date.parse(p.r_sent_at ?? "")) / 86400e3);
          const why = found.count ? `이 번호 고객이 ${found.count}명이라` : "이 번호 고객이 없어서";
          if (days >= 10 ? onceEver(`photo-none-last:${p.r_user_id}`) : days >= 2 && onceEver(`photo-none:${p.r_user_id}`)) {
            notifyLines.push(`출입문 사진 ${who} — 브로제이에 ${why} ${days}일째 못 올렸어요. 데스크에서 번호를 확인해 주세요(14일이 지나면 사진이 저절로 지워져요)`);
          }
          continue;
        }
        await broj.uploadPhoto(found, p.r_phone, file);
        const ok = await keep(() => db.photoUploaded(p.r_user_id, p.r_sent_at ?? null));
        if (ok?.ok !== false) res.photos += 1;
        else {
          // 올리는 사이 회원이 지웠으면(gone · withdrawn) 방금 올린 것을 바로 지운다 · 새로 찍어 보냈으면(changed) 다음 회차에 새것을 올린다
          log("사진: 올리는 사이 바뀜 —", ok.why ?? "?");
          if (ok.why === "gone" || ok.why === "withdrawn") withdraws.push(p);
        }
      } catch (e) {
        bad += 1;
        log("사진 막힘:", errText(e), errMore(e, [p.r_name]));
      } finally {
        rmSync(file, { force: true });
      }
    }
    const did = new Set();
    for (const p of withdraws) {
      if (did.has(p.r_user_id)) continue;
      did.add(p.r_user_id);
      const ask = (why, once = onceADay(`photo-withdraw:${p.r_user_id}`)) => { if (once) notifyLines.push(`출입문 사진 지우기 요청 ${maskName(p.r_name)} — ${why}`); };
      try {
        await broj.resetPage();
        const found = await broj.searchCustomer(p.r_phone);
        if (found.count !== 1) {
          log(`사진 지우기: 이 번호 고객 ${found.count}명`, last4(p.r_phone));
          const week = Math.floor(now().getTime() / (7 * 86400e3)); // 못 찾는 분은 날마다가 아니라 한 주에 한 번
          ask(found.count ? `브로제이에 이 번호 고객이 ${found.count}명이에요. 맞는 분 사진을 손으로 지워 주세요` : "브로제이에 이 번호 고객이 없어요. 번호가 바뀐 분이면 그 고객 사진을 손으로 지워 주세요", onceEver(`photo-withdraw:${p.r_user_id}:${week}`));
          continue;
        }
        const gone = found.cust?.photoKnown === true && !found.cust.photo; // 데스크가 손으로 지웠다 → 요청을 끝낸다
        if (gone || (await broj.removePhoto(found, p.r_phone))) await keep(() => db.photoWithdrawDone(p.r_user_id));
        else ask("브로제이에서 손으로 지워 주세요");
      } catch (e) {
        log("사진 지우기 막힘:", errText(e), errMore(e, [p.r_name]));
        ask("브로제이에서 손으로 지워 주세요");
      }
    }
    return bad;
  }

  /** 장바구니 줄마다 옵션 — 같은 상품이 앞에 몇 줄 있었는지(nth)를 같이 넘긴다(12/17: 장바구니에서 이름으로 줄을 찾음) */
  async function setAllOptions(broj, job) {
    const seen = new Map();
    for (let i = 0; i < job.lines.length; i += 1) {
      const l = job.lines[i];
      const nth = seen.get(l.product) ?? 0;
      seen.set(l.product, nth + 1);
      await broj.setOptions(i, l, nth);
    }
  }

  /** 상품 이름 · 기간 한 줄(기록 글) */
  const linesText = (job) => job.lines.map((l) => `${l.product}${l.start ? ` ${l.start}~${l.end ?? ""}` : ""}`).join(" / ");

  /** 수강권이 든 결제인가 — 앱 만료일이 걸려 있어 153OS 명부를 바로 맞춘다 */
  const hasMembership = (job) => job.lines.some((l) => l.type === "멤버십" || l.type === "수강권");

  /**
   * 결제가 브로제이에 정말 들어갔나(12/30) — ① 누적 결제 금액이 이 결제만큼 늘었거나 ② 새 기간이 고객 정보에 보이거나 ③ 매출내역에 이 결제 메모가 있거나.
   * 돌려줌: { ok, how, found, total(마지막에 본 누적 결제) }
   * (예전엔 고객 목록 줄에서 글러브 · 붕대까지 찾다가 — 목록에 안 나오는 상품 — 용품 결제마다 「확인 필요」 헛알림이 갔다: 19건 중 7건)
   */
  async function saleProof(broj, job, before, { tries = 3, back = 0, need = back } = {}) {
    let found = null;
    let total = null;
    try {
      for (let i = 0; i < tries; i += 1) {
        if (i) await sleep(1500);
        found = await broj.searchCustomer(job.member.phone);
        const c = found.cust;
        total = c?.totalPaid ?? null;
        if (before != null && total != null && total === before + Number(job.total)) return { ok: true, how: `누적 결제 ${won(before)} → ${won(total)}원`, found, total };
        if (c && coverage(job.lines, c.tickets) === "all") return { ok: true, how: "새 기간이 고객 정보에 보임", found, total };
        if (!c && found.count === 1) {
          const seen = job.lines.filter((l) => l.start && l.type !== "락커" && l.type !== "예약권");
          if (seen.length && existingCoverage(found.rowText, seen) === "all") return { ok: true, how: "새 기간이 고객 줄에 보임", found, total };
        }
      }
      if (findOrder(await broj.ordersOf(job.member.phone, { back, need }), job)) return { ok: true, how: "매출내역에서 봄", found, total };
      return { ok: false, how: "매출내역에 없음", found, total };
    } catch (e) {
      log("결제 확인 못 함:", String(e.message).slice(0, 120));
      return { ok: false, how: null, found, total }; // how 가 비면 「모름」
    }
  }

  /** 판매 한 건(앱 결제 · 네이버 · 진흥회) — 지시문 5) · 5-2) · 5-4) */
  async function saleOne(db, broj, job, res, again = false) {
    job = { ...job, checks: [...(job.checks ?? [])] }; // 결제 창이 확인할 일을 덧붙인다 — 다시 할 때 두 번 적히지 않게 따로 쓴다(12/30)
    const first = { ...job, checks: [...job.checks] }; // 한 번 더 할 때는 처음 받은 그대로(이어 넣기로 바뀐 날짜가 아니라)
    const phone = job.member.phone;
    const who = `${maskName(job.member.name)}(${last4(phone)})`;
    const tag = job.kind === "kwsa" ? "진흥회" : job.kind === "naver" ? "네이버" : "앱 결제";
    const mark = (status, n, customer = null, detail = null) => (DRY ? Promise.resolve(log(`[시험] 기록 안 함: ${status} ${n}`)) : keep(() => db.markJob(job, status, n, customer, detail)));
    // 노트북 결제 기록 — 지난 회차에 결제 단추까지 눌렀는데 DB 기록이 안 남은 건이면 여기 남아 있다
    const jkey = `${job.kind}:${job.code}`;
    const left = DRY ? null : journal.get(jkey);
    // 매출내역을 몇 달 앞까지 볼까 — 진흥회는 결제한 날이 없다(명단에서 빼고 다음 달에 다시 올리면 앞서 넣은 것을 못 보고 또 넣었다) → 석 달 앞까지.
    //   need = 꼭 봐야 하는 달까지. 진흥회의 먼 달은 「‹」가 한 번 안 눌려도 본 데까지로 판단한다(12/31 — 하나 때문에 이번 달 것까지 버려 또 넣었다)
    const need = monthsBack([job.paidDay, Number(left?.at) > 0 ? kstDay(new Date(Number(left.at))) : null], now());
    const back = job.kind === "kwsa" ? 3 : need;
    const okd = (k) => (job.asked ?? []).includes(k); // 관리자가 그 까닭을 보고 「다시 시도」를 눌렀나
    let found = null;
    let before = null; // 결제 전 누적 결제 금액
    let isNew = false;
    let paid = false;
    let dirty = false; // 판매 창 · 등록 창을 연 채인가 — 깨끗하면 끝에 화면을 또 열지 않는다(12/30 · 한 건에 3초쯤)
    /** 끝난 건 기록 — DB 에 적은 다음에야 노트북 기록을 지운다 */
    const close = async (status, n, customer = null, detail = null) => { const r = await mark(status, n, customer, detail); if (!DRY) journal.done(jkey); return r; };
    // keep: 들어갔는지 모르는 건은 노트북 기록을 지우지 않는다 — 나중에 「다시 시도」를 눌러도 매출부터 확인하게(12/30)
    const toDesk = async (n, short, { keep: hold = false } = {}) => {
      // 앞에서 확인한 까닭도 이어 적는다 — 안 그러면 확인이 둘 필요한 결제는 「다시 시도」를 눌러도 두 까닭 사이를 끝없이 오간다(12/30)
      await (hold ? mark : close)("desk", `${n}${carryAsk(job)}`, found?.count === 1 ? broj.nameOf(found, job.member.name) : null);
      res.desk.push(`${who} ${short ?? n}`);
    };
    // 앱 결제는 관리자 「브로제이」 칸에 단추가 있다 · 진흥회 · 네이버는 없다(데스크가 넣고 그 창에서 표시)
    const app = job.kind === "order";
    const PRESS = app ? "데스크가 먼저 넣은 것이면 「건너뛰기」, 따로 넣어야 하면 「다시 시도」를 눌러 주세요" : "데스크에서 확인해 주세요";
    /** 사람이 할 일(이용횟수 · 증정 · 락카 번호) — 넣은 회차에 말하지 못했으면 나중에 찾은 회차가 말한다 */
    const tellTodo = () => {
      const todo = todoChecks(job.checks);
      if (todo.length) res.extra.push(`해 주실 것(${maskName(job.member.name)}): ${todo.join(" / ")}`);
      if (job.lines.some((l) => l.type === "락커")) res.locker = true;
    };
    const record = async (proof) => {
      const n = doneNote(job, { isNew }) + (broj.lockerReleased ? " · 쓰던 락커 번호가 저절로 붙어 해제(번호는 데스크)" : "") +
        (proof.ok ? ` · 매출 확인됨(${proof.how})` : " · 확인 필요: 결제 완료는 봤는데 매출을 다시 확인하지 못함");
      const customer = `${broj.nameOf(proof.found?.count === 1 ? proof.found : found, job.member.name)} · ${last4(phone)}`;
      const saved = await close("done", n, customer, job.kind === "order" ? { sale_day: job.payDay ?? kstDay(now()), total: job.total } : null);
      // 결제하는 사이 데스크 · 클로드가 먼저 「넣음」으로 적었다 = 같은 결제가 두 번 들어간 신호(12/30 — 예전엔 버리고 「넣음 1건」으로 알렸다)
      if (saved?.ok === false) res.extra.push(`확인 필요: ${who} ${won(job.total)}원이 두 번 들어갔을 수 있어요 — 브로제이 매출을 봐 주세요`);
      tellTodo();
      const line = `${maskName(job.member.name)} ${job.lines.map((l) => l.product.replace(/^153복싱짐\s*/, "")).join("+")} ${won(job.total)}원`;
      (job.kind === "kwsa" ? res.kwsa : job.kind === "naver" ? res.naver : res.done).push(line);
      if (hasMembership(job)) res.osSync = true;
      if (!proof.ok) res.extra.push(`확인 필요: ${who}`);
    };
    try {
      log(`${tag} ${who} 시작 · ${job.lines.map((l) => l.product).join(" / ")} · ${won(job.total)}원${job.attempts ? ` · ${job.attempts + 1}번째` : ""}${left ? " · 지난 회차에 결제 단추까지 누른 건" : ""}`);
      // 매출내역부터 본다(12/30 — 예전엔 다시 시도할 때만): ① 이 결제가 이미 들어갔나 ② 데스크가 손으로 먼저 넣었나.
      //   고객 정보만으로는 글러브 · 붕대를 못 보고, 관리자 「다시 시도」는 시도 수를 0 으로 돌려 확인을 건너뛰었다.
      let orders = null;
      try {
        orders = await broj.ordersOf(phone, { back, need });
      } catch (e) {
        // 처음 보는 결제이고 기간으로 알아볼 수 있는 상품뿐이면 고객 정보만 보고 이어 간다. 아니면 두 번 넣지 않게 멈춘다
        //   진흥회도 멈춘다 — 시작일만 바꿔 다시 올린 분은 기간이 달라 고객 정보로는 못 알아본다(12/31)
        if (job.tried || left || job.kind === "kwsa" || job.lines.some(unseen)) throw e;
        log("매출내역을 못 봐 고객 정보만으로 확인:", scrub(e.message).slice(0, 100));
      }
      found = await broj.searchCustomer(phone);
      if (orders) {
        const had = findOrder(orders, job);
        // 진흥회 명단에서 빼고 시작일만 바꿔 같은 날 다시 넣은 경우 — 돈은 이미 들어갔고 날짜만 다르다
        if (had && job.kind === "kwsa" && found.cust && coverage(job.lines, found.cust.tickets) === "none") {
          await toDesk(`진흥회 3개월이 이미 들어가 있는데 기간이 명단(${job.lines[0].start}~)과 다름 — 데스크에서 날짜만 고쳐 주세요`, "진흥회 기간이 명단과 다름");
          return;
        }
        if (had) {
          await close("done", `매출내역에 이미 있음(${won(had.paid)}원 · ${had.at ?? "?"}) · 프로그램`, `${broj.nameOf(found, job.member.name)} · ${last4(phone)}`);
          res.skipped += 1;
          tellTodo(); // 결제 직후 꺼져 기록 · 알림이 안 나간 건 — 할 일까지 같이 묻히지 않게(12/30)
          if (hasMembership(job)) res.osSync = true;
          if (had.paid !== Number(job.total)) res.extra.push(`확인 필요: ${who} 브로제이 금액 ${won(had.paid)}원 · 앱 ${won(job.total)}원`);
          return;
        }
      }
      if (left && (left.s === "paid" || found.count === 0) && !okd("unknown")) {
        // 결제 완료까지 봤다고 적혀 있는 건 — 매출에 안 보인다고 다시 넣지 않는다. 사람이 보고 「다시 시도」를 누르면 넣는다
        await toDesk(`지난 회차에 결제 단추까지 눌렀는데 ${ASK.unknown} — 브로제이 매출내역에 없으면 「다시 시도」, 있으면 「건너뛰기」를 눌러 주세요`, "들어갔는지 확인 필요", { keep: true });
        return;
      }
      if (found.count >= 2) { await toDesk(`같은 번호 고객이 ${found.count}명`, `같은 번호 ${found.count}명`); return; }
      if (found.count === 1) {
        before = found.cust?.totalPaid ?? null;
        const cover = found.cust ? coverage(job.lines, found.cust.tickets) : existingCoverage(found.rowText, job.lines);
        const again = kwsaAgain(orders, job);
        if (again) { await toDesk(`진흥회 3개월이 이미 들어가 있음(${mmdd(again.at) || "?"}) — 명단에서 빼고 다시 넣은 것이면 데스크에서 날짜만 고쳐 주세요`, "진흥회가 이미 들어가 있음"); return; }
        // 같은 이용권이 산 수만큼 다 보이면 이번 것도 이미 들어 있다(누가 · 얼마에 넣었든) —
        //   「다시 시도」를 누른 뒤 로봇이 넣기 전에 데스크가 손으로 넣은 것, 첫 건은 로봇 · 둘째는 데스크가 넣은 것(12/31)
        const copies = Math.max(1, job.samePaid ?? 0) + 1;
        const allIn = cover === "all" && Boolean(found.cust) && coverage(Array.from({ length: copies }, () => job.lines).flat(), found.cust.tickets) === "all";
        if (cover === "all" && (allIn || !okd("twice"))) { // 「두 번 산 것이 맞다」고 확인한 건은 이미 있어도 넣는다(12/30 — 확인하고 눌러도 「이미 있음」으로 끝나 빠졌다)
          // 같은 상품을 같은 날 또 샀거나 취소하고 다시 산 것 — 보이는 이용권은 앞 결제 것이라 「이미 있음」으로 넘기면 이번 결제가 빠진다(12/30)
          //   매출내역을 못 본 날은 누가 넣은 것인지 알 수 없다 → 넘기지 않고 다음에 다시 본다
          if (!orders) throw new BrojError("매출내역 확인", "같은 이용권이 있는데 누가 넣은 것인지 못 봄 — 다시 볼게요");
          const other = allIn ? null : otherPayment(orders, job);
          if (other) { await toDesk(`같은 상품 · 같은 기간이 ${ASK.twice}(${won(other.paid)}원 · ${mmdd(other.at) || "?"}) — 두 번 산 것인지 데스크에서 확인해 주세요`, "같은 상품을 두 번 결제"); return; }
          // 앱에서 같은 상품을 두 번 샀고 첫 건은 데스크가 넣었다 — 보이는 이용권 · 매출은 첫 건 것이라, 둘째를 「이미 있음」으로 넘기면 조용히 빠진다(12/30)
          const sold = sameSales(orders, job); // 로봇이 넣은 것까지 센다(12/31 — 데스크 것만 세어 「1건」이라고 틀리게 물었다)
          if (!allIn && job.samePaid > 0 && sold <= job.samePaid) {
            await toDesk(`같은 상품 · 같은 기간이 ${ASK.twice}(앱에서 ${job.samePaid + 1}번 샀는데 브로제이에 이 금액 매출은 ${sold}건) — 두 번 산 것인지 데스크에서 확인해 주세요`, "같은 상품을 두 번 결제");
            return;
          }
          // 데스크가 먼저 넣은 것 — 금액까지 같은지 본다(12/20 · 12/22 PT 두 건은 데스크 금액이 앱과 달랐는데 아무도 몰랐다)
          const sameAmount = orders?.some((o) => o.paid === Number(job.total)) ?? null;
          const money = sameAmount == null ? "금액은 확인 못 함" : sameAmount ? "금액도 같음"
            : `금액이 다름(브로제이 ${orders.map((o) => won(o.paid)).join(" · ") || "결제 없음"} · 앱 ${won(job.total)}원)`;
          // 글러브 · 붕대는 고객 정보에 안 보인다 → 금액까지 다르면 운동복 · 락커만 들어갔을 수 있다
          if (sameAmount === false && job.lines.some((l) => !l.start) && !okd("part")) { await toDesk(`운동복 · 락커 · 수강권은 이미 있는데 ${ASK.part} — ${money} · 글러브 · 붕대가 빠졌는지 봐 주세요`, "일부만 들어간 것 같음"); return; }
          await close("skipped", `이미 있음: ${linesText(job)} · ${money}`, broj.nameOf(found, job.member.name));
          res.skipped += 1;
          if (hasMembership(job)) res.osSync = true;
          if (sameAmount === false) res.extra.push(`확인 필요: ${who} 데스크가 먼저 넣은 금액이 앱(${won(job.total)}원)과 달라요`);
          return;
        }
        if (cover === "some") {
          // 번호를 안 정한 「미배정 락커」는 고객 목록 · 락커 목록 어디에도 안 나온다(12/30 화면 — 고객 창 상품내역에만) → 「락커가 없다」고 말하지 않는다
          const rest = job.lines.filter((l) => l.type !== "락커");
          const lockerOnly = found.cust && rest.length < job.lines.length && coverage(rest, found.cust.tickets) === "all";
          await toDesk(lockerOnly
            ? `락커 말고는 이미 있음 — 고객 창 「상품내역」에 「미배정 락커」가 있으면 ${app ? "「건너뛰기」를 누르고" : "그대로 두고"}, 없으면 락커만 넣어 주세요`
            : `일부만 이미 있음 — 빠진 상품만 데스크에서 넣어 주세요${app ? "(넣은 뒤 「건너뛰기」)" : ""}`, lockerOnly ? "락커 말고는 이미 있음" : "일부만 이미 있음");
          return;
        }
        const twin = deskTwin(orders, job);
        if (twin && !(okd(twin.why) && twin.n <= (job.askedHand ?? Infinity))) {
          await toDesk(`${ASK[twin.why]}(${won(twin.order.paid)}원 · ${mmdd(twin.order.at) || "?"} · 데스크 매출 ${twin.n}건) — ${PRESS}`, `${won(job.total)}원 — ${ASK[twin.why]}`);
          return;
        }
        const near = nearPass(job.lines, found.cust?.tickets);
        if (near && !okd("near")) {
          await toDesk(`${ASK.near}(${near.ticket.name || near.ticket.type} ${mmdd(near.ticket.start)}~${mmdd(near.ticket.end)} · 앱은 ${mmdd(near.line.start)}~${mmdd(near.line.end)}) — ${PRESS}`, `${won(job.total)}원 — ${ASK.near}`);
          return;
        }
      } else {
        if (!job.member.gender) { await toDesk("성별 없음"); return; }
        if (DRY) {
          // 시험: 신규 등록 창을 다 채워 보고 저장하지 않고 닫는다(12/15 — 이 창은 실제 등록 전에 시험한 적이 없어 첫 등록이 막혔다)
          await broj.registerCustomer(job.member, job.customerNote, { dryRun: true });
          log(`[시험] 새 고객 — 등록 창까지 맞음(저장 안 함): ${who}`);
          return;
        }
        dirty = true;
        found = await broj.registerCustomer(job.member, job.customerNote);
        // 「0명」이라 등록했는데 예전 이용권 · 결제가 있는 고객이 나왔다 = 원래 있던 고객 → 확인 없이 넣지 않고 처음부터 다시 본다(12/30)
        if (found.cust && (found.cust.tickets.length > 0 || (found.cust.totalPaid ?? 0) > 0)) throw Object.assign(new BrojError("고객 찾기", "없는 번호라 등록했는데 예전 기록이 있는 고객이 나옴 — 처음부터 다시 봐요"), { later: true });
        before = found.cust ? found.cust.totalPaid ?? 0 : null;
        isNew = true;
      }
      // 락커 · 운동복이 아직 남아 있으면 끝난 다음 날부터로 이어 넣는다 · 수강권이 겹치면 넣되 알린다(12/30)
      const follow = followOn(job.lines, found.cust?.tickets);
      if (follow.ask && !okd("follow")) { await toDesk(`${follow.ask} — ${app ? "데스크에서 넣고 「건너뛰기」, 앱 날짜 그대로 넣어도 되면 「다시 시도」를 눌러 주세요" : "데스크에서 넣어 주세요"}`, follow.ask); return; }
      if (follow.moved.length) { job = { ...job, lines: follow.lines, checks: [...job.checks, ...follow.moved] }; log("이어 넣기:", follow.moved.join(" / ")); }
      const overlap = passOverlap(job.lines, found.cust?.tickets);
      // 부모 번호로 가입한 자녀처럼 브로제이의 그 번호 고객이 다른 이름이면 넣기는 하되 알린다(12/30 — 다른 분에게 들어가도 아무 말이 없었다)
      const there = isNew ? "" : found.cust?.name ?? ""; // 데이터로 읽은 이름만(줄 글에서 어림한 이름은 쓰지 않는다)
      if (otherName(job.member.name, there)) overlap.push(`앱 이름은 ${maskName(job.member.name)}인데 브로제이의 이 번호 고객은 ${maskName(there)} — 맞는 분에게 들어갔는지 봐 주세요`);
      if (overlap.length) job = { ...job, checks: [...job.checks, ...overlap] };
      broj.lockerReleased = false;
      dirty = true;
      await broj.openSale(found, phone, broj.nameOf(found, job.member.name));
      for (const l of job.lines) await broj.addLine(l);
      await setAllOptions(broj, job);
      await broj.checkCart(job);
      if (DRY) {
        await broj.shot(`장바구니-${job.kind}`);
        await broj.pay(job, { dryRun: true });
        await broj.closeSale();
        log(`[시험] ${tag} ${who} 장바구니까지 맞음 — 결제는 안 함`);
        return;
      }
      const onPress = () => {
        if (expired()) throw new BrojError("결제", "회차가 너무 길어져(노트북이 잠들었다 깬 것 같음) 누르지 않고 멈춤");
        return journal.put(jkey, "pressed", job.total);
      };
      await broj.pay(job, { onPress });
      paid = true;
      journal.put(jkey, "paid", job.total);
      await broj.resetPage();
      dirty = false; // 이 뒤로는 목록 화면만 본다
      await record(await saleProof(broj, job, before, { back, need }));
    } catch (e) {
      const where = e instanceof BrojError ? errText(e) : `오류: ${errText(e)}`;
      log(`${tag} ${who} 막힘:`, where, errMore(e, [job.member.name, found?.cust?.name]));
      await broj.shot(`막힘-${job.kind}`);
      if (!paid && e?.pressed) {
        // 결제 단추를 누른 뒤 막힘 — 「안 됐다」가 아니라 「모른다」. 브로제이에서 확인한 만큼만 말한다(12/30)
        await broj.resetPage().catch(() => {});
        const proof = await saleProof(broj, job, before, { back, need });
        log("결제 단추를 누른 뒤 확인:", proof.ok ? `들어감(${proof.how})` : proof.how ?? "모름");
        if (proof.ok) {
          paid = true;
          journal.put(jkey, "paid", job.total);
          try { await record(proof); return; } catch (e2) { log("DB 기록 실패:", e2.message); }
        } else if (!(proof.how && before != null && proof.total === before)) {
          // 매출내역 · 누적 결제 둘 다 「안 들어감」이라고 할 때만 다시 시도한다. 하나라도 모르면 사람이 본다
          await toDesk(`결제 단추를 눌렀는데 ${ASK.unknown} — 브로제이 매출내역(${job.dupNeedles[0] ?? ""})에 없으면 「다시 시도」, 있으면 「건너뛰기」 · ${where}`.slice(0, 300), "들어갔는지 확인 필요", { keep: true })
            .catch((e2) => log("DB 기록 실패:", e2.message));
          return;
        } else if (!DRY) journal.done(jkey);
      }
      if (paid) {
        // 결제는 끝났고 앱 DB 기록만 못 남김 → 노트북 기록(paid)이 남아 있어 다음 회차가 매출내역에서 찾아 맞춘다
        res.extra.push(`결제는 들어갔는데 앱 기록을 못 남김: ${who} — 다음 회차에 저절로 맞춰요`);
        return;
      }
      await broj.closeSale().catch(() => {});
      if (once(e, again, broj)) {
        log(`${tag} ${who} 한 번 더 해 봄`);
        await broj.resetPage().catch(() => {});
        await saleOne(db, broj, first, res, true);
        return;
      }
      const n = where.slice(0, 200);
      // 12/30: 글에 「칸이 없음」이 들면 바로 데스크로 넘기던 것을 뺐다 — 화면이 늦게 뜬 날도 그렇게 보인다. 세 번째도 막히면 데스크로
      if (e?.desk) {
        await mark("desk", `${n}${carryAsk(job)}`).catch(() => {});
        res.desk.push(`${who} ${where.slice(0, 40)}`);
      } else {
        await mark("failed", `${n}${carryAsk(job)}`).catch(() => {});
        safety(res, n);
        if (job.attempts >= 2) {
          // 세 번째 실패 — 더는 다시 시도하지 않으니 「다음 회차에 다시」가 아니라 데스크로(12/30)
          await mark("desk", `3번 실패: ${n}${carryAsk(job)}`).catch(() => {});
          res.desk.push(`${who} 3번 실패 — 데스크에서 넣어 주세요`);
        } else res.failed.push(`${who} ${where.slice(0, 40)}`);
      }
    } finally {
      // 건마다 깨끗한 화면에서(12/17: 막힌 결제의 판매 창이 남아 바로 다음 홀딩까지 막혔다)
      if (dirty) await broj.resetPage().catch(() => {});
    }
  }

  /**
   * 락커 · 운동복 날짜 맞추기(12/30) — 브로제이 락커 목록 · 대여권 목록을 끝까지 읽어 번호마다 끝나는 날을 앱 DB 로 보낸다.
   * 브로제이에서는 보기만 한다. 앱에 적을지는 DB 설정(rental_mode)이 정한다: report = 다른 곳만 세어 둠 · apply = 앱 날짜를 브로제이에 맞춤.
   */
  async function rentalStep(db, broj, rental, notifyLines) {
    try {
      const lockers = await broj.readList("/customer/locker", "lockers", "lockersCount");
      const rentals = await broj.readList("/customer/rental", "rentals", "rentalsCount");
      const rows = rentalRows(lockers, rentals);
      const r = await keep(() => db.rentalSync(rows, { lockers: lockers.length, rentals: rentals.length }));
      const text = r?.ok
        ? `락커 · 운동복 ${r.mode === "apply" ? `맞춤 ${r.applied ?? 0}곳` : `보기만(다른 곳 ${r.diffs ?? 0})`} · 락커 ${lockers.length}줄 · 대여권 ${rentals.length}줄`
        : `락커 · 운동복 안 맞춤(${r?.why ?? "?"})`;
      log(text, r ?? "");
      if (r && r.ok === false && r.why === "too_few") notifyLines.push("브로제이 락커 · 운동복 목록이 평소보다 크게 줄어 앱 날짜를 맞추지 않았어요 — 확인이 필요해요");
      return text;
    } catch (e) {
      log("락커 · 운동복 맞추기 막힘:", e.message);
      await broj.shot("막힘-락커목록");
      return `락커 · 운동복 못 읽음: ${String(e.message).slice(0, 80)}`; // 다음 회차에 다시(DB 가 아직 안 했다고 본다)
    }
  }

  return { holdOne, transferOne, deskWork, photoWork, setAllOptions, saleOne, saleProof, rentalStep };
}

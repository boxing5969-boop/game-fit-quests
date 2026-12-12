#!/usr/bin/env node
// 점검 — 열쇠 · DB 함수 권한 · 브로제이 로그인을 본다. 아무것도 넣거나 기록하지 않는다(회차도 잡지 않음).
import { loadConfig, loadExportKey } from "./config.mjs";
import { Db } from "./db.mjs";
import { Broj } from "./broj.mjs";
import { splitPending } from "./plan.mjs";

const cfg = loadConfig();
const log = (...a) => console.log(...a);
let bad = 0;
const db = new Db(cfg, loadExportKey());
const tryRpc = async (label, fn) => {
  try {
    const v = await fn();
    log(`✓ ${label}`);
    return v;
  } catch (e) {
    bad += 1;
    log(`✗ ${label} — ${e.message}${e.status === 404 || /permission/i.test(e.message) ? " (DB 권한 마이그레이션이 아직 안 들어갔을 수 있어요)" : ""}`);
    return null;
  }
};
const q = await tryRpc("앱 결제 할 일(broj_entry_pending)", () => db.entryPending());
const kwsa = await tryRpc("진흥회 할 일(kwsa_broj_pending)", () => db.kwsaPending());
const naver = await tryRpc("네이버 할 일(naver_broj_pending)", () => db.naverPending());
const photos = q?.photo_enabled ? await tryRpc("사진 할 일(broj_photo_pending)", () => db.photoPending()) : [];
const s = splitPending({ q, kwsa, naver, photos });
log("대기:", { 앱결제: s.orders.length, 데스크: s.orderDesk.length + s.naverDesk.length + s.kwsaDesk.length, 네이버: s.naver.length, 진흥회: s.kwsa.length, 환불: s.refunds.length, 사진: s.photos.length });

if (!process.argv.includes("--no-browser")) {
  try {
    const b = await Broj.open(cfg, log);
    const ok = await b.isLoggedIn();
    log(ok ? "✓ 브로제이 로그인 살아 있음" : "✗ 브로제이 로그인 풀림 — npm run login");
    if (!ok) bad += 1;
    await b.close();
  } catch (e) {
    bad += 1;
    log(`✗ 브라우저 — ${e.message}`);
  }
}
process.exit(bad ? 1 : 0);

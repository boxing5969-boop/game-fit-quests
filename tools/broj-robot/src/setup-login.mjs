#!/usr/bin/env node
// 로그인 준비 — 로봇 전용 브라우저 창을 띄운다. 대표님(또는 데스크)이 직접 브로제이 · 153OS 에 로그인하고 창을 닫으면 끝.
// 프로그램은 아이디 · 비밀번호를 넣지 않는다 — 로그인은 이 프로필 폴더에 남아 다음 회차들이 쓴다.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config.mjs";
import { Broj } from "./broj.mjs";
import { Lock } from "./lock.mjs";

const cfg = loadConfig();
const log = (...a) => console.log(...a);
// 로봇과 같은 브라우저 프로필을 쓴다 → 로그인 창이 떠 있는 동안 잠금을 잡는다(12/30: 잠금이 없어, 그사이 온 회차가 크롬을 못 열고 실패했다)
const lock = new Lock(cfg.lockFile);
for (let i = 0; !lock.take(); i += 1) {
  if (i === 0) console.log("로봇이 지금 돌고 있어요 — 끝나면 저절로 창이 열려요(보통 1~2분) …");
  if (i >= 120) { console.log("10분을 기다려도 안 끝나요. 잠시 뒤 다시 눌러 주세요."); process.exit(1); }
  await new Promise((r) => setTimeout(r, 5000));
}
const b = await Broj.open(cfg, log, { headless: false });
await b.page.goto(`${cfg.brojBase}/customer/customer`);
const os = await b.ctx.newPage();
await os.goto(cfg.os153Url);
console.log("브라우저 창 두 개(브로제이 · 153OS)에서 직접 로그인해 주세요. 로그인 유지 칸이 있으면 켜 두세요.");
console.log("다 했으면 브라우저 창을 닫으면 끝나요.");
await new Promise((r) => b.ctx.on("close", r));
lock.free();
console.log("저장됨:", cfg.profileDir);
// 12/30: 로그인이 풀려 밀린 결제 · 홀딩이 있으면 바로 넣는다(문지기는 로그인 풀림 뒤 3시간을 쉰다)
console.log("밀린 것이 있으면 지금 바로 넣을게요 …");
spawnSync(process.execPath, [fileURLToPath(new URL("./start.mjs", import.meta.url))], { stdio: "inherit" });

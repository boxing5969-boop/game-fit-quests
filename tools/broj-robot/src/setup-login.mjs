#!/usr/bin/env node
// 로그인 준비 — 로봇 전용 브라우저 창을 띄운다. 대표님(또는 데스크)이 직접 브로제이 · 153OS 에 로그인하고 창을 닫으면 끝.
// 프로그램은 아이디 · 비밀번호를 넣지 않는다 — 로그인은 이 프로필 폴더에 남아 다음 회차들이 쓴다.
import { loadConfig } from "./config.mjs";
import { Broj } from "./broj.mjs";

const cfg = loadConfig();
const log = (...a) => console.log(...a);
const b = await Broj.open(cfg, log, { headless: false });
await b.page.goto(`${cfg.brojBase}/customer/customer`);
const os = await b.ctx.newPage();
await os.goto(cfg.os153Url);
console.log("브라우저 창 두 개(브로제이 · 153OS)에서 직접 로그인해 주세요. 로그인 유지 칸이 있으면 켜 두세요.");
console.log("다 했으면 브라우저 창을 닫으면 끝나요.");
await new Promise((r) => b.ctx.on("close", r));
console.log("저장됨:", cfg.profileDir);

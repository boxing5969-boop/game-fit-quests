#!/usr/bin/env node
// 로봇 시작(2026-12-30) — ① 새 코드 받기 ② run.mjs 실행 ③ 새 코드가 깨져 있으면 조용히 멈추지 않고 알리기.
//   예전: run-robot.cmd 가 받고 바로 node src/run.mjs — 받은 코드에 이름 오류나 없는 패키지가 있으면 회차 · 알림 · 로그가 하나도 없이
//   멈추고(문지기는 이미 「본 것」으로 적어) 사람이 알 때까지 아무것도 안 들어갔다.
//   이 파일은 다른 파일을 미리 import 하지 않는다(그 파일이 깨져도 여기까지는 돈다). 고칠 일이 거의 없게 짧게 둔다.
//   이 파일이 깨지면 run-robot.cmd 가 직접 새 코드를 받아 두어 다음 회차에 되살아난다.
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BRANCH = "claude/broj-local-robot";
const HOME = process.env.BROJ_HOME || join(homedir(), ".153broj");
const HERE = join(dirname(fileURLToPath(import.meta.url)), "..");
const ARGS = process.argv.slice(2);
const HOUR = 3600e3;

/** 한 줄 기록 — logs/start.log */
function note(text) {
  const t = new Date(Date.now() + 9 * HOUR).toISOString().slice(0, 19).replace("T", " ");
  try { mkdirSync(join(HOME, "logs"), { recursive: true }); appendFileSync(join(HOME, "logs", "start.log"), `${t} ${text}\n`, "utf8"); } catch { /* 기록 실패는 무시 */ }
  console.log(text);
}

const json = (file) => { try { return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")) ?? {}; } catch { return {}; } };

// 언제부터 못 받는지 · 언제 알렸는지 — 같은 알림을 1분마다 보내지 않게
const STATE = join(HOME, "start-state.json");
const keep = (more) => { try { writeFileSync(STATE, JSON.stringify({ ...json(STATE), ...more }), "utf8"); } catch { /* 무시 */ } };
const past = (at, hours) => Date.now() - Number(at ?? 0) > hours * HOUR;

/** 설정 · DB 파일(config.mjs · db.mjs)을 거치지 않고 바로 알린다 — 설정 파일이 깨졌어도 기본 주소로 */
async function tell(text) {
  try {
    const conf = existsSync(join(HOME, "robot.json")) ? json(join(HOME, "robot.json")) : {};
    const url = String(conf.supabaseUrl || "https://whnczhxyjmyywhlfbgsd.supabase.co").replace(/\/$/, "");
    const anon = conf.anonKey || "sb_publishable_FeW9OXw5ZzQ4jDGzpo2rvw_GILQCOeX";
    const key = (process.env.BROJ_EXPORT_KEY || readFileSync(join(HOME, "export-key.txt"), "utf8")).replace(/^\uFEFF/, "").trim();
    const res = await fetch(`${url}/rest/v1/rpc/broj_robot_notify`, {
      method: "POST", signal: AbortSignal.timeout(20000),
      headers: { apikey: anon, Authorization: `Bearer ${anon}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_key: key, p_title: "🥊 브로제이 자동 입력", p_body: text }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** 앞으로만 당겨 받는다 — 25초 안에 안 되면 지금 코드 그대로(예전엔 답 없는 서버에 70초 넘게 매달렸다). 하루 넘게 못 받으면 알린다 */
async function pull() {
  const git = (...a) => execFileSync("git", ["-C", HERE, ...a], { timeout: 25000, stdio: ["ignore", "ignore", "pipe"], windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
  try {
    git("fetch", "-q", "origin", BRANCH);
    git("merge", "-q", "--ff-only", "FETCH_HEAD");
    if (json(STATE).failSince) keep({ failSince: null });
  } catch (e) {
    const lines = String(e.stderr || e.message).trim().split("\n");
    const why = (lines.find((l) => /^(fatal|error):/.test(l)) ?? lines[0]).slice(0, 120);
    note(`새 코드 받기 못 함(지금 코드로 돌아요): ${why}`);
    const s = json(STATE);
    if (!s.failSince) keep({ failSince: Date.now() });
    else if (past(s.failSince, 24) && past(s.toldPull, 24)
      && (await tell(`로봇이 하루 넘게 새 코드를 못 받고 있어요(지금 코드로는 계속 돌아요). 클로드에게 「브로제이 로봇 새 코드 못 받음」이라고 말해 주세요 · ${why}`))) keep({ toldPull: Date.now() });
  }
}

if (!ARGS.includes("--no-pull")) await pull();
try {
  await import("./run.mjs");
  if (!globalThis.brojRunStarted) throw new Error("run.mjs 가 비어 있음"); // 빈 파일은 오류 없이 읽혀 회차 · 알림 · 로그가 하나도 없이 끝났다(12/31)
} catch (e) {
  const why = String(e?.message ?? e).split("\n")[0].slice(0, 120);
  if (!ARGS.includes("--again")) {
    // 다른 회차가 바로 지금 새 코드로 바꾸는 중이면 반쯤 바뀐 파일을 읽을 수 있다 → 5초 뒤 새로 한 번 더. 여기까지는 아무것도 하지 않았다
    note(`로봇 코드를 못 읽음 — 5초 뒤 한 번 더: ${why}`);
    await new Promise((r) => setTimeout(r, 5000));
    process.exit(spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--no-pull", "--again", ...ARGS.filter((a) => a !== "--no-pull")], { stdio: "inherit", windowsHide: true }).status ?? 3);
  }
  note(`로봇 코드가 깨져 시작 못 함: ${why}`);
  if (past(json(STATE).toldCode, 6)) {
    const ok = await tell(`로봇이 시작을 못 했어요(코드 오류) — 고칠 때까지 결제 · 홀딩이 브로제이에 안 들어가요. 클로드에게 「브로제이 로봇 시작 오류」라고 말해 주세요 · ${why}`);
    if (ok) keep({ toldCode: Date.now() });
    note(ok ? "알림 보냄" : "알림 못 보냄");
  }
  process.exit(3);
}

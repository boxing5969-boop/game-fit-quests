// 회차 로그 — %USERPROFILE%\.153broj\logs\run-YYYYMMDD-HHMM.log (이름은 첫 글자만 · 열쇠 · 사진은 찍지 않는다)
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { scrub } from "./plan.mjs";

export function makeLogger(dir) {
  mkdirSync(dir, { recursive: true });
  const stamp = new Date(Date.now() + 9 * 3600 * 1000).toISOString().replace(/[-:T]/g, "").slice(0, 12);
  const file = join(dir, `run-${stamp.slice(0, 8)}-${stamp.slice(8)}.log`);
  const log = (...parts) => {
    const t = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(11, 19);
    // 전화번호는 뒤 4자리만(12/30 — 오류 글에 번호가 통째로 남던 것)
    const line = scrub(`${t} ${parts.map((p) => (typeof p === "string" ? p : JSON.stringify(p))).join(" ")}`);
    console.log(line);
    try { appendFileSync(file, `${line}\n`, "utf8"); } catch { /* 로그 실패는 무시 */ }
  };
  log.file = file;
  return log;
}

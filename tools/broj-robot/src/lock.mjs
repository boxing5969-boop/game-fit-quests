// 잠금(robot.lock) — 두 로봇이 겹치지 않게. 문지기(broj-watch.ps1) · 클로드 크롬 로봇과 같은 파일이다.
// 글 모양: 「PID 시각(ms) program」. 클로드 로봇은 첫 낱말이 PID 이고 뒤는 다를 수 있다 → PID 가 살아 있는지를 먼저 본다.
// 12/30: 예전엔 파일 시각만 봐서, 끝난(죽은) 로봇이 남긴 잠금에도 45분을 쉬었다. 그사이 문지기는 새 결제를 「본 것」으로 적어
//   그 결제가 다음 정시(07:12 · 23:12)까지 밀렸다.
import { closeSync, mkdirSync, openSync, readFileSync, statSync, unlinkSync, writeSync } from "node:fs";
import { dirname } from "node:path";

const MAX_MS = 45 * 60e3;

export function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0); // 신호를 보내지 않고 있는지만 본다
    return true;
  } catch (e) {
    return e?.code === "EPERM"; // 있는데 권한이 없음
  }
}

export class Lock {
  constructor(file, { pid = process.pid, alive = pidAlive, now = () => Date.now() } = {}) {
    this.file = file;
    this.pid = pid;
    this.alive = alive;
    this.now = now;
    this.mine = false;
    this.why = null;
  }

  holder() {
    try {
      const text = readFileSync(this.file, "utf8").replace(/^\uFEFF/, "").trim();
      const pid = Number.parseInt(text.split(/\s+/)[0] ?? "", 10);
      return { pid: Number.isInteger(pid) ? pid : null, age: this.now() - statSync(this.file).mtimeMs };
    } catch {
      return null;
    }
  }

  /** 잡으면 true. 살아 있는 다른 로봇이 45분 안에 잡았으면 false */
  take() {
    mkdirSync(dirname(this.file), { recursive: true });
    for (let i = 0; i < 3; i += 1) {
      let fd = null;
      try {
        fd = openSync(this.file, "wx"); // 없을 때만 만든다 — 둘이 같은 순간에 잡아도 하나만 된다
      } catch (e) {
        if (e?.code !== "EEXIST") throw e;
        const h = this.holder();
        if (h && h.age < MAX_MS && (h.pid == null || (h.pid !== this.pid && this.alive(h.pid)))) {
          this.why = `PID ${h.pid ?? "?"} · ${Math.round(h.age / 60e3)}분`;
          return false;
        }
        try { unlinkSync(this.file); } catch { /* 그사이 없어졌다 */ }
        continue;
      }
      writeSync(fd, `${this.pid} ${this.now()} program`);
      closeSync(fd);
      this.mine = true;
      return true;
    }
    this.why = "잠금 파일을 다시 만들 수 없음";
    return false;
  }

  /** 내가 잡은 것만 푼다 — 다른 로봇의 잠금을 지우지 않는다 */
  free() {
    if (!this.mine) return;
    this.mine = false;
    const h = this.holder();
    if (h && h.pid !== this.pid) return;
    try { unlinkSync(this.file); } catch { /* 이미 없음 */ }
  }
}

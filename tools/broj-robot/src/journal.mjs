// 결제 단추 기록(2026-12-30) — 노트북 %USERPROFILE%\.153broj\journal.json
// 「계약서 미작성」(결제)을 누르기 직전에 pressed, 완료를 본 뒤 paid, DB 기록까지 끝나면 지운다.
// 까닭: 결제는 됐는데 인터넷이 끊겨 DB 기록이 안 남으면, 다음 회차는 처음 보는 결제로 알고 한 번 더 넣는다.
// 이 파일에 남아 있으면 다시 넣지 않고 브로제이 매출부터 확인한다. 이름 · 번호는 적지 않는다(주문 번호 · 상태 · 시각 · 금액만).
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const KEEP_MS = 45 * 86400e3;

export class Journal {
  constructor(file, now = () => Date.now()) {
    this.file = file;
    this.now = now;
  }

  read() {
    if (!existsSync(this.file)) return {};
    // 파일은 있는데 못 읽으면(잠김 · 권한) 오류를 그대로 올린다 — 빈 것으로 보고 덮어쓰면 앞의 결제 기록이 사라진다(put 은 false → 결제하지 않음)
    const text = readFileSync(this.file, "utf8").replace(/^\uFEFF/, "");
    try {
      const v = JSON.parse(text);
      return v && typeof v === "object" && !Array.isArray(v) ? v : {};
    } catch {
      return {}; // 글이 깨졌으면 빈 것으로 — 이때는 예전처럼 DB 기록만 믿는다
    }
  }

  write(all) {
    mkdirSync(dirname(this.file), { recursive: true });
    const fresh = Object.fromEntries(Object.entries(all).filter(([, v]) => this.now() - Number(v?.at ?? 0) < KEEP_MS));
    // 쓰다가 꺼져도 앞 기록이 깨지지 않게 옆 파일에 쓰고 바꿔 넣는다
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(fresh), "utf8");
    renameSync(tmp, this.file);
  }

  /** 못 읽는 날에는 null — 이때 결제는 put 이 막는다 */
  get(key) { try { return this.read()[key] ?? null; } catch { return null; } }

  /** 못 쓰면 false — 결제 직전에 못 쓰면 결제하지 않는다(부르는 쪽) */
  put(key, state, total) {
    try {
      const all = this.read();
      all[key] = { s: state, at: this.now(), total: Number(total ?? 0) };
      this.write(all);
      return true;
    } catch {
      return false;
    }
  }

  done(key) {
    try {
      const all = this.read();
      if (!(key in all)) return true;
      delete all[key];
      this.write(all);
      return true;
    } catch {
      return false;
    }
  }
}

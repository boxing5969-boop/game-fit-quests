import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { until } from "../src/broj.mjs";
import { Journal } from "../src/journal.mjs";
import { Lock, pidAlive } from "../src/lock.mjs";

const dir = () => mkdtempSync(join(tmpdir(), "broj-"));

test("잠금 — 죽은 로봇이 남긴 잠금은 바로 넘겨받고, 산 로봇의 잠금은 45분까지 지킨다(12/30)", () => {
  const file = join(dir(), "robot.lock");
  const alive = new Set([100, 200]);
  const mk = (pid) => new Lock(file, { pid, alive: (p) => alive.has(p) });
  const a = mk(100);
  assert.equal(a.take(), true);
  const b = mk(200);
  assert.equal(b.take(), false);
  assert.match(b.why, /PID 100/);
  b.free(); // 못 잡은 쪽이 끝나도 남의 잠금을 지우지 않는다
  assert.ok(existsSync(file));
  alive.delete(100); // a 가 강제로 꺼짐(잠금은 남음)
  assert.equal(b.take(), true);
  a.free(); // 뒤늦게 끝난 a 가 b 의 잠금을 지우지 않는다
  assert.ok(existsSync(file));
  assert.match(readFileSync(file, "utf8"), /^200 \d+ program$/);
  b.free();
  assert.ok(!existsSync(file));
});

test("잠금 — 살아 있어도 45분이 지났으면 · 글이 깨졌으면", () => {
  const file = join(dir(), "robot.lock");
  writeFileSync(file, "100 1 program");
  const old = new Date(Date.now() - 46 * 60e3);
  utimesSync(file, old, old);
  assert.equal(new Lock(file, { pid: 200, alive: () => true }).take(), true);
  writeFileSync(file, "???"); // 누가 잡았는지 모름 → 45분은 기다린다
  assert.equal(new Lock(file, { pid: 300, alive: () => false }).take(), false);
  // 클로드 크롬 로봇의 잠금(뒤 글이 다름)도 PID 로 본다
  writeFileSync(file, "\uFEFF4321 claude 2026-12-30");
  assert.equal(new Lock(file, { pid: 300, alive: (p) => p === 4321 }).take(), false);
  assert.equal(new Lock(file, { pid: 300, alive: () => false }).take(), true);
  assert.equal(pidAlive(process.pid), true);
  assert.equal(pidAlive(0), false);
});

test("잠금 — 둘이 같은 순간에 죽은 로봇의 잠금을 보면 하나만 잡는다 · 만들다 꺼진 빈 잠금은 10초 뒤 넘겨받는다(12/31)", () => {
  const file = join(dir(), "robot.lock");
  writeFileSync(file, "999 1 program"); // 죽은 로봇
  // a 가 만든 직후, 옛 잠금을 본 b 가 「죽은 것」으로 알고 지우고 자기 것을 만든다
  const a = new Lock(file, { pid: 100, alive: () => false, pause: () => writeFileSync(file, "200 2 program") });
  assert.equal(a.take(), false);
  assert.match(a.why, /PID 200/);
  a.free();
  assert.match(readFileSync(file, "utf8"), /^200/); // 진 쪽이 이긴 쪽 잠금을 지우지 않는다
  writeFileSync(file, "");
  assert.equal(new Lock(file, { pid: 300, alive: () => false }).take(), false); // 방금 만든 빈 잠금은 기다린다
  const old = new Date(Date.now() - 11e3);
  utimesSync(file, old, old);
  assert.equal(new Lock(file, { pid: 300, alive: () => false }).take(), true);
});

test("결제 기록 — 누르기 전 · 끝난 뒤 · 지우기 · 깨진 파일 · 오래된 것 정리", () => {
  const file = join(dir(), "sub", "journal.json");
  let now = Date.parse("2026-12-30T00:00:00Z");
  const j = new Journal(file, () => now);
  assert.equal(j.get("order:ab12cd34"), null);
  assert.equal(j.put("order:ab12cd34", "pressed", 100000), true);
  assert.deepEqual(new Journal(file).get("order:ab12cd34"), { s: "pressed", at: now, total: 100000 }); // 껐다 켜도 남는다
  j.put("order:ab12cd34", "paid", 100000);
  assert.equal(j.get("order:ab12cd34").s, "paid");
  j.put("order:other", "paid", 1);
  assert.equal(j.done("order:ab12cd34"), true);
  assert.equal(j.get("order:ab12cd34"), null);
  assert.equal(j.get("order:other").s, "paid");
  now += 46 * 86400e3;
  j.put("order:new", "pressed", 1);
  assert.equal(j.get("order:other"), null); // 45일 지난 것
  writeFileSync(file, "{깨짐");
  assert.equal(j.get("order:new"), null);
  assert.equal(j.put("order:new", "pressed", 1), true);
  // 메모장으로 열었다 저장하면 앞에 BOM 이 붙는다 — 그래도 읽는다
  writeFileSync(file, `\uFEFF${JSON.stringify({ "order:bom": { s: "paid", at: now, total: 1 } })}`);
  assert.equal(j.get("order:bom").s, "paid");
});

test("결제 기록 — 파일은 있는데 못 읽으면(잠김 · 권한) 빈 것으로 보고 덮어쓰지 않는다 → 결제 전에 멈춘다", () => {
  const file = join(dir(), "journal.json");
  mkdirSync(file); // 읽으면 오류가 나는 것
  const j = new Journal(file);
  assert.equal(j.get("order:a"), null);
  assert.equal(j.put("order:a", "pressed", 1), false);
  assert.equal(j.done("order:a"), false);
});

test("될 때까지 보기(until) — 늦게 바뀌면 기다리고 · 되면 바로 · 끝까지 아니면 마지막 값 · 오류는 「아직」으로", async () => {
  let n = 0;
  assert.equal(await until(async () => { n += 1; if (n === 2) throw new Error("화면이 다시 그려지는 중"); return n >= 4 ? "됨" : null; }, 2000, 5), "됨");
  assert.equal(n, 4);
  const t0 = Date.now();
  assert.equal(await until(async () => true, 5000), true);
  assert.ok(Date.now() - t0 < 100);
  assert.equal(await until(async () => false, 60, 10), false);
  assert.equal(await until(() => { throw new Error("바로 막힘"); }, 40, 10), null);
});

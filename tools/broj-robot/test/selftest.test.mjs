// 자체 점검(selftest.mjs) — 시험할 회원 고르기 · 시험 옵션이 진짜 회차로 새지 않는지
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pickPeople } from "../src/selftest.mjs";

const at = (d) => Date.parse(`${d}T00:00:00+09:00`);
const row = (key, phone, passes) => ({
  key, name: "홍길동", phone_number: phone,
  memberships: passes.map(([s, e, st]) => ({ name: "153복싱짐 프리미엄 무제한 3개월 수강권", start_at: at(s), end_at: at(e) + 86399999, ticket_status: st })),
});

test("시험할 회원 — 이용 중 하나 · 이용 중 + 예정 · 홀딩 · 곧 끝남 · 같은 번호 둘은 뺀다", () => {
  const rows = [
    row(1, "01000000001", [["2026-12-01", "2026-12-31", "SOON_INACTIVE"]]),
    row(2, "01000000002", [["2026-12-01", "2027-02-28", "HOLDING"]]),
    row(3, "01000000003", [["2026-12-01", "2027-02-28", "ACTIVE"]]),
    row(4, "01000000003", [["2026-12-01", "2027-02-28", "ACTIVE"]]),
    row(5, "01000000005", [["2026-12-01", "2027-02-28", "ACTIVE"], ["2027-03-01", "2027-05-31", "SOON_ACTIVE"]]),
    row(6, "01000000006", [["2026-12-01", "2027-02-28", "ACTIVE"]]),
    row(7, "", [["2026-12-01", "2027-02-28", "ACTIVE"]]),
  ];
  const p = pickPeople(rows, "2026-12-30");
  assert.equal(p.one.key, "6");
  assert.equal(p.two.key, "5");
  assert.equal(p.total, 7);
  assert.equal(pickPeople([], "2026-12-30").one, null);
});

test("번호를 빠뜨린 시험 옵션 · 오타는 아무것도 하지 않는다(예전엔 진짜 회차로 돌았다)", () => {
  const home = mkdtempSync(join(tmpdir(), "broj-home-"));
  writeFileSync(join(home, "export-key.txt"), "k".repeat(40));
  writeFileSync(join(home, "robot.json"), JSON.stringify({ supabaseUrl: "http://127.0.0.1:9" }));
  for (const opt of ["--probe-all", "--probe=", "--probe-hold=0101", "--probe-photo", "--probe-something", "--dry", "--probe 01012345678"]) {
    const r = spawnSync(process.execPath, ["src/run.mjs", opt], { env: { ...process.env, BROJ_HOME: home }, encoding: "utf8", timeout: 20000 });
    assert.ok(r.status === 1 || r.status === 2, `${opt}: ${r.status} ${r.stdout}${r.stderr}`);
    assert.match(r.stdout, /아무것도 하지 않음/);
    assert.doesNotMatch(r.stdout, /회차 시작|할 일:/);
  }
});

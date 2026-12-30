import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { addMonths, lastMonthDay, relDay, shapeToJob } from "../src/shapes.mjs";

const NOW = new Date("2026-12-16T15:00:00Z"); // 한국 12/17 00:00
const SHAPES = JSON.parse(readFileSync(new URL("./probe-shapes.json", import.meta.url), "utf8")).shapes;
const M = { name: "시험", phone: "01000000000", gender: "여성" };

test("달 더하기 — 브로제이 기간 셈(끝 = 시작 + 개월 − 1일)", () => {
  assert.equal(addMonths("2026-12-23", 3), "2027-03-23");
  assert.equal(addMonths("2026-12-16", 3), "2027-03-16");
  assert.equal(addMonths("2027-01-31", 1), "2027-02-28");
  assert.equal(addMonths("2026-11-18", 2), "2027-01-18");
  assert.equal(addMonths("2027-03-15", -1), "2027-02-15");
});

test("상대 날짜 · 지난달", () => {
  assert.equal(relDay("+0", NOW), "2026-12-17");
  assert.equal(relDay("+7", NOW), "2026-12-24");
  assert.equal(relDay("-28", NOW), "2026-11-19");
  assert.equal(lastMonthDay(NOW), "2026-11-15");
  assert.throws(() => relDay("7", NOW));
});

test("모양 12가지 → 판매 일", () => {
  assert.equal(SHAPES.length, 12);
  const jobs = Object.fromEntries(SHAPES.map((s) => [s.key, shapeToJob(s, M, NOW)]));
  // 합계 = 줄 금액 합
  for (const j of Object.values(jobs)) assert.equal(j.total, j.lines.reduce((s, l) => s + l.amount, 0));
  assert.equal(jobs["mou-set"].total, 50000);
  assert.equal(jobs["mou-set"].payDay, "2026-12-16"); // 어제(이번 달) — 결제창 달력
  assert.equal(jobs["mou-set"].card, "삼성카드");
  assert.equal(jobs["mou-full"].card, "BC카드");
  assert.equal(jobs["mou-full"].lines[2].start, "2026-12-24");
  assert.equal(jobs["mou-full"].lines[2].end, "2027-03-23");
  // 5달 뒤 시작 운동복 ×5
  const wear = jobs["five-month"].lines[2];
  assert.equal(wear.start, "2027-05-23");
  assert.equal(wear.end, "2027-10-22");
  assert.equal(wear.custom, true);
  assert.equal(wear.app_months, 5);
  // 지난달 결제 = 결제일 그대로(현재 시간)
  assert.equal(jobs["wear-2m-lastmonth"].payDay, null);
  assert.equal(jobs["wear-2m-lastmonth"].paidDay, "2026-11-15");
  assert.equal(jobs["wear-2m-lastmonth"].lines[0].start, "2026-11-19");
  // 수험생 3+1 = 4개월 끝(상품 기본 3개월과 다름 → 끝 날짜 직접)
  assert.equal(jobs["exam-3p1"].lines[0].end, "2027-04-16");
  assert.equal(jobs.kwsa.method, "계좌이체");
  assert.equal(jobs.kwsa.payDay, null);
  assert.equal(jobs["naver-1m"].method, "네이버페이");
  assert.equal(jobs["naver-1m"].payDay, "2026-12-16"); // 어제 결제 — 결제일을 고른 뒤 채널(네이버페이)을 바꾸는 순서까지 시험(12/30)
  // PT 20회(12/20) — 예약권 · 정가를 앱 가격으로(set_price) · 오늘부터 4개월
  const pt = jobs["pt-20"].lines[0];
  assert.equal(pt.type, "예약권");
  assert.equal(pt.set_price, true);
  assert.equal(pt.price, 1000000);
  assert.equal(pt.start, "2026-12-17");
  assert.equal(pt.end, "2027-04-16");
  assert.equal(jobs["pt-20"].total, 1000000);
  assert.equal(jobs["mou-set"].lines[0].set_price, false);
  // 시험 메모는 실제 메모와 섞이지 않게
  for (const j of Object.values(jobs)) assert.match(j.memo, /로봇 시험\(저장 안 함\)/);
});

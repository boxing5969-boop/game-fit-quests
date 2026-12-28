import { test } from "node:test";
import assert from "node:assert/strict";
import {
  amountAfter, amountBefore, BROJ_CARD_LIST, cardName, datesIn, doneNote, existingCoverage, finishCounts, isForbiddenButton, isIdle,
  isThisMonthKst, keypadKeys, maskName, needsBrowser, newResult, payDayFor, phoneDashed, phoneDigits11, phoneTail8, periodFrom, searchCount, searchSettled, splitPending,
  summaryText, toSaleJob, wonNumber,
} from "../src/plan.mjs";

const NOW = new Date("2026-12-12T11:00:00Z"); // 한국 12/12 20:00

test("카드사 이름 — 브로제이 결제 창 목록 13곳(12/17 화면) 안에서만", () => {
  assert.equal(cardName("KB"), "KB국민카드");
  assert.equal(cardName("woori"), "우리카드");
  assert.equal(cardName("BC"), "BC카드");
  assert.equal(cardName("NH"), "NH농협카드");
  assert.equal(cardName("CITI"), "씨티카드");
  assert.equal(cardName("KAKAOBANK"), "카카오뱅크");
  assert.equal(cardName("삼성카드"), "삼성카드"); // 이미 브로제이 이름(시험 --probe-card=삼성카드)
  // 목록 밖 · 빈 코드 = null → 카드사 칸은 「선택」 그대로 + 기록에 「카드사 확인」(「직접입력」 창은 쓰지 않음)
  assert.equal(cardName("KAKAO"), null);
  assert.equal(cardName(""), null);
  assert.equal(cardName(null), null);
  for (const n of BROJ_CARD_LIST) assert.equal(cardName(n), n);
});

test("옵션 창 · 장바구니 글에서 이용일 · 정가 읽기(12/17 화면 글)", () => {
  const box = "락커\n개인락커 3개월\n종목\n운동복 &락카 렌탈\n이용기간\n3개월\n이용일\n2026-12-24 ~ 2027-03-23\n락커룸\n선택하기\n₩30,000\n이용일\n~\n상품의 이용기간에 맞춰 종료일이 자동으로 변경됩니다.";
  assert.deepEqual(periodFrom(box), { start: "2026-12-24", end: "2027-03-23" });
  const cart = "이용일 | 2026-12-17 | ~ | 2027-03-16 | 락커룸";
  assert.deepEqual(periodFrom(cart), { start: "2026-12-17", end: "2027-03-16" });
  assert.equal(periodFrom("일반상품 복싱 붕대"), null);
  assert.equal(wonNumber("50,000"), 50000);
  assert.equal(wonNumber("₩1,580,000"), 1580000);
  assert.equal(wonNumber(""), null);
});

test("할인 키패드 — 지시문 예와 같은 금액", () => {
  assert.deepEqual(keypadKeys(378000), ["3", "7", "8", "00", "0"]);
  assert.deepEqual(keypadKeys(18000), ["1", "8", "00", "0"]);
  assert.deepEqual(keypadKeys(2000), ["2", "00", "0"]);
  assert.deepEqual(keypadKeys(1500), ["1", "5", "00"]);
  assert.deepEqual(keypadKeys(0), []);
});

test("이번 달 결제일만 날짜를 바꾼다", () => {
  assert.equal(isThisMonthKst("2026-12-01", NOW), true);
  assert.equal(isThisMonthKst("2026-11-30", NOW), false);
  assert.equal(isThisMonthKst(null, NOW), false);
  // 한국 1일 새벽(UTC 전날)
  assert.equal(isThisMonthKst("2027-01-01", new Date("2026-12-31T16:30:00Z")), true);
});

test("결제일 — 오늘 결제는 그대로 · 이번 달 지난 날만 달력(12/17)", () => {
  assert.equal(payDayFor("2026-12-12", NOW), null); // 오늘(한국 12/12) — 결제창 「현재 시간」 그대로
  assert.equal(payDayFor("2026-12-11", NOW), "2026-12-11");
  assert.equal(payDayFor("2026-11-30", NOW), null); // 지난달 — 「현재 시간」
  assert.equal(payDayFor(null, NOW), null);
  const morning = new Date("2026-12-16T22:12:00Z"); // 한국 12/17 07:12 — 어젯밤 결제는 어제 날짜로
  assert.equal(payDayFor("2026-12-16", morning), "2026-12-16");
  assert.equal(payDayFor("2026-12-17", morning), null);
});

test("이름 · 번호", () => {
  assert.equal(maskName("김민수"), "김○○");
  assert.equal(maskName(""), "회원");
  assert.equal(phoneTail8("01012345678"), "12345678");
  assert.equal(phoneTail8("010-1234-5678"), "12345678");
  // 12/15 실제 신규 등록 창: 칸 글을 다 골라 11자리를 치면 010-1234-5678 — 프로그램은 11자리를 친다
  assert.equal(phoneDigits11("010-1234-5678"), "01012345678");
  assert.equal(phoneDigits11("01012345678"), "01012345678");
  assert.equal(phoneDigits11("1012345678"), null);
  assert.equal(phoneDigits11("02-123-4567"), null);
  assert.equal(phoneDashed("01012345678"), "010-1234-5678");
  assert.equal(phoneDashed(" 010 1234 5678 "), "010-1234-5678");
  assert.equal(phoneDashed("0101234567"), null);
});

test("검색 수 · 금액 읽기", () => {
  assert.equal(searchCount("고객 목록\n검색 수: 1\n"), 1);
  assert.equal(searchCount("검색 수 0"), 0);
  assert.equal(searchCount("없음"), null);
  // 12/28: 검색 전 전체 인원을 「같은 번호」로 세지 않는다
  assert.equal(searchSettled({ count: 734, matched: 0, stableMs: 9000 }), false);
  assert.equal(searchSettled({ count: 734, matched: 1, stableMs: 9000 }), false);
  assert.equal(searchSettled({ count: null, matched: 0, stableMs: 9000 }), false);
  assert.equal(searchSettled({ count: 1, matched: 0, stableMs: 9000 }), false);
  assert.equal(searchSettled({ count: 1, matched: 1, stableMs: 800 }), true);
  assert.equal(searchSettled({ count: 2, matched: 2, stableMs: 800 }), true);
  assert.equal(searchSettled({ count: 0, matched: 0, stableMs: 800 }), false);
  assert.equal(searchSettled({ count: 0, matched: 0, stableMs: 3200 }), true);
  assert.equal(amountAfter("장바구니 … 결제하기 162,000원", "결제하기"), 162000);
  assert.equal(amountAfter("총 결제금액\n540,000", "총 결제금액"), 540000);
  assert.equal(amountAfter("x", "결제하기"), null);
  // 장바구니 단추는 금액이 앞(「3 ₩580,000 결제하기」) — 12/17
  assert.equal(amountBefore("옵션 변경\n3\n₩580,000 결제하기", "결제하기"), 580000);
  assert.equal(amountBefore("₩162,000 결제하기", "결제하기"), 162000);
  assert.equal(amountBefore("결제하기", "결제하기"), null);
});

test("날짜 읽기 · 이미 있는 상품", () => {
  assert.deepEqual([...datesIn("2026.12.12 ~ 2027.03.11")], ["2026-12-12", "2027-03-11"]);
  assert.deepEqual([...datesIn("26.1.5~26.2.4")], ["2026-01-05", "2026-02-04"]);
  const lines = [{ product: "153복싱짐 프리미엄 무제한 3개월 수강권", start: "2026-12-12", end: "2027-03-11" }];
  assert.equal(existingCoverage("김○○ 153복싱짐 프리미엄 무제한 3개월 수강권 2026.12.12 ~ 2027.03.11", lines), "all");
  assert.equal(existingCoverage("153복싱짐 프리미엄 무제한 3개월 수강권 2026.09.01 ~ 2026.11.30", lines), "none");
  const two = [...lines, { product: "운동복 1개월", start: "2026-12-12", end: "2027-01-11" }];
  assert.equal(existingCoverage("153복싱짐 프리미엄 무제한 3개월 수강권 2026.12.12 ~ 2027.03.11", two), "some");
});

const order = {
  order_id: "o1", paid_day: "2026-12-10",
  member: { name: "김민수", phone: "01012345678", gender: "남성", birth: "1990-01-01" },
  pay: { total: 198000, card: "HANA", appr_num: "12345678" },
  memo: "마이복서153 앱 결제 12/10 09:00 · 승인번호 12345678",
  lines: [{ product: "153복싱짐 1개월 주3회 기간권", start: "2026-12-10", end: "2027-01-09", price: 220000, discount: 22000, amount: 198000 }],
  desk: [], checks: [], attempts: 0,
};

test("할 일 나누기 — desk · 성별 없는 진흥회 · 사진 꺼짐", () => {
  const s = splitPending({
    q: { photo_enabled: false, orders: [order, { ...order, order_id: "o2", desk: ["보호자 결제"] }], cancels: [], refunds: [] },
    kwsa: { rows: [{ phone: "010", gender: "여성" }, { phone: "011", gender: null }] },
    naver: { rows: [{ id: "n1", desk: [] }, { id: "n2", desk: ["1일권"] }] },
    photos: [{ r_photo_b64: "x" }],
  });
  assert.equal(s.orders.length, 1);
  assert.equal(s.orderDesk.length, 1);
  assert.equal(s.kwsa.length, 1);
  assert.equal(s.kwsaDesk.length, 1);
  assert.equal(s.naver.length, 1);
  assert.equal(s.naverDesk.length, 1);
  assert.equal(s.photos.length, 0); // 사진이 꺼져 있으면 0
  assert.equal(isIdle(s), false);
  assert.equal(needsBrowser(s), true);
  const idle = splitPending({ q: { orders: [], cancels: [], refunds: [] }, kwsa: { rows: [] }, naver: { rows: [] }, photos: [] });
  assert.equal(isIdle(idle), true);
  const refundsOnly = splitPending({ q: { orders: [], cancels: [], refunds: [{ order_id: "r" }] }, kwsa: null, naver: null, photos: [] });
  assert.equal(needsBrowser(refundsOnly, { refundMode: "skip" }), false);
  assert.equal(needsBrowser(refundsOnly, { refundMode: "auto" }), true);
});

test("판매 한 건 모양 — 앱 결제 · 네이버 · 진흥회", () => {
  const a = toSaleJob("order", order, NOW);
  assert.equal(a.method, "카드");
  assert.equal(a.card, "하나카드");
  assert.equal(a.payDay, "2026-12-10");
  assert.equal(a.dupMemo, "승인번호 12345678");
  assert.match(a.customerNote, /앱 결제 12\/10/);
  const old = toSaleJob("order", { ...order, paid_day: "2026-11-18" }, NOW);
  assert.equal(old.payDay, null); // 지난달은 「현재 시간」
  assert.equal(toSaleJob("order", { ...order, paid_day: "2026-12-12" }, NOW).payDay, null); // 오늘 결제도 「현재 시간」(12/17)

  const n = toSaleJob("naver", { ...order, id: "n1", pay: { total: 198000, method: "네이버페이" } }, NOW);
  assert.equal(n.method, "네이버페이");
  assert.equal(n.id, "n1");
  assert.equal(n.dupMemo, "네이버 예약 결제");

  const k = toSaleJob("kwsa", {
    phone: "01099998888", name: "이영희", gender: "여성", start: "2026-12-14", end: "2027-03-13",
    product: "153복싱짐 프리미엄 무제한 3개월 수강권", list_price: 540000, discount: 378000, amount: 162000,
    memo: "생활건강체육진흥회 3개월(진흥회 결제 · 계좌이체) · 마이복서153 진흥회 명단 12/12", customer_note: "생활건강체육진흥회 3개월 · 마이복서153 진흥회 명단", attempts: 0,
  }, NOW);
  assert.equal(k.method, "계좌이체");
  assert.equal(k.total, 162000);
  assert.equal(k.lines[0].discount, 378000);
  assert.equal(k.payDay, null);
});

test("기록 한 줄 · 알림 · 회차 결과", () => {
  const a = toSaleJob("order", order, NOW);
  const n = doneNote(a, { isNew: true });
  assert.match(n, /하나카드 승인 12345678/);
  assert.match(n, /새 고객/);
  // 목록 밖 카드사 코드 — 카드사 칸은 비우고 기록에 남긴다(12/17)
  const odd = toSaleJob("order", { ...order, pay: { ...order.pay, card: "JEJU" } }, NOW);
  assert.equal(odd.card, null);
  assert.equal(odd.cardCode, "JEJU");
  assert.match(doneNote(odd), /카드사 확인\(코드 JEJU\) 승인 12345678/);
  const r = newResult();
  assert.equal(summaryText(r), "");
  assert.deepEqual(finishCounts(r), {});
  r.done.push("김○○ 1개월 198,000원");
  r.desk.push("이○○ 성별 없음");
  r.locker = true;
  assert.match(summaryText(r), /넣음 1건/);
  assert.match(summaryText(r), /데스크 확인 1건/);
  assert.match(summaryText(r), /락카 번호/);
  assert.deepEqual(finishCounts(r), { done: 1, desk: 1 });
});

test("누르지 않는 단추", () => {
  for (const b of ["삭제", "거래 수정", "OPEN", "홀딩", "문자 보내기", "전체동의", "환불"]) assert.equal(isForbiddenButton(b), true, b);
  for (const b of ["상품구매", "옵션 변경", "결제하기", "계약서 미작성", "변경 완료", "확인"]) assert.equal(isForbiddenButton(b), false, b);
  assert.equal(isForbiddenButton("환불", { allowRefund: true }), false);
});

import { addDays, parseHoldProducts, holdAlreadyIn, holdNote } from "../src/plan.mjs";

test("홀딩 — 상품 묶음 · 이미 있음 · 단추", () => {
  const t = "멤버십\n활성\n153복싱짐 프리미엄 무제한 3개월 수강권\n취소\n2026-12-14 ~ 2027-04-13\n홀딩 1회, 15일 남음\n2026-12-14 ~ 2027-04-28\n락커\n개인락커 5개월\n2026-12-20 ~ 2027-05-19\n2026-12-20 ~ 2027-06-03";
  const p = parseHoldProducts(t);
  assert.equal(p.length, 2);
  assert.deepEqual(p[0], { kind: "membership", start: "2026-12-14", end: "2027-04-13", newEnd: "2027-04-28" });
  assert.equal(addDays(p[0].end, 15), p[0].newEnd);
  assert.equal(holdAlreadyIn(["1\t153복싱짐 수강권\t멤버십\t2026-12-15\t2026-12-29\t15\t1"], "2026-12-15", 15), true);
  assert.equal(holdAlreadyIn(["1\t153복싱짐 수강권\t멤버십\t2026-12-15\t2026-12-29\t14\t1"], "2026-12-15", 15), false);
  assert.equal(isForbiddenButton("홀딩하기", { allowHold: true }), false);
  assert.equal(isForbiddenButton("홀딩 취소", { allowHold: true }), true);
  assert.equal(isForbiddenButton("홀딩하기"), true);
  assert.match(holdNote({ kind_label: "일반 홀딩", days: 15, start: "2026-12-15", end: "2026-12-29" }, ["membership", "locker"], p[0]), /일반 홀딩 15일 · 2026-12-15~2026-12-29 · 수강권 · 락커 · 수강권 끝 2027-04-13→2027-04-28/);
});

import { transferAlreadyIn, transferNote } from "../src/plan.mjs";

test("양도 — 이미 있음 · 기록 한 줄 · 단추(12/17 실제 양도 표 글)", () => {
  // 12/17 브로제이 양도 표 한 줄(innerText) 모양 — 멤버십 칸 「상품 / 양도 일수:N」 · 처리일시 「YYYY-MM-DD (요일) hh:mm:ss」
  const row = "1 양도인 받는분 153복싱짐 1개월 주3회 기간권 / 양도 일수:8 - - - 사유 이용희 2026-12-17 (목) 09:47:21 작성하기";
  assert.equal(transferAlreadyIn([row], "받는분", "2026-12-17"), true);
  assert.equal(transferAlreadyIn([row], "받는분", "2026-12-18"), false);
  assert.equal(transferAlreadyIn([row], "다른분", "2026-12-17"), false);
  assert.equal(transferAlreadyIn([row], "", "2026-12-17"), false); // 이름을 모르면 「이미 있음」으로 보지 않는다
  const n = transferNote({ to: { name: "홍길순", phone: "01011112222" } }, [{ product: "153복싱짐 프리미엄 무제한 3개월 수강권", days: 90, newStart: "2027-03-23", newEnd: "2027-06-20" }], "홍길순");
  assert.equal(n, "양도 프리미엄 무제한 3개월 수강권 90일 2027-03-23~06-20 → 홍○○(2222) · 양도 비용 0원(수수료는 데스크) · 프로그램");
  // 마지막 「양도하기」만 양도 단계에서 누를 수 있다 — 「계약서 작성 후 양도」 · 「양도인 결제」(submit 단추) · 「양수인 결제」는 늘 막는다
  assert.equal(isForbiddenButton("양도하기"), true);
  assert.equal(isForbiddenButton("양도하기", { allowTransfer: true }), false);
  for (const b of ["계약서 작성 후 양도", "양도인 결제", "양수인 결제", "양도 취소"]) assert.equal(isForbiddenButton(b, { allowTransfer: true }), true, b);
  assert.equal(isForbiddenButton("다음", { allowTransfer: true }), false);
});

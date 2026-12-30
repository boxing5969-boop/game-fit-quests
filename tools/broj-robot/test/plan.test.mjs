import { test } from "node:test";
import assert from "node:assert/strict";
import {
  amountAfter, amountBefore, BROJ_CARD_LIST, cardName, datesIn, doneNote, existingCoverage, finishCounts, isForbiddenButton, isIdle,
  isThisMonthKst, keypadKeys, maskName, needsBrowser, newResult, payDayFor, phoneDashed, phoneDigits11, phoneTail8, periodFrom, searchCount, searchSettled, splitPending,
  summaryText, toSaleJob, wonNumber, daysBetween, findOrder, phoneRegex,
  addMonths, cartProblem, errText, followOn, monthsBetween, nextTry, packNotices, passOverlap, scrub, summaryParts,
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
  // 다시 시도 때 매출내역에서 찾는 글 — 입력번호(그 결제만의 번호) · DB 메모 그대로 · 승인번호(12/30)
  assert.ok(a.dupNeedles.includes("승인번호 12345678"));
  assert.ok(a.memo.endsWith(`입력번호 ${a.code}`));
  assert.match(a.customerNote, /앱 결제 12\/10/);
  const old = toSaleJob("order", { ...order, paid_day: "2026-11-18" }, NOW);
  assert.equal(old.payDay, null); // 지난달은 「현재 시간」
  assert.equal(toSaleJob("order", { ...order, paid_day: "2026-12-12" }, NOW).payDay, null); // 오늘 결제도 「현재 시간」(12/17)

  const n = toSaleJob("naver", { ...order, id: "n1", pay: { total: 198000, method: "네이버페이" } }, NOW);
  assert.equal(n.method, "네이버페이");
  assert.equal(n.id, "n1");
  assert.ok(!n.dupNeedles.includes("네이버 예약 결제")); // 흔한 글로 찾지 않는다 — 같은 달 다른 결제를 이번 것으로 본다(12/30)
  assert.equal(findOrder([{ memo: "네이버 예약 결제 12/03 · 마이복서153 데스크 확인 12/03 · 예약번호 1", paid: 198000 }], n), null);

  const k = toSaleJob("kwsa", {
    phone: "01099998888", name: "이영희", gender: "여성", start: "2026-12-14", end: "2027-03-13",
    product: "153복싱짐 프리미엄 무제한 3개월 수강권", list_price: 540000, discount: 378000, amount: 162000,
    memo: "생활건강체육진흥회 3개월(진흥회 결제 · 계좌이체) · 마이복서153 진흥회 명단 12/12", customer_note: "생활건강체육진흥회 3개월 · 마이복서153 진흥회 명단", attempts: 0,
  }, NOW);
  assert.equal(k.method, "계좌이체");
  assert.equal(k.total, 162000);
  assert.equal(k.lines[0].discount, 378000);
  assert.equal(k.payDay, null);
  assert.equal(k.code, "K2612148888"); // 진흥회는 시작일 + 뒤 4자리(번호 전체를 메모에 쓰지 않는다)
  assert.ok(!k.memo.includes("01099998888"));
});

test("말일 밤 결제는 1일 아침에 넣어도 말일로(12/30) — 사흘 넘게 지난 지난달은 「현재 시간」", () => {
  const jan1 = new Date("2026-12-31T22:12:00Z"); // 한국 2027-01-01 07:12
  assert.equal(payDayFor("2026-12-31", jan1), "2026-12-31");
  assert.equal(payDayFor("2026-12-30", jan1), "2026-12-30");
  assert.equal(payDayFor("2026-12-29", jan1), null);
  assert.equal(payDayFor("2027-01-01", jan1), null);
  assert.equal(payDayFor("2027-01-02", jan1), null); // 앞날(시계가 어긋난 경우) — 그대로
  assert.equal(daysBetween("2026-12-31", "2027-01-01"), 1);
});

test("번호로 찾기 — 뒤 4자리만 같은 다른 회원은 잡지 않는다(12/30)", () => {
  const re = phoneRegex("01012345678");
  assert.ok(re.test("남성 010-1234-5678 멤버십"));
  assert.ok(re.test("01012345678"));
  assert.ok(!re.test("남성 010-9999-5678"));
  assert.ok(!re.test("010-1234-56789"));
  assert.ok(!phoneRegex("").test("010-1234-5678"));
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

import { addDays, parseHoldProducts, holdAlreadyIn, holdNote, holdPreview } from "../src/plan.mjs";

test("홀딩 — 상품 묶음 · 이미 있음 · 단추", () => {
  const t = "멤버십\n활성\n153복싱짐 프리미엄 무제한 3개월 수강권\n취소\n2026-12-14 ~ 2027-04-13\n홀딩 1회, 15일 남음\n2026-12-14 ~ 2027-04-28\n락커\n개인락커 5개월\n2026-12-20 ~ 2027-05-19\n2026-12-20 ~ 2027-06-03";
  const p = parseHoldProducts(t);
  assert.equal(p.length, 2);
  assert.deepEqual(p[0], { kind: "membership", start: "2026-12-14", end: "2027-04-13", newStart: "2026-12-14", newEnd: "2027-04-28" });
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

// ── 12/30 전수 검수 ─────────────────────────────────────────────

test("고객 줄 글 — 상품 이름과 날짜를 짝지어 본다(다른 상품의 날짜와 섞이면 없는 것을 「이미 있음」으로 봤다)", () => {
  // 3월에 실제로 생길 모양: 새 수강권 3/23~6/22 · 이미 끝난 운동복 12/23~3/22 · 산 것은 새 운동복 3/23~6/22
  const row = "홍길동 남성 010-1234-5678 153복싱짐 프리미엄 무제한 3개월 수강권 2027.03.23 ~ 2027.06.22 운동복 3개월 2026.12.23 ~ 2027.03.22 600,000";
  assert.equal(existingCoverage(row, [{ product: "운동복 3개월", start: "2027-03-23", end: "2027-06-22" }]), "none");
  assert.equal(existingCoverage(row, [{ product: "운동복 3개월", start: "2026-12-23", end: "2027-03-22" }]), "all");
  assert.equal(existingCoverage(row, [
    { product: "153복싱짐 프리미엄 무제한 3개월 수강권", start: "2027-03-23", end: "2027-06-22" },
    { product: "운동복 3개월", start: "2027-03-23", end: "2027-06-22" }]), "some");
});

test("달 계산 — 앱 DB(시작 + m개월 − 1일)와 같다 · 말일", () => {
  assert.equal(addMonths("2027-01-31", 1), "2027-02-28");
  for (const [s, e, m] of [["2026-12-14", "2027-04-13", 4], ["2026-12-30", "2027-03-29", 3], ["2027-01-31", "2027-02-27", 1], ["2026-11-30", "2027-02-27", 3], ["2026-12-30", "2027-03-30", null]]) {
    assert.equal(monthsBetween(s, e), m, `${s}~${e}`);
  }
});

test("이어 넣기 — 남은 락커 · 운동복 끝 다음 날부터 · 끝난 것 · 예정인 것 · 수강권은 그대로", () => {
  const line = (more = {}) => ({ product: "개인락커 5개월", type: "락커", start: "2026-12-20", end: "2027-05-19", ...more });
  const t = (more = {}) => ({ type: "락커", name: "개인락커 1개월", start: "2026-11-22", end: "2026-12-21", status: "SOON_INACTIVE", ...more });
  // 12/11 실제: 락커 51번이 12/21 까지 → 12/22~05/21
  const a = followOn([line()], [t()]);
  assert.deepEqual([a.lines[0].start, a.lines[0].end], ["2026-12-22", "2027-05-21"]);
  assert.equal(a.moved.length, 1);
  assert.equal(followOn([line()], [t({ status: "INACTIVE" })]).moved.length, 0); // 환불 · 끝남
  assert.equal(followOn([line()], [t({ end: "2026-12-19" })]).moved.length, 0); // 바로 전날 끝 — 안 겹침
  // 지금은 비어 있고 뒤에 예정만 잡혀 있음 → 어디에 이을지 사람이 정한다
  assert.match(followOn([line()], [t({ start: "2027-02-01", end: "2027-04-30", status: "SOON_ACTIVE" })]).ask, /예정\(02\/01~04\/30\)과 겹쳐 어디에 이어 넣을지/);
  // 이용 중 다음에 예정까지 → 예정 끝 다음 날부터
  const c = followOn([line({ start: "2026-12-30", end: "2027-03-29" })], [t({ end: "2026-12-31" }), t({ start: "2027-01-01", end: "2027-03-31", status: "SOON_ACTIVE" })]);
  assert.deepEqual([c.lines[0].start, c.lines[0].end, c.ask, c.moved.length], ["2027-04-01", "2027-06-30", null, 1]);
  // 락커를 두 칸 쓰는 회원 → 사람이 정한다
  assert.match(followOn([line()], [t({ end: "2027-01-10" }), t({ end: "2027-05-31" })]).ask, /락커 두 칸을 쓰고 있어 어디에 이어 넣을지/);
  assert.match(followOn([line({ start: "2027-01-11", end: "2027-04-10" })], [t({ end: "2027-01-10" }), t({ end: "2027-05-31" })]).ask, /두 칸/); // 한 칸이 끝나는 날에 맞춘 연장
  assert.equal(followOn([line({ type: "대여권", product: "운동복 5개월" })], [t()]).moved.length, 0); // 종류가 다름
  assert.equal(followOn([line({ type: "멤버십" })], [t({ type: "멤버십" })]).moved.length, 0);
  assert.equal(followOn([line()], undefined).moved.length, 0); // 고객 정보를 못 읽은 날은 계획대로
  assert.deepEqual(passOverlap([line({ type: "멤버십" })], [t({ type: "멤버십" })]), ["수강권이 12/21까지 남아 있는데 12/20부터 넣음 — 2일 겹쳐요"]);
});

test("알림 — 300자에서 잘리지 않게 나누고 · 번호는 뒤 4자리만 · 언제 다시 하는지 사실대로", () => {
  const long = Array.from({ length: 6 }, (_, i) => `${"가".repeat(100)}${i}`);
  const packs = packNotices([...long, "앱 결제 취소 — 환불을 눌러 주세요: 30,000원"]);
  assert.ok(packs.every((x) => x.length <= 290));
  assert.match(packs.at(-1), /환불을 눌러 주세요: 30,000원$/);
  assert.equal(packNotices(["나".repeat(500)])[0].length, 290);
  assert.deepEqual(packNotices([]), []);
  assert.equal(scrub("고객 01012345678 · 010-1234-5678 · 승인번호 87654321 · 100,000원"), "고객 …5678 · …5678 · 승인번호 87654321 · 100,000원");
  // 화면 찾기 오류 — 번호가 정규식 모양으로 실리고, 뒤에 화면 조각이 길게 붙는다
  const err = new Error(`locator.click: Timeout 15000ms exceeded. getByText(${phoneRegex("01012345678")})\nCall log:\n  - waiting for 홍길동 010-1234-5678`);
  assert.doesNotMatch(errText(err), /1234|홍길동|Call log/);
  assert.match(errText(err), /Timeout 15000ms exceeded/);
  assert.equal(errText(null), "");
  assert.equal(nextTry(new Date("2026-12-30T14:20:00Z")), "아침 7시쯤 다시 해요"); // 23:20
  assert.equal(nextTry(new Date("2026-12-30T05:00:00Z")), "20분쯤 뒤 다시 해요"); // 14:00
  const r = { ...newResult(), failed: ["홍○○ 결제"] };
  assert.match(summaryText(r, { handoff: true }), /클로드 크롬이 이어서 해 봐요/);
  assert.match(summaryText(r, { now: new Date("2026-12-30T05:00:00Z") }), /20분쯤 뒤 다시 해요/);
  assert.equal(summaryParts(newResult()).length, 0);
});

test("다시 시도 표시 — 관리자가 시도 수를 0 으로 돌려도 지난 기록이 있으면 다시 하는 건으로 본다", () => {
  const row = { order_id: "a1b2c3d4-1", paid_day: "2026-12-30", memo: "마이복서153 앱 결제", pay: { total: 1 }, lines: [] };
  assert.equal(toSaleJob("order", { ...row, attempts: 0, last_note: null }).tried, false);
  assert.equal(toSaleJob("order", { ...row, attempts: 0, last_note: "막힘 · 다시 시도(대표)" }).tried, true);
  assert.equal(toSaleJob("order", { ...row, attempts: 1 }).tried, true);
});

test("홀딩 미리보기 — 수강권 둘이면 뒤 것까지 같은 일수로 밀려야 넣는다(12/30 실제 화면)", () => {
  const m = (start, end, newStart, newEnd) => ({ kind: "membership", start, end, newStart, newEnd });
  const real = [m("2026-11-25", "2027-03-26", "2026-11-25", "2027-04-10"), m("2027-03-27", "2027-04-03", "2027-04-11", "2027-04-18")];
  const r = holdPreview([...real, { kind: "locker", start: "2026-12-01", end: "2027-01-31", newStart: "2026-12-01", newEnd: "2027-02-15" }], 15, 2);
  assert.equal(r.mem.newEnd, "2027-04-18"); // 앱 끝과 견줄 날은 맨 뒤 수강권
  assert.deepEqual(r.items, ["membership", "locker"]);
  assert.deepEqual(r.ends, { locker: "2027-02-15" });
  assert.match(holdPreview([real[0], m("2027-03-27", "2027-04-03", "2027-03-27", "2027-04-18")], 15, 2).desk, /겹침/); // 끝만 늘고 시작은 그대로
  assert.match(holdPreview([real[0]], 15, 2).why, /2개인데 홀딩 창에는 1개/);
  assert.match(holdPreview([real[0], m("2027-03-27", "2027-04-03", null, null)], 15, 2).why, /2개 가운데 1개/);
  assert.deepEqual(holdPreview([m("2026-11-25", "2027-03-26", null, null)], 15, 1), { wait: true, why: null }); // 아직 안 뜸 → 기다림
  assert.match(holdPreview([m("2026-11-25", "2027-03-26", "2026-11-25", "2027-04-09")], 15, 1).why, /≠/);
  assert.match(holdPreview([], 15, 1).why, /홀딩할 수강권이 없음/);
});

import { strangeArgs } from "../src/plan.mjs";

test("모르는 옵션 — 오타가 진짜 회차로 돌지 않게(12/30)", () => {
  assert.deepEqual(strangeArgs([]), []);
  assert.deepEqual(strangeArgs(["--dry-run", "--show", "--only=orders,naver", "--selftest", "--steps=결제 창 exam,홀딩 내역", "--rental-sync", "--no-pull", "--probe-lists"]), []);
  assert.deepEqual(strangeArgs(["--probe=01012345678", "--probe-day=2026-12-16", "--probe-card=삼성카드", "--probe-all", "--probe-all=01012345678", "--probe-shapes=mou-full", "--probe-transfer=01012345678:01087654321", "--probe-needle=승인번호 123"]), []);
  assert.deepEqual(strangeArgs(["--dry"]), ["--dry"]);
  assert.deepEqual(strangeArgs(["--probe", "01012345678"]), ["--probe", "01012345678"]);
  assert.deepEqual(strangeArgs(["dry-run"]), ["dry-run"]);
});

import { ASK, carryAsk, deskTwin, isMonthBefore, monthsBack, nearPass, otherPayment } from "../src/plan.mjs";

test("매출내역 몇 달 앞까지 — 결제한 달 · 월초에는 늘 지난달까지(1월 1일에 말일 결제를 못 보고 또 넣지 않게)", () => {
  const at = (d) => new Date(`${d}T03:00:00Z`);
  assert.equal(monthsBack(["2026-12-30"], at("2026-12-30")), 0);
  assert.equal(monthsBack(["2026-12-31"], at("2027-01-01")), 1);
  assert.equal(monthsBack([null], at("2027-01-07")), 1);
  assert.equal(monthsBack([null, "2026-12-31"], at("2027-01-08")), 1);
  assert.equal(monthsBack([null], at("2027-01-08")), 0);
  assert.equal(monthsBack(["2026-10-13"], at("2026-12-30")), 2);
  assert.equal(monthsBack(["2025-10-13"], at("2026-12-30")), 3);
  assert.equal(isMonthBefore("2026-12-01 ~ 2026-12-31", "2026-11-01 ~ 2026-11-30"), true);
  assert.equal(isMonthBefore("2027-01-01 ~ 2027-01-31", "2026-12-01 ~ 2026-12-31"), true);
  assert.equal(isMonthBefore("2026-12-01 ~ 2026-12-31", "2026-12-01 ~ 2026-12-31"), false);
  assert.equal(isMonthBefore("", "2026-11-01 ~ 2026-11-30"), false);
});

test("데스크가 먼저 넣은 것 — 같은 금액 · 사흘 전부터 · 용품만 산 결제는 금액이 달라도", () => {
  const job = { total: 50000, paidDay: "2026-12-30", lines: [{ product: "복싱 12온스 글러브", start: null }], dupNeedles: ["승인번호 1"] };
  const o = (paid, at, memo = "") => ({ paid, at, memo });
  assert.equal(deskTwin([o(50000, "2026-12-29")], job).why, "twin");
  assert.equal(deskTwin([o(50000, "2026-12-26")], job), null);
  assert.equal(deskTwin([o(60000, "2026-12-30")], job).why, "goods");
  assert.equal(deskTwin([o(60000, "2026-12-30", "마이복서153 앱 결제 12/29 · 승인번호 9")], job), null);
  assert.equal(deskTwin([o(60000, "2026-12-30")], { ...job, lines: [{ product: "운동복 3개월", start: "2026-12-30" }] }), null);
});

test("시작일이 며칠 다른 같은 이용권 — 데스크가 하루 다르게 넣은 PT · 락커", () => {
  const t = (o) => ({ type: "예약권", name: "퍼스널 트레이닝 20회권", start: "2026-12-29", end: "2027-04-28", status: "ACTIVE", ...o });
  const pt = [{ type: "예약권", product: "퍼스널 트레이닝 20회권", start: "2026-12-30", end: "2027-04-29" }];
  assert.ok(nearPass(pt, [t()]));
  assert.equal(nearPass(pt, [t({ start: "2026-12-30", end: "2027-04-29" })]), null); // 똑같은 것은 「이미 있음」이 본다
  assert.equal(nearPass(pt, [t({ start: "2026-12-10" })]), null);
  assert.equal(nearPass(pt, [t({ status: "INACTIVE" })]), null);
  assert.equal(nearPass(pt, [t({ name: "퍼스널 트레이닝 10회권" })]), null);
  assert.ok(nearPass([{ type: "락커", product: "개인락커 3개월", start: "2026-12-30", end: "2027-03-29" }], [t({ type: "락커", name: "", start: "2026-12-31", end: "2027-03-30" })]));
  assert.ok(nearPass([{ product: "3개월", start: "2026-12-30", end: "2027-03-29" }], [t({ type: "멤버십", name: "3개월", start: "2026-12-28" })])); // 진흥회 줄은 종류가 없을 수 있다
});

test("다른 앱 결제로 들어간 것 — 마일리지로 금액이 달라져도 14일 안이면 묻는다", () => {
  const job = { total: 462000, paidDay: "2026-12-30", lines: [], dupNeedles: ["승인번호 22222222"] };
  const o = (paid, at, memo) => ({ paid, at, memo });
  assert.equal(otherPayment([o(480000, "2026-12-30", "마이복서153 앱 결제 12/30 · 승인번호 11111111")], job).paid, 480000);
  assert.equal(otherPayment([o(480000, "2026-11-30", "마이복서153 앱 결제 11/30 · 승인번호 11111111")], job), null);
  assert.equal(otherPayment([o(462000, "2026-12-30", "마이복서153 앱 결제 12/30 · 승인번호 22222222")], job), null); // 내 것
  assert.equal(otherPayment([o(462000, "2026-12-30", ""), o(480000, "2026-12-30", "입력번호 aa")], job), null); // 데스크가 넣은 것이 따로 있다
});

test("「다시 시도」는 그 글에 적힌 확인만 건너뛴다 · 다시 막히면 확인을 이어 적는다", () => {
  const row = (last_note) => ({ order_id: "a1b2c3d4-0", memo: "마이복서153 앱 결제 12/30 17:48", pay: { total: 1 }, lines: [], last_note });
  assert.deepEqual(toSaleJob("order", row(`${ASK.near}(운동복 …) · 다시 시도(대표)`)).asked, ["near"]);
  assert.deepEqual(toSaleJob("order", row("3번 실패: 상품 카드 없음 · 다시 시도(대표)")).asked, []);
  assert.deepEqual(toSaleJob("order", row(`${ASK.twin}(…)`)).asked, []); // 아직 안 눌렀다
  const next = `상품 카드 없음${carryAsk({ asked: ["near"] })}`;
  assert.deepEqual(toSaleJob("order", row(next)).asked, ["near"]);
  assert.equal(carryAsk({ asked: [] }), "");
});

test("홀딩 창 — PT 칸 날짜를 수강권 · 운동복으로 읽지 않고, 홀딩 전부터 겹친 수강권 둘은 그대로 둔다", () => {
  const p = parseHoldProducts("멤버십\n3개월\n2026-12-01 ~ 2027-02-28\n2026-12-01 ~ 2027-03-15\n예약권\n퍼스널 트레이닝 10회권\n2026-12-20 ~ 2027-02-19\n2026-12-20 ~ 2027-03-06\n대여권\n운동복 3개월\n2026-12-01 ~ 2027-02-28\n2026-12-01 ~ 2027-03-15");
  const r = holdPreview(p, 15, 1);
  assert.equal(r.mem.newEnd, "2027-03-15");
  assert.deepEqual(r.items, ["membership", "sportswear"]);
  assert.deepEqual(r.ends, { sportswear: "2027-03-15" });
  const m = (start, end, newStart, newEnd) => ({ kind: "membership", start, end, newStart, newEnd });
  assert.equal(holdPreview([m("2026-12-01", "2027-02-28", "2026-12-01", "2027-03-15"), m("2027-02-20", "2027-05-19", "2027-02-20", "2027-06-03")], 15, 2).mem.newEnd, "2027-06-03");
});

test("장바구니 확인 — 다른 점 하나를 말하고 · 다 맞으면 null", () => {
  const job = { total: 100000, lines: [{ product: "복싱 붕대", start: null }, { product: "운동복 3개월", start: "2026-12-30", end: "2027-03-29" }] };
  const ok = "장바구니 2\n복싱 붕대\n운동복  3개월\n2026-12-30 ~ 2027-03-29\n₩100,000 결제하기";
  assert.equal(cartProblem(ok, job), null);
  assert.match(cartProblem(ok.replace("복싱 붕대", "글러브"), job), /없는 줄: 복싱 붕대/);
  assert.match(cartProblem(ok.replace("2027-03-29", "2027-03-30"), job), /끝 2027-03-29 가 장바구니에 없음/);
  assert.match(cartProblem(ok.replace("2026-12-30", "2026-12-31"), job), /시작 2026-12-30 가 장바구니에 없음/);
  assert.match(cartProblem(ok.replace("장바구니 2", "장바구니 3"), job), /장바구니 3줄 ≠ 계획 2줄/);
  assert.match(cartProblem(ok.replace("100,000", "110,000"), job), /결제하기 110000 ≠ 100000/);
  assert.match(cartProblem("", job), /없는 줄/);
});

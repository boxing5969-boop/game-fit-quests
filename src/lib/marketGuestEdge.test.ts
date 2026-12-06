import { describe, expect, it } from "vitest";
import {
  ORDER_NO_RE,
  OTP_LIMITS,
  PROOF_TTL_MS,
  billProductName,
  ipKey,
  isCancelState,
  isMobile,
  isPaidState,
  makeCode,
  maskPhone,
  newBillId,
  otpLimitReason,
  sameText,
  sanitizeOrderInput,
  signProof,
  verifyProof,
} from "../../supabase/functions/market-guest/rules";

const SECRET = "test-secret";

describe("market-guest 규칙 — 휴대폰 · 인증번호", () => {
  it("휴대폰 번호만 받는다", () => {
    expect(isMobile("01012345678")).toBe(true);
    expect(isMobile("0111234567")).toBe(true);
    expect(isMobile("0212345678")).toBe(false);
    expect(isMobile("010123")).toBe(false);
    expect(maskPhone("010-1234-5678")).toBe("010-****-5678");
    expect(maskPhone("12")).toBe("***");
  });

  it("인증번호는 6자리 · 치우친 값은 버린다", () => {
    const seq = [4_294_500_000, 123];
    let i = 0;
    expect(makeCode((b) => ((b[0] = seq[i++]), b))).toBe("000123");
    expect(makeCode()).toMatch(/^\d{6}$/);
  });

  it("보내기 제한 — 전체 · 번호 · 접속지 · 1분", () => {
    const base = { secSinceLastToPhone: null, phoneDay: 0, ipDay: 0, allDay: 0 };
    expect(otpLimitReason(base)).toBeNull();
    expect(otpLimitReason({ ...base, allDay: OTP_LIMITS.allPerDay })).toBe("all_day");
    expect(otpLimitReason({ ...base, phoneDay: OTP_LIMITS.phonePerDay })).toBe("phone_day");
    expect(otpLimitReason({ ...base, ipDay: OTP_LIMITS.ipPerDay })).toBe("ip_day");
    expect(otpLimitReason({ ...base, secSinceLastToPhone: 30 })).toBe("wait");
    expect(otpLimitReason({ ...base, secSinceLastToPhone: 61 })).toBeNull();
  });
});

describe("market-guest 규칙 — 인증 통과 표", () => {
  it("서명 · 만료 · 번호를 본다", async () => {
    const now = Date.UTC(2026, 11, 7, 3);
    const t = await signProof(SECRET, "01012345678", now);
    expect(await verifyProof(SECRET, t, now + 1000)).toBe("01012345678");
    expect(await verifyProof(SECRET, t, now + PROOF_TTL_MS + 1)).toBeNull();
    expect(await verifyProof("other", t, now)).toBeNull();
    expect(await verifyProof(SECRET, t.replace(/.$/, (c) => (c === "A" ? "B" : "A")), now)).toBeNull();
    expect(await verifyProof(SECRET, "abc", now)).toBeNull();
    expect(await verifyProof(SECRET, 42, now)).toBeNull();
  });
});

describe("market-guest 규칙 — 결제선생", () => {
  it("청구서 번호는 20자 안 · 영문 숫자 · mg 로 시작", () => {
    const id = newBillId(Date.UTC(2026, 11, 7), () => 0.5);
    expect(id).toMatch(/^mg[a-z0-9]{4,18}$/);
    expect(id.length).toBeLessThanOrEqual(20);
    expect(newBillId()).not.toBe(newBillId());
  });

  it("상품 이름은 40자 안", () => {
    expect(billProductName("아디다스 스피드 글러브 외 1개")).toBe("아디다스 스피드 글러브 외 1개");
    expect(billProductName("가".repeat(60))).toHaveLength(40);
    expect(billProductName("")).toBe("153마켓 주문");
  });

  it("승인 · 취소 상태", () => {
    expect(isPaidState("f")).toBe(true);
    expect(isCancelState("C")).toBe(true);
    expect(isCancelState("cancelled")).toBe(true);
    expect(isPaidState("C")).toBe(false);
    expect(sameText("abc", "abc")).toBe(true);
    expect(sameText("abc", "abd")).toBe(false);
  });

  it("주문 번호 모양", () => {
    expect(ORDER_NO_RE.test("G261207-1A2B")).toBe(true);
    expect(ORDER_NO_RE.test("M261207-1A2B")).toBe(false);
    expect(ORDER_NO_RE.test("g261207-1a2b")).toBe(false);
  });

  it("접속지 잠금 단위 — IPv6 는 앞 64비트", () => {
    expect(ipKey("1.2.3.4")).toBe("1.2.3.4");
    expect(ipKey("::ffff:1.2.3.4")).toBe("1.2.3.4");
    expect(ipKey("2001:db8:0:1:aaaa::1")).toBe("2001:db8:0:1::/64");
  });
});

describe("market-guest 규칙 — 주문 입력 다듬기", () => {
  it("모르는 칸은 버리고 길이를 자른다", () => {
    const r = sanitizeOrderInput({
      name: "  김   손님 ",
      items: [{ product_id: "p1", option: " 12oz ", qty: 2.6, evil: 1 }, "x", null, { product_id: 5, qty: "3" }],
      method: "ship",
      addr1: "서울  강남구",
      ref: "abcd1234",
      agree: { privacy: true, terms: "yes", v: "mg1" },
      cost: 1,
    });
    expect(r.name).toBe("김 손님");
    expect(r.items).toEqual([
      { product_id: "p1", option: "12oz", qty: 3 },
      { product_id: "", option: null, qty: 0 },
    ]);
    expect(r.method).toBe("ship");
    expect(r.addr1).toBe("서울 강남구");
    expect(r.ref).toBe("ABCD1234");
    expect(r.agree).toEqual({ privacy: true, terms: false, v: "mg1" });
    expect("cost" in r).toBe(false);
  });

  it("받는 방법 · 추천 코드가 이상하면 비운다", () => {
    const r = sanitizeOrderInput({ method: "drone", ref: "<script>", items: "x" });
    expect(r.method).toBe("");
    expect(r.ref).toBeNull();
    expect(r.items).toEqual([]);
  });

  it("담기는 11줄까지만 보낸다(서버가 10줄 넘으면 막는다)", () => {
    const r = sanitizeOrderInput({ items: Array.from({ length: 30 }, () => ({ product_id: "p", qty: 1 })) });
    expect(r.items).toHaveLength(11);
  });
});

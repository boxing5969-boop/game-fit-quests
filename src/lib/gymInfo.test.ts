import { describe, expect, it } from "vitest";
import { buildGymInfo, GYM_INFO_RE as SERVER_RE, gymBranchOf, isGymInfoTopic, noticeLines, pickReplies, productLines, ruleLines, tidyReply, type GymProduct } from "../../supabase/functions/_shared/gymInfo.ts";
import { GYM_INFO_RE, planOsamiReply } from "@/lib/osamiKb";
import { HOLD_RULE_TEXT } from "@/data/gymPolicies";
import { NORMAL_MONTHLY_DEFAULT } from "@/lib/refundPolicy";

// 2026-12-24 대표님 「오삼이 ai 한테 현재 가격표 시간표 ai 상담원이 답변하고 있는 모든 답변 학습시켜줘」
const cfg = {
  categories: [
    { key: "suhum", keywords: ["수험생"], reply: "수험생 198,000원" },
    { key: "refund", keywords: ["환불"], reply: "환불 계산" },
    { key: "holding", keywords: ["홀딩"], reply: "1개월 최대 7일" },
    { key: "price", keywords: ["가격"], reply: "📋 가격표\n━━━━━\n• 1개월: 220,000원\n혹시 더 궁금하신 점이 있으신가요? 😊" },
    { key: "schedule", keywords: ["시간표"], reply: "아침반 07:00 ~ 09:00" },
    { key: "parking", keywords: ["주차"], reply: "유료 주차장" },
    { key: "pt", keywords: ["re:(?<!지)피티"], reply: "10회 700,000원" },
  ],
};
const P = (o: Partial<GymProduct>): GymProduct => ({ name: "x", price: 1000, category: "membership", branch_name: null, promo: null, ...o });
const now = Date.parse("2026-12-25T10:00:00+09:00");

describe("체육관 안내 자료", () => {
  it("앱과 서버가 같은 낱말로 판별한다", () => expect(GYM_INFO_RE.source).toBe(SERVER_RE.source));
  it("이용 질문은 걸리고 복싱 · 앱 질문은 안 걸린다", () => {
    for (const q of ["가격표", "시간표 알려줘", "3개월 얼마예요", "오늘 몇시까지 해요", "주말에도 열어요?", "주차 돼요?", "샤워실 있어요", "PT 가격", "크리스마스에 열어요"]) expect(isGymInfoTopic(q), q).toBe(true);
    for (const q of ["잽 잘 치는 법", "레벨업 조건", "마일리지", "운동 가기 싫어요", "얼마나 자주 와야 해요"]) expect(isGymInfoTopic(q), q).toBe(false);
  });
  it.each(["가격표", "시간표", "수강권 가격", "주차 되나요", "잠실점 운영시간"])("앱은 AI 로 보낸다: %s", (q) => expect(planOsamiReply(q).kind).toBe("ai"));
  it("운동 질문을 이용 질문으로 잘못 잡지 않는다 (2026-12-28 검수)", () => {
    for (const q of ["하루에 몇 시간 운동하는 게 좋아요?", "가드할 때 손 위치가 어디예요?", "잽 칠 때 발 위치가 헷갈려요", "질문 여쭤봐도 될까요?", "주말에 집에서 할 운동 알려줘", "중학생도 스파링해도 돼요?"])
      expect(isGymInfoTopic(q), q).toBe(false);
    for (const q of ["몇 시에 열어요?", "하루 몇 시간 운영해요?", "선릉점 위치가 어디예요?", "체육관 위치 알려줘", "문 언제 열어요?", "주말에도 해요?", "토요일 수업 있어요?", "중학생도 등록돼요?", "초등학생 가격이요"])
      expect(isGymInfoTopic(q), q).toBe(true);
  });
  it("지점 — 질문에 적힌 지점이 먼저, 없으면 내 지점", () => {
    expect(gymBranchOf("칠금점 가격", "153복싱짐 선릉역점")?.slug).toBe("chilgeum");
    expect(gymBranchOf("가격", "153복싱짐 선릉역점")?.slug).toBe("sunreung");
    expect(gymBranchOf("가격", "153복싱짐 역삼점")).toEqual({ name: "153복싱짐 역삼점", slug: null });
    expect(gymBranchOf("가격", null)).toBeNull();
  });
  it("환불 · 홀딩 · 수험생 금액은 싣지 않고, 걸린 답이 맨 앞", () => {
    const r = pickReplies(cfg, "주차 돼요?");
    expect(r.map((x) => x.key)).toEqual(["parking", "price", "schedule", "pt"]);
    expect(pickReplies(cfg, "피티 얼마예요")[0].key).toBe("pt");
    expect(pickReplies(null, "가격")).toEqual([]);
  });
  it("홀딩 · 환불 규칙은 앱 약관과 같은 값 · 물었을 때만", () => {
    expect(isGymInfoTopic("1개월권 홀딩 돼요? 환불은요?")).toBe(true);
    const t = ruleLines("홀딩 환불", "153복싱짐 역삼점");
    expect(t).toContain(HOLD_RULE_TEXT);
    expect(t).toContain(`무제한 ${NORMAL_MONTHLY_DEFAULT.toLocaleString("ko-KR")}원`);
    expect(ruleLines("환불", "153복싱짐 칠금점")).not.toContain("220,000");
    expect(ruleLines("가격", "153복싱짐 역삼점")).toBe("");
  });
  it("꾸밈 줄은 빼고 숫자는 그대로 · 예약 주소는 한 번만", () => {
    expect(tidyReply(cfg.categories[3].reply)).toBe("📋 가격표\n• 1개월: 220,000원");
    expect(tidyReply("영업 10:00\n━━━━\n📅 바로 예약하기\n━━━━\n▪️ 방문상담 예약\nhttps://a.kr/1")).toBe("영업 10:00\n방문상담 예약: https://a.kr/1");
  });
  it("앱 가격 — 이벤트 상품 · 다른 지점 상품은 빼고, 칠금점은 싣지 않는다", () => {
    const rows = [P({ name: "주5회 1개월", price: 220000 }), P({ name: "수험생", promo: "exam_2026" }), P({ name: "잠실만", branch_name: "153복싱짐 잠실점" })];
    expect(productLines(rows, "153복싱짐 선릉역점")).toBe("· 주5회 1개월: 220,000원");
    expect(productLines(rows, "153복싱짐 칠금점")).toBe("");
  });
  it("공지 — 끝난 것 · 다른 지점 · 아직 안 뜬 것은 뺀다", () => {
    const n = (title: string, o = {}) => ({ title, body: "글", branch_id: null, publish_at: null, end_at: null, ...o });
    const s = noticeLines([n("휴무", { branch_id: "a", end_at: "2026-12-25T14:59:59Z" }), n("끝", { end_at: "2026-12-01T00:00:00Z" }), n("남", { branch_id: "b" }), n("나중", { publish_at: "2027-01-01T00:00:00Z" })], "a", now);
    expect(s).toBe("· 휴무\n  글");
  });
  it("읽은 것이 하나도 없으면 빈 글 — 예전처럼 데스크 안내", () => {
    const base = { branch: "153복싱짐 선릉역점", question: "가격", products: [], notices: [], branchId: null, now };
    expect(buildGymInfo({ ...base, cfg: null })).toBe("");
    const t = buildGymInfo({ ...base, cfg });
    expect(t).toContain("220,000원");
    expect(t).not.toContain("198,000");
  });
});

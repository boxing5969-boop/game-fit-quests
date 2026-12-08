import { describe, expect, it } from "vitest";
import {
  addMonths, buildLinkSms, canRemove, canSend, cleanName, coversProgram, defaultStart, fmtPhone, isDaytime, isMobile,
  isGender, koDate, linkFromOs, linkSmsTitle, maskName, mouNeedsDesk, nextSendAt, normPhone, programEnd, regNeedsDesk,
  rosterTodo, todoLine, type KwsaMou, type KwsaReg, type KwsaRow,
} from "../../supabase/functions/_shared/kwsaLink.ts";

// 지어낸 이름 · 번호만 쓴다
const row = (p: Partial<KwsaRow> = {}): KwsaRow => ({
  phone: "01000000000", name: "홍길동", start_date: "2026-12-23", note: null, created_at: "2026-12-08T01:00:00Z",
  auto_send: true, link_status: null, link_sched_at: null, link_sent_at: null, link_error: null, link_send_count: 0,
  gender: null, birth_date: null, reg: null, broj: "none", membership_end: null, covered: false, joined: false, face: false, door: "none", mou: [], ...p,
});
const mou = (p: Partial<KwsaMou> = {}): KwsaMou => ({
  order_id: "o1", name: "MOU 풀세트", amount: 100000, paid_at: "2026-12-07T12:15:44Z", status: "paid", broj: null, ...p,
});

describe("번호 · 이름", () => {
  it("숫자만 · 휴대폰 모양", () => {
    expect(normPhone("010-1234-5678")).toBe("01012345678");
    expect(isMobile("01012345678")).toBe(true);
    expect(isMobile("0101234567")).toBe(true);
    expect(isMobile("0212345678")).toBe(false);
    expect(isMobile("010123")).toBe(false);
  });
  it("입력하는 동안 끊어 보이기", () => {
    expect(fmtPhone("010")).toBe("010");
    expect(fmtPhone("0101234")).toBe("010-1234");
    expect(fmtPhone("01012345678")).toBe("010-1234-5678");
    expect(fmtPhone("0111234567")).toBe("011-123-4567");
    expect(fmtPhone("010123456789")).toBe("010-1234-5678");
  });
  it("이름 정리 · 가리기", () => {
    expect(cleanName("  홍  길동 ")).toBe("홍 길동");
    expect(cleanName("   ")).toBeNull();
    expect(cleanName("가".repeat(21))).toBeNull();
    expect(maskName("홍길동")).toBe("홍*동");
    expect(maskName("홍길")).toBe("홍*");
    expect(maskName("남궁길동")).toBe("남**동");
    expect(linkSmsTitle("홍길동")).toBe("선릉 진흥회 가입 링크 · 홍*동");
  });
});

describe("날짜", () => {
  it("3개월 프로그램 — 12/23 ~ 3/22 (12/7 문자와 같다)", () => {
    expect(programEnd("2026-12-23")).toBe("2027-03-22");
    expect(koDate("2026-12-23")).toBe("12월 23일(수)");
    expect(koDate("2027-03-22")).toBe("3월 22일(월)");
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
  });
  it("시작일 기본값 — 1기 전에는 12/23, 그 뒤는 오늘", () => {
    expect(defaultStart("2026-12-08")).toBe("2026-12-23");
    expect(defaultStart("2027-01-05")).toBe("2027-01-05");
  });
  it("밤 9시 ~ 아침 8시는 아침 8시 예약", () => {
    const at = (iso: string) => nextSendAt(new Date(iso)).toISOString();
    expect(at("2026-12-08T10:00:00+09:00")).toBe(new Date("2026-12-08T10:00:00+09:00").toISOString());
    expect(at("2026-12-08T08:00:00+09:00")).toBe(new Date("2026-12-08T08:00:00+09:00").toISOString());
    expect(at("2026-12-08T20:59:00+09:00")).toBe(new Date("2026-12-08T20:59:00+09:00").toISOString());
    expect(at("2026-12-08T21:00:00+09:00")).toBe(new Date("2026-12-09T08:00:00+09:00").toISOString());
    expect(at("2026-12-08T23:30:00+09:00")).toBe(new Date("2026-12-09T08:00:00+09:00").toISOString());
    expect(at("2026-12-09T03:00:00+09:00")).toBe(new Date("2026-12-09T08:00:00+09:00").toISOString());
    expect(isDaytime(new Date("2026-12-08T07:59:00+09:00"))).toBe(false);
  });
  it("앱 수강권이 프로그램을 덮는가", () => {
    expect(coversProgram("2027-03-22", "2026-12-23")).toBe(true);
    expect(coversProgram("2027-01-10", "2026-12-23")).toBe(false);
    expect(coversProgram(null, "2026-12-23")).toBe(false);
  });
});

describe("가입 링크 문자", () => {
  it("12/7 21:00 에 보낸 글과 같다(이름 · 기간만 바뀜)", () => {
    const t = buildLinkSms("홍길동", "2026-12-23");
    expect(t.split("\n")[0]).toBe("[153복싱짐 선릉역점]");
    expect(t).toContain("홍길동님, 생활건강체육진흥회 3개월 프로그램 등록을 확인했어요.");
    expect(t).toContain("운동 기간: 12월 23일(수) ~ 3월 22일(월)");
    expect(t).toContain("\nhttps://myboxer153.com/kwsa\n");
    expect(t.endsWith("153 건강과 행복. 153복싱짐 선릉역점")).toBe(true);
  });
  it("늦게 시작하는 사람은 그 날부터 3개월", () => {
    expect(buildLinkSms("홍길동", "2027-01-05")).toContain("운동 기간: 1월 5일(화) ~ 4월 4일(일)");
  });
});

describe("창 규칙", () => {
  it("문자는 앱 계정까지 연결된 사람에게만 · 보내는 중이면 다시 못 보냄", () => {
    expect(canSend(row({ broj: "ok" }))).toBe(true);
    expect(canSend(row({ broj: "os" }))).toBe(false);
    expect(canSend(row({ broj: "none" }))).toBe(false);
    expect(canSend(row({ broj: "ok", link_status: "queued" }))).toBe(false);
    expect(canSend(row({ broj: "ok", link_status: "failed" }))).toBe(true);
  });
  it("빼기 — 가입 전 · 용품 결제 전만(취소된 결제는 괜찮음)", () => {
    expect(canRemove(row())).toBe(true);
    expect(canRemove(row({ joined: true }))).toBe(false);
    expect(canRemove(row({ mou: [mou()] }))).toBe(false);
    expect(canRemove(row({ mou: [mou({ status: "canceled" })] }))).toBe(true);
  });
  it("MOU 용품 — 데스크 손이 필요한 것", () => {
    const e = (status: "done" | "skipped" | "desk" | "failed") => ({ status, note: null, entered_at: null, attempts: 1, cancel_noticed_at: null });
    expect(mouNeedsDesk(mou())).toBe(false);
    expect(mouNeedsDesk(mou({ broj: e("done") }))).toBe(false);
    expect(mouNeedsDesk(mou({ broj: e("desk") }))).toBe(true);
    expect(mouNeedsDesk(mou({ broj: e("failed") }))).toBe(true);
    expect(mouNeedsDesk(mou({ broj: e("done"), status: "canceled" }))).toBe(true);
  });
  it("할 일 숫자 · 한 줄", () => {
    const rows = [
      row(),
      row({ phone: "01000000001", broj: "ok", link_status: "failed" }),
      row({ phone: "01000000002", broj: "ok", auto_send: false }),
      row({ phone: "01000000003", broj: "ok", link_status: "sent", mou: [mou({ broj: { status: "desk", note: null, entered_at: null, attempts: 0, cancel_noticed_at: null } })] }),
      row({ phone: "01000000004", broj: "ok", link_status: "sent" }),
    ];
    const t = rosterTodo(rows);
    expect(t).toEqual({ needBroj: 1, failed: 1, ready: 1, desk: 1, total: 4 });
    expect(todoLine(t)).toBe("브로제이 확인 1명 · 문자 실패 1명 · 링크 보낼 사람 1명 · 용품 데스크 확인 1건");
    expect(todoLine(rosterTodo([row({ broj: "ok", link_status: "sent" })]))).toBe("");
  });
  it("브로제이 3개월 등록 — 로봇이 할 일은 할 일 칸에 안 세고, 사람 손이 필요할 때만", () => {
    const reg = (status: KwsaReg["status"], attempts = 0): KwsaReg => ({ status, note: null, attempts, at: null, customer: null });
    expect(isGender("남성")).toBe(true);
    expect(isGender("남")).toBe(false);
    expect(regNeedsDesk(row({ gender: "여성" }))).toBe(false); // 로봇 대기
    expect(regNeedsDesk(row())).toBe(true); // 성별 없음 → 로봇이 못 넣음
    expect(regNeedsDesk(row({ gender: "남성", reg: reg("desk") }))).toBe(true);
    expect(regNeedsDesk(row({ gender: "남성", reg: reg("failed", 1) }))).toBe(false);
    expect(regNeedsDesk(row({ gender: "남성", reg: reg("failed", 3) }))).toBe(true);
    expect(regNeedsDesk(row({ gender: "남성", reg: reg("done") }))).toBe(false);
    expect(regNeedsDesk(row({ broj: "ok", reg: reg("desk") }))).toBe(false); // 이미 153OS 까지 연결
    expect(rosterTodo([row({ gender: "여성" }), row({ phone: "01000000009", gender: "남성", reg: reg("done") })]).total).toBe(0);
  });
  it("153OS 문자 상태", () => {
    expect(linkFromOs("pending")).toBe("queued");
    expect(linkFromOs("processing")).toBe("queued");
    expect(linkFromOs("sent")).toBe("sent");
    expect(linkFromOs("failed")).toBe("failed");
    expect(linkFromOs("cancelled")).toBe("cancelled");
    expect(linkFromOs(undefined)).toBeNull();
  });
});

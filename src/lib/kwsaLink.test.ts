import { describe, expect, it } from "vitest";
import {
  PHOTO_ASK_BODY, PHOTO_ASK_LINK, PHOTO_ASK_TITLE, addMonths, buildLinkSms, canAskPhoto, canRemove, canSend, cleanName, coversProgram, defaultStart, fmtPhone, isDaytime, isMobile,
  hourKo, isGender, koDate, linkFromOs, linkSmsTitle, maskName, memberStatusKo, mouNeedsDesk, nextSendAt, normPhone, parseBirth,
  parseRosterPaste, pasteNote, pasteSelectable, pasteState, programEnd, regNeedsDesk, rosterTodo, sendWhenKo, todoLine,
  type KwsaMou, type KwsaPhoto, type KwsaReg, type KwsaRow,
} from "../../supabase/functions/_shared/kwsaLink.ts";

// 지어낸 이름 · 번호만 쓴다
const row = (p: Partial<KwsaRow> = {}): KwsaRow => ({
  phone: "01000000000", name: "홍길동", start_date: "2026-12-23", note: null, created_at: "2026-12-08T01:00:00Z",
  auto_send: true, link_status: null, link_sched_at: null, link_sent_at: null, link_error: null, link_send_count: 0,
  gender: null, birth_date: null, reg: null, broj: "none", membership_end: null, covered: false, joined: false, face: false, door: "none",
  photo: { member: null, path: null, by: null, at: null, asked_at: null }, mou: [], ...p,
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
    // 실패는 3번째부터 — 그 전에는 로봇이 다시 넣는다(2026-12-16 · 「브로제이」 칸 · 「앱 현황」과 같은 셈)
    expect(mouNeedsDesk(mou({ broj: e("failed") }))).toBe(false);
    expect(mouNeedsDesk(mou({ broj: { ...e("failed"), attempts: 2 } }))).toBe(false);
    expect(mouNeedsDesk(mou({ broj: { ...e("failed"), attempts: 3 } }))).toBe(true);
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

describe("명단 한 번에 넣기 — 카톡 명단 붙여넣기", () => {
  const T = "2026-12-09";
  it("진흥회 카톡 모양 그대로 — 인사말 · 안내 줄은 건너뛴다", () => {
    const text = [
      "안녕하세요 대표님 :) 금일 신청자 명단 공유드립니다!",
      "",
      "홍길동 010-1234-5678 서초구 남성 19세 이상",
      "성춘향 010-2345-6789 송파구 여성 19세 이상",
      "이몽룡 010-3456-7890 강남구 남성 19세 이상",
      "[12월 23일 운동 시작]",
      "* 연락이 늦어질수록 신청자분들의 환불률이 높아집니다!",
      "남성 2명, 여성 1명",
    ].join("\n");
    const l = parseRosterPaste(text, T);
    expect(l.map((x) => [x.name, x.phone, x.gender, x.problem])).toEqual([
      ["홍길동", "01012345678", "남성", null],
      ["성춘향", "01023456789", "여성", null],
      ["이몽룡", "01034567890", "남성", null],
    ]);
    expect(l[0].extra).toBe("서초구 19세 이상");
    expect(l[0].line).toBe(3);
    expect(pasteNote(l[0].extra, T)).toBe("진흥회 12/9 명단 · 서초구 19세 이상");
  });
  it("여러 모양 — 번호 매김 · 빗금 · 괄호 · 칸 이름 · 번호 먼저 · 탭", () => {
    const one = (s: string) => parseRosterPaste(s, T)[0];
    expect(one("1. 홍길동 / 010 1234 5678 / 여")).toMatchObject({ name: "홍길동", phone: "01012345678", gender: "여성", problem: null });
    expect(one("홍길동(남) 01012345678 서초구")).toMatchObject({ name: "홍길동", gender: "남성", extra: "서초구" });
    expect(one("이름: 홍길동 연락처: 010-1111-2222 성별: 남")).toMatchObject({ name: "홍길동", phone: "01011112222", gender: "남성", extra: "" });
    expect(one("010-1234-5678 김철수 남자")).toMatchObject({ name: "김철수", gender: "남성", problem: null });
    expect(one("홍길동\t010-1234-5678\t서초구\t여성")).toMatchObject({ name: "홍길동", gender: "여성", extra: "서초구" });
    expect(one("서초구 홍길동 010-1234-5678")).toMatchObject({ name: "홍길동", extra: "서초구" });
    expect(one("김민구 010-1234-5678 남")).toMatchObject({ name: "김민구" }); // 「구」로 끝나는 이름
    expect(one("홍길동님 010-1234-5678")).toMatchObject({ name: "홍길동" });
    expect(one("+82 10-1234-5678 홍길동 여성")).toMatchObject({ name: "홍길동", phone: "01012345678" });
    expect(one("홍길동 010-8216-1234 남")).toMatchObject({ phone: "01082161234" }); // 가운데가 82로 시작해도 그대로
    expect(one("010-1234-5678 서초구 19세 이상 홍길동")).toMatchObject({ name: "홍길동", extra: "서초구 19세 이상" });
    expect(one("홍길동 011-123-4567 남").phone).toBe("0111234567");
  });
  it("생년월일 · 성별 없음", () => {
    expect(parseRosterPaste("홍길동 010-1234-5678 1990.01.02", T)[0]).toMatchObject({ birth_date: "1990-01-02", gender: null });
    expect(parseRosterPaste("홍길동 010-1234-5678 19900102 여", T)[0].birth_date).toBe("1990-01-02");
    expect(parseBirth("1990-2-30", T)).toBeNull();
    expect(parseBirth("2027-01-01", T)).toBeNull();
    expect(parseBirth("1919-12-31", T)).toBeNull();
    expect(parseBirth("19세", T)).toBeNull();
  });
  it("줄 문제 — 번호 틀림 · 번호 없음 · 같은 번호 · 이름 없음 · 한 줄에 두 명", () => {
    const l = parseRosterPaste([
      "홍길동 02-123-4567 여성",
      "성춘향 여성",
      "이몽룡 010-3456-7890 남",
      "변학도 010-3456-7890 남",
      "010-4567-8901 남성",
      "향단 010-5678-9012 여 방자 010-6789-0123 남",
    ].join("\n"), T);
    expect(l.map((x) => x.problem)).toEqual(["phone", "phone", null, "dup", "name", "multi"]);
  });
  it("미리보기 상태 · 고를 수 있는 줄", () => {
    const c = (p: object = {}) => ({ phone: "01012345678", in_roster: false, member: null, app: false, ...p });
    expect(pasteState({ problem: null }, undefined)).toBe("checking");
    expect(pasteState({ problem: null }, c())).toBe("new");
    expect(pasteState({ problem: null }, c({ member: { branch: "선릉역점", status: "expired" } }))).toBe("member");
    expect(pasteState({ problem: null }, c({ in_roster: true, member: { branch: "선릉역점", status: "active" } }))).toBe("roster");
    expect(pasteState({ problem: "dup" }, c())).toBe("dup");
    expect(pasteSelectable("new") && pasteSelectable("member")).toBe(true);
    expect(["roster", "checking", "dup", "phone", "name", "multi"].some((s) => pasteSelectable(s as never))).toBe(false);
    expect(memberStatusKo("expired")).toBe("만료");
    expect(memberStatusKo("new_status")).toBe("new_status");
  });
});

describe("가입 링크 문자 나가는 때 — 153OS 매분 발송(12/9 13:09부터)", () => {
  it("예약 시각이 됐으면 1분 안에 · 밤에 누르면 내일 오전 8시에", () => {
    const now = new Date("2026-12-09T06:24:00Z"); // 15:24
    expect(sendWhenKo(now, now)).toBe("1분 안에");
    expect(sendWhenKo(new Date("2026-12-09T06:00:00Z"), now)).toBe("1분 안에"); // 지난 예약도 다음 1분 안에
    expect(sendWhenKo(new Date("2026-12-09T06:24:50Z"), now)).toBe("1분 안에");
    const night = new Date("2026-12-09T13:30:00Z"); // 22:30
    expect(sendWhenKo(nextSendAt(night), night)).toBe("내일 오전 8시에");
    const dawn = new Date("2026-12-09T18:30:00Z"); // 12/10 03:30
    expect(sendWhenKo(nextSendAt(dawn), dawn)).toBe("오전 8시에");
    expect(sendWhenKo(new Date("2026-12-12T05:30:00Z"), now)).toBe("12/12 오후 2시 30분에");
    expect(hourKo(new Date("2026-12-09T02:00:00Z"))).toBe("오전 11시");
    expect(hourKo(new Date("2026-12-09T04:00:00Z"))).toBe("오후 1시");
    expect(hourKo(new Date("2026-12-09T03:00:00Z"))).toBe("오후 12시");
  });
});

describe("코치 확인 사진 · 사진 부탁 (12/10)", () => {
  const photo = (p: Partial<KwsaPhoto> = {}): KwsaPhoto => ({ member: "u1", path: null, by: null, at: null, asked_at: null, ...p });
  const now = new Date("2026-12-10T09:00:00Z");
  it("가입했고 사진이 없을 때만 부탁할 수 있어요", () => {
    expect(canAskPhoto(row({ joined: true, photo: photo() }), now)).toBe(true);
    expect(canAskPhoto(row({ joined: false, photo: photo() }), now)).toBe(false);
    expect(canAskPhoto(row({ joined: true, photo: photo({ member: null }) }), now)).toBe(false);
    expect(canAskPhoto(row({ joined: true, photo: photo({ path: "u1/face.jpg", by: "self" }) }), now)).toBe(false);
  });
  it("같은 분께는 20시간에 한 번", () => {
    expect(canAskPhoto(row({ joined: true, photo: photo({ asked_at: "2026-12-10T01:00:00Z" }) }), now)).toBe(false); // 8시간 전
    expect(canAskPhoto(row({ joined: true, photo: photo({ asked_at: "2026-12-09T13:00:00Z" }) }), now)).toBe(true); // 20시간 전
    expect(canAskPhoto(row({ joined: true, photo: photo({ asked_at: "엉뚱한 값" }) }), now)).toBe(true);
  });
  it("알림은 수강권 화면 사진 줄로 · 글은 짧게", () => {
    expect(PHOTO_ASK_LINK).toBe("/membership?photo=1");
    expect(PHOTO_ASK_TITLE.length).toBeLessThanOrEqual(30);
    expect(PHOTO_ASK_BODY).toContain("지도진만");
    expect(PHOTO_ASK_BODY).not.toMatch(/[—–]/);
  });
});

import { describe, expect, it } from "vitest";
import {
  KIOSK_AUTO_ATTEND_MS,
  KIOSK_FLOW_TEXT,
  elapsedMinutes,
  kioskAttendCheer,
  kioskAttendResult,
  kioskCardKind,
  kioskDayPart,
  kioskFinishedLine,
  kioskLeaveCheer,
  kioskLeaveResult,
  kioskStayLine,
  parseKioskCheckout,
  parseKioskToday,
  remainingRatio,
  remainingSec,
} from "./faceKioskFlow";

// 2026-11-25 19:12 KST
const NOW = Date.parse("2026-11-25T10:12:00Z");

describe("얼굴 키오스크 — [출석] · [퇴장] 버튼 흐름 (2026-11-25)", () => {
  it("오늘 상태 읽기 — 모양이 틀리면 null", () => {
    for (const bad of [null, undefined, "x", {}, { ok: false, attended: true }, { ok: true }, { ok: true, attended: "yes" }]) {
      expect(parseKioskToday(bad)).toBeNull();
    }
    expect(parseKioskToday({ ok: true, attended: true, started_at: "2026-11-25T09:00:00Z", ended_at: null, ended_source: null })).toEqual({
      attended: true, startedAt: "2026-11-25T09:00:00Z", endedAt: null, endedSource: null,
    });
  });

  it("카드 고르기 — 출석 전은 [출석] · 출석했으면 [출석][퇴장] · 앱에서 끝냈으면 기록만", () => {
    expect(kioskCardKind(null)).toBe("enter"); // 상태를 못 읽으면 출석 전으로(이미 출석이면 서버가 '이미 출석')
    expect(kioskCardKind({ attended: false, startedAt: null, endedAt: null, endedSource: null })).toBe("enter");
    expect(kioskCardKind({ attended: true, startedAt: "2026-11-25T09:00:00Z", endedAt: null, endedSource: null })).toBe("exit");
    // 두 번째 체크 · 앞서 누른 퇴장은 다시 누르면 지금 시각으로 고친다
    expect(kioskCardKind({ attended: true, startedAt: "x", endedAt: "y", endedSource: "checkout_scan" })).toBe("exit");
    expect(kioskCardKind({ attended: true, startedAt: "x", endedAt: "y", endedSource: "kiosk_exit" })).toBe("exit");
    expect(kioskCardKind({ attended: true, startedAt: "x", endedAt: "y", endedSource: "member_app" })).toBe("finished");
    expect(kioskCardKind({ attended: true, startedAt: "x", endedAt: "y", endedSource: "member_fix" })).toBe("finished");
  });

  it("카운트다운 — 남은 초는 올림 · 막대는 1 → 0", () => {
    const deadline = NOW + KIOSK_AUTO_ATTEND_MS;
    expect(remainingSec(deadline, NOW)).toBe(10);
    expect(remainingSec(deadline, NOW + 9_100)).toBe(1);
    expect(remainingSec(deadline, NOW + 12_000)).toBe(0);
    expect(remainingSec(null, NOW)).toBe(0);
    expect(remainingRatio(deadline, KIOSK_AUTO_ATTEND_MS, NOW)).toBe(1);
    expect(remainingRatio(deadline, KIOSK_AUTO_ATTEND_MS, NOW + 5_000)).toBe(0.5);
    expect(remainingRatio(deadline, KIOSK_AUTO_ATTEND_MS, NOW + 20_000)).toBe(0);
    expect(KIOSK_FLOW_TEXT.enterHint(3)).toBe("3초 뒤 자동으로 출석돼요");
  });

  it("퇴장 카드 한 줄 — 입장 시각(KST) · 지금까지", () => {
    expect(kioskStayLine("2026-11-25T09:00:00Z", NOW)).toBe("18:00 입장 · 지금까지 1시간 12분");
    expect(kioskStayLine("2026-11-25T10:11:30Z", NOW)).toBe("19:11 입장");
    expect(kioskStayLine(null, NOW)).toBeNull();
    expect(kioskStayLine("엉터리", NOW)).toBeNull();
    expect(elapsedMinutes("2026-11-25T10:30:00Z", NOW)).toBeNull(); // 미래 시각
  });

  it("출석 결과 — 한쪽이라도 남으면 완료 · 앱이 이미 출석이면 '이미 출석'", () => {
    expect(kioskAttendResult("ok", "ok")).toEqual({ ok: true, already: false, title: KIOSK_FLOW_TEXT.attendDone, sub: null });
    expect(kioskAttendResult("ok", "already").title).toBe(KIOSK_FLOW_TEXT.attendAlready); // 브로제이로 먼저 찍힌 날
    expect(kioskAttendResult("skip", "ok").ok).toBe(true); // 옛 153OS 워커(/attend 없음)
    expect(kioskAttendResult("fail", "ok").ok).toBe(true);
    expect(kioskAttendResult("ok", "skip")).toMatchObject({ ok: true, already: false }); // 앱 연결 전 회원
    expect(kioskAttendResult("already", "skip")).toMatchObject({ ok: true, already: true });
    expect(kioskAttendResult("already", "ok")).toMatchObject({ ok: true, already: false }); // 앱엔 새로 남음
    expect(kioskAttendResult("fail", "fail")).toMatchObject({ ok: false, title: KIOSK_FLOW_TEXT.attendFail });
    expect(kioskAttendResult("skip", "skip").ok).toBe(false);
    // 응원 글은 출석이 됐을 때만 아래 줄에 — 실패면 데스크 안내 그대로
    expect(kioskAttendResult("ok", "ok", "오늘도 와 주셔서 고마워요.").sub).toBe("오늘도 와 주셔서 고마워요.");
    expect(kioskAttendResult("fail", "fail", "오늘도 와 주셔서 고마워요.").sub).toBe(KIOSK_FLOW_TEXT.attendFailSub);
  });

  it("응원 음성 (2026-12-01) — 출석은 이름 · 건강 · 행복, 퇴장은 해낸 시간 · 뿌듯함 · 배웅", () => {
    expect([4, 5, 10, 11, 16, 17, 23, 0].map(kioskDayPart)).toEqual(
      ["evening", "morning", "morning", "day", "day", "evening", "evening", "evening"],
    );
    const bad = /[—–{}]|(고|지만|면서|는데|니까),\s/; // 줄표 · 남은 자리표 · 연결어미 쉼표(im-not-ai)
    for (const hour of [7, 13, 20]) {
      const voices = new Set<string>();
      for (let pick = 0; pick < 36; pick++) {
        const c = kioskAttendCheer("홍길동", hour, pick);
        voices.add(c.voice);
        expect(c.voice.startsWith("홍길동님, ")).toBe(true);
        expect(c.voice).toContain("건강");
        expect(c.voice).toContain("행복");
        expect(c.screen).not.toContain("홍길동"); // 이름은 카드 위에 이미 있다
        expect(c.voice.endsWith(c.screen)).toBe(true);
        expect(bad.test(c.voice)).toBe(false);
      }
      expect(voices.size).toBe(36); // 2 × 6 × 3 — 늘 같은 말이 아니다
    }
    expect(kioskAttendCheer("홍길동", 7, 0).voice).toBe("홍길동님, 좋은 아침이에요! 오늘도 와 주셔서 고마워요. 건강하고 행복한 운동 시간 되세요!");
    expect(kioskAttendCheer(" ", 13, 0).voice.startsWith("회원님, ")).toBe(true);
    expect(kioskAttendCheer("A", 13, Number.NaN).voice).toBe(kioskAttendCheer("A", 13, 0).voice);

    const leaves = new Set<string>();
    for (let pick = 0; pick < 30; pick++) {
      const c = kioskLeaveCheer("홍길동", 72, 20, pick);
      leaves.add(c.voice);
      expect(c.voice.startsWith("홍길동님, 오늘 1시간 12분")).toBe(true);
      expect(c.voice.endsWith("밤 보내세요!") || c.voice.endsWith("또 만나요!")).toBe(true); // 저녁 배웅
      expect(c.screen).not.toContain("홍길동");
      expect(bad.test(c.voice)).toBe(false);
    }
    expect(leaves.size).toBe(30); // 3 × 5 × 2
    // 1분이 안 되거나 시간을 모르면 시간 없이
    for (const m of [null, 0]) {
      const c = kioskLeaveCheer("홍길동", m, 9, 1);
      expect(c.voice).not.toMatch(/\d/);
      expect(bad.test(c.voice)).toBe(false);
    }
    expect(kioskLeaveCheer("홍길동", 45, 9, 0).voice).toBe("홍길동님, 오늘 45분 운동 해내셨어요! 땀 흘린 만큼 몸이 고마워할 거예요. 힘찬 하루 보내세요!");
  });

  it("퇴장 답 읽기", () => {
    expect(parseKioskCheckout(null)).toBeNull();
    expect(parseKioskCheckout({ error: "x" })).toBeNull();
    expect(parseKioskCheckout({ ok: true, minutes: 72, xp_granted: 2, source: "kiosk_exit" })).toEqual({
      ok: true, code: null, alreadyFinished: false, source: "kiosk_exit", minutes: 72, xp: 2,
    });
    expect(parseKioskCheckout({ ok: false, code: "NO_ATTENDANCE" })).toMatchObject({ ok: false, code: "NO_ATTENDANCE", xp: 0 });
  });

  it("퇴장 결과 글 — 저장 · 앱에서 이미 끝냄 · 출석 없음 · 실패", () => {
    expect(kioskLeaveResult({ ok: true, code: null, alreadyFinished: false, source: "kiosk_exit", minutes: 72, xp: 2 }, "홍길동", { hourKst: 20, pick: 0 })).toEqual({
      ok: true, title: "오늘 운동 1시간 12분 저장!", sub: "+2 XP · 땀 흘린 만큼 몸이 고마워할 거예요.",
      voice: "홍길동님, 오늘 1시간 12분 운동 해내셨어요! 땀 흘린 만큼 몸이 고마워할 거예요. 편안한 밤 보내세요!", retry: false,
    });
    expect(kioskLeaveResult({ ok: true, code: null, alreadyFinished: false, source: "kiosk_exit", minutes: 66, xp: 0 }, "A").sub).toBe("땀 흘린 만큼 몸이 고마워할 거예요.");
    expect(kioskLeaveResult({ ok: true, code: null, alreadyFinished: true, source: "member_app", minutes: 80, xp: 0 }, "A")).toMatchObject({
      ok: true, title: "앱에서 운동 종료한 기록이 있어요", sub: "1시간 20분 기록 그대로예요", voice: null,
    });
    expect(kioskLeaveResult({ ok: false, code: "NO_ATTENDANCE", alreadyFinished: false, source: null, minutes: null, xp: 0 }, "A")).toMatchObject({
      ok: false, title: "오늘 출석 기록이 없어요", retry: false,
    });
    expect(kioskLeaveResult(null, "A")).toMatchObject({ ok: false, retry: true });
  });

  it("앱에서 끝낸 날 한 줄 — 서버와 같은 테(기본 66분 · 4시간 넘으면 기본)", () => {
    const t = (s: string, e: string) => kioskFinishedLine({ attended: true, startedAt: s, endedAt: e, endedSource: "member_app" });
    expect(t("2026-11-25T09:00:00Z", "2026-11-25T10:20:00Z")).toBe("오늘 1시간 20분 운동 기록 · 수고하셨어요");
    expect(t("2026-11-25T09:00:00Z", "2026-11-25T09:30:00Z")).toBe("오늘 1시간 6분 운동 기록 · 수고하셨어요");
    expect(t("2026-11-25T03:00:00Z", "2026-11-25T09:00:00Z")).toBe("오늘 1시간 6분 운동 기록 · 수고하셨어요");
    expect(kioskFinishedLine(null)).toBeNull();
  });
});

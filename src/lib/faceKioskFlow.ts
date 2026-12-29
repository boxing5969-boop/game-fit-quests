/**
 * 얼굴 출석 키오스크 — 인식 뒤 [출석] · [퇴장] 버튼 흐름 (2026-11-25)
 *   대표님 11/25 17:30 「얼굴인식후 출석누르면 출석이 되고 나갈때 한번더 인식을하는데 … 퇴장 버튼을 누르면 운동 시간 저장」
 *        11/25 17:42 「10초 자동출석으로 하자 나갈때 퇴장없이 가는사람은 한시간운동으로 처리하자 퇴장 버튼을 누른사람만 모든 운동 시간 기록하고」
 *
 *   · 오늘 처음 인식(출석 전) → [출석]. 10초 안에 안 누르면 자동 출석(출석이 빠지면 XP · 승급 · 153OS 방문 숫자도 같이 빠진다).
 *   · 오늘 출석한 회원이 다시 인식 → [출석] [퇴장]. [퇴장]을 눌러야 그 시각까지 실제 운동 시간이 저장된다.
 *     안 누르면 10초 뒤 닫히고 아무것도 안 바뀐다 → 기본 운동 시간(서버 workout_default_minutes = DEFAULT_SESSION_MINUTES, 지금 66분).
 *   · 회원이 앱에서 직접 남긴 끝(운동 종료 · 시간 고침)이 있는 날 → 기록만 보여 준다(퇴장이 덮지 않음 — 서버 kiosk_finish_workout 와 같은 규칙).
 * 화면 · 호출은 pages/FaceKioskPage, 카드는 components/kiosk/FaceKioskOverlays 의 KioskActionCard.
 */
import { DEFAULT_SESSION_MINUTES } from "@/lib/achievement153";
import { durationLabel, kstTime } from "@/lib/attendanceHistory";

/** 출석 전 카드 — 이 시간 안에 안 누르면 자동 출석 */
export const KIOSK_AUTO_ATTEND_MS = 10_000;
/** 퇴장 카드 — 이 시간 안에 안 누르면 닫힘(기록 없음 = 기본 운동 시간) */
export const KIOSK_EXIT_IDLE_MS = 10_000;
/** 결과(출석 완료 · 운동 시간 저장) 보이는 시간 */
export const KIOSK_RESULT_MS = 3_500;
/** 앱에서 이미 끝낸 날 안내 보이는 시간 */
export const KIOSK_FINISHED_MS = 5_000;

/** 회원이 앱에서 직접 남긴 끝 — 키오스크 [퇴장]이 덮지 않는다 */
export const OWN_END_SOURCES: readonly string[] = ["member_app", "member_fix"];

export const KIOSK_FLOW_TEXT = Object.freeze({
  checking: "확인 중…",
  attend: "출석",
  leave: "퇴장",
  notMe: "제가 아니에요",
  enterHint: (sec: number) => `${sec}초 뒤 자동으로 출석돼요`,
  /** 비슷한 얼굴이 있어 확실하지 않을 때 — 눌러야만 출석 (2026-12-29) */
  checkTitle: "본인이 맞으면 출석을 눌러 주세요",
  checkHint: "아니면 「제가 아니에요」를 눌러 주세요",
  exitHint: "퇴장을 눌러야 실제 운동 시간이 저장돼요",
  exitIdle: (sec: number) => `안 누르면 ${sec}초 뒤 닫혀요 · 운동 시간은 기본 ${DEFAULT_SESSION_MINUTES}분`,
  attendDone: "출석 완료!", // 아래 줄에 응원 글(kioskAttendCheer)이 붙는다(2026-12-01)
  attendAlready: "오늘은 이미 출석했어요",
  attendFail: "출석 기록에 실패했어요",
  attendFailSub: "데스크에 말씀해 주시면 도와드릴게요",
  finishedTitle: "오늘 운동 기록이 있어요",
});

/** 오늘 이 회원의 출석 상태 (face-kiosk `state`) */
export interface KioskToday {
  attended: boolean;
  startedAt: string | null;
  endedAt: string | null;
  endedSource: string | null;
}

export type KioskCardKind = "enter" | "exit" | "finished";

const str = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);

/** face-kiosk `state` 답 → 오늘 상태. 모양이 틀리면 null(→ 출석 전으로 친다: 이미 출석했으면 서버가 '이미 출석'으로 답한다) */
export function parseKioskToday(json: unknown): KioskToday | null {
  if (!json || typeof json !== "object") return null;
  const j = json as Record<string, unknown>;
  if (j.ok !== true || typeof j.attended !== "boolean") return null;
  return { attended: j.attended, startedAt: str(j.started_at), endedAt: str(j.ended_at), endedSource: str(j.ended_source) };
}

/** 어떤 카드를 보일지 */
export function kioskCardKind(today: KioskToday | null): KioskCardKind {
  if (!today || !today.attended) return "enter";
  if (today.endedAt && today.endedSource && OWN_END_SOURCES.includes(today.endedSource)) return "finished";
  return "exit";
}

/** 마감까지 남은 초(올림) — 마감이 없으면 0 */
export function remainingSec(deadline: number | null, nowMs: number): number {
  if (deadline === null) return 0;
  return Math.max(0, Math.ceil((deadline - nowMs) / 1000));
}

/** 마감까지 남은 몫(1 → 0) — 줄어드는 막대 */
export function remainingRatio(deadline: number | null, totalMs: number, nowMs: number): number {
  if (deadline === null || totalMs <= 0) return 0;
  return Math.min(1, Math.max(0, (deadline - nowMs) / totalMs));
}

/** 입장부터 지금까지 분 (내림) — 시각이 이상하면 null */
export function elapsedMinutes(startIso: string | null, nowMs: number): number | null {
  if (!startIso) return null;
  const t = new Date(startIso).getTime();
  if (!Number.isFinite(t) || nowMs < t) return null;
  return Math.floor((nowMs - t) / 60_000);
}

/** 퇴장 카드 한 줄 — '18:05 입장 · 지금까지 1시간 12분' */
export function kioskStayLine(startIso: string | null, nowMs: number): string | null {
  if (!startIso) return null;
  const hm = kstTime(startIso);
  if (!hm) return null;
  const m = elapsedMinutes(startIso, nowMs);
  return m !== null && m >= 1 ? `${hm} 입장 · 지금까지 ${durationLabel(m)}` : `${hm} 입장`;
}

/** 출석 두 갈래 결과 — 153OS 출석부(/api/face/attend) · 마이복서153(face-kiosk checkin) */
export type KioskLeg = "ok" | "already" | "skip" | "fail";

export interface KioskAttendResult {
  ok: boolean;
  already: boolean;
  title: string;
  sub: string | null;
}

/**
 * 한쪽이라도 남았으면 출석 완료로 보인다(153OS 원장 · 앱 기록은 서로 다른 길 — 못 남긴 쪽은 직원용 진단에만).
 * skip = 그 길이 없음(앱 계정 연결 전 회원 · 아직 /attend 가 없는 옛 153OS 워커).
 */
export function kioskAttendResult(os: KioskLeg, app: KioskLeg, cheerLine: string | null = null): KioskAttendResult {
  const okLeg = (l: KioskLeg) => l === "ok" || l === "already";
  if (!okLeg(os) && !okLeg(app)) {
    return { ok: false, already: false, title: KIOSK_FLOW_TEXT.attendFail, sub: KIOSK_FLOW_TEXT.attendFailSub };
  }
  // 앱이 '오늘 이미 출석'이라 하면 이미 출석(브로제이 · QR 로 먼저 찍힌 날). 앱 길이 없으면 153OS 답을 따른다.
  const already = app === "already" || (app !== "ok" && os === "already");
  return { ok: true, already, title: already ? KIOSK_FLOW_TEXT.attendAlready : KIOSK_FLOW_TEXT.attendDone, sub: cheerLine };
}

/**
 * [출석] · [퇴장] 응원 음성 (2026-12-01 대표님 「출석 확인누르면 음성도 나오게 해줘 성함 부르면서 응원멘트 건강하시고 행복해질수있게
 *   퇴장 누를때도 기분좋게 성취감 뿌듯함을 느낄수있는 멘트 … 휴머니즘 사랑이 느껴질수있도록」)
 *   · 출석: 이름 + 시간대 인사 → 반가움 · 고마움 → 건강과 행복(끝맺음에 늘 들어감)
 *   · 퇴장: 이름 + 해낸 운동 시간 → 뿌듯함 · 자랑스러움 → 시간대 배웅
 *   · 늘 같은 말이 되지 않게 조각을 섞는다(pick — 화면은 무작위 수를 넘긴다). 글은 im-not-ai 기준(해요체 · 줄표 · 상투어 없음).
 *   · 153 은 소리로 '일오삼' — 키오스크 speak() 가 toSpokenKo 를 거친다.
 */
export type KioskDayPart = "morning" | "day" | "evening";

/** 아침 5~11시 · 낮 11~17시 · 저녁 17시~새벽 5시 (한국 시각) */
export function kioskDayPart(hourKst: number): KioskDayPart {
  if (hourKst >= 5 && hourKst < 11) return "morning";
  if (hourKst >= 11 && hourKst < 17) return "day";
  return "evening";
}

export interface KioskCheer {
  /** 소리로 — 이름을 부른다 */
  voice: string;
  /** 화면 카드 아래 줄 — 이름은 카드 위에 이미 있다 */
  screen: string;
}

const ATTEND_OPEN: Record<KioskDayPart, readonly string[]> = {
  morning: ["{이름}님, 좋은 아침이에요!", "{이름}님, 아침부터 오셨네요!"],
  day: ["{이름}님, 반가워요!", "{이름}님, 어서 오세요!"],
  evening: ["{이름}님, 하루 동안 수고 많으셨어요.", "{이름}님, 어서 오세요!"],
};
// '나를 위해'는 키오스크가 말하면 '키오스크를 위해'로 들려서 '스스로'로 쓴다 · '오늘'이 한 문장에 몰리지 않게
const ATTEND_MID: readonly string[] = [
  "오늘도 와 주셔서 고마워요.",
  "스스로를 위해 시간을 내신 오늘, 정말 잘하셨어요.",
  "지금 흘리는 땀이 내일의 건강이 될 거예요.",
  "이렇게 꾸준히 오시는 모습이 참 멋져요.",
  "오시니까 체육관이 더 환해졌어요.",
  "웃으면서 즐겁게 땀 흘려 봐요.",
];
/** 출석 끝맺음 — 건강과 행복이 늘 들어간다 */
const ATTEND_CLOSE: readonly string[] = [
  "건강하고 행복한 운동 시간 되세요!",
  "늘 건강하고 행복하시길 153이 응원할게요!",
  "몸도 마음도 건강하고 행복해지실 거예요!",
];
const LEAVE_OPEN: readonly string[] = [
  "{이름}님, 오늘 {시간} 운동 해내셨어요!",
  "{이름}님, 오늘 {시간} 끝까지 해내셨네요!",
  "{이름}님, 오늘 {시간} 동안 정말 수고 많으셨어요.",
];
const LEAVE_OPEN_NO_TIME: readonly string[] = ["{이름}님, 오늘도 해내셨어요!", "{이름}님, 오늘 운동 정말 수고 많으셨어요."];
const LEAVE_MID: readonly string[] = [
  "땀 흘린 만큼 몸이 고마워할 거예요.",
  "어제보다 한 뼘 더 강해지셨어요.",
  "스스로를 꼭 칭찬해 주세요.",
  "이렇게 꾸준한 모습이 참 자랑스러워요.",
  "흘린 땀은 고스란히 몸에 남아요.",
];
const LEAVE_CLOSE: Record<KioskDayPart, readonly string[]> = {
  morning: ["힘찬 하루 보내세요!", "상쾌한 하루 보내시고 또 만나요!"],
  day: ["남은 하루도 행복하게 보내세요!", "기분 좋은 오후 보내시고 또 만나요!"],
  evening: ["편안한 밤 보내세요!", "조심히 들어가시고 또 만나요!"],
};

const pickOf = (arr: readonly string[], k: number): string => {
  const n = Number.isFinite(k) ? Math.abs(Math.trunc(k)) : 0;
  return arr[n % arr.length];
};
const fillCheer = (s: string, name: string, dur = ""): string => s.split("{이름}").join(name).split("{시간}").join(dur);

/** [출석] 응원 — 2 × 6 × 3 조합(시간대마다). pick 을 나눠 조각마다 다른 자리를 쓴다 */
export function kioskAttendCheer(name: string, hourKst: number, pick: number): KioskCheer {
  const who = name.trim() || "회원";
  const open = fillCheer(pickOf(ATTEND_OPEN[kioskDayPart(hourKst)], pick), who);
  const mid = pickOf(ATTEND_MID, Math.floor(pick / 2));
  const close = pickOf(ATTEND_CLOSE, Math.floor(pick / 12));
  return { voice: `${open} ${mid} ${close}`, screen: `${mid} ${close}` };
}

/** [퇴장] 응원 — 운동 시간을 불러 주며 뿌듯하게 · 시간대에 맞게 배웅 (1분 안 되면 시간 없이) */
export function kioskLeaveCheer(name: string, minutes: number | null, hourKst: number, pick: number): KioskCheer {
  const who = name.trim() || "회원";
  const dur = minutes !== null && minutes >= 1 ? durationLabel(minutes) : null;
  const open = dur ? fillCheer(pickOf(LEAVE_OPEN, pick), who, dur) : fillCheer(pickOf(LEAVE_OPEN_NO_TIME, pick), who);
  const mid = pickOf(LEAVE_MID, Math.floor(pick / 3));
  const close = pickOf(LEAVE_CLOSE[kioskDayPart(hourKst)], Math.floor(pick / 15));
  return { voice: `${open} ${mid} ${close}`, screen: mid };
}

/** face-kiosk `checkout` 답 */
export interface KioskCheckout {
  ok: boolean;
  code: string | null;
  alreadyFinished: boolean;
  source: string | null;
  minutes: number | null;
  xp: number;
}

export function parseKioskCheckout(json: unknown): KioskCheckout | null {
  if (!json || typeof json !== "object") return null;
  const j = json as Record<string, unknown>;
  if (typeof j.ok !== "boolean") return null;
  const minutes = typeof j.minutes === "number" && Number.isFinite(j.minutes) ? Math.round(j.minutes) : null;
  const xp = typeof j.xp_granted === "number" && Number.isFinite(j.xp_granted) ? Math.max(0, Math.round(j.xp_granted)) : 0;
  return { ok: j.ok, code: str(j.code), alreadyFinished: j.already_finished === true, source: str(j.source), minutes, xp };
}

export interface KioskLeaveResult {
  ok: boolean;
  title: string;
  sub: string | null;
  /** 이름 호명 음성 — 저장됐을 때만 */
  voice: string | null;
  /** 다시 누를 수 있게 카드를 남길지(저장 실패 — 네트워크 등) */
  retry: boolean;
}

/** [퇴장] 결과 글 — 저장되면 응원 음성 · 화면 줄(kioskLeaveCheer · 시간대 hourKst · 섞기 pick) */
export function kioskLeaveResult(
  r: KioskCheckout | null,
  name: string,
  cheerAt: { hourKst: number; pick: number } = { hourKst: 20, pick: 0 },
): KioskLeaveResult {
  const who = name.trim() || "회원";
  if (!r) return { ok: false, title: "저장에 실패했어요", sub: "퇴장을 한 번 더 눌러 주세요", voice: null, retry: true };
  if (!r.ok) {
    if (r.code === "NO_ATTENDANCE") {
      return { ok: false, title: "오늘 출석 기록이 없어요", sub: KIOSK_FLOW_TEXT.attendFailSub, voice: null, retry: false };
    }
    return { ok: false, title: "저장에 실패했어요", sub: "퇴장을 한 번 더 눌러 주세요", voice: null, retry: true };
  }
  const dur = r.minutes !== null ? durationLabel(r.minutes) : null;
  if (r.alreadyFinished) {
    return { ok: true, title: "앱에서 운동 종료한 기록이 있어요", sub: dur ? `${dur} 기록 그대로예요` : null, voice: null, retry: false };
  }
  const cheer = kioskLeaveCheer(who, r.minutes, cheerAt.hourKst, cheerAt.pick);
  return {
    ok: true,
    title: dur ? `오늘 운동 ${dur} 저장!` : "운동 시간 저장!",
    sub: r.xp > 0 ? `+${r.xp} XP · ${cheer.screen}` : cheer.screen,
    voice: cheer.voice,
    retry: false,
  };
}

/** 앱에서 이미 끝낸 날 — '오늘 1시간 20분 운동 기록' */
export function kioskFinishedLine(today: KioskToday | null): string | null {
  if (!today?.startedAt || !today.endedAt) return null;
  const s = new Date(today.startedAt).getTime();
  const e = new Date(today.endedAt).getTime();
  if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return null;
  // 서버 workout_minutes 와 같은 테 — 기본보다 짧으면 기본 · 4시간 넘으면 기본 · 180분 상한
  const raw = Math.ceil((e - s) / 60_000);
  const m = raw > 240 ? DEFAULT_SESSION_MINUTES : Math.min(180, Math.max(DEFAULT_SESSION_MINUTES, raw));
  return `오늘 ${durationLabel(m)} 운동 기록 · 수고하셨어요`;
}

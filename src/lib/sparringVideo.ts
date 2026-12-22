/**
 * 🎥 스파링 영상 1차(유튜브) — 화면이 같이 쓰는 순수 함수 (2026-11-25 · docs/features/64-스파링-영상.md)
 *
 *   · 경기 번호 = 녹화 노트북 파일 이름 = 유튜브 제목: `<지점 코드>-<YYMMDD>-<번호>` (예: sunreung-261125-07) — 실명 없음
 *   · 저장처(provider) youtube | r2 | device | gdrive | storage — 2차 플랜에서 저장처만 바꿔 끼운다. 지금은 youtube 만 튼다.
 *   · DB 규칙(supabase/migrations/20261125195550_sparring_video_v1.sql)과 같게 맞춘다 — 유튜브 주소 읽기 · 경기 길이.
 *   시험: sparringVideo.test.ts
 */

export type VideoProvider = "youtube" | "r2" | "device" | "gdrive" | "storage";

/**
 * 링 카메라(코치 「스파링 기록」 · 동의서 「영상 촬영」 칸) 켜기 — 장비가 준비되면 true 로 (2026-11-25 대표님
 * 「일단은 인스타그램처럼 회원님들 스스로가 직접 올리는 기능만 활성화해놓고 노트북 카메라 등등 준비되면 시작하자」)
 * → 2026-12-01 선릉역점 링 카메라 · 녹화 노트북 설치 · 대표님 ③ 「다음가자」로 켬.
 */
export const SPARRING_CAMERA_ON = true;

/** 회원이 직접 올리는 영상 (2026-11-26) — 비공개 저장소 member-videos · 60초까지 · 90일 보관 */
export const MEMBER_VIDEO_BUCKET = "member-videos";
export const UPLOAD_MAX_SEC = 60;
/** 저장소 한도와 같다 (50MB) */
export const UPLOAD_MAX_BYTES = 50 * 1024 * 1024;

export type VideoKind = "sparring" | "mitt" | "other";
export const VIDEO_KINDS: readonly { key: VideoKind; label: string }[] = [
  { key: "mitt", label: "미트" },
  { key: "sparring", label: "스파링" },
  { key: "other", label: "쉐도우 · 샌드백" },
];
export const kindLabel = (k: string | null | undefined): string =>
  VIDEO_KINDS.find((x) => x.key === k)?.label ?? "훈련";

/** 저장 경로 — 서버(sparvid_upload_register)가 `<내 id>/[A-Za-z0-9_.-]+` 만 받는다 */
export function uploadPathOf(userId: string, ext: string, now: Date, rand: number): string {
  const safeExt = /^[a-z0-9]{2,4}$/.test(ext) ? ext : "mp4";
  const stamp = now.toISOString().replace(/\D/g, "").slice(0, 14); // 숫자만 남긴다(대괄호 정규식은 Tailwind 가 CSS 클래스로 읽어 빌드 경고)
  const tail = Math.floor(rand * 1e9).toString(36);
  return `${userId}/${stamp}_${tail}.${safeExt}`;
}

/** 파일 형식 → 확장자 */
export function extOf(contentType: string, fileName = ""): string {
  if (/quicktime/.test(contentType) || /\.mov$/i.test(fileName)) return "mov";
  if (/webm/.test(contentType)) return "webm";
  if (/3gpp/.test(contentType)) return "3gp";
  return "mp4";
}

/** 녹화 노트북이 만드는 파일 이름 = 유튜브 제목 */
export const MATCH_CODE_RE = /^[a-z0-9]+-\d{6}-\d{2,}$/;

/** 유튜브 주소 · 영상 id → 11자 id (DB sparvid_attach_video 와 같은 규칙). 못 읽으면 null */
export function youtubeIdOf(ref: string | null | undefined): string | null {
  const s = (ref ?? "").trim();
  if (!s) return null;
  const m = s.match(/(?:v=|youtu\.be\/|\/shorts\/|\/live\/|\/video\/|\/embed\/)([A-Za-z0-9_-]{11})/);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{11}$/.test(s) ? s : null;
}

/** 저장처별 썸네일 (1차 = 유튜브만) */
export function thumbOf(provider: string, externalId: string): string | null {
  if (provider === "youtube" && /^[A-Za-z0-9_-]{11}$/.test(externalId)) {
    return `https://i.ytimg.com/vi/${externalId}/mqdefault.jpg`;
  }
  return null;
}

/** 영상 시각 83.5 → "1:23" (없으면 빈 글) */
export function clockOf(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec) || sec < 0) return "";
  const t = Math.floor(sec);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** 경기 길이(초) — DB _sparvid_match_end_est 와 같다(+10초 여유는 DB 쪽만) */
export function matchLengthSec(rounds: number, roundSec: number, restSec: number): number {
  const r = Math.max(0, Math.floor(rounds));
  return r * Math.max(0, roundSec) + Math.max(0, r - 1) * Math.max(0, restSec);
}

/** "11월 25일 (수) 19:42" — 한국 시각 */
export function whenLabel(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("month")}월 ${get("day")}일 (${get("weekday")}) ${get("hour")}:${get("minute")}`;
}

/** "19:42" — 한국 시각 */
export function hhmmOf(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
}

export interface FilmBlock {
  a?: string | null;
  b?: string | null;
}

/** 촬영 안 하는 까닭 — 코치 화면 한 줄 ("김OO 영상 동의 없음 · 이OO 동의서 없음") */
export function filmBlockLine(block: FilmBlock | null | undefined, aName: string, bName: string): string {
  if (!block) return "";
  return [block.a ? `${aName} ${block.a}` : "", block.b ? `${bName} ${block.b}` : ""].filter(Boolean).join(" · ");
}

/** 고르기 목록 사람 옆 표시 — film_block null = 촬영 가능 */
export function filmBadge(filmBlock: string | null | undefined): { label: string; ok: boolean } {
  return filmBlock ? { label: filmBlock, ok: false } : { label: "🎥 촬영 가능", ok: true };
}

/** 미트 기록(2026-12-01 ③) — 상대 없이 회원 한 명(서버 user_b 가 비어 있음) */
export function isMittMatch(m: { b_id?: string | null }): boolean {
  return !m.b_id;
}

/**
 * 노트북 자동 올리기 한 줄(도우미 1.3) — 촬영 · 끝남 · 아직 영상 없음일 때만.
 * 끝나고 40분이 넘었는데도 없으면 노트북을 봐 달라고 한다.
 */
export function uploadState(
  m: { film_ok: boolean; status: string; video_id?: string | null; ended_at?: string | null; ends_at_est?: string | null },
  now: number = Date.now(),
): { text: string; late: boolean } | null {
  if (!m.film_ok || m.status !== "done" || m.video_id) return null;
  const end = new Date(m.ended_at ?? m.ends_at_est ?? "").getTime();
  const mins = Number.isFinite(end) ? (now - end) / 60_000 : 0;
  if (mins > 40) return { text: "영상이 아직 안 올라왔어요 · 링 카메라 노트북이 켜져 있는지 봐 주세요", late: true };
  return { text: `노트북이 영상을 잘라서 올리는 중이에요 · ${UPLOAD_WAIT_TEXT}`, late: false };
}

/** 끝나고 영상이 올라올 때까지 — 12-02 실제: 4분 미트 3분쯤 · 13분 미트 6분 반(자르기 · 720p · 올리기) */
export const UPLOAD_WAIT_TEXT = "짧으면 3분 · 긴 미트는 7분쯤 걸려요";

/**
 * 영상이 「내 영상」에 오는 때(12-03 밤 대표님 「촬영끝누르면 언제 확인할수있는지 안내해줘」) —
 * 끝(받기)부터 대략 1.6분 + 길이의 37%(12-02 실제: 4분 미트 3분 · 13분 미트 6분 반) · 앞으로 1분 · 뒤로 2분 여유.
 */
export function readyWindow(baseMs: number, durSec: number): { from: number; to: number } {
  const est = 1.6 + (0.37 * Math.max(0, durSec)) / 60;
  const from = Math.max(2, Math.round(est - 1));
  const to = Math.max(from + 2, Math.round(est + 2));
  return { from: baseMs + from * 60_000, to: baseMs + to * 60_000 };
}

/** 「21:45~21:49쯤」 — 한국 시각 */
export function readyAtText(baseMs: number, durSec: number): string {
  const w = readyWindow(baseMs, durSec);
  return `${hhmmOf(new Date(w.from).toISOString())}~${hhmmOf(new Date(w.to).toISOString())}쯤`;
}

/** 경기 번호에서 "#07" */
export function seqLabel(seq: number | null | undefined): string {
  return seq == null ? "" : `#${String(seq).padStart(2, "0")}`;
}

// ── 회원 셀프 촬영 (2026-12-02 대표님 「셀프 촬영 만들어」 · DB 20261202002350_sparvid_self_record.sql) ──────────
// 회원이 [촬영] → 스파링(오늘 출석한 상대 고르기 → 상대 수락) / 미트(혼자) → 링 카메라 경기 기록 → 끝 → 노트북이 잘라 두 사람 「내 영상」.

/** 라운드 고르기 — 서버가 1~12 라운드 · 30~300초 · 쉬기 0~180초로 한 번 더 자른다. 길면 화질이 떨어져(50MB 상한) 15분 안으로 */
export const SELF_ROUNDS = [1, 2, 3, 4] as const;
export const SELF_ROUND_SECS = [60, 90, 120, 180] as const;
export const SELF_REST_SECS = [30, 60] as const;
export const SELF_DEFAULTS: Record<"sparring" | "mitt", { rounds: number; roundSec: number; restSec: number }> = {
  sparring: { rounds: 3, roundSec: 120, restSec: 60 },
  mitt: { rounds: 3, roundSec: 120, restSec: 30 },
};
/** 요청에 답할 시간(서버와 같다) */
export const SELF_REQUEST_SEC = 180;

/**
 * 「지금 찍기」 (2026-12-03 저녁 대표님 「예전처럼 수동으로 미트 영상 촬영 혹은 스파링 영상 촬영 처럼 수동으로도 촬영할수있게해줘」)
 * — 라운드 없이 「끝」 누를 때까지 · 최대 30분. 서버 상한(한 라운드 300초) 안에서 6 × 300초 · 쉬기 0 으로 보낸다.
 */
export const SELF_LIVE_ROUNDS = 6;
export const SELF_LIVE_ROUND_SEC = 300;
export const SELF_LIVE_MAX_MIN = (SELF_LIVE_ROUNDS * SELF_LIVE_ROUND_SEC) / 60;

/** 라운드 없이 찍는 판인가(쉬기 0 · 10분 넘게) — 12-02 라운드 촬영은 라운드가 둘 이상이면 늘 쉬기가 있다 */
export function selfIsContinuous(l: { rounds: number; round_sec: number; rest_sec: number }): boolean {
  return l.rest_sec === 0 && l.rounds * l.round_sec >= 600;
}

/** 그 시각까지 남은 초(0 아래는 0) */
export function secondsLeft(iso: string | null | undefined, now: number = Date.now()): number {
  const t = Date.parse(iso ?? "");
  return Number.isFinite(t) ? Math.max(0, Math.ceil((t - now) / 1000)) : 0;
}

export interface SelfLivePhase {
  kind: "round" | "rest" | "over";
  /** 지금(쉬는 시간이면 다음) 라운드 · 끝났으면 마지막 라운드 */
  round: number;
  /** 이 구간에 남은 초 */
  remainingSec: number;
  elapsedSec: number;
  totalSec: number;
  /** 정한 시간을 넘긴 초(끝을 안 누름 · 서버가 5분 뒤 닫는다) */
  overSec: number;
}

/** 촬영 중 화면 — 시작 시각과 라운드로 지금 구간 (서버 시각 기준이라 화면을 껐다 켜도 맞다) */
export function selfLivePhase(
  l: { started_at: string; rounds: number; round_sec: number; rest_sec: number },
  now: number = Date.now(),
): SelfLivePhase {
  const start = Date.parse(l.started_at);
  const elapsed = Number.isFinite(start) ? Math.max(0, (now - start) / 1000) : 0;
  const rounds = Math.max(1, Math.floor(l.rounds));
  const round = Math.max(1, l.round_sec);
  const rest = Math.max(0, l.rest_sec);
  const total = matchLengthSec(rounds, round, rest);
  if (elapsed >= total) {
    return { kind: "over", round: rounds, remainingSec: 0, elapsedSec: elapsed, totalSec: total, overSec: elapsed - total };
  }
  const cycle = round + rest;
  const k = Math.floor(elapsed / cycle);
  const inCycle = elapsed - k * cycle;
  if (inCycle < round) {
    return { kind: "round", round: k + 1, remainingSec: round - inCycle, elapsedSec: elapsed, totalSec: total, overSec: 0 };
  }
  return { kind: "rest", round: k + 2, remainingSec: cycle - inCycle, elapsedSec: elapsed, totalSec: total, overSec: 0 };
}

/** 「이용희 vs 함은미」 · 미트는 「이용희 · 미트」 */
export function selfPairLabel(aName: string | null | undefined, bName: string | null | undefined): string {
  const a = (aName ?? "").trim() || "회원";
  const b = (bName ?? "").trim();
  return b ? `${a} vs ${b}` : `${a} · 미트`;
}

/** 라운드 한 줄 — 「3라운드 · 2분 · 쉬기 1분」 · 라운드 없이 찍는 판은 「끝을 누를 때까지 · 최대 30분」 */
export function selfRoundsLine(rounds: number, roundSec: number, restSec: number): string {
  if (selfIsContinuous({ rounds, round_sec: roundSec, rest_sec: restSec })) {
    return `끝을 누를 때까지 · 최대 ${Math.round((rounds * roundSec) / 60)}분`;
  }
  const t = (s: number) => {
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m && r ? `${m}분 ${r}초` : m ? `${m}분` : `${r}초`;
  };
  return [`${rounds}라운드`, t(roundSec), restSec > 0 && rounds > 1 ? `쉬기 ${t(restSec)}` : ""].filter(Boolean).join(" · ");
}

/**
 * 「내 영상」 제목 — 글이 있으면 글 · 내가 올린 영상은 「미트 영상」 · 노트북이 올린 영상은 나온 사람
 * (스파링 「이용희 vs 함은미」 · 미트 「이용희 · 미트」). 2026-12-02 전에는 미트도 「스파링」으로 보였다.
 */
export function myVideoTitle(
  v: { caption?: string | null; is_upload?: boolean; kind: string; opponent_name?: string | null },
  myName?: string | null,
): string {
  if (v.caption?.trim()) return v.caption.trim();
  if (v.is_upload) return `${kindLabel(v.kind)} 영상`;
  const me = (myName ?? "").trim();
  const opp = (v.opponent_name ?? "").trim();
  if (opp) return me ? `${me} vs ${opp}` : `vs ${opp}`;
  return me ? `${me} · ${kindLabel(v.kind)}` : `${kindLabel(v.kind)} 영상`;
}

/** 촬영 동의 짧은 글(판 fc1 · 2026-12-22 「동의하고 찍기」) — 무엇을 · 누가 · 언제까지 · 거절과 거두기. 바꾸면 서버 terms 판도 올린다 */
export const FILM_POINTS: readonly string[] = [
  "링 카메라로 찍은 내 미트 · 스파링 영상을 「내 영상」에 넣어요 · 소리는 없어요",
  "나와 같이 나온 사람 · 우리 지점 코치님만 봐요",
  "영상은 30일 뒤, 원본은 7일 안에 저절로 지워요",
  "동의 안 해도 운동은 그대로 해요 · 찍기 화면 「설정」에서 언제든 거둬요",
];

/** 동의서로 풀 수 있는 막힘인가 (만 14세 미만은 찍지 않는다) */
export function consentFixable(block: string | null | undefined): boolean {
  return !!block && block !== "14세 미만";
}

// ── 유튜브 자동 보관 (2026-12-02 대표님 「이거진행하자」 · 동의서 sv3 · docs/features/64-스파링-영상.md 「유튜브 자동 보관」) ──

/**
 * 국외 이전 알림(개인정보 보호법 제28조의8 — 항목 · 나라 · 때와 방법 · 받는 곳과 연락처 · 목적과 기간 · 거부하는 법과 결과).
 * 동의서(SparringConsentModal) · 「내 영상」 켜기 창(YoutubeKeepRow)이 같은 글을 쓴다 — 처리방침(public/privacy) 5조와 맞출 것.
 */
export const YT_KEEP_POINTS: readonly { k: string; v: string }[] = [
  { k: "무엇을", v: "내가 나온 링 카메라 스파링 영상(소리는 같이 나온 사람이 모두 「영상 소리」에 동의한 영상에만 들어 있어요)" },
  { k: "어디로", v: "미국 Google LLC(유튜브) · 문의 googlekrsupport@google.com" },
  { k: "언제 · 어떻게", v: "영상이 만들어지면 암호화된 인터넷으로 153 유튜브 채널에 일부공개로 올려요" },
  { k: "왜 · 얼마나", v: "30일 뒤에도 다시 보려고 · 1년 뒤 저절로 지워요" },
  { k: "누가 보나", v: "앱에서는 나와 같이 나온 회원 · 코치님만 봐요. 유튜브 링크를 아는 사람은 볼 수 있어요" },
  { k: "안 하면", v: "앱 서버(서울)에 30일만 두고 지워요. 스파링과 촬영은 그대로 해요" },
  { k: "끄려면", v: "「훈련 영상 › 내 영상」에서 언제든 꺼요. 끄면 유튜브에 올라간 내 영상도 지워요" },
];

/**
 * 회원이 유튜브 보관을 고를 수 있는 날 — 개인정보처리방침(public/privacy 12조) 새 판이 시행되는 날과 같게.
 * 방침을 바꾸면 시행 7일 전에 앱 공지로 알리므로, 미리보기를 main 에 합친 날 + 7일보다 이르면 이 날짜와 방침 날짜를 함께 미룬다.
 * 그 전에는 동의서 · 「내 영상」에 유튜브 칸이 안 보인다(이미 켠 회원의 끄기는 늘 보인다 · 대표님 채널 연결 · 시험은 언제든).
 */
export const YT_KEEP_FROM = "2026-12-09T00:00:00+09:00";
export const ytKeepOpen = (now: number = Date.now()): boolean => now >= Date.parse(YT_KEEP_FROM);

/** 같이 나온 회원 모두가 켠 스파링 영상만 · 만 18세 이상만 (서버 _sparvid_yt_video_ok 와 같은 말) */
export const YT_KEEP_RULE = "같이 나온 회원도 켠 스파링 영상만 올려요 · 만 18세 이상만 켤 수 있어요";

/** 관리 줄 — 연결 상태 한 마디 */
export function ytLinkLine(
  s: { status?: string | null; channel_title?: string | null; paused_until?: string | null } | null | undefined,
  now: number = Date.now(),
): { text: string; tone: "ok" | "warn" | "off" } {
  if (!s || !s.status || s.status === "off") return { text: "연결 안 됨", tone: "off" };
  if (s.status === "error") return { text: "다시 연결해 주세요", tone: "warn" };
  const until = s.paused_until ? Date.parse(s.paused_until) : NaN;
  if (Number.isFinite(until) && until > now) return { text: `오늘 올리기 한도 · ${hhmmOf(s.paused_until)}부터 다시`, tone: "warn" };
  return { text: s.channel_title ? `연결됨 · ${s.channel_title}` : "연결됨", tone: "ok" };
}

/** 구글에서 돌아온 결과(?yt=) — Edge sparvid-youtube callback 이 붙인다 */
export function ytResultText(code: string | null | undefined): { ok: boolean; text: string } | null {
  switch (code) {
    case null:
    case undefined:
    case "":
      return null;
    case "ok":
      return { ok: true, text: "유튜브 채널이 연결됐어요" };
    case "cancel":
      return { ok: false, text: "연결을 취소했어요" };
    case "expired":
      return { ok: false, text: "연결 시간이 지났어요 · 다시 눌러 주세요" };
    case "noscope":
      return { ok: false, text: "유튜브 권한 체크가 빠졌어요 · 다시 연결하면서 체크해 주세요" };
    case "norefresh":
      return { ok: false, text: "구글이 오래 쓰는 열쇠를 주지 않았어요 · 구글 계정 보안에서 앱 연결을 지우고 다시 연결해 주세요" };
    case "nochannel":
      return { ok: false, text: "고른 계정에 유튜브 채널이 없어요 · 153 채널 계정을 골라 주세요" };
    default:
      return { ok: false, text: "연결하지 못했어요 · 다시 눌러 주세요" };
  }
}

// ── 🔊 영상 소리 (2026-12-02 대표님 「미트트레이닝도 소리 동의서 받고 소리 나오게 해줘」 → 「소리 일단 켜지게 해줘」 ·
//    12-03 「스파링소리도 넣자 모두동의하면 넣기 해서」) ──
// 링 카메라는 소리도 녹음한다(노트북 원본 · 7일). 회원 영상에 소리를 넣는 건 영상에 나온 사람이 모두 동의했을 때 —
// 미트는 회원과 잡아 주는 코치님, 스파링은 두 사람(코치님이 기록하면 그 코치님도). 서버 _sparvid_audio_ok 와 같은 말
// (DB 20261202214328_sparvid_mitt_audio.sql · 20261203124413_sparvid_after_record.sql). 동의 글 판 sa2(sa1 = 미트만) —
// 글을 바꾸면 sparringVideoService AUDIO_TERMS 와 DB 판도 함께 올린다.

/** 소리 동의 알림 — MittSoundRow(회원 · 코치님)가 쓴다. 처리방침(public/privacy) 수집 항목과 맞출 것 */
export const MITT_AUDIO_POINTS: readonly { k: string; v: string }[] = [
  { k: "무엇을", v: "링 카메라 마이크에 담긴 미트 · 스파링 소리와 목소리(나 · 같이 나온 사람 · 코치님 · 옆 사람 말소리가 작게 들어갈 수 있어요)" },
  { k: "언제 넣나", v: "영상에 나온 사람이 모두 켰을 때만 — 미트는 나와 잡아 주는 코치님, 스파링은 같이 한 두 사람(코치님이 기록하면 그 코치님도)" },
  { k: "어디에", v: "내 미트 · 스파링 영상(앱 「내 영상」 30일) · 코치님 피드백 · 유튜브 1년 보관을 켠 영상은 유튜브에도" },
  { k: "누가 듣나", v: "나와 같이 나온 사람 · 우리 지점 코치님 · 「우리 지점 공개」를 켜면 우리 지점 회원" },
  { k: "언제까지", v: "영상과 함께 30일 뒤 저절로 지워요 · 링 카메라 원본(소리 포함)은 노트북에서 7일 안에 지워요" },
  { k: "안 하면", v: "영상이 소리 없이 와요. 미트 · 스파링과 촬영은 그대로 해요" },
  { k: "끄려면", v: "언제든 꺼요. 끄면 다음 영상부터 소리 없이 와요 · 이미 올라간 영상은 「내 영상」에서 지울 수 있어요" },
];

/** 미트를 시작하기 전 — 이번 영상에 소리가 들어갈까(잡아 주는 코치님을 골랐으면 그분 동의도) */
export function mittAudioPreview(
  audioMe: boolean | null | undefined,
  holder: { name: string; audio_ok: boolean } | null | undefined,
): { on: boolean; text: string } {
  if (!audioMe) return { on: false, text: "소리 없이 찍어요 · 아래에서 소리 동의를 켜면 미트 소리도 담겨요" };
  if (holder && !holder.audio_ok) return { on: false, text: `${holder.name} 코치님이 아직 소리 동의 전이라 이번엔 소리 없이 찍어요` };
  return { on: true, text: holder ? `🔊 미트 소리도 담겨요 · ${holder.name} 코치님도 동의했어요` : "🔊 미트 소리도 담겨요" };
}

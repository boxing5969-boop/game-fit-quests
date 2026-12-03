/**
 * 🎥 운동 끝나고 받기 (2026-12-03 대표님 「해줘 기존에 미트영상 촬영 혹은 스파링영상 촬영 선택할수있게 해주고」
 *   · 「스파링소리도 넣자 모두동의하면 넣기 해서」 · docs/features/64-스파링-영상.md 「운동 끝나고 받기」)
 *
 * 운동 중엔 폰을 안 꺼낸다. 링 카메라는 늘 찍고, 노트북이 2분 조각마다 링 움직임을 서버에 올린다.
 * 끝나고 앱 「훈련 영상 › 끝나고 받기」에서 내 출석 시간 안에 움직임이 있었던 덩어리(block)를 열어
 * 시간 막대 손잡이로 구간을 골라 받는다(12-03 밤 2분 칸 → 손잡이 · 처음엔 가장 많이 움직인 10분).
 * 서버 sparvid_after_blocks · sparvid_after_request(DB 20261203124413 · 20261203205424)와 같은 규칙 — 30초 ~ 30분.
 */
import { hhmmOf } from "./sparringVideo";

/** 한 번에 받을 수 있는 길이(서버와 같다) */
export const AFTER_MAX_SEC = 30 * 60;
export const AFTER_MIN_SEC = 30;

/** 서버 덩어리 — segs = [시작(유닉스 초), 초, 세기 0~3] */
export interface AfterBlock {
  start: string;
  end: string;
  segs: [number, number, number][];
}

/** 이미 받았거나 받는 중인 구간 */
export interface AfterMine {
  start: string;
  end: string;
  kind: "mitt" | "sparring";
  state: "ready" | "making" | "nofilm" | "pending";
}

// ── 시간 막대(손잡이 두 개) — 12-03 밤 「간편하게」: 2분 칸 대신 덩어리 위 구간을 손잡이로 고른다 ────────────
//    값은 덩어리 처음부터의 초 · 30초 단위 · 기본 = 내 시간 안에서 가장 많이 움직인 10분(받은 구간은 피함)

/** 손잡이 한 칸(초) */
export const AFTER_STEP_SEC = 30;
/** 처음 고르는 길이(가장 많이 움직인 10분) */
export const AFTER_DEFAULT_SEC = 10 * 60;

/** 덩어리 안 구간 — a · b = 덩어리 처음부터 초 */
export type AfterSpan = { a: number; b: number } | null;

/** 덩어리 길이(초) */
export function blockLenSec(block: AfterBlock): number {
  const s = Date.parse(block.start);
  const e = Date.parse(block.end);
  return Number.isFinite(s) && Number.isFinite(e) ? Math.max(0, Math.round((e - s) / 1000)) : 0;
}

/** 구간 → 시작 · 끝(ms) */
export function afterSpanRange(block: AfterBlock, span: AfterSpan): { start: number; end: number; sec: number } | null {
  if (!span || span.b <= span.a) return null;
  const s0 = Date.parse(block.start);
  if (!Number.isFinite(s0)) return null;
  return { start: s0 + span.a * 1000, end: s0 + span.b * 1000, sec: span.b - span.a };
}

/** 이미 받은 구간을 덩어리 초로(덩어리 밖은 자름) */
export function afterTakenSpans(block: AfterBlock, mine: readonly AfterMine[] = []): { a: number; b: number; state: AfterMine["state"] }[] {
  const s0 = Date.parse(block.start);
  const len = blockLenSec(block);
  if (!Number.isFinite(s0) || len <= 0) return [];
  return mine
    .map((m) => {
      const s = Date.parse(m.start);
      const e = Date.parse(m.end);
      if (!Number.isFinite(s) || !Number.isFinite(e)) return null;
      const a = Math.max(0, Math.round((s - s0) / 1000));
      const b = Math.min(len, Math.round((e - s0) / 1000));
      return b > a ? { a, b, state: m.state } : null;
    })
    .filter((x): x is { a: number; b: number; state: AfterMine["state"] } => !!x)
    .sort((x, y) => x.a - y.a);
}

const spanOverlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

/** 받을 수 있나 — 30초 ~ 30분 · 받은 구간과 절반 넘게 겹치면 안 됨(서버 sparvid_after_request 와 같은 기준) */
export function afterSpanCheck(block: AfterBlock, mine: readonly AfterMine[], span: AfterSpan): { ok: boolean; reason: string | null } {
  if (!span) return { ok: false, reason: null };
  const sec = span.b - span.a;
  if (sec > AFTER_MAX_SEC) return { ok: false, reason: "한 번에 30분까지 받을 수 있어요 · 손잡이를 좁혀 주세요" };
  if (sec < AFTER_MIN_SEC) return { ok: false, reason: "30초보다 짧아요 · 손잡이를 넓혀 주세요" };
  const over = afterTakenSpans(block, mine).some((t) => spanOverlap(span.a, span.b, t.a, t.b) * 2 > sec);
  if (over) return { ok: false, reason: "이미 받은 구간이에요 · 손잡이를 옮겨 주세요" };
  return { ok: true, reason: null };
}

/** 구간 움직임 점수 — 조각 세기 × 겹친 초 */
function spanScore(block: AfterBlock, a: number, b: number): number {
  const s0 = Math.round(Date.parse(block.start) / 1000);
  let score = 0;
  for (const [t, sec, lv] of block.segs ?? []) {
    const x0 = t - s0;
    score += Math.max(0, Math.min(3, lv)) * spanOverlap(a, b, x0, x0 + Math.max(1, sec));
  }
  return score;
}

/** 처음 고를 구간 — 덩어리가 10분 안이면 전체 · 길면 가장 많이 움직인 10분 · 받은 구간과 겹치지 않게 · 빈 곳이 없으면 null */
export function afterBestSpan(block: AfterBlock, mine: readonly AfterMine[] = [], want: number = AFTER_DEFAULT_SEC): AfterSpan {
  const len = blockLenSec(block);
  if (len < AFTER_MIN_SEC) return null;
  const taken = afterTakenSpans(block, mine);
  const free = (a: number, b: number) => !taken.some((t) => spanOverlap(a, b, t.a, t.b) > 0);
  const w = Math.min(Math.max(AFTER_MIN_SEC, want), AFTER_MAX_SEC, len);
  let best: AfterSpan = null;
  let bestScore = -1;
  const starts: number[] = [];
  for (let a = 0; a + w <= len; a += AFTER_STEP_SEC) starts.push(a);
  if (starts[starts.length - 1] !== len - w) starts.push(len - w);
  for (const a of starts) {
    if (!free(a, a + w)) continue;
    const sc = spanScore(block, a, a + w);
    if (sc > bestScore) {
      bestScore = sc;
      best = { a, b: a + w };
    }
  }
  if (best) return best;
  // 받은 구간 사이 빈 곳 중 가장 긴 곳(최대 want)
  let cur = 0;
  let gap: AfterSpan = null;
  for (const t of [...taken, { a: len, b: len }]) {
    if (t.a - cur > (gap ? gap.b - gap.a : 0)) gap = { a: cur, b: t.a };
    cur = Math.max(cur, t.b);
  }
  if (!gap || gap.b - gap.a < AFTER_MIN_SEC) return null;
  return { a: gap.a, b: Math.min(gap.b, gap.a + w) };
}

/**
 * 손잡이를 움직였을 때 — 30초보다 좁아지거나 30분보다 넓어지면 다른 손잡이를 같이 민다.
 * prev 와 비교해 움직인 쪽을 찾는다(처음이면 끝 손잡이로 본다).
 */
export function afterSpanMove(prev: AfterSpan, next: readonly number[], len: number): AfterSpan {
  if (next.length < 2 || len <= 0) return prev;
  let a = Math.max(0, Math.min(len, Math.round(Math.min(next[0], next[1]))));
  let b = Math.max(0, Math.min(len, Math.round(Math.max(next[0], next[1]))));
  const movedStart = !!prev && a !== prev.a && b === prev.b;
  if (b - a > AFTER_MAX_SEC) {
    if (movedStart) b = a + AFTER_MAX_SEC;
    else a = b - AFTER_MAX_SEC;
  }
  if (b - a < AFTER_MIN_SEC) {
    if (movedStart) {
      a = Math.max(0, b - AFTER_MIN_SEC);
      if (b - a < AFTER_MIN_SEC) b = Math.min(len, a + AFTER_MIN_SEC);
    } else {
      b = Math.min(len, a + AFTER_MIN_SEC);
      if (b - a < AFTER_MIN_SEC) a = Math.max(0, b - AFTER_MIN_SEC);
    }
  }
  return { a, b };
}

const KST_DAY = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date(ms));

/** 「오늘」 · 「어제」 · 「12월 1일」 */
export function afterDayLabel(ms: number, now: number = Date.now()): string {
  const d = KST_DAY(ms);
  if (d === KST_DAY(now)) return "오늘";
  if (d === KST_DAY(now - 86_400_000)) return "어제";
  const [, m, day] = d.split("-");
  return `${Number(m)}월 ${Number(day)}일`;
}

/** 「오늘 19:42~19:56」 */
export function afterWhen(start: number | string, end: number | string, now: number = Date.now()): string {
  const s = typeof start === "number" ? start : Date.parse(start);
  const e = typeof end === "number" ? end : Date.parse(end);
  if (!Number.isFinite(s) || !Number.isFinite(e)) return "";
  return `${afterDayLabel(s, now)} ${hhmmOf(new Date(s).toISOString())}~${hhmmOf(new Date(e).toISOString())}`;
}

/** 「14분」 · 「1분 30초」 · 「45초」 (반올림 · 2분 칸이라 30초 단위면 충분) */
export function minutesText(sec: number): string {
  const s = Math.max(0, Math.round(sec / 30) * 30);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m && r ? `${m}분 ${r}초` : m ? `${m}분` : `${Math.max(1, Math.round(sec))}초`;
}

/** 받은 영상 한 줄(sparvid_self_status.after) */
export interface AfterItem {
  id: string;
  kind: "mitt" | "sparring";
  start_at: string;
  end_at: string;
  status: "pending" | "accepted" | "declined" | "expired" | "cancelled";
  /** 내가 받은 요청(아니면 상대가 받고 내가 확인한 것) */
  mine: boolean;
  /** 12-03 밤 어디서 왔나 — after(끝나고 받기) · live(지금 찍기) · coach(코치님이 보내 준 미트) */
  origin?: "after" | "live" | "coach";
  other_name: string | null;
  holder_name: string | null;
  created_at: string;
  expires_at: string;
  film_ok: boolean | null;
  match_status: string | null;
  video_id: string | null;
  audio: boolean | null;
}

export function afterStatusText(it: AfterItem): { text: string; tone: "ok" | "wait" | "off" } {
  const who = it.other_name ? `${it.other_name} 님` : "상대";
  if (it.status === "pending") return { text: `${who} 확인 기다리는 중`, tone: "wait" };
  if (it.status === "declined") return { text: `${it.other_name ? `${it.other_name} 님이` : "상대가"} 이번 영상은 넘겼어요`, tone: "off" };
  if (it.status === "expired") return { text: "확인 시간이 지났어요", tone: "off" };
  if (it.status === "cancelled") return { text: "취소했어요", tone: "off" };
  if (it.video_id) return { text: it.audio ? "영상이 왔어요 · 🔊 소리 있음" : "영상이 왔어요", tone: "ok" };
  if (it.film_ok === false) return { text: "영상 동의가 없어 만들지 않아요", tone: "off" };
  return { text: "노트북이 잘라서 올리는 중 · 보통 3~7분", tone: "wait" };
}

/** 스파링 소리 미리 보기 — 두 사람 모두 「영상 소리」(sa2)를 켰을 때만 담긴다 */
export function sparAudioPreview(
  audioAllMe: boolean | null | undefined,
  partner: { name: string; audio_all?: boolean | null } | null | undefined,
): { on: boolean; text: string } {
  if (!audioAllMe) return { on: false, text: "소리 없이 와요 · 두 분 모두 「영상 소리」를 켜면 스파링 소리도 담겨요" };
  if (!partner) return { on: false, text: "같이 한 분도 「영상 소리」를 켰으면 소리도 담겨요" };
  if (!partner.audio_all) return { on: false, text: `${partner.name} 님이 아직 소리 동의 전이라 이번엔 소리 없이 와요` };
  return { on: true, text: `🔊 스파링 소리도 담겨요 · ${partner.name} 님도 동의했어요` };
}

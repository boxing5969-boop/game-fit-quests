/**
 * 🎥 운동 끝나고 받기 (2026-12-03 대표님 「해줘 기존에 미트영상 촬영 혹은 스파링영상 촬영 선택할수있게 해주고」
 *   · 「스파링소리도 넣자 모두동의하면 넣기 해서」 · docs/features/64-스파링-영상.md 「운동 끝나고 받기」)
 *
 * 운동 중엔 폰을 안 꺼낸다. 링 카메라는 늘 찍고, 노트북이 2분 조각마다 링 움직임을 서버에 올린다.
 * 끝나고 앱 「훈련 영상 › 받기」에서 내 출석 시간 안에 움직임이 있었던 덩어리(block)를 열어 2분 칸(chip)을 골라 받는다.
 * 서버 sparvid_after_blocks · sparvid_after_request(DB 20261203124413_sparvid_after_record.sql)와 같은 규칙 — 30초 ~ 30분.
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

export interface AfterChip {
  i: number;
  /** ms */
  start: number;
  end: number;
  sec: number;
  /** 움직임 세기 0(조용) ~ 3(내내) */
  lv: number;
  /** 「19:42」 */
  label: string;
  /** 이 칸의 절반 넘게 이미 받은 구간이면 그 구간 */
  taken: AfterMine | null;
}

export type AfterSel = { a: number; b: number } | null;

const overlapMs = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

/** 덩어리 → 2분 칸 */
export function afterChips(block: AfterBlock, mine: readonly AfterMine[] = []): AfterChip[] {
  return (block.segs ?? []).map(([t, sec, lv], i) => {
    const start = t * 1000;
    const end = start + Math.max(1, sec) * 1000;
    const taken =
      mine.find((m) => {
        const s = Date.parse(m.start);
        const e = Date.parse(m.end);
        return Number.isFinite(s) && Number.isFinite(e) && overlapMs(start, end, s, e) * 2 > end - start;
      }) ?? null;
    return { i, start, end, sec: Math.max(1, sec), lv: Math.max(0, Math.min(3, Math.round(lv))), label: hhmmOf(new Date(start).toISOString()), taken };
  });
}

/** 칸 누르기 — 처음 칸 → 끝 칸 → (다시 누르면) 새로 고르기 · 한 칸만 고른 상태에서 그 칸을 다시 누르면 풀기 */
export function afterPick(sel: AfterSel, i: number): AfterSel {
  if (!sel) return { a: i, b: i };
  if (sel.a === sel.b) {
    if (i === sel.a) return null;
    return { a: Math.min(sel.a, i), b: Math.max(sel.a, i) };
  }
  return { a: i, b: i };
}

/** 고른 칸의 시작 · 끝 */
export function afterRange(chips: readonly AfterChip[], sel: AfterSel): { start: number; end: number; sec: number } | null {
  if (!sel || !chips[sel.a] || !chips[sel.b]) return null;
  const start = chips[sel.a].start;
  const end = chips[sel.b].end;
  return { start, end, sec: Math.round((end - start) / 1000) };
}

/** 받을 수 있나 — 30초 ~ 30분 · 이미 받은 칸이 없어야 */
export function afterSelCheck(chips: readonly AfterChip[], sel: AfterSel): { ok: boolean; reason: string | null } {
  const r = afterRange(chips, sel);
  if (!r || !sel) return { ok: false, reason: null };
  if (chips.slice(sel.a, sel.b + 1).some((c) => c.taken)) return { ok: false, reason: "이미 받은 칸이 들어 있어요 · 다른 칸을 골라 주세요" };
  if (r.sec > AFTER_MAX_SEC) return { ok: false, reason: "한 번에 30분까지 받을 수 있어요 · 칸을 줄여 주세요" };
  if (r.sec < AFTER_MIN_SEC) return { ok: false, reason: "30초보다 짧아요 · 칸을 더 골라 주세요" };
  return { ok: true, reason: null };
}

/** 덩어리를 열었을 때 — 30분 안이고 받은 칸이 없으면 전체, 아니면 안 고름 */
export function afterDefaultSel(chips: readonly AfterChip[]): AfterSel {
  if (chips.length === 0) return null;
  const sel = { a: 0, b: chips.length - 1 };
  return afterSelCheck(chips, sel).ok ? sel : null;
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

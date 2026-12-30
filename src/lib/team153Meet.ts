/**
 * 🥊 153 대표선수단 「모임 공지」 — 화면 없는 계산 한 곳 (2026-12-30 16:31 대표님 「앱에서 소통하자 … 대회 메뉴에 합동훈련 공지할테니 …
 *   대회 메뉴에 코치님이 모임 공지 올릴수있는 기능 만들어줘」 · 문서 86)
 *   서버 team153_meet_list 읽기 · 한국 시각 글(서버 _team153_when 과 같은 말) · 지금 상태 · 내가 답할 차례인가 ·
 *   코치님 답 현황 · 올리기 칸 검사 · 붙여 넣는 글 · 예시 자료(?demo=… — 서버를 부르지 않음, 이름은 지어낸 값).
 */
import type { ScheduleItem } from "@/data/team153Content";
import { daysBetween, kstToday, md } from "@/lib/team153Band";
import { shortDate, team153ErrorText, type Team153DemoKind } from "@/lib/team153";

// ── 모양 ─────────────────────────────────────────────────────

/** 서버 표와 같은 길이 (team153Meet.test 가 마이그레이션과 맞는지 본다) */
export const MEET_LIMITS = { title: 30, place: 40, body: 400, note: 40, capMin: 2, capMax: 100 } as const;
/** 다시 알리기 — 같은 사람들에게 6시간에 한 번 · 올린(바뀐) 뒤 1시간은 쉰다 */
export const NUDGE_GAP_HOURS = 6;
export const NUDGE_AFTER_TOLD_HOURS = 1;

export type MeetAnswer = "yes" | "no";
export type MeetStatus = "open" | "closed" | "canceled";

export interface MeetMine {
  answer: MeetAnswer;
  note: string | null;
  at: string | null;
}
export interface MeetGoing {
  userId: string;
  name: string;
  avatarUrl: string | null;
  me: boolean;
}
export interface MeetReply extends MeetMine {
  userId: string;
}

export interface TeamMeet {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string | null;
  place: string;
  body: string | null;
  capacity: number | null;
  status: MeetStatus;
  /** 내가 올렸다 */
  mine: boolean;
  /** 고치기 · 그만 받기 · 취소 · 다시 알리기 — 올린 코치님 · 대표님 */
  canEdit: boolean;
  authorName: string;
  authorCeo: boolean;
  yes: number;
  no: number;
  /** 날짜 · 시간 · 장소가 마지막으로 바뀐 때 */
  movedAt: string | null;
  my: MeetMine | null;
  going: MeetGoing[];
  // 아래는 코치진에게만 온다
  authorId: string | null;
  replies: MeetReply[];
  toldAt: string | null;
  nudgeNoneAt: string | null;
  nudgeYesAt: string | null;
}

/** 대회를 신청한 사람 한 명 — 코치진에게만 */
export interface MeetPerson {
  id: string;
  name: string;
  branch: string | null;
  userId: string | null;
  /** 휴대폰 알림을 켜 두었다 */
  push: boolean;
}

export interface TeamMeets {
  on: boolean;
  canSee: boolean;
  /** 코치진 — 올릴 수 있다 */
  canWrite: boolean;
  /** 대회 신청 회원 — 갈게요 · 못 가요 */
  canAnswer: boolean;
  meets: TeamMeet[];
  people: MeetPerson[];
}

export const TEAM_MEETS_OFF: TeamMeets = { on: false, canSee: false, canWrite: false, canAnswer: false, meets: [], people: [] };

// ── 서버 값 읽기 ─────────────────────────────────────────────

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
const when = (v: unknown): string | null => {
  const s = str(v);
  return s && Number.isFinite(Date.parse(s)) ? s : null;
};
const int = (v: unknown): number => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
};
const answerOf = (v: unknown): MeetAnswer | null => (v === "yes" || v === "no" ? v : null);

const mineOf = (raw: unknown): MeetMine | null => {
  const o = obj(raw);
  const a = answerOf(o.a);
  return a ? { answer: a, note: str(o.n), at: when(o.at) } : null;
};

/** 모임 한 칸 — 이름 · 시작 시각이 없으면 버린다 */
export function normalizeMeet(raw: unknown): TeamMeet | null {
  const o = obj(raw);
  const id = str(o.id);
  const title = str(o.title);
  const startsAt = when(o.starts_at);
  if (!id || !title || !startsAt) return null;
  const going: MeetGoing[] = [];
  for (const g of arr(o.going)) {
    const x = obj(g);
    const uid = str(x.user_id);
    if (uid) going.push({ userId: uid, name: str(x.name) ?? "복서", avatarUrl: str(x.avatar_url), me: x.me === true });
  }
  const replies: MeetReply[] = [];
  for (const r of arr(o.replies)) {
    const uid = str(obj(r).user_id);
    const m = mineOf(r);
    if (uid && m) replies.push({ userId: uid, ...m });
  }
  const cap = int(o.capacity);
  return {
    id,
    title,
    startsAt,
    endsAt: when(o.ends_at),
    place: str(o.place) ?? "",
    body: str(o.body),
    capacity: cap > 0 ? cap : null,
    status: o.status === "closed" || o.status === "canceled" ? o.status : "open",
    mine: o.mine === true,
    canEdit: o.can_edit === true,
    authorName: str(o.author_name) ?? "153",
    authorCeo: o.author_ceo === true,
    yes: int(o.yes),
    no: int(o.no),
    movedAt: when(o.moved_at),
    my: mineOf(o.my),
    going,
    authorId: str(o.author_id),
    replies,
    toldAt: when(o.told_at),
    nudgeNoneAt: when(o.nudge_none_at),
    nudgeYesAt: when(o.nudge_yes_at),
  };
}

export function normalizeMeets(raw: unknown): TeamMeets {
  const o = obj(raw);
  if (o.ok !== true || o.on !== true) return TEAM_MEETS_OFF;
  const people: MeetPerson[] = [];
  for (const p of arr(o.people)) {
    const x = obj(p);
    const id = str(x.id);
    if (!id) continue;
    people.push({
      id,
      name: str(x.name) ?? "이름 없음",
      branch: str(x.branch),
      userId: str(x.user_id),
      push: x.push === true,
    });
  }
  return {
    on: true,
    canSee: o.can_see === true,
    canWrite: o.can_write === true,
    canAnswer: o.can_answer === true,
    meets: arr(o.meets)
      .map(normalizeMeet)
      .filter((m): m is TeamMeet => m !== null),
    people,
  };
}

// ── 한국 시각 ────────────────────────────────────────────────

const KST_MS = 9 * 3_600_000;
const HOUR = 3_600_000;
const kst = (iso: string): Date => new Date(Date.parse(iso) + KST_MS);

/** 한국 날짜 YYYY-MM-DD */
export const meetYmd = (iso: string): string => kst(iso).toISOString().slice(0, 10);
/** 한국 시각 HH:MM (입력 칸) */
export const meetHm = (iso: string): string => kst(iso).toISOString().slice(11, 16);
/** 한국 날짜 + 시각 → 서버에 보낼 때 */
export const kstIso = (ymd: string, hm: string): string => new Date(`${ymd}T${hm}:00+09:00`).toISOString();

const half = (h: number): string => (h < 12 ? "오전" : "오후");
const clock = (d: Date): string => {
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  return `${h % 12 === 0 ? 12 : h % 12}시${m > 0 ? ` ${m}분` : ""}`;
};

/** "오후 2시" · "오후 2시 30분~4시" · "오전 11시~오후 1시" */
export function meetTime(startsAt: string, endsAt: string | null = null): string {
  const s = kst(startsAt);
  const head = `${half(s.getUTCHours())} ${clock(s)}`;
  if (!endsAt) return head;
  const e = kst(endsAt);
  const same = half(s.getUTCHours()) === half(e.getUTCHours());
  return `${head}~${same ? "" : `${half(e.getUTCHours())} `}${clock(e)}`;
}

/** "1월 9일(토) 오후 2시~4시" — 알림 글(서버 _team153_when)과 같은 말 */
export const meetWhen = (m: Pick<TeamMeet, "startsAt" | "endsAt">): string =>
  `${shortDate(meetYmd(m.startsAt))} ${meetTime(m.startsAt, m.endsAt)}`;

/** 오늘 · 내일 · D-9 · 지났으면 null */
export function meetDday(m: Pick<TeamMeet, "startsAt">, now: Date = new Date()): string | null {
  const left = daysBetween(kstToday(now), meetYmd(m.startsAt));
  if (left < 0 || Date.parse(m.startsAt) <= now.getTime()) return null;
  return left === 0 ? "오늘" : left === 1 ? "내일" : `D-${left}`;
}

/** 올린 사람 */
export const meetAuthor = (m: Pick<TeamMeet, "authorName" | "authorCeo">): string =>
  m.authorCeo ? "대표님" : m.authorName === "153" ? "153복싱짐" : `${m.authorName} 코치님`;

// ── 지금 상태 · 내 답 ────────────────────────────────────────

/** open 받는 중 · full 자리가 참 · closed 그만 받음 · canceled 취소 · past 시작함 */
export type MeetPhase = "open" | "full" | "closed" | "canceled" | "past";

export function meetPhase(m: TeamMeet, now: Date = new Date()): MeetPhase {
  if (m.status === "canceled") return "canceled";
  if (Date.parse(m.startsAt) <= now.getTime()) return "past";
  if (m.status === "closed") return "closed";
  if (m.capacity !== null && m.yes >= m.capacity) return "full";
  return "open";
}

/** 답한 뒤에 날짜 · 시간 · 장소가 바뀌었다 */
export const answerStale = (a: MeetMine | null, movedAt: string | null): boolean =>
  !!a && !!movedAt && (!a.at || Date.parse(a.at) < Date.parse(movedAt));

/** 「갈게요」를 누를 수 있나 — 자리가 찼거나 그만 받아도 이미 온다고 한 사람은 그대로 */
export function canSayYes(m: TeamMeet, now: Date = new Date()): boolean {
  const p = meetPhase(m, now);
  return p === "open" || ((p === "full" || p === "closed") && m.my?.answer === "yes");
}

/** 내가 답할 차례 — 홈 카드 · 모임 카드 강조 */
export function waitsMyAnswer(m: TeamMeet, canAnswer: boolean, now: Date = new Date()): boolean {
  if (!canAnswer || m.mine) return false;
  const p = meetPhase(m, now);
  if (p === "canceled" || p === "past") return false;
  if (!m.my) return p === "open";
  return answerStale(m.my, m.movedAt);
}

/** 다가오는 모임(취소도 그날까지 보임) — 가까운 날 먼저 · 지난 모임은 최근 먼저 */
export function splitMeets(meets: readonly TeamMeet[], now: Date = new Date()): { upcoming: TeamMeet[]; past: TeamMeet[] } {
  const t = (m: TeamMeet) => Date.parse(m.startsAt);
  const over = (m: TeamMeet) => (m.endsAt ? Date.parse(m.endsAt) : t(m) + 2 * HOUR) <= now.getTime();
  return {
    upcoming: meets.filter((m) => !over(m)).sort((a, b) => t(a) - t(b)),
    past: meets.filter(over).sort((a, b) => t(b) - t(a)),
  };
}

/** 홈 카드 한 줄 — 답할 모임이 먼저, 없으면 오늘 · 내일 가기로 한 모임 */
export interface HomeMeet {
  id: string;
  waits: boolean;
  title: string;
  sub: string;
}

export function homeMeet(d: TeamMeets | undefined, now: Date = new Date()): HomeMeet | null {
  if (!d?.canSee) return null;
  const { upcoming } = splitMeets(d.meets, now);
  const ask = upcoming.find((m) => waitsMyAnswer(m, d.canAnswer, now));
  if (ask) {
    return {
      id: ask.id,
      waits: true,
      title: answerStale(ask.my, ask.movedAt) ? `${ask.title} · 날짜나 장소가 바뀌었어요` : `${ask.title} · 올 수 있나요?`,
      sub: `${meetWhen(ask)} · ${ask.place}`,
    };
  }
  const soon = upcoming.find((m) => {
    if (m.status === "canceled" || !(m.mine || m.my?.answer === "yes")) return false;
    const dday = meetDday(m, now);
    return dday === "오늘" || dday === "내일";
  });
  if (!soon) return null;
  return { id: soon.id, waits: false, title: `${meetDday(soon, now)} ${soon.title}`, sub: `${meetTime(soon.startsAt, soon.endsAt)} · ${soon.place}` };
}

// ── 일정 탭 ──────────────────────────────────────────────────

export interface TimelineItem extends ScheduleItem {
  key: string;
  /** 모임이면 누르면 그 모임으로 */
  meetId?: string;
}

/** 대회 일정에 모임을 날짜 순서로 섞는다 — 취소한 모임은 빼고, 같은 날이면 시간 순서 */
export function withMeets(schedule: readonly ScheduleItem[], meets: readonly TeamMeet[]): TimelineItem[] {
  const rows: (TimelineItem & { at: number })[] = schedule.map((s) => ({ ...s, key: s.date + s.title, at: Date.parse(`${s.date}T00:00:00+09:00`) }));
  for (const m of meets) {
    if (m.status === "canceled") continue;
    rows.push({
      key: m.id,
      meetId: m.id,
      date: meetYmd(m.startsAt),
      title: m.title,
      note: `${meetTime(m.startsAt, m.endsAt)} · ${m.place}`,
      at: Date.parse(m.startsAt),
    });
  }
  return rows.sort((a, b) => a.at - b.at).map(({ at: _at, ...r }) => r);
}

// ── 코치님: 답 현황 ──────────────────────────────────────────

export interface BoardRow {
  person: MeetPerson;
  note: string | null;
  /** 바뀌기 전에 한 답 */
  stale: boolean;
}
export interface MeetBoard {
  yes: BoardRow[];
  no: BoardRow[];
  /** 아직 — 올린 코치님은 넣지 않는다 */
  none: BoardRow[];
  /** 「다시 알리기」가 닿는 사람 수(아직 + 바뀌기 전에 답한 사람 중 앱에 이어진 사람) */
  askable: number;
}

export function meetBoard(m: TeamMeet, people: readonly MeetPerson[]): MeetBoard {
  const by = new Map(m.replies.map((r) => [r.userId, r]));
  const out: MeetBoard = { yes: [], no: [], none: [], askable: 0 };
  for (const p of people) {
    const r = p.userId ? by.get(p.userId) : undefined;
    const stale = r ? answerStale(r, m.movedAt) : false;
    const author = !!p.userId && p.userId === m.authorId;
    if (r) out[r.answer].push({ person: p, note: r.note, stale });
    else if (!author) out.none.push({ person: p, note: null, stale: false });
    if (p.userId && !author && (!r || stale)) out.askable += 1;
  }
  return out;
}

/** 올리면 누구에게 닿나 — 나는 빼고 */
export function meetReach(people: readonly MeetPerson[], myId: string | null): { told: number; push: number; unlinked: number } {
  const others = people.filter((p) => p.userId && p.userId !== myId);
  return { told: others.length, push: others.filter((p) => p.push).length, unlinked: people.filter((p) => !p.userId).length };
}

export const isQuiet = (now: Date = new Date()): boolean => {
  const h = new Date(now.getTime() + KST_MS).getUTCHours();
  return h >= 22 || h < 7;
};

/** 다시 알리기를 지금 누를 수 있나 — 안 되면 까닭 한 줄(서버와 같은 기준) */
export function nudgeWhy(m: TeamMeet, to: "none" | "yes", now: Date = new Date()): string | null {
  if (isQuiet(now)) return "밤 10시부터 아침 7시까지는 알림을 쉬어요";
  const last = to === "none" ? m.nudgeNoneAt : m.nudgeYesAt;
  let from = last ? Date.parse(last) + NUDGE_GAP_HOURS * HOUR : 0;
  if (to === "none" && m.toldAt) from = Math.max(from, Date.parse(m.toldAt) + NUDGE_AFTER_TOLD_HOURS * HOUR);
  if (from <= now.getTime()) return null;
  // 분 단위로 올림 · 다음 때가 밤이면 아침 7시부터
  const next = new Date(from + 59_000);
  return `방금 알렸어요 · 다음은 ${isQuiet(next) ? "아침 7시" : meetTime(next.toISOString())}부터`;
}

export interface MeetSent {
  told: number;
  push: number;
  quiet: boolean;
  /** 서버가 알림을 넣지 못했다 — 모임은 저장됨 */
  failed: boolean;
}
export const sentOf = (raw: unknown): MeetSent => {
  const o = obj(raw);
  return { told: int(o.told), push: int(o.push), quiet: o.quiet === true, failed: o.failed === true };
};

/** 알린 뒤 한 줄 */
export function sentText(s: MeetSent): string {
  if (s.failed) return "알림이 나가지 않았어요 · 공지 글을 복사해 문자나 카톡으로 보내 주세요";
  if (s.told === 0) return "알림을 받을 분이 아직 없어요";
  if (s.quiet) return `${s.told}명 알림함에 넣었어요 · 밤이라 휴대폰은 울리지 않아요`;
  return `${s.told}명에게 알렸어요 · 휴대폰 알림을 켠 분 ${s.push}명`;
}

/** 알림이 꺼진 분에게 문자나 카톡으로 보낼 때 붙여 넣는 글 */
export function meetShareText(m: TeamMeet): string {
  return [
    "[153 대표선수단] 모임 공지",
    "",
    m.title,
    meetWhen(m),
    m.place,
    ...(m.body ? ["", m.body] : []),
    "",
    "마이복서153 앱에서 「갈게요」나 「못 가요」를 눌러 주세요",
    `https://myboxer153.com/team?meet=${m.id}`,
  ].join("\n");
}

// ── 코치님: 올리기 칸 ────────────────────────────────────────

export interface MeetDraft {
  id: string | null;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM */
  time: string;
  /** 몇 분 하나 — null 이면 끝나는 시각을 안 적는다 */
  minutes: number | null;
  place: string;
  body: string;
  /** 숫자 글 · 빈칸이면 제한 없음 */
  capacity: string;
}

export const MEET_TITLES: readonly string[] = ["합동훈련", "토요일 특별 훈련", "스파링", "대회 전 모임"];
export const MEET_MINUTES: readonly number[] = [60, 90, 120];

export const newMeetDraft = (): MeetDraft => ({ id: null, title: MEET_TITLES[0], date: "", time: "", minutes: null, place: "", body: "", capacity: "" });

export const meetDraftOf = (m: TeamMeet): MeetDraft => ({
  id: m.id,
  title: m.title,
  date: meetYmd(m.startsAt),
  time: meetHm(m.startsAt),
  minutes: m.endsAt ? Math.round((Date.parse(m.endsAt) - Date.parse(m.startsAt)) / 60_000) : null,
  place: m.place,
  body: m.body ?? "",
  capacity: m.capacity === null ? "" : String(m.capacity),
});

/** "1시간 30분" */
export const minutesText = (n: number): string => {
  const h = Math.floor(n / 60);
  const m = n % 60;
  return [h > 0 ? `${h}시간` : "", m > 0 ? `${m}분` : ""].filter(Boolean).join(" ");
};

/** 오늘부터 대회 전까지 토요일 — 날짜를 빨리 고르게 (세 개까지) */
export function nextSaturdays(eventDate: string | null, now: Date = new Date(), n = 3): string[] {
  const today = kstToday(now);
  const base = new Date(`${today}T00:00:00Z`);
  const first = (6 - base.getUTCDay() + 7) % 7;
  const out: string[] = [];
  for (let i = 0; out.length < n; i += 1) {
    const ymd = new Date(base.getTime() + (first + i * 7) * 86_400_000).toISOString().slice(0, 10);
    if (eventDate && ymd >= eventDate) break;
    out.push(ymd);
  }
  return out;
}
export const chipDate = (ymd: string): string => `${md(ymd)}(${"일월화수목금토"[new Date(`${ymd}T00:00:00Z`).getUTCDay()]})`;

export const shortBranch = (b: string | null): string => (b ? b.replace(/^153복싱짐\s*/, "") : "");

/** 장소 단추 — 신청 회원이 많은 지점 순서 */
export function placeChips(people: readonly MeetPerson[]): string[] {
  const n = new Map<string, number>();
  for (const p of people) {
    const b = shortBranch(p.branch);
    if (b) n.set(b, (n.get(b) ?? 0) + 1);
  }
  return [...n.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko"))
    .slice(0, 5)
    .map(([b]) => b);
}

export interface MeetArgs {
  title: string;
  starts: string;
  ends: string | null;
  place: string;
  body: string | null;
  capacity: number | null;
}

/** 보낼 값 — 덜 채웠거나 틀리면 까닭 한 줄 */
export function meetArgs(d: MeetDraft, now: Date = new Date()): { args: MeetArgs | null; why: string | null } {
  const no = (why: string) => ({ args: null, why });
  const title = d.title.trim();
  const place = d.place.trim();
  if (!title) return no("모임 이름을 적어 주세요");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return no("날짜를 골라 주세요");
  if (!/^\d{2}:\d{2}$/.test(d.time)) return no("시작 시각을 골라 주세요");
  if (!place) return no("장소를 골라 주세요");
  const starts = kstIso(d.date, d.time);
  if (Date.parse(starts) <= now.getTime()) return no("이미 지난 시각이에요");
  const cap = d.capacity.trim();
  if (cap !== "" && !(/^\d{1,3}$/.test(cap) && Number(cap) >= MEET_LIMITS.capMin && Number(cap) <= MEET_LIMITS.capMax)) {
    return no(`정원은 ${MEET_LIMITS.capMin}명부터 ${MEET_LIMITS.capMax}명까지 적을 수 있어요`);
  }
  return {
    args: {
      title: title.slice(0, MEET_LIMITS.title),
      starts,
      ends: d.minutes ? new Date(Date.parse(starts) + d.minutes * 60_000).toISOString() : null,
      place: place.slice(0, MEET_LIMITS.place),
      body: d.body.trim().slice(0, MEET_LIMITS.body) || null,
      capacity: cap === "" ? null : Number(cap),
    },
    why: null,
  };
}

/** 고치면 다시 알림이 가나 — 날짜 · 시간 · 장소가 바뀔 때만(서버와 같은 기준) */
export const meetMoved = (m: TeamMeet, a: MeetArgs): boolean =>
  Date.parse(m.startsAt) !== Date.parse(a.starts) ||
  (m.endsAt ? Date.parse(m.endsAt) : 0) !== (a.ends ? Date.parse(a.ends) : 0) ||
  m.place !== a.place;

// ── 오류 말 ──────────────────────────────────────────────────

export function meetErrorText(code: string): string {
  switch (code) {
    case "FORBIDDEN":
      return "코치님만 모임을 올릴 수 있어요";
    case "EMPTY":
      return "모임 이름 · 날짜 · 장소를 채워 주세요";
    case "PAST":
      return "이미 지난 시각이에요";
    case "BAD_TIME":
      return "날짜와 시간을 다시 골라 주세요";
    case "BAD_CAP":
      return `정원은 ${MEET_LIMITS.capMin}명부터 ${MEET_LIMITS.capMax}명까지 적을 수 있어요`;
    case "CAP_UNDER":
      return "이미 온다고 한 사람보다 적게 줄일 수 없어요";
    case "LIMIT":
      return "앞으로 열릴 모임은 한 사람이 열 개까지 올릴 수 있어요";
    case "NOT_FOUND":
      return "모임을 찾지 못했어요 · 새로 받아 볼게요";
    case "CANCELED":
      return "취소된 모임이에요";
    case "STARTED":
      return "이미 시작한 모임이에요";
    case "MEET_CLOSED":
      return "코치님이 모집을 마감했어요";
    case "FULL":
      return "자리가 다 찼어요";
    case "NO_ENTRY":
      return "대회를 신청한 회원만 답할 수 있어요";
    case "QUIET":
      return "밤 10시부터 아침 7시까지는 알림을 쉬어요";
    case "TOO_SOON":
      return "방금 알렸어요 · 조금 뒤에 다시 보내 주세요";
    case "NOBODY":
      return "알림을 받을 분이 없어요";
    case "BAD_ANSWER":
    case "BAD_STATUS":
    case "BAD_TO":
      return "다시 눌러 주세요";
    default:
      return team153ErrorText(code);
  }
}

// ── 예시 자료 (?demo=… — 서버를 부르지 않는다 · 이름은 지어낸 값) ──

const DEMO_PEOPLE: readonly MeetPerson[] = [
  { id: "d1", name: "김복서", branch: "153복싱짐 선릉역점", userId: "demo-1", push: true },
  { id: "d2", name: "이원투", branch: "153복싱짐 잠실점", userId: "demo-2", push: true },
  { id: "d3", name: "박가드", branch: "153복싱짐 칠금점", userId: "demo-3", push: false },
  { id: "d4", name: "최스텝", branch: "153복싱짐 선릉역점", userId: "demo-4", push: false },
  { id: "d5", name: "정훅", branch: "153복싱짐 역삼점", userId: "demo-5", push: false },
  { id: "d6", name: "한잽", branch: "153복싱짐 칠금점", userId: null, push: false },
];

const demoGoing = (ids: readonly string[], me: string | null): MeetGoing[] =>
  ids.map((id) => ({ userId: id, name: DEMO_PEOPLE.find((p) => p.userId === id)?.name ?? "복서", avatarUrl: null, me: id === me }));

/** 다음 토요일 · 그다음 토요일 모임 두 개 — 하나는 아직 답 전 */
export function team153DemoMeets(kind: Team153DemoKind, now: Date = new Date()): TeamMeets {
  if (kind === "fan") return { ...TEAM_MEETS_OFF, on: true };
  const staff = kind === "staff";
  const me = staff ? null : "demo-1";
  const [a, b] = nextSaturdays(null, new Date(now.getTime() + 86_400_000), 2);
  const base = {
    capacity: null,
    status: "open" as const,
    mine: false,
    canEdit: staff,
    authorName: "유코치",
    authorCeo: false,
    movedAt: null,
    authorId: staff ? "demo-coach" : null,
    nudgeNoneAt: null,
    nudgeYesAt: null,
  };
  const told = new Date(now.getTime() - 5 * HOUR).toISOString();
  const rep = (userId: string, answer: MeetAnswer, note: string | null = null): MeetReply => ({ userId, answer, note, at: told });
  return {
    on: true,
    canSee: true,
    canWrite: staff,
    canAnswer: !staff,
    meets: [
      {
        ...base,
        id: "demo-meet-1",
        title: "합동훈련",
        startsAt: kstIso(a, "14:00"),
        endsAt: kstIso(a, "16:00"),
        place: "선릉역점",
        body: "1분 30초 2라운드에 맞춰 스파링해요.\n글러브 · 마우스피스 · 핸드랩 챙겨 오세요.",
        yes: 2,
        no: 1,
        my: null,
        going: demoGoing(["demo-2", "demo-4"], me),
        replies: staff ? [rep("demo-2", "yes", "10분 늦어요"), rep("demo-4", "yes"), rep("demo-3", "no", "시험 기간이에요")] : [],
        toldAt: staff ? told : null,
      },
      {
        ...base,
        id: "demo-meet-2",
        title: "토요일 특별 훈련",
        startsAt: kstIso(b, "11:00"),
        endsAt: kstIso(b, "12:30"),
        place: "역삼점",
        body: null,
        yes: staff ? 1 : 2,
        no: 0,
        my: staff ? null : { answer: "yes", note: null, at: told },
        going: demoGoing(staff ? ["demo-2"] : ["demo-1", "demo-2"], me),
        replies: staff ? [rep("demo-2", "yes")] : [],
        toldAt: staff ? told : null,
      },
    ],
    people: staff ? [...DEMO_PEOPLE] : [],
  };
}

/** 예시에서 올리기 · 고치기를 눌렀을 때 — 화면에서만 바뀐다 */
export function demoSavedMeet(old: TeamMeet | null, a: MeetArgs, now: Date = new Date()): TeamMeet {
  const moved = old ? meetMoved(old, a) : false;
  const at = now.toISOString();
  return {
    ...(old ?? {
      id: `demo-new-${now.getTime()}`,
      status: "open" as const,
      mine: true,
      canEdit: true,
      authorName: "나",
      authorCeo: false,
      yes: 0,
      no: 0,
      movedAt: null,
      my: null,
      going: [],
      authorId: "demo-me",
      replies: [],
      toldAt: at,
      nudgeNoneAt: null,
      nudgeYesAt: null,
    }),
    title: a.title,
    startsAt: a.starts,
    endsAt: a.ends,
    place: a.place,
    body: a.body,
    capacity: a.capacity,
    ...(moved ? { movedAt: at, toldAt: at } : {}),
  };
}

/** 내 답을 화면에 바로 — 서버 답이 오면 그것으로 바뀐다 */
export function withMyAnswer(m: TeamMeet, answer: MeetAnswer, note: string | null, me: Omit<MeetGoing, "me"> | null, now: Date = new Date()): TeamMeet {
  const before = m.my?.answer ?? null;
  const d = (a: MeetAnswer) => (answer === a ? 1 : 0) - (before === a ? 1 : 0);
  const others = m.going.filter((g) => !g.me);
  const mine = m.going.find((g) => g.me) ?? (me ? { ...me, me: true } : null);
  return {
    ...m,
    my: { answer, note, at: now.toISOString() },
    yes: Math.max(0, m.yes + d("yes")),
    no: Math.max(0, m.no + d("no")),
    going: answer === "yes" ? (before === "yes" ? m.going : mine ? [...others, mine] : m.going) : others,
  };
}

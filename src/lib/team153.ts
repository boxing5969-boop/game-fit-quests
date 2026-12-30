/**
 * 🥊 153 대표선수단 1단계 — 화면 없는 계산 한 곳 (2026-12-10 대표님 「1단계 진행하자」 · 문서 86 · Claude Docs 「153 대표선수단 기획 보고서」)
 *   서버 team153_me · team153_roster · team153_admin_list 읽기 · 한국 날짜 D-day · 준비물 진행 · 다음 할 일 ·
 *   카드 띠 글 · 운영진 「153에 맡긴 용품」 모으기 · 예시 자료(?demo=… — 서버를 부르지 않음, 이름 · 숫자는 지어낸 값).
 *   글(일정 · 필승 가이드 · 대회 안내 · 준비물 설명)은 data/team153Content.ts 한 곳.
 *   14:08 대표님: 복싱화는 사길 권하되 없으면 운동화 · 낭심 · 가슴 보호대는 체육관 공용 · 새로 준비할 건 유니폼 ·
 *   153은 용품으로 이익을 남기지 않고 대표선수에게 체육관 도매가 그대로.
 */
import { TEAM153_GEAR, TEAM153_SCHEDULE, type GearItem, type ScheduleItem } from "@/data/team153Content";
import { daysBetween, daysUntil, kstToday } from "@/lib/team153Band";

// ── 모양 ─────────────────────────────────────────────────────

export type GearItemId = "uniform" | "mouthguard" | "handwrap" | "idcard" | "shoes" | "headgear" | "groin" | "chest";
/** have 있어요 · market 153에 맡길래요(체육관 도매가) · buy 따로 살게요 · skip 복싱화 대신 운동화 */
export type GearState = "have" | "market" | "buy" | "skip";
export interface GearCheck {
  state: GearState;
  /** 사이즈 메모(153에 맡길 때) — 40자까지 */
  note: string | null;
}
export type GearChecks = Partial<Record<GearItemId, GearCheck>>;
export type Team153Gender = "m" | "f" | null;
export type EntryStatus = "applied" | "paid";

export interface Team153Event {
  slug: string;
  title: string;
  /** 대회 날 YYYY-MM-DD */
  date: string | null;
  venue: string | null;
  /** 153 팀 신청 마감 */
  closesAt: string | null;
  open: boolean;
}

export interface Team153Entry {
  no: string | null;
  status: EntryStatus;
  division: string | null;
  wishClass: string | null;
  weightKg: number | null;
  gender: Team153Gender;
  paidAt: string | null;
  /** 이번에 처음 내 계정에 이어졌다(휴대폰 번호 + 생년월일) */
  linkedNow: boolean;
}

export interface Team153Me {
  on: boolean;
  showUntil: string | null;
  event: Team153Event | null;
  entry: Team153Entry | null;
  team: { paid: number; applied: number; linked: number };
  checks: GearChecks;
  /** 명단 · TV 에서 내 이름 숨김 */
  hide: boolean;
  /** 방금 칭호 「153 대표선수」를 받았다(처음 한 번만 참) */
  titleNow: boolean;
  staff: boolean;
}

export interface Team153Rep {
  userId: string;
  name: string;
  avatarUrl: string | null;
  division: string | null;
  me: boolean;
  hidden: boolean;
}

export interface Team153Roster {
  on: boolean;
  reps: Team153Rep[];
  /** 입금은 됐지만 앱 계정과 아직 안 이어진 사람 수 */
  unlinked: number;
}

export interface Team153AdminEntry {
  id: string;
  no: string | null;
  name: string;
  /** 가운데를 가린 번호 */
  phone: string;
  branch: string | null;
  status: EntryStatus;
  division: string | null;
  wishClass: string | null;
  months: number | null;
  userId: string | null;
  userName: string | null;
  /** 같은 휴대폰 번호 앱 계정 수 */
  candCount: number;
  candId: string | null;
  candName: string | null;
  candBranch: string | null;
  birthOk: boolean;
  checks: GearChecks;
}

export interface Team153Admin {
  scope: string;
  entries: Team153AdminEntry[];
}

// ── 서버 값 읽기 ─────────────────────────────────────────────

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const int = (v: unknown): number => Math.max(0, Math.round(num(v) ?? 0));

export const GEAR_IDS: readonly GearItemId[] = ["uniform", "mouthguard", "handwrap", "idcard", "shoes", "headgear", "groin", "chest"];
const GEAR_STATES: readonly GearState[] = ["have", "market", "buy", "skip"];
const isGearId = (v: unknown): v is GearItemId => typeof v === "string" && (GEAR_IDS as readonly string[]).includes(v);
const isGearState = (v: unknown): v is GearState => typeof v === "string" && (GEAR_STATES as readonly string[]).includes(v);

/** {item: {s, n}} — 모르는 칸 · 상태는 버린다 (옛 모양 {item: "have"} 도 읽는다) */
export function normalizeChecks(raw: unknown): GearChecks {
  const out: GearChecks = {};
  for (const [k, v] of Object.entries(obj(raw))) {
    if (!isGearId(k)) continue;
    const o = obj(v);
    const state = typeof v === "string" ? v : o.s ?? o.state;
    if (!isGearState(state)) continue;
    const note = str(o.n ?? o.note);
    out[k] = { state, note: note ? note.slice(0, 40) : null };
  }
  return out;
}

const gender = (v: unknown): Team153Gender => (v === "m" || v === "f" ? v : null);
const status = (v: unknown): EntryStatus | null => (v === "applied" || v === "paid" ? v : null);

export const TEAM153_OFF: Team153Me = {
  on: false,
  showUntil: null,
  event: null,
  entry: null,
  team: { paid: 0, applied: 0, linked: 0 },
  checks: {},
  hide: false,
  titleNow: false,
  staff: false,
};

export function normalizeTeam153Me(raw: unknown): Team153Me {
  const o = obj(raw);
  if (o.ok !== true || o.on !== true) return TEAM153_OFF;
  const ev = obj(o.event);
  const en = obj(o.entry);
  const st = status(en.status);
  const tm = obj(o.team);
  const date = str(ev.date);
  return {
    on: true,
    showUntil: str(o.show_until),
    event: str(ev.slug)
      ? {
          slug: String(ev.slug),
          title: str(ev.title) ?? "대회",
          date: date && /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10) : null,
          venue: str(ev.venue),
          closesAt: str(ev.closes_at),
          open: ev.open === true,
        }
      : null,
    entry: st
      ? {
          no: str(en.no),
          status: st,
          division: str(en.division),
          wishClass: str(en.wish_class),
          weightKg: num(en.weight_kg),
          gender: gender(en.gender),
          paidAt: str(en.paid_at),
          linkedNow: en.linked_now === true,
        }
      : null,
    team: { paid: int(tm.paid), applied: int(tm.applied), linked: int(tm.linked) },
    checks: normalizeChecks(o.checks),
    hide: o.hide === true,
    titleNow: o.title_now === true,
    staff: o.staff === true,
  };
}

export function normalizeTeam153Roster(raw: unknown): Team153Roster {
  const o = obj(raw);
  if (o.ok !== true || o.on !== true) return { on: false, reps: [], unlinked: 0 };
  const reps: Team153Rep[] = [];
  for (const r of Array.isArray(o.reps) ? o.reps : []) {
    const x = obj(r);
    const id = str(x.user_id);
    if (!id) continue;
    reps.push({
      userId: id,
      name: str(x.name) ?? "복서",
      avatarUrl: str(x.avatar_url),
      division: str(x.division),
      me: x.me === true,
      hidden: x.hidden === true,
    });
  }
  return { on: true, reps, unlinked: int(o.unlinked) };
}

export function normalizeTeam153Admin(raw: unknown): Team153Admin {
  const o = obj(raw);
  const entries: Team153AdminEntry[] = [];
  for (const r of Array.isArray(o.entries) ? o.entries : []) {
    const x = obj(r);
    const id = str(x.id);
    const st = status(x.status);
    if (!id || !st) continue;
    entries.push({
      id,
      no: str(x.no),
      name: str(x.name) ?? "이름 없음",
      phone: str(x.phone) ?? "",
      branch: str(x.branch),
      status: st,
      division: str(x.division),
      wishClass: str(x.wish_class),
      months: num(x.months),
      userId: str(x.user_id),
      userName: str(x.user_name),
      candCount: int(x.cand_count),
      candId: str(x.cand_id),
      candName: str(x.cand_name),
      candBranch: str(x.cand_branch),
      birthOk: x.birth_ok === true,
      checks: normalizeChecks(x.checks),
    });
  }
  return { scope: str(o.scope) ?? "", entries };
}

// ── 부문 · 체급 ──────────────────────────────────────────────

/** event_entry_events.divisions 의 key → 이름 (요강 그대로) */
export const DIVISION_LABEL: Readonly<Record<string, string>> = {
  elem: "초등부",
  middle: "중등부",
  high: "고등부",
  adult2030: "일반부 20·30대",
  adult40: "일반부 40대",
  adult50: "일반부 50대",
  women_jr: "여성부 초·중등",
  women_sr: "여성부 고·일반",
};

export const divisionLabel = (code: string | null | undefined): string | null =>
  code ? DIVISION_LABEL[code] ?? null : null;

/** "일반부 20·30대 · -70kg" — 체급을 아직 안 정했으면 "체급은 코치님과 함께" */
export function entryLine(e: { division: string | null; wishClass: string | null }): string {
  const d = divisionLabel(e.division);
  const c = e.wishClass ? `${e.wishClass}kg` : "체급은 코치님과 함께";
  return d ? `${d} · ${c}` : c;
}

// ── 한국 날짜 (띠 · TV 와 같은 함수 — lib/team153Band) ──────

export { daysBetween, daysUntil, ddayLabel, kstToday, md, repBandText } from "@/lib/team153Band";

const DOW = ["일", "월", "화", "수", "목", "금", "토"];

/** "1월 23일(토)" */
export function shortDate(ymd: string): string {
  const d = new Date(`${ymd.slice(0, 10)}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일(${DOW[d.getUTCDay()]})`;
}

// ── 지금 내 자리 ─────────────────────────────────────────────

/** rep 대표선수(입금 확인) · applied 신청(입금 전) · staff 코치진 · fan 응원(대표선수가 있음) · join 신청 받는 중 · none 안 보임 */
export type Team153Stage = "rep" | "applied" | "staff" | "fan" | "join" | "none";

export function team153Stage(me: Team153Me): Team153Stage {
  if (!me.on) return "none";
  if (me.entry?.status === "paid") return "rep";
  if (me.entry?.status === "applied") return "applied";
  if (me.staff) return "staff";
  if (me.team.paid > 0) return "fan";
  if (me.event?.open) return "join";
  return "none";
}

// ── 준비물 ───────────────────────────────────────────────────

/** 꼭 챙길 것 — 「n개 중 m개」를 센다. 복싱화는 「있으면 좋아요」라 세지 않는다 */
export const REQUIRED_GEAR: readonly GearItemId[] = ["uniform", "mouthguard", "handwrap", "idcard"];

/** 성별에 맞는 준비물 — 낭심보호대는 남성 · 가슴보호대는 여성(모르면 둘 다) */
export function gearFor(g: Team153Gender): GearItem[] {
  return TEAM153_GEAR.filter((it) => !it.gender || !g || it.gender === g);
}

/** 챙겼나 — 복싱화는 「운동화로 할게요」도 끝난 것 */
export function gearDone(id: GearItemId, c: GearCheck | undefined): boolean {
  if (!c) return false;
  return c.state === "have" || (id === "shoes" && c.state === "skip");
}

export interface GearProgress {
  done: number;
  total: number;
  /** 아직 안 챙긴 꼭 챙길 것 */
  left: GearItemId[];
  /** 153에 맡긴 것 */
  market: GearItemId[];
}

export function gearProgress(checks: GearChecks): GearProgress {
  const left = REQUIRED_GEAR.filter((id) => !gearDone(id, checks[id]));
  const market = GEAR_IDS.filter((id) => checks[id]?.state === "market");
  return { done: REQUIRED_GEAR.length - left.length, total: REQUIRED_GEAR.length, left, market };
}

export const gearName = (id: GearItemId): string => TEAM153_GEAR.find((g) => g.id === id)?.name ?? id;

// ── 일정 · 다음 할 일 ────────────────────────────────────────

export type ScheduleState = "past" | "next" | "later";

export function scheduleView<T extends ScheduleItem = ScheduleItem>(
  items: readonly T[] = TEAM153_SCHEDULE as readonly T[],
  now: Date = new Date(),
): (T & { left: number; state: ScheduleState })[] {
  const today = kstToday(now);
  let nextSeen = false;
  return items.map((it) => {
    const left = daysBetween(today, it.date);
    let state: ScheduleState = "later";
    if (left < 0) state = "past";
    else if (!nextSeen) {
      state = "next";
      nextSeen = true;
    }
    return { ...it, left, state };
  });
}

/** info(대회 안내)는 2차 1단계부터 필승 가이드 탭 아래 — 옛 주소 ?tab=info 는 가이드로 연다 */
export type Team153Tab = "team" | "skills" | "schedule" | "guide" | "info" | "staff";

export interface NextTask {
  title: string;
  sub: string;
  tab: Team153Tab;
  /** 우리 팀 탭 안에서 내려갈 칸 */
  anchor?: "journey" | "gear";
}

/** 성장 여정(2차 1단계) — 목표 셋을 아직 안 적었으면 준비물보다 먼저 */
export interface NextTaskJourney {
  canEdit: boolean;
  goals: readonly string[];
}

export function nextTask(me: Team153Me, now: Date = new Date(), journey: NextTaskJourney | null = null): NextTask | null {
  const stage = team153Stage(me);
  if (stage === "applied") {
    return { title: "참가비 입금하기", sub: "입금이 확인되면 153 대표선수가 돼요", tab: "team" };
  }
  if (stage === "staff") {
    return { title: "입금 확인 · 앱 연결", sub: `신청 ${me.team.applied}명 · 입금 ${me.team.paid}명`, tab: "staff" };
  }
  if (stage !== "rep") return null;
  const date = me.event?.date ?? null;
  const days = daysUntil(date, now);
  if (date && days === 0) return { title: "오늘 계체 오전 7~9시", sub: "신분증 꼭 · 서울과학기술대학교 체육관", tab: "info" };
  if (date && days !== null && days < 0) return { title: "수고했어요", sub: "153 커뮤니티에 대회 이야기를 남겨요", tab: "guide" };
  if (date && days !== null && days <= 3) return { title: "가방 싸기", sub: `계체 ${shortDate(date)} 오전 7~9시 · 신분증 꼭`, tab: "guide" };
  if (journey && journey.canEdit && journey.goals.length === 0) {
    return { title: "나의 목표 셋 정하기", sub: "이기기 대신 링에서 내가 해낼 것 세 가지", tab: "team", anchor: "journey" };
  }
  const left = gearProgress(me.checks).left;
  if (left.length > 0) {
    return { title: `준비물 ${left.length}개 남았어요`, sub: left.map(gearName).join(" · "), tab: "team", anchor: "gear" };
  }
  const next = scheduleView(TEAM153_SCHEDULE, now).find((s) => s.state === "next");
  if (next) return { title: next.title, sub: `${shortDate(next.date)} · ${next.left === 0 ? "오늘" : `D-${next.left}`}`, tab: "schedule" };
  return null;
}

// ── 운영진 ───────────────────────────────────────────────────

export type LinkState = "linked" | "one" | "many" | "none";

/** 앱 계정 연결 — 이어짐 · 같은 번호 계정 하나(잇기 단추) · 여럿(직접 확인) · 없음 */
export function linkState(e: Pick<Team153AdminEntry, "userId" | "candCount">): LinkState {
  if (e.userId) return "linked";
  if (e.candCount === 1) return "one";
  if (e.candCount > 1) return "many";
  return "none";
}

export interface GearRequestRow {
  item: GearItemId;
  name: string;
  people: { name: string; branch: string | null; note: string | null }[];
}

/** 「153에 맡길래요」를 누른 사람 — 준비물 순서대로, 사람은 지점 · 이름 순 */
export function gearRequests(entries: readonly Team153AdminEntry[]): GearRequestRow[] {
  const rows: GearRequestRow[] = [];
  for (const g of TEAM153_GEAR) {
    const people = entries
      .filter((e) => e.checks[g.id]?.state === "market")
      .map((e) => ({ name: e.userName ?? e.name, branch: e.branch, note: e.checks[g.id]?.note ?? null }))
      .sort((a, b) => (a.branch ?? "").localeCompare(b.branch ?? "", "ko") || a.name.localeCompare(b.name, "ko"));
    if (people.length > 0) rows.push({ item: g.id, name: g.name, people });
  }
  return rows;
}

/** 주문할 때 붙여 넣는 글 */
export function gearRequestText(rows: readonly GearRequestRow[]): string {
  if (rows.length === 0) return "";
  const lines = ["153 대표선수 용품 (체육관 도매가)"];
  for (const r of rows) {
    lines.push("", `${r.name} ${r.people.length}개`);
    for (const p of r.people) {
      const where = p.branch ? p.branch.replace(/^153복싱짐\s*/, "") : "";
      lines.push(`- ${p.name}${where ? ` (${where})` : ""}${p.note ? ` · ${p.note}` : ""}`);
    }
  }
  return lines.join("\n");
}

// ── 오류 말 ──────────────────────────────────────────────────

export function team153ErrorText(code: string): string {
  switch (code) {
    case "LOGIN":
      return "로그인이 필요해요";
    case "OFF":
      return "지금은 대표선수단이 쉬는 중이에요";
    case "NO_ENTRY":
      return "대회 신청을 한 회원만 체크할 수 있어요";
    case "BAD_ITEM":
    case "BAD_STATE":
      return "다시 눌러 주세요";
    case "PHONE_MISMATCH":
      return "휴대폰 번호가 다른 계정이라 이을 수 없어요";
    case "FORBIDDEN":
      return "우리 지점 신청만 볼 수 있어요";
    case "NOT_FOUND":
      return "신청을 찾지 못했어요";
    default:
      return "잠시 뒤에 다시 해 주세요";
  }
}

// ── 예시 자료 (?demo=… — 서버를 부르지 않는다 · 이름은 지어낸 값) ──

const DEMO_EVENT: Team153Event = {
  slug: "nokonowin",
  title: "NO KO NO WIN 전국 생활체육 복싱 대회",
  date: "2027-01-23",
  venue: "서울과학기술대학교 체육관 (서울 노원구 공릉로 232)",
  closesAt: "2027-01-03T14:59:59+00:00",
  open: true,
};

export type Team153DemoKind = "rep" | "applied" | "staff" | "fan";

export function team153Demo(kind: Team153DemoKind = "rep"): Team153Me {
  const base: Team153Me = {
    on: true,
    showUntil: "2027-01-31",
    event: DEMO_EVENT,
    entry: null,
    team: { paid: 5, applied: 3, linked: 4 },
    checks: {},
    hide: false,
    titleNow: false,
    staff: false,
  };
  if (kind === "rep") {
    return {
      ...base,
      entry: {
        no: "N-07",
        status: "paid",
        division: "adult2030",
        wishClass: "-70",
        weightKg: 71.2,
        gender: "m",
        paidAt: "2026-12-10T05:00:00Z",
        linkedNow: false,
      },
      checks: {
        handwrap: { state: "have", note: null },
        uniform: { state: "market", note: "상의 L · 트렁크 M" },
        shoes: { state: "skip", note: null },
      },
      titleNow: true,
    };
  }
  if (kind === "applied") {
    return {
      ...base,
      entry: {
        no: "N-11",
        status: "applied",
        division: "women_sr",
        wishClass: null,
        weightKg: 56,
        gender: "f",
        paidAt: null,
        linkedNow: true,
      },
    };
  }
  if (kind === "staff") return { ...base, staff: true };
  return base;
}

export const TEAM153_DEMO_ROSTER: Team153Roster = {
  on: true,
  unlinked: 1,
  reps: [
    { userId: "demo-1", name: "김복서", avatarUrl: null, division: "adult2030", me: true, hidden: false },
    { userId: "demo-2", name: "이원투", avatarUrl: null, division: "adult40", me: false, hidden: false },
    { userId: "demo-3", name: "박가드", avatarUrl: null, division: "women_sr", me: false, hidden: false },
    { userId: "demo-4", name: "최스텝", avatarUrl: null, division: "adult2030", me: false, hidden: false },
  ],
};

export const TEAM153_DEMO_ADMIN: Team153Admin = {
  scope: "*",
  entries: [
    {
      id: "demo-a",
      no: "N-07",
      name: "김복서",
      phone: "010-****-1234",
      branch: "153복싱짐 선릉역점",
      status: "paid",
      division: "adult2030",
      wishClass: "-70",
      months: 14,
      userId: "demo-1",
      userName: "김복서",
      candCount: 1,
      candId: null,
      candName: null,
      candBranch: null,
      birthOk: true,
      checks: { uniform: { state: "market", note: "상의 L · 트렁크 M" }, mouthguard: { state: "market", note: "성인" } },
    },
    {
      id: "demo-b",
      no: "N-08",
      name: "이원투",
      phone: "010-****-5678",
      branch: "153복싱짐 잠실점",
      status: "applied",
      division: "adult40",
      wishClass: null,
      months: 6,
      userId: null,
      userName: null,
      candCount: 1,
      candId: "demo-2",
      candName: "이원투",
      candBranch: "153복싱짐 잠실점",
      birthOk: true,
      checks: {},
    },
    {
      id: "demo-c",
      no: "N-09",
      name: "박가드",
      phone: "010-****-9012",
      branch: "153복싱짐 칠금점",
      status: "paid",
      division: "women_sr",
      wishClass: "-55",
      months: 9,
      userId: null,
      userName: null,
      candCount: 0,
      candId: null,
      candName: null,
      candBranch: null,
      birthOk: false,
      checks: {},
    },
  ],
};

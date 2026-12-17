/**
 * 🥊 코치 목표 · 체험 · 상담 기록 — 글 · 정리 (DB 20261217172924_coach_goal_trial.sql · 문서 94)
 *   ※ 미리보기(preview/coach-goal) — 운영 DB 에는 아직 없다(2026-12-17 대표님 「아직 앱에 적용은 하지말자」).
 *   2026-12-17 대표님 「코치님들의 동기부여를 위한 목표 설정기능 … 체험후 등록성공률 상담후 등록 성공률」
 *   목표 = 코치님이 그달 1~3개를 고른다(재등록 · 신규 정착 · 체험 · 상담 뒤 등록 · 출석 평소 대비 · 매뉴얼) · 숫자 + 「어떻게」 한 줄.
 *     추천 = 지난 4주를 한 달로 본 값 × 1.1 · 대표님 확인(숫자 고치기 · 응원 한 줄) · 그달 마지막 날 판정 → 이룬 목표마다 +100 ·
 *     석 달 이어서 모두 이루면 +200 · 팀 목표(지점 재등록)는 대표님이 정하고, 이루면 그달 근무한 코치님 모두 +200.
 *   체험 · 상담 기록 = 데스크 · 코치님이 10초에 적는다(이름 · 번호 뒤 4자리) → 14일 안에 첫 결제가 생기면 맡은 코치님 +150.
 *   서버가 세고 판정한다. 화면은 보여 주고, 속도 · 이번 주 할 일 글만 여기서 만든다.
 *   화면 = components/leader/CoachGoalBlock.tsx · 데이터 = services/coachGoalService.ts
 */

export type GoalKind = "renew" | "starter" | "trial" | "attend" | "manual";
export const GOAL_KINDS: readonly GoalKind[] = ["renew", "starter", "trial", "attend", "manual"];

export interface CoachGoal {
  id: string;
  kind: GoalKind;
  target: number;
  /** 코치님이 고른 숫자(대표님이 고쳤으면 target 과 다름 · 대표님이 대신 골랐으면 null) */
  coachTarget: number | null;
  suggested: number | null;
  /** 고를 때 지난 4주를 한 달로 본 값 */
  base: number | null;
  how: string;
  cheer: string | null;
  confirmed: boolean;
  /** 이번 달은 어제까지 · 판정한 달은 결과 · 출석은 평소 대비 % */
  value: number | null;
  achieved: boolean | null;
  judged: boolean;
}

export interface GoalMonth {
  month: string | null;
  goals: CoachGoal[];
}

export interface GoalCard {
  coach: string;
  name: string;
  /** 지난 4주를 한 달(30일)로 본 값 · 출석은 평소 대비 % */
  base: Partial<Record<GoalKind, number | null>>;
  baseDays: number;
  suggest: Partial<Record<GoalKind, number>>;
  thisMonth: GoalMonth;
  nextMonth: GoalMonth;
  lastMonth: GoalMonth;
  /** 지난달까지 이어서 모두 이룬 달 */
  streak: number;
}

export interface TeamGoal {
  month: string | null;
  target: number | null;
  note: string | null;
  /** 이번 달 지금까지 지점 재등록 */
  value: number;
  lastValue: number;
  suggest: number;
  suggestNext: number;
  next: { month: string; target: number; note: string | null } | null;
  last: { month: string; target: number; value: number | null; achieved: boolean | null } | null;
}

export type TrialKind = "trial" | "consult";
export type TrialStatus = "joined" | "waiting" | "expired";

export interface TrialRow {
  id: string;
  kind: TrialKind;
  name: string;
  last4: string | null;
  day: string;
  note: string | null;
  coach: string;
  coachName: string;
  /** 내가 적은 기록 */
  mine: boolean;
  made: string | null;
  status: TrialStatus;
  paidOn: string | null;
  member: string | null;
  /** 기다리는 중 — 등록 기한까지 남은 날(0 이면 등록 확인 중) */
  left: number | null;
  xp: number | null;
}

export interface GoalRules {
  max: number;
  setFrom: number;
  lockDay: number;
  streak: number;
  up: number;
  attend: number;
  goalXp: number;
  streakXp: number;
  teamXp: number;
  trialXp: number;
  trialDays: number;
  trialBack: number;
}

export interface CoachGoalData {
  on: boolean;
  role: "coach" | "admin" | "none";
  branch: string | null;
  today: string | null;
  /** 코치님 공개 전(대표님만 보임) */
  preview: boolean;
  openDate: string | null;
  month: string | null;
  nextMonth: string | null;
  goalStart: string | null;
  canSet: { thisMonth: boolean; nextMonth: boolean };
  rules: GoalRules;
  coaches: { id: string; name: string }[];
  me: GoalCard | null;
  team: GoalCard[] | null;
  teamGoal: TeamGoal | null;
  trials: TrialRow[];
  goalError: string | null;
}

export const GOAL_RULES_DEFAULT: GoalRules = {
  max: 3,
  setFrom: 25,
  lockDay: 7,
  streak: 3,
  up: 1.1,
  attend: 105,
  goalXp: 100,
  streakXp: 200,
  teamXp: 200,
  trialXp: 150,
  trialDays: 14,
  trialBack: 7,
};

export const GOAL_OFF: CoachGoalData = {
  on: false,
  role: "none",
  branch: null,
  today: null,
  preview: false,
  openDate: null,
  month: null,
  nextMonth: null,
  goalStart: null,
  canSet: { thisMonth: false, nextMonth: false },
  rules: GOAL_RULES_DEFAULT,
  coaches: [],
  me: null,
  team: null,
  teamGoal: null,
  trials: [],
  goalError: null,
};

type J = Record<string, unknown>;
const obj = (v: unknown): J => (v && typeof v === "object" && !Array.isArray(v) ? (v as J) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const numOrNull = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const num = (v: unknown, d = 0): number => numOrNull(v) ?? d;
const isKind = (v: unknown): v is GoalKind => typeof v === "string" && (GOAL_KINDS as readonly string[]).includes(v);

function readGoal(v: unknown): CoachGoal | null {
  const o = obj(v);
  const id = str(o.id);
  if (!id || !isKind(o.kind)) return null;
  return {
    id,
    kind: o.kind,
    target: num(o.target),
    coachTarget: numOrNull(o.coach_target),
    suggested: numOrNull(o.suggested),
    base: numOrNull(o.base),
    how: str(o.how) ?? "",
    cheer: str(o.cheer),
    confirmed: o.confirmed === true,
    value: numOrNull(o.value),
    achieved: typeof o.achieved === "boolean" ? o.achieved : null,
    judged: o.judged === true,
  };
}

const readMonth = (v: unknown): GoalMonth => {
  const o = obj(v);
  return {
    month: str(o.month),
    goals: arr(o.goals)
      .map(readGoal)
      .filter((g): g is CoachGoal => !!g),
  };
};

function readCard(v: unknown): GoalCard | null {
  const o = obj(v);
  const coach = str(o.coach);
  if (!coach) return null;
  const b = obj(o.base);
  const s = obj(o.suggest);
  const base: Partial<Record<GoalKind, number | null>> = {};
  const suggest: Partial<Record<GoalKind, number>> = {};
  for (const k of GOAL_KINDS) {
    if (k in b) base[k] = numOrNull(b[k]);
    const n = numOrNull(s[k]);
    if (n !== null) suggest[k] = n;
  }
  return {
    coach,
    name: str(o.name) ?? "코치",
    base,
    baseDays: num(b.days),
    suggest,
    thisMonth: readMonth(o.this),
    nextMonth: readMonth(o.next),
    lastMonth: readMonth(o.last),
    streak: Math.max(0, Math.round(num(o.streak))),
  };
}

function readTeamGoal(v: unknown): TeamGoal | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = obj(v);
  const nx = obj(o.next);
  const ls = obj(o.last);
  const nxMonth = str(nx.month);
  const lsMonth = str(ls.month);
  return {
    month: str(o.month),
    target: numOrNull(o.target),
    note: str(o.note),
    value: num(o.value),
    lastValue: num(o.last_value),
    suggest: Math.max(1, num(o.suggest, 1)),
    suggestNext: Math.max(1, num(o.suggest_next, 1)),
    next: nxMonth ? { month: nxMonth, target: num(nx.target), note: str(nx.note) } : null,
    last: lsMonth
      ? { month: lsMonth, target: num(ls.target), value: numOrNull(ls.value), achieved: typeof ls.achieved === "boolean" ? ls.achieved : null }
      : null,
  };
}

function readTrial(v: unknown): TrialRow | null {
  const o = obj(v);
  const id = str(o.id);
  const day = str(o.day);
  const coach = str(o.coach);
  if (!id || !day || !coach) return null;
  const status: TrialStatus = o.status === "joined" ? "joined" : o.status === "expired" ? "expired" : "waiting";
  return {
    id,
    kind: o.kind === "consult" ? "consult" : "trial",
    name: str(o.name) ?? "손님",
    last4: str(o.last4),
    day,
    note: str(o.note),
    coach,
    coachName: str(o.coach_name) ?? "코치",
    mine: o.mine === true,
    made: str(o.made),
    status,
    paidOn: str(o.paid_on),
    member: str(o.member),
    left: numOrNull(o.left),
    xp: numOrNull(o.xp),
  };
}

function readRules(v: unknown): GoalRules {
  const o = obj(v);
  const d = GOAL_RULES_DEFAULT;
  return {
    max: num(o.max, d.max),
    setFrom: num(o.set_from, d.setFrom),
    lockDay: num(o.lock_day, d.lockDay),
    streak: num(o.streak, d.streak),
    up: num(o.up, d.up),
    attend: num(o.attend, d.attend),
    goalXp: num(o.goal_xp, d.goalXp),
    streakXp: num(o.streak_xp, d.streakXp),
    teamXp: num(o.team_xp, d.teamXp),
    trialXp: num(o.trial_xp, d.trialXp),
    trialDays: num(o.trial_days, d.trialDays),
    trialBack: num(o.trial_back, d.trialBack),
  };
}

export function normalizeCoachGoal(raw: unknown): CoachGoalData {
  const o = obj(raw);
  if (o.on !== true) return GOAL_OFF;
  const cs = obj(o.can_set);
  return {
    on: true,
    role: o.role === "admin" ? "admin" : "coach",
    branch: str(o.branch),
    today: str(o.today),
    preview: o.preview === true,
    openDate: str(o.open_date),
    month: str(o.month),
    nextMonth: str(o.next_month),
    goalStart: str(o.goal_start),
    canSet: { thisMonth: cs.this === true, nextMonth: cs.next === true },
    rules: readRules(o.rules),
    coaches: arr(o.coaches)
      .map((c) => {
        const x = obj(c);
        const id = str(x.id);
        return id ? { id, name: str(x.name) ?? "코치" } : null;
      })
      .filter((c): c is { id: string; name: string } => !!c),
    me: readCard(o.me),
    team: Array.isArray(o.team) ? o.team.map(readCard).filter((c): c is GoalCard => !!c) : null,
    teamGoal: readTeamGoal(o.team_goal),
    trials: arr(o.trials)
      .map(readTrial)
      .filter((t): t is TrialRow => !!t),
    goalError: str(o.goal_error),
  };
}

// ── 글 ─────────────────────────────────────────────────────────────

export const GOAL_KIND_LABEL: Record<GoalKind, string> = {
  renew: "재등록",
  starter: "신규 정착",
  trial: "체험 · 상담 뒤 등록",
  attend: "출석 · 평소 대비",
  manual: "매뉴얼",
};

/** 무엇을 세나 — 목표 고르기 칸 */
export const GOAL_KIND_HELP: Record<GoalKind, string> = {
  renew: "그달 재등록한 회원 중 최근 4주 내 시간에 온 회원",
  starter: "첫 4주 8번 정착한 회원 중 내 시간에 온 회원",
  trial: "내가 맡은 체험 · 상담 손님이 14일 안에 등록",
  attend: "내 시간 출석이 평소(같은 요일 · 시간 지난 4주)보다 몇 %",
  manual: "그달 서명한 매뉴얼 장 수",
};

/** 「어떻게」 칸 예시 — 언제 무엇을 할지 */
export const GOAL_HOW_HINT: Record<GoalKind, string> = {
  renew: "예: 만료 2주 전 회원과 수업 끝나고 먼저 이야기",
  starter: "예: 첫 2주 회원은 수업마다 이름 불러 주기",
  trial: "예: 체험 끝나면 바로 다음 수업 날짜 잡기",
  attend: "예: 3일 안 온 회원께 금요일마다 안부",
  manual: "예: 화 · 목 수업 전 1장씩",
};

export const goalUnit = (k: GoalKind): string => (k === "attend" ? "%" : k === "manual" ? "장" : "명");

/** 목표 숫자 — 3 → "3명" · 103.2 → "103%"(출석) · 2.5 → "2.5명" */
export function fmtGoalNum(k: GoalKind, n: number | null): string {
  if (n === null) return "-";
  const r = k === "attend" ? Math.round(n) : Math.round(n * 10) / 10;
  return `${r.toLocaleString("ko-KR")}${goalUnit(k)}`;
}

/** 숫자 칸 범위(서버 _coach_goal_target_ok 와 같음) */
export function goalRange(k: GoalKind): { min: number; max: number; step: number } {
  if (k === "attend") return { min: 90, max: 150, step: 1 };
  if (k === "manual") return { min: 1, max: 40, step: 1 };
  return { min: 1, max: 60, step: 1 };
}

export const clampGoal = (k: GoalKind, n: number): number => {
  const r = goalRange(k);
  return Math.max(r.min, Math.min(r.max, Math.round(n)));
};

/** 처음 숫자 — 추천(없으면 범위 맨 아래) */
export const goalStartValue = (card: Pick<GoalCard, "suggest"> | null, k: GoalKind): number =>
  clampGoal(k, card?.suggest[k] ?? (k === "attend" ? 105 : 1));

/** 막대 — 0~100 */
export function goalPct(g: Pick<CoachGoal, "value" | "target">): number {
  if (g.value === null || g.target <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((g.value / g.target) * 100)));
}

export const goalDone = (g: Pick<CoachGoal, "value" | "target" | "judged" | "achieved">): boolean =>
  g.judged ? g.achieved === true : g.value !== null && g.value >= g.target;

const ymdUtc = (d: string): number => Date.parse(`${d.slice(0, 10)}T00:00:00Z`);

/** 이번 달 지난 날(어제까지) · 남은 날(오늘부터 말일) · 그달 날 수 */
export function monthDays(today: string): { passed: number; left: number; total: number } {
  const t = ymdUtc(today);
  if (!Number.isFinite(t)) return { passed: 0, left: 30, total: 30 };
  const d = new Date(t);
  const total = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  const passed = d.getUTCDate() - 1;
  return { passed, left: total - passed, total };
}

/** 목표 줄 아래 — 「2명 더 · 27일 남음」 · 「이뤘어요」 · 판정한 달은 결과 */
export function goalLeftLine(g: CoachGoal, today: string | null): string {
  if (g.judged) return g.achieved ? "이뤘어요" : "아쉽게 못 이뤘어요";
  if (g.value === null) return g.kind === "attend" ? "아직 출석 숫자가 없어요" : "아직 없어요";
  if (g.value >= g.target) return g.kind === "attend" ? "목표 넘었어요 · 말일까지 지켜요" : "이뤘어요 · 더 쌓아도 좋아요";
  const left = today ? monthDays(today).left : null;
  const need = g.kind === "attend" ? `${Math.max(1, Math.round(g.target - g.value))}% 더 올리기` : `${fmtGoalNum(g.kind, Math.max(0, g.target - g.value))} 더`;
  return left === null ? need : `${need} · ${left}일 남음`;
}

/** 이번 주 할 일 — 남은 숫자를 남은 주로 나눔 · 출석은 목표 % 넘기기(이미 이뤘으면 null) */
export function weekPlan(g: CoachGoal, today: string): string | null {
  if (g.judged || g.value === null) return null;
  if (g.kind === "attend") return g.value >= g.target ? null : `출석 평소 대비 ${fmtGoalNum("attend", g.target)} 넘기기`;
  const remaining = g.target - g.value;
  if (remaining <= 0) return null;
  const weeks = Math.max(1, Math.ceil(monthDays(today).left / 7));
  const n = Math.max(1, Math.ceil(remaining / weeks));
  return `${GOAL_KIND_LABEL[g.kind]} ${fmtGoalNum(g.kind, n)}`;
}

/** 예정보다 얼마나 늦나(목표 대비 · 0 이하면 예정대로) */
export function goalBehind(g: CoachGoal, today: string): number {
  if (g.judged || g.value === null || g.target <= 0) return 0;
  if (g.kind === "attend") return (g.target - g.value) / g.target;
  const { passed, total } = monthDays(today);
  const expected = (g.target * passed) / Math.max(1, total);
  return (expected - g.value) / g.target;
}

const isMonday = (today: string): boolean => {
  const t = ymdUtc(today);
  return Number.isFinite(t) && new Date(t).getUTCDay() === 1;
};

/** 이번 주 점검 한 줄 — 가장 늦은 목표의 이번 주 할 일 + 「어떻게」 · 월요일이면 「월요일 점검」 */
export function weekCheckLine(goals: CoachGoal[], today: string | null): string | null {
  if (!today) return null;
  const live = goals.filter((g) => !g.judged);
  if (live.length === 0) return null;
  const head = isMonday(today) ? "월요일 점검" : "이번 주";
  const withPlan = live
    .map((g) => ({ g, plan: weekPlan(g, today), behind: goalBehind(g, today) }))
    .filter((x): x is { g: CoachGoal; plan: string; behind: number } => !!x.plan)
    .sort((a, b) => b.behind - a.behind);
  if (withPlan.length === 0) return live.every((g) => goalDone(g)) ? `${head} · 목표를 모두 이뤘어요 · 말일까지 지켜요` : null;
  const w = withPlan[0];
  return `${head} · ${w.plan}${w.g.how ? ` · 「${w.g.how}」` : ""}`;
}

const mdOf = (d: string | null): string => (d ? `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}` : "");

/** "2027-01-01" → "1월" */
export function goalMonthLabel(m: string | null): string {
  const mm = m ? Number(m.slice(5, 7)) : NaN;
  return Number.isFinite(mm) && mm >= 1 && mm <= 12 ? `${mm}월` : "";
}

/** 언제 고를 수 있나 한 줄 */
export function goalWindowLine(d: Pick<CoachGoalData, "role" | "month" | "nextMonth" | "goalStart" | "canSet" | "rules">): string {
  const m0 = goalMonthLabel(d.month);
  const m1 = goalMonthLabel(d.nextMonth);
  if (d.goalStart && d.nextMonth && d.goalStart > d.nextMonth) return `${goalMonthLabel(d.goalStart)}부터 목표를 골라요`;
  if (d.role === "admin") return "대표님은 이번 달 · 다음 달 목표를 언제든 고칠 수 있어요 · 대표님이 고르면 확인한 것으로 봐요";
  if (d.canSet.thisMonth) return `${m0} 목표는 ${d.rules.lockDay}일까지 고를 수 있어요`;
  if (d.canSet.nextMonth) return `${m1} 목표를 골라요 · 말일까지`;
  if (d.goalStart && d.month && d.goalStart > d.month) return `${m1} 목표는 ${d.rules.setFrom}일부터 골라요`;
  return `${m0} 목표는 ${d.rules.lockDay}일에 정해졌어요 · ${m1} 목표는 ${d.rules.setFrom}일부터 골라요`;
}

/** 지난달 결과 한 줄 — 「12월 결과 · 3개 중 2개 이룸」 */
export function lastMonthLine(card: Pick<GoalCard, "lastMonth">): string | null {
  const gs = card.lastMonth.goals.filter((g) => g.judged);
  if (gs.length === 0) return null;
  const ok = gs.filter((g) => g.achieved).length;
  const m = goalMonthLabel(card.lastMonth.month);
  return ok === gs.length ? `${m} 결과 · 목표 ${gs.length}개 모두 이룸` : `${m} 결과 · ${gs.length}개 중 ${ok}개 이룸`;
}

/** 이어진 달 — 서버는 이번 달 포함 streak 달째부터 이어지는 달마다 준다(넷째 달에도 또) */
export function streakLine(card: Pick<GoalCard, "streak">, rules: Pick<GoalRules, "streak" | "streakXp">): string | null {
  if (card.streak <= 0) return null;
  if (card.streak + 1 >= rules.streak) return `${card.streak}달 이어서 모두 이뤘어요 · 이번 달도 모두 이루면 +${rules.streakXp}`;
  return `${card.streak}달 이어서 모두 이뤘어요 · ${rules.streak}달째부터 +${rules.streakXp}`;
}

/** 목표 칸 접힌 줄(대표님 · 코치님별) — 「재등록 1/3 · 체험 1/4 · 출석 103/105%」 */
export function goalSummary(goals: CoachGoal[]): string {
  if (goals.length === 0) return "목표 없음";
  return goals
    .map((g) => {
      const short = g.kind === "trial" ? "체험 · 상담" : g.kind === "attend" ? "출석" : GOAL_KIND_LABEL[g.kind];
      const v = g.value === null ? "-" : g.kind === "attend" ? String(Math.round(g.value)) : String(Math.round(g.value * 10) / 10);
      return `${short} ${v}/${fmtGoalNum(g.kind, g.target)}`;
    })
    .join(" · ");
}

/** 아직 시작 안 한 달 목표 — 「재등록 3명 · 체험 · 상담 4명」 */
export function goalTargets(goals: CoachGoal[]): string {
  if (goals.length === 0) return "목표 없음";
  return goals.map((g) => `${g.kind === "attend" ? "출석" : GOAL_KIND_LABEL[g.kind].replace(" 뒤 등록", "")} ${fmtGoalNum(g.kind, g.target)}`).join(" · ");
}

/** 팀 목표 한 줄 — 「지점 재등록 4/20명」 · 없으면 null */
export function teamGoalLine(t: TeamGoal | null): string | null {
  if (!t || t.target === null) return null;
  return `지점 재등록 ${t.value}/${t.target}명`;
}

export const teamGoalPct = (t: TeamGoal): number =>
  t.target && t.target > 0 ? Math.max(0, Math.min(100, Math.round((t.value / t.target) * 100))) : 0;

// ── 체험 · 상담 기록 ──────────────────────────────────────────────

export const TRIAL_KIND_LABEL: Record<TrialKind, string> = { trial: "체험", consult: "상담" };

/** 기록 상태 — 「등록 1/4 · +150」 · 「11일 남음」 · 「등록 확인 중」 · 「14일 지남」 */
export function trialStatusLine(t: TrialRow, rules: Pick<GoalRules, "trialDays">): { text: string; tone: "good" | "wait" | "mute" } {
  if (t.status === "joined") {
    const xp = t.xp !== null && t.xp > 0 ? ` · +${Math.round(t.xp)}` : "";
    return { text: `등록 ${mdOf(t.paidOn)}${xp}`, tone: "good" };
  }
  if (t.status === "expired") return { text: `${rules.trialDays}일 지남`, tone: "mute" };
  if (t.left !== null && t.left > 0) return { text: `${t.left}일 남음`, tone: "wait" };
  return { text: "등록 확인 중", tone: "wait" };
}

/** 이름 · 번호 뒤 4자리 — 「홍길동 · 5678」 */
export const trialWho = (t: Pick<TrialRow, "name" | "last4">): string => (t.last4 ? `${t.name} · ${t.last4}` : t.name);

/** 날짜 칸 — 오늘부터 back 일 전까지 [{ day, label }] */
export function trialDayChoices(today: string | null, back: number): { day: string; label: string }[] {
  if (!today) return [];
  const t = ymdUtc(today);
  if (!Number.isFinite(t)) return [];
  return Array.from({ length: Math.max(0, back) + 1 }, (_, i) => {
    const day = new Date(t - i * 86_400_000).toISOString().slice(0, 10);
    return { day, label: i === 0 ? "오늘" : i === 1 ? "어제" : mdOf(day) };
  });
}

/** 번호 칸 — 숫자만 · 통째로 적으면 뒤 4자리(서버도 같음) · 4자리가 안 되면 null */
export function last4Of(input: string): string | null {
  const d = input.replace(/\D/g, "");
  return d.length >= 4 ? d.slice(-4) : null;
}

/** 체험 · 상담 기록 요약 — 「12건 · 등록 3 · 기다림 6」 */
export function trialCounts(rows: TrialRow[]): { all: number; joined: number; waiting: number; expired: number } {
  return {
    all: rows.length,
    joined: rows.filter((t) => t.status === "joined").length,
    waiting: rows.filter((t) => t.status === "waiting").length,
    expired: rows.filter((t) => t.status === "expired").length,
  };
}

/** 받는 법 — 목표 · 기록 */
export function goalRuleLines(r: GoalRules): { label: string; xp: string }[] {
  return [
    { label: "목표 하나 이룰 때마다(그달 마지막 날 판정)", xp: `+${r.goalXp}` },
    { label: `${r.streak}달 이어서 목표를 모두 이루면`, xp: `+${r.streakXp}` },
    { label: "팀 목표(지점 재등록) 이루면 그달 근무한 코치님 모두", xp: `+${r.teamXp}` },
    { label: `체험 · 상담 뒤 ${r.trialDays}일 안에 등록`, xp: `+${r.trialXp}` },
  ];
}

export function goalNote(r: GoalRules): string {
  return `목표는 한 달에 1~${r.max}개 · 추천은 지난 4주를 한 달로 본 값보다 ${Math.round((r.up - 1) * 100)}% 더 · 이번 달 목표는 ${r.lockDay}일까지 고치고 다음 달 목표는 ${r.setFrom}일부터 골라요 · 대표님이 확인하며 숫자를 고치거나 응원 한 줄을 남겨요 · 출석 목표는 평소 대비 %(처음 ${r.attend}%) · 체험 · 상담 기록은 이름과 번호 뒤 4자리로 첫 결제를 찾아요(전화번호 전체는 두지 않아요) · ${r.trialBack}일 전 것까지 적고, 결제 뒤에 적은 기록은 세지 않아요 · 같은 손님을 여러 코치님이 맡으면 나눠 받아요`;
}

// ── 예시(?demo=leader · 관리자만) ─────────────────────────────────

const demoGoal = (id: string, kind: GoalKind, target: number, value: number | null, extra: Partial<J> = {}) => ({
  id,
  kind,
  target,
  coach_target: target,
  suggested: target,
  base: null,
  how: "",
  cheer: null,
  confirmed: true,
  value,
  achieved: null,
  judged: false,
  ...extra,
});

const DEMO_ME = {
  coach: "demo-coach",
  name: "코치",
  base: { renew: 2.3, starter: 1.1, trial: 2.6, attend: 101, manual: 0, days: 28, from: "2026-12-08" },
  suggest: { renew: 3, starter: 2, trial: 3, attend: 105, manual: 4 },
  this: {
    month: "2027-01-01",
    goals: [
      demoGoal("demo-g1", "renew", 3, 1, {
        base: 2.3,
        how: "만료 2주 전 회원과 수업 끝나고 먼저 이야기",
        cheer: "첫 달 재등록 3명, 같이 해 봐요",
      }),
      demoGoal("demo-g2", "trial", 4, 1, { coach_target: 3, suggested: 3, base: 2.6, how: "체험 끝나면 바로 다음 수업 날짜 잡기" }),
      demoGoal("demo-g3", "attend", 105, 103.2, { base: 101, how: "3일 안 온 회원께 금요일마다 안부", confirmed: false }),
    ],
  },
  next: { month: "2027-02-01", goals: [] },
  last: { month: "2026-12-01", goals: [] },
  streak: 0,
};

/** 코치님 화면 + 대표님 칸(코치님별 · 팀 목표 · 확인)을 한 번에 보는 예시 */
export const COACH_GOAL_DEMO: CoachGoalData = normalizeCoachGoal({
  on: true,
  role: "coach",
  branch: "153복싱짐 선릉역점",
  today: "2027-01-05",
  preview: false,
  open_date: "2027-01-01",
  month: "2027-01-01",
  next_month: "2027-02-01",
  goal_start: "2027-01-01",
  can_set: { this: true, next: false },
  rules: {},
  coaches: [
    { id: "demo-coach", name: "코치" },
    { id: "demo-coach-2", name: "김코치" },
    { id: "demo-coach-3", name: "박코치" },
  ],
  me: DEMO_ME,
  team: [
    DEMO_ME,
    {
      coach: "demo-coach-2",
      name: "김코치",
      base: { renew: 1.4, starter: 2.1, trial: 1, attend: 98, manual: 2, days: 28 },
      suggest: { renew: 2, starter: 2, trial: 1, attend: 105, manual: 2 },
      this: {
        month: "2027-01-01",
        goals: [
          demoGoal("demo-g4", "starter", 2, 0, { base: 2.1, how: "첫 2주 회원은 수업마다 이름 불러 주기", confirmed: false }),
          demoGoal("demo-g5", "manual", 2, 1, { base: 2, how: "화 · 목 수업 전 1장씩", confirmed: false }),
        ],
      },
      next: { month: "2027-02-01", goals: [] },
      last: { month: "2026-12-01", goals: [] },
      streak: 0,
    },
    {
      coach: "demo-coach-3",
      name: "박코치",
      base: { renew: 0.7, starter: 0, trial: 0, attend: 104, manual: 0, days: 28 },
      suggest: { renew: 1, starter: 1, trial: 2, attend: 105, manual: 4 },
      this: { month: "2027-01-01", goals: [] },
      next: { month: "2027-02-01", goals: [] },
      last: { month: "2026-12-01", goals: [] },
      streak: 0,
    },
  ],
  team_goal: {
    month: "2027-01-01",
    target: 20,
    note: "1월 다 같이 20명",
    value: 4,
    last_value: 17,
    suggest: 19,
    suggest_next: 19,
    next: null,
    last: null,
  },
  trials: [
    { id: "demo-t1", kind: "trial", name: "홍○○", last4: "1234", day: "2027-01-04", coach: "demo-coach", coach_name: "코치", mine: true, made: "2027-01-04", status: "waiting", left: 13 },
    { id: "demo-t2", kind: "consult", name: "이○○", last4: "5678", day: "2027-01-02", coach: "demo-coach", coach_name: "코치", mine: false, made: "2027-01-02", status: "joined", paid_on: "2027-01-04", member: "demo-m1", xp: 150 },
    { id: "demo-t3", kind: "trial", name: "최○○", last4: null, day: "2027-01-02", coach: "demo-coach-2", coach_name: "김코치", mine: false, made: "2027-01-02", status: "waiting", left: 11 },
    { id: "demo-t4", kind: "trial", name: "정○○", last4: "9012", day: "2026-12-30", coach: "demo-coach", coach_name: "코치", mine: true, made: "2026-12-30", status: "waiting", left: 8 },
    { id: "demo-t5", kind: "consult", name: "강○○", last4: "3456", day: "2026-12-14", coach: "demo-coach-3", coach_name: "박코치", mine: false, made: "2026-12-14", status: "expired" },
  ],
  goal_error: null,
});

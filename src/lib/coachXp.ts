/**
 * 🥊 코치 경험치 · 레벨 — 글 · 정리 (DB 20261217101835_coach_xp.sql · 20261217102829_coach_xp_tune.sql · 문서 94)
 *   2026-12-17 대표님 「코치님들의 레벨업과 등급」 · 설계 https://claude.ai/artifact/NmpAt8yRCScJoEyuj6atDa
 *   경험치는 매일 06:44 서버가 어제 것을 센다(내 시간 출석 · 첫 방문 · 쉬다 다시 옴 · 정착 · 계속 다님 · 재등록 · 미션 · 매뉴얼 · 주간).
 *   12/17 공정하게(20261217142827_coach_xp_fair.sql): 출석은 1시간 단위 · 같은 시간 코치님끼리 나눔 · 정착 · 계속 다님 · 재등록은 내 시간 몫만큼.
 *   레벨 = 쌓인 경력(오래 일할수록 높다) · 코치님끼리 비교는 recent(최근 4주 근무 시간 · 경험치)의 시간당으로.
 *   등급 = 실력(20261217144153_coach_xp_grade.sql) — 최근 12주 비율 4가지(출석 평소 대비 · 재등록 · 정착 · 첫 방문 뒤 다시)를
 *     지점 기준(100)과 견준 점수 → 잽 ×1.0 · 원투 ×1.1 · 콤비네이션 ×1.2 · 카운터 ×1.3 · 챔피언 ×1.5. 근무 시간과 상관없이 비율로.
 *     grade = 이번 달 확정(1일 · 그달 경험치에 곱함 · 2027-01-01부터) · gradeLive = 다음 달 미리보기(날마다 다시).
 *   레벨 · 다음 레벨 칸 · 등급은 서버가 준다(level_step — 레벨 n → n+1 에 200 × n). 화면은 계산하지 않고 보여 주기만.
 *   대표님(본사)은 코치님 모두 · 코치님은 2027-01-01부터 나만. 화면 = components/leader/CoachXpBlock.tsx · 데이터 = services/coachXpService.ts
 *   목표 · 체험 · 상담 기록(20261217172924_coach_goal_trial.sql · 미리보기 — 아직 운영 DB 에 없음): 경험치 종류 trial_join · goal · goal_streak · team_goal ·
 *     등급 다섯째 비율 trial(지점 기록이 모이기 전에는 무게 0). 받는 법 줄은 서버 설정에 그 점수가 있을 때만 보인다. 목표 글 = lib/coachGoal.ts
 */

export interface XpItem {
  kind: string;
  xp: number;
  member: string | null;
  name: string | null;
  info: Record<string, unknown>;
}

/** 최근 4주(경험치를 세기 시작한 날 뒤) — 근무 시간 · 경험치 → 시간당 */
export interface XpRecent {
  from: string | null;
  /** 근무한 날 수 */
  worked: number;
  hours: number;
  visitors: number;
  xp: number;
}

/** 등급(실력) 비율 4가지 + 체험 · 상담 뒤 등록(trial — 지점 기록이 모이면 · 20261217172924) */
export type GradeMetricKey = "attend" | "renew" | "settle" | "first_back" | "trial";
export const GRADE_METRIC_KEYS: readonly GradeMetricKey[] = ["attend", "renew", "settle", "first_back", "trial"];

export interface GradeMetric {
  key: GradeMetricKey;
  /** 그대로 센 값(세어 본 회원이 없으면 null) · 출석은 평소 대비 */
  raw: number | null;
  /** 숫자가 적어 지점 기준 쪽으로 당긴 값 — 점수는 이것으로 */
  rate: number | null;
  /** 세어 본 회원(같은 시간 코치님과 나눠 소수) · 출석은 내 시간에 온 회원(날마다 센 합) */
  n: number;
  /** 출석만 — 평소(같은 요일 · 같은 시간) 회원(날마다 센 합) */
  usual: number | null;
  base: number;
  weight: number;
  /** 점수에 넣나 — trial 만 false 일 수 있음(지점 기록이 min 건 안 됨) · 없으면 넣음 */
  active?: boolean;
  /** trial 만 — 지점 기록 중 끝난 것(등록했거나 14일 지남) · 넣기 시작하는 건수 · 내 기록 중 등록 */
  closed?: number | null;
  min?: number | null;
  joined?: number | null;
}

export interface XpGrade {
  key: string;
  name: string;
  mult: number;
  /** 내 시간 회원이 적어 아직 재는 중(잽 ×1.0) */
  measuring: boolean;
  /** 최근 12주 내 시간에 본 회원 수 */
  members: number | null;
  /** 실력 점수(지점 기준 1.0) */
  score: number | null;
  /** 오늘 경험치에 곱하나(grade.start 뒤 이번 달 확정 등급) */
  applies: boolean;
  /** 어느 달 등급(YYYY-MM-01) · 줄이 없으면 null */
  month: string | null;
  /** 이날 전날까지 12주로 셈 */
  asof: string | null;
  weeks: number | null;
  next: { name: string; min: number; mult: number } | null;
  metrics: GradeMetric[];
}

export interface GradeLevel {
  key: string;
  name: string;
  mult: number;
  /** 이 등급이 되는 실력 점수(지점 기준 1.0) */
  min: number;
}

export interface GradeRules {
  start: string | null;
  weeks: number;
  minMembers: number;
  settleVisits: number;
  base: Partial<Record<GradeMetricKey, number>>;
  weight: Partial<Record<GradeMetricKey, number>>;
  levels: GradeLevel[];
}

export interface XpCard {
  coach: string;
  name: string;
  total: number;
  level: number;
  levelFrom: number;
  levelTo: number;
  monthXp: number;
  weekXp: number;
  recent: XpRecent | null;
  yesterday: { day: string | null; xp: number; worked: boolean; items: XpItem[] };
  days: { day: string; xp: number }[];
  kinds: { kind: string; xp: number; n: number }[];
  /** 이번 달 확정 등급(없으면 잽) */
  grade: XpGrade;
  /** 다음 달 등급 미리보기(어제까지 12주 · 날마다 다시) */
  gradeLive: XpGrade | null;
}

export interface CoachXpData {
  on: boolean;
  role: "coach" | "admin" | "none";
  branch: string | null;
  today: string | null;
  preview: boolean;
  openDate: string | null;
  startDate: string | null;
  /** 어제 몫 계산이 끝났나(06:44 전이면 false) */
  built: boolean;
  me: XpCard | null;
  team: XpCard[] | null;
  rules: Record<string, number>;
  gradeRules: GradeRules;
  lastRun: { ranAt: string | null; day: string | null; error: boolean } | null;
}

/** 서버가 등급 표를 안 주면 — 20261217144153_coach_xp_grade.sql 처음 값 */
export const GRADE_LEVELS_DEFAULT: GradeLevel[] = [
  { key: "jab", name: "잽", mult: 1, min: 0 },
  { key: "onetwo", name: "원투", mult: 1.1, min: 1.03 },
  { key: "combo", name: "콤비네이션", mult: 1.2, min: 1.07 },
  { key: "counter", name: "카운터", mult: 1.3, min: 1.12 },
  { key: "champion", name: "챔피언", mult: 1.5, min: 1.18 },
];

export const GRADE_RULES_DEFAULT: GradeRules = {
  start: null,
  weeks: 12,
  minMembers: 60,
  settleVisits: 8,
  base: {},
  weight: {},
  levels: GRADE_LEVELS_DEFAULT,
};

export const GRADE_JAB: XpGrade = {
  key: "jab",
  name: "잽",
  mult: 1,
  measuring: false,
  members: null,
  score: null,
  applies: false,
  month: null,
  asof: null,
  weeks: null,
  next: null,
  metrics: [],
};

export const XP_OFF: CoachXpData = {
  on: false,
  role: "none",
  branch: null,
  today: null,
  preview: false,
  openDate: null,
  startDate: null,
  built: false,
  me: null,
  team: null,
  rules: {},
  gradeRules: GRADE_RULES_DEFAULT,
  lastRun: null,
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

function readItem(v: unknown): XpItem | null {
  const o = obj(v);
  const kind = str(o.kind);
  if (!kind) return null;
  return { kind, xp: num(o.xp), member: str(o.member), name: str(o.name), info: obj(o.info) };
}

function readRecent(v: unknown): XpRecent | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = obj(v);
  return { from: str(o.from), worked: num(o.worked), hours: num(o.hours), visitors: num(o.visitors), xp: num(o.xp) };
}

function readGrade(v: unknown): XpGrade | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const g = obj(v);
  const m = obj(g.metrics);
  const metrics: GradeMetric[] = [];
  for (const key of GRADE_METRIC_KEYS) {
    const x = m[key];
    if (!x || typeof x !== "object" || Array.isArray(x)) continue;
    const o = obj(x);
    metrics.push({
      key,
      raw: numOrNull(o.raw),
      rate: numOrNull(o.rate),
      n: key === "attend" ? num(o.visitors) : num(o.n),
      usual: key === "attend" ? numOrNull(o.usual) : null,
      base: num(o.base, key === "attend" ? 1 : 0),
      weight: num(o.weight),
      active: o.active !== false,
      closed: key === "trial" ? numOrNull(o.closed) : null,
      min: key === "trial" ? numOrNull(o.min) : null,
      joined: key === "trial" ? numOrNull(o.joined) : null,
    });
  }
  const nx = obj(g.next);
  const nxName = str(nx.name);
  const nxMin = numOrNull(nx.min);
  return {
    key: str(g.key) ?? "jab",
    name: str(g.name) ?? "잽",
    mult: num(g.mult, 1),
    measuring: g.measuring === true,
    members: numOrNull(g.members),
    score: numOrNull(g.score),
    applies: g.applies === true,
    month: str(g.month),
    asof: str(g.asof),
    weeks: numOrNull(m.weeks),
    next: nxName && nxMin !== null ? { name: nxName, min: nxMin, mult: num(nx.mult, 1) } : null,
    metrics,
  };
}

function readGradeRules(v: unknown): GradeRules {
  const o = obj(v);
  const pick = (x: unknown): Partial<Record<GradeMetricKey, number>> => {
    const xo = obj(x);
    const r: Partial<Record<GradeMetricKey, number>> = {};
    for (const k of GRADE_METRIC_KEYS) {
      const n = numOrNull(xo[k]);
      if (n !== null) r[k] = n;
    }
    return r;
  };
  const levels = arr(o.levels)
    .map((l): GradeLevel | null => {
      const x = obj(l);
      const key = str(x.key);
      const name = str(x.name);
      return key && name ? { key, name, mult: num(x.mult, 1), min: num(x.min) } : null;
    })
    .filter((l): l is GradeLevel => !!l)
    .sort((a, b) => a.min - b.min);
  return {
    start: str(o.start),
    weeks: num(o.weeks, GRADE_RULES_DEFAULT.weeks),
    minMembers: num(o.min_members, GRADE_RULES_DEFAULT.minMembers),
    settleVisits: num(o.settle_visits, GRADE_RULES_DEFAULT.settleVisits),
    base: pick(o.base),
    weight: pick(o.weight),
    levels: levels.length > 0 ? levels : GRADE_LEVELS_DEFAULT,
  };
}

function readCard(v: unknown): XpCard | null {
  const o = obj(v);
  const coach = str(o.coach);
  if (!coach) return null;
  const level = Math.max(1, Math.round(num(o.level, 1)));
  const y = obj(o.yesterday);
  return {
    coach,
    name: str(o.name) ?? "코치",
    total: num(o.total),
    level,
    levelFrom: num(o.level_from),
    levelTo: num(o.level_to),
    monthXp: num(o.month_xp),
    weekXp: num(o.week_xp),
    recent: readRecent(o.recent),
    yesterday: {
      day: str(y.day),
      xp: num(y.xp),
      worked: y.worked === true,
      items: arr(y.items)
        .map(readItem)
        .filter((i): i is XpItem => !!i),
    },
    days: arr(o.days)
      .map((d) => {
        const x = obj(d);
        const day = str(x.day);
        return day ? { day, xp: num(x.xp) } : null;
      })
      .filter((d): d is { day: string; xp: number } => !!d),
    kinds: arr(o.kinds)
      .map((d) => {
        const x = obj(d);
        const kind = str(x.kind);
        return kind ? { kind, xp: num(x.xp), n: num(x.n) } : null;
      })
      .filter((d): d is { kind: string; xp: number; n: number } => !!d),
    grade: readGrade(o.grade) ?? GRADE_JAB,
    gradeLive: readGrade(o.grade_live),
  };
}

export function normalizeCoachXp(raw: unknown): CoachXpData {
  const o = obj(raw);
  if (o.on !== true) return XP_OFF;
  const rules: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj(o.rules))) {
    const n = numOrNull(v);
    if (n !== null) rules[k] = n;
  }
  const run = obj(o.last_run);
  return {
    on: true,
    role: o.role === "admin" ? "admin" : "coach",
    branch: str(o.branch),
    today: str(o.today),
    preview: o.preview === true,
    openDate: str(o.open_date),
    startDate: str(o.start_date),
    built: o.built === true,
    me: readCard(o.me),
    team: Array.isArray(o.team)
      ? o.team.map(readCard).filter((c): c is XpCard => !!c)
      : null,
    rules,
    gradeRules: readGradeRules(o.grade_rules),
    lastRun: o.last_run && typeof o.last_run === "object" ? { ranAt: str(run.ran_at), day: str(run.day), error: run.error === true } : null,
  };
}

export const fmtXp = (n: number): string => Math.round(n).toLocaleString("ko-KR");

/** 이번 레벨 막대 — 0~100 */
export function levelPct(c: Pick<XpCard, "total" | "levelFrom" | "levelTo">): number {
  const span = c.levelTo - c.levelFrom;
  if (span <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round(((c.total - c.levelFrom) / span) * 100)));
}

/** 근무 시간 글 — 61 → "61시간" · 4.5 → "4.5시간" */
export function fmtHours(h: number): string {
  const r = Math.round(h * 10) / 10;
  return `${r.toLocaleString("ko-KR")}시간`;
}

/** 1시간에 받은 경험치(최근 4주) — 근무 1시간 미만이면 null */
export function xpPerHour(r: Pick<XpRecent, "hours" | "xp"> | null): number | null {
  if (!r || r.hours < 1) return null;
  return Math.round(r.xp / r.hours);
}

/** 근무 시간 · 시간당을 본 기간 — 4주가 다 찼으면 「최근 4주」, 아니면 「12/1부터」 */
export function xpRecentLabel(from: string | null, today: string | null): string {
  if (!from || !today) return "최근 4주";
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
  if (!Number.isFinite(days) || days >= 28) return "최근 4주";
  const [, m, d] = from.split("-");
  return `${Number(m)}/${Number(d)}부터`;
}

/** 다음 레벨까지 남은 경험치 */
export const toNextLevel = (c: Pick<XpCard, "total" | "levelTo">): number => Math.max(0, c.levelTo - c.total);

/** 이번 달 종류별 칸에 쓰는 짧은 이름 */
export const XP_KIND_SHORT: Record<string, string> = {
  attend: "출석",
  first: "첫 방문",
  first_back: "첫 방문 뒤 다시",
  comeback: "쉬다 다시",
  starter: "정착",
  stay3: "3개월",
  stay6: "6개월",
  stay12: "1년",
  renew: "재등록",
  renew_first: "첫 재등록",
  mission: "미션",
  mission_back: "미션 뒤 다시",
  manual: "매뉴얼",
  week_up: "주간 상승",
  week_best: "주간 최고",
  trial_join: "체험 · 상담 뒤 등록",
  goal: "목표",
  goal_streak: "석 달 연속",
  team_goal: "팀 목표",
};

/** 목표 종류 짧은 이름(lib/coachGoal.ts 와 같은 글 · 경험치 줄에도 씀) */
export const GOAL_KIND_SHORT: Record<string, string> = {
  renew: "재등록",
  starter: "신규 정착",
  trial: "체험 · 상담 뒤 등록",
  attend: "출석",
  manual: "매뉴얼",
};

export const xpKindShort = (kind: string): string => XP_KIND_SHORT[kind] ?? kind;

const who = (i: XpItem): string => `${i.name ?? "회원"}님`;

/** 같은 시간 코치님 여럿이 나눈 줄 — 「 · 코치님 2명이 나눔」 */
const splitTail = (i: XpItem): string => {
  const n = numOrNull(i.info.split);
  return n !== null && n > 1 ? ` · 코치님 ${n}명이 나눔` : "";
};

/** 내 시간 몫만큼 받은 줄 — 「 · 내 몫 40%」(다 받았으면 붙이지 않음) */
const shareTail = (i: XpItem): string => {
  const sh = numOrNull(i.info.share);
  if (sh === null || sh >= 0.995) return "";
  return ` · 내 몫 ${Math.max(1, Math.round(sh * 100))}%`;
};

/** 어제 받은 경험치 한 줄 */
export function xpItemLine(i: XpItem): string {
  const v = numOrNull(i.info.visitors);
  const usual = numOrNull(i.info.usual);
  switch (i.kind) {
    case "attend": {
      if (v === null) return "내 시간 출석";
      const h = numOrNull(i.info.hours);
      const head = usual === null ? `내 시간에 ${v}명 왔어요` : `내 시간에 ${v}명 왔어요 · 평소 ${Math.round(usual)}명`;
      return h !== null && h > 0 ? `${head} · ${fmtHours(h)}` : head;
    }
    case "first":
      return `${who(i)} 첫 방문${splitTail(i)}`;
    case "first_back":
      return `${who(i)} 첫 방문 뒤 다시 왔어요${splitTail(i)}`;
    case "comeback": {
      const gap = numOrNull(i.info.gap);
      return (gap === null ? `${who(i)} 쉬다가 다시 왔어요` : `${who(i)} ${gap}일 만에 다시 왔어요`) + splitTail(i);
    }
    case "starter":
      return `${who(i)} 첫 4주 8번 정착${shareTail(i)}`;
    case "stay3":
      return `${who(i)} 3개월 계속 다녀요${shareTail(i)}`;
    case "stay6":
      return `${who(i)} 6개월 계속 다녀요${shareTail(i)}`;
    case "stay12":
      return `${who(i)} 1년 계속 다녀요${shareTail(i)}`;
    case "renew":
      return `${who(i)} 재등록${shareTail(i)}`;
    case "renew_first":
      return `${who(i)} 첫 재등록${shareTail(i)}`;
    case "mission":
      return `${who(i)} 오늘 미션 완료`;
    case "mission_back":
      return `${who(i)} 미션 뒤 다시 왔어요`;
    case "manual":
      return "매뉴얼 1장 서명";
    case "trial_join":
      return `${who(i)} 체험 · 상담 뒤 등록${splitTail(i)}`;
    case "goal": {
      const k = typeof i.info.goal === "string" ? i.info.goal : "";
      const t = numOrNull(i.info.target);
      const val = numOrNull(i.info.value);
      const m = monthLabel(typeof i.info.month === "string" ? i.info.month : null);
      const head = `${m ? `${m} ` : ""}목표 이룸 · ${GOAL_KIND_SHORT[k] ?? "목표"}`;
      if (t === null || val === null) return head;
      return k === "attend"
        ? `${head} 평소 대비 ${oneDec(val)}% · 목표 ${oneDec(t)}%`
        : `${head} ${oneDec(val)}/${oneDec(t)}${k === "manual" ? "장" : "명"}`;
    }
    case "goal_streak": {
      const n = numOrNull(i.info.months);
      return `목표를 ${n ?? 3}달 이어서 모두 이뤘어요`;
    }
    case "team_goal": {
      const t = numOrNull(i.info.target);
      const val = numOrNull(i.info.value);
      return t !== null && val !== null ? `팀 목표 이룸 · 지점 재등록 ${val}/${t}명` : "팀 목표 이룸";
    }
    case "week_up":
    case "week_best": {
      const avg = numOrNull(i.info.avg);
      const head =
        v !== null && usual !== null
          ? `지난주 내 시간 ${v}명 · 평소 ${Math.round(usual)}명`
          : avg !== null
            ? `지난주 내 시간 하루 평균 ${avg}명`
            : "지난주 내 시간 출석";
      return i.kind === "week_best" ? `${head} · 8주 중 최고` : `${head} · 평소보다 많아요`;
    }
    default:
      return xpKindShort(i.kind);
  }
}

/** 받는 법 — 서버 설정 값(rules)으로, 없으면 처음 값 */
export function xpRuleLines(rules: Record<string, number>): { label: string; xp: string }[] {
  const r = (k: string, d: number) => rules[k] ?? d;
  return [
    { label: "내 시간 출석 1시간마다(평소만큼 오면 · 많을수록 더)", xp: `+${r("attend_hour", 25)} ~ ${r("attend_hour_max", 75)}` },
    { label: "처음 온 회원 · 7일 안에 다시 오면", xp: `+${r("first", 20)} · +${r("first_back", 40)}` },
    { label: "2주 넘게 쉬던 회원이 내 시간에", xp: `+${r("comeback", 30)}` },
    { label: "첫 4주 8번 정착", xp: `+${r("starter", 100)}` },
    { label: "계속 다님 3개월 · 6개월 · 1년", xp: `+${r("stay3", 50)} · ${r("stay6", 100)} · ${r("stay12", 150)}` },
    { label: "재등록 · 첫 재등록", xp: `+${r("renew", 150)} · ${r("renew_first", 200)}` },
    { label: "오늘 미션 완료 · 7일 안에 그 회원이 오면", xp: `+${r("mission", 10)} · +${r("mission_back", 20)}` },
    { label: "매뉴얼 1장 서명", xp: `+${r("manual", 20)}` },
    { label: "지난주 내 시간 회원이 평소보다 많음 · 8주 중 최고", xp: `+${r("week_up", 100)} · ${r("week_best", 200)}` },
    // 목표 · 체험 · 상담 기록(20261217172924) — 서버 설정에 점수가 있을 때만
    ...(rules.trial_join !== undefined
      ? [{ label: "체험 · 상담 뒤 14일 안에 등록(적은 코치님끼리 나눔)", xp: `+${r("trial_join", 150)}` }]
      : []),
    ...(rules.goal !== undefined
      ? [{ label: "이번 달 목표 하나 이룰 때마다 · 석 달 이어서 모두 이루면", xp: `+${r("goal", 100)} · +${r("goal_streak", 200)}` }]
      : []),
    ...(rules.team_goal !== undefined ? [{ label: "팀 목표(지점 재등록) 이루면 그달 근무한 코치님 모두", xp: `+${r("team_goal", 200)}` }] : []),
  ];
}

export const XP_NOTE =
  "평소 = 같은 요일 · 같은 시간 지난 4주 평균 · 같은 시간 코치님끼리는 나눠 받아요 · 정착 · 계속 다님 · 재등록은 그 회원이 최근 4주 내 시간에 온 만큼 · 레벨은 내려가지 않아요";

// ── 등급(실력) ─────────────────────────────────────────────

/** 등급 배수 — 1.1 → "×1.1" · 1 → "×1.0" */
export const fmtMult = (m: number): string => `×${(Math.round(m * 10) / 10).toFixed(1)}`;

/** 실력 점수(지점 기준 100) — 1.066 → "106.6" · 1.03 → "103" */
export function fmtGradeScore(s: number): string {
  const v = Math.round(s * 1000) / 10;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

/** "2027-01-01" → "1월" */
export function monthLabel(m: string | null): string {
  const mm = m ? Number(m.slice(5, 7)) : NaN;
  return Number.isFinite(mm) && mm >= 1 && mm <= 12 ? `${mm}월` : "";
}

/** "2027-01-01" → "1/1" */
const mdShort = (d: string): string => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

const dayGap = (a: string, b: string): number =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** 목록에 보일 등급 — 경험치에 곱하는 중이면 이번 달 확정, 아니면(1/1 전) 다음 달 미리보기 */
export function gradeShown(card: Pick<XpCard, "grade" | "gradeLive">): XpGrade {
  return card.grade.applies || !card.gradeLive ? card.grade : card.gradeLive;
}

/** 등급 칸 — 「원투 ×1.1」 · 「잽」 · 「측정 중」 */
export function gradeChip(g: XpGrade): string {
  if (g.measuring) return "측정 중";
  return g.mult > 1.001 ? `${g.name} ${fmtMult(g.mult)}` : g.name;
}

/** 지금 경험치에 곱하는 등급 한 줄 */
export function gradeNowLine(card: Pick<XpCard, "grade">, rules: GradeRules): string {
  const g = card.grade;
  if (g.applies) {
    const m = monthLabel(g.month) || "이번 달";
    return g.measuring ? `${m} 등급 측정 중 · 이번 달 경험치 ${fmtMult(1)}` : `${m} 등급 ${g.name} · 이번 달 경험치 ${fmtMult(g.mult)}`;
  }
  return rules.start ? `${mdShort(rules.start)}부터 등급 배수를 경험치에 곱해요` : "등급 배수는 아직 경험치에 곱하지 않아요";
}

/** 지금 숫자로 본 다음 달 등급 한 줄 — 이번 달 확정 뒤 1주가 지나면 그때보다 몇 점인지도 */
export function gradeLiveLine(card: Pick<XpCard, "grade" | "gradeLive">, rules: GradeRules): string | null {
  const l = card.gradeLive;
  if (!l) return null;
  const m = monthLabel(l.month);
  if (l.measuring) return `지금 숫자로는 ${m} 측정 중 · 내 시간 회원 ${fmtXp(l.members ?? 0)}명 · ${fmtXp(rules.minMembers)}명부터 등급`;
  const head = `지금 숫자로는 ${m} ${l.name}`;
  const g = card.grade;
  if (!g.applies || g.measuring || g.score === null || l.score === null || !g.asof || !l.asof || dayGap(g.asof, l.asof) < 7) return head;
  const d = Math.round((l.score - g.score) * 1000) / 10;
  if (d === 0) return `${head} · ${mdShort(g.asof)} 숫자와 같아요`;
  return `${head} · ${mdShort(g.asof)} 숫자보다 ${d > 0 ? "+" : ""}${fmtGradeScore(d / 100)}점`;
}

/** 다음 등급까지 — 「콤비네이션(×1.2)까지 0.4점」 · withMult false 면 「콤비네이션까지 0.4점」 */
export function gradeNextLine(g: XpGrade, withMult = true): string | null {
  if (g.measuring || g.score === null) return null;
  if (!g.next) return "가장 높은 등급이에요";
  const gap = Math.max(0, g.next.min - g.score);
  return `${g.next.name}${withMult ? `(${fmtMult(g.next.mult)})` : ""}까지 ${fmtGradeScore(gap)}점`;
}

export const GRADE_METRIC_SHORT: Record<GradeMetricKey, string> = {
  attend: "출석",
  renew: "재등록",
  settle: "정착",
  first_back: "첫 방문 뒤 다시",
  trial: "체험 · 상담 뒤 등록",
};

const pct = (x: number): string => `${Math.round(x * 100)}%`;
const oneDec = (x: number): string => (Math.round(x * 10) / 10).toLocaleString("ko-KR");

/** 비율 한 줄 — 이름 · 내 값 · 지점 기준과 센 수 */
export function gradeMetricRow(m: GradeMetric, rules: GradeRules): { label: string; value: string; sub: string } {
  if (m.key === "attend") {
    return {
      label: "출석 · 평소 대비",
      value: m.raw === null ? "-" : pct(m.raw),
      sub: m.usual === null || m.usual <= 0 ? "아직 없음 · 평소만큼으로 봐요" : `${fmtXp(m.n)}명 · 평소 ${fmtXp(m.usual)}명`,
    };
  }
  if (m.key === "trial") {
    const label = "체험 · 상담 뒤 14일 안에 등록";
    if (m.active === false) {
      const mine = m.raw === null || m.n <= 0 ? "" : ` · 내 기록 ${fmtXp(m.n)}명 중 ${fmtXp(m.joined ?? 0)}명`;
      return { label, value: m.raw === null ? "-" : pct(m.raw), sub: `지점 기록 ${fmtXp(m.closed ?? 0)}/${fmtXp(m.min ?? 20)}건 · 모이면 점수에 넣어요${mine}` };
    }
    if (m.raw === null || m.n <= 0) return { label, value: "-", sub: `아직 없음 · 지점 ${pct(m.base)}로 봐요` };
    return { label, value: pct(m.raw), sub: `지점 ${pct(m.base)} · 내 기록 ${fmtXp(m.n)}명 중 ${fmtXp(m.joined ?? 0)}명` };
  }
  const label =
    m.key === "settle" ? `정착 · 첫 4주 ${rules.settleVisits}번` : m.key === "first_back" ? "첫 방문 뒤 14일 안에 다시" : "재등록";
  if (m.raw === null || m.n <= 0) return { label, value: "-", sub: `아직 없음 · 지점 ${pct(m.base)}로 봐요` };
  return { label, value: pct(m.raw), sub: `지점 ${pct(m.base)} · 내 몫 ${oneDec(m.n)}명` };
}

/** 등급 표 — 받는 법 칸 */
export function gradeRuleLines(rules: GradeRules): { label: string; xp: string }[] {
  return rules.levels.map((l) => ({
    label: l.min > 0 ? `${l.name} · 실력 점수 ${fmtGradeScore(l.min)}부터` : `${l.name} · 처음`,
    xp: fmtMult(l.mult),
  }));
}

/** 등급 정하는 법 한 단락 */
export function gradeNote(rules: GradeRules): string {
  const parts = GRADE_METRIC_KEYS.filter((k) => k !== "trial" && (rules.weight[k] ?? 0) > 0).map(
    (k) => `${GRADE_METRIC_SHORT[k]} ${Math.round((rules.weight[k] ?? 0) * 100)}%`,
  );
  const head = parts.length > 0 ? `실력 점수 = 최근 ${rules.weeks}주 ${parts.join(" · ")}` : `실력 점수 = 최근 ${rules.weeks}주 비율 4가지`;
  const tw = rules.weight.trial ?? 0;
  const trial = tw > 0 ? ` · 체험 · 상담 뒤 등록은 지점 기록이 모이면 ${Math.round(tw * 100)}% 더해요(그 전에는 점수에 안 넣어요)` : "";
  return `${head}${trial} · 지점 기준 100 · 근무 시간과 상관없이 비율로 봐요 · 같은 시간 코치님끼리는 나눠 세요 · 숫자가 적으면 지점 기준 쪽으로 봐요 · 내 시간 회원이 ${rules.weeks}주에 ${fmtXp(rules.minMembers)}명이 되면 등급을 정해요(그 전에는 측정 중) · 다음 달 등급은 날마다 미리 보고, 1일에 정해 그달 경험치에 곱해요 · 레벨은 내려가지 않고 등급은 달마다 다시 정해요`;
}

/** 코치님 카드 접힌 줄 — 다음 달 미리보기로 다음 등급까지 */
export function gradeTeaser(card: Pick<XpCard, "gradeLive">): string | null {
  const l = card.gradeLive;
  if (!l || l.measuring || l.score === null) return null;
  const next = gradeNextLine(l, false);
  if (!next) return null;
  const m = monthLabel(l.month);
  return `${m} 등급 미리보기 ${l.name} · ${next}`;
}

export const COACH_XP_DEMO: CoachXpData = normalizeCoachXp({
  on: true,
  role: "coach",
  branch: "153복싱짐 선릉역점",
  today: "2027-01-05",
  preview: false,
  open_date: "2027-01-01",
  start_date: "2026-12-01",
  built: true,
  rules: {},
  me: {
    coach: "demo-coach",
    name: "코치",
    total: 3967,
    level: 6,
    level_from: 3000,
    level_to: 4200,
    month_xp: 512,
    week_xp: 1250,
    recent: { from: "2026-12-08", worked: 18, hours: 72, visitors: 310, xp: 3600 },
    yesterday: {
      day: "2027-01-04",
      xp: 269,
      worked: true,
      items: [
        { kind: "attend", xp: 109, info: { visitors: 21, usual: 19, hours: 4 } },
        { kind: "renew_first", xp: 120, member: "demo-1", name: "김○○", info: { share: 0.6 } },
        { kind: "comeback", xp: 30, member: "demo-2", name: "박○○", info: { gap: 16 } },
        { kind: "first", xp: 10, member: "demo-3", name: "이○○", info: { split: 2 } },
      ],
    },
    days: Array.from({ length: 14 }, (_, i) => ({
      day: new Date(Date.UTC(2026, 11, 22 + i)).toISOString().slice(0, 10),
      xp: [0, 120, 95, 0, 160, 210, 0, 0, 105, 130, 0, 180, 140, 269][i],
    })),
    kinds: [
      { kind: "attend", xp: 214, n: 2 },
      { kind: "renew_first", xp: 120, n: 1 },
      { kind: "comeback", xp: 60, n: 2 },
      { kind: "first", xp: 30, n: 2 },
    ],
    grade: {
      key: "onetwo",
      name: "원투",
      mult: 1.1,
      measuring: false,
      members: 126,
      score: 1.052,
      applies: true,
      month: "2027-01-01",
      asof: "2027-01-01",
      next: { name: "콤비네이션", min: 1.07, mult: 1.2 },
      metrics: {
        weeks: 12,
        attend: { raw: 1.03, rate: 1.02, visitors: 790, usual: 767, base: 1, weight: 0.4 },
        renew: { raw: 0.58, rate: 0.5, n: 4.8, base: 0.45, weight: 0.3 },
        settle: { raw: 0.55, rate: 0.51, n: 7.2, base: 0.48, weight: 0.2 },
        first_back: { raw: 0.85, rate: 0.85, n: 12.6, base: 0.84, weight: 0.1 },
      },
    },
    grade_live: {
      key: "onetwo",
      name: "원투",
      mult: 1.1,
      measuring: false,
      members: 131,
      score: 1.061,
      applies: false,
      month: "2027-02-01",
      asof: "2027-01-05",
      next: { name: "콤비네이션", min: 1.07, mult: 1.2 },
      metrics: {
        weeks: 12,
        attend: { raw: 1.06, rate: 1.05, visitors: 812, usual: 766, base: 1, weight: 0.4 },
        renew: { raw: 0.62, rate: 0.52, n: 5.2, base: 0.45, weight: 0.3 },
        settle: { raw: 0.55, rate: 0.51, n: 7.4, base: 0.48, weight: 0.2 },
        first_back: { raw: 0.86, rate: 0.85, n: 12.1, base: 0.84, weight: 0.1 },
      },
    },
  },
  team: null,
  grade_rules: {
    start: "2027-01-01",
    weeks: 12,
    min_members: 60,
    settle_visits: 8,
    base: { attend: 1, renew: 0.45, settle: 0.48, first_back: 0.84 },
    weight: { attend: 0.4, renew: 0.3, settle: 0.2, first_back: 0.1 },
    levels: [
      { key: "jab", name: "잽", mult: 1, min: 0 },
      { key: "onetwo", name: "원투", mult: 1.1, min: 1.03 },
      { key: "combo", name: "콤비네이션", mult: 1.2, min: 1.07 },
      { key: "counter", name: "카운터", mult: 1.3, min: 1.12 },
      { key: "champion", name: "챔피언", mult: 1.5, min: 1.18 },
    ],
  },
});

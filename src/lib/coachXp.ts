/**
 * 🥊 코치 경험치 · 레벨 — 글 · 정리 (DB 20261217101835_coach_xp.sql · 20261217102829_coach_xp_tune.sql · 문서 94)
 *   2026-12-17 대표님 「코치님들의 레벨업과 등급」 · 설계 https://claude.ai/artifact/NmpAt8yRCScJoEyuj6atDa
 *   경험치는 매일 06:44 서버가 어제 것을 센다(내 시간 출석 · 첫 방문 · 쉬다 다시 옴 · 정착 · 계속 다님 · 재등록 · 미션 · 매뉴얼 · 주간).
 *   레벨 · 다음 레벨 칸은 서버가 준다(level_step — 레벨 n → n+1 에 200 × n). 화면은 계산하지 않고 보여 주기만.
 *   대표님(본사)은 코치님 모두 · 코치님은 2027-01-01부터 나만. 화면 = components/leader/CoachXpBlock.tsx · 데이터 = services/coachXpService.ts
 */

export interface XpItem {
  kind: string;
  xp: number;
  member: string | null;
  name: string | null;
  info: Record<string, unknown>;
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
  yesterday: { day: string | null; xp: number; worked: boolean; items: XpItem[] };
  days: { day: string; xp: number }[];
  kinds: { kind: string; xp: number; n: number }[];
  grade: { key: string; name: string; mult: number };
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
  lastRun: { ranAt: string | null; day: string | null; error: boolean } | null;
}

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

function readCard(v: unknown): XpCard | null {
  const o = obj(v);
  const coach = str(o.coach);
  if (!coach) return null;
  const level = Math.max(1, Math.round(num(o.level, 1)));
  const y = obj(o.yesterday);
  const g = obj(o.grade);
  return {
    coach,
    name: str(o.name) ?? "코치",
    total: num(o.total),
    level,
    levelFrom: num(o.level_from),
    levelTo: num(o.level_to),
    monthXp: num(o.month_xp),
    weekXp: num(o.week_xp),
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
    grade: { key: str(g.key) ?? "jab", name: str(g.name) ?? "잽", mult: num(g.mult, 1) },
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
};

export const xpKindShort = (kind: string): string => XP_KIND_SHORT[kind] ?? kind;

const who = (i: XpItem): string => `${i.name ?? "회원"}님`;

/** 어제 받은 경험치 한 줄 */
export function xpItemLine(i: XpItem): string {
  const v = numOrNull(i.info.visitors);
  const usual = numOrNull(i.info.usual);
  switch (i.kind) {
    case "attend":
      return v === null ? "내 시간 출석" : usual === null ? `내 시간에 ${v}명 왔어요` : `내 시간에 ${v}명 왔어요 · 평소 ${Math.round(usual)}명`;
    case "first":
      return `${who(i)} 첫 방문`;
    case "first_back":
      return `${who(i)} 첫 방문 뒤 다시 왔어요`;
    case "comeback": {
      const gap = numOrNull(i.info.gap);
      return gap === null ? `${who(i)} 쉬다가 다시 왔어요` : `${who(i)} ${gap}일 만에 다시 왔어요`;
    }
    case "starter":
      return `${who(i)} 첫 4주 8번 정착`;
    case "stay3":
      return `${who(i)} 3개월 계속 다녀요`;
    case "stay6":
      return `${who(i)} 6개월 계속 다녀요`;
    case "stay12":
      return `${who(i)} 1년 계속 다녀요`;
    case "renew":
      return `${who(i)} 재등록`;
    case "renew_first":
      return `${who(i)} 첫 재등록`;
    case "mission":
      return `${who(i)} 오늘 미션 완료`;
    case "mission_back":
      return `${who(i)} 미션 뒤 다시 왔어요`;
    case "manual":
      return "매뉴얼 1장 서명";
    case "week_up":
    case "week_best": {
      const avg = numOrNull(i.info.avg);
      const head = avg === null ? "지난주 내 시간 출석" : `지난주 내 시간 하루 평균 ${avg}명`;
      return i.kind === "week_best" ? `${head} · 8주 중 최고` : `${head} · 4주 평균보다 많아요`;
    }
    default:
      return xpKindShort(i.kind);
  }
}

/** 받는 법 — 서버 설정 값(rules)으로, 없으면 처음 값 */
export function xpRuleLines(rules: Record<string, number>): { label: string; xp: string }[] {
  const r = (k: string, d: number) => rules[k] ?? d;
  return [
    { label: "내 시간 출석(평소만큼 오면 · 많을수록 더)", xp: `+${r("attend", 100)} ~ ${r("attend_max", 300)}` },
    { label: "처음 온 회원 · 7일 안에 다시 오면", xp: `+${r("first", 20)} · +${r("first_back", 40)}` },
    { label: "2주 넘게 쉬던 회원이 내 시간에", xp: `+${r("comeback", 30)}` },
    { label: "첫 4주 8번 정착", xp: `+${r("starter", 100)}` },
    { label: "계속 다님 3개월 · 6개월 · 1년", xp: `+${r("stay3", 50)} · ${r("stay6", 100)} · ${r("stay12", 150)}` },
    { label: "재등록 · 첫 재등록", xp: `+${r("renew", 150)} · ${r("renew_first", 200)}` },
    { label: "오늘 미션 완료 · 7일 안에 그 회원이 오면", xp: `+${r("mission", 10)} · +${r("mission_back", 20)}` },
    { label: "매뉴얼 1장 서명", xp: `+${r("manual", 20)}` },
    { label: "지난주 하루 평균이 4주 평균보다 많음 · 8주 최고", xp: `+${r("week_up", 100)} · ${r("week_best", 200)}` },
  ];
}

export const XP_NOTE =
  "정착 · 계속 다님 · 재등록은 그 회원이 가장 많이 온 시간의 코치님이 받아요 · 레벨은 내려가지 않아요 · 등급은 1월부터";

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
    yesterday: {
      day: "2027-01-04",
      xp: 279,
      worked: true,
      items: [
        { kind: "attend", xp: 109, info: { visitors: 21, usual: 19 } },
        { kind: "renew_first", xp: 200, member: "demo-1", name: "김○○", info: {} },
        { kind: "comeback", xp: 30, member: "demo-2", name: "박○○", info: { gap: 16 } },
        { kind: "first", xp: 20, member: "demo-3", name: "이○○", info: {} },
      ],
    },
    days: Array.from({ length: 14 }, (_, i) => ({ day: `2026-12-${String(22 + i).padStart(2, "0")}`, xp: [0, 120, 95, 0, 160, 210, 0, 0, 105, 130, 0, 180, 140, 279][i] })),
    kinds: [
      { kind: "attend", xp: 214, n: 2 },
      { kind: "renew_first", xp: 200, n: 1 },
      { kind: "comeback", xp: 60, n: 2 },
      { kind: "first", xp: 40, n: 2 },
    ],
    grade: { key: "jab", name: "잽", mult: 1 },
  },
  team: null,
});

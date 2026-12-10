/**
 * 🥊 153 대표선수단 2차 1단계 — 성장 여정 · 코치님 기술 계산 한 곳 (2026-12-10 16:36 대표님 「1단계진행하자」 · 문서 86)
 *   서버 team153_journey_me · team153_techs 읽기 · 목표 다듬기(서버 _team153_clean 과 같은 규칙) · 진행 · 예시 자료(?demo=… — 서버를 부르지 않음).
 *   글은 data/team153Growth.ts 한 곳.
 */
import { GOAL_LEN, GOAL_MAX } from "@/data/team153Growth";
import { team153ErrorText } from "@/lib/team153";

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
const int15 = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
};

// ── 성장 여정 ─────────────────────────────────────────────────

export interface Team153Baseline {
  /** 자신감 1~5 */
  conf: number;
  /** 걱정 1~5 */
  worry: number;
  /** 처음 적은 때 */
  at: string | null;
  updated: string | null;
}

export interface Team153Journey {
  on: boolean;
  /** 대회 신청을 한 회원만 쓴다 */
  canEdit: boolean;
  /** 대회 날 전(출발선을 고칠 수 있음) */
  open: boolean;
  goals: string[];
  baseline: Team153Baseline | null;
}

export const TEAM153_JOURNEY_OFF: Team153Journey = { on: false, canEdit: false, open: false, goals: [], baseline: null };

export function normalizeTeam153Journey(raw: unknown): Team153Journey {
  const o = obj(raw);
  if (o.ok !== true || o.on !== true) return TEAM153_JOURNEY_OFF;
  const goals = (Array.isArray(o.goals) ? o.goals : []).map(str).filter((g): g is string => !!g).slice(0, GOAL_MAX);
  const b = obj(o.baseline);
  const conf = int15(b.conf);
  const worry = int15(b.worry);
  return {
    on: true,
    canEdit: o.can_edit === true,
    open: o.open !== false,
    goals,
    baseline: conf && worry ? { conf, worry, at: str(b.at), updated: str(b.updated) } : null,
  };
}

/** 목표 한 줄 다듬기 — 보이지 않는 글자 · 앞뒤 빈칸 빼고 30자(서버와 같은 규칙) */
export function cleanGoal(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, GOAL_LEN);
}

/** 보낼 목표 — 다듬고 · 빈칸 빼고 · 같은 목표 한 번 · 세 개까지 */
export function goalsToSave(list: readonly string[]): string[] {
  const out: string[] = [];
  for (const g of list.map(cleanGoal)) {
    if (g && !out.includes(g)) out.push(g);
  }
  return out.slice(0, GOAL_MAX);
}

/** 출발선 두 칸(목표 셋 · 마음 체크) 중 몇 칸 했나 */
export function journeyProgress(j: Pick<Team153Journey, "goals" | "baseline">): { done: number; total: number } {
  return { done: (j.goals.length > 0 ? 1 : 0) + (j.baseline ? 1 : 0), total: 2 };
}

// ── 코치님 기술 ───────────────────────────────────────────────

export type TechStatus = "draft" | "live" | "hidden";

export const TECH_STATUS_LABEL: Readonly<Record<TechStatus, string>> = {
  draft: "확인 대기",
  live: "올라감",
  hidden: "숨김",
};

export interface Team153Tech {
  id: string;
  title: string;
  why: string;
  drill: string;
  check: string | null;
  status: TechStatus;
  mine: boolean;
  authorName: string;
  authorAvatar: string | null;
  updatedAt: string | null;
}

export interface Team153Techs {
  on: boolean;
  /** 코치진 — 쓰기 */
  canWrite: boolean;
  /** 대표님 · 관리자 — 켜기 · 숨기기 */
  canApprove: boolean;
  techs: Team153Tech[];
}

export const TEAM153_TECHS_EMPTY: Team153Techs = { on: false, canWrite: false, canApprove: false, techs: [] };

const techStatus = (v: unknown): TechStatus => (v === "live" || v === "hidden" ? v : "draft");

export function normalizeTeam153Tech(raw: unknown): Team153Tech | null {
  const x = obj(raw);
  const id = str(x.id);
  const title = str(x.title);
  if (!id || !title) return null;
  return {
    id,
    title,
    why: str(x.why) ?? "",
    drill: str(x.drill) ?? "",
    check: str(x.check),
    status: techStatus(x.status),
    mine: x.mine === true,
    authorName: str(x.author_name) ?? "코치님",
    authorAvatar: str(x.author_avatar),
    updatedAt: str(x.updated_at),
  };
}

export function normalizeTeam153Techs(raw: unknown): Team153Techs {
  const o = obj(raw);
  if (o.ok !== true || o.on !== true) return TEAM153_TECHS_EMPTY;
  const techs = (Array.isArray(o.techs) ? o.techs : []).map(normalizeTeam153Tech).filter((t): t is Team153Tech => !!t);
  return { on: true, canWrite: o.can_write === true, canApprove: o.can_approve === true, techs };
}

/** 회원에게 보이는 것(켜진 것만) · 운영 탭에서 보는 것(내 것 · 대표님은 전부) */
export const liveTechs = (t: Team153Techs): Team153Tech[] => t.techs.filter((x) => x.status === "live");

export function growthErrorText(code: string): string {
  switch (code) {
    case "BAD_GOALS":
      return "목표는 세 개까지 적을 수 있어요";
    case "BAD_VALUE":
      return "1부터 5 사이로 골라 주세요";
    case "CLOSED":
      return "대회 날부터는 출발선을 고칠 수 없어요";
    case "EMPTY":
      return "기술 이름 · 통하는 까닭 · 연습 방법을 적어 주세요";
    case "LIMIT":
      return "코치님 기술은 한 사람 다섯 개까지예요";
    case "BAD_STATUS":
      return "다시 눌러 주세요";
    case "FORBIDDEN":
      return "코치진만 할 수 있어요";
    case "NOT_FOUND":
      return "기술을 찾지 못했어요";
    case "NO_ENTRY":
      return "대회 신청을 한 회원만 적을 수 있어요";
    default:
      return team153ErrorText(code);
  }
}

// ── 예시 자료 (?demo=… — 서버를 부르지 않는다 · 이름은 지어낸 값) ──

export function team153DemoJourney(kind: "rep" | "applied" | "staff" | "fan"): Team153Journey {
  if (kind === "rep") {
    return {
      on: true,
      canEdit: true,
      open: true,
      goals: ["2라운드 끝까지 손 내기", "가드 내리지 않기"],
      baseline: { conf: 2, worry: 4, at: "2026-12-10T08:00:00Z", updated: "2026-12-10T08:00:00Z" },
    };
  }
  if (kind === "applied") return { on: true, canEdit: true, open: true, goals: [], baseline: null };
  return { on: true, canEdit: false, open: true, goals: [], baseline: null };
}

export function team153DemoTechs(staff: boolean): Team153Techs {
  const techs: Team153Tech[] = [
    {
      id: "demo-t1",
      title: "잽으로 거리 재기",
      why: "첫 30초는 잽으로 상대 거리를 먼저 알아 두면 원투가 닿아요",
      drill: "섀도 1분: 잽 두 번 뒤 반 걸음 들어가 원투",
      check: "잽 뒤 가드 복귀, 1분 동안 10번",
      status: "live",
      mine: false,
      authorName: "김하늘",
      authorAvatar: null,
      updatedAt: "2026-12-10T08:00:00Z",
    },
  ];
  if (staff) {
    techs.push({
      id: "demo-t2",
      title: "더킹 뒤 훅",
      why: "상대가 원투를 길게 뻗을 때 숙이고 나오면서 치는 훅이 잘 맞아요",
      drill: "약속 대련: 코치님 투에 더킹 → 왼손 훅",
      check: null,
      status: "draft",
      mine: true,
      authorName: "이도윤",
      authorAvatar: null,
      updatedAt: "2026-12-10T09:00:00Z",
    });
  }
  return { on: true, canWrite: staff, canApprove: staff, techs };
}

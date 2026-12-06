/**
 * 🌱 성장하는 캐릭터 — 화면 없는 계산 · 글 (2026-12-06 대표님 「추천대로 진행」 · 캐릭터 업그레이드 1단계)
 *
 * 리그마다 4단계로 자란다: 레벨 1~3 핸드랩 → 4~6 글러브 → 7~9 리그 스트랩 → 10(타이틀 도전) 오라.
 *   새 리그에 올라가면 핸드랩부터 새 리그 색으로 다시 시작한다.
 *   지금 복서 그림은 한 장으로 그린 그림이라, 단계는 그림 위 장식(바닥 링 · 스트랩 띠 · 오라 빛 · 불꽃)으로 보여 준다.
 * 불꽃 = 연속 출석 주(get_attendance_history weekStreak) 2주 이상 · 4주 이상이면 큰 불꽃. 빠진 날은 말하지 않는다(감정 설계 기준).
 * 그날 한마디 = 정해 둔 문장에서 날짜 · 회원으로 고른다(같은 날은 같은 말 · AI 없음).
 *   회원 글 규칙: '도장' · '출석하면 레벨업' · 레벨 뜻의 '경험치'를 쓰지 않는다(2026-11-27 · 문서 70).
 * 문서: docs/features/78-캐릭터-1단계.md
 */

export type GrowthStageNo = 1 | 2 | 3 | 4;

export interface GrowthStageDef {
  no: GrowthStageNo;
  key: "wrap" | "glove" | "strap" | "aura";
  name: string;
  icon: string;
  /** 리그 안 레벨 범위 */
  from: number;
  to: number;
  desc: string;
}

export const GROWTH_STAGES: readonly GrowthStageDef[] = [
  { no: 1, key: "wrap", name: "핸드랩", icon: "🩹", from: 1, to: 3, desc: "기본 자세와 호흡을 몸에 익혀요" },
  { no: 2, key: "glove", name: "글러브", icon: "🥊", from: 4, to: 6, desc: "펀치에 힘이 실리고 콤비네이션이 늘어요" },
  { no: 3, key: "strap", name: "리그 스트랩", icon: "🎗️", from: 7, to: 9, desc: "리그 색 스트랩이 생겨요 · 타이틀이 가까워요" },
  { no: 4, key: "aura", name: "오라", icon: "✨", from: 10, to: 10, desc: "타이틀 도전 레벨 · 몸에서 기운이 나와요" },
];

const LEAGUES = ["white", "blue", "red", "black"] as const;
export type GrowthLeague = (typeof LEAGUES)[number];

/** 리그 색 — 화이트 은빛 · 블루 · 레드 · 블랙은 금빛(TV 리그 빛과 같은 결) */
export const GROWTH_COLOR: Record<GrowthLeague, { ring: string; glow: string; soft: string; text: string }> = {
  white: { ring: "#94A3B8", glow: "rgba(148,163,184,0.45)", soft: "rgba(148,163,184,0.14)", text: "#475569" },
  blue: { ring: "#3B82F6", glow: "rgba(59,130,246,0.45)", soft: "rgba(59,130,246,0.12)", text: "#1D4ED8" },
  red: { ring: "#EF4444", glow: "rgba(239,68,68,0.45)", soft: "rgba(239,68,68,0.12)", text: "#B91C1C" },
  black: { ring: "#EAB308", glow: "rgba(234,179,8,0.5)", soft: "rgba(234,179,8,0.14)", text: "#A16207" },
};

export const asGrowthLeague = (league: string | null | undefined): GrowthLeague =>
  (LEAGUES as readonly string[]).includes(league ?? "") ? (league as GrowthLeague) : "white";

/** 리그 안 레벨(1~10) → 성장 단계 */
export function growthStage(levelInLeague: number | null | undefined): GrowthStageDef {
  const lv = Math.max(1, Math.min(10, Math.floor(Number(levelInLeague) || 1)));
  return GROWTH_STAGES.find((s) => lv >= s.from && lv <= s.to) ?? GROWTH_STAGES[0];
}

/** 다음 단계 안내 한 줄 — 마지막 단계면 다음 리그 이야기 */
export function nextStageText(league: string | null | undefined, levelInLeague: number | null | undefined): string {
  const st = growthStage(levelInLeague);
  if (st.no === 4) {
    return asGrowthLeague(league) === "black"
      ? "블랙 리그 오라까지 왔어요 · 명예의 전당이 기다려요"
      : "타이틀매치를 통과하면 다음 리그 색으로 새로 자라요";
  }
  const next = GROWTH_STAGES[st.no];
  return `레벨 ${next.from}부터 ${next.name} 단계예요`;
}

export interface FlameInfo {
  on: boolean;
  big: boolean;
  text: string;
}

/** 연속 출석 주 → 불꽃 (2주부터 · 4주부터 큰 불꽃) */
export function streakFlame(weekStreak: number | null | undefined): FlameInfo {
  const n = Math.max(0, Math.floor(Number(weekStreak) || 0));
  if (n < 2) return { on: false, big: false, text: "" };
  return { on: true, big: n >= 4, text: `${n}주 연속` };
}

const GENERAL_LINES: readonly string[] = [
  "가드 올리고, 한 라운드씩 가요",
  "어깨 힘 빼고 잽부터 가볍게 시작해요",
  "숨은 길게, 주먹은 짧게 뻗어요",
  "어제보다 한 번 더, 그거면 충분해요",
  "턱은 당기고 눈은 앞을 봐요",
  "스텝이 가벼우면 펀치도 빨라져요",
  "줄넘기 한 세트로 몸부터 깨워요",
  "오늘 흘린 땀이 다음 레벨을 당겨요",
  "힘들 때 한 번 더 뻗는 게 실력이에요",
  "물 한 모금 마시고 다시 가 볼까요",
  "거울 보면서 자세 한 번 확인해요",
  "끝나고 스트레칭까지가 트레이닝이에요",
];

const STAGE_LINES: Record<GrowthStageNo, readonly string[]> = {
  1: ["핸드랩을 단단히 감는 것부터 훈련이에요", "기본 자세가 몸에 붙고 있어요"],
  2: ["글러브 무게에 익숙해지면 펀치가 빨라져요", "원투가 손에 붙기 시작했어요"],
  3: ["리그 스트랩이 보이기 시작했어요", "타이틀까지 몇 걸음 안 남았어요"],
  4: ["타이틀 도전 레벨이에요. 기본기가 무기예요", "기운이 올라왔어요. 오늘 라운드도 집중해요"],
};

const STREAK_LINES: readonly ((n: number) => string)[] = [
  (n) => `${n}주 연속 트레이닝이에요. 흐름 그대로 가요`,
  (n) => `${n}주째 이어지고 있어요. 몸이 기억해요`,
];

/** 문자열 → 0 이상 정수 (같은 입력이면 같은 값) */
export function stableHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export interface GrowthLineInput {
  levelInLeague: number | null | undefined;
  weekStreak: number | null | undefined;
  /** 'YYYY-MM-DD' (한국 날짜) */
  dateKey: string;
  /** 회원마다 다르게 — 보통 user id */
  seed: string;
}

/** 그날 한마디 — 같은 날 · 같은 회원은 같은 말 */
export function growthLine(i: GrowthLineInput): string {
  const h = stableHash(`${i.dateKey}|${i.seed}`);
  const flame = streakFlame(i.weekStreak);
  const n = Math.max(0, Math.floor(Number(i.weekStreak) || 0));
  const pick = h % 6;
  if (flame.on && pick === 0) return STREAK_LINES[(h >>> 3) % STREAK_LINES.length](n);
  if (pick <= 2) {
    const lines = STAGE_LINES[growthStage(i.levelInLeague).no];
    return lines[(h >>> 5) % lines.length];
  }
  return GENERAL_LINES[(h >>> 7) % GENERAL_LINES.length];
}

/** 시험용 — 모든 문장 */
export const ALL_GROWTH_LINES: readonly string[] = [
  ...GENERAL_LINES,
  ...Object.values(STAGE_LINES).flat(),
  ...STREAK_LINES.map((f) => f(3)),
];

/** 한국 날짜 'YYYY-MM-DD' */
export function kstDateKey(d: Date = new Date()): string {
  const k = new Date(d.getTime() + 9 * 3600_000);
  return k.toISOString().slice(0, 10);
}

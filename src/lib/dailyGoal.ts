/**
 * 오늘의 목표 — 라이브보드 TV · 앱 홈 (2026-12-22 대표님 「강철미트 이번주 보스 등등 빼고 목표를 직관적으로 … 칭호도빼주고 목표만 심플하게 파트너와 미트트레이닝 5라운드 이런식으로」
 *   · 「마이복서153에도 목표설정해줘 파트너와 미트 5라운드 연습하기 파트너와 샌드백 1라운드씩 번갈아 5라운드 연습하기 등등」)
 *   성인 화면에는 게임 말(보스 · 체력 · 칭호 · 보상)을 쓰지 않는다. 할 운동 하나 + 라운드 수만. TV 와 앱의 기본 목표는 같다(요일마다 하나).
 *   앱에서 바꾼 목표 · 「다 했어요」는 이 기기에 계정마다 날짜별로 남는다(서버를 부르지 않는다). 목표를 더하거나 바꾸려면 GOALS 만 고친다.
 */
export interface DailyGoal {
  id: string;
  /** TV 큰 글씨 */
  title: string;
  rounds: number;
  /** 앱 한 줄 */
  text: string;
}

export const GOALS = {
  mitt: { id: "mitt", title: "파트너와 미트 트레이닝", rounds: 5, text: "파트너와 미트 5라운드 연습하기" },
  bagPair: { id: "bagPair", title: "파트너와 번갈아 샌드백", rounds: 5, text: "파트너와 샌드백 1라운드씩 번갈아 5라운드 연습하기" },
  bag: { id: "bag", title: "샌드백 트레이닝", rounds: 5, text: "혼자 샌드백 5라운드 연습하기" },
  shadow: { id: "shadow", title: "섀도복싱", rounds: 5, text: "거울 보며 섀도복싱 5라운드 연습하기" },
  shadowLight: { id: "shadowLight", title: "섀도복싱", rounds: 3, text: "가볍게 섀도복싱 3라운드 연습하기" },
  step: { id: "step", title: "스텝 연습", rounds: 3, text: "스텝만 3라운드 연습하기" },
  rope: { id: "rope", title: "줄넘기", rounds: 3, text: "줄넘기 3라운드 하기" },
} as const satisfies Record<string, DailyGoal>;

export const GOAL_CHOICES: readonly DailyGoal[] = Object.values(GOALS);

/** 요일마다 하나 (0 = 일요일) */
export const DAILY_GOALS: readonly DailyGoal[] = [
  GOALS.shadowLight,
  GOALS.bagPair,
  GOALS.mitt,
  GOALS.shadow,
  GOALS.mitt,
  GOALS.bagPair,
  GOALS.rope,
];

/** 한국 날짜의 요일로 오늘 목표를 고른다 */
export const dailyGoalOf = (now: number): DailyGoal => DAILY_GOALS[new Date(now + 9 * 3600_000).getUTCDay()];

// ── 앱 홈 — 내가 정한 오늘 목표 ─────────────────────────────

export const CUSTOM_GOAL_MAX = 30;
export interface MyGoalDay {
  /** YYYY-MM-DD (한국) */
  day: string;
  text: string;
  done: boolean;
}

export const goalKey = (uid: string): string => `153goal:${uid}`;

/** 적은 글 다듬기 — 빈칸 정리 · 30자 */
export const cleanGoal = (raw: string): string => [...raw.replace(/\s+/g, " ").trim()].slice(0, CUSTOM_GOAL_MAX).join("");

/** 저장된 값 읽기 — 오늘 것이 아니면(또는 깨졌으면) 오늘 기본 목표로 새로 */
export function goalForToday(raw: string | null, day: string, now: number): MyGoalDay {
  const fresh: MyGoalDay = { day, text: dailyGoalOf(now).text, done: false };
  if (!raw) return fresh;
  try {
    const v = JSON.parse(raw) as Partial<MyGoalDay> | null;
    if (!v || v.day !== day || typeof v.text !== "string" || !v.text.trim()) return fresh;
    return { day, text: v.text, done: v.done === true };
  } catch {
    return fresh;
  }
}

/**
 * 오늘의 목표 — 라이브보드 TV (2026-12-22 대표님 「강철미트 이번주 보스 등등 빼고 목표를 직관적으로 … 칭호도빼주고 목표만 심플하게 파트너와 미트트레이닝 5라운드 이런식으로」)
 *   성인 화면에는 게임 말(보스 · 체력 · 칭호)을 쓰지 않는다. 할 운동 하나 + 라운드 수만. 요일마다 하나 · 서버를 부르지 않는다.
 *   목표를 바꾸려면 아래 표만 고친다(0 = 일요일).
 */
export interface DailyGoal {
  title: string;
  rounds: number;
}

export const DAILY_GOALS: readonly DailyGoal[] = [
  { title: "섀도복싱", rounds: 3 },
  { title: "샌드백 트레이닝", rounds: 5 },
  { title: "파트너와 미트 트레이닝", rounds: 5 },
  { title: "섀도복싱", rounds: 5 },
  { title: "파트너와 미트 트레이닝", rounds: 5 },
  { title: "샌드백 트레이닝", rounds: 5 },
  { title: "줄넘기", rounds: 3 },
];

/** 한국 날짜의 요일로 오늘 목표를 고른다 */
export const dailyGoalOf = (now: number): DailyGoal => DAILY_GOALS[new Date(now + 9 * 3600_000).getUTCDay()];

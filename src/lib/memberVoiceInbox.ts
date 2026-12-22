/**
 * 받은 설문함 — 한 목록 만들기 (2026-11-03 대표님 "두가지 모두 한탭으로 합쳐줘").
 * 화면(components/survey/MemberVoiceInbox)과 테스트(memberVoiceReceipt.test.ts)가 같이 쓰는 순수 함수만 — supabase 를 부르지 않는다.
 */
import type { SurveyInboxItem, VoiceInboxItem } from "@/components/survey/MemberVoiceInbox";
import type { SurveyReplyInfo } from "@/services/memberSurveyService";

/** 거르기 — 답변 대기 = 앱에서 보낸 것 중 아직 답변이 없는 것(답하면 그 회원에게 간다)
 *  workout = 153OS 운동 후 설문(입장 90분 뒤 문자 · 이름 없이) — 전체 목록에는 섞지 않고 요약 카드로 따로 연다 (2026-12-22) */
export type InboxFilter = "all" | "wait" | "survey" | "voice" | "workout";

export type InboxItem =
  | { kind: "survey"; id: string; at: string; s: SurveyInboxItem }
  | { kind: "voice"; id: string; at: string; v: VoiceInboxItem };

const timeOf = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
};

/** 만족도 조사 · 고객의 소리를 한 목록으로 — 최근 것부터 */
export function mergeInbox(surveys: SurveyInboxItem[], voices: VoiceInboxItem[]): InboxItem[] {
  return [
    ...surveys.map((s) => ({ kind: "survey" as const, id: s.id, at: s.at, s })),
    ...voices.map((v) => ({ kind: "voice" as const, id: v.id, at: v.at, v })),
  ].sort((a, b) => timeOf(b.at) - timeOf(a.at));
}

/** 답변 대기 — 앱에서 보낸 것(답이 그 회원에게 간다)인데 아직 답변이 없는 것 */
export const isWaiting = (info: SurveyReplyInfo | undefined): boolean => !!info?.from_app && !info.reply;

/** 운동 후 설문 낮은 점수 — 153OS 낮은 점수 알림 문자(AWS_LOW_MAX)와 같은 기준 */
export const WORKOUT_LOW_MAX = 6;

/** 운동 후 설문 요약 — 건수 · 추천 점수(0~10) 평균(소수 첫째 자리) · 0~6점 건수 */
export function workoutSummary(items: { nps?: number | null }[]): { count: number; npsAvg: number | null; low: number } {
  const xs = items.map((i) => i.nps).filter((n): n is number => typeof n === "number" && Number.isFinite(n));
  const npsAvg = xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null;
  return { count: items.length, npsAvg, low: xs.filter((n) => n <= WORKOUT_LOW_MAX).length };
}

/** 추천 점수 구간 — 0~6 낮음 · 7~8 보통 · 9~10 높음 */
export const npsTone = (n: number): "low" | "mid" | "high" => (n <= WORKOUT_LOW_MAX ? "low" : n <= 8 ? "mid" : "high");

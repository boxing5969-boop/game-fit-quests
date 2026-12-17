/**
 * 🥊 코치 목표 · 체험 · 상담 기록 — 서버 함수 감싸기 (DB 20261217172924_coach_goal_trial.sql · 문서 94)
 *   ※ 미리보기 — 운영 DB 에 아직 함수가 없다. 없으면 꺼진 것으로 본다(화면에 안 그림).
 *   coach_goal_me = 대표님은 코치님 모두 · 코치님은 2027-01-01부터 나만(그 전에는 on:false).
 *   고치면(목표 · 확인 · 팀 목표 · 기록) 목표 칸만 다시 받는다 — 경험치는 하루 한 번(06:44) 서버가 센다.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { GOAL_OFF, normalizeCoachGoal, type CoachGoalData, type GoalKind, type TrialKind } from "@/lib/coachGoal";
import { translateError } from "@/lib/errorMessages";
import { LEADER_KEY } from "@/services/leaderHomeService";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (name: string, args?: Record<string, unknown>) => (supabase as any).rpc(name, args);

const GOAL_KEY = [...LEADER_KEY, "goal"] as const;

export function useCoachGoal(branch: string | null, enabled = true) {
  const { user } = useAuth();
  return useQuery<CoachGoalData>({
    queryKey: [...GOAL_KEY, branch ?? "mine", user?.id ?? "anon"],
    enabled: enabled && !!user?.id,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await rpc("coach_goal_me", { p_branch: branch ?? null });
      if (error) return GOAL_OFF;
      return normalizeCoachGoal(data);
    },
  });
}

const useRefresh = () => {
  const qc = useQueryClient();
  return () => void qc.invalidateQueries({ queryKey: GOAL_KEY });
};

/** 목표 고르기 — 코치님은 내 것 · 대표님은 코치님 것(p_coach · 고르면 확인한 것으로) */
export function useSaveCoachGoals() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async (v: { month: string; goals: { kind: GoalKind; target: number; how: string }[]; coach?: string | null; branch?: string | null }) => {
      const { data, error } = await rpc("coach_goal_save", {
        p_month: v.month,
        p_goals: v.goals,
        p_coach: v.coach ?? null,
        p_branch: v.branch ?? null,
      });
      if (error) throw new Error(translateError(error, "목표를 저장하지 못했어요"));
      return data as { ok: boolean; goals: number };
    },
    onSuccess: refresh,
  });
}

/** 대표님 확인 — 숫자 고치기 · 응원 한 줄(null 이면 그대로 · "" 이면 지움) */
export function useConfirmCoachGoal() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async (v: { goal: string; target?: number | null; cheer?: string | null }) => {
      const { error } = await rpc("coach_goal_confirm", { p_goal: v.goal, p_target: v.target ?? null, p_cheer: v.cheer ?? null });
      if (error) throw new Error(translateError(error, "확인하지 못했어요"));
    },
    onSuccess: refresh,
  });
}

/** 팀 목표 — 대표님만 · target null 이면 지움 */
export function useSaveTeamGoal() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async (v: { month: string; target: number | null; note?: string | null; branch?: string | null }) => {
      const { error } = await rpc("coach_team_goal_save", {
        p_month: v.month,
        p_target: v.target,
        p_note: v.note ?? null,
        p_branch: v.branch ?? null,
      });
      if (error) throw new Error(translateError(error, "팀 목표를 저장하지 못했어요"));
    },
    onSuccess: refresh,
  });
}

/** 체험 · 상담 적기 — 이름 · 번호 뒤 4자리 · 날짜 · 맡은 코치님 */
export function useAddCoachTrial() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async (v: {
      kind: TrialKind;
      name: string;
      last4: string | null;
      day: string;
      coach?: string | null;
      branch?: string | null;
      note?: string | null;
    }) => {
      const { data, error } = await rpc("coach_trial_add", {
        p_kind: v.kind,
        p_name: v.name,
        p_last4: v.last4,
        p_day: v.day,
        p_coach: v.coach ?? null,
        p_branch: v.branch ?? null,
        p_note: v.note ?? null,
      });
      if (error) throw new Error(translateError(error, "기록을 남기지 못했어요"));
      return data as { ok: boolean; id: string; same?: boolean };
    },
    onSuccess: refresh,
  });
}

/** 기록 지우기 — 적은 사람 · 맡은 코치님은 7일 안 · 대표님은 언제든 */
export function useRemoveCoachTrial() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await rpc("coach_trial_remove", { p_id: id });
      if (error) throw new Error(translateError(error, "지우지 못했어요"));
    },
    onSuccess: refresh,
  });
}

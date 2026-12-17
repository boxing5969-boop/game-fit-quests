/**
 * 🥊 코치 경험치 · 레벨 — 서버 함수 감싸기 (DB 20261217101835_coach_xp.sql · 20261217102829_coach_xp_tune.sql · 문서 94)
 *   coach_xp_me = 본사는 코치님 모두 · 코치님은 2027-01-01부터 나만(그 전에는 on:false).
 *   경험치는 하루 한 번(06:44)만 바뀌어 자주 받지 않는다. 함수가 없거나 막히면 꺼진 것으로 본다.
 */
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { XP_OFF, normalizeCoachXp, type CoachXpData } from "@/lib/coachXp";
import { LEADER_KEY } from "@/services/leaderHomeService";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (name: string, args?: Record<string, unknown>) => (supabase as any).rpc(name, args);

export function useCoachXp(branch: string | null, enabled = true) {
  const { user } = useAuth();
  return useQuery<CoachXpData>({
    queryKey: [...LEADER_KEY, "xp", branch ?? "mine", user?.id ?? "anon"],
    enabled: enabled && !!user?.id,
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await rpc("coach_xp_me", { p_branch: branch ?? null });
      if (error) return XP_OFF;
      return normalizeCoachXp(data);
    },
  });
}

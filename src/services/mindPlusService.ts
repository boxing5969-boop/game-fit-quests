/**
 * 🧭 153 마음 지도(성향 검사 2부) — 서버 부르기 (DB mind_plus_* · 20261204234142_mind_plus.sql)
 *   함수가 없는 DB(적용 전)면 available=false → 화면은 아무것도 그리지 않는다.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { translateError } from "@/lib/errorMessages";
import type { PlusAnswers, PlusScores } from "../../supabase/functions/_shared/mindPlus.ts";

export interface PlusProfile {
  scores: PlusScores;
  answers?: PlusAnswers;
  consent_at: string;
  updated_at: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (name: string, args?: Record<string, unknown>) => (supabase.rpc as any)(name, args ?? {});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const missingFn = (e: any) => e?.code === "PGRST202" || /Could not find the function/i.test(e?.message ?? "");
const KEY = ["mindplus"] as const;

export function useMindPlusMe() {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...KEY, "me", user?.id],
    enabled: !!user?.id,
    staleTime: 60_000,
    queryFn: async (): Promise<{ available: boolean; profile: PlusProfile | null }> => {
      const { data, error } = await rpc("mind_plus_me");
      if (error) {
        if (missingFn(error)) return { available: false, profile: null };
        throw new Error(translateError(error, "마음 지도를 불러오지 못했어요"));
      }
      return { available: !!data?.on, profile: (data?.profile ?? null) as PlusProfile | null };
    },
  });
}

export function useMindPlusView(userId: string | null | undefined) {
  return useQuery({
    queryKey: [...KEY, "view", userId],
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async (): Promise<PlusProfile | null> => {
      const { data, error } = await rpc("mind_plus_view", { p_user: userId });
      if (error) {
        if (missingFn(error)) return null;
        throw new Error(translateError(error, "마음 지도를 불러오지 못했어요"));
      }
      return data?.ok ? ((data.profile ?? null) as PlusProfile | null) : null;
    },
  });
}

export function useSaveMindPlus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { answers: PlusAnswers; scores: PlusScores }) => {
      const { error } = await rpc("mind_plus_save", { p_answers: v.answers, p_scores: v.scores, p_consent: true });
      if (error) throw new Error(translateError(error, "저장하지 못했어요"));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useClearMindPlus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await rpc("mind_plus_clear");
      if (error) throw new Error(translateError(error, "지우지 못했어요"));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

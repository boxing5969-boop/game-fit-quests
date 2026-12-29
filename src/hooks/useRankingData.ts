import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import type { MyRankingPositions } from "@/lib/rankingHelp";

interface RankedMember {
  r_user_id: string;
  r_nickname: string;
  r_avatar_url: string | null;
  r_current_rank: string;
  r_current_level: number;
  r_bosses_cleared: number;
  r_total_xp: number;
  r_streak_days: number;
  rank_position: number;
}

interface WeeklyRanked {
  r_user_id: string;
  r_nickname: string;
  r_avatar_url: string | null;
  r_current_rank: string;
  r_current_level: number;
  weekly_xp: number;
  rank_position: number;
}

interface MonthlyRanked {
  r_user_id: string;
  r_nickname: string;
  r_avatar_url: string | null;
  r_current_rank: string;
  r_current_level: number;
  monthly_xp: number;
  rank_position: number;
}

interface StreakRanked {
  r_user_id: string;
  r_nickname: string;
  r_avatar_url: string | null;
  r_current_rank: string;
  r_current_level: number;
  r_streak_days: number;
  rank_position: number;
}

interface BossRanked {
  r_user_id: string;
  r_nickname: string;
  r_avatar_url: string | null;
  r_current_rank: string;
  r_current_level: number;
  r_bosses_cleared: number;
  rank_position: number;
}

/**
 * Branch override convention (used by all 5 ranking hooks below):
 *   undefined → "내 지점" (default — server falls back to caller's branch)
 *   null      → "전체 지점 통합" (super_admin only — server enforces)
 *   string    → 특정 지점명 (super_admin only — server enforces;
 *               non-admins get silently rewritten to their own branch)
 *
 * Security note: the server-side RPC is the source of truth. Non-admin
 * callers are force-scoped to their own branch regardless of the value
 * passed from the client. Frontend only gates the SUPER-ADMIN UI.
 */
type BranchOverride = string | null | undefined;

const resolveBranch = (
  override: BranchOverride,
  fallback: string | null | undefined,
): string | null => {
  if (override === undefined) return fallback ?? null;
  return override; // string or null
};

export const useDivisionRanking = (
  limit = 50,
  branchOverride?: BranchOverride,
  on = true,
  /** 홈의 미리보기는 5분 · 순위 화면은 30초 */
  fresh = 30_000,
) => {
  const { profile } = useAuth();
  const effective = resolveBranch(branchOverride, profile?.branch_name);
  return useQuery({
    queryKey: ["division-ranking", effective, limit],
    // enabled if either (a) super-admin passed explicit override (null OK)
    // or (b) regular user has a branch_name from profile
    enabled: on && (branchOverride !== undefined || !!profile?.branch_name),
    // 홈↔다른 탭 이동마다 랭킹 RPC 재조회 방지 — 미리보기 용도라 30초면 충분.
    staleTime: fresh,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_division_ranking", {
        // `effective` may be null (all branches for super_admin) — the
        // migrated RPC accepts NULL. TS types lag until types.ts is
        // regenerated post-migration, hence the cast.
        _branch_name: effective as unknown as string,
        _limit: limit,
      });
      if (error) throw error;
      return (data || []) as RankedMember[];
    },
  });
};

export const useRivalsAbove = () => {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["rivals-above", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_rivals_above", {
        _user_id: user!.id,
        _count: 3,
      });
      if (error) throw error;
      return (data || []) as RankedMember[];
    },
  });
};

export const useWeeklyActivityRanking = (
  limit = 20,
  branchOverride?: BranchOverride,
) => {
  const { profile } = useAuth();
  const effective = resolveBranch(branchOverride, profile?.branch_name);
  return useQuery({
    queryKey: ["weekly-activity-ranking", effective, limit],
    enabled: branchOverride !== undefined || !!profile?.branch_name,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_weekly_activity_ranking", {
        _branch_name: effective as unknown as string,
        _limit: limit,
      });
      if (error) throw error;
      return (data || []) as WeeklyRanked[];
    },
  });
};

export const useMonthlyRisers = (
  limit = 10,
  branchOverride?: BranchOverride,
) => {
  const { profile } = useAuth();
  const effective = resolveBranch(branchOverride, profile?.branch_name);
  return useQuery({
    queryKey: ["monthly-risers", effective, limit],
    enabled: branchOverride !== undefined || !!profile?.branch_name,
    queryFn: async () => {
      // v2 (2026-10-29): 코치님 · 테스트 계정 빼기 + 이번 달 = 한국 1일 0시부터 (예전 것은 1일 오전 9시 · 코치님 포함)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase.rpc as any)("get_monthly_risers_v2", {
        _branch_name: effective as unknown as string,
        _limit: limit,
      });
      if (error) throw error;
      return (data || []) as MonthlyRanked[];
    },
  });
};

export const useStreakRanking = (
  limit = 10,
  branchOverride?: BranchOverride,
) => {
  const { profile } = useAuth();
  const effective = resolveBranch(branchOverride, profile?.branch_name);
  return useQuery({
    queryKey: ["streak-ranking", effective, limit],
    enabled: branchOverride !== undefined || !!profile?.branch_name,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_streak_ranking", {
        _branch_name: effective as unknown as string,
        _limit: limit,
      });
      if (error) throw error;
      return (data || []) as StreakRanked[];
    },
  });
};

export const useBossConquerors = (
  limit = 10,
  branchOverride?: BranchOverride,
) => {
  const { profile } = useAuth();
  const effective = resolveBranch(branchOverride, profile?.branch_name);
  return useQuery({
    queryKey: ["boss-conquerors", effective, limit],
    enabled: branchOverride !== undefined || !!profile?.branch_name,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_boss_conquerors", {
        _branch_name: effective as unknown as string,
        _limit: limit,
      });
      if (error) throw error;
      return (data || []) as BossRanked[];
    },
  });
};

export const useSetRival = () => {
  const qc = useQueryClient();
  const { refreshProgress } = useAuth();
  return useMutation({
    mutationFn: async (rivalId: string) => {
      const { error } = await supabase.rpc("set_rival", { _rival_id: rivalId });
      if (error) throw error;
    },
    onSuccess: () => {
      refreshProgress();
      qc.invalidateQueries({ queryKey: ["rivals-above"] });
    },
  });
};

interface HallOfFameMember {
  r_user_id: string;
  r_nickname: string;
  r_avatar_url: string | null;
  r_current_rank: string;
  r_current_level: number;
  r_bosses_cleared: number;
  r_total_xp: number;
  r_branch_name: string;
  rank_position: number;
}

export const useHallOfFame = (limit = 20) => {
  return useQuery({
    queryKey: ["hall-of-fame", limit],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_hall_of_fame", { _limit: limit });
      if (error) throw error;
      return (data || []) as HallOfFameMember[];
    },
  });
};

export const useMyRankPosition = () => {
  const { user } = useAuth();
  const { data: ranking } = useDivisionRanking();
  if (!ranking || !user) return null;
  const me = ranking.find(r => r.r_user_id === user.id);
  return me?.rank_position ?? null;
};

/** 현재 유저가 명예의 전당에 등재되어 있는지 Supabase에서 확인 */
export const useIsInHallOfFame = () => {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["is-hall-of-fame", user?.id],
    enabled: !!user?.id,
    staleTime: 3 * 60 * 60_000,
    queryFn: async () => {
      if (!user?.id) return false;
      const { data, error } = await supabase.rpc("get_hall_of_fame", { _limit: 9999 });
      if (error) throw error;
      return (data ?? []).some((m: { r_user_id: string }) => m.r_user_id === user.id);
    },
  });
};

/**
 * Super-admin helper: list every branch name for the switcher UI.
 * Regular users never see the switcher, so the query is cheap enough
 * to leave un-gated; RLS on `branches` should allow public read
 * (SelectBranchPage already relies on that for signup).
 */
export const useBranchesList = (enabled = true) => {
  return useQuery({
    queryKey: ["branches-list"],
    enabled,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("branches")
        .select("*")
        .order("name");
      if (error) throw error;
      // 꺼진 지점(설정 > 지점 관리)은 관리자 지점 칩에서도 뺀다 (2026-10-15)
      return ((data || []) as { id: string; name: string; is_visible?: boolean }[])
        .filter((b) => b.is_visible !== false)
        .map((b) => ({ id: b.id, name: b.name }));
    },
  });
};

/**
 * '내 순위' 카드 — 칩 5개마다 내 순위 · 바로 앞 사람 값 (get_my_ranking_positions, 2026-10-29).
 * 예전엔 '전체' 50명 안에 들어야만 보였다. 코치님 · 운영진 · 테스트 계정은 {eligible:false}.
 * 목록과 같은 캐시 키 갈래로 묶어 두어, 순위 목록을 새로 읽을 때 같이 새로 읽게 한다.
 */
export const useMyRankingPositions = (enabled = true) => {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["my-ranking-positions", user?.id],
    enabled: enabled && !!user?.id,
    staleTime: 60_000,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase.rpc as any)("get_my_ranking_positions", {});
      if (error) throw error;
      return (data ?? null) as MyRankingPositions | null;
    },
  });
};

/**
 * ❄️ 153 시즌 패스 · 시즌 상점 · 기념 칭호 · TV 입장음 — 서버 읽기 · 쓰기 (2026-12-06 캐릭터 2단계 · lib/season153)
 *   season_pass_state(): 지금 시즌(점수 · 칸 · 상점) + 이번 주 우리 지점 보스 + 아직 안 본 기념 칭호
 *   season_pass_claim(p_tier): 칸 보상 받기(비우면 받을 수 있는 칸 모두) · season_shop_buy(cat, key): 시즌 상점 사기(지갑은 서버만)
 *   anniv_mark_seen(): 새 기념 칭호 봤음 · set_board_sound / board_sound: 지점 TV 입장음
 *   캐시 키 접두어 "153season".
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { translateError } from "@/lib/errorMessages";
import { SEASON_DEMO, normalizeSeasonState, seasonErrorText, type SeasonPassState } from "@/lib/season153";

export const SEASON_KEY = "153season";

// 생성된 타입에 아직 없는 함수 — 느슨한 클라이언트로
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;

export function useSeasonPass(enabled = true, demo = false) {
  return useQuery<SeasonPassState>({
    queryKey: [SEASON_KEY, "state", demo],
    enabled,
    staleTime: 60_000,
    retry: 0,
    queryFn: async () => {
      if (demo) return SEASON_DEMO;
      const { data, error } = await sb.rpc("season_pass_state");
      if (error) throw new Error(translateError(error));
      return normalizeSeasonState(data);
    },
  });
}

export interface SeasonActionResult {
  ok: boolean;
  /** 받은 칸 · 산 아이템 수 */
  count: number;
  message: string;
}

export function useClaimSeason() {
  const qc = useQueryClient();
  return useMutation<SeasonActionResult, Error, { tier: number | null; demo?: boolean }>({
    mutationFn: async ({ tier, demo }) => {
      if (demo) return { ok: true, count: tier ? 1 : 2, message: "받았어요" };
      const { data, error } = await sb.rpc("season_pass_claim", { p_tier: tier });
      if (error) throw new Error(translateError(error));
      const o = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
      if (o.ok !== true) return { ok: false, count: 0, message: seasonErrorText(String(o.error ?? "")) };
      const n = Array.isArray(o.claimed) ? o.claimed.length : 0;
      return { ok: true, count: n, message: "받았어요" };
    },
    onSuccess: (r) => {
      if (!r.ok) return;
      qc.invalidateQueries({ queryKey: [SEASON_KEY] });
      qc.invalidateQueries({ queryKey: ["owned-customizations"] });
    },
  });
}

export function useBuySeasonItem() {
  const qc = useQueryClient();
  return useMutation<SeasonActionResult, Error, { category: string; itemKey: string; demo?: boolean }>({
    mutationFn: async ({ category, itemKey, demo }) => {
      if (demo) return { ok: true, count: 1, message: "샀어요" };
      const { data, error } = await sb.rpc("season_shop_buy", { p_category: category, p_item_key: itemKey });
      if (error) throw new Error(translateError(error));
      const o = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
      if (o.ok !== true) return { ok: false, count: 0, message: seasonErrorText(String(o.error ?? "")) };
      return { ok: true, count: 1, message: o.already_owned ? "이미 갖고 있어요" : "샀어요" };
    },
    onSuccess: (r) => {
      if (!r.ok) return;
      qc.invalidateQueries({ queryKey: [SEASON_KEY] });
      qc.invalidateQueries({ queryKey: ["owned-customizations"] });
      qc.invalidateQueries({ queryKey: ["wallet"] });
    },
  });
}

/** 새 기념 칭호를 봤다 — 실패해도 조용히 */
export async function markAnnivSeen(): Promise<void> {
  try {
    await sb.rpc("anniv_mark_seen");
  } catch {
    /* 다음에 다시 */
  }
}

/** 지점 TV 입장음 켜고 끄기 (전체관리자 · 관리자 · 그 지점 지점장 · 코치님 — 서버가 다시 확인) */
export async function setBoardSound(branch: string, on: boolean): Promise<{ ok: boolean; message: string }> {
  const { data, error } = await sb.rpc("set_board_sound", { p_branch: branch, p_on: on });
  if (error) return { ok: false, message: translateError(error) };
  const o = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  if (o.ok === true) return { ok: true, message: on ? "입장음을 켰어요" : "입장음을 껐어요" };
  return { ok: false, message: o.error === "no_permission" ? "이 지점 지점장 · 코치님만 바꿀 수 있어요" : "잠시 뒤 다시 해 주세요" };
}

/** TV 가 읽는 이 지점 입장음 켜짐 여부 (TV 열쇠 · 실패하면 꺼짐) */
export async function fetchBoardSound(branch: string, key: string | null): Promise<boolean> {
  try {
    const { data, error } = await sb.rpc("board_sound", { p_branch: branch, p_key: key });
    if (error) return false;
    return data === true;
  } catch {
    return false;
  }
}

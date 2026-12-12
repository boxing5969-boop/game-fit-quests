/**
 * 🟢 다시 시작 21일 건강습관 수강권 — 서버 부르기 · 훅 (2026-12-12 · 문서 88). 글 · 계산은 lib/winback21.
 *   회원: my_winback_gift · winback_claim
 *   데스크(대표님 · 관리자 · 그 지점 지점장 — 서버가 정함): winback_admin · winback_candidates · winback_settings_save
 *     · winback_cancel · winback_broj_done · Edge winback offer(선물 + 문자)
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { claimError, type WinbackAdmin, type WinbackCandidate, type WinbackGift, type WinbackSettings } from "@/lib/winback21";

export const WINBACK_KEY = ["153winback"] as const;

// 생성 타입에 아직 없는 함수라 any 로 부른다 (다른 서비스와 같게)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

/** 내 선물 — 없으면 null (함수가 아직 없어도 null) */
export function useMyWinbackGift() {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...WINBACK_KEY, "mine", user?.id ?? "anon"],
    enabled: !!user,
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<WinbackGift | null> => {
      const { data, error } = await db.rpc("my_winback_gift");
      if (error) return null;
      return (data as WinbackGift | null) ?? null;
    },
  });
}

export async function claimWinback(start: string): Promise<WinbackGift> {
  const { data, error } = await db.rpc("winback_claim", { p_start: start });
  if (error) throw new Error(claimError(error.message));
  return data as WinbackGift;
}

/** 데스크 — 볼 수 없는 사람이면 null(카드를 안 보인다) */
export function useWinbackAdmin(enabled: boolean) {
  return useQuery({
    queryKey: [...WINBACK_KEY, "admin"],
    enabled,
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<WinbackAdmin | null> => {
      const { data, error } = await db.rpc("winback_admin");
      if (error) return null;
      return data as WinbackAdmin;
    },
  });
}

export function useWinbackCandidates(enabled: boolean) {
  return useQuery({
    queryKey: [...WINBACK_KEY, "cand"],
    enabled,
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<WinbackCandidate[] | null> => {
      const { data, error } = await db.rpc("winback_candidates");
      if (error) return null;
      return (data as WinbackCandidate[]) ?? [];
    },
  });
}

const ERR: Record<string, string> = {
  FORBIDDEN: "대표님 · 관리자 · 그 지점 지점장만 할 수 있어요.",
  BAD_RANGE: "최소 · 최대 숫자를 다시 봐 주세요(최소가 더 커요).",
  NOT_OFFERED: "이미 받았거나 끝난 선물이에요.",
  NOT_CLAIMED: "아직 받지 않은 선물이에요.",
};
const errText = (msg: string) => {
  const k = Object.keys(ERR).find((x) => msg.includes(x));
  return k ? ERR[k] : "처리하지 못했어요. 잠시 뒤 다시 해 주세요.";
};

export async function saveWinbackSettings(p: Partial<WinbackSettings>): Promise<WinbackSettings> {
  const { data, error } = await db.rpc("winback_settings_save", { p });
  if (error) throw new Error(errText(error.message));
  return data as WinbackSettings;
}

export async function cancelWinback(id: string): Promise<void> {
  const { error } = await db.rpc("winback_cancel", { p_id: id });
  if (error) throw new Error(errText(error.message));
}

export async function markWinbackBroj(id: string): Promise<void> {
  const { error } = await db.rpc("winback_broj_done", { p_id: id });
  if (error) throw new Error(errText(error.message));
}

export type OfferResult = { made: number; sms: number; app: number; failed: number; send_at?: string };

/** 선물 보내기 — 고른 회원 · 문자는 마케팅 동의한 분만(08~21시) */
export async function offerWinback(userIds: string[]): Promise<OfferResult> {
  const { data, error } = await supabase.functions.invoke("winback", { body: { action: "offer", user_ids: userIds } });
  if (error || !data?.ok) throw new Error(data?.message || "선물을 보내지 못했어요. 잠시 뒤 다시 해 주세요.");
  return data as OfferResult;
}

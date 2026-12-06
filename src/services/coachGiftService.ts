/**
 * 🎁 코치 칭찬 선물 — 서버 읽기 · 보내기 (2026-12-06 캐릭터 1단계 · lib/coachGift)
 *   coach_gift_today(p_branch): 오늘 남은 선물 수 + 오늘 이 지점에 온 회원
 *   coach_gift_send(p_member, p_item_key, p_note, p_branch): 칭호 넣기 + 선물 기록 + 회원 알림 (판정은 모두 서버)
 *   캐시 키 접두어 "153coachgift".
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { COACH_GIFT_DEMO, normalizeCoachGiftToday, type CoachGiftToday } from "@/lib/coachGift";
import { translateError } from "@/lib/errorMessages";

const KEY = "153coachgift";

// 생성된 타입에 아직 없는 함수 — 느슨한 클라이언트로
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;

export function useCoachGiftToday(branch: string | null, enabled: boolean, demo = false) {
  return useQuery<CoachGiftToday>({
    queryKey: [KEY, "today", branch ?? "mine", demo],
    enabled,
    staleTime: 15_000,
    retry: 0,
    queryFn: async () => {
      if (demo) return COACH_GIFT_DEMO;
      const { data, error } = await sb.rpc("coach_gift_today", { p_branch: branch });
      if (error) throw new Error(translateError(error));
      return normalizeCoachGiftToday(data);
    },
  });
}

export interface SendCoachGiftInput {
  memberId: string;
  itemKey: string;
  note: string;
  branch: string | null;
  demo?: boolean;
}

export interface SendCoachGiftResult {
  ok: boolean;
  error: string | null;
  left: number | null;
  label: string | null;
}

export function useSendCoachGift() {
  const qc = useQueryClient();
  return useMutation<SendCoachGiftResult, Error, SendCoachGiftInput>({
    mutationFn: async (i) => {
      if (i.demo) return { ok: true, error: null, left: 3, label: null };
      const { data, error } = await sb.rpc("coach_gift_send", {
        p_member: i.memberId,
        p_item_key: i.itemKey,
        p_note: i.note || null,
        p_branch: i.branch,
      });
      if (error) throw new Error(translateError(error));
      const o = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
      return {
        ok: o.ok === true,
        error: typeof o.error === "string" ? o.error : null,
        left: typeof o.left === "number" ? o.left : null,
        label: typeof o.label === "string" ? o.label : null,
      };
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [KEY] });
    },
  });
}

/** 캐릭터 스튜디오를 연 날 — 회원마다 하루 한 줄(열람 수). 실패해도 화면은 그대로 */
export async function logCharacterStudioView(): Promise<void> {
  try {
    await sb.rpc("log_character_studio_view", {});
  } catch {
    /* 기록이 안 돼도 스튜디오는 그대로 */
  }
}

/**
 * 링 카메라 — 「볼 수 있는 카메라가 있나」만 가볍게 (전체 메뉴 「링 카메라」 칸 · 2026-12-02 · 문서 64)
 *
 *   서버 ringcam_view — 볼 수 있는 지점의 카메라만 돌려준다(처음엔 대표님만). 사진은 받지 않는다.
 *   거절 · 함수 없음(옛 DB 미리보기) · 빈 목록이면 꺼진 것으로.
 *   카드 화면(RingCameraCard · sparringVideoService)을 첫 화면 묶음에 싣지 않으려고 따로 둔다.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export const useRingCamOn = (enabled: boolean): boolean => {
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ["ringcam", "on", user?.id ?? "anon"],
    enabled: enabled && !!user,
    staleTime: 300_000,
    retry: false,
    queryFn: async (): Promise<boolean> => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase.rpc as any)("ringcam_view", { _with_image: false });
      if (error || !data) return false;
      const cams = (data as { cameras?: unknown }).cameras;
      return Array.isArray(cams) && cams.length > 0;
    },
  });
  return enabled && data === true;
};

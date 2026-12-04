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

/**
 * 영상 찍기 — 우리 지점에 링 카메라가 있나(회원 · 코치님 모두 · 2026-12-03 밤 대표님 「영상 촬영 홈화면에도 있고 전체 화면에도 있고」)
 *   서버 sparvid_rec_on() — 읽기만 하는 가벼운 확인(승인된 회원 · 보호자 계정 아님 · 링 카메라 지점 = sparvid_self_status.available 과 같은 기준).
 *   12-04: 홈 · 전체 메뉴가 부를 때마다 촬영 자동 닫기(쓰기)까지 돌던 sparvid_self_status 대신(12/03 밤 DB 디스크 장애 뒤 · 문서 64).
 *   홈 「● 지금 찍기」 줄 · 전체 메뉴 「영상 찍기」 칸. 거절 · 함수 없음이면 꺼진 것으로. 5분 동안 다시 묻지 않는다.
 */
export const useRingRecOn = (enabled = true): boolean => {
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ["ringcam", "rec", user?.id ?? "anon"],
    enabled: enabled && !!user,
    staleTime: 300_000,
    retry: false,
    queryFn: async (): Promise<boolean> => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase.rpc as any)("sparvid_rec_on", {});
      if (error) return false;
      return data === true;
    },
  });
  return enabled && data === true;
};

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

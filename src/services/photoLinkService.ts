/**
 * 📩 출입문 사진 링크 문자 — 서버 부르기 (2026-12-22 · 문서 97)
 *   상태: DB face_link_status(그 지점 지도진 · 본사만 — 아니면 null)
 *   보내기: Edge face-photo-link { action: "send", member_id } → 링크 + 153OS 선릉 문자(밤이면 아침 8시)
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { normalizeFaceLinkStatus, type FaceLinkStatus } from "@/lib/photoLink";

export const FACE_LINK_KEY = ["face-link-status"] as const;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (name: string, args?: Record<string, unknown>) => (supabase as any).rpc(name, args);

export function useFaceLinkStatus(member: string | null | undefined) {
  return useQuery<FaceLinkStatus | null>({
    queryKey: [...FACE_LINK_KEY, member ?? "none"],
    enabled: !!member,
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await rpc("face_link_status", { p_member: member });
      return error ? null : normalizeFaceLinkStatus(data);
    },
  });
}

/** 보내고 나면 안내 글(「○○님께 사진 링크 문자를 예약했어요 · 1분 안에 가요」)을 돌려준다 */
export function useSendPhotoLink(member: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<string> => {
      const { data, error } = await supabase.functions.invoke("face-photo-link", { body: { action: "send", member_id: member } });
      if (error) throw new Error("인터넷 연결을 확인하고 다시 시도해 주세요");
      const d = data as { ok?: boolean; message?: string } | null;
      if (!d?.ok) throw new Error(d?.message || "문자를 보내지 못했어요");
      return d.message || "사진 링크 문자를 예약했어요";
    },
    onSettled: () => qc.invalidateQueries({ queryKey: [...FACE_LINK_KEY, member] }),
  });
}

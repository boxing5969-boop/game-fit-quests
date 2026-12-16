/**
 * 🥊 153운영본부 「복스로우 코치 지원」 칸 — 서버 boxraw_staff_entry() (2026-12-16 · 문서 92)
 *
 *   코치진(_strategy_staff)만 답을 받는다 — 내 지점 전용 링크(내 지점이 지금 회차에 있을 때) · 현황판을 볼 수 있는지.
 *   enabled 는 운영본부가 코치진으로 본 분만(회원은 서버에 묻지도 않는다). 서버에 함수가 없으면(옛 DB 미리보기) 칸을 그리지 않는다.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { parseBoxrawEntry, type BoxrawStaffEntry } from "@/lib/boxrawCoach";

export const BOXRAW_STAFF_KEY = ["boxraw", "staff-entry"] as const;

export const useBoxrawStaffEntry = (enabled: boolean) => {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...BOXRAW_STAFF_KEY, user?.id ?? "anon"],
    enabled: enabled && !!user,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async (): Promise<BoxrawStaffEntry | null> => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase.rpc as any)("boxraw_staff_entry");
      if (error) return null;
      return parseBoxrawEntry(data);
    },
  });
};

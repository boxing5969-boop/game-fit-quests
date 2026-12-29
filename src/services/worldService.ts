/**
 * 웰니스 월드 — 온라인 체육관 (2026-12-29 대표님 「시작」 · 문서 107)
 *
 *   월드 화면은 따로 사는 웹(WORLD_ORIGIN)이고, 앱은 문만 연다: 화면 가득 띄우고 로그인 표(access token)를 건네준다.
 *   그래서 카카오 · 구글 · 애플로 가입해 비밀번호가 없는 회원도 다시 로그인하지 않는다.
 *   누가 들어갈 수 있는지(대표님만 → 코치님까지 → 선릉역점 회원까지)는 서버 표 world_config 가 정한다 — 대표님이 월드 안 「대표님 칸」에서 바꾼다.
 */
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

/** 월드가 사는 주소 — 로그인 표는 이 주소로만 보낸다. (시험할 때만 VITE_WORLD_ORIGIN 으로 바꾼다) */
export const WORLD_ORIGIN: string = (import.meta.env.VITE_WORLD_ORIGIN as string | undefined) || "https://153world.pages.dev";

const CACHE_KEY = (uid: string) => `153world:on:${uid}`;
const readCache = (uid: string | undefined): boolean => {
  if (!uid) return false;
  try {
    return window.localStorage.getItem(CACHE_KEY(uid)) === "1";
  } catch {
    return false;
  }
};

/**
 * 전체 메뉴 「웰니스 월드」 칸 — 내가 지금 들어갈 수 있을 때만 (서버 보기 world_me.why 가 비어 있음).
 *   첫 화면 요청에 끼어들지 않게 6초 뒤에 한 번 묻고, 답은 이 기기에 적어 두어 다음에는 칸이 바로 보인다.
 *   표가 없거나(미리보기 옛 DB) 못 읽으면 꺼진 것으로.
 */
export const useWorldOn = (): boolean => {
  const { user } = useAuth();
  const [late, setLate] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setLate(true), 6000);
    return () => window.clearTimeout(t);
  }, []);
  const { data } = useQuery({
    queryKey: ["world", "on", user?.id ?? "anon"],
    enabled: late && !!user,
    staleTime: 60 * 60_000,
    retry: false,
    queryFn: async (): Promise<boolean> => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase.from as any)("world_me").select("why").maybeSingle();
      if (error) throw error; // 못 읽은 것을 「꺼짐」으로 기억하지 않는다
      const on = !!data && (data as { why: string | null }).why === null;
      try {
        if (on) window.localStorage.setItem(CACHE_KEY(user!.id), "1");
        else window.localStorage.removeItem(CACHE_KEY(user!.id));
      } catch {
        /* 저장이 막힌 기기 — 이번만 */
      }
      return on;
    },
  });
  return data ?? readCache(user?.id);
};

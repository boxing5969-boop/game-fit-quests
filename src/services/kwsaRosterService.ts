/**
 * 🤝 진흥회 신청자 관리 — 서버 부르기 (2026-12-08 대표님 「운영리포트에 생활체육진흥회사람들 신청했을때 링크 보내는 메뉴 … 총 20명 까지」
 *    · 「mou 패키지 … 브로제이에 자동으로 입력 해주는 기능도 같이 앱에」 · docs/features/80)
 *   Edge Function kwsa-roster — list · add · add_many(카톡 명단 한 번에 · 12/09) · check · send · auto_send · remove · broj_resolve · reg_resolve
 *   · photo_ask(코치 확인 사진 부탁 알림 · 12/10).
 *   누가 쓸 수 있는지(대표님 · 관리자 · 선릉 지점장)는 서버가 정한다. 바꾸는 요청은 새 명단을 같이 돌려준다.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { KwsaList, KwsaResult } from "../../supabase/functions/_shared/kwsaLink.ts";

export const KWSA_ROSTER_KEY = ["kwsa-roster"] as const;

async function call(body: Record<string, unknown>): Promise<KwsaResult | KwsaList> {
  const { data, error } = await supabase.functions.invoke("kwsa-roster", { body });
  if (error) throw new Error("인터넷 연결을 확인하고 다시 시도해 주세요");
  return data as KwsaResult | KwsaList;
}

/** 명단 + 진행 상태 — 회원관리 「할 일」 숫자도 이걸로 센다 */
export const useKwsaRoster = (enabled: boolean) =>
  useQuery({
    queryKey: KWSA_ROSTER_KEY,
    enabled,
    staleTime: 60_000,
    retry: 1,
    queryFn: async () => {
      const d = (await call({ action: "list" })) as KwsaList | KwsaResult;
      if (!d || d.ok !== true || !("rows" in d)) throw new Error(("message" in d && d.message) || "명단을 읽지 못했어요");
      return d;
    },
  });

export type KwsaAction =
  | { action: "add"; name: string; phone: string; gender: "남성" | "여성"; birth_date?: string; start_date: string; note?: string; auto_send: boolean }
  | {
      action: "add_many"; start_date: string; auto_send: boolean;
      items: { name: string; phone: string; gender: "남성" | "여성"; birth_date?: string; note?: string }[];
    }
  | { action: "send"; phone: string }
  | { action: "auto_send"; phone: string; on: boolean }
  | { action: "remove"; phone: string }
  | { action: "broj_resolve"; phone: string; order_id: string }
  | { action: "reg_resolve"; phone: string }
  | { action: "photo_ask"; phone: string };

/** 넣기 전 확인(한 번에 넣기 미리보기) — 이미 명단 · 기존 회원 · 앱 계정. 명단 캐시는 건드리지 않는다 */
export const useKwsaCheck = () =>
  useMutation({
    mutationFn: async (phones: string[]) => {
      const d = (await call({ action: "check", phones })) as KwsaResult;
      if (!d?.ok || !d.checks) throw new Error(d?.message || "기존 회원을 확인하지 못했어요");
      return d.checks;
    },
  });

/** 바꾸기 — 성공이든 아니든 서버가 준 새 명단으로 바로 바꾼다 */
export const useKwsaAction = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: KwsaAction) => (await call(body)) as KwsaResult,
    onSuccess: (res) => {
      if (res?.list) qc.setQueryData(KWSA_ROSTER_KEY, res.list);
      else void qc.invalidateQueries({ queryKey: KWSA_ROSTER_KEY });
    },
  });
};

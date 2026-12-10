/**
 * 153운영본부 · PT — 브로제이 로그기록 읽기 (2026-12-11, DB 20261211002706_broj_pt_logs.sql · ops_pt_broj_logs)
 *   대표님 · 지점장 = 지점 PT 회원 모두 / PT 위탁 코치 = 자기 PT 회원만(서버가 막는다).
 *   서버에 함수가 아직 없으면(PGRST202 — DB 적용 전 · 옛 DB 를 보는 preview-* 미리보기) 꺼진 것(off)으로 본다.
 *   예시 화면(`?demo=1`)은 서버를 부르지 않는다 — 예시 자료(buildPtBrojLogSample).
 *   묶기 · 표시는 src/lib/opsPtBrojLog.ts — 여기는 읽기만.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { translateError } from "@/lib/errorMessages";
import { buildPtBrojLogSample, normalizePtBrojLog, type PtBrojLogData } from "@/lib/opsPtBrojLog";
import { OPS_KEY } from "./opsService";

const kstToday = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (name: string, args?: Record<string, unknown>) => (supabase.rpc as any)(name, args);

type RpcError = { code?: string; message?: string } | null;
/** 서버에 함수가 없다 — DB 적용 전 · 옛 DB 미리보기 */
const isMissingFn = (e: RpcError) =>
  !!e && (e.code === "PGRST202" || e.code === "42883" || /could not find the function/i.test(e.message ?? ""));

export interface PtBrojLogOpts {
  enabled?: boolean;
  /** 예시 화면 — 서버를 부르지 않는다 */
  demo?: boolean;
  /** 며칠 치 (서버는 1~400) */
  days?: number;
}

export const useOpsPtBrojLogs = (
  branch: string | null | undefined,
  member: string | null | undefined,
  { enabled = true, demo = false, days = 60 }: PtBrojLogOpts = {},
) =>
  useQuery({
    queryKey: demo ? ([...OPS_KEY, "pt-broj-log", "demo"] as const) : ([...OPS_KEY, "pt-broj-log", branch, member, days] as const),
    enabled: demo ? enabled : enabled && !!branch && !!member,
    staleTime: demo ? Infinity : 60_000,
    retry: false,
    queryFn: async (): Promise<PtBrojLogData> => {
      if (demo) return buildPtBrojLogSample(kstToday());
      const { data, error } = await rpc("ops_pt_broj_logs", { p_branch: branch, p_member: member, p_days: days });
      if (error) {
        if (isMissingFn(error)) return { member_name: "", fetched_at: null, branch_fetched_at: null, rows: [], off: true };
        throw new Error(translateError(error, "브로제이 로그를 불러오지 못했어요"));
      }
      return normalizePtBrojLog(data);
    },
  });

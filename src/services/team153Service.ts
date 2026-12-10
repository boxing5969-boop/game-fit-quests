/**
 * 🥊 153 대표선수단 — 서버 읽기 · 쓰기 (2026-12-10 · lib/team153 · 문서 86)
 *   team153_me(내 자리 · 처음 열면 휴대폰 번호 + 생년월일이 같은 신청을 내 계정에 잇고, 입금 확인이면 칭호를 넣는다) ·
 *   team153_roster · team153_check_set · team153_pref_set / 운영진 team153_admin_list · team153_admin_link · team153_admin_autolink.
 *   캐시 키 접두어 "153team". 서버에 함수가 없으면(DB 적용 전 · 옛 DB 미리보기) 꺼진 것으로 — 홈 카드 · 메뉴 칸이 조용히 안 보인다.
 *   예시(demo)는 서버를 부르지 않는다.
 */
import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { translateError } from "@/lib/errorMessages";
import {
  TEAM153_DEMO_ADMIN,
  TEAM153_DEMO_ROSTER,
  TEAM153_OFF,
  normalizeChecks,
  normalizeTeam153Admin,
  normalizeTeam153Me,
  normalizeTeam153Roster,
  team153Demo,
  team153ErrorText,
  type GearChecks,
  type GearItemId,
  type GearState,
  type Team153Admin,
  type Team153DemoKind,
  type Team153Me,
  type Team153Roster,
} from "@/lib/team153";
import {
  TEAM153_JOURNEY_OFF,
  goalsToSave,
  growthErrorText,
  normalizeTeam153Journey,
  normalizeTeam153Tech,
  normalizeTeam153Techs,
  team153DemoJourney,
  team153DemoTechs,
  type TechStatus,
  type Team153Baseline,
  type Team153Journey,
  type Team153Tech,
  type Team153Techs,
} from "@/lib/team153Growth";

export const TEAM153_KEY = "153team";

/**
 * 대표선수단 화면(live) — 앱으로 돌아오면 숫자를 다시 받는다. 앱 전체 기본값은 창으로 돌아와도 다시 받지 않아서
 * 2026-12-10 대표님 화면에 15:22 에 받은 「입금 0명」이 15:51 까지 남았다(입금 처리는 15:26 · 「입금했는데 이렇게 나오네」).
 * 홈 카드 · 메뉴 칸(live 아님)은 1분이 지나면 다시 들어올 때 받는다.
 */
const LIVE_STALE_MS = 15_000;
const HOME_STALE_MS = 60_000;

/** 탭을 바꿀 때 — 15초가 지난 대표선수단 숫자만 다시 받는다(바로 전에 받은 것은 그대로) */
export function useTeam153RefreshStale() {
  const qc = useQueryClient();
  return useCallback(() => {
    void qc.refetchQueries({ queryKey: [TEAM153_KEY], type: "active", stale: true });
  }, [qc]);
}

// 생성된 타입에 아직 없는 함수 — 느슨한 클라이언트로
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;

// ── 새 칭호 축하 — 서버는 처음 넣을 때 한 번만 title_now 를 준다. 홈 · 화면 어디서 받았든 볼 때까지 남겨 둔다 ──
const NEW_TITLE_KEY = "153team:new-title";

export function hasNewTeamTitle(): boolean {
  try {
    return window.localStorage.getItem(NEW_TITLE_KEY) === "1";
  } catch {
    return false;
  }
}

export function clearNewTeamTitle(): void {
  try {
    window.localStorage.removeItem(NEW_TITLE_KEY);
  } catch {
    /* 저장소가 막힌 기기 — 넘어간다 */
  }
}

/** 내 자리 — 홈 카드 · 메뉴 칸 · 대표선수단 화면이 같은 캐시를 쓴다(요청 한 번) · live = 대표선수단 화면 */
export function useTeam153Me(enabled = true, demo: Team153DemoKind | null = null, live = false) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const key = [TEAM153_KEY, "me", demo ? `demo:${demo}` : (user?.id ?? "anon")];
  return useQuery<Team153Me>({
    queryKey: key,
    enabled: demo ? true : enabled && !!user,
    staleTime: live ? LIVE_STALE_MS : HOME_STALE_MS,
    refetchOnWindowFocus: live,
    retry: 0,
    queryFn: async () => {
      if (demo) return team153Demo(demo);
      const { data, error } = await sb.rpc("team153_me", { p_event: null });
      if (error) {
        // 처음부터 안 되면(함수 없음 · 옛 DB 미리보기) 꺼진 것으로. 받아 둔 숫자가 있으면 잠깐 끊긴 것 — 그 숫자를 그대로 둔다
        if (qc.getQueryData(key)) throw new Error(translateError(error));
        return TEAM153_OFF;
      }
      const me = normalizeTeam153Me(data);
      if (me.titleNow) {
        try {
          window.localStorage.setItem(NEW_TITLE_KEY, "1");
        } catch {
          /* 넘어간다 */
        }
      }
      return me;
    },
  });
}

/** 전체 메뉴 「대표선수단」 칸 — 켜져 있을 때만 */
export const useTeam153On = (): boolean => useTeam153Me(true).data?.on === true;

export function useTeam153Roster(enabled = true, demo = false, live = false) {
  const { user } = useAuth();
  return useQuery<Team153Roster>({
    queryKey: [TEAM153_KEY, "roster", demo ? "demo" : (user?.id ?? "anon")],
    enabled: demo ? true : enabled && !!user,
    staleTime: live ? LIVE_STALE_MS : HOME_STALE_MS,
    refetchOnWindowFocus: live,
    retry: 0,
    queryFn: async () => {
      if (demo) return TEAM153_DEMO_ROSTER;
      const { data, error } = await sb.rpc("team153_roster", { p_event: null });
      if (error) throw new Error(translateError(error));
      return normalizeTeam153Roster(data);
    },
  });
}

export interface Team153Result {
  ok: boolean;
  message: string;
}

/** 준비물 체크 — state 를 비우면 지움 · note 는 153에 맡길 때 사이즈 */
export function useTeam153Check(demo = false) {
  const qc = useQueryClient();
  return useMutation<
    Team153Result & { checks?: GearChecks },
    Error,
    { item: GearItemId; state: GearState | null; note?: string | null }
  >({
    mutationFn: async ({ item, state, note }) => {
      if (demo) return { ok: true, message: "저장했어요" };
      const { data, error } = await sb.rpc("team153_check_set", {
        p_event: null,
        p_item: item,
        p_state: state,
        p_note: note ?? null,
      });
      if (error) throw new Error(translateError(error));
      const o = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
      if (o.ok !== true) return { ok: false, message: team153ErrorText(String(o.error ?? "")) };
      return { ok: true, message: "저장했어요", checks: normalizeChecks(o.checks) };
    },
    onMutate: ({ item, state, note }) => {
      // 누르자마자 바뀌게 — 실패하면 다시 받아 온다
      qc.setQueriesData<Team153Me>({ queryKey: [TEAM153_KEY, "me"] }, (old) => {
        if (!old) return old;
        const checks = { ...old.checks };
        if (state) checks[item] = { state, note: note ?? null };
        else delete checks[item];
        return { ...old, checks };
      });
    },
    onSuccess: (r) => {
      if (r.ok && r.checks) {
        const checks = r.checks;
        qc.setQueriesData<Team153Me>({ queryKey: [TEAM153_KEY, "me"] }, (old) => (old ? { ...old, checks } : old));
      } else if (!r.ok && !demo) {
        qc.invalidateQueries({ queryKey: [TEAM153_KEY, "me"] });
      }
    },
    onError: () => {
      if (!demo) qc.invalidateQueries({ queryKey: [TEAM153_KEY, "me"] });
    },
  });
}

/** 명단 · TV 에서 내 이름 숨기기 */
export function useTeam153Hide(demo = false) {
  const qc = useQueryClient();
  return useMutation<Team153Result, Error, { hide: boolean }>({
    mutationFn: async ({ hide }) => {
      if (demo) return { ok: true, message: hide ? "숨겼어요" : "다시 보여요" };
      const { data, error } = await sb.rpc("team153_pref_set", { p_event: null, p_hide: hide });
      if (error) throw new Error(translateError(error));
      const o = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
      if (o.ok !== true) return { ok: false, message: team153ErrorText(String(o.error ?? "")) };
      return { ok: true, message: hide ? "숨겼어요" : "다시 보여요" };
    },
    onMutate: ({ hide }) => {
      qc.setQueriesData<Team153Me>({ queryKey: [TEAM153_KEY, "me"] }, (old) => (old ? { ...old, hide } : old));
    },
    onSettled: () => {
      if (demo) return;
      qc.invalidateQueries({ queryKey: [TEAM153_KEY] });
    },
  });
}

// ── 운영진 ───────────────────────────────────────────────────

export function useTeam153Admin(enabled = true, demo = false) {
  const { user } = useAuth();
  return useQuery<Team153Admin>({
    queryKey: [TEAM153_KEY, "admin", demo ? "demo" : (user?.id ?? "anon")],
    enabled: demo ? true : enabled && !!user,
    // 운영 탭에서만 쓴다 — 앱으로 돌아오면 다시 받는다
    staleTime: LIVE_STALE_MS,
    refetchOnWindowFocus: true,
    retry: 0,
    queryFn: async () => {
      if (demo) return TEAM153_DEMO_ADMIN;
      const { data, error } = await sb.rpc("team153_admin_list", { p_event: null });
      if (error) throw new Error(translateError(error));
      return normalizeTeam153Admin(data);
    },
  });
}

/** 신청 하나를 앱 계정에 잇기 · 끊기(user = null) — 같은 휴대폰 번호 계정만 */
export function useTeam153Link(demo = false) {
  const qc = useQueryClient();
  return useMutation<Team153Result, Error, { entryId: string; userId: string | null }>({
    mutationFn: async ({ entryId, userId }) => {
      if (demo) return { ok: true, message: userId ? "이었어요" : "끊었어요" };
      const { data, error } = await sb.rpc("team153_admin_link", { p_entry: entryId, p_user: userId });
      if (error) throw new Error(translateError(error));
      const o = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
      if (o.ok !== true) return { ok: false, message: team153ErrorText(String(o.error ?? "")) };
      const msg = !userId ? "끊었어요" : o.title_now === true ? "이었어요 · 칭호를 보냈어요" : "이었어요";
      return { ok: true, message: msg };
    },
    onSuccess: () => {
      if (!demo) qc.invalidateQueries({ queryKey: [TEAM153_KEY] });
    },
  });
}

/** 같은 번호 앱 계정이 하나뿐인 신청을 한 번에 잇고, 입금 확인된 대표선수에게 칭호를 넣는다 */
export function useTeam153AutoLink(demo = false) {
  const qc = useQueryClient();
  return useMutation<Team153Result, Error, void>({
    mutationFn: async () => {
      if (demo) return { ok: true, message: "1명을 이었어요" };
      const { data, error } = await sb.rpc("team153_admin_autolink", { p_event: null });
      if (error) throw new Error(translateError(error));
      const o = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
      if (o.ok !== true) return { ok: false, message: team153ErrorText(String(o.error ?? "")) };
      const linked = Number(o.linked ?? 0);
      const titles = Number(o.titles ?? 0);
      const parts = [linked > 0 ? `${linked}명을 이었어요` : "새로 이을 신청이 없어요"];
      if (titles > 0) parts.push(`칭호 ${titles}명`);
      return { ok: true, message: parts.join(" · ") };
    },
    onSuccess: () => {
      if (!demo) qc.invalidateQueries({ queryKey: [TEAM153_KEY] });
    },
  });
}

// ── 성장 여정 · 코치님 기술 (2차 1단계 · 2026-12-10 16:36 대표님 「1단계진행하자」) ──────────

/** 나의 목표 셋 · 출발선 마음 체크 — 서버에 함수가 없으면(DB 적용 전) 꺼진 것으로 */
export function useTeam153Journey(enabled = true, demo: Team153DemoKind | null = null, live = false) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const key = [TEAM153_KEY, "journey", demo ? `demo:${demo}` : (user?.id ?? "anon")];
  return useQuery<Team153Journey>({
    queryKey: key,
    enabled: demo ? true : enabled && !!user,
    staleTime: live ? LIVE_STALE_MS : HOME_STALE_MS,
    refetchOnWindowFocus: live,
    retry: 0,
    queryFn: async () => {
      if (demo) return team153DemoJourney(demo);
      const { data, error } = await sb.rpc("team153_journey_me", { p_event: null });
      if (error) {
        if (qc.getQueryData(key)) throw new Error(translateError(error));
        return TEAM153_JOURNEY_OFF;
      }
      return normalizeTeam153Journey(data);
    },
  });
}

/** 성공이면 value, 아니면 message(이 저장소는 strictNullChecks 가 꺼져 있어 ok 로 좁히지 않고 두 칸을 늘 둔다) */
interface GrowthResult<T> {
  ok: boolean;
  value: T | null;
  message: string;
}
const okR = <T,>(value: T): GrowthResult<T> => ({ ok: true, value, message: "" });
const failR = <T,>(code: string): GrowthResult<T> => ({ ok: false, value: null, message: growthErrorText(code) });

const growthReply = (data: unknown): Record<string, unknown> =>
  (data && typeof data === "object" ? data : {}) as Record<string, unknown>;

export function useTeam153GoalsSet(demo = false) {
  const qc = useQueryClient();
  return useMutation<GrowthResult<string[]>, Error, readonly string[]>({
    mutationFn: async (list) => {
      const goals = goalsToSave(list);
      if (demo) return okR(goals);
      const { data, error } = await sb.rpc("team153_goals_set", { p_event: null, p_goals: goals });
      if (error) throw new Error(translateError(error));
      const o = growthReply(data);
      if (o.ok !== true) return failR(String(o.error ?? ""));
      return okR(normalizeTeam153Journey({ ok: true, on: true, goals: o.goals }).goals);
    },
    onSuccess: (r) => {
      if (!r.ok) return;
      qc.setQueriesData<Team153Journey>({ queryKey: [TEAM153_KEY, "journey"] }, (old) => (old ? { ...old, goals: r.value } : old));
    },
  });
}

export function useTeam153BaselineSet(demo = false) {
  const qc = useQueryClient();
  return useMutation<GrowthResult<Team153Baseline>, Error, { conf: number; worry: number }>({
    mutationFn: async ({ conf, worry }) => {
      if (demo) {
        const at = new Date().toISOString();
        return okR<Team153Baseline>({ conf, worry, at, updated: at });
      }
      const { data, error } = await sb.rpc("team153_baseline_set", { p_event: null, p_conf: conf, p_worry: worry });
      if (error) throw new Error(translateError(error));
      const o = growthReply(data);
      if (o.ok !== true) return failR(String(o.error ?? ""));
      const b = normalizeTeam153Journey({ ok: true, on: true, baseline: o.baseline }).baseline;
      return b ? okR(b) : failR<Team153Baseline>("");
    },
    onSuccess: (r) => {
      if (!r.ok) return;
      qc.setQueriesData<Team153Journey>({ queryKey: [TEAM153_KEY, "journey"] }, (old) => (old ? { ...old, baseline: r.value } : old));
    },
  });
}

/** 코치님 기술 — 회원은 켜진 것 · 코치님은 내 것도 · 대표님 · 관리자는 전부 */
export function useTeam153Techs(enabled = true, demo: Team153DemoKind | null = null) {
  const { user } = useAuth();
  return useQuery<Team153Techs>({
    queryKey: [TEAM153_KEY, "techs", demo ? `demo:${demo}` : (user?.id ?? "anon")],
    enabled: demo ? true : enabled && !!user,
    staleTime: LIVE_STALE_MS,
    refetchOnWindowFocus: true,
    retry: 0,
    queryFn: async () => {
      if (demo) return team153DemoTechs(demo === "staff");
      const { data, error } = await sb.rpc("team153_techs", { p_event: null });
      if (error) throw new Error(translateError(error));
      return normalizeTeam153Techs(data);
    },
  });
}

export interface TechDraft {
  id: string | null;
  title: string;
  why: string;
  drill: string;
  check: string;
}

const patchTechs = (qc: ReturnType<typeof useQueryClient>, fn: (list: Team153Tech[]) => Team153Tech[]) =>
  qc.setQueriesData<Team153Techs>({ queryKey: [TEAM153_KEY, "techs"] }, (old) => (old ? { ...old, techs: fn(old.techs) } : old));

export function useTeam153TechSave(demo = false) {
  const qc = useQueryClient();
  return useMutation<GrowthResult<Team153Tech>, Error, TechDraft>({
    mutationFn: async (d) => {
      if (demo) {
        return okR<Team153Tech>({
            id: d.id ?? `demo-${Date.now()}`,
            title: d.title.trim(),
            why: d.why.trim(),
            drill: d.drill.trim(),
            check: d.check.trim() || null,
            status: "draft",
            mine: true,
            authorName: "나",
            authorAvatar: null,
            updatedAt: new Date().toISOString(),
        });
      }
      const { data, error } = await sb.rpc("team153_tech_save", {
        p_event: null,
        p_id: d.id,
        p_title: d.title,
        p_why: d.why,
        p_drill: d.drill,
        p_check: d.check || null,
      });
      if (error) throw new Error(translateError(error));
      const o = growthReply(data);
      if (o.ok !== true) return failR(String(o.error ?? ""));
      const t = normalizeTeam153Tech(o.tech);
      return t ? okR(t) : failR<Team153Tech>("");
    },
    onSuccess: (r) => {
      if (!r.ok) return;
      patchTechs(qc, (list) => (list.some((x) => x.id === r.value.id) ? list.map((x) => (x.id === r.value.id ? r.value : x)) : [...list, r.value]));
      if (!demo) qc.invalidateQueries({ queryKey: [TEAM153_KEY, "techs"] });
    },
  });
}

export function useTeam153TechSet(demo = false) {
  const qc = useQueryClient();
  return useMutation<GrowthResult<TechStatus>, Error, { id: string; status: TechStatus }>({
    mutationFn: async ({ id, status }) => {
      if (demo) return okR(status);
      const { data, error } = await sb.rpc("team153_tech_set", { p_id: id, p_status: status });
      if (error) throw new Error(translateError(error));
      const o = growthReply(data);
      if (o.ok !== true) return failR(String(o.error ?? ""));
      return okR(status);
    },
    onSuccess: (r, { id }) => {
      if (!r.ok) return;
      patchTechs(qc, (list) => list.map((x) => (x.id === id ? { ...x, status: r.value } : x)));
      if (!demo) qc.invalidateQueries({ queryKey: [TEAM153_KEY, "techs"] });
    },
  });
}

export function useTeam153TechDelete(demo = false) {
  const qc = useQueryClient();
  return useMutation<GrowthResult<string>, Error, string>({
    mutationFn: async (id) => {
      if (demo) return okR(id);
      const { data, error } = await sb.rpc("team153_tech_delete", { p_id: id });
      if (error) throw new Error(translateError(error));
      const o = growthReply(data);
      if (o.ok !== true) return failR(String(o.error ?? ""));
      return okR(id);
    },
    onSuccess: (r) => {
      if (!r.ok) return;
      patchTechs(qc, (list) => list.filter((x) => x.id !== r.value));
      if (!demo) qc.invalidateQueries({ queryKey: [TEAM153_KEY, "techs"] });
    },
  });
}

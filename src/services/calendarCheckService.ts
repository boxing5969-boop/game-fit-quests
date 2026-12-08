/**
 * ✅ 운동 달력 2-1단계 — 서버 함수 감싸기 (DB 20261112211833_calendar_checks_stage21.sql)
 *   get_my_calendar · set_my_check_item · remove_my_check_item · set_my_check_done · set_my_day_sticker
 *   서버 함수가 아직 없거나(적용 전 · 옛 DB 미리보기) 막히면 꺼진 것으로 본다 — 달력은 지금 그대로(운동 약속과 같은 결).
 *   캐시 키는 "153cal2" 로 시작 — 한 줄 쓰기 · 응원 보내기를 마치면 이 키를 다시 읽는다. 계산 · 글은 src/lib/calendarChecks.ts.
 *   (2-2 · DB 20261113001417_calendar_stage22.sql) get_my_calendar 가 153 일정 · 저요 한 모집 · 저녁 독려도 함께 보낸다 ·
 *   저녁 독려 켜기 · 끄기 = set_my_calendar_prefs (useSetCalendarNudge).
 *   (2-3 · DB 20261113012729_calendar_stage23.sql) get_my_calendar 가 그날 한 일 · 코치 한마디 · 기념일 · 153 D-day 도 함께 보낸다 ·
 *   목표일 정하기 · 빼기 = set_my_goal_day · remove_my_goal_day (useSaveGoalDay · useRemoveGoalDay — 글 · 검사는 lib/calendarMarks.ts).
 *   (2-4 · DB 20261113111423_calendar_stage24.sql) get_my_calendar 가 주간 돌아보기 알림(recap) · 운동 짝꿍(partner)도 함께 보낸다 ·
 *   일요일 주간 돌아보기 알림 켜기 · 끄기 = set_my_weekly_recap (useSetWeeklyRecap).
 *   (3-4 · DB 20261114005029_calendar_stage34.sql) 주 n번 = set_my_check_goal(체크를 저장한 뒤 한 번 더) ·
 *   나만의 체크 시트의 이번 주 · 이어 간 주 · 할 일 = get_my_habits (useMyHabits — 캐시 키 "153habits", 달력 키와 따로) ·
 *   마감 있는 할 일 = set_my_todo · set_my_todo_done · remove_my_todo (useSaveTodo · useSetTodoDone · useRemoveTodo).
 *   함수가 없는 DB 면 습관은 꺼짐(시트는 예전 그대로) · 주 n번 저장은 '아직 쓸 수 없어요'.
 *   (3-5 · DB 20261114101236_calendar_stage35.sql) 내 일정 · 기념일 = set_my_cal_event · remove_my_cal_event (useSaveMyEvent ·
 *   useRemoveMyEvent) · 검색 = search_my_calendar (useCalendarSearch) · 캘린더 켜고 끄기 · 리그 테마 = set_my_calendar_view
 *   (useSetCalendarView — 누르는 순간 바뀌고 실패하면 되돌림). 글 · 검사는 lib/memberEvents.ts.
 *   (업무 체크 · 2026-11-26 · DB 20261126125548_member_check_work.sql) 새 업무 체크만 set_my_check_item 에 p_kind:'work' 를 더 보낸다
 *   (운동 · 고치기는 예전 부름 그대로) · get_my_calendar 항목의 kind 로 운동 · 업무를 가른다(없으면 운동).
 *   (스케줄러 · 2026-12-08 · DB 20261208103554_member_check_schedule.sql) 저장 = set_my_check_item p_schedule 한 번(매월 · 하루만 · 기간 ·
 *   주 n번 · 알림) — 옛 서버면 예전 부름 · 하루만 날짜 옮기기 move_my_check_day · 순서 set_my_check_order.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { translateError } from "@/lib/errorMessages";
import {
  CAL_OFF,
  applyDone,
  applySticker,
  checkGoalOf,
  checkItemPayload,
  checkItemSchedulePayload,
  needsScheduleServer,
  normalizeCalendar,
  type CalState,
  type CheckItemDraft,
  type StickerKey,
} from "@/lib/calendarChecks";
import { HABITS_OFF, applyTodoDone, normalizeHabits, todoPayload, type Habits } from "@/lib/memberHabits";
import { goalPayload, learnActs, normalizeDdays, type GoalDraft } from "@/lib/calendarMarks";
import { SEARCH_OFF, normalizeCalSearch, type CalSearch, type CalView, type MyScope } from "@/lib/memberEvents";
import { fetchGrowthCheck } from "@/services/growthStage2Service";

export const CAL2_KEY = ["153cal2"] as const;
/** (3-4) 나만의 체크 시트 — 이번 주 · 이어 간 주 · 할 일 (달력 캐시와 모양이 달라 따로) */
export const HABITS_KEY = ["153habits"] as const;

type RpcError = { code?: string; message?: string } | null;
const isMissingFn = (e: RpcError) => !!e && (e.code === "PGRST202" || e.code === "42883" || /could not find the function/i.test(e.message ?? ""));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (name: string, args?: Record<string, unknown>) => (supabase as any).rpc(name, args);

/** 보이는 날짜(달력 한 화면)의 체크 · 한 줄 · 스티커 + 나만의 체크 — 승인 전 계정 · 함수 없음이면 꺼짐 */
export function useMyCalendar(from: string | null, to: string | null, enabled = true) {
  const { user } = useAuth();
  return useQuery<CalState>({
    queryKey: [...CAL2_KEY, user?.id ?? "anon", from, to],
    enabled: enabled && !!user?.id && !!from && !!to,
    staleTime: 60_000,
    retry: false,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      // get_my_calendar 는 고치지 않는다 — 같은 달력에 얹는 일은 여기 Promise.all 에 한 칸씩 더한다(함수가 없거나 실패하면 그대로).
      //   (2026-11-17) 영상으로 배우기 한 날 — my_learn_days 를 같이 받아 그날 한 일에 합친다
      //   (2026-11-17) 오늘의 1분 성장 2단계 — 읽은 날은 get_my_growth 로 받아 붙인다(켠 지점 회원이 아니면 null)
      const [cal, learn, growth] = await Promise.all([
        rpc("get_my_calendar", { p_from: from, p_to: to }),
        rpc("my_learn_days", { p_from: from, p_to: to }).then(
          (r: { data: unknown; error: RpcError }) => (r.error ? [] : learnActs(r.data)),
          () => [],
        ),
        from && to ? fetchGrowthCheck(user?.id, from, to) : Promise.resolve(null),
      ]);
      if (cal.error) return CAL_OFF;
      const base = normalizeCalendar(cal.data);
      const state = learn.length && base.on ? { ...base, acts: [...base.acts, ...learn] } : base;
      return state.on && growth ? { ...state, growth } : state;
    },
  });
}

/** 같은 사람의 달력 캐시를 모두 고친다 (보이는 범위가 여러 개일 수 있어서) */
function patchAll(qc: ReturnType<typeof useQueryClient>, fn: (s: CalState) => CalState) {
  for (const [key, val] of qc.getQueriesData<CalState>({ queryKey: CAL2_KEY })) {
    if (val?.on) qc.setQueryData(key, fn(val));
  }
}

/** 나만의 체크 했어요 · 취소 — 누르는 순간 바로 보이고, 실패하면 되돌린다 */
export function useSetCheckDone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { day: string; itemId: string; done: boolean }) => {
      const { error } = await rpc("set_my_check_done", { p_day: v.day, p_item: v.itemId, p_done: v.done });
      if (error) throw new Error(translateError(error, "체크를 저장하지 못했어요"));
    },
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: CAL2_KEY });
      const snapshot = qc.getQueriesData<CalState>({ queryKey: CAL2_KEY });
      patchAll(qc, (s) => applyDone(s, v.day, v.itemId, v.done));
      return { snapshot };
    },
    onError: (_e, _v, ctx) => {
      for (const [key, val] of ctx?.snapshot ?? []) qc.setQueryData(key, val);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: CAL2_KEY });
      void qc.invalidateQueries({ queryKey: HABITS_KEY });
    },
  });
}

/** 그날 기분 스티커 (null = 빼기) */
export function useSetDaySticker() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { day: string; sticker: StickerKey | null }) => {
      const { error } = await rpc("set_my_day_sticker", { p_day: v.day, p_sticker: v.sticker });
      if (error) throw new Error(translateError(error, "스티커를 저장하지 못했어요"));
    },
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: CAL2_KEY });
      const snapshot = qc.getQueriesData<CalState>({ queryKey: CAL2_KEY });
      patchAll(qc, (s) => applySticker(s, v.day, v.sticker));
      return { snapshot };
    },
    onError: (_e, _v, ctx) => {
      for (const [key, val] of ctx?.snapshot ?? []) qc.setQueryData(key, val);
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: CAL2_KEY }),
  });
}

/**
 * 나만의 체크 만들기 · 고치기 (3개까지) — (3-4) 저장한 뒤 주 n번을 맞춘다(set_my_check_goal).
 *   새로 만들 때는 저장 전 목록(prevIds)에 없던 항목이 새 항목. 주 n번 · 매일이면 요일은 비워서 보낸다(lib checkItemPayload).
 *   예전 항목에 주 n번이 없었고 지금도 아니면(hadGoal=false) 두 번째 부름은 하지 않는다.
 */
export function useSaveCheckItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { draft: CheckItemDraft; id?: string | null; prevIds?: readonly string[]; hadGoal?: boolean }) => {
      // (12/08 스케줄러) 새 서버 = 언제? · 기간 · 알림 · 주 n번을 한 번에(p_schedule). 옛 서버면 아래 예전 부름으로.
      const sched = await rpc("set_my_check_item", checkItemSchedulePayload(v.draft, v.id));
      if (!sched.error) return;
      if (!isMissingFn(sched.error)) throw new Error(translateError(sched.error, "잠시 뒤 다시 해 주세요"));
      if (needsScheduleServer(v.draft)) throw new Error("매월 · 하루만 · 기간 · 알림은 잠시 뒤에 쓸 수 있어요");
      const { data, error } = await rpc("set_my_check_item", checkItemPayload(v.draft, v.id));
      if (error) {
        // (업무 체크) 업무 칸이 아직 없는 DB(옛 미리보기) — 운동 체크는 예전 부름이라 그대로 된다
        if (isMissingFn(error) && v.draft.kind === "work") throw new Error("업무 체크는 아직 쓸 수 없어요 — 잠시 뒤 다시 해 주세요");
        throw new Error(translateError(error, "잠시 뒤 다시 해 주세요"));
      }
      const goal = checkGoalOf(v.draft);
      if (goal == null && !v.hadGoal) return;
      let id = v.id ?? null;
      if (!id) {
        const prev = new Set(v.prevIds ?? []);
        const items = Array.isArray((data as { items?: unknown[] } | null)?.items) ? ((data as { items: Array<{ id?: string }> }).items) : [];
        id = items.map((i) => i.id).find((x): x is string => !!x && !prev.has(x)) ?? null;
      }
      if (!id) return;
      const r = await rpc("set_my_check_goal", { p_id: id, p_goal: goal });
      if (r.error) {
        if (isMissingFn(r.error)) {
          if (goal != null) throw new Error("주 n번은 아직 쓸 수 없어요 — 요일로 정해 주세요");
          return;
        }
        throw new Error(translateError(r.error, "잠시 뒤 다시 해 주세요"));
      }
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: CAL2_KEY });
      void qc.invalidateQueries({ queryKey: HABITS_KEY });
    },
  });
}

/** (3-4) 나만의 체크 시트 — 체크마다 이번 주 · 이어 가는 주 · 가장 길게 + 마감 있는 할 일 (함수 없음 · 승인 전 = 꺼짐) */
export function useMyHabits(enabled = true) {
  const { user } = useAuth();
  return useQuery<Habits>({
    queryKey: [...HABITS_KEY, user?.id ?? "anon"],
    enabled: enabled && !!user?.id,
    staleTime: 30_000,
    retry: false,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const { data, error } = await rpc("get_my_habits");
      if (error) return HABITS_OFF;
      return normalizeHabits(data);
    },
  });
}

const invalidateBoth = (qc: ReturnType<typeof useQueryClient>) => {
  void qc.invalidateQueries({ queryKey: CAL2_KEY });
  void qc.invalidateQueries({ queryKey: HABITS_KEY });
};

/** (3-4) 할 일 넣기 · 고치기 */
export function useSaveTodo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { title: string; due: string; id?: string | null }) => {
      const { error } = await rpc("set_my_todo", todoPayload(v.title, v.due, v.id));
      if (error) throw new Error(translateError(error, "잠시 뒤 다시 해 주세요"));
    },
    onSettled: () => invalidateBoth(qc),
  });
}

/** (3-4) 할 일 끝냈어요 · 되돌리기 — 누르는 순간 바뀌고 실패하면 되돌린다 */
export function useSetTodoDone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; done: boolean; today: string }) => {
      const { error } = await rpc("set_my_todo_done", { p_id: v.id, p_done: v.done });
      if (error) throw new Error(translateError(error, "잠시 뒤 다시 해 주세요"));
    },
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: HABITS_KEY });
      await qc.cancelQueries({ queryKey: CAL2_KEY });
      const habits = qc.getQueriesData<Habits>({ queryKey: HABITS_KEY });
      const cals = qc.getQueriesData<CalState>({ queryKey: CAL2_KEY });
      for (const [key, val] of habits) if (val?.on) qc.setQueryData(key, applyTodoDone(val, v.id, v.done, v.today));
      patchAll(qc, (s) => ({ ...s, todos: s.todos.map((t) => (t.id === v.id ? { ...t, done: v.done } : t)) }));
      return { habits, cals };
    },
    onError: (_e, _v, ctx) => {
      for (const [key, val] of ctx?.habits ?? []) qc.setQueryData(key, val);
      for (const [key, val] of ctx?.cals ?? []) qc.setQueryData(key, val);
    },
    onSettled: () => invalidateBoth(qc),
  });
}

/** (3-4) 할 일 빼기 (지우지 않고) */
export function useRemoveTodo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await rpc("remove_my_todo", { p_id: id });
      if (error) throw new Error(translateError(error, "잠시 뒤 다시 해 주세요"));
    },
    onSettled: () => invalidateBoth(qc),
  });
}

/** 나만의 체크 빼기 (지난 날 기록은 그대로) */
export function useRemoveCheckItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await rpc("remove_my_check_item", { p_id: id });
      if (error) throw new Error(translateError(error, "체크를 빼지 못했어요"));
    },
    onSuccess: () => invalidateBoth(qc),
  });
}

/** (12/08 스케줄러) 하루만 체크 날짜 옮기기 — 「내일로」 · 지난 하루만을 오늘로 */
export function useMoveCheckDay() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; day: string }) => {
      const { error } = await rpc("move_my_check_day", { p_id: v.id, p_day: v.day });
      if (error) throw new Error(isMissingFn(error) ? "잠시 뒤에 쓸 수 있어요" : translateError(error, "잠시 뒤 다시 해 주세요"));
    },
    onSettled: () => invalidateBoth(qc),
  });
}

/** (12/08 스케줄러) 체크 순서 — 한 종류의 목록 순서 그대로 */
export function useSetCheckOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ids: readonly string[]) => {
      const { error } = await rpc("set_my_check_order", { p_ids: ids });
      if (error) throw new Error(isMissingFn(error) ? "잠시 뒤에 쓸 수 있어요" : translateError(error, "잠시 뒤 다시 해 주세요"));
    },
    onSettled: () => invalidateBoth(qc),
  });
}

/** (2-3) 목표일 정하기 · 고치기 (내일부터 2년 안 · 3개까지) — 답 = 새 D-day 목록, 달력 캐시에 바로 넣고 다시 읽는다 */
export function useSaveGoalDay() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { draft: GoalDraft; id?: string | null }) => {
      const { data, error } = await rpc("set_my_goal_day", goalPayload(v.draft, v.id));
      if (error) throw new Error(translateError(error, "목표일을 저장하지 못했어요"));
      return normalizeDdays(data);
    },
    onSuccess: (ddays) => {
      patchAll(qc, (s) => ({ ...s, ddays }));
      void qc.invalidateQueries({ queryKey: CAL2_KEY });
    },
  });
}

/** (2-3) 목표일 빼기 (지우지 않고) */
export function useRemoveGoalDay() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await rpc("remove_my_goal_day", { p_id: id });
      if (error) throw new Error(translateError(error, "목표일을 빼지 못했어요"));
      return normalizeDdays(data);
    },
    onSuccess: (ddays) => {
      patchAll(qc, (s) => ({ ...s, ddays }));
      void qc.invalidateQueries({ queryKey: CAL2_KEY });
    },
  });
}

/** (2-4) 일요일 주간 돌아보기 알림 켜기 · 끄기 — 누르는 순간 바뀌고 실패하면 되돌린다 */
export function useSetWeeklyRecap() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (on: boolean) => {
      const { error } = await rpc("set_my_weekly_recap", { p_on: on });
      if (error) throw new Error(translateError(error, "알림 설정을 저장하지 못했어요"));
    },
    onMutate: async (on) => {
      await qc.cancelQueries({ queryKey: CAL2_KEY });
      const snapshot = qc.getQueriesData<CalState>({ queryKey: CAL2_KEY });
      patchAll(qc, (s) => ({ ...s, recap: { ...s.recap, on } }));
      return { snapshot };
    },
    onError: (_e, _v, ctx) => {
      for (const [key, val] of ctx?.snapshot ?? []) qc.setQueryData(key, val);
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: CAL2_KEY }),
  });
}

/** (2-2) 저녁 독려 켜기 · 끄기 — 누르는 순간 바뀌고 실패하면 되돌린다 */
export function useSetCalendarNudge() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (on: boolean) => {
      const { error } = await rpc("set_my_calendar_prefs", { p_evening_nudge: on });
      if (error) throw new Error(translateError(error, "알림 설정을 저장하지 못했어요"));
    },
    onMutate: async (on) => {
      await qc.cancelQueries({ queryKey: CAL2_KEY });
      const snapshot = qc.getQueriesData<CalState>({ queryKey: CAL2_KEY });
      patchAll(qc, (s) => ({ ...s, nudge: { ...s.nudge, on } }));
      return { snapshot };
    },
    onError: (_e, _v, ctx) => {
      for (const [key, val] of ctx?.snapshot ?? []) qc.setQueryData(key, val);
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: CAL2_KEY }),
  });
}

/** (3-5) 내 일정 · 기념일 넣기 · 고치기 — p = lib/memberEvents myEventPayload */
export function useSaveMyEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: Record<string, unknown>) => {
      const { data, error } = await rpc("set_my_cal_event", { p });
      if (error) {
        if (isMissingFn(error)) throw new Error("내 일정은 아직 쓸 수 없어요 — 곧 열려요");
        throw new Error(translateError(error, "잠시 뒤 다시 해 주세요"));
      }
      return (data as { id?: string } | null)?.id ?? null;
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: CAL2_KEY });
      void qc.invalidateQueries({ queryKey: ["153calsearch"] });
    },
  });
}

/** (3-5) 내 일정 빼기 — 이 날만(반복 · 음력 기념일) · 이후 모두(반복) · 전체 (지우지 않고) */
export function useRemoveMyEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; scope: MyScope; date?: string | null }) => {
      const { error } = await rpc("remove_my_cal_event", { p_id: v.id, p_scope: v.scope, p_date: v.date ?? null });
      if (error) throw new Error(translateError(error, "잠시 뒤 다시 해 주세요"));
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: CAL2_KEY });
      void qc.invalidateQueries({ queryKey: ["153calsearch"] });
    },
  });
}

/** (3-5) 검색 — 내 일정(이름 · 장소 · 메모) + 내 한 줄 글 · 함수가 없는 DB 면 꺼짐 */
export function useCalendarSearch(q: string | null) {
  const { user } = useAuth();
  return useQuery<CalSearch>({
    // 달력 캐시(CAL2_KEY)와 모양이 달라 따로 — patchAll 이 검색 결과를 달력으로 고치지 않게
    queryKey: ["153calsearch", user?.id ?? "anon", q],
    enabled: !!user?.id && !!q,
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await rpc("search_my_calendar", { p_q: q });
      if (error) {
        if (isMissingFn(error)) return SEARCH_OFF;
        throw new Error(translateError(error, "잠시 뒤 다시 해 주세요"));
      }
      return normalizeCalSearch(data);
    },
  });
}

/** (3-5) 캘린더 켜고 끄기 · 리그 테마 — 누르는 순간 바뀌고 실패하면 되돌린다 */
export function useSetCalendarView() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (view: CalView) => {
      const { error } = await rpc("set_my_calendar_view", { p_cals_off: view.off, p_theme: view.theme });
      if (error) throw new Error(translateError(error, "잠시 뒤 다시 해 주세요"));
    },
    onMutate: async (view) => {
      await qc.cancelQueries({ queryKey: CAL2_KEY });
      const snapshot = qc.getQueriesData<CalState>({ queryKey: CAL2_KEY });
      patchAll(qc, (s) => ({ ...s, view }));
      return { snapshot };
    },
    onError: (_e, _v, ctx) => {
      for (const [key, val] of ctx?.snapshot ?? []) qc.setQueryData(key, val);
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: CAL2_KEY }),
  });
}

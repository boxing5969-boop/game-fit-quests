/**
 * 🥊 153 대표선수단 「모임 공지」 — 서버 읽기 · 쓰기 (2026-12-30 대표님 「대회 메뉴에 코치님이 모임 공지 올릴수있는 기능 만들어줘」 · lib/team153Meet · 문서 86)
 *   team153_meet_list(신청 회원 · 코치진만) · 코치진 team153_meet_save · team153_meet_set · team153_meet_nudge / 신청 회원 team153_meet_answer.
 *   캐시 키 접두어 "153team" — 탭을 바꾸거나 앱으로 돌아오면 다른 대표선수단 숫자와 같이 새로 받는다.
 *   서버에 함수가 없으면(DB 적용 전 · 옛 DB 미리보기) 꺼진 것으로 두고, 그 밖의 오류는 화면에 알린다(공지를 못 받은 채 「없어요」로 보이지 않게).
 *   예시(demo)는 서버를 부르지 않고 화면에서만 바뀐다.
 */
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { translateError } from "@/lib/errorMessages";
import type { Team153DemoKind } from "@/lib/team153";
import {
  TEAM_MEETS_OFF,
  demoSavedMeet,
  homeMeet,
  meetErrorText,
  normalizeMeet,
  normalizeMeets,
  sentOf,
  team153DemoMeets,
  withMyAnswer,
  type MeetAnswer,
  type MeetArgs,
  type MeetSent,
  type MeetStatus,
  type TeamMeet,
  type TeamMeets,
} from "@/lib/team153Meet";
import { TEAM153_KEY, useTeam153Me } from "@/services/team153Service";

const MEETS = "meets";
const LIVE_STALE_MS = 15_000;
const HOME_STALE_MS = 60_000;

// 생성된 타입에 아직 없는 함수 — 느슨한 클라이언트로
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;

const noFunction = (error: unknown): boolean => {
  const code = String((error as { code?: unknown } | null)?.code ?? "");
  return code === "PGRST202" || code === "42883";
};

/** 모임 목록 — 대회를 신청한 회원 · 코치진만 enabled 로 부른다 · live = 대표선수단 화면 */
export function useTeam153Meets(enabled = true, demo: Team153DemoKind | null = null, live = false) {
  const { user } = useAuth();
  return useQuery<TeamMeets>({
    queryKey: [TEAM153_KEY, MEETS, demo ? `demo:${demo}` : (user?.id ?? "anon")],
    enabled: demo ? true : enabled && !!user,
    // 예시는 눌러 본 것이 그대로 남게 다시 만들지 않는다
    staleTime: demo ? Infinity : live ? LIVE_STALE_MS : HOME_STALE_MS,
    refetchOnWindowFocus: live && !demo,
    retry: 0,
    queryFn: async () => {
      if (demo) return team153DemoMeets(demo);
      const { data, error } = await sb.rpc("team153_meet_list", { p_event: null });
      if (error) {
        if (noFunction(error)) return TEAM_MEETS_OFF;
        throw new Error(translateError(error));
      }
      return normalizeMeets(data);
    },
  });
}

/** 전체 메뉴 「대표선수단」 칸의 빨간 점 — 대회 신청 회원에게 답을 기다리는 모임이 있을 때만(다른 회원은 부르지 않는다) */
export function useTeam153MeetDot(): boolean {
  const { data: me } = useTeam153Me(true);
  const { data } = useTeam153Meets(!!me?.on && !!me.entry);
  return homeMeet(data)?.waits === true;
}

const patchMeets = (qc: QueryClient, id: string, fn: (m: TeamMeet) => TeamMeet) =>
  qc.setQueriesData<TeamMeets>({ queryKey: [TEAM153_KEY, MEETS] }, (old) =>
    old ? { ...old, meets: old.meets.map((m) => (m.id === id ? fn(m) : m)) } : old,
  );

const putMeet = (qc: QueryClient, meet: TeamMeet) =>
  qc.setQueriesData<TeamMeets>({ queryKey: [TEAM153_KEY, MEETS] }, (old) =>
    old
      ? { ...old, meets: old.meets.some((m) => m.id === meet.id) ? old.meets.map((m) => (m.id === meet.id ? meet : m)) : [...old.meets, meet] }
      : old,
  );

const DEMO_SENT: MeetSent = { told: 5, push: 2, quiet: false, failed: false };

const cachedMeet = (qc: QueryClient, demo: Team153DemoKind, id: string): TeamMeet | null =>
  qc.getQueryData<TeamMeets>([TEAM153_KEY, MEETS, `demo:${demo}`])?.meets.find((m) => m.id === id) ?? null;

export interface MeetResult {
  ok: boolean;
  /** 안 됐을 때 회원 말 */
  message: string;
  meet: TeamMeet | null;
  /** 알림을 보낸 일이면 몇 명에게 */
  sent: MeetSent | null;
}

const fail = (code: string): MeetResult => ({ ok: false, message: meetErrorText(code), meet: null, sent: null });
const done = (meet: TeamMeet | null, sent: MeetSent | null = null): MeetResult => ({ ok: true, message: "", meet, sent });

async function call(fn: string, args: Record<string, unknown>): Promise<MeetResult> {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(translateError(error));
  const o = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  if (o.ok !== true) return fail(String(o.error ?? ""));
  // again = 끊겼다 다시 누른 같은 모임 — 알림은 처음 올릴 때 이미 갔다
  return done(normalizeMeet(o.meet), o.sent && o.again !== true ? sentOf(o.sent) : null);
}

/** 서버가 돌려준 모임을 바로 넣고, 목록도 새로 받는다(다른 사람이 그사이 누른 답까지) */
function useSettle(demo: Team153DemoKind | null) {
  const qc = useQueryClient();
  return {
    qc,
    onSuccess: (r: MeetResult) => {
      if (r.ok && r.meet) putMeet(qc, r.meet);
      if (!demo) void qc.invalidateQueries({ queryKey: [TEAM153_KEY, MEETS] });
    },
    onError: () => {
      if (!demo) void qc.invalidateQueries({ queryKey: [TEAM153_KEY, MEETS] });
    },
  };
}

/** 코치님: 모임 올리기(id 없음) · 고치기 */
export function useTeam153MeetSave(demo: Team153DemoKind | null = null) {
  const { qc, onSuccess, onError } = useSettle(demo);
  return useMutation<MeetResult, Error, { id: string | null; args: MeetArgs }>({
    mutationFn: async ({ id, args }) => {
      if (demo) return done(demoSavedMeet(id ? cachedMeet(qc, demo, id) : null, args), DEMO_SENT);
      return call("team153_meet_save", {
        p_event: null,
        p_id: id,
        p_title: args.title,
        p_starts: args.starts,
        p_ends: args.ends,
        p_place: args.place,
        p_body: args.body,
        p_capacity: args.capacity,
      });
    },
    onSuccess,
    onError,
  });
}

/** 신청 회원: 갈게요 · 못 가요 + 한마디 — 누르자마자 바뀌고, 안 되면 다시 받아 되돌린다 */
export function useTeam153MeetAnswer(demo: Team153DemoKind | null = null) {
  const { qc, onSuccess, onError } = useSettle(demo);
  const { user, profile } = useAuth();
  const me = demo
    ? { userId: "demo-1", name: "김복서", avatarUrl: null }
    : user
      ? { userId: user.id, name: profile?.nickname || profile?.name || "나", avatarUrl: profile?.avatar_url ?? null }
      : null;
  return useMutation<MeetResult, Error, { id: string; answer: MeetAnswer; note: string | null }, { before: TeamMeet | null }>({
    mutationFn: async ({ id, answer, note }) => {
      if (demo) return done(null);
      return call("team153_meet_answer", { p_id: id, p_answer: answer, p_note: note });
    },
    onMutate: ({ id, answer, note }) => {
      const before =
        qc
          .getQueriesData<TeamMeets>({ queryKey: [TEAM153_KEY, MEETS] })
          .flatMap(([, d]) => d?.meets ?? [])
          .find((m) => m.id === id) ?? null;
      patchMeets(qc, id, (m) => withMyAnswer(m, answer, note, me));
      return { before };
    },
    onSuccess: (r, _v, ctx) => {
      if (!r.ok && ctx?.before) putMeet(qc, ctx.before);
      onSuccess(r);
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.before) putMeet(qc, ctx.before);
      onError();
    },
  });
}

/** 올린 코치님 · 대표님: 그만 받기(closed) · 다시 받기(open) · 취소(canceled) */
export function useTeam153MeetSet(demo: Team153DemoKind | null = null) {
  const { qc, onSuccess, onError } = useSettle(demo);
  return useMutation<MeetResult, Error, { id: string; status: MeetStatus }>({
    mutationFn: async ({ id, status }) => {
      if (demo) {
        const m = cachedMeet(qc, demo, id);
        return done(m ? { ...m, status } : null, status === "canceled" ? DEMO_SENT : null);
      }
      return call("team153_meet_set", { p_id: id, p_status: status });
    },
    onSuccess,
    onError,
  });
}

/** 올린 코치님 · 대표님: 다시 알리기 — none 아직 답 없는 사람 · yes 오기로 한 사람 */
export function useTeam153MeetNudge(demo: Team153DemoKind | null = null) {
  const { qc, onSuccess, onError } = useSettle(demo);
  return useMutation<MeetResult, Error, { id: string; to: "none" | "yes"; count: number }>({
    mutationFn: async ({ id, to, count }) => {
      if (demo) {
        const m = cachedMeet(qc, demo, id);
        const at = new Date().toISOString();
        return done(m ? { ...m, ...(to === "none" ? { nudgeNoneAt: at } : { nudgeYesAt: at }) } : null, { ...DEMO_SENT, told: count, push: 1 });
      }
      return call("team153_meet_nudge", { p_id: id, p_to: to });
    },
    onSuccess,
    onError,
  });
}

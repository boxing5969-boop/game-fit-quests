/**
 * 보호자 연결 — 서버 부르기 · 훅 (2026-11-23). 규칙은 서버, 다듬기 · 글은 lib/guardian.
 * 서버에 함수가 없으면(DB 적용 전 · 옛 DB 미리보기) 꺼진 것으로 — 화면은 아무것도 안 그린다.
 * 예시 화면: `?demo=1`(보호자 화면 · 연결 화면) · `?guardiandemo=1`(설정 카드) · `?finishdemo=1`(「운동을 끝낼까요?」) — 서버를 안 부른다.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { isNoServerThing } from "@/lib/noServerThing";
import {
  EMPTY_GUARDIAN_STATE,
  normalizeGuardianHome,
  normalizeGuardianState,
  type GuardianHome,
  type GuardianRelation,
  type GuardianState,
} from "@/lib/guardian";

type RpcError = { code?: string; message?: string } | null;
const missingFn = (error: RpcError) =>
  !!error && (error.code === "PGRST202" || error.code === "42883" || /could not find the function|does not exist/i.test(error.message ?? ""));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (name: string, args?: Record<string, unknown>) => (supabase.rpc as any)(name, args) as Promise<{ data: unknown; error: RpcError }>;

const fail = (error: RpcError, fallback: string): never => {
  throw new Error(error?.message?.replace(/^.*?ERROR:\s*/, "") || fallback);
};

export const GUARDIAN_KEY = ["153guardian"] as const;

/** 예시 모드 — 이 창(탭)에서 한 번 켜면 닫을 때까지 */
export function guardianDemo(param: "demo" | "guardiandemo" | "finishdemo"): boolean {
  if (typeof window === "undefined") return false;
  const q = new URLSearchParams(window.location.search).get(param);
  const key = `153guardian:${param}`;
  try {
    if (q === "1") window.sessionStorage.setItem(key, "1");
    if (q === "0") window.sessionStorage.removeItem(key);
    return window.sessionStorage.getItem(key) === "1";
  } catch {
    return q === "1";
  }
}

export interface GuardianStateResult {
  available: boolean;
  state: GuardianState;
}

export function useMyGuardianState(enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...GUARDIAN_KEY, "state", user?.id ?? "anon"],
    enabled: enabled && !!user?.id,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async (): Promise<GuardianStateResult> => {
      const { data, error } = await rpc("my_guardian_state");
      if (error) {
        // 함수가 없는 DB 만 「꺼짐」 — 잠깐 못 읽은 것을 꺼짐으로 기억하면 쓰던 칸이 사라진다 (2026-12-30 검수)
        if (!isNoServerThing(error)) throw error;
        return { available: false, state: EMPTY_GUARDIAN_STATE };
      }
      return { available: true, state: normalizeGuardianState(data) };
    },
  });
}

export function useGuardianHome(enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...GUARDIAN_KEY, "home", user?.id ?? "anon"],
    enabled: enabled && !!user?.id,
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: 1,
    queryFn: async (): Promise<GuardianHome | null> => {
      const { data, error } = await rpc("guardian_home");
      if (error) {
        if (missingFn(error)) return null;
        fail(error, "기록을 불러오지 못했어요");
      }
      return normalizeGuardianHome(data);
    },
  });
}

export interface InviteMade {
  token: string;
  expiresAt: string | null;
  name: string;
  minor?: boolean | null;
}

const asInvite = (data: unknown): InviteMade => {
  const r = (data ?? {}) as Record<string, unknown>;
  return {
    token: String(r.token ?? ""),
    expiresAt: typeof r.expires_at === "string" ? r.expires_at : null,
    name: typeof r.name === "string" ? r.name : "회원",
    minor: r.minor === true ? true : r.minor === false ? false : null,
  };
};

export async function createGuardianInvite(): Promise<InviteMade> {
  const { data, error } = await rpc("guardian_invite_create");
  if (error) fail(error, "링크를 만들지 못했어요");
  return asInvite(data);
}

export async function createGuardianInviteFor(memberId: string): Promise<InviteMade> {
  const { data, error } = await rpc("guardian_invite_create_for", { p_member: memberId });
  if (error) fail(error, "QR 을 만들지 못했어요");
  return asInvite(data);
}

export type PeekCode = "login" | "bad" | "used" | "done" | "expired" | "self" | "missing";
export type PeekResult =
  | { ok: true; name: string; branch: string | null; via: "child_invite" | "desk_qr"; linked: string | null; needsAccept: boolean }
  | { ok: false; code: PeekCode };

export async function peekGuardianInvite(token: string): Promise<PeekResult> {
  const { data, error } = await rpc("guardian_invite_peek", { p_token: token });
  if (error) {
    if (missingFn(error)) return { ok: false, code: "missing" };
    fail(error, "링크를 확인하지 못했어요");
  }
  const r = (data ?? {}) as Record<string, unknown>;
  if (r.ok === true) {
    return {
      ok: true,
      name: typeof r.name === "string" ? r.name : "회원",
      branch: typeof r.branch === "string" ? r.branch : null,
      via: r.via === "desk_qr" ? "desk_qr" : "child_invite",
      linked: typeof r.linked === "string" ? r.linked : null,
      needsAccept: r.needs_accept === true,
    };
  }
  const code = (["login", "bad", "used", "done", "expired", "self"] as const).find((c) => c === r.code) ?? "bad";
  return { ok: false, code };
}

export async function acceptGuardianInvite(token: string, relation: GuardianRelation): Promise<{ status: string; name: string | null }> {
  const { data, error } = await rpc("guardian_invite_accept", { p_token: token, p_relation: relation });
  if (error) fail(error, "연결하지 못했어요");
  const r = (data ?? {}) as Record<string, unknown>;
  return { status: String(r.status ?? "active"), name: typeof r.name === "string" ? r.name : null };
}

export interface StaffLinks {
  minor: boolean | null;
  links: GuardianState["links"];
}

export function useGuardianStaffLinks(memberId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: [...GUARDIAN_KEY, "staff", memberId ?? ""],
    enabled: enabled && !!memberId,
    staleTime: 30_000,
    retry: false,
    queryFn: async (): Promise<StaffLinks | null> => {
      const { data, error } = await rpc("guardian_staff_links", { p_member: memberId });
      if (error) return null; // 함수가 없거나 권한이 없으면 칸을 안 그린다
      const st = normalizeGuardianState({ ...(data as object), on: true });
      const r = (data ?? {}) as Record<string, unknown>;
      return { minor: r.minor === true ? true : r.minor === false ? false : null, links: st.links };
    },
  });
}

/** 수락 · 끊기 — 끝나면 상태를 다시 읽는다 */
export function useGuardianActions() {
  const qc = useQueryClient();
  const changed = () => qc.invalidateQueries({ queryKey: GUARDIAN_KEY });
  const respond = useMutation({
    mutationFn: async ({ linkId, accept }: { linkId: string; accept: boolean }) => {
      const { error } = await rpc("guardian_respond", { p_link: linkId, p_accept: accept });
      if (error) fail(error, "처리하지 못했어요");
    },
    onSuccess: changed,
  });
  const unlink = useMutation({
    mutationFn: async (linkId: string) => {
      const { error } = await rpc("guardian_unlink", { p_link: linkId });
      if (error) fail(error, "연결을 끊지 못했어요");
    },
    onSuccess: changed,
  });
  return { respond, unlink, changed };
}

// ── 보호자가 직접 가입 · 자녀 연결 요청 · 아이 수강권 결제 (2026-11-30) ─────────────────────────
export type RequestLinkResult =
  | { ok: true; status: "pending" | "active"; already: boolean; name: string; minor: boolean | null }
  | { ok: false; code: "not_found" | "many" | "self" };

/** 아이 이름 + 아이가 가입할 때 쓴 휴대폰 번호로 연결 요청 — 아이 수락(미성년은 데스크 확인도) 뒤 이어진다 */
export async function requestGuardianLink(args: {
  childName: string;
  childPhone: string;
  relation: GuardianRelation;
  myName?: string;
}): Promise<RequestLinkResult> {
  const { data, error } = await rpc("guardian_request_link", {
    p_name: args.childName,
    p_phone: args.childPhone,
    p_relation: args.relation,
    p_my_name: args.myName ?? null,
  });
  if (error) fail(error, "요청을 보내지 못했어요");
  const r = (data ?? {}) as Record<string, unknown>;
  if (r.ok === true) {
    return {
      ok: true,
      status: r.status === "active" ? "active" : "pending",
      already: r.already === true,
      name: typeof r.name === "string" ? r.name : "회원",
      minor: r.minor === true ? true : r.minor === false ? false : null,
    };
  }
  const code = r.code === "many" ? "many" : r.code === "self" ? "self" : "not_found";
  return { ok: false, code };
}

export interface GuardianPendingRequest {
  id: string;
  relation: GuardianRelation;
  name: string;
  since: string | null;
  minor: boolean | null;
}

/** 보호자 화면 — 내가 보낸 요청 중 아직 기다리는 것 */
export function useGuardianRequests(enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...GUARDIAN_KEY, "requests", user?.id ?? "anon"],
    enabled: enabled && !!user?.id,
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: false,
    queryFn: async (): Promise<GuardianPendingRequest[]> => {
      const { data, error } = await rpc("guardian_my_requests");
      if (error) return [];
      return (Array.isArray(data) ? data : [])
        .map((x) => (x ?? {}) as Record<string, unknown>)
        .filter((x) => typeof x.id === "string")
        .map((x) => ({
          id: x.id as string,
          relation: x.relation === "mom" || x.relation === "dad" ? x.relation : "guardian",
          name: typeof x.name === "string" ? x.name : "회원",
          since: typeof x.since === "string" ? x.since : null,
          minor: x.minor === true ? true : x.minor === false ? false : null,
        }));
    },
  });
}

/** 데스크 — 미성년(나이 모름)에게 온 보호자 요청을 확인하고 잇기 */
export async function staffConfirmGuardian(linkId: string): Promise<void> {
  const { error } = await rpc("guardian_staff_confirm", { p_link: linkId });
  if (error) fail(error, "연결하지 못했어요");
}

export interface KidPayInfo {
  name: string;
  branch: string | null;
  membershipEnd: string | null;
  promos: { key: string; blocked: string | null }[];
}

/** 보호자 결제 화면 — 연결된 아이의 지점 · 끝나는 날 · 열린 할인 상태(아이 기준) */
export async function fetchKidPayInfo(memberId: string): Promise<KidPayInfo> {
  const { data, error } = await rpc("guardian_kid_pay", { p_member: memberId });
  if (error) fail(error, "아이 수강권 정보를 불러오지 못했어요");
  const r = (data ?? {}) as Record<string, unknown>;
  return {
    name: typeof r.name === "string" ? r.name : "회원",
    branch: typeof r.branch === "string" ? r.branch : null,
    membershipEnd: typeof r.membership_end === "string" ? r.membership_end : null,
    promos: (Array.isArray(r.promos) ? r.promos : [])
      .map((x) => (x ?? {}) as Record<string, unknown>)
      .filter((x) => typeof x.key === "string")
      .map((x) => ({ key: x.key as string, blocked: typeof x.blocked === "string" ? x.blocked : null })),
  };
}

/** 데스크 — 수험표 원본을 보고 수험생 할인 열기 */
export async function staffExamVerify(memberId: string): Promise<{ already: boolean }> {
  const { data, error } = await rpc("staff_exam_verify", { p_member: memberId });
  if (error) fail(error, "확인하지 못했어요");
  return { already: ((data ?? {}) as Record<string, unknown>).already === true };
}

/**
 * 회원관리 목록 한 쪽 — 고른 지점에서 보이는 회원만 (서버 admin_member_page · 2026-12-22 · 문서 96)
 * 전 지점 3,654명을 받아 화면이 10명씩 잘라 보이던 것(6MB) → 10명만(18KB).
 */
import { supabase } from "@/integrations/supabase/client";
import { parseAdminMemberList } from "@/lib/adminMemberList";

export const ALL_BRANCHES = "__all__";
const PICK_KEY = "153manager:branch";

export const readManagerBranch = (): string | null => {
  try {
    return window.localStorage.getItem(PICK_KEY);
  } catch {
    return null;
  }
};
export const writeManagerBranch = (b: string): void => {
  try {
    window.localStorage.setItem(PICK_KEY, b);
  } catch {
    /* 저장이 막혀도 이번 화면에는 적용된다 */
  }
};

export interface MemberPageArgs {
  /** null = 전체 지점(본사만 의미 있음 — 지점장은 서버가 자기 지점만 준다) */
  branch: string | null;
  search: string;
  filter: string;
  sort: string;
  offset: number;
  limit: number;
}

export function parseMemberPage(data: unknown) {
  const d = data as { total?: unknown; unapproved?: unknown; body?: unknown; rows?: unknown } | null;
  const rows = parseAdminMemberList(d?.rows);
  if (!rows || typeof d?.total !== "number") return null;
  return {
    total: d.total,
    unapproved: typeof d.unapproved === "number" ? d.unapproved : 0,
    /** 회원 번호 → 신체 정보를 마지막으로 넣은 때 */
    body: (d.body && typeof d.body === "object" ? d.body : {}) as Record<string, string>,
    rows: rows.map(({ profile, prog, pendingCount, memberRole, signupProvider }) => ({ ...profile, prog, pendingCount, memberRole, signupProvider })),
  };
}

export async function fetchMemberPage(a: MemberPageArgs) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc("admin_member_page", {
    _branch_name: a.branch,
    _search: a.search || null,
    _filter: a.filter,
    _sort: a.sort,
    _offset: a.offset,
    _limit: a.limit,
  });
  if (error) throw new Error(error.message);
  const page = parseMemberPage(data);
  if (!page) throw new Error("회원 목록 모양이 달라요");
  return page;
}

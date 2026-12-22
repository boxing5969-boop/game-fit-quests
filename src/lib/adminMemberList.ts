/**
 * 회원관리 회원 목록 — 서버 함수 admin_member_list_v2 한 번으로 받기 (2026-12-09 문서 85 · DB 느려짐 대책 2단계 ①)
 *
 * 전: 회원 1,000명씩 + 레벨 · 대기 미션 · 대기 퀘스트 · 역할 · 가입 경로를 150명씩 따로 → 3,600명이면 요청 약 125개.
 * 후: 요청 1개. 권한은 서버가 예전 조회와 똑같이 건다(SECURITY INVOKER · 행 보안 그대로).
 *
 * 서버가 돌려주는 한 칸 = { p: 회원 행, g: 레벨 행 | null, n: 대기 수, r: 역할, v: 가입 경로 }.
 * 모양이 다르면(함수가 옛 판 · 아직 없음) null → 화면은 예전 길로 받는다.
 */
import type { Tables } from "@/integrations/supabase/types";

export type AdminMemberProfile = Tables<"profiles">;
export type AdminMemberProgress = Tables<"member_progress">;

export interface AdminMemberParsed {
  profile: AdminMemberProfile;
  prog: AdminMemberProgress | null;
  pendingCount: number;
  memberRole: string;
  signupProvider: string;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** 서버 답을 화면 모양으로. 모양이 다르면 null(예전 길로). */
export function parseAdminMemberList(data: unknown): AdminMemberParsed[] | null {
  if (!Array.isArray(data)) return null;
  const out: AdminMemberParsed[] = [];
  for (const row of data) {
    if (!isObject(row) || !isObject(row.p) || typeof row.p.user_id !== "string") return null;
    const prog = isObject(row.g) ? (row.g as unknown as AdminMemberProgress) : null;
    const n = typeof row.n === "number" && Number.isFinite(row.n) ? row.n : 0;
    out.push({
      profile: row.p as unknown as AdminMemberProfile,
      prog,
      pendingCount: n,
      memberRole: typeof row.r === "string" && row.r ? row.r : "member",
      signupProvider: typeof row.v === "string" && row.v ? row.v : "email",
    });
  }
  return out;
}

/** 회원관리 목록 한 쪽(admin_member_page) — 모양이 다르면 null */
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

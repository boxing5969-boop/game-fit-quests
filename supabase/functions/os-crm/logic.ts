// os-crm 계산만(화면 · 서버 호출 없음) — 시험 src/lib/crm153.test.ts
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 찾을 말 — 앞뒤 빈칸을 지우고 30자까지. 숫자 · 빼기 · 빈칸만이면 숫자만(010-1234 → 0101234, 한 글자 숫자는 버린다) */
export function cleanQuery(raw: unknown): string | null {
  const s = String(raw ?? "").trim().slice(0, 30);
  if (!s) return null;
  if (/^[\d\s-]+$/.test(s)) {
    const d = s.replace(/\D/g, "");
    return d.length >= 2 ? d : null;
  }
  return s;
}

/** 토큰의 sub(사용자 id) — 게이트(verify_jwt)와 crm_scope 가 이미 확인한 토큰에서 읽기만 한다 */
export function tokenSub(token: string): string | null {
  try {
    const part = token.split(".")[1] ?? "";
    if (!part) return null;
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
    const sub = JSON.parse(atob(b64))?.sub;
    return typeof sub === "string" && UUID.test(sub) ? sub : null;
  } catch {
    return null;
  }
}

/** 전화 — 뒷 4자리만 남긴다(카드를 전화 전체 없이 보여 줄 때) */
export function last4(p: unknown): string | null {
  const d = String(p ?? "").replace(/\D/g, "");
  return d ? d.slice(-4) : null;
}

// ── broj_state (2026-12-16 · 관리자 「앱 현황」 칸 · 문서 75) — 회원마다 브로제이 실제 상태(153OS member_snapshots) ──

/** 한 번에 물어볼 수 있는 회원 수 */
export const BROJ_STATE_MAX = 300;

/** 화면이 보낸 회원 id 목록 — UUID 만 · 겹침 빼고 · 300명까지(넘으면 앞에서 300) · 하나도 없으면 null */
export function brojIds(raw: unknown, max = BROJ_STATE_MAX): string[] | null {
  if (!Array.isArray(raw)) return null;
  const out = [...new Set(raw.map((x) => String(x ?? "").trim().toLowerCase()).filter((x) => UUID.test(x)))].slice(0, max);
  return out.length ? out : null;
}

export interface BrojProfileRow {
  user_id: string;
  phone_number: string | null;
  branch_name: string | null;
  merged_into: string | null;
}

/**
 * 회원 id → 번호(숫자만) · 지점 — 볼 수 있는 지점(crm_scope.branches)의 회원만.
 * 같은 id 의 프로필이 둘이면 합쳐지지 않은(merged_into 없는) 쪽. 번호가 10자리보다 짧으면 뺀다.
 */
export function brojPhones(rows: readonly BrojProfileRow[], branches: readonly string[]): Map<string, { phone: string; branch: string }> {
  const allowed = new Set(branches);
  const sorted = [...rows].sort((a, b) => Number(!!a.merged_into) - Number(!!b.merged_into));
  const out = new Map<string, { phone: string; branch: string }>();
  for (const r of sorted) {
    if (out.has(r.user_id)) continue;
    const phone = String(r.phone_number ?? "").replace(/\D/g, "");
    const branch = String(r.branch_name ?? "");
    if (phone.length < 10 || !allowed.has(branch)) continue;
    out.set(r.user_id, { phone, branch });
  }
  return out;
}

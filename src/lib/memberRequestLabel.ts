/**
 * 수강권 신청함(홀딩 · 양도 · 환불 · 수험표) 이름 줄 (2026-12-01)
 *   대표님 12/1 23:44 「여기서 클릭하면 회원 상세정보 이름등 확인할수있게 … 아이디만 보면 이름을 모르겠어」
 *   신청에 적힌 이름(member_name)은 앱 이름(닉네임)이라 누군지 모를 때가 있다 → 실명을 앞에, 앱 이름은 작게.
 *   전화번호는 같은 이름을 가를 만큼만(뒤 4자리). 전체 정보는 카드를 눌러 회원 상세(/manager/member/:id)에서.
 */

export interface RequestPerson {
  name?: string | null;
  nickname?: string | null;
  phone?: string | null;
}

/** 굵게 보일 이름(실명 → 신청에 적힌 이름 → 닉네임 → '회원') · 다르면 작게 붙일 앱 이름 */
export function requestNameLine(p: RequestPerson | null | undefined, requestName?: string | null): { main: string; sub: string | null } {
  const real = (p?.name ?? "").trim();
  const nick = (p?.nickname ?? "").trim();
  const asked = (requestName ?? "").trim();
  const main = real || asked || nick || "회원";
  const appName = nick || asked;
  return { main, sub: appName && appName !== main ? appName : null };
}

/** 전화번호 뒤 4자리 — 숫자가 4개보다 적으면 null */
export function phoneTail(phone?: string | null): string | null {
  const d = String(phone ?? "").replace(/\D/g, "");
  return d.length >= 4 ? d.slice(-4) : null;
}

/** 카드를 누르면 가는 곳 — 회원 상세의 수강권 칸 */
export const requestMemberPath = (userId: string) => `/manager/member/${userId}?tab=pass`;

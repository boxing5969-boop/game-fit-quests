/**
 * 서버에 그 함수 · 표가 아예 없어서(적용 전 · 옛 DB 미리보기) 난 오류인가 — 이때만 「꺼짐 · 빈 목록」으로 친다 (2026-12-30 검수).
 * 잠깐 못 읽은 것(바쁨 · 끊김)까지 「없음」으로 기억하면 보이던 칸 · 목록이 몇 분에서 몇 시간씩 사라진다 → 그건 오류로 두면 앱이 한 번 더 묻고, 보이던 것도 남는다.
 */
const CODES = new Set(["PGRST202", "PGRST205", "42883", "42P01", "42703", "42501"]);

export const isNoServerThing = (e: { code?: string | null } | null | undefined): boolean => CODES.has(e?.code ?? "");

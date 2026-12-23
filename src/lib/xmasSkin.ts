/**
 * 🎄 라이브보드 크리스마스 옷 (2026-12-23 대표님 「우리 크리스마스인데 서울에 백화점들 처럼 크리스마스 분위기가 나는
 *    메리크리스마스 버전으로 디자인해줘 12월 말까지」).
 *
 * 기간 안(한국 날짜)이면 TV 2번 · 4번에 금빛 전구 줄 · 눈 · 「Merry Christmas」 · 크리스마스 색 칸을 입힌다.
 * 화면 짜임 · 글 · 숫자는 그대로 — 위에 장식만 얹는다(XmasDecor.tsx).
 *   주소 ?xmas=1 = 기간 밖에서도 켜서 보기(시안 · 시험) · ?xmas=0 = 끄기.
 * 날짜는 TV 시계를 한국 시각으로 바꿔 본다(사이니지 기기는 표준시가 틀린 경우가 많다).
 */
export const XMAS_SKIN = {
  from: "2026-12-23",
  until: "2026-12-31",
  /** 옷을 입는 지점 — 비어 있으면 모든 지점 */
  branches: [] as readonly string[],
} as const;

/** 한국 날짜 YYYY-MM-DD */
export const kstDayOf = (now: Date): string => new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);

/** 지금 크리스마스 옷을 입나 — 주소가 먼저(?xmas=1 · ?xmas=0), 그다음 기간 · 지점 */
export function xmasSkinOn(now: Date, search = "", branchName = "", skin: { from: string; until: string; branches: readonly string[] } = XMAS_SKIN): boolean {
  const q = new URLSearchParams(search).get("xmas");
  if (q === "1") return true;
  if (q === "0") return false;
  if (skin.branches.length > 0 && !skin.branches.includes(branchName.trim())) return false;
  const day = kstDayOf(now);
  return day >= skin.from && day <= skin.until;
}

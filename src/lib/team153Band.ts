/**
 * 🥊 153 대표선수 띠 — 라이선스 카드 · 체육관 TV 가 쓰는 가벼운 조각 (2026-12-10 · 문서 86)
 *   다른 파일을 가져오지 않는다 — TV(약한 기기) · 홈 첫 묶음에 대표선수단 글이 실리지 않게.
 *   한국 날짜 · D-day · 띠 글 · 띠 색. 대표선수단 화면 계산(lib/team153)도 이 날짜 함수를 쓴다.
 */

/** 띠 바탕 — 153 민트에서 금빛(업적)으로. 레코드 띠(순금)와 구별된다 */
export const REP_BAND = "linear-gradient(90deg, #3fe8c0 0%, #f5c453 55%, #ffe8a3 100%)";
/** 띠 위 글자색 */
export const REP_INK = "#10231d";

const KST_MS = 9 * 3600 * 1000;

/** 오늘(한국) YYYY-MM-DD */
export function kstToday(now: Date = new Date()): string {
  return new Date(now.getTime() + KST_MS).toISOString().slice(0, 10);
}

const dayNum = (ymd: string): number => Math.round(Date.parse(`${ymd.slice(0, 10)}T00:00:00Z`) / 86_400_000);

/** to − from (날짜 칸 수) */
export const daysBetween = (fromYmd: string, toYmd: string): number => dayNum(toYmd) - dayNum(fromYmd);

/** 그날까지 며칠 남았나 — 오늘이면 0 · 지났으면 음수 · 날짜가 없으면 null */
export function daysUntil(dateYmd: string | null | undefined, now: Date = new Date()): number | null {
  if (!dateYmd || !/^\d{4}-\d{2}-\d{2}/.test(dateYmd)) return null;
  return daysBetween(kstToday(now), dateYmd);
}

/** "1/23" */
export function md(ymd: string): string {
  const d = new Date(`${ymd.slice(0, 10)}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}

/** "D-44" · 그날 "D-DAY" · 지나면 null */
export function ddayLabel(dateYmd: string | null | undefined, now: Date = new Date()): string | null {
  const n = daysUntil(dateYmd, now);
  if (n === null || n < 0) return null;
  return n === 0 ? "D-DAY" : `D-${n}`;
}

/** 라이선스 카드 띠 오른쪽 글 — 대회 전 "D-44" · 그날 "D-DAY" · 지나면 "1/23 출전" */
export function repBandText(eventDate: string | null | undefined, now: Date = new Date()): string {
  if (!eventDate) return "출전";
  return ddayLabel(eventDate, now) ?? `${md(eventDate)} 출전`;
}

/**
 * 📣 홈 공지 광고판 — 띠에 띄울 공지 고르기 (2026-12-08 대표님 「카카오톡처럼 광고판을 만들어 공지사항을 전달하자」
 *   → 고른 것: 홈 맨 위 · 고정 · 최근 공지 · 닫기 없이 계속). 그리기는 components/home/HomeNoticeBoard.tsx.
 *   공지 = 153OS 앱 공지(useOsNotices · 공지사항 화면과 같은 목록). 서버에서 거른 목록을 한 번 더 지킨다.
 */
import type { OsNotice } from "@/lib/osContent";

export const NOTICE_BOARD = {
  /** 고정이 아닌 공지는 올린 지 이 날수 안의 것만 */
  recentDays: 14,
  /** 띠에 도는 공지 수 */
  max: 5,
  /** 다음 공지로 넘어가는 간격 */
  rotateMs: 4000,
} as const;

const DAY_MS = 86_400_000;

/** 지금 게시 중인 공지 — 고정 먼저(새것부터) · 그다음 최근 14일 공지(새것부터) · 5개까지 */
export function noticeBoardItems(list: readonly OsNotice[] | null | undefined, now: Date | number = Date.now()): OsNotice[] {
  if (!list?.length) return [];
  const t = typeof now === "number" ? now : now.getTime();
  const live = list.filter((n) => {
    const from = Date.parse(n.publish_at);
    const end = n.end_at ? Date.parse(n.end_at) : Number.POSITIVE_INFINITY;
    return Number.isFinite(from) && from <= t && t < end && !!n.title?.trim();
  });
  const newest = (a: OsNotice, b: OsNotice) => Date.parse(b.publish_at) - Date.parse(a.publish_at);
  const recentFrom = t - NOTICE_BOARD.recentDays * DAY_MS;
  const pinned = live.filter((n) => n.pinned).sort(newest);
  const recent = live.filter((n) => !n.pinned && Date.parse(n.publish_at) >= recentFrom).sort(newest);
  return [...pinned, ...recent].slice(0, NOTICE_BOARD.max);
}

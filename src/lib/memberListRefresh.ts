/**
 * 회원관리 목록 새로 받기 — 승인을 여러 번 눌러도 한 번만 (2026-12-22 · 문서 96)
 *
 * 12/22 12:51: 승인 5번에 전체 목록을 5번 겹쳐 불러 DB 가 멈췄다(서버는 앞 요청을 취소하지 않고 끝까지 돈다).
 * → 바뀐 회원은 화면 값만 바로 고치고, 전체는 마지막으로 누른 뒤 REFRESH_WAIT_MS 에 한 번. 받는 중이면 끝난 뒤에.
 */
import type { QueryClient } from "@tanstack/react-query";

const KEY = ["branch-members"] as const;
export const REFRESH_WAIT_MS = 1500;
const timers = new WeakMap<QueryClient, ReturnType<typeof setTimeout>>();

export function refreshMemberList(qc: QueryClient): void {
  const t = timers.get(qc);
  if (t) clearTimeout(t);
  timers.set(
    qc,
    setTimeout(() => {
      timers.delete(qc);
      if (qc.isFetching({ queryKey: KEY }) > 0) refreshMemberList(qc);
      else void qc.invalidateQueries({ queryKey: KEY });
    }, REFRESH_WAIT_MS),
  );
}

/** 화면에 있는 그 회원만 바로 고친다 · null 이면 목록에서 뺀다 */
export function patchMemberInList(qc: QueryClient, userId: string, patch: Record<string, unknown> | null): void {
  qc.setQueriesData<{ total: number; rows: Array<{ user_id: string }> }>({ queryKey: KEY }, (page) => {
    if (!page?.rows?.some((r) => r.user_id === userId)) return page;
    return patch
      ? { ...page, rows: page.rows.map((r) => (r.user_id === userId ? { ...r, ...patch } : r)) }
      : { ...page, total: page.total - 1, rows: page.rows.filter((r) => r.user_id !== userId) };
  });
}

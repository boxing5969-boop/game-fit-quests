/**
 * 📣 앱 업데이트 내역 — 글 목록까지 필요한 화면(공지사항 「앱 업데이트」 칸)용.
 *   빨간 점만 필요하면 useAppUpdatesDot(hooks/useAppUpdatesCore) — 글 자료를 첫 화면에 싣지 않는다 (2026-12-29 · 문서 96)
 */
import { APP_UPDATES } from "@/data/appUpdates";
import { useAppUpdatesOf, type AppUpdatesState } from "./useAppUpdatesCore";

export type { AppUpdatesState };
export const useAppUpdates = (): AppUpdatesState => useAppUpdatesOf(APP_UPDATES);

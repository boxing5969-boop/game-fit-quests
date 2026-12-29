/**
 * 📣 앱 업데이트 내역(계산 — 글 자료 없이 · 2026-12-29 성능) — 보이는 업데이트 · 아직 안 본 것(빨간 점) · 다 봤어요 (2026-11-15 · lib/appUpdates.ts)
 *   · 본 것 = 이 기기 localStorage `153updates:seen:<계정>` (기기 · 사람마다 가벼운 편의 — 서버에 안 남긴다)
 *   · 저장이 막힌 기기(사생활 보호 창 등)는 이번 접속 동안만 기억한다
 *   · 같은 앱 안 여러 곳(전체 메뉴 · 알림함 · 공지사항)이 같은 값을 보게 작은 보관함 하나
 */
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useDmSummary } from "@/hooks/useDm";
import { mergeSeen, newBadgeIds, parseSeen, unseenIds, visibleUpdates, type AppUpdate } from "@/lib/appUpdates";

const KEY_PREFIX = "153updates:seen:";
const memory = new Map<string, string>();
const listeners = new Set<() => void>();

function snapshot(uid: string | null): string {
  if (!uid) return "";
  try {
    return window.localStorage.getItem(KEY_PREFIX + uid) ?? memory.get(uid) ?? "";
  } catch {
    return memory.get(uid) ?? "";
  }
}

function writeSeen(uid: string, ids: readonly string[]) {
  const raw = JSON.stringify(ids);
  memory.set(uid, raw);
  try {
    window.localStorage.setItem(KEY_PREFIX + uid, raw);
  } catch {
    /* 저장이 막힌 기기 — 이번 접속 동안만 */
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (!e.key || e.key.startsWith(KEY_PREFIX)) cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

export interface AppUpdatesState {
  /** 이 사람에게 보이는 업데이트 — 최신 먼저 */
  updates: AppUpdate[];
  /** 아직 안 본 업데이트 id */
  unseen: Set<string>;
  /** 「새」 표시를 붙일 업데이트 — 이 기기에서 처음이면 가장 최근 날짜만 */
  newBadges: Set<string>;
  /** 빨간 점 */
  hasNew: boolean;
  /** 보이는 업데이트를 모두 본 것으로 */
  markAllSeen: () => void;
}

/** 오늘(한국 날짜) — 날짜가 오늘 뒤인 칸(예약 칸)은 그날부터 보인다 */
const kstToday = (): string => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);

const NONE: readonly AppUpdate[] = [];

/** 글 목록을 받아서 계산한다. null = 아직 받는 중(빨간 점 없음) */
export function useAppUpdatesOf(list: readonly AppUpdate[] | null): AppUpdatesState {
  const { user, profile, role } = useAuth();
  const uid = user?.id ?? null;
  // 코치님은 앱 권한이 '회원'이어도 서버가 코치로 본다 — 전체 메뉴의 지점 회의실 칸과 같은 기준
  const { data: dm } = useDmSummary();
  const hq = role === "super_admin" || role === "admin" || dm?.kind === "hq";
  const staff = hq || role === "branch_manager" || role === "coach" || dm?.kind === "coach";
  const branch = profile?.branch_name ?? null;

  const raw = useSyncExternalStore(
    subscribe,
    () => snapshot(uid),
    () => "",
  );
  const today = kstToday();
  const updates = useMemo(() => visibleUpdates(list ?? NONE, { staff, hq, branch, today }), [list, staff, hq, branch, today]);
  const seen = useMemo(() => parseSeen(raw), [raw]);
  const unseen = useMemo(() => unseenIds(updates, seen), [updates, seen]);
  const newBadges = useMemo(() => newBadgeIds(updates, seen), [updates, seen]);

  const markAllSeen = useCallback(() => {
    if (!uid || unseen.size === 0) return;
    writeSeen(uid, mergeSeen(seen, [...unseen]));
  }, [uid, seen, unseen]);

  return { updates, unseen, newBadges, hasNew: !!uid && unseen.size > 0, markAllSeen };
}

/**
 * 빨간 점만 필요한 곳(홈 메뉴 · 알림함 · 공지사항) — 글 자료(gz 20KB)는 화면이 뜬 뒤 한가할 때 받는다.
 * 홈을 여는 회원 모두가 글 전체를 기다리지 않게 (2026-12-29 · 문서 96).
 */
let loaded: readonly AppUpdate[] | null = null;
export function useAppUpdatesDot(): boolean {
  const [list, setList] = useState(loaded);
  useEffect(() => {
    if (loaded) return;
    let alive = true;
    const get = () =>
      void import("@/data/appUpdates")
        .then((m) => {
          loaded = m.APP_UPDATES;
          if (alive) setList(loaded);
        })
        .catch(() => undefined); // 못 받으면 점만 안 보인다
    const t = window.setTimeout(get, 1500);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, []);
  return useAppUpdatesOf(list).hasNew;
}

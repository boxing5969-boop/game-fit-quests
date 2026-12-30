/**
 * 마이복서153 — 프로필 카드 표시 모드 환경설정.
 *
 * 라이센스 카드 photo 슬롯에 무엇을 보여줄지 사용자가 선택:
 *   · "auto"      — avatar_url 있으면 사진, 없으면 캐릭터, 없으면 이니셜 (기본)
 *   · "photo"     — 사진 강제 (avatar_url 없으면 이니셜)
 *   · "character" — 캐릭터 강제 (캐릭터 없으면 이니셜)
 *
 * 저장: localStorage(이 기기 바로 반영) + 서버 member_card_display (2026-10-15 — TV 라이브보드가 같은 선택을 따른다).
 *   로그인한 회원이면 서버 값을 먼저 읽어 다른 기기와 맞추고, 고르면 서버에도 저장한다. 서버가 안 되면 이 기기 값만.
 */

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export type DisplayMode = "auto" | "photo" | "character";

const STORAGE_KEY = "myboxer153.displayMode";

/** 마지막으로 서버와 맞춘 때 — `<회원>|<ms>` */
const SYNC_KEY = "153card-mode-sync";
const SYNC_FRESH_MS = 60 * 60_000;

const isValidMode = (v: unknown): v is DisplayMode =>
  v === "auto" || v === "photo" || v === "character";

// 생성된 타입에 아직 없는 테이블 — 느슨한 클라이언트로
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;

/** 서버에도 저장 — TV 가 같은 선택을 따른다. supabase 요청은 then 을 붙여야 나간다(전에는 한 번도 저장되지 않았다 · 2026-12-30 검수) */
const saveMode = (userId: string, mode: DisplayMode) =>
  sb.from("member_card_display").upsert({ user_id: userId, mode, updated_at: new Date().toISOString() }).then(
    () => undefined,
    () => undefined,
  );

export function useDisplayMode() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [mode, setModeState] = useState<DisplayMode>("auto");

  // 첫 mount 시 localStorage 로부터 복원 → 로그인했으면 서버 값으로 맞춘다
  useEffect(() => {
    let mine: DisplayMode | null = null;
    let lastUid = "";
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (isValidMode(raw)) {
        mine = raw;
        setModeState(raw);
      }
      lastUid = (localStorage.getItem(SYNC_KEY) ?? "").split("|")[0];
    } catch {
      // SSR / privacy mode
    }
    if (!userId) return;
    // 이 기기에서 1시간 안에 서버 값과 맞췄으면 다시 묻지 않는다 — 홈에 올 때마다 묻던 것 (2026-12-29 · 문서 85)
    try {
      const [uid, at] = (localStorage.getItem(SYNC_KEY) ?? "").split("|");
      const age = Date.now() - Number(at);
      if (uid === userId && age >= 0 && age < SYNC_FRESH_MS) return;
    } catch {
      /* 저장이 막힌 창 — 그냥 묻는다 */
    }
    let cancelled = false;
    void (async () => {
      const { data, error } = await sb.from("member_card_display").select("mode").eq("user_id", userId).maybeSingle();
      if (error) return;
      const m = (data as { mode?: string } | null)?.mode;
      // 이 기기에 남은 값이 앞사람이 고른 것이면 물려받지 않는다
      const others = !!lastUid && lastUid !== userId;
      const next = isValidMode(m) ? m : others ? "auto" : null;
      // 화면을 떠난 뒤에 온 답도 적어 둔다 — 「맞췄다」만 적으면 한 시간 동안 옛 모양이 보인다 (2026-12-30 검수)
      try {
        if (next) localStorage.setItem(STORAGE_KEY, next);
        localStorage.setItem(SYNC_KEY, `${userId}|${Date.now()}`);
      } catch {
        // ignore
      }
      if (!cancelled && next) setModeState(next);
      // 이 기기에서 골라 뒀는데 서버에 없는 회원 — 저장이 안 되던 때 고른 것이니 지금 올린다
      if (!data && !others && mine && mine !== "auto") void saveMode(userId, mine);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const setMode = useCallback(
    (next: DisplayMode) => {
      setModeState(next);
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // ignore
      }
      if (userId) {
        void saveMode(userId, next);
      }
    },
    [userId],
  );

  /**
   * 우선순위 결정 헬퍼.
   * 입력: avatar_url 존재 여부, partsJson 존재 여부
   * 출력: "photo" | "character" | "letter" 중 어느 걸 보여줄지
   */
  const resolveSlot = useCallback(
    (hasAvatar: boolean, hasCharacter: boolean): "photo" | "character" | "letter" => {
      if (mode === "photo") return hasAvatar ? "photo" : "letter";
      if (mode === "character") return hasCharacter ? "character" : "letter";
      // auto
      if (hasAvatar) return "photo";
      if (hasCharacter) return "character";
      return "letter";
    },
    [mode],
  );

  return { mode, setMode, resolveSlot };
}

/**
 * useActivitySession — shared challenge start/complete logic.
 * Used by both QR checkin auto-start and manual "오늘 도전 시작" button.
 *
 * Rules:
 * - QR checkin always creates a new active session (edge function handles this)
 * - Manual start creates a session if none active
 * - Complete ends the active session → immediate removal from live board
 * - Re-entry: after completing, a new QR scan creates a fresh session
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";

export interface ActivitySession {
  id: string;
  user_id: string;
  branch_name: string;
  status: string;
  started_at: string;
  ended_at: string | null;
  expires_from_board_at: string | null;
}

export function useActivitySession(userId?: string, branchName?: string) {
  const [activeSession, setActiveSession] = useState<ActivitySession | null>(null);
  const [loading, setLoading] = useState(true);
  const [, setMinute] = useState(0);
  /** 시작 · 끝 · 퇴장을 누르거나 사람이 바뀔 때마다 올라간다 — 누르기 전에 떠난 읽기 답이 늦게 와서 방금 시작한 세션을 지우지 않게 (2026-12-30 검수) */
  const actRef = useRef(0);

  // Load today's active session on mount
  const loadActiveSession = useCallback(async (retry = true): Promise<ActivitySession | null> => {
    if (!userId || !branchName) {
      setLoading(false);
      return null;
    }

    const act = actRef.current;
    const { data, error } = await supabase
      .from("activity_sessions")
      .select("*")
      .eq("user_id", userId)
      .eq("branch_name", branchName)
      .eq("status", "active")
      .is("ended_at", null)
      .order("started_at", { ascending: false })
      .limit(1);

    setLoading(false);
    if (error) {
      // 못 읽은 것은 「운동 안 함」이 아니다 — 보던 것을 그대로 두고 조금 뒤 한 번 더 (2026-12-30 검수)
      if (retry) setTimeout(() => void (act === actRef.current && loadActiveSession(false)), 3_000);
      return null;
    }
    const nextSession = data && data.length > 0 ? (data[0] as unknown as ActivitySession) : null;
    if (act === actRef.current) setActiveSession(nextSession);
    return nextSession;
  }, [userId, branchName]);

  useEffect(() => {
    actRef.current++; // 사람 · 지점이 바뀌면 앞의 답은 버린다
    void loadActiveSession();
  }, [loadActiveSession]);

  // 운동 중에는 「N분째」가 바뀔 때만 다시 그린다 — 1초마다 홈 전체를 다시 그리던 것 (2026-12-30 검수 · 배터리)
  useEffect(() => {
    if (activeSession?.status !== "active") return;
    const start = new Date(activeSession.started_at).getTime();
    const tick = () => setMinute(Math.floor((Date.now() - start) / 60_000));
    tick();
    const timer = setInterval(tick, 10_000);
    return () => clearInterval(timer);
  }, [activeSession]);

  /**
   * Start a challenge session (manual button).
   * If already active, return existing session.
   */
  const startChallenge = useCallback(async (): Promise<ActivitySession | null> => {
    if (!userId || !branchName) return null;

    // If already active, return it
    if (activeSession && activeSession.status === "active") {
      return activeSession;
    }

    const { data, error } = await supabase
      .from("activity_sessions")
      .insert({
        user_id: userId,
        branch_name: branchName,
        status: "active",
        started_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) {
      console.error("[useActivitySession] Start failed:", error.message);
      return null;
    }

    const session = data as unknown as ActivitySession;
    actRef.current++;
    setActiveSession(session);
    return session;
  }, [userId, branchName, activeSession]);

  /**
   * Complete the active challenge session.
   * Sets status to 'completed' and ended_at to now.
   * No 1-hour retention — immediately removed from live board.
   */
  const completeChallenge = useCallback(async (): Promise<{ minutes: number } | null> => {
    if (!activeSession) return null;

    const now = new Date();

    const { error } = await supabase
      .from("activity_sessions")
      .update({
        status: "completed",
        ended_at: now.toISOString(),
      })
      .eq("id", activeSession.id);

    if (error) {
      console.error("[useActivitySession] Complete failed:", error.message);
      return null;
    }

    const minutes = Math.floor((now.getTime() - new Date(activeSession.started_at).getTime()) / 60000);
    actRef.current++;
    setActiveSession(null);
    return { minutes };
  }, [activeSession]);

  /**
   * Leave the live board without completing the challenge.
   * Sets status to 'cancelled' and ends the session immediately.
   */
  const leaveChallenge = useCallback(async (): Promise<boolean> => {
    if (!activeSession) return false;

    const { error } = await supabase
      .from("activity_sessions")
      .update({
        status: "cancelled",
        ended_at: new Date().toISOString(),
      })
      .eq("id", activeSession.id);

    if (error) {
      console.error("[useActivitySession] Leave failed:", error.message);
      return false;
    }

    actRef.current++;
    setActiveSession(null);
    return true;
  }, [activeSession]);

  /**
   * Reload session state — called after QR checkin to pick up the new session
   * created by the edge function.
   */
  const refreshSession = useCallback(async () => {
    return loadActiveSession();
  }, [loadActiveSession]);

  const isActive = !!activeSession && activeSession.status === "active";

  return {
    activeSession,
    isActive,
    loading,
    startChallenge,
    completeChallenge,
    leaveChallenge,
    refreshSession,
  };
}

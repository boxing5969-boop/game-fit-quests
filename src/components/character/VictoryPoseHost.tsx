/**
 * 🏆 승리 포즈를 띄우는 곳 — 홈 (2026-12-06 대표님 「다음단계도가자」 · 캐릭터 업그레이드 2단계)
 *   지난번 본 레벨(계정마다 이 기기에 기억 · lib/victoryPose)보다 올라 있으면 한 번. 처음 보는 계정은 기준만 적는다.
 *   다른 창(승급 편지 · 레벨업 안내 · 시트)이 떠 있으면 닫힐 때까지 기다린다 — 창 두 개가 겹치지 않게.
 *   닫았을 때 기준을 새 레벨로 적는다(보기 전에 앱을 나가면 다음에 다시). 지도진 계정은 띄우지 않는다.
 *   ?demo=victory · ?demo=victory-league 면 예시로 바로.
 */
import { Suspense, useCallback, useEffect, useState } from "react";
import { lazyOptional } from "@/lib/lazyWithRetry";
import { useSearchParams } from "react-router-dom";

// 승리 포즈 창은 띄울 때 받는다 — 홈 첫 파일을 가볍게 (2026-12-23 · 문서 96)
const VictoryPoseSheet = lazyOptional(() => import("@/components/character/VictoryPoseSheet"));
import { useAuth } from "@/contexts/AuthContext";
import { isStaffProfile } from "@/lib/staffDisplay";
import { baselineOf, decideVictory, parseBaseline, victoryKey, type VictoryMoment } from "@/lib/victoryPose";

const lsGet = (k: string): string | null => {
  try {
    return window.localStorage.getItem(k);
  } catch {
    return null;
  }
};
const lsSet = (k: string, v: string) => {
  try {
    window.localStorage.setItem(k, v);
  } catch {
    /* 저장 공간 */
  }
};

const VictoryPoseHost = () => {
  const { user, progress, profile } = useAuth();
  const [params] = useSearchParams();
  const demoParam = params.get("demo");
  const [moment, setMoment] = useState<VictoryMoment | null>(null);
  const staff = isStaffProfile(profile);
  const league = (progress as { current_rank?: string } | null)?.current_rank ?? null;
  const level = (progress as { current_level?: number } | null)?.current_level ?? null;

  useEffect(() => {
    if (demoParam === "victory") setMoment({ kind: "level", league: "blue", levelInLeague: 2, level: 12 });
    else if (demoParam === "victory-league") setMoment({ kind: "league", league: "blue", levelInLeague: 1, level: 11 });
  }, [demoParam]);

  useEffect(() => {
    if (!user?.id || staff || !league || demoParam?.startsWith("victory")) return;
    const now = baselineOf(league, level);
    const key = victoryKey(user.id);
    const m = decideVictory(parseBaseline(lsGet(key)), now, Number(level) || 1);
    if (!m) {
      lsSet(key, JSON.stringify(now));
      return;
    }
    let tries = 0;
    const t = window.setInterval(() => {
      tries += 1;
      if (!document.querySelector('[role="dialog"], [role="alertdialog"]')) {
        window.clearInterval(t);
        setMoment(m);
      } else if (tries > 80) {
        window.clearInterval(t);
      }
    }, 1500);
    return () => window.clearInterval(t);
  }, [user?.id, staff, league, level, demoParam]);

  const onClose = useCallback(() => {
    setMoment(null);
    if (user?.id && league && !demoParam?.startsWith("victory")) lsSet(victoryKey(user.id), JSON.stringify(baselineOf(league, level)));
  }, [user?.id, league, level, demoParam]);

  if (!moment) return null;
  return (
    <Suspense fallback={null}>
      <VictoryPoseSheet moment={moment} onClose={onClose} />
    </Suspense>
  );
};

export default VictoryPoseHost;

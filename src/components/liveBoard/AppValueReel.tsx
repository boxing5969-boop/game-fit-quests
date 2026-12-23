/**
 * 라이브보드 TV 2번 「마이복서153 가치 전달」 (2026-11-18 대표님 「마이복서153 가치전달하는 영상을 돌리자 1분 간격으로 …
 * 너의 최고성능 프롬프트로 설득력있게 작성해줘」)
 *
 * 1분마다 장면 하나 — 영상처럼 차례로 나타난다(나타날 때 페이드 한 번씩 · 그 뒤엔 그대로 · 무한 움직임 없음):
 *   0초 훅(1줄 상황 + 2줄 빈칸 질문 — 2줄째 민트 칠, 153 쇼츠 프레임) → 2.5초 답 → 3.5초 그림 → 4.5 · 5.5 · 6.5초 증거 세 줄 →
 *   8초 의심 해소 → 9.5초 QR. 맨 위 막대가 장면 수만큼 칸으로 나뉘어 지금 장면이 1분 동안 찬다(인스타 스토리처럼).
 * 장면은 시계로 고른다(분 % 장면 수) — TV 를 껐다 켜도 · 20분 새로고침에도 이어서, 중간에 켜면 그 장면의 그 자리부터.
 * 숫자는 board_app_pulse(TV 열쇠 · 지난 28일 합계) — 함수가 없거나 못 읽으면 숫자 없이 같은 장면(글은 src/lib/appValueReel.ts).
 * 글자는 28px 이상. 칸 크기에 맞춰 다섯 단계 중 넘치지 않는 가장 큰 것 — 왼쪽 글과 오른쪽 색 칸(그림 · QR)을 따로 잰다(Tv2Poster).
 * 2026-11-26 「체육관 공지사항」 탭: 공지가 있는 지점은 Tv2Tabs 가 이 장면과 공지를 1분씩 번갈아 — 그때는 tabs 로 시계 · 두 분에 한 장면.
 * 2026-12-22 대표님 「전체적인 디자인을 다시 해줘 대기업처럼」 → 시안 → 「적용하자」: 공지와 같은 포스터 틀(Tv2Poster) —
 *   장면마다 색 칸 하나(SCENE_TONE) · 그림은 칸 색 위 3D 아이콘 + 글(AppValueVisuals) · 탭 표시는 TV 맨 위 막대(Tv2TopTabs)로.
 */
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { readBoardKey } from "@/lib/boardKey";
import { kstToday } from "@/lib/attendanceCheer";
import {
  SCENE_BEATS,
  SCENE_MS,
  buildReel,
  normalizePulse,
  sceneIndexAt,
  type AppPulse,
  type MileageRules,
  type ValueScene,
  type ValueSceneId,
} from "@/lib/appValueReel";
import { AppValueVisual } from "@/components/liveBoard/AppValueVisuals";
import Tv2Poster from "@/components/liveBoard/Tv2Poster";
import type { Tv2Tone } from "@/components/liveBoard/tv2CardFit";

// 포스터 틀 · 글 크기 단계는 공지와 같은 Tv2Poster · tv2CardFit.ts (2026-12-22 TV 2번 새 판)

async function fetchAppPulse(branchName: string): Promise<AppPulse | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any).rpc("board_app_pulse", {
      p_branch: branchName,
      p_key: readBoardKey(branchName),
    });
    if (error) return null;
    return normalizePulse(data);
  } catch {
    return null;
  }
}

/** 장면 → 칸 색 (2026-12-22 TV 2번 새 판) — 공지 칸 색(금 · 크림)과 겹치지 않게 민트 · 흰 · 산호 · 파랑을 돌려 쓴다 · 마일리지만 금 */
const SCENE_TONE: Record<ValueSceneId, Tv2Tone> = {
  record: "mint",
  level: "white",
  learn: "coral",
  mileage: "gold",
  calendar: "mint",
  promise: "blue",
  together: "coral",
  bodymind: "blue",
  market: "white",
};

const SceneView = ({
  scene,
  startedAt,
  index,
  total,
  tabbed = false,
}: {
  scene: ValueScene;
  startedAt: number;
  index: number;
  total: number;
  /** 「체육관 공지사항」 탭과 번갈아 도는 지점 — 맨 위 막대에 두 탭 */
  tabbed?: boolean;
}) => (
  <Tv2Poster
    label={`마이복서153 · ${scene.tag}`}
    data={{ "data-scene": scene.id }}
    tone={SCENE_TONE[scene.id]}
    tag={scene.tag}
    kicker={scene.kicker}
    hook={scene.hook}
    answer={scene.answer}
    proofs={scene.proofs}
    ease={scene.ease}
    hero={(level) => <AppValueVisual visual={scene.visual} level={level} />}
    qr={scene.qr}
    startedAt={startedAt}
    ms={SCENE_MS}
    index={index}
    total={total}
    beats={SCENE_BEATS}
    now={{ tab: "value", index, total, tabbed }}
  />
);

interface Props {
  branchName: string;
  /** 수상자 축하가 읽은 마일리지 규칙 — board_app_pulse 가 없을 때 예비 */
  awardsRules?: MileageRules | null;
  /**
   * 「체육관 공지사항」 탭과 번갈아 돌 때(Tv2Tabs · 2026-11-26) — 바깥이 주는 시계(now) · 몇 분에 한 장면씩(pace) · 머리에 두 탭 표시.
   * 없으면 예전 그대로(자기 시계 · 1분마다 · 머리 「마이복서153」).
   */
  tabs?: { now: number; pace: number; /** 차례를 바깥이 정할 때(영상 탭이 있는 지점) — 몇 번째 장면 · 시작 시각 */ round?: number; startedAt?: number };
}

const AppValueReel = ({ branchName, awardsRules = null, tabs }: Props) => {
  const { data: pulse, isPending } = useQuery({
    queryKey: ["153tv", "app-pulse", branchName],
    queryFn: () => fetchAppPulse(branchName),
    staleTime: 30 * 60 * 1000,
    refetchInterval: 30 * 60 * 1000,
    retry: 1,
    enabled: !!branchName,
  });

  // 1분이 바뀌는 순간마다 다시 그린다(시계 기준) — 탭 보드가 시계를 주면(tabs) 자기 시계는 쉰다
  const driven = !!tabs;
  const [ownNow, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (driven) return;
    let t = 0;
    const schedule = () => {
      const wait = SCENE_MS - (Date.now() % SCENE_MS) + 40;
      t = window.setTimeout(() => {
        setNow(Date.now());
        schedule();
      }, wait);
    };
    schedule();
    return () => window.clearTimeout(t);
  }, [driven]);
  const now = tabs?.now ?? ownNow;

  const today = kstToday(now);
  const scenes = useMemo(
    () => buildReel({ branch: branchName, pulse: pulse ?? null, awardsRules, today }),
    [branchName, pulse, awardsRules, today],
  );

  // 숫자를 읽는 동안은 비워 둔다(장면 수가 바뀌며 바로 다른 장면으로 넘어가지 않게) — 못 읽으면 숫자 없이
  if (isPending && !!branchName) return null;
  if (!scenes.length) return null;

  const index = tabs?.round !== undefined ? tabs.round % scenes.length : sceneIndexAt(now, scenes.length, tabs?.pace ?? 1);
  const scene = scenes[index];
  const startedAt = tabs?.startedAt ?? now - (now % SCENE_MS);
  return (
    <SceneView
      key={`${scene.id}:${startedAt}`}
      scene={scene}
      startedAt={startedAt}
      index={index}
      total={scenes.length}
      tabbed={driven}
    />
  );
};

export default AppValueReel;

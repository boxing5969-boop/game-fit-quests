// 레벨별 영상 마스터 — 관장님이 올린 훈련 영상(missions + mission_videos)을
// 해당 레벨에서 "집에서 예습하는 영상 마스터" 목록으로 제공한다.
// 시청 완료 체크는 로컬(기기)에 저장 — 서버 스키마 변경 없이 동작.
import { useMemo, useState, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  MISSION_VIDEO_EMBED,
  primaryMissionVideo,
  videoVariants,
  type MissionVideoRow,
  type VideoVariant,
} from "@/lib/missionVideos";

export interface LevelVideo {
  id: string;
  title: string;
  description: string | null;
  keyPoints: string[];
  /** 대표 영상 (sort_order 0 — 보통 관장님 실사 시범) */
  videoUrl: string;
  posterUrl: string | null;
  sortOrder: number;
  /** 대표 영상을 포함한 모든 버전 (실사 · 애니메이션 — 2026-10-01). 하나뿐이면 길이 1 */
  variants: VideoVariant[];
}

/** 유튜브 URL → embed/썸네일에 쓰는 video id */
export const youtubeId = (url: string): string | null => {
  const m = url.match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([A-Za-z0-9_-]{6,})/);
  return m ? m[1] : null;
};

export const youtubeThumb = (url: string): string | null => {
  const id = youtubeId(url);
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
};

/** 제목의 "[복싱/줄넘기] 좌우 리듬ㅣ설명" → { tag:'줄넘기', name:'좌우 리듬', sub:'설명' } */
export const parseVideoTitle = (raw: string) => {
  const tagMatch = raw.match(/^\[[^/\]]*\/?([^\]]*)\]\s*/);
  const tag = tagMatch ? tagMatch[1].trim() : "";
  const rest = raw.replace(/^\[[^\]]*\]\s*/, "");
  const [name, ...subParts] = rest.split("ㅣ");
  return { tag, name: name.trim(), sub: subParts.join("ㅣ").trim() };
};

type MissionRow = {
  id: string; title: string; description: string | null;
  key_point_1: string | null; key_point_2: string | null; key_point_3: string | null;
  sort_order: number | null;
  mission_videos: MissionVideoRow[] | null;
};

const MISSION_COLS =
  `id, title, description, key_point_1, key_point_2, key_point_3, sort_order, ${MISSION_VIDEO_EMBED}`;

const mapMissions = (data: unknown): LevelVideo[] =>
  ((data || []) as unknown as MissionRow[])
    .map((m) => {
      // 한 동작에 영상이 여러 개(실사 · 애니메이션)여도 대표는 sort_order 0 — DB 가 돌려주는 순서에 맡기지 않는다
      const v = primaryMissionVideo(m.mission_videos);
      return {
        id: m.id,
        title: m.title,
        description: m.description,
        keyPoints: [m.key_point_1, m.key_point_2, m.key_point_3].filter(Boolean) as string[],
        videoUrl: v?.video_url?.trim() || "",
        posterUrl: v?.poster_url || null,
        sortOrder: m.sort_order ?? 0,
        variants: videoVariants(m.mission_videos),
      };
    })
    .filter((v) => !!v.videoUrl);

export const useLevelVideos = (league: string, levelNumber: number) =>
  useQuery({
    queryKey: ["level-videos", league, levelNumber],
    enabled: !!league && levelNumber > 0,
    staleTime: 60 * 60_000, // 거의 안 바뀜 · 고친 기기는 invalidate 로 바로 (12-29)
    queryFn: async (): Promise<LevelVideo[]> => {
      const { data, error } = await supabase
        .from("missions")
        .select(`${MISSION_COLS}, levels!inner(rank_name, level_number)`)
        .eq("is_active", true)
        // 워밍업 참고 영상(줄넘기 등)은 레벨 영상이 아니다 — 워밍업 칸(useWarmupVideos)에서 따로 보여준다
        .neq("category", "warmup")
        .eq("levels.rank_name", league as never)
        .eq("levels.level_number", levelNumber)
        .order("sort_order", { ascending: true });
      if (error) throw error;
      return mapMissions(data);
    },
  });

/**
 * 🔥 워밍업 참고 영상 — 레벨과 상관없이 운동 전 몸풀기용 (missions.category = 'warmup', 2026-09-29).
 * 따라했어요·레벨 진행에는 들어가지 않는다.
 */
export const useWarmupVideos = () =>
  useQuery({
    queryKey: ["level-videos", "warmup"],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<LevelVideo[]> => {
      const { data, error } = await supabase
        .from("missions")
        .select(MISSION_COLS)
        .eq("is_active", true)
        .eq("category", "warmup")
        .order("sort_order", { ascending: true });
      if (error) throw error;
      return mapMissions(data);
    },
  });

/**
 * 보관함용 — 저장해 둔 미션 id 로 직접 조회한다.
 * 예전에는 보관함이 월드 영상(W:)만 걸러내서, 레벨 미션 영상(L:)을 담아도
 * 보관함이 늘 비어 보였다.
 */
export const useLevelVideosByIds = (ids: string[]) => {
  const key = useMemo(() => [...ids].sort().join(","), [ids]);
  return useQuery({
    queryKey: ["level-videos-by-ids", key],
    enabled: ids.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<LevelVideo[]> => {
      const { data, error } = await supabase
        .from("missions")
        .select(MISSION_COLS)
        .in("id", ids)
        .eq("is_active", true)
        .order("sort_order", { ascending: true });
      if (error) throw error;
      return mapMissions(data);
    },
  });
};

/** 시청 완료 체크 — 기기 로컬 저장 (레벨별) */
const WATCH_KEY = "153_video_watched";
const loadWatched = (): Record<string, true> => {
  try {
    return JSON.parse(localStorage.getItem(WATCH_KEY) || "{}");
  } catch {
    return {};
  }
};

export const useWatchedVideos = () => {
  const [watched, setWatched] = useState<Record<string, true>>(loadWatched);
  const toggle = useCallback((id: string) => {
    setWatched((prev) => {
      const next = { ...prev };
      if (next[id]) delete next[id];
      else next[id] = true;
      // 사파리 시크릿 모드 등 저장이 막힌 환경에서 여기서 던지면 화면이 통째로 죽는다.
      try { localStorage.setItem(WATCH_KEY, JSON.stringify(next)); } catch { /* 저장 실패는 무시 */ }
      return next;
    });
  }, []);
  const countFor = useCallback(
    (ids: string[]) => ids.filter((id) => watched[id]).length,
    [watched],
  );
  return useMemo(() => ({ watched, toggle, countFor }), [watched, toggle, countFor]);
};

import { Fragment, useState, useRef, useMemo } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { invalidateMissionVideoQueries } from "@/lib/missionVideoQueries";
import { toast } from "sonner";
import {
  Plus,
  Pencil,
  Trash2,
  X,
  Upload,
  Loader2,
  Lock,
  Play,
  Clock,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

import { useAuth } from "@/contexts/AuthContext";
import { MasterProgressCard } from "@/components/master/MasterProgressCard";
import {
  useMissions,
  useMyMissionSubmissions,
  useSubmitMission,
  isWarmupMission,
} from "@/hooks/useMissionData";
import { useLevels } from "@/hooks/useQuestData";
import { supabase } from "@/integrations/supabase/client";
import { celebrateSmall } from "@/lib/celebrations";
import { cn } from "@/lib/utils";
import type { Enums } from "@/integrations/supabase/types";

import VideoPlayer, { type PlayerVariant } from "@/components/VideoPlayer";
import { useBackClose } from "@/hooks/useBackClose";
import WhiteLeagueTab from "@/components/WhiteLeagueTab";
import { learnVideos, type LearnMissionSource } from "@/lib/learnMissions";
import { isInstagramUrl, learnPbVideos, learnPrograms, type LearnExtra } from "@/lib/learnExtras";
import { learnIllustOf } from "@/data/learnIllust";
import { learnGuideOf } from "@/data/learnGuide";
import { TEST153_STATIONS } from "@/lib/test153";
import { useLearnPrograms } from "@/services/learnExtrasService";
import { REAL_TECH_ASPECT, realTechExtras } from "@/lib/realTech";
import { REAL_TECH } from "@/data/realTech";
import {
  extraVariantLabels,
  primaryMissionVideo,
  videoVariants,
  type MissionVideoRow,
} from "@/lib/missionVideos";
import { Input } from "@/components/ui/input";
import { toGlobalLevel } from "@/lib/rankLabels";
import { parseVideoTitle } from "@/hooks/useLevelVideos";

import {
  AppPage,
  PageHeader,
} from "@/components/ui/rankingup";

type MissionTab = "white" | "missions";
type MissionStatus = "locked" | "active" | "pending" | "complete";

const RANK_ORDER: Enums<"rank_name">[] = ["white", "blue", "red", "black"];
const RANK_LABELS: Record<string, string> = {
  white: "화이트",
  blue: "블루",
  red: "레드",
  black: "블랙",
};

/**
 * League accent — used for the left-side dot, progress fill, and small
 * pills only. Card surface stays dark so the screen doesn't become a
 * wash of league colors.
 */
const LEAGUE_ACCENT: Record<string, { dot: string; fill: string; text: string }> = {
  white: {
    dot: "bg-[hsl(220_14%_71%)]",
    fill: "bg-[hsl(220_14%_71%)]",
    text: "text-[hsl(220_14%_85%)]",
  },
  blue: {
    dot: "bg-accent",
    fill: "bg-accent",
    text: "text-accent",
  },
  red: {
    dot: "bg-destructive",
    fill: "bg-destructive",
    text: "text-destructive",
  },
  black: {
    dot: "bg-reward",
    fill: "bg-reward",
    text: "text-reward",
  },
};

interface MissionForm {
  title: string;
  description: string;
  level_id: string;
  difficulty: number;
  xp_reward: number;
  sort_order: number;
  key_point_1: string;
  key_point_2: string;
  key_point_3: string;
  video_url: string;
  poster_url: string;
  /** level: 레벨 미션 / warmup: 워밍업 참고 영상 (레벨 목록·진행률·제출에서 빠진다) */
  category: "level" | "warmup";
}
/** 워밍업 참고 영상 행에 필요한 필드만 (useMissions 결과의 부분 집합) */
type WarmupMission = {
  id: string;
  title: string;
  key_point_1: string;
  key_point_2: string;
  key_point_3: string;
  mission_videos?: MissionVideoRow[] | null;
};

/** 플레이어의 '실사 | 애니메이션' 칸 — 미션의 영상 버전들 */
const playerVariantsOf = (rows: MissionVideoRow[] | null | undefined): PlayerVariant[] =>
  videoVariants(rows).map((v) => ({ label: v.label, videoUrl: v.videoUrl, posterUrl: v.posterUrl }));

const emptyMissionForm: MissionForm = {
  title: "",
  description: "",
  level_id: "",
  difficulty: 1,
  xp_reward: 20,
  sort_order: 0,
  key_point_1: "",
  key_point_2: "",
  key_point_3: "",
  video_url: "",
  poster_url: "",
  category: "level",
};

const MissionsPage = () => {
  const navigate = useNavigate();
  const { progress, role, user, refreshProgress } = useAuth();
  const { data: missions, isLoading } = useMissions();
  const { data: submissions } = useMyMissionSubmissions();
  const submitMission = useSubmitMission();
  const { data: levels } = useLevels();
  const qc = useQueryClient();
  const [adminClearing, setAdminClearing] = useState(false);
  // 2026-11-13 대표님 「추천대로 진행」 — 토글(올리그 / 레벨 미션 영상)을 없애고 한 화면 세 칸(WhiteLeagueTab).
  //   예전 '레벨 미션 영상' 보기는 지우지 않고 「레벨 미션 영상 전체 ›」 한 줄 안으로 — 주소 ?v=videos (뒤로 가기로 돌아온다)
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const missionTab: MissionTab = params.get("v") === "videos" ? "missions" : "white";
  const openMissionVideos = () => {
    const next = new URLSearchParams(params);
    next.set("v", "videos");
    setParams(next);
    window.scrollTo({ top: 0 });
  };
  const closeMissionVideos = () => {
    // 이 앱 안에서 들어왔으면 뒤로, 주소로 바로 열었으면 첫 화면으로
    if (location.key !== "default") navigate(-1);
    else {
      const next = new URLSearchParams(params);
      next.delete("v");
      setParams(next, { replace: true });
    }
  };
  const isAdmin = role === "admin" || role === "super_admin";

  // Admin form state
  const [showForm, setShowForm] = useState(false);
  // 휴대폰 뒤로가기 = 미션 추가 · 고치기 창 닫기 (2026-11-17 — 예전엔 훈련 탭을 떠났다)
  useBackClose(showForm, () => setShowForm(false));
  const [editingId, setEditingId] = useState<string | null>(null);
  // 고치는 미션에 대표 말고 다른 영상 버전(애니메이션 등)이 붙어 있으면 그 이름들 — 폼에 안내만 한다
  const [editingExtras, setEditingExtras] = useState<string[]>([]);
  const [form, setForm] = useState<MissionForm>(emptyMissionForm);
  const [saving, setSaving] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadingPoster, setUploadingPoster] = useState(false);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const posterInputRef = useRef<HTMLInputElement>(null);

  const [videoModal, setVideoModal] = useState<{
    show: boolean;
    videoUrl: string;
    posterUrl: string | null;
    title: string;
    keyPoints: string[];
    missionId: string;
    canSubmit: boolean;
    /** 워밍업 참고 영상 — 도전 시작·즉시 클리어 버튼 없이 보기만 */
    reference?: boolean;
    /** 실사 · 애니메이션 같은 버전 (대표 포함) */
    variants?: PlayerVariant[];
    /** 153 영상(153플레이 · 153 PB) — 영상 아래 설명 한 단락 (2026-11-16) */
    description?: string;
    /** 영상 칸 비율(가로 ÷ 세로) — 153 PB 시범은 정사각 1 · 없으면 16:9 */
    aspect?: number;
    /** 2컷 동작 그림 — 영상 아래 · 설명 위 (2026-11-18 · data/learnIllust) */
    illustration?: string | null;
    guide?: ReturnType<typeof learnGuideOf>;
  } | null>(null);

  // League expand/collapse — default: current rank expanded.
  const [expandedRanks, setExpandedRanks] = useState<Set<string>>(
    () => new Set([progress?.current_rank ?? "white"]),
  );
  const toggleRank = (rank: string) =>
    setExpandedRanks((prev) => {
      const next = new Set(prev);
      if (next.has(rank)) next.delete(rank);
      else next.add(rank);
      return next;
    });

  // `grouped` must be computed before any early return so the hook
  // order is stable on every render.
  const grouped = useMemo(
    () =>
      RANK_ORDER.map((rank) => {
        const rankLevels = (levels || [])
          .filter((l) => l.rank_name === rank)
          .sort((a, b) => a.level_number - b.level_number);
        const rankMissions = rankLevels.flatMap((level) =>
          (missions || [])
            // 워밍업 참고 영상은 레벨 미션이 아니다 — 위의 🔥 워밍업 칸에서 따로 보여준다
            .filter((m) => m.level_id === level.id && !isWarmupMission(m))
            .map((m) => ({ mission: m, level })),
        );
        return { rank, rankLevels, rankMissions };
      }),
    [levels, missions],
  );

  // (훅이라 아래 early return 앞에 둔다)
  // 영상으로 배우기 칸 — 워밍업 영상 + 레벨 미션 영상(같은 영상은 한 번 · 실사/애니는 한 칸) (2026-11-16 대표님 「레벨 1부터 레벨10까지 영상 … 모두 볼수있게」)
  const learnList = useMemo(() => learnVideos((missions || []) as unknown as LearnMissionSource[]), [missions]);
  // + 마이복서153 안의 다른 153 영상 — 153플레이의 153복싱짐 영상(레벨 미션과 같은 영상은 빼고) · 153 PB 종목 시범 (같은 날 「마이복서 153에있는 영상도 활용해서」)
  const programsQ = useLearnPrograms(missionTab === "white");
  const learnExtras = useMemo((): LearnExtra[] => {
    const byId = new Map((missions || []).map((m) => [m.id, m]));
    const urls = learnList.flatMap((v) =>
      v.memberIds.map((id) => primaryMissionVideo(byId.get(id)?.mission_videos as MissionVideoRow[] | null)?.video_url ?? ""),
    );
    // 실전 기술 — 관장님 시합 · 스파링 기술 영상(최근 것이 맨 위 · 2026-12-24 · 문서 98)
    return [...realTechExtras(REAL_TECH), ...learnPrograms(programsQ.data ?? [], urls), ...learnPbVideos(TEST153_STATIONS)];
  }, [missions, learnList, programsQ.data]);
  const learnShelfItems = useMemo(
    () => [
      ...learnList.map((v) => ({ id: v.id, title: v.title, poster: v.poster, level: v.level, shelf: v.shelf })),
      ...learnExtras.map((x) => ({
        id: x.id,
        title: x.title,
        poster: x.poster,
        level: x.level,
        shelf: x.shelf,
        extra: true,
        badge: x.badge,
        reel: isInstagramUrl(x.videoUrl),
        scene: x.sceneText,
      })),
    ],
    [learnList, learnExtras],
  );

  if (!progress) return null;

  const currentGlobal =
    RANK_ORDER.indexOf(progress.current_rank as Enums<"rank_name">) * 10 +
    progress.current_level;
  const submissionMap = new Map(
    (submissions || []).map((s) => [s.mission_id, s.status]),
  );

  const sortedLevels = (levels || []).sort((a, b) => {
    const ri =
      RANK_ORDER.indexOf(a.rank_name) - RANK_ORDER.indexOf(b.rank_name);
    return ri !== 0 ? ri : a.level_number - b.level_number;
  });

  const getMissionStatus = (mission: any): MissionStatus => {
    const sub = submissionMap.get(mission.id);
    if (sub === "approved") return "complete";
    if (sub === "pending") return "pending";
    const level = mission.levels;
    if (level) {
      const missionGlobal =
        RANK_ORDER.indexOf(level.rank_name) * 10 + level.level_number;
      if (missionGlobal > currentGlobal) return "locked";
      if (missionGlobal < currentGlobal) return "complete";
    }
    return "active";
  };

  // 진행률은 레벨 미션만 센다 — 워밍업 참고 영상(제출 없음)은 뺀다
  const levelMissionList = (missions || []).filter((m) => !isWarmupMission(m));
  const warmupMissions = (missions || []).filter((m) => isWarmupMission(m));
  const totalMissions = levelMissionList.length;
  const completedCount = levelMissionList.filter(
    (m) => submissionMap.get(m.id) === "approved",
  ).length;
  const progressPct =
    totalMissions > 0 ? Math.round((completedCount / totalMissions) * 100) : 0;

  const handleSubmit = async (missionId: string) => {
    try {
      if (isAdmin && user) {
        setAdminClearing(true);
        await submitMission.mutateAsync({ missionId });
        const { data: sub } = await supabase
          .from("mission_submissions")
          .select("id")
          .eq("user_id", user.id)
          .eq("mission_id", missionId)
          .eq("status", "pending")
          .order("requested_at", { ascending: false })
          .limit(1)
          .single();
        if (sub)
          await supabase.rpc("approve_mission_submission", {
            _submission_id: sub.id,
          });
        refreshProgress();
        qc.invalidateQueries({ queryKey: ["my-mission-submissions"] });
        qc.invalidateQueries({ queryKey: ["xp-logs"] });
        setAdminClearing(false);
        celebrateSmall();
        toast.success("즉시 클리어! ⚡🥊");
      } else {
        await submitMission.mutateAsync({ missionId });
        celebrateSmall();
        toast.success("완료 요청을 보냈습니다! 🥊");
      }
      setVideoModal(null);
    } catch {
      setAdminClearing(false);
      toast.error("요청 실패");
    }
  };

  const openVideo = (mission: any) => {
    const video = primaryMissionVideo(mission.mission_videos as MissionVideoRow[] | null);
    if (!video) {
      toast.error("영상이 아직 등록되지 않았습니다");
      return;
    }
    const status = getMissionStatus(mission);
    setVideoModal({
      show: true,
      videoUrl: video.video_url,
      posterUrl: video.poster_url,
      title: mission.title,
      keyPoints: [
        mission.key_point_1,
        mission.key_point_2,
        mission.key_point_3,
      ],
      missionId: mission.id,
      canSubmit: status === "active",
      variants: playerVariantsOf(mission.mission_videos),
      illustration: learnIllustOf([mission.id]),
      guide: learnGuideOf([mission.id]),
    });
  };

  // 🔥 워밍업 참고 영상 — 제출·즉시 클리어 없이 보기만 한다
  const openWarmup = (mission: WarmupMission, variantsOverride?: PlayerVariant[], illustIds?: string[]) => {
    const video = primaryMissionVideo(mission.mission_videos);
    if (!video) {
      toast.error("영상이 아직 등록되지 않았습니다");
      return;
    }
    setVideoModal({
      show: true,
      videoUrl: video.video_url ?? "",
      posterUrl: video.poster_url,
      title: mission.title,
      keyPoints: [
        mission.key_point_1,
        mission.key_point_2,
        mission.key_point_3,
      ],
      missionId: mission.id,
      canSubmit: false,
      reference: true,
      variants: variantsOverride ?? playerVariantsOf(mission.mission_videos),
      illustration: learnIllustOf(illustIds ?? [mission.id]),
      guide: learnGuideOf(illustIds ?? [mission.id]),
    });
  };

  // 영상으로 배우기의 미션 칸 — 같은 동작 다른 버전(실사 · 애니)이면 플레이어 위 버전 칸으로 바꿔 본다
  const openLearnVideo = (id: string) => {
    // 153 영상(153플레이 · 153 PB) — 레벨 미션 영상과 같은 플레이어(가로 영상 + 설명 + 핵심 포인트) · 보기만
    const extra = learnExtras.find((x) => x.id === id);
    if (extra) {
      setVideoModal({
        show: true,
        videoUrl: extra.videoUrl,
        posterUrl: extra.poster,
        title: extra.title,
        keyPoints: extra.points,
        description: extra.description,
        missionId: extra.id,
        canSubmit: false,
        reference: true,
        aspect: extra.kind === "pb" ? 1 : extra.kind === "real" ? REAL_TECH_ASPECT : undefined,
        illustration: extra.page ?? learnIllustOf([extra.id]),
        guide: learnGuideOf([extra.id]),
      });
      return;
    }
    const all = missions || [];
    const main = all.find((m) => m.id === id);
    if (!main) return;
    const item = learnList.find((v) => v.id === id);
    if (!item || item.memberIds.length < 2) {
      openWarmup(main, undefined, [main.id, ...(item?.memberIds ?? [])]);
      return;
    }
    const variants: PlayerVariant[] = item.memberIds.flatMap((mid, i) => {
      const v = primaryMissionVideo(all.find((m) => m.id === mid)?.mission_videos);
      const url = (v?.video_url ?? "").trim();
      return url ? [{ label: item.variantLabels[i] || `영상 ${i + 1}`, videoUrl: url, posterUrl: v?.poster_url ?? null }] : [];
    });
    openWarmup(main, variants, [main.id, ...item.memberIds]);
  };

  const handleFileUpload = async (file: File, type: "video" | "poster") => {
    const setUploading =
      type === "video" ? setUploadingVideo : setUploadingPoster;
    setUploading(true);
    try {
      const ext = file.name.split(".").pop() || (type === "video" ? "mp4" : "jpg");
      const path = `${type}s/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
      const { error } = await supabase.storage
        .from("mission-videos")
        .upload(path, file);
      if (error) throw error;
      const { data: urlData } = supabase.storage
        .from("mission-videos")
        .getPublicUrl(path);
      if (type === "video") setForm((f) => ({ ...f, video_url: urlData.publicUrl }));
      else setForm((f) => ({ ...f, poster_url: urlData.publicUrl }));
      toast.success(
        type === "video" ? "영상 업로드 완료" : "포스터 업로드 완료",
      );
    } catch (e: any) {
      toast.error(e?.message || "업로드 실패");
    } finally {
      setUploading(false);
    }
  };

  const openEditMission = (mission: any) => {
    // 대표 영상(sort_order 0)만 고친다 — 애니메이션 같은 다른 버전은 그대로 둔다
    const video = primaryMissionVideo(mission.mission_videos as MissionVideoRow[] | null);
    setEditingExtras(extraVariantLabels(videoVariants(mission.mission_videos as MissionVideoRow[] | null)));
    setForm({
      title: mission.title,
      description: mission.description,
      level_id: mission.level_id,
      difficulty: mission.difficulty,
      xp_reward: mission.xp_reward,
      sort_order: mission.sort_order,
      key_point_1: mission.key_point_1,
      key_point_2: mission.key_point_2,
      key_point_3: mission.key_point_3,
      video_url: video?.video_url || "",
      poster_url: video?.poster_url || "",
      category: isWarmupMission(mission) ? "warmup" : "level",
    });
    setEditingId(mission.id);
    setShowForm(true);
  };

  const handleSaveMission = async () => {
    if (!form.title.trim() || !form.level_id) {
      toast.error("제목과 레벨을 입력해주세요");
      return;
    }
    setSaving(true);
    try {
      const missionData = {
        title: form.title.trim(),
        description: form.description.trim(),
        level_id: form.level_id,
        difficulty: form.difficulty,
        xp_reward: form.xp_reward,
        sort_order: form.sort_order,
        key_point_1: form.key_point_1.trim(),
        key_point_2: form.key_point_2.trim(),
        key_point_3: form.key_point_3.trim(),
        category: form.category,
      };
      if (editingId) {
        const { error } = await supabase
          .from("missions")
          .update(missionData)
          .eq("id", editingId);
        if (error) throw error;
        if (form.video_url.trim()) {
          // 대표 영상 행 — 버전(애니메이션 등)이 여러 개면 sort_order 가 가장 작은(먼저 올린) 것
          const { data: existingVideo } = await supabase
            .from("mission_videos")
            .select("id")
            .eq("mission_id", editingId)
            .order("sort_order", { ascending: true })
            .order("created_at", { ascending: true })
            .limit(1)
            .maybeSingle();
          if (existingVideo) {
            const { error: vErr } = await supabase
              .from("mission_videos")
              .update({
                video_url: form.video_url.trim(),
                poster_url: form.poster_url.trim() || null,
              })
              .eq("id", existingVideo.id);
            if (vErr) throw vErr;
          } else {
            const { error: vErr } = await supabase.from("mission_videos").insert({
              mission_id: editingId,
              video_url: form.video_url.trim(),
              poster_url: form.poster_url.trim() || null,
            });
            if (vErr) throw vErr;
          }
        }
        toast.success("미션 수정 완료 ✅");
      } else {
        const { data: newMission, error } = await supabase
          .from("missions")
          .insert(missionData)
          .select("id")
          .single();
        if (error) throw error;
        if (form.video_url.trim() && newMission) {
          const { error: vErr } = await supabase.from("mission_videos").insert({
            mission_id: newMission.id,
            video_url: form.video_url.trim(),
            poster_url: form.poster_url.trim() || null,
          });
          if (vErr) throw vErr;
        }
        toast.success("미션 추가 완료 ✅");
      }
      invalidateMissionVideoQueries(qc);
      setShowForm(false);
      setEditingId(null);
      setForm(emptyMissionForm);
    } catch (e: any) {
      toast.error(e?.message || "저장 실패");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMission = async (id: string, title: string) => {
    if (!confirm(`"${title}" 미션을 삭제하시겠습니까?`)) return;
    try {
      await supabase.from("mission_videos").delete().eq("mission_id", id);
      const { error } = await supabase.from("missions").delete().eq("id", id);
      if (error) throw error;
      toast.success("미션 삭제 완료");
      invalidateMissionVideoQueries(qc);
    } catch {
      toast.error("삭제 실패");
    }
  };

  return (
    <AppPage
      header={
        <PageHeader
          title={missionTab === "missions" ? "레벨 미션 영상" : "훈련"}
          leftAction={
            missionTab === "missions" ? (
              <button
                type="button"
                onClick={closeMissionVideos}
                aria-label="훈련으로 돌아가기"
                className="-ml-2 flex h-9 w-9 items-center justify-center rounded-full active:bg-secondary"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            ) : undefined
          }
          // 내 정보는 아래 탭에 있다 — 머리글 단추는 관리자 '추가'만 (2026-10-28 리디자인)
          rightAction={
            isAdmin ? (
              <button
                onClick={() => {
                  setEditingId(null);
                  setForm(emptyMissionForm);
                  setShowForm(true);
                }}
                aria-label="미션 추가"
                className="flex h-9 items-center gap-1 rounded-pill bg-primary px-3 text-label font-bold text-primary-foreground active:scale-95"
              >
                <Plus className="h-3.5 w-3.5" /> 추가
              </button>
            ) : undefined
          }
          sticky
        />
      }
    >
      <div data-tour="missions-official-training" className="space-y-6">
        {/* 64-I: 마스터 로드 진행도 카드 — 홈 → /missions 이전.
            master_track_unlocked=true (40 레벨 달성) 회원만 노출. */}
        {(progress as any)?.master_track_unlocked && (
          <MasterProgressCard
            masterLevel={(progress as any)?.master_level ?? 1}
          />
        )}

        {/* 토글(올리그 / 레벨 미션 영상)은 없앴다 — 튜토리얼 표시 missions-tab-control 은 「영상으로 배우기」 칩 줄로 옮겼다 */}
        {missionTab === "white" ? (
          <WhiteLeagueTab
            onOpenMissionVideos={openMissionVideos}
            warmups={learnShelfItems}
            onOpenWarmup={openLearnVideo}
          />
        ) : (
          <>
            {/* ─── Global progress card — 주인공 '몇 개 완료' 하나 (같은 숫자를 % 로 또 쓰지 않는다) ─── */}
            <section className="surface-card">
              <div className="mb-3">
                <p className="text-label text-muted-foreground font-medium">
                  레벨 미션 완료
                </p>
                <p className="number-font text-title text-foreground">
                  <span className="text-primary">{completedCount}</span>
                  <span className="text-muted-foreground">
                    {" / "}
                    {totalMissions}
                  </span>
                </p>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-pill bg-[hsl(var(--xp-bar-bg))]">
                <div
                  className="h-full rounded-pill bg-[linear-gradient(90deg,hsl(var(--primary))_0%,hsl(8_90%_62%)_100%)] transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </section>

            {/* ─── 🔥 워밍업 영상 — 레벨 미션과 별개, 몸풀기 참고용 (2026-09-29) ─── */}
            {warmupMissions.length > 0 && (
              <section className="overflow-hidden rounded-card border border-border bg-card shadow-elev-1">
                <div className="px-5 py-4">
                  <h3 className="text-heading text-foreground">🔥 워밍업 영상</h3>
                  <p className="text-label text-muted-foreground font-medium">
                    운동 전 몸풀기 · 레벨 미션과 별개예요
                  </p>
                </div>
                <ul className="divide-y divide-border border-t border-border">
                  {warmupMissions.map((mission) => (
                    <WarmupRow
                      key={mission.id}
                      mission={mission}
                      onClick={() => openWarmup(mission)}
                      admin={
                        isAdmin
                          ? {
                              onEdit: () => openEditMission(mission),
                              onDelete: () =>
                                handleDeleteMission(mission.id, mission.title),
                            }
                          : undefined
                      }
                    />
                  ))}
                </ul>
              </section>
            )}

            {/* ─── League sections ─── */}
            {isLoading ? (
              <SkeletonList />
            ) : (
              <div className="space-y-4" data-tutorial-target="first-mission-card">
                {grouped.map(({ rank, rankMissions }) => {
                  if (rankMissions.length === 0) return null;
                  // 미션이 있는 리그가 하나뿐이면 리그 머리글의 'n/m 완료'는 위 카드와 같은 숫자 — 한 번만 쓴다
                  const showLeagueCount = grouped.filter((g) => g.rankMissions.length > 0).length > 1;
                  const completed = rankMissions.filter(
                    ({ mission }) =>
                      submissionMap.get(mission.id) === "approved",
                  ).length;
                  const total = rankMissions.length;
                  const pct = total > 0 ? (completed / total) * 100 : 0;
                  const isExpanded = expandedRanks.has(rank);
                  const leagueComplete = completed === total && total > 0;
                  const accent = LEAGUE_ACCENT[rank];

                  return (
                    <section
                      key={rank}
                      className={cn(
                        "overflow-hidden rounded-card border border-border bg-card shadow-elev-1",
                        leagueComplete &&
                          "border-[#22C55E]/40 shadow-none",
                      )}
                    >
                      {/* League header (toggle) */}
                      <button
                        type="button"
                        data-tour={
                          rank === "white"
                            ? "missions-league-header-white"
                            : undefined
                        }
                        onClick={() => toggleRank(rank)}
                        aria-expanded={isExpanded}
                        className="flex w-full items-center gap-3 px-5 py-4 text-left transition-colors hover:bg-[hsl(var(--surface-2))]/40 active:scale-[0.99]"
                      >
                        <span
                          className={cn(
                            "h-3 w-3 shrink-0 rounded-pill",
                            accent.dot,
                          )}
                          aria-hidden
                        />
                        <div className="min-w-0 flex-1">
                          <h3 className="text-heading text-foreground">
                            {RANK_LABELS[rank]} 리그
                          </h3>
                          {(showLeagueCount || leagueComplete) && (
                            <p className="text-label text-muted-foreground font-medium">
                              {showLeagueCount && (
                                <>
                                  <span className="number-font">
                                    {completed}/{total}
                                  </span>{" "}
                                  완료
                                </>
                              )}
                              {leagueComplete && (
                                <span className="ml-2 text-[#22C55E]">
                                  · 클리어
                                </span>
                              )}
                            </p>
                          )}
                        </div>
                        {/* Compact progress pill */}
                        <div className="hidden w-24 sm:block">
                          <div className="h-1.5 w-full overflow-hidden rounded-pill bg-[hsl(var(--xp-bar-bg))]">
                            <div
                              className={cn(
                                "h-full rounded-pill transition-all",
                                leagueComplete
                                  ? "bg-[#22C55E]"
                                  : accent.fill,
                              )}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                        <ChevronDown
                          className={cn(
                            "h-5 w-5 shrink-0 text-muted-foreground transition-transform",
                            isExpanded && "rotate-180",
                          )}
                        />
                      </button>

                      {/* Mission list */}
                      {isExpanded && (
                        <ul className="border-t border-border divide-y divide-border">
                          {rankMissions.map(({ mission, level }, i) => (
                            <Fragment key={mission.id}>
                              {/* 레벨이 바뀌는 곳에 '레벨 N' 머리글 하나 — 줄마다 LV 칸을 두지 않는다 (2026-10-28 리디자인) */}
                              {(i === 0 || rankMissions[i - 1].level.id !== level.id) && (
                                <li className="bg-muted/40 px-5 py-2 text-label font-bold text-muted-foreground">
                                  레벨 {toGlobalLevel(level.rank_name, level.level_number)}
                                </li>
                              )}
                              <MissionRow
                                mission={mission}
                                level={level}
                                status={getMissionStatus(mission)}
                                onClick={() => openVideo(mission)}
                                admin={
                                  isAdmin
                                    ? {
                                        onEdit: () => openEditMission(mission),
                                        onDelete: () =>
                                          handleDeleteMission(
                                            mission.id,
                                            mission.title,
                                          ),
                                      }
                                    : undefined
                                }
                              />
                            </Fragment>
                          ))}
                        </ul>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* ─── Video modal ─── */}
      {videoModal?.show && (
        <VideoPlayer
          videoUrl={videoModal.videoUrl}
          posterUrl={videoModal.posterUrl}
          variants={videoModal.variants}
          title={videoModal.title}
          keyPoints={videoModal.keyPoints}
          description={videoModal.description}
          aspect={videoModal.aspect}
          illustration={videoModal.illustration}
          guide={videoModal.guide}
          onClose={() => setVideoModal(null)}
          onStartChallenge={
            !videoModal.reference && (videoModal.canSubmit || isAdmin)
              ? () => handleSubmit(videoModal.missionId)
              : undefined
          }
          challengeDisabled={submitMission.isPending || adminClearing}
          challengeLabel={
            submitMission.isPending || adminClearing
              ? "처리 중..."
              : isAdmin
                ? "⚡ 즉시 클리어"
                : "🥊 도전 시작"
          }
        />
      )}

      {/* ─── Admin form modal — BottomNav(z-50) 위로 z-[70] / 하단 nav 영역 만큼 padding-bottom ─── */}
      {showForm && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-foreground/30 backdrop-blur-sm"
          onClick={() => setShowForm(false)}
        >
          <div
            className="w-full max-w-lg animate-slide-up rounded-t-hero border-t border-border bg-card p-6 shadow-elev-3 max-h-[85vh] overflow-y-auto pb-[calc(env(safe-area-inset-bottom)+5rem)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-heading text-foreground">
                {editingId ? "✏️ 미션 수정" : "➕ 새 미션 추가"}
              </h3>
              <button
                onClick={() => setShowForm(false)}
                className="rounded-pill bg-secondary p-2 active:scale-95"
              >
                <X className="h-4 w-4 text-secondary-foreground" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-label text-muted-foreground font-medium">
                  레벨 *
                </label>
                <select
                  value={form.level_id}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, level_id: e.target.value }))
                  }
                  className="w-full rounded-xl border border-border bg-background px-4 py-3 text-label text-foreground focus:border-primary focus:outline-none font-medium"
                >
                  <option value="">레벨 선택</option>
                  {sortedLevels.map((l) => (
                    <option key={l.id} value={l.id}>
                      {RANK_LABELS[l.rank_name]} Lv.{toGlobalLevel(l.rank_name, l.level_number)} -{" "}
                      {l.title}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    category: f.category === "warmup" ? "level" : "warmup",
                  }))
                }
                aria-pressed={form.category === "warmup"}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-all",
                  form.category === "warmup"
                    ? "border-reward/50 bg-reward/10"
                    : "border-border bg-background",
                )}
              >
                <span className="min-w-0">
                  <span className="block text-label font-bold text-foreground">
                    🔥 워밍업 영상으로 분류
                  </span>
                  <span className="block text-label text-muted-foreground font-medium">
                    켜면 레벨 미션·진행률에서 빠지고 워밍업 칸에만 보여요 (제출 없음)
                  </span>
                </span>
                <span
                  className={cn(
                    "shrink-0 rounded-pill px-2.5 py-1 text-label font-bold",
                    form.category === "warmup"
                      ? "bg-reward text-reward-foreground"
                      : "bg-secondary text-secondary-foreground",
                  )}
                >
                  {form.category === "warmup" ? "켜짐" : "꺼짐"}
                </span>
              </button>
              <div>
                <label className="mb-1 block text-label text-muted-foreground font-medium">
                  미션 제목 *
                </label>
                <Input
                  value={form.title}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, title: e.target.value }))
                  }
                  placeholder="예: 기본 스탠스"
                  className="rounded-xl"
                />
              </div>
              <div>
                <label className="mb-1 block text-label text-muted-foreground font-medium">
                  설명
                </label>
                <textarea
                  value={form.description}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, description: e.target.value }))
                  }
                  placeholder="미션 설명"
                  rows={2}
                  className="w-full rounded-xl border border-border bg-background px-4 py-3 text-label text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none font-medium"
                />
              </div>
              <div className="flex gap-3">
                <div className="flex-1">
                  <label className="mb-1 block text-label text-muted-foreground font-medium">
                    난이도 (1-5)
                  </label>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4, 5].map((d) => (
                      <button
                        key={d}
                        onClick={() =>
                          setForm((f) => ({ ...f, difficulty: d }))
                        }
                        className={cn(
                          "flex-1 rounded-lg py-2 text-label font-bold transition-all",
                          form.difficulty >= d
                            ? "bg-primary text-primary-foreground"
                            : "bg-secondary text-secondary-foreground",
                        )}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="w-24">
                  <label className="mb-1 block text-label text-muted-foreground font-medium">
                    XP
                  </label>
                  <Input
                    type="number"
                    value={form.xp_reward}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        xp_reward: Number(e.target.value),
                      }))
                    }
                    className="rounded-xl"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-label text-muted-foreground font-medium">
                  핵심 포인트
                </label>
                <div className="space-y-2">
                  <Input
                    value={form.key_point_1}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, key_point_1: e.target.value }))
                    }
                    placeholder="핵심 포인트 1"
                    className="rounded-xl"
                  />
                  <Input
                    value={form.key_point_2}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, key_point_2: e.target.value }))
                    }
                    placeholder="핵심 포인트 2"
                    className="rounded-xl"
                  />
                  <Input
                    value={form.key_point_3}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, key_point_3: e.target.value }))
                    }
                    placeholder="핵심 포인트 3"
                    className="rounded-xl"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-label text-muted-foreground font-medium">
                  🎬 영상
                </label>
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileUpload(f, "video");
                  }}
                />
                <div className="flex gap-2">
                  <Input
                    value={form.video_url}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, video_url: e.target.value }))
                    }
                    placeholder="URL 또는 업로드"
                    className="flex-1 rounded-xl"
                  />
                  <button
                    type="button"
                    onClick={() => videoInputRef.current?.click()}
                    disabled={uploadingVideo}
                    className="flex shrink-0 items-center gap-1 rounded-xl bg-secondary px-3 py-2 text-label font-bold text-secondary-foreground active:scale-95 disabled:opacity-50"
                  >
                    {uploadingVideo ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {editingId && editingExtras.length > 0 && (
                  <p className="mt-1 text-label text-muted-foreground font-medium">
                    🎨 {editingExtras.join(" · ")} 버전도 붙어 있어요 — 여기서 고치는 건 대표(실사) 영상이에요
                  </p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-label text-muted-foreground font-medium">
                  🖼️ 포스터
                </label>
                <input
                  ref={posterInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileUpload(f, "poster");
                  }}
                />
                <div className="flex gap-2">
                  <Input
                    value={form.poster_url}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, poster_url: e.target.value }))
                    }
                    placeholder="URL 또는 업로드"
                    className="flex-1 rounded-xl"
                  />
                  <button
                    type="button"
                    onClick={() => posterInputRef.current?.click()}
                    disabled={uploadingPoster}
                    className="flex shrink-0 items-center gap-1 rounded-xl bg-secondary px-3 py-2 text-label font-bold text-secondary-foreground active:scale-95 disabled:opacity-50"
                  >
                    {uploadingPoster ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {form.poster_url && (
                  <img
                    src={form.poster_url}
                    alt=""
                    className="mt-2 h-24 w-full rounded-xl object-cover"
                  />
                )}
              </div>
              <button
                onClick={handleSaveMission}
                disabled={saving}
                className="primary-button"
              >
                {saving ? "저장 중..." : editingId ? "수정 완료" : "미션 추가"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppPage>
  );
};

/* ─────────────────────────────────────────────────────────────
 * Mission row — compact list item optimized for information density.
 * Status drives the visual treatment; clicking opens the video modal,
 * which preserves every existing action (watch / submit / admin-clear).
 * ───────────────────────────────────────────────────────────── */

interface MissionRowProps {
  mission: any;
  level: { level_number: number; rank_name: string };
  status: MissionStatus;
  onClick: () => void;
  admin?: {
    onEdit: () => void;
    onDelete: () => void;
  };
}

const STATUS_VISUAL: Record<MissionStatus, {
  rowClass: string;
  statusIcon: typeof Lock;
  statusClass: string;
  statusLabel: string;
}> = {
  locked: {
    rowClass: "opacity-55",
    statusIcon: Lock,
    statusClass: "text-muted-foreground bg-muted",
    statusLabel: "잠김",
  },
  active: {
    rowClass: "bg-primary/5 ring-1 ring-inset ring-primary/40",
    statusIcon: Play,
    statusClass: "text-primary bg-primary/15",
    statusLabel: "도전 가능",
  },
  pending: {
    rowClass: "",
    statusIcon: Clock,
    statusClass: "text-status-pending bg-status-pending/15",
    statusLabel: "승인 대기",
  },
  complete: {
    rowClass: "",
    statusIcon: CheckCircle2,
    statusClass: "text-[#22C55E] bg-[#22C55E]/15",
    statusLabel: "완료",
  },
};

const MissionRow = ({
  mission,
  level,
  status,
  onClick,
  admin,
}: MissionRowProps) => {
  const v = STATUS_VISUAL[status];
  const Icon = v.statusIcon;
  const isLocked = status === "locked";
  // 영상 등록된 미션이면 썸네일 + ▶ 노출 ("훈련 탭의 영상" UI 복구) — 대표 영상(sort_order 0) 기준
  const video = primaryMissionVideo(mission.mission_videos as MissionVideoRow[] | null);
  const hasVideo = !!video?.video_url;
  const posterUrl = video?.poster_url ?? null;
  const titleParts = parseVideoTitle(mission.title ?? "");

  return (
    <li
      className={cn(
        "flex items-center gap-3 px-5 py-3 transition-colors",
        v.rowClass,
        !isLocked && "hover:bg-[hsl(var(--surface-2))]/40",
      )}
    >
      {/* Main tap area opens the video modal — preserves all existing
          actions inside that modal (watch / submit / admin-clear). */}
      <button
        type="button"
        onClick={isLocked ? undefined : onClick}
        disabled={isLocked}
        // min-w-0: 긴 제목이 말줄임 없이 줄 밖으로 밀어내 오른쪽 상태 아이콘이 잘리던 문제 (360px 폰)
        className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:cursor-default"
      >
        {/* 레벨은 목록의 '레벨 N' 머리글이 말한다 — 줄에는 영상 · 이름 · 상태만 (2026-10-28 리디자인) */}
        {/* 영상 썸네일 — 대표 영상 있을 때만 노출. ▶ 오버레이로 클릭 영역 시각화. */}
        {hasVideo && (
          <div
            className={cn(
              "relative h-12 w-20 shrink-0 overflow-hidden rounded-lg",
              "border border-border bg-[hsl(var(--surface-2))]",
              isLocked && "grayscale",
            )}
            aria-hidden
          >
            {posterUrl ? (
              <img
                src={posterUrl}
                alt=""
                className="h-full w-full object-cover"
                loading="lazy"
              />
            ) : (
              <div className="h-full w-full bg-gradient-to-br from-primary/20 to-primary/5" />
            )}
            <div className="absolute inset-0 flex items-center justify-center bg-foreground/30">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/95 shadow">
                <Play className="h-2.5 w-2.5 fill-foreground text-foreground" />
              </span>
            </div>
          </div>
        )}

        {/* 이름 한 줄 + 설명 한 줄 — 제목의 [복싱/스텝] 꼬리표 · ㅣ 뒤 설명은 나눠서 (영상 화면에는 전체 제목) */}
        <div className="min-w-0 flex-1">
          <h4 className="truncate text-body font-bold leading-snug text-foreground">
            {titleParts.name || mission.title}
          </h4>
          {titleParts.sub && (
            <p className="truncate text-label text-muted-foreground">{titleParts.sub}</p>
          )}
        </div>
      </button>

      {/* Right side: admin controls (if any) + status + chevron */}
      <div className="flex shrink-0 items-center gap-1.5">
        {admin && (
          <>
            <button
              onClick={(e) => {
                e.stopPropagation();
                admin.onEdit();
              }}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-secondary/70 text-foreground active:scale-95"
              aria-label="미션 수정"
            >
              <Pencil className="h-3 w-3" />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                admin.onDelete();
              }}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-destructive/70 text-destructive-foreground active:scale-95"
              aria-label="미션 삭제"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </>
        )}
        <span
          className={cn(
            "inline-flex h-7 w-7 items-center justify-center rounded-pill",
            v.statusClass,
          )}
          aria-label={v.statusLabel}
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
        {!isLocked && (
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        )}
      </div>
    </li>
  );
};

/** 🔥 워밍업 참고 영상 한 줄 — 상태·XP 없이 영상만 (제출 없음) */
const WarmupRow = ({
  mission,
  onClick,
  admin,
}: {
  mission: WarmupMission;
  onClick: () => void;
  admin?: { onEdit: () => void; onDelete: () => void };
}) => {
  const posterUrl = primaryMissionVideo(mission.mission_videos)?.poster_url ?? null;
  return (
    <li className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-[hsl(var(--surface-2))]/40">
      <button
        type="button"
        onClick={onClick}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <div
          className="relative h-12 w-20 shrink-0 overflow-hidden rounded-lg border border-border bg-[hsl(var(--surface-2))]"
          aria-hidden
        >
          {posterUrl ? (
            <img
              src={posterUrl}
              alt=""
              className="h-full w-full object-cover"
              loading="lazy"
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-reward/20 to-reward/5" />
          )}
          <div className="absolute inset-0 flex items-center justify-center bg-foreground/30">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/95 shadow">
              <Play className="h-2.5 w-2.5 fill-foreground text-foreground" />
            </span>
          </div>
        </div>
        {/* 워밍업이라는 것은 칸 머리글이 말한다 — 줄에는 이름만 */}
        <div className="min-w-0 flex-1">
          <h4 className="truncate text-body font-bold leading-tight text-foreground">
            {parseVideoTitle(mission.title ?? "").name || mission.title}
          </h4>
        </div>
      </button>
      <div className="flex shrink-0 items-center gap-1.5">
        {admin && (
          <>
            <button
              onClick={(e) => {
                e.stopPropagation();
                admin.onEdit();
              }}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-secondary/70 text-foreground active:scale-95"
              aria-label="워밍업 영상 수정"
            >
              <Pencil className="h-3 w-3" />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                admin.onDelete();
              }}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-destructive/70 text-destructive-foreground active:scale-95"
              aria-label="워밍업 영상 삭제"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </>
        )}
        <ChevronRight className="h-4 w-4 text-muted-foreground" />
      </div>
    </li>
  );
};

const SkeletonList = () => (
  <div className="space-y-4">
    {[1, 2, 3].map((i) => (
      <div
        key={i}
        className="h-32 animate-pulse rounded-card border border-border bg-card"
      />
    ))}
  </div>
);

export default MissionsPage;

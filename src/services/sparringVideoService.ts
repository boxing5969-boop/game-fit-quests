/**
 * 🎥 스파링 영상 1차(유튜브) — 서버 함수 부르기 (2026-11-25 · docs/features/64-스파링-영상.md)
 *
 * 권한은 서버(sparvid_* — supabase/migrations/20261125195550_sparring_video_v1.sql)가 본다:
 *   · 코치 · 지점장(그 지점) — 고르기 목록 · 경기 시작/끝 · 하루 경기 · 영상 붙이기/내리기 · 피드백 · 녹화 노트북 열쇠
 *   · 회원 — 내가 나온 영상 · 그 영상 피드백 · 커뮤니티 공개 켜기/끄기
 * 2026-11-26 회원 직접 올리기(20261126000204_member_video_upload.sql · 20261126001436_member_video_feedback_queue.sql):
 *   · 회원 — 비공개 저장소 member-videos 의 내 폴더에 올리고 등록 · 내가 올린 영상 지우기 · 우리 지점 영상 신고(바로 가려짐)
 *   · 코치 · 지점장 — 신고된 영상 다시 보이기/내리기 · 「피드백 요청」 목록
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { MEMBER_VIDEO_BUCKET, type FilmBlock, type VideoKind, type VideoProvider } from "@/lib/sparringVideo";
import type { AfterBlock, AfterItem, AfterMine } from "@/lib/sparvidAfter";

type RpcError = { message?: string; code?: string } | null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- 새 함수(2026-11-25)는 자동 생성 타입에 아직 없다
const rpc = (name: string, args?: Record<string, unknown>) => (supabase.rpc as any)(name, args) as Promise<{ data: unknown; error: RpcError }>;

/** 서버가 보낸 우리말 오류는 그대로, 아니면 기본 문구 (함수가 아직 없거나 영어 오류) */
const fail = (error: RpcError, fallback: string): never => {
  const msg = (error?.message ?? "").replace(/^.*?ERROR:\s*/, "");
  throw new Error(/[가-힣]/.test(msg) ? msg : fallback);
};

async function call<T>(name: string, args: Record<string, unknown> | undefined, fallback: string): Promise<T> {
  const { data, error } = await rpc(name, args);
  if (error) fail(error, fallback);
  return data as T;
}

export const SPARVID_KEY = ["153sparvid"] as const;

// ── 회원 ──────────────────────────────────────────────────────
export interface MyVideo {
  video_id: string;
  kind: "sparring" | "mitt" | "other";
  provider: VideoProvider;
  external_id: string;
  title: string | null;
  recorded_at: string;
  branch: string;
  match_code: string | null;
  rounds: number | null;
  opponent_name: string | null;
  my_share_ok: boolean;
  others_share_ok: boolean | null;
  comment_count: number;
  last_comment_at?: string | null;
  /** 회원이 올린 영상 (2026-11-26 · v2) */
  poster_path?: string | null;
  caption?: string | null;
  /** hidden = 신고로 가려짐(코치 확인 중) — 올린 사람에게만 보인다 */
  status?: "ready" | "hidden";
  is_upload?: boolean;
  want_feedback?: boolean;
}

export const useMySparringVideos = (enabled: boolean) =>
  useQuery({
    queryKey: [...SPARVID_KEY, "mine"],
    enabled,
    staleTime: 60_000,
    queryFn: () => call<MyVideo[]>("sparvid_my_videos_v2", { _limit: 60 }, "영상을 불러오지 못했어요"),
  });

export const setVideoShare = (videoId: string, ok: boolean) =>
  call<{ share_ok: boolean }>("sparvid_set_share", { _video_id: videoId, _ok: ok }, "바꾸지 못했어요");

/** 우리 지점 영상 — 같은 지점 회원 누구나(레벨 상관없이) · 영상에 나온 사람이 모두 공개에 동의한 영상만 (2026-11-25) */
export interface SharedVideo {
  video_id: string;
  kind: "sparring" | "mitt" | "other";
  provider: VideoProvider;
  external_id: string;
  title: string | null;
  recorded_at: string;
  names: string | null;
  is_mine: boolean;
  my_share_ok: boolean | null;
  poster_path?: string | null;
  caption?: string | null;
  is_upload?: boolean;
  /** 12-03 저녁 전체 관리자 보기 — 어느 지점 영상인지 */
  branch_name?: string | null;
  /** 12-03 저녁 전체 관리자에게만 보이는 영상(나온 사람이 모두 공개를 켠 영상이 아님) — 회원 목록에는 늘 false */
  admin_only?: boolean;
}

export const useSharedVideos = (enabled: boolean) =>
  useQuery({
    queryKey: [...SPARVID_KEY, "shared"],
    enabled,
    staleTime: 60_000,
    queryFn: () => call<SharedVideo[]>("sparvid_shared_videos_v2", { _limit: 60 }, "우리 지점 영상을 불러오지 못했어요"),
  });

// ── 회원 직접 올리기 · 신고 (2026-11-26) ───────────────────────────────
/** 비공개 저장소 서명 주소 (1시간) — 보기 권한은 저장소 정책 sparvid_can_view_object */
export async function signedUrlOf(path: string): Promise<string | null> {
  const { data } = await supabase.storage.from(MEMBER_VIDEO_BUCKET).createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}

/** 휴대폰에 저장하는 주소(10분 · 파일 이름을 붙여 내려받기) — 버튼은 권한 있는 사람에게만 보인다(서버 canDownload) */
export async function downloadUrlOf(path: string, filename: string): Promise<string | null> {
  const { data } = await supabase.storage.from(MEMBER_VIDEO_BUCKET).createSignedUrl(path, 600, { download: filename });
  return data?.signedUrl ?? null;
}

// ── 다운로드 · 공유 권한 (2026-12-02 · DB 20261202220311_community_video_posts.sql) — 영상에 나온 사람마다 ──
export interface VideoRights {
  in_video: boolean;
  download: "anyone" | "partners" | "self" | null;
  share: "anyone" | "partners" | "self" | null;
  people: number;
  /** 만 18세 미만이 나온 영상 — 다운로드 없음 */
  minor: boolean;
  can_download: boolean;
  can_share: boolean;
}

export const useVideoRights = (videoId: string | null, enabled: boolean) =>
  useQuery({
    queryKey: [...SPARVID_KEY, "rights", videoId ?? ""],
    enabled: enabled && !!videoId,
    staleTime: 10_000,
    retry: false,
    queryFn: () => call<VideoRights>("sparvid_rights_get", { _video_id: videoId }, "설정을 불러오지 못했어요"),
  });

export const setVideoRights = (videoId: string, download: string, share: string) =>
  call<VideoRights>("sparvid_rights_set", { _video_id: videoId, _download: download, _share: share }, "설정을 바꾸지 못했어요");

// ── 앱 밖 공개 링크 (2026-12-03 · DB 20261203005422_video_public_links.sql) — 올린 회원이 열고 나온 다른 사람은 막기 ──
export type VideoPublicReason = "ok" | "minor" | "blocked" | "expired" | "not_storage" | "hidden" | "gone";
export interface VideoPublic {
  /** 영상에 나온 회원 · 잡아 준 코치님 */
  person: boolean;
  is_author?: boolean;
  /** 스위치가 켜졌거나 전체관리자 — 꺼져 있으면 열기 단추를 안 보인다 */
  feature_on: boolean;
  ok?: boolean;
  reason?: VideoPublicReason | null;
  author_name?: string | null;
  my_block?: boolean;
  link_open?: boolean;
  /** 주소 — 올린 회원 · 전체관리자에게만 온다 */
  link?: { token: string; opened_at: string; views: number } | null;
}

export const useVideoPublic = (videoId: string | null, enabled: boolean) =>
  useQuery({
    queryKey: [...SPARVID_KEY, "public", videoId ?? ""],
    enabled: enabled && !!videoId,
    staleTime: 10_000,
    retry: false,
    queryFn: () => call<VideoPublic>("sparvid_public_get", { _video_id: videoId }, "앱 밖 링크를 불러오지 못했어요"),
  });

export const openVideoPublic = (videoId: string) =>
  call<VideoPublic>("sparvid_public_open", { _video_id: videoId }, "앱 밖 링크를 만들지 못했어요");
export const closeVideoPublic = (videoId: string) =>
  call<VideoPublic>("sparvid_public_close", { _video_id: videoId }, "앱 밖 링크를 끄지 못했어요");
export const blockVideoPublic = (videoId: string, block: boolean) =>
  call<VideoPublic>("sparvid_public_block", { _video_id: videoId, _block: block }, "바꾸지 못했어요");

/** 목록 포스터 여러 장을 한 번에 */
export const usePosterUrls = (paths: string[]) =>
  useQuery({
    queryKey: [...SPARVID_KEY, "posters", paths.join("|")],
    enabled: paths.length > 0,
    staleTime: 50 * 60_000,
    queryFn: async () => {
      const { data } = await supabase.storage.from(MEMBER_VIDEO_BUCKET).createSignedUrls(paths, 3600);
      const out: Record<string, string> = {};
      for (const d of data ?? []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
      return out;
    },
  });

/** 파일 하나를 내 폴더에 (실패하면 화면에 보여 줄 한 줄로 던진다) */
export async function putMemberFile(path: string, blob: Blob, contentType: string): Promise<void> {
  const body = blob.type === contentType ? blob : new Blob([blob], { type: contentType });
  const up = await supabase.storage
    .from(MEMBER_VIDEO_BUCKET)
    .upload(path, body, { contentType, upsert: false, cacheControl: "3600" });
  if (up.error) {
    const m = up.error.message || "";
    if (/exceed|too large|size/i.test(m)) throw new Error("영상이 너무 커요 — 50MB까지예요");
    throw new Error(`올리지 못했어요 — 인터넷 연결을 확인하고 다시 눌러 주세요 (${m || "업로드 실패"})`);
  }
}

export interface UploadInput {
  path: string;
  poster: string | null;
  kind: VideoKind;
  caption: string;
  share: boolean;
  wantFeedback: boolean;
  othersOk: boolean;
  durationSec: number | null;
}

export const registerUpload = (u: UploadInput) =>
  call<{ video_id: string; share_ok: boolean; under14: boolean }>(
    "sparvid_upload_register",
    {
      _path: u.path,
      _poster: u.poster,
      _kind: u.kind,
      _caption: u.caption,
      _share: u.share,
      _want_feedback: u.wantFeedback,
      _others_ok: u.othersOk,
      _duration: u.durationSec,
    },
    "영상을 등록하지 못했어요",
  );

/** 내가 올린 영상 지우기 — 기록을 지운 뒤 내 폴더의 파일도 지운다 */
export async function deleteMyVideo(videoId: string): Promise<void> {
  const r = await call<{ external_id: string; poster_path: string | null }>(
    "sparvid_my_delete",
    { _video_id: videoId },
    "지우지 못했어요",
  );
  const files = [r.external_id, r.poster_path].filter((x): x is string => !!x);
  if (files.length) await supabase.storage.from(MEMBER_VIDEO_BUCKET).remove(files);
}

export const reportVideo = (videoId: string, reason: string) =>
  call<{ hidden: boolean }>("sparvid_report", { _video_id: videoId, _reason: reason }, "신고하지 못했어요");

export const moderateVideo = (videoId: string, action: "restore" | "remove") =>
  call<{ status: string }>("sparvid_moderate", { _video_id: videoId, _action: action }, "바꾸지 못했어요");

export interface ReportedVideo {
  video_id: string;
  kind: VideoKind;
  provider: VideoProvider;
  external_id: string;
  poster_path: string | null;
  caption: string | null;
  recorded_at: string;
  names: string | null;
  reasons: string[] | null;
  hidden_at: string | null;
}

export const useReported = (enabled: boolean) =>
  useQuery({
    queryKey: [...SPARVID_KEY, "reported"],
    enabled,
    staleTime: 30_000,
    retry: false,
    queryFn: () => call<ReportedVideo[]>("sparvid_reported", {}, "신고 목록을 불러오지 못했어요"),
  });

/** 코치 「피드백 요청」 — 회원이 「코치님 피드백 받기」를 켜고 올린 영상(나만 보기 포함) · 피드백 없는 것 먼저 */
export interface FeedbackRequest {
  video_id: string;
  kind: VideoKind;
  provider: VideoProvider;
  external_id: string;
  poster_path: string | null;
  caption: string | null;
  recorded_at: string;
  names: string | null;
  share_ok: boolean;
  comment_count: number;
}

export const useFeedbackRequests = (enabled: boolean) =>
  useQuery({
    queryKey: [...SPARVID_KEY, "requests"],
    enabled,
    staleTime: 30_000,
    retry: false,
    queryFn: () => call<FeedbackRequest[]>("sparvid_feedback_requests", {}, "피드백 요청을 불러오지 못했어요"),
  });

// ── 피드백 ────────────────────────────────────────────────────
export interface VideoComment {
  id: string;
  t_sec: number | null;
  body: string;
  kind: "coach" | "ai_draft";
  status: "draft" | "published" | "hidden";
  author: string;
  mine: boolean;
  created_at: string;
}

export const useVideoComments = (videoId: string | null) =>
  useQuery({
    queryKey: [...SPARVID_KEY, "comments", videoId],
    enabled: !!videoId,
    queryFn: () =>
      call<{ staff: boolean; comments: VideoComment[] }>("sparvid_video_comments", { _video_id: videoId }, "피드백을 불러오지 못했어요"),
  });

export const addVideoComment = (videoId: string, tSec: number | null, body: string) =>
  call<{ id: string }>("sparvid_comment_add", { _video_id: videoId, _t_sec: tSec, _body: body }, "피드백을 남기지 못했어요");

export const setVideoComment = (commentId: string, action: "approve" | "hide") =>
  call<{ status: string }>("sparvid_comment_set", { _comment_id: commentId, _action: action }, "바꾸지 못했어요");

export const removeVideo = (videoId: string, reason: string) =>
  call<{ status: string }>("sparvid_video_remove", { _video_id: videoId, _reason: reason }, "영상을 내리지 못했어요");

// ── 코치: 스파링 기록 ──────────────────────────────────────────
export interface PickPerson {
  user_id: string;
  name: string;
  checked_in_at: string | null;
  is_staff: boolean;
  consent: string | null;
  film_block: string | null;
}

export const usePickList = (q: string, enabled: boolean) =>
  useQuery({
    queryKey: [...SPARVID_KEY, "pick", q],
    enabled,
    staleTime: 30_000,
    queryFn: () =>
      call<{ branch: string; people: PickPerson[] }>("sparvid_pick_list", { _q: q || null }, "출석한 회원을 불러오지 못했어요"),
  });

export interface MatchStarted {
  id: string;
  match_code: string;
  seq: number;
  /** mitt = 미트(회원 한 명 · 2026-12-01 ③) — b_name 이 없다 */
  kind?: "sparring" | "mitt";
  film_ok: boolean;
  a_name: string;
  b_name: string | null;
  a_block: string | null;
  b_block: string | null;
}

export const startMatch = (a: string, b: string, rounds: number, roundSec: number, restSec: number) =>
  call<MatchStarted>(
    "sparvid_match_start",
    { _a: a, _b: b, _rounds: rounds, _round_sec: roundSec, _rest_sec: restSec },
    "경기를 시작하지 못했어요",
  );

/** 미트 시작 — 회원 한 명 + 코치(2026-12-01 ③ · 번호는 스파링과 같은 줄 · 촬영 판정은 그 회원) */
export const startMitt = (member: string, rounds: number, roundSec: number, restSec: number) =>
  call<MatchStarted>(
    "sparvid_mitt_start",
    { _member: member, _rounds: rounds, _round_sec: roundSec, _rest_sec: restSec },
    "미트를 시작하지 못했어요",
  );

export const endMatch = (matchId: string, cancel = false) =>
  call<{ status: string }>("sparvid_match_end", { _match_id: matchId, _cancel: cancel }, "경기를 끝내지 못했어요");

export interface DayMatch {
  id: string;
  match_code: string;
  seq: number;
  status: "live" | "done" | "cancelled";
  started_at: string;
  ended_at: string | null;
  ends_at_est: string;
  rounds: number;
  round_sec: number;
  rest_sec: number;
  film_ok: boolean;
  film_block: FilmBlock | null;
  a_id: string;
  a_name: string;
  /** 미트는 비어 있다 */
  b_id: string | null;
  b_name: string | null;
  /** 12-03 'after' = 회원이 운동 끝나고 받은 구간(코치 기록 아님) */
  started_via?: "coach" | "member" | "after";
  /** 12-03 잡아 준 코치님(끝나고 받은 미트) */
  holder_name?: string | null;
  video_id: string | null;
  video_provider: VideoProvider | null;
  video_external_id: string | null;
  comment_count: number;
}

export const useDayMatches = (enabled: boolean) =>
  useQuery({
    queryKey: [...SPARVID_KEY, "day"],
    enabled,
    staleTime: 15_000,
    queryFn: () =>
      call<{ branch: string; date: string; branch_code: string; matches: DayMatch[] }>(
        "sparvid_day_matches",
        {},
        "오늘 경기를 불러오지 못했어요",
      ),
  });

export const attachVideo = (matchId: string, ref: string) =>
  call<{ video_id: string; external_id: string; new: boolean }>(
    "sparvid_attach_video",
    { _match_id: matchId, _ref: ref },
    "영상을 붙이지 못했어요",
  );

// ── 링 카메라 확인 (2026-12-01 · ringcam_* — supabase/migrations/20261201145504_ring_camera.sql) ─────────
// 노트북 도우미(external/sparring-recorder/ring_agent.py)가 4초마다 상태를 적고 「지금 화면」 요청을 가져가 사진을 올린다.
// 볼 수 있는 사람은 서버가 정한다(ringcam_can_view — 처음엔 전체관리자만). 볼 카메라가 없으면 빈 목록.
// 10초 영상(같은 날 · 20261201165115_ring_camera_clip.sql): 「10초 영상」 요청 → 도우미 1.2 가 720p mp4 를
// Edge Function ring-clip 에 올림(비공개 저장소 ring-clips · 지점마다 최신 1개 · 하루 뒤 지움) → 앱은 ring-clip 에서 15분 주소를 받아 재생.
export type RingRequestStatus = "pending" | "working" | "done" | "fail" | "expired";
export type RingRequestKind = "snapshot" | "clip" | "record_on";

export interface RingRequest {
  id: number;
  kind?: RingRequestKind;
  status: RingRequestStatus;
  requested_at: string;
  picked_at?: string | null;
  done_at: string | null;
  note: string | null;
}

/** 최신 10초 영상(하루 안) — 파일 주소는 따로(useRingClipUrl) */
export interface RingClip {
  at: string;
  source: string | null;
  seconds: number | null;
  bytes: number | null;
  width: number | null;
  height: number | null;
}

export interface RingCamera {
  branch: string;
  branch_code: string | null;
  agent: string | null;
  seen_at: string | null;
  recording: boolean;
  info: {
    disk_free_gb?: number;
    camera_app_open?: boolean;
    segment?: string;
    segment_age_s?: number;
    last_error?: string;
    camera?: { zoom?: string; focus?: string; exposure?: string; wb?: string; gain?: string; error?: string };
    /** 도우미 1.9 — 카메라 · 마이크가 노트북에 잡히나(null = 모름) */
    devices?: { camera?: boolean | null; mic?: boolean | null };
  } | null;
  snapshot_at: string | null;
  snapshot_source: string | null;
  snapshot_width: number | null;
  snapshot?: string | null;
  clip?: RingClip | null;
  /** 마지막 요청 */
  request: RingRequest | null;
  /** 마지막 요청 4개(새것부터) — 사진 · 영상을 함께 눌러도 내 요청을 찾는다 */
  requests?: RingRequest[];
}

/** 상태만(사진 빼고) — 기다리는 동안은 2초마다 */
export const useRingCameras = (enabled: boolean, waiting: boolean) =>
  useQuery({
    queryKey: [...SPARVID_KEY, "ringcam"],
    enabled,
    staleTime: 5_000,
    refetchInterval: waiting ? 2_000 : 20_000,
    retry: false,
    queryFn: () => call<{ cameras: RingCamera[]; now: string }>("ringcam_view", { _with_image: false }, "링 카메라를 불러오지 못했어요"),
  });

/** 사진은 바뀌었을 때만 받는다(사진 시각이 열쇠) */
export const useRingSnapshot = (branch: string | null, snapshotAt: string | null) =>
  useQuery({
    queryKey: [...SPARVID_KEY, "ringcam-img", branch, snapshotAt],
    enabled: !!branch && !!snapshotAt,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const r = await call<{ cameras: RingCamera[] }>("ringcam_view", { _with_image: true }, "사진을 불러오지 못했어요");
      return r.cameras.find((c) => c.branch === branch)?.snapshot ?? null;
    },
  });

/** 「지금 보는 중」 알리기 — 노트북 도우미가 보는 동안(3분)만 4초마다 연락한다(평소 30초 · 2026-12-09 문서 85).
 *  옛 서버(함수 없음)거나 실패해도 조용히 — 카드는 그대로 동작한다. */
export const watchRingCameras = async (): Promise<void> => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase.rpc as any)("ringcam_watch");
  } catch {
    /* 조용히 */
  }
};

export const requestRingSnapshot = (branch: string) =>
  call<{ id: number; status: RingRequestStatus; requested_at: string; reused: boolean }>(
    "ringcam_request",
    { _branch: branch },
    "지금 화면을 요청하지 못했어요",
  );

export const requestRingClip = (branch: string) =>
  call<{ id: number; kind: RingRequestKind; status: RingRequestStatus; requested_at: string; reused: boolean }>(
    "ringcam_request",
    { _branch: branch, _kind: "clip" },
    "10초 영상을 요청하지 못했어요",
  );

/** 「링 카메라 켜기」 단추가 보는 상태 — 켤 수 있는 지점만 · 사진과 영상은 없음(코치님도 받는다). 못 받으면 단추를 안 그린다. */
export const useRingPower = (waiting: boolean) =>
  useQuery({
    queryKey: [...SPARVID_KEY, "ringcam", "power"],
    staleTime: 5_000,
    refetchInterval: waiting ? 2_000 : 20_000,
    retry: false,
    queryFn: () => call<{ cameras: RingCamera[]; now: string }>("ringcam_power_view", {}, "링 카메라를 불러오지 못했어요"),
  });

/** 녹화 켜기(2026-12-22) — 도우미 1.9 가 가져가 켠다 */
export const requestRingRecord = (branch: string) =>
  call<{ id: number; kind: RingRequestKind; status: RingRequestStatus; requested_at: string; reused: boolean }>(
    "ringcam_request",
    { _branch: branch, _kind: "record_on" },
    "링 카메라를 켜지 못했어요",
  );

/** 10초 영상 볼 주소 — 영상 시각이 열쇠. 주소는 15분 동안만 열려서 10분 지나면 새로 받는다. */
export const useRingClipUrl = (branch: string | null, clipAt: string | null) =>
  useQuery({
    queryKey: [...SPARVID_KEY, "ringcam-clip", branch, clipAt],
    enabled: !!branch && !!clipAt,
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("ring-clip", { body: { action: "url", branch } });
      if (error) throw new Error("영상을 불러오지 못했어요");
      const d = (data ?? {}) as { ok?: boolean; url?: string | null; message?: string };
      if (!d.ok) throw new Error(d.message || "영상을 불러오지 못했어요");
      return d.url ?? null;
    },
  });

export const createRecorderKey = (label: string) =>
  call<{ token: string; branch: string; branch_code: string }>(
    "sparvid_recorder_key_create",
    { _label: label },
    "열쇠를 만들지 못했어요",
  );

// ── 회원 셀프 촬영 (2026-12-02 · sparvid_self_* — supabase/migrations/20261202002350_sparvid_self_record.sql) ─────────
// 인증은 서버가 본다: 오늘 그 지점 출석(두 사람) · 영상 동의 · 보호자 계정 아님 · 링 카메라가 있는 지점.
// 경기는 코치 기록과 같은 표(sparring_matches · started_via 'member')라 노트북이 같은 길로 잘라 올린다.
export interface SelfIncoming {
  id: string;
  from_name: string;
  kind: "sparring";
  /** 12-03 'after' = 운동 끝나고 받기 확인 요청(하루 안) · 없으면 옛 라이브 촬영 요청(3분) */
  mode?: "live" | "after";
  /** 12-03 밤 'live' = 「지금 찍기」로 같이 찍고 끝난 스파링 확인(하루) · 'after' = 끝나고 받기 */
  origin?: "after" | "live" | "coach";
  start_at?: string | null;
  end_at?: string | null;
  rounds: number;
  round_sec: number;
  rest_sec: number;
  created_at: string;
  expires_at: string;
}

export interface SelfOutgoing {
  id: string;
  partner_name: string;
  status: "pending" | "accepted" | "declined" | "expired" | "cancelled";
  created_at: string;
  expires_at: string;
  match_id: string | null;
}

export interface SelfLive {
  id: string;
  /** 12-03 밤 'mark' = 「지금 찍기」 표시(sparvid_live_marks · 끝은 liveEnd) · 'match' = 경기 촬영(코치님 기록 · 옛 라운드 촬영) */
  source?: "match" | "mark";
  match_code: string | null;
  /** 코치님이 회원 미트를 찍는 중(a_name = 회원 · holder_name = 코치님) */
  for_member?: boolean;
  kind: "sparring" | "mitt";
  started_at: string;
  rounds: number;
  round_sec: number;
  rest_sec: number;
  ends_at_est: string;
  a_name: string;
  b_name: string | null;
  film_ok: boolean;
  started_via: "coach" | "member" | "after";
  /** 회원이 시작한 촬영만 회원이 끝낸다(코치 기록은 코치가) */
  can_end: boolean;
  /** 12-02 미트 소리 — 이 촬영 영상에 소리가 들어가나(회원 · 잡아 주는 코치님 모두 소리 동의) */
  audio?: boolean;
  /** 12-02 잡아 주는 코치님(「박성현 코치님」) · 없으면 null */
  holder_name?: string | null;
}

export interface SelfStatus {
  /** 링 카메라가 있는 지점의 승인된 회원(보호자 계정 아님) */
  available: boolean;
  branch?: string;
  checked_in?: boolean;
  /** 내 촬영이 막힌 까닭(동의서 없음 · 영상 동의 없음 · 14세 미만 …) · 없으면 null */
  my_block?: string | null;
  /** 12-02 우리 지점 코치님 · 운영진 */
  staff?: boolean;
  /** 12-02 내 미트 소리 동의(켜져 있음 · 만 18세 이상) */
  audio_me?: boolean;
  /** 12-03 스파링 소리까지 동의(새 판 sa2) */
  audio_all_me?: boolean;
  /** 12-04 우리 지점 링 영상에 소리를 넣나(서버 스위치 app_settings sparvid_ring_audio · 처음엔 꺼짐) — false 면 소리 줄 · 🔊 표시를 숨긴다 */
  ring_audio?: boolean;
  /** 12-03 같이 찍힌 스파링 영상 자동으로 받기 */
  auto_accept?: boolean;
  incoming?: SelfIncoming[];
  outgoing?: SelfOutgoing | null;
  /** 12-03 운동 끝나고 받기 — 내가 받은 · 확인한 요청(이틀) */
  after?: AfterItem[];
  live?: SelfLive | null;
}

/** 촬영 상태 — 부르는 쪽이 간격을 정한다(받은 상태를 보고 · 촬영 · 기다림 중엔 짧게). 함수가 없으면(옛 DB) 조용히 안 보인다 */
export const useSelfStatus = (enabled: boolean, every: (d: SelfStatus | undefined) => number | false) =>
  useQuery({
    queryKey: [...SPARVID_KEY, "self"],
    enabled,
    staleTime: 2_000,
    refetchInterval: (q) => every(q.state.data),
    retry: false,
    queryFn: () => call<SelfStatus>("sparvid_self_status", {}, "촬영 상태를 불러오지 못했어요"),
  });

export interface SelfPartner {
  user_id: string;
  name: string;
  checked_in_at: string;
  /** 12-03 스파링 소리 동의(sa2) */
  audio_all?: boolean;
  /** 12-03 밤 영상 촬영 동의가 있나(코치님 「누구 미트?」에서 동의 전 회원은 흐리게) */
  film_ok?: boolean;
}

/** 12-02 우리 지점 코치님(출석 없이 고를 수 있다) — 스파링 상대 · 미트 잡아 주는 코치님 */
export interface SelfCoach {
  user_id: string;
  name: string;
  /** 직함(코치 · 지점장 · 대표) */
  title: string;
  /** 미트 소리에 동의했나 */
  audio_ok: boolean;
  /** 12-03 스파링 소리 동의(sa2) */
  audio_all?: boolean;
}

/** 같이 찍을 상대 — 오늘 같은 지점에 출석한 회원 + 우리 지점 코치님(나는 출석했어야 한다) */
export const useSelfPartners = (enabled: boolean) =>
  useQuery({
    queryKey: [...SPARVID_KEY, "self-partners"],
    enabled,
    staleTime: 20_000,
    retry: false,
    queryFn: () =>
      call<{ branch: string; people: SelfPartner[]; coaches?: SelfCoach[] }>(
        "sparvid_self_partners",
        {},
        "오늘 출석한 회원을 불러오지 못했어요",
      ),
  });

export interface SelfMatch {
  id: string;
  match_code: string;
  kind: "sparring" | "mitt";
  film_ok: boolean;
  started_at: string;
  rounds: number;
  round_sec: number;
  rest_sec: number;
  a_name: string;
  b_name: string | null;
}

/** 동의가 필요하면 ok:false · need_consent (화면이 동의서를 연다) */
export type SelfNeedConsent = { ok: false; need_consent: true; reason: string };
export type SelfRequestResult =
  | { ok: true; status: "live"; match: SelfMatch }
  | { ok: true; status: "pending"; request_id: string; partner_name: string; expires_at: string }
  | SelfNeedConsent;
export type SelfRespondResult =
  | { ok: true; status: "live"; match: SelfMatch }
  | { ok: true; status: "done"; same?: boolean }
  | { ok: true; status: "declined" }
  | { ok: false; status: "expired" | "gone" }
  | SelfNeedConsent;

export const selfRequest = (kind: "sparring" | "mitt", partner: string | null, rounds: number, roundSec: number, restSec: number) =>
  call<SelfRequestResult>(
    "sparvid_self_request",
    { _kind: kind, _partner: partner, _rounds: rounds, _round_sec: roundSec, _rest_sec: restSec },
    "촬영을 시작하지 못했어요",
  );

// ── 🔊 미트 소리 동의 (2026-12-02 대표님 「미트트레이닝도 소리 동의서 받고 소리 나오게 해줘」 · DB 20261202214328_sparvid_mitt_audio.sql)
//    회원 · 코치님 한 사람 한 줄 · 만 18세 이상 · 미트 영상에만(잡아 주는 코치님도 동의해야) · 스파링 영상은 늘 소리 없음
export interface AudioMy {
  on: boolean;
  /** 12-03 스파링 소리까지(새 판 sa2) — false 면 미트만(옛 판 sa1) */
  sparring?: boolean;
  can: boolean;
  /** 켤 수 없는 까닭(보호자 계정 · 만 18세 미만) */
  reason?: string | null;
  /** 우리 지점 코치님 · 운영진 */
  staff?: boolean;
  /** 12-04 우리 지점 링 영상에 소리를 넣나 — false 면 「영상 소리」 줄을 숨긴다(동의는 그대로 남음) */
  ring_audio?: boolean;
  agreed_at?: string | null;
}

export const useAudioMy = (enabled: boolean) =>
  useQuery({
    queryKey: [...SPARVID_KEY, "audio-me"],
    enabled,
    staleTime: 60_000,
    retry: false,
    queryFn: () => call<AudioMy>("sparvid_audio_my", undefined, "소리 동의를 읽지 못했어요"),
  });

/** 12-03 글 판 sa2(미트 · 스파링 — 같이 나온 사람이 모두 켰을 때만) — 화면 글을 바꾸면 판도 올린다 */
export const AUDIO_TERMS = "sa2";

export const setAudioConsent = (ok: boolean) =>
  call<{ ok: boolean; on: boolean; sparring?: boolean; changed: boolean }>(
    "sparvid_audio_set",
    { _ok: ok, _terms: AUDIO_TERMS },
    ok ? "소리 동의를 켜지 못했어요" : "소리 동의를 끄지 못했어요",
  );

/** 내 촬영 동의(2026-12-22) — quick = 「동의하고 찍기」 한 번으로 되는 회원(만 18세 이상) · need_adult = 생년월일이 없어 나이를 물어야 함 */
export type FilmMy = { on: boolean; block: string | null; quick: boolean; need_adult: boolean };

export const useFilmMy = (enabled: boolean) =>
  useQuery({
    queryKey: [...SPARVID_KEY, "film-me"],
    enabled,
    staleTime: 60_000,
    retry: false,
    queryFn: () => call<FilmMy>("sparvid_film_my", undefined, "촬영 동의를 읽지 못했어요"),
  });

export const setFilmConsent = (ok: boolean, adult = false) =>
  call<{ ok: boolean; on: boolean; removed: number }>(
    "sparvid_film_set",
    { _ok: ok, _adult: adult },
    ok ? "동의하지 못했어요 · 다시 눌러 주세요" : "동의를 거두지 못했어요 · 다시 눌러 주세요",
  );

export const selfRespond = (requestId: string, accept: boolean) =>
  call<SelfRespondResult>("sparvid_self_respond", { _request: requestId, _accept: accept }, "답하지 못했어요");

export const selfCancel = (requestId: string) =>
  call<{ ok: boolean }>("sparvid_self_cancel", { _request: requestId }, "요청을 취소하지 못했어요");

/** 끝(두 사람 누구나) · cancel = 잘못 눌렀을 때 영상 안 만들기 */
export const selfEnd = (matchId: string, cancel = false) =>
  call<{ ok: boolean; status: string; film_ok?: boolean }>("sparvid_self_end", { _match: matchId, _cancel: cancel }, "촬영을 끝내지 못했어요");

// ── 🎥 운동 끝나고 받기 (2026-12-03 · DB 20261203124413_sparvid_after_record.sql · src/lib/sparvidAfter.ts) ─────────
// 노트북이 2분 조각마다 링 움직임을 올린다 → 내 출석 시간 안의 덩어리 → 칸을 골라 미트(바로) · 스파링(상대 확인 · 자동 받기).
export interface AfterBlocks {
  available: boolean;
  branch?: string;
  staff?: boolean;
  from?: string;
  my_block?: string | null;
  audio_me?: boolean;
  audio_all_me?: boolean;
  auto_accept?: boolean;
  /** 내 출석 시간(합친 것) */
  windows?: { start: string; end: string }[];
  blocks?: AfterBlock[];
  mine?: AfterMine[];
  /** 노트북이 마지막으로 올린 조각 끝 */
  last_seg_end?: string | null;
  max_sec?: number;
}

export const useAfterBlocks = (enabled: boolean) =>
  useQuery({
    queryKey: [...SPARVID_KEY, "after-blocks"],
    enabled,
    staleTime: 15_000,
    refetchInterval: enabled ? 60_000 : false,
    retry: false,
    queryFn: () => call<AfterBlocks>("sparvid_after_blocks", {}, "링 영상 시간을 불러오지 못했어요"),
  });

export interface AfterPerson {
  user_id: string;
  name: string;
  checked_in_at: string;
  /** 스파링 소리 동의(sa2) */
  audio_all?: boolean;
}
export interface AfterCoach extends SelfCoach {
  audio_all?: boolean;
}

/** 그 구간에 같이 있던 사람 — 그 시간에 출석한 회원 · 우리 지점 코치님 */
export const useAfterPartners = (range: { start: string; end: string } | null) =>
  useQuery({
    queryKey: [...SPARVID_KEY, "after-partners", range?.start ?? "", range?.end ?? ""],
    enabled: !!range,
    staleTime: 30_000,
    retry: false,
    queryFn: () =>
      call<{ branch: string; people: AfterPerson[]; coaches: AfterCoach[] }>(
        "sparvid_after_partners",
        { _start: range!.start, _end: range!.end },
        "같이 있던 사람을 불러오지 못했어요",
      ),
  });

export type AfterRequestResult =
  | { ok: true; status: "done"; auto?: boolean; match: SelfMatch & { audio?: boolean; holder_name?: string | null }; partner_name?: string; when?: string }
  | { ok: true; status: "pending"; request_id: string; partner_name: string; expires_at: string; when?: string }
  | SelfNeedConsent;

/** 받기 — 미트는 partner = 잡아 준 코치님(없어도 됨) · 스파링은 partner = 같이 한 사람(필수) */
export const afterRequest = (kind: "sparring" | "mitt", start: string, end: string, partner: string | null) =>
  call<AfterRequestResult>(
    "sparvid_after_request",
    { _kind: kind, _start: start, _end: end, _partner: partner },
    "영상을 받지 못했어요",
  );

/** 코치님 · 끝나고 받기 「누구 미트?」 — 그 회원 영상으로(잡아 준 코치님 = 나 · 처음엔 그 회원만) */
export const afterMittFor = (member: string, start: string, end: string) =>
  call<{ ok: true; status: "done"; match: SelfMatch & { audio?: boolean; holder_name?: string | null }; when?: string; member_name?: string }>(
    "sparvid_after_mitt_for",
    { _member: member, _start: start, _end: end },
    "회원 미트 영상을 보내지 못했어요",
  );

// ── ● 지금 찍기 (2026-12-03 밤 · DB 20261203205424_sparvid_live_marks_simple.sql) ─────────────────────────
// 시작 · 끝 시각만 남긴다(링 카메라는 늘 녹화) — 미트 = 바로 · 스파링 = 상대 고르고 바로(끝난 뒤 상대 확인 · 자동 받기면 바로)
// 코치님은 member 로 「누구 미트?」 회원을 고른다(그 회원 영상 · 잡아 주는 코치님 = 나).
export type LiveStartResult = { ok: true; status: "live"; id: string; started_at: string } | SelfNeedConsent;
export type LiveEndResult =
  | { ok: true; status: "cancelled"; short?: boolean }
  | {
      ok: true;
      status: "done";
      kind?: "mitt" | "sparring";
      match?: SelfMatch & { audio?: boolean; holder_name?: string | null };
      when?: string;
      member_name?: string | null;
      partner_name?: string;
      auto?: boolean;
      by_partner?: boolean;
    }
  | { ok: true; status: "pending"; kind?: "sparring"; request_id: string; partner_name: string; when?: string };

export const liveStart = (
  kind: "sparring" | "mitt",
  opts: { partner?: string | null; member?: string | null; holder?: string | null } = {},
) =>
  call<LiveStartResult>(
    "sparvid_live_start",
    { _kind: kind, _partner: opts.partner ?? null, _member: opts.member ?? null, _holder: opts.holder ?? null },
    "찍기를 시작하지 못했어요",
  );

/** 끝(시작한 사람 · 상대 · 코치님이 찍는 미트의 회원) · cancel = 잘못 눌렀을 때 영상 안 만들기 */
export const liveEnd = (id: string, cancel = false) =>
  call<LiveEndResult>("sparvid_live_end", { _id: id, _cancel: cancel }, "찍기를 끝내지 못했어요");

/** 같이 찍힌 스파링 영상 자동으로 받기 */
export const setAfterAuto = (on: boolean) =>
  call<{ ok: boolean; auto: boolean }>("sparvid_after_pref_set", { _auto: on }, on ? "자동 받기를 켜지 못했어요" : "자동 받기를 끄지 못했어요");

// ── ▶ 유튜브 자동 보관 (2026-12-02 · DB 20261202170512_sparvid_youtube.sql · 20261202171811_sparvid_youtube_member.sql ·
//    Edge sparvid-youtube) — 회원: 내 켜기 · 끄기 / 전체관리자: 채널 연결 · 시험 · 끊기 ──────────────────

export interface YtMyConsent {
  /** 153 채널이 연결돼 돌아가는 중 */
  live: boolean;
  /** 켤 수 있음 — 촬영 동의 · 만 18세 이상 */
  can: boolean;
  on: boolean;
  /** 유튜브에 보관 중인 내 영상 수 */
  videos: number;
}

export const useYtMyConsent = (enabled: boolean) =>
  useQuery({
    queryKey: [...SPARVID_KEY, "yt-me"],
    enabled,
    staleTime: 60_000,
    retry: false,
    queryFn: () => call<YtMyConsent>("sparvid_yt_my_consent", undefined, "유튜브 보관 상태를 읽지 못했어요"),
  });

export const setYtConsent = (ok: boolean) =>
  call<{ ok: boolean; on: boolean; changed: boolean }>(
    "sparvid_yt_consent_set",
    { _ok: ok },
    ok ? "유튜브 보관을 켜지 못했어요" : "유튜브 보관을 끄지 못했어요",
  );

export interface YtAdminStatus {
  can: boolean;
  status?: "off" | "ok" | "error";
  channel_id?: string | null;
  channel_title?: string | null;
  connected_at?: string | null;
  last_ok_at?: string | null;
  last_error?: string | null;
  last_error_at?: string | null;
  paused_until?: string | null;
  kinds?: string[];
  /** 올릴 차례인 영상 */
  waiting?: number;
  /** 오늘(태평양 시간) 올리기 시도 — 하루 90개까지 */
  today?: number;
  jobs?: { uploading: number; processing: number; done: number; failed: number; deleted: number };
  recent_error?: string | null;
  /** 유튜브 보관을 켠 회원 수 */
  consented?: number;
}

export const useYtAdminStatus = (enabled: boolean) =>
  useQuery({
    queryKey: [...SPARVID_KEY, "yt-admin"],
    enabled,
    staleTime: 30_000,
    retry: false,
    queryFn: () => call<YtAdminStatus>("sparvid_yt_admin_status", undefined, "유튜브 연결 상태를 읽지 못했어요"),
  });

async function ytFn<T>(body: Record<string, unknown>, fallback: string): Promise<T> {
  const { data, error } = await supabase.functions.invoke("sparvid-youtube", { body });
  if (error) throw new Error(fallback);
  return (data ?? {}) as T;
}

/** 구글 로그인 주소 — 돌아올 곳(지금 화면)을 같이 보낸다 */
export async function ytConnectUrl(returnTo: string): Promise<string> {
  const d = await ytFn<{ ok?: boolean; url?: string; message?: string }>(
    { action: "connect", return_to: returnTo },
    "연결 주소를 받지 못했어요",
  );
  if (!d.ok || !d.url) throw new Error(d.message && /[가-힣]/.test(d.message) ? d.message : "연결 주소를 받지 못했어요");
  return d.url;
}

export interface YtTestResult {
  ok: boolean;
  step?: string;
  kind?: string | null;
  message?: string;
  channel?: string | null;
  video_id?: string;
  processing?: string;
  /** off = 댓글 꺼짐 확인 · on = 켜짐(API 업로드는 늘 켜짐 → 크론이 1시간마다 숨김) · 그 밖 = 확인 못 함(v6) */
  comments?: string;
  deleted?: boolean;
  delete_error?: string | null;
  ms?: number;
}

/** 5초짜리 시험 영상을 일부공개로 올렸다가 지운다(회원 영상 아님) · 댓글 꺼짐도 확인 */
export const ytTest = () => ytFn<YtTestResult>({ action: "test" }, "시험 올리기를 하지 못했어요");

export async function ytDisconnect(): Promise<void> {
  const d = await ytFn<{ ok?: boolean; message?: string | null }>({ action: "disconnect" }, "연결을 끊지 못했어요");
  if (!d.ok) throw new Error("연결을 끊지 못했어요");
}

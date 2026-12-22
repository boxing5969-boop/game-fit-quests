/**
 * 📷 링 카메라 카드 — 순수 함수 (2026-12-01 · docs/features/64-스파링-영상.md 「링 카메라 확인」 · 「10초 영상」)
 * 서버 ringcam_view 가 주는 상태(노트북 도우미가 평소 30초 · 카드를 보는 동안 4초마다 적음 — 12/09 문서 85)를 화면 글로 바꾼다.
 */
import type { RingCamera, RingClip, RingRequest } from "@/services/sparringVideoService";

/** 마지막 연락이 이 초 안이면 도우미가 켜진 것으로 본다(도우미는 평소 30초 · 카드를 보는 동안 4초마다 · 서버가 안 되면 최대 2분 간격) */
export const RING_ONLINE_SEC = 75;
/** 카드를 막 연 때는 도우미가 아직 30초 간격일 수 있어 요청을 가져가기까지 최대 30초 →
 *  사진은 50초 · 10초 영상은 찍고(11초) 만들고 올리는 데 15~25초를 더해 105초까지 기다린다 (12/09 문서 85) */
export const RING_PHOTO_WAIT_MS = 50_000;
export const RING_CLIP_WAIT_MS = 105_000;

/** 마지막 요청들(새것부터) — 옛 서버는 request 하나만 준다 */
const requestsOf = (cam: RingCamera | undefined): RingRequest[] =>
  cam?.requests?.length ? cam.requests : cam?.request ? [cam.request] : [];

export const shortBranch = (b: string): string => b.replace(/^153복싱짐\s*/, "").trim() || b;

export const secondsSince = (iso: string | null | undefined, now: number = Date.now()): number | null => {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? Math.max(0, Math.round((now - t) / 1000)) : null;
};

export const agentOnline = (seenAt: string | null | undefined, now: number = Date.now()): boolean => {
  const s = secondsSince(seenAt, now);
  return s !== null && s <= RING_ONLINE_SEC;
};

/** 도우미가 요청을 가져가 일하는 중(90초 안) — 10초 영상을 찍는 동안은 연락이 늦어도 켜진 것으로 본다 */
export const agentWorking = (cam: RingCamera | undefined, now: number = Date.now()): boolean =>
  requestsOf(cam).some((r) => r.status === "working" && (secondsSince(r.picked_at ?? r.requested_at, now) ?? Infinity) <= 90);

export const agoLabel = (sec: number | null): string => {
  if (sec === null) return "연결된 적 없음";
  if (sec < 60) return `${sec}초 전`;
  if (sec < 3600) return `${Math.floor(sec / 60)}분 전`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}시간 전`;
  return `${Math.floor(sec / 86400)}일 전`;
};

/** "1 (manual)" → "1" · "-8 (auto)" → { v: "-8", auto: true } */
const readValue = (s: string | undefined): { v: string; auto: boolean } | null => {
  if (!s) return null;
  const m = s.match(/^(-?\d+)\s*\((auto|manual|0)\)/);
  return m ? { v: m[1], auto: m[2] === "auto" } : null;
};

/** 카드 아래 한 줄: 남은 디스크 · 줌 · 노출 · 카메라 앱 */
export const cameraLine = (info: RingCamera["info"]): string => {
  if (!info) return "";
  const parts: string[] = [];
  if (typeof info.disk_free_gb === "number") parts.push(`남은 디스크 ${Math.round(info.disk_free_gb)}GB`);
  const zoom = readValue(info.camera?.zoom);
  if (zoom) parts.push(`줌 ${zoom.v}`);
  const exp = readValue(info.camera?.exposure);
  if (exp) parts.push(exp.auto ? "노출 자동" : `노출 ${exp.v}`);
  if (info.camera_app_open) parts.push("카메라 앱 열림(녹화 · 사진 때 닫힘)");
  return parts.join(" · ");
};

export const sourceLabel = (src: string | null | undefined): string =>
  src === "녹화 파일" ? "녹화 파일에서" : src === "카메라" ? "카메라에서" : "";

export const timeLabel = (iso: string): string =>
  new Date(iso).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** 영상 아래 한 줄: "10초 영상 · 녹화 파일에서" */
export const clipLabel = (clip: RingClip | null | undefined): string => {
  if (!clip) return "";
  const sec = Number(clip.seconds);
  return [`${Number.isFinite(sec) && sec > 0 ? Math.round(sec) : 10}초 영상`, sourceLabel(clip.source)].filter(Boolean).join(" · ");
};

/** 사진과 영상 중 더 새것 — 영상이 사진보다 늦게 왔으면 영상을 먼저 보여 준다 */
export const clipIsNewer = (cam: Pick<RingCamera, "clip" | "snapshot_at">): boolean => {
  if (!cam.clip?.at) return false;
  if (!cam.snapshot_at) return true;
  return new Date(cam.clip.at).getTime() >= new Date(cam.snapshot_at).getTime();
};

export type RingAsk = "snapshot" | "clip";
export type RingWait = { branch: string; id: number; requestedAt: string; startedMs: number; what?: RingAsk | "record" };
export type RingWaitResult = { kind: "waiting" } | { kind: "done" } | { kind: "fail"; note: string } | { kind: "timeout" };

/** 누른 뒤: 같은 요청 번호가 done 이거나 새 사진(영상) 시각이 요청 시각 뒤면 끝 · 실패 · 사진 30초 · 영상 75초 넘으면 그만 */
export const ringWaitResult = (cam: RingCamera | undefined, w: RingWait, nowMs: number = Date.now(), limitMs?: number): RingWaitResult => {
  const clip = w.what === "clip";
  const req = requestsOf(cam).find((r) => r.id === w.id);
  if (req?.status === "done") return { kind: "done" };
  if (w.what === "record") {
    if (cam?.recording) return { kind: "done" };
    if (req && (req.status === "fail" || req.status === "expired")) return { kind: "fail", note: req.note || "노트북에서 녹화를 켜지 못했어요" };
    return nowMs - w.startedMs > (limitMs ?? RING_CLIP_WAIT_MS) ? { kind: "timeout" } : { kind: "waiting" };
  }
  const madeAt = clip ? cam?.clip?.at : cam?.snapshot_at;
  if (madeAt && new Date(madeAt).getTime() >= new Date(w.requestedAt).getTime()) return { kind: "done" };
  if (req && (req.status === "fail" || req.status === "expired")) {
    return { kind: "fail", note: req.note || (clip ? "노트북에서 영상을 만들지 못했어요" : "노트북에서 사진을 찍지 못했어요") };
  }
  if (nowMs - w.startedMs > (limitMs ?? (clip ? RING_CLIP_WAIT_MS : RING_PHOTO_WAIT_MS))) return { kind: "timeout" };
  return { kind: "waiting" };
};

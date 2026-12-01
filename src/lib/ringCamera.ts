/**
 * 📷 링 카메라 카드 — 순수 함수 (2026-12-01 · docs/features/64-스파링-영상.md 「링 카메라 확인」)
 * 서버 ringcam_view 가 주는 상태(노트북 도우미가 4초마다 적음)를 화면 글로 바꾼다.
 */
import type { RingCamera } from "@/services/sparringVideoService";

/** 마지막 연락이 이 초 안이면 도우미가 켜진 것으로 본다(도우미는 4초마다 · 서버가 안 되면 최대 2분 간격) */
export const RING_ONLINE_SEC = 30;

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

export type RingWait = { branch: string; id: number; requestedAt: string; startedMs: number };
export type RingWaitResult = { kind: "waiting" } | { kind: "done" } | { kind: "fail"; note: string } | { kind: "timeout" };

/** 「지금 화면 보기」를 누른 뒤: 같은 요청 번호가 done 이거나 사진 시각이 요청 시각 뒤면 끝 · 실패 · 30초 넘으면 그만 */
export const ringWaitResult = (cam: RingCamera | undefined, w: RingWait, nowMs: number = Date.now(), limitMs = 30_000): RingWaitResult => {
  const req = cam?.request;
  if (req && req.id === w.id && req.status === "done") return { kind: "done" };
  if (cam?.snapshot_at && new Date(cam.snapshot_at).getTime() >= new Date(w.requestedAt).getTime()) return { kind: "done" };
  if (req && req.id === w.id && (req.status === "fail" || req.status === "expired")) {
    return { kind: "fail", note: req.note || "노트북에서 사진을 찍지 못했어요" };
  }
  if (nowMs - w.startedMs > limitMs) return { kind: "timeout" };
  return { kind: "waiting" };
};

/**
 * 📷 링 카메라 — 타이머 「🥊 스파링 기록」 칸 맨 위 (2026-12-01 · docs/features/64-스파링-영상.md 「링 카메라 확인」)
 *
 *   노트북 도우미(external/sparring-recorder/ring_agent.py)가 4초마다 상태를 적는다.
 *   [지금 화면 보기] → 서버에 요청 → 도우미가 가져가 1280px 사진을 올린다(녹화 중이면 녹화 파일의 마지막 장면).
 *   볼 수 있는 사람은 서버가 정한다(ringcam_can_view — 처음엔 전체관리자만). 볼 카메라가 없거나 오류면 아무것도 안 그린다.
 *   사진은 최신 1장만 · 하루 지나면 서버가 지운다.
 */
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Camera, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  agentOnline,
  agoLabel,
  cameraLine,
  ringWaitResult,
  secondsSince,
  shortBranch,
  sourceLabel,
  timeLabel,
  type RingWait,
} from "@/lib/ringCamera";
import { SPARVID_KEY, requestRingSnapshot, useRingCameras, useRingSnapshot, type RingCamera } from "@/services/sparringVideoService";

const CameraBlock = ({
  cam,
  now,
  waiting,
  onAsk,
}: {
  cam: RingCamera;
  now: number;
  waiting: boolean;
  onAsk: (cam: RingCamera) => void;
}) => {
  const img = useRingSnapshot(cam.branch, cam.snapshot_at);
  const online = agentOnline(cam.seen_at, now);
  const line = cameraLine(cam.info);
  return (
    <div className="rounded-2xl border border-border bg-card p-3">
      <div className="flex items-center gap-2">
        <Camera className="h-4 w-4 shrink-0 text-muted-foreground" />
        <p className="min-w-0 flex-1 truncate text-label font-bold text-foreground">링 카메라 · {shortBranch(cam.branch)}</p>
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-micro font-bold",
            online ? (cam.recording ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-700") : "bg-amber-50 text-amber-700",
          )}
        >
          {online ? (cam.recording ? "● 녹화 중" : "도우미 켜짐") : `도우미 꺼짐 · ${agoLabel(secondsSince(cam.seen_at, now))}`}
        </span>
      </div>

      <div className="mt-2 overflow-hidden rounded-xl bg-muted">
        {img.data ? (
          <img src={`data:image/jpeg;base64,${img.data}`} alt="링 카메라 지금 화면" className="aspect-video w-full object-cover" />
        ) : (
          <div className="flex aspect-video w-full items-center justify-center px-4 text-center text-label text-muted-foreground">
            {img.isLoading ? "사진을 불러오는 중…" : "아직 사진이 없어요 · 아래 단추를 눌러 주세요"}
          </div>
        )}
      </div>
      {cam.snapshot_at && img.data && (
        <p className="mt-1 text-micro text-muted-foreground">
          {timeLabel(cam.snapshot_at)} {sourceLabel(cam.snapshot_source)}
        </p>
      )}
      {line && <p className="mt-1 text-micro text-muted-foreground">{line}</p>}

      <button
        type="button"
        onClick={() => onAsk(cam)}
        disabled={!online || waiting}
        className="mt-2 flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-foreground text-label font-bold text-background transition-all active:scale-[0.99] disabled:opacity-40"
      >
        {waiting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> 노트북에서 찍는 중…
          </>
        ) : (
          "지금 화면 보기"
        )}
      </button>
      {!online && <p className="mt-1 text-micro text-amber-700">노트북 도우미가 꺼져 있어요 · 노트북을 켜면 저절로 켜져요</p>}
      <p className="mt-1 text-micro text-muted-foreground">사진은 최신 1장만 남고 하루 지나면 지워져요 · 지금은 대표님만 보여요</p>
    </div>
  );
};

const RingCameraCard = () => {
  const qc = useQueryClient();
  const [wait, setWait] = useState<RingWait | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const q = useRingCameras(true, !!wait);
  const cams = q.data?.cameras ?? [];

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), wait ? 1_000 : 5_000);
    return () => window.clearInterval(t);
  }, [wait]);

  // 기다리는 중이면: 새 사진 · 실패 · 30초 중 먼저 오는 것으로 끝낸다
  useEffect(() => {
    if (!wait) return;
    const r = ringWaitResult(
      cams.find((c) => c.branch === wait.branch),
      wait,
      now,
    );
    if (r.kind === "waiting") return;
    setWait(null);
    if (r.kind === "fail") toast.error(r.note);
    if (r.kind === "timeout") toast.error("30초 안에 사진이 오지 않았어요 · 노트북이 켜져 있는지 봐 주세요");
  }, [cams, wait, now]);

  const ask = async (cam: RingCamera) => {
    if (wait) return;
    try {
      const r = await requestRingSnapshot(cam.branch);
      setWait({ branch: cam.branch, id: r.id, requestedAt: r.requested_at, startedMs: Date.now() });
      void qc.invalidateQueries({ queryKey: [...SPARVID_KEY, "ringcam"] });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  if (q.isError || cams.length === 0) return null;
  return (
    <div className="space-y-2">
      {cams.map((c) => (
        <CameraBlock key={c.branch} cam={c} now={now} waiting={wait?.branch === c.branch} onAsk={ask} />
      ))}
    </div>
  );
};

export default RingCameraCard;

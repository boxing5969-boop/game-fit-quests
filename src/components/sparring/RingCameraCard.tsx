/**
 * 📷 링 카메라 — 전체 메뉴 「링 카메라」 창(RingCameraEntry · 2026-12-02 타이머 「🥊 스파링 기록」 맨 위에서 옮김)
 *   (2026-12-01 · docs/features/64-스파링-영상.md 「링 카메라 확인」)
 *
 *   노트북 도우미(external/sparring-recorder/ring_agent.py)가 4초마다 상태를 적는다.
 *   [지금 화면 보기] → 서버에 요청 → 도우미가 가져가 1280px 사진을 올린다(녹화 중이면 녹화 파일의 마지막 장면).
 *   [10초 영상 보기](같은 날 대표님 「추천대로 하자」) → 도우미 1.2 가 720p 10초 mp4 를 Edge Function ring-clip 에 올린다
 *     → 15분짜리 주소로 바로 재생(소리 없음 · 휴대폰에서 부드럽게). 녹화 중이면 녹화 파일의 마지막 10초.
 *   볼 수 있는 사람은 서버가 정한다(ringcam_can_view — 처음엔 전체관리자만). 볼 카메라가 없거나 오류면 아무것도 안 그린다.
 *   사진 · 영상은 최신 1개씩만 · 하루 지나면 서버가 지운다.
 *   2026-12-02 유튜브 자동 보관(대표님 「이거진행하자」) — 카드 맨 아래 YoutubeLinkBlock(전체관리자만 · 채널 연결 · 시험 · 끊기).
 */
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Camera, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  agentOnline,
  agentWorking,
  agoLabel,
  cameraLine,
  clipIsNewer,
  clipLabel,
  ringWaitResult,
  secondsSince,
  shortBranch,
  sourceLabel,
  timeLabel,
  type RingAsk,
  type RingWait,
} from "@/lib/ringCamera";
import {
  SPARVID_KEY,
  requestRingClip,
  requestRingSnapshot,
  useRingCameras,
  useRingClipUrl,
  watchRingCameras,
  useRingSnapshot,
  type RingCamera,
} from "@/services/sparringVideoService";
import RingPowerButton from "./RingPowerButton";
import YoutubeLinkBlock from "./YoutubeLinkBlock";

const CameraBlock = ({
  cam,
  now,
  waiting,
  onAsk,
}: {
  cam: RingCamera;
  now: number;
  waiting: RingAsk | null;
  onAsk: (cam: RingCamera, what: RingAsk) => void;
}) => {
  const img = useRingSnapshot(cam.branch, cam.snapshot_at);
  const clip = cam.clip ?? null;
  const clipUrl = useRingClipUrl(cam.branch, clip?.at ?? null);
  const online = agentOnline(cam.seen_at, now) || agentWorking(cam, now);
  const line = cameraLine(cam.info);
  // 사진 · 영상 중 고른 것 — 새 사진이나 새 영상이 오면 풀고 더 새것을 보여 준다
  const [pick, setPick] = useState<RingAsk | null>(null);
  const [retried, setRetried] = useState(false);
  useEffect(() => {
    setPick(null);
    setRetried(false);
  }, [clip?.at, cam.snapshot_at]);
  const show: RingAsk = clip ? (pick ?? (clipIsNewer(cam) ? "clip" : "snapshot")) : "snapshot";
  const photo = img.data ? `data:image/jpeg;base64,${img.data}` : undefined;
  return (
    <div className="rounded-2xl border border-border bg-card p-3">
      <div className="flex items-center gap-2">
        <Camera className="h-4 w-4 shrink-0 text-muted-foreground" />
        <p className="min-w-0 flex-1 truncate text-label font-bold text-foreground">링 카메라 · {shortBranch(cam.branch)}</p>
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-micro font-bold",
            online ? (cam.recording ? "bg-red-50 text-red-600" : "bg-amber-50 text-amber-700") : "bg-amber-50 text-amber-700",
          )}
        >
          {online ? (cam.recording ? "● 녹화 중" : "녹화 꺼짐") : `도우미 꺼짐 · ${agoLabel(secondsSince(cam.seen_at, now))}`}
        </span>
      </div>

      <RingPowerButton branch={cam.branch} />
      <div className="mt-2 overflow-hidden rounded-xl bg-muted">
        {show === "clip" && clip ? (
          clipUrl.data ? (
            <video
              key={clipUrl.data}
              src={clipUrl.data}
              poster={photo}
              controls
              playsInline
              muted
              autoPlay
              loop
              preload="auto"
              aria-label="링 카메라 10초 영상"
              className="aspect-video w-full bg-black object-contain"
              onError={() => {
                // 주소가 15분 지나 닫혔으면 한 번만 새 주소를 받는다
                if (retried) return;
                setRetried(true);
                void clipUrl.refetch();
              }}
            />
          ) : (
            <div className="flex aspect-video w-full items-center justify-center px-4 text-center text-label text-muted-foreground">
              {clipUrl.isError ? "영상을 불러오지 못했어요 · 아래 단추를 다시 눌러 주세요" : "영상을 불러오는 중…"}
            </div>
          )
        ) : photo ? (
          <img src={photo} alt="링 카메라 지금 화면" className="aspect-video w-full object-cover" />
        ) : (
          <div className="flex aspect-video w-full items-center justify-center px-4 text-center text-label text-muted-foreground">
            {img.isLoading ? "사진을 불러오는 중…" : "아직 사진이 없어요 · 아래 단추를 눌러 주세요"}
          </div>
        )}
      </div>
      <div className="mt-1 flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate text-micro text-muted-foreground">
          {show === "clip" && clip
            ? `${timeLabel(clip.at)} ${clipLabel(clip)}`
            : cam.snapshot_at && photo
              ? `${timeLabel(cam.snapshot_at)} ${sourceLabel(cam.snapshot_source)}`
              : ""}
        </p>
        {clip && photo && (
          <button
            type="button"
            onClick={() => setPick(show === "clip" ? "snapshot" : "clip")}
            className="shrink-0 text-micro font-bold text-foreground underline underline-offset-2"
          >
            {show === "clip" ? "사진 보기" : "영상 다시 보기"}
          </button>
        )}
      </div>
      {line && <p className="mt-1 text-micro text-muted-foreground">{line}</p>}

      <div className="mt-2 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onAsk(cam, "snapshot")}
          disabled={!online || !!waiting}
          className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-background text-label font-bold text-foreground transition-all active:scale-[0.99] disabled:opacity-40"
        >
          {waiting === "snapshot" ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> 사진 찍는 중…
            </>
          ) : (
            "지금 화면 보기"
          )}
        </button>
        <button
          type="button"
          onClick={() => onAsk(cam, "clip")}
          disabled={!online || !!waiting}
          className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-foreground text-label font-bold text-background transition-all active:scale-[0.99] disabled:opacity-40"
        >
          {waiting === "clip" ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> 영상 만드는 중…
            </>
          ) : (
            "10초 영상 보기"
          )}
        </button>
      </div>
      {waiting && (
        <p className="mt-1 text-micro text-muted-foreground">
          {waiting === "clip" ? "노트북이 10초를 찍어서 올려요 · 20초쯤 걸려요" : "노트북에서 찍어서 올려요"}
        </p>
      )}
      <p className="mt-1 text-micro text-muted-foreground">사진과 영상은 최신 1개씩만 남고 하루 지나면 지워져요 · 지금은 대표님만 보여요</p>
    </div>
  );
};

const RingCameraCard = () => {
  const qc = useQueryClient();
  const [wait, setWait] = useState<RingWait | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const q = useRingCameras(true, !!wait);
  const cams = q.data?.cameras ?? [];

  // 노트북 도우미에게 「지금 보는 중」을 알린다 — 보는 동안(3분)만 4초마다 연락하고 평소엔 30초마다 (2026-12-09 문서 85)
  useEffect(() => {
    const ping = () => {
      if (document.visibilityState === "visible") void watchRingCameras();
    };
    ping();
    const t = window.setInterval(ping, 60_000);
    document.addEventListener("visibilitychange", ping);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", ping);
    };
  }, []);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), wait ? 1_000 : 5_000);
    return () => window.clearInterval(t);
  }, [wait]);

  // 기다리는 중이면: 새 사진(영상) · 실패 · 시간 넘김(사진 50초 · 영상 105초 — 12/09 문서 85) 중 먼저 오는 것으로 끝낸다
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
    if (r.kind === "timeout") {
      toast.error(
        wait.what === "clip"
          ? "1분 40초가 지나도 영상이 오지 않았어요 · 노트북이 켜져 있는지 봐 주세요"
          : "50초가 지나도 사진이 오지 않았어요 · 노트북이 켜져 있는지 봐 주세요",
      );
    }
  }, [cams, wait, now]);

  const ask = async (cam: RingCamera, what: RingAsk) => {
    if (wait) return;
    try {
      const r = what === "clip" ? await requestRingClip(cam.branch) : await requestRingSnapshot(cam.branch);
      setWait({ branch: cam.branch, id: r.id, requestedAt: r.requested_at, startedMs: Date.now(), what });
      void qc.invalidateQueries({ queryKey: [...SPARVID_KEY, "ringcam"] });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  // 유튜브 자동 보관(2026-12-02)은 카메라가 안 보여도 전체관리자에게 보인다(스스로 숨김)
  if (q.isError || cams.length === 0) return <YoutubeLinkBlock />;
  return (
    <div className="space-y-2">
      {cams.map((c) => (
        <CameraBlock key={c.branch} cam={c} now={now} waiting={wait?.branch === c.branch ? (wait.what === "clip" ? "clip" : "snapshot") : null} onAsk={ask} />
      ))}
      <YoutubeLinkBlock />
    </div>
  );
};

export default RingCameraCard;

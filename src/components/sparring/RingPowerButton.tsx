/**
 * 🔴 링 카메라 녹화 켜기 (2026-12-22 대표님 「링카메라 켜줘 … 앱에서도 킬수있게 해주고」 · 문서 64)
 *
 *   서버에 record_on 요청 → 노트북 도우미(1.9)가 가져가 녹화를 켜고 결과를 적는다(보통 10~60초).
 *   링 카메라 창과 「영상 찍기」의 「꺼져 있어요」 카드에 같이 쓴다. 볼 수 있는 카메라가 없는 사람(회원 · 코치님)이나
 *   이미 녹화 중이면 아무것도 안 그린다 — 누가 켤 수 있는지는 서버가 정한다(ringcam_can_view).
 */
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { agentOnline, agentWorking, ringWaitResult, type RingWait } from "@/lib/ringCamera";
import { SPARVID_KEY, requestRingRecord, useRingCameras, watchRingCameras } from "@/services/sparringVideoService";

const RingPowerButton = ({ branch }: { branch?: string }) => {
  const qc = useQueryClient();
  const [wait, setWait] = useState<RingWait | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const q = useRingCameras(true, !!wait);
  const cams = q.data?.cameras ?? [];
  const cam = branch ? cams.find((c) => c.branch === branch) : (cams.find((c) => c.branch === wait?.branch) ?? cams.find((c) => !c.recording));
  const has = !!cam;

  // 노트북이 요청을 빨리 가져가게(평소 30초 → 4초) 「보는 중」을 알린다
  useEffect(() => {
    if (has) void watchRingCameras();
  }, [has]);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), wait ? 1_000 : 10_000);
    return () => window.clearInterval(t);
  }, [wait]);

  useEffect(() => {
    if (!wait) return;
    const r = ringWaitResult(cam, wait, now);
    if (r.kind === "waiting") return;
    setWait(null);
    if (r.kind === "done") {
      toast.success("링 카메라를 켰어요");
      void qc.invalidateQueries({ queryKey: ["ringcam", "ready"] });
      void qc.invalidateQueries({ queryKey: [...SPARVID_KEY, "ringcam"] });
    } else {
      toast.error(r.kind === "fail" ? r.note : "1분 40초가 지나도 켜지지 않았어요 · 노트북이 켜져 있는지 봐 주세요");
    }
  }, [cam, wait, now, qc]);

  if (!cam || (cam.recording && !wait)) return null;
  const online = agentOnline(cam.seen_at, now) || agentWorking(cam, now);
  const hint = wait
    ? "노트북에서 녹화를 켜고 있어요 · 1분쯤 걸려요"
    : !online
      ? "노트북이 꺼져 있어요 · 체육관 노트북을 켜면 저절로 켜져요"
      : cam.info?.devices?.camera === false
        ? "카메라가 노트북에 안 잡혀요 · 카메라 USB를 다시 꽂아 주세요"
        : "";

  const turnOn = async () => {
    if (wait) return;
    try {
      const r = await requestRingRecord(cam.branch);
      setNow(Date.now());
      setWait({ branch: cam.branch, id: r.id, requestedAt: r.requested_at, startedMs: Date.now(), what: "record" });
      void qc.invalidateQueries({ queryKey: [...SPARVID_KEY, "ringcam"] });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => void turnOn()}
        disabled={!online || !!wait}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-red-600 text-body font-bold text-white transition-all active:scale-[0.99] disabled:opacity-50"
      >
        {wait ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> 켜는 중…
          </>
        ) : (
          <>
            <span className="h-2.5 w-2.5 rounded-full bg-white" aria-hidden /> 링 카메라 켜기
          </>
        )}
      </button>
      {hint && <p className="mt-1 text-label text-amber-700">{hint}</p>}
    </div>
  );
};

export default RingPowerButton;

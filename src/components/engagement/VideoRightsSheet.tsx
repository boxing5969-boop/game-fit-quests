/**
 * ⚙️ 다운로드 · 공유 설정 — 영상에 나온 사람만 (2026-12-02 대표님 「원작자가 다운로드 공유 가능하게 설정하였을때만
 * 누구나 다운로드 가능 누구나 공유 가능 파트너만 공유가능 파트너만 다운로드 가능 혹은 비공개로 본인만 다운로드 가능」)
 *   · 다운로드 · 공유를 각각 「누구나 · 짝꿍만 · 나만」 — 기본 다운로드 나만 · 공유 누구나
 *   · 같이 나온 사람이 더 좁게 정하면 좁은 쪽(서버 _sparvid_right_ok) · 18세 미만이 나온 영상은 다운로드 없음
 *   · 짝꿍 = 운동 짝꿍(복싱파트너 · 최근 서로 응원한 동료 — 커뮤니티 「친구만」과 같은 뜻)
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import { cn } from "@/lib/utils";
import {
  DOWNLOAD_HINT,
  RIGHTS_RULE,
  RIGHT_LABEL,
  SHARE_HINT,
  VIDEO_DOWNLOAD_FROM,
  VIDEO_RIGHTS,
  type VideoRight,
} from "@/lib/communityVideo";
import { SPARVID_KEY, setVideoRights, useVideoRights } from "@/services/sparringVideoService";

const Group = ({
  title,
  value,
  onPick,
  hint,
  disabled,
}: {
  title: string;
  value: VideoRight;
  onPick: (v: VideoRight) => void;
  hint: Record<VideoRight, string>;
  disabled?: boolean;
}) => (
  <div>
    <p className="mb-1.5 text-label font-bold text-foreground">{title}</p>
    <div className="grid grid-cols-3 gap-2">
      {VIDEO_RIGHTS.map((r) => (
        <button
          key={r}
          type="button"
          disabled={disabled}
          onClick={() => onPick(r)}
          aria-pressed={value === r}
          className={cn(
            "h-10 rounded-xl border text-label font-bold transition-all disabled:opacity-40",
            value === r ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground",
          )}
        >
          {RIGHT_LABEL[r]}
        </button>
      ))}
    </div>
    <p className="mt-1.5 text-micro leading-relaxed text-muted-foreground">{hint[value]}</p>
  </div>
);

const Body = ({ videoId, onClose, onSaved }: { videoId: string; onClose: () => void; onSaved?: () => void }) => {
  useModalDismiss(true, onClose, { back: true });
  const qc = useQueryClient();
  const q = useVideoRights(videoId, true);
  const [download, setDownload] = useState<VideoRight>("self");
  const [share, setShare] = useState<VideoRight>("anyone");
  const [busy, setBusy] = useState(false);
  const d = q.data;

  useEffect(() => {
    if (!d) return;
    setDownload((d.download ?? "self") as VideoRight);
    setShare((d.share ?? "anyone") as VideoRight);
  }, [d]);

  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await setVideoRights(videoId, download, share);
      toast.success("다운로드 · 공유 설정을 바꿨어요");
      void qc.invalidateQueries({ queryKey: SPARVID_KEY });
      onSaved?.();
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const fromDay = new Date(VIDEO_DOWNLOAD_FROM);
  const beforeOpen = Date.now() < fromDay.getTime();

  return (
    <div role="dialog" aria-modal="true" aria-label="다운로드 · 공유 설정" className="fixed inset-0 z-[130] flex items-end bg-black/40" onClick={onClose}>
      <div
        className="w-full rounded-t-3xl bg-background px-4 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center gap-2">
          <p className="min-w-0 flex-1 text-heading text-foreground">다운로드 · 공유 설정</p>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary text-foreground active:scale-95"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {!d ? (
          <div className="flex items-center justify-center gap-2 py-10 text-label text-muted-foreground">
            {q.isError ? (q.error as Error).message : (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> 불러오는 중…
              </>
            )}
          </div>
        ) : !d.in_video ? (
          <p className="py-8 text-center text-label text-muted-foreground">내가 나온 영상만 설정을 바꿀 수 있어요</p>
        ) : (
          <div className="space-y-4">
            <Group title="휴대폰에 저장(다운로드)" value={download} onPick={setDownload} hint={DOWNLOAD_HINT} disabled={d.minor} />
            {d.minor && <p className="-mt-2 text-micro font-bold text-amber-700">만 18세 미만이 나온 영상이라 다운로드는 꺼져 있어요</p>}
            <Group title="공유(링크 보내기)" value={share} onPick={setShare} hint={SHARE_HINT} />
            <p className="rounded-xl bg-secondary px-3 py-2.5 text-micro leading-relaxed text-muted-foreground">
              {d.people > 1 ? `${RIGHTS_RULE} · ` : ""}한 번 휴대폰에 저장된 영상은 앱에서 되돌릴 수 없어요
              {beforeOpen ? ` · 다른 사람 다운로드 버튼은 ${fromDay.getMonth() + 1}월 ${fromDay.getDate()}일부터 보여요` : ""}
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void save()}
              className="h-12 w-full rounded-2xl bg-primary text-body font-bold text-primary-foreground active:scale-[0.99] disabled:opacity-50"
            >
              {busy ? "저장하는 중…" : "이대로 저장"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

const VideoRightsSheet = ({ videoId, onClose, onSaved }: { videoId: string | null; onClose: () => void; onSaved?: () => void }) => {
  if (!videoId || typeof document === "undefined") return null;
  return createPortal(<Body videoId={videoId} onClose={onClose} onSaved={onSaved} />, document.body);
};

export default VideoRightsSheet;

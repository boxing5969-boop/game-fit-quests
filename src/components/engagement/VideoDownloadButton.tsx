/**
 * ⬇️ 영상 다운로드 — 권한 있는 사람에게만 보인다(서버 canDownload · 12/9 전엔 전체관리자만) (2026-12-02)
 *   휴대폰은 「받기」로 파일을 먼저 받은 뒤 「휴대폰에 저장」(공유 창 → 동영상 저장)을 한 번 더 누른다 —
 *   공유 창은 누른 순간에만 열려서, 영상을 받는 동안 기다리면 휴대폰이 막는다. 컴퓨터는 바로 내려받기.
 */
import { useState } from "react";
import { Check, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { isPhoneDevice } from "@/lib/acctExport";
import { videoFileName } from "@/lib/communityVideo";
import { downloadUrlOf } from "@/services/sparringVideoService";
import type { FeedVideo } from "@/services/communityFeedService";

type State = { k: "idle" } | { k: "loading" } | { k: "ready"; file: File } | { k: "done" };

const saveByLink = (url: string, name: string) => {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
};

const VideoDownloadButton = ({ video }: { video: FeedVideo }) => {
  const [st, setSt] = useState<State>({ k: "idle" });
  const name = videoFileName(video);

  const start = async () => {
    if (st.k === "loading") return;
    setSt({ k: "loading" });
    try {
      const url = await downloadUrlOf(video.externalId, name);
      if (!url) throw new Error("다운로드 주소를 받지 못했어요");
      const phoneShare = isPhoneDevice() && typeof navigator.share === "function";
      if (!phoneShare) {
        saveByLink(url, name);
        setSt({ k: "done" });
        return;
      }
      const res = await fetch(url);
      if (!res.ok) throw new Error(`영상을 받지 못했어요 (${res.status})`);
      const file = new File([await res.blob()], name, { type: "video/mp4" });
      if (!navigator.canShare?.({ files: [file] })) {
        saveByLink(url, name);
        setSt({ k: "done" });
        return;
      }
      setSt({ k: "ready", file });
    } catch (e) {
      toast.error((e as Error).message || "다운로드하지 못했어요");
      setSt({ k: "idle" });
    }
  };

  const shareFile = async (file: File) => {
    try {
      await navigator.share({ files: [file], title: file.name });
      setSt({ k: "done" });
    } catch (e) {
      if ((e as DOMException)?.name === "AbortError") return;
      toast.error("휴대폰에 저장하지 못했어요 · 다시 눌러 주세요");
    }
  };

  // 글 아래 줄에 단추가 여럿이라 평소엔 그림만 — 받는 중 · 저장 단계만 글로
  if (st.k === "ready") {
    return (
      <button
        type="button"
        onClick={() => void shareFile(st.file)}
        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-pill bg-primary/10 px-2.5 text-label font-bold text-primary active:scale-95"
      >
        <Download className="h-4 w-4" /> 휴대폰에 저장
      </button>
    );
  }
  return (
    <button
      type="button"
      disabled={st.k === "loading"}
      onClick={() => void start()}
      aria-label={st.k === "done" ? "다운로드했어요" : "영상 다운로드"}
      className="flex h-10 min-w-[40px] items-center justify-center gap-1 rounded-full px-1 text-label font-bold text-muted-foreground active:scale-95 disabled:opacity-60"
    >
      {st.k === "loading" ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin" /> 받는 중
        </>
      ) : st.k === "done" ? (
        <Check className="h-4 w-4 text-primary" />
      ) : (
        <Download className="h-4 w-4" />
      )}
    </button>
  );
};

export default VideoDownloadButton;

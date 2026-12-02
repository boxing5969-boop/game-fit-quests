/**
 * 🎥 커뮤니티 영상 글의 영상 — 표지만 먼저(피드가 가볍게) · 누르면 그 자리에서 재생 (2026-12-02 대표님 「공개하면 커뮤니티에서도 볼수있게」)
 *   · 링 카메라 · 직접 올린 영상 = 비공개 저장소 서명 주소(보기 권한은 저장소 정책) · 유튜브 보관 영상 = 유튜브 플레이어
 *   · 재생은 훈련 영상과 같은 SparringVideoPlayer
 */
import { useState } from "react";
import { Play } from "lucide-react";
import SparringVideoPlayer from "@/components/sparring/SparringVideoPlayer";
import { durationText } from "@/lib/communityVideo";
import { usePosterUrls } from "@/services/sparringVideoService";
import type { FeedVideo } from "@/services/communityFeedService";

const CommunityVideoBlock = ({ video }: { video: FeedVideo }) => {
  const [play, setPlay] = useState(false);
  const posterQ = usePosterUrls(video.provider === "storage" && video.posterPath ? [video.posterPath] : []);
  const poster =
    video.provider === "youtube"
      ? `https://i.ytimg.com/vi/${video.externalId}/hqdefault.jpg`
      : video.posterPath
        ? posterQ.data?.[video.posterPath]
        : undefined;
  const len = durationText(video.durationSec);

  if (play) {
    return (
      <div className="mt-3">
        <SparringVideoPlayer provider={video.provider} externalId={video.externalId} autoPlay />
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={() => setPlay(true)}
      aria-label={`${video.names ?? "훈련"} 영상 보기`}
      className="relative mt-3 block w-full overflow-hidden rounded-xl bg-black active:opacity-90"
    >
      {poster ? (
        <img src={poster} alt="" loading="lazy" className="aspect-video w-full object-cover" />
      ) : (
        <div className="aspect-video w-full" />
      )}
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/55 text-white">
          <Play className="h-7 w-7 translate-x-0.5" fill="currentColor" aria-hidden />
        </span>
      </span>
      {len && (
        <span className="absolute bottom-2 right-2 rounded-md bg-black/65 px-1.5 py-0.5 text-micro font-bold text-white">{len}</span>
      )}
    </button>
  );
};

export default CommunityVideoBlock;

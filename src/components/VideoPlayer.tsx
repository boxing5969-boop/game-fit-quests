import { useState, useRef } from "react";
import { X, Play, Pause, Maximize, RotateCcw, FlipHorizontal2 } from "lucide-react";
import VideoVariantTabs from "@/components/common/VideoVariantTabs";
import { instagramEmbedUrl, isInstagramUrl } from "@/lib/learnExtras";
import { useBackClose } from "@/hooks/useBackClose";
import LearnGuideBox from "@/components/training/LearnGuideBox";
import type { LearnGuide } from "@/data/learnGuide";

/** 같은 동작의 다른 버전 (실사 · 애니메이션 — 2026-10-01) */
export interface PlayerVariant {
  label: string;
  videoUrl: string;
  posterUrl?: string | null;
  /** 180도 돌려 보여 준다 — 붕대 감기 '내 눈으로' (앞에서 찍은 영상을 내 손을 내려다보는 방향으로, 2026-10-27) */
  rotate180?: boolean;
}

interface VideoPlayerProps {
  videoUrl: string;
  posterUrl?: string | null;
  title: string;
  keyPoints: string[];
  onStartChallenge?: () => void;
  onClose: () => void;
  challengeDisabled?: boolean;
  challengeLabel?: string;
  /** 대표 영상을 포함한 모든 버전 — 2개 이상이면 영상 아래에 '실사 | 애니메이션' 칸이 뜬다 */
  variants?: ReadonlyArray<PlayerVariant>;
  /** 처음 고를 버전 (variants 순서) — 붕대 감기 '앞에서 보기' (2026-10-20) */
  initialVariant?: number;
  /** 처음 열 때 이 초로 가서 멈춰 있는다 — '이 장면 영상으로 보기' (처음 연 영상에만, 버전을 바꾸면 처음부터) */
  startAt?: number;
  /** '거울' 단추 — 좌우를 뒤집어 거울 보듯 따라 하기 (2026-10-20 붕대 감기) */
  mirrorable?: boolean;
  /** 처음 속도 — 붕대 감기는 천천히(0.75) 시작 (2026-10-27 대표님 "속도 조절") */
  initialSpeed?: number;
  /** 영상 아래 설명 한 단락 — 영상으로 배우기의 153 영상(153플레이 · 153 PB) (2026-11-16) */
  description?: string;
  /** 영상 칸 비율(가로 ÷ 세로) — 없으면 16:9 · 153 PB 시범은 정사각(1) */
  aspect?: number;
  /** 2컷 동작 그림 — 영상 바로 아래 · 설명 바로 위 (2026-11-18 영상으로 배우기 · data/learnIllust) · 못 불러오면 자리째 감춤 */
  illustration?: string | null;
  /** 효과 · 가치 · 언제 · 얼마나 — 그림 아래 · 설명 위 (2026-11-23 영상으로 배우기 · data/learnGuide) */
  guide?: LearnGuide | null;
}

/** 이보다 긴 영상에만 이동 막대 — 스파링 풀영상(15분 안팎)에서 라운드를 찾아가게 (2026-12-28) */
const SEEK_BAR_FROM_SEC = 180;
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];

const VideoPlayer = ({
  videoUrl,
  posterUrl,
  title,
  keyPoints,
  onStartChallenge,
  onClose,
  challengeDisabled,
  challengeLabel = "🥊 도전 시작",
  variants,
  initialVariant = 0,
  startAt,
  mirrorable = false,
  initialSpeed = 1,
  description,
  aspect,
  illustration,
  guide,
}: VideoPlayerProps) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  // 보일 때만 그려지는 창 — 휴대폰 뒤로가기가 영상을 닫는다(화면을 떠나지 않게, 2026-11-17)
  useBackClose(true, onClose);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(() => (SPEED_OPTIONS.includes(initialSpeed) ? initialSpeed : 1));
  const [error, setError] = useState(false);
  const [duration, setDuration] = useState(0);
  const [at, setAt] = useState(0);
  // 실사 | 애니메이션 — 고른 버전 (버전이 하나면 videoUrl 그대로)
  const versions = variants && variants.length > 1 ? variants : null;
  const [versionIdx, setVersionIdx] = useState(() =>
    versions ? Math.min(Math.max(0, Math.floor(initialVariant) || 0), versions.length - 1) : 0,
  );
  const [mirrored, setMirrored] = useState(false);
  // 동작 그림을 못 불러오면 그 주소만 감춘다 (다른 그림이 오면 다시 그린다)
  const [illustFailed, setIllustFailed] = useState<string | null>(null);
  const illust = illustration && illustration !== illustFailed ? illustration : null;
  // '이 장면 영상으로 보기' — 처음 연 영상에서 한 번만 그 초로 간다
  const seekRef = useRef<number | null>(typeof startAt === "number" && startAt > 0 ? startAt : null);
  const current = versions ? versions[Math.min(versionIdx, versions.length - 1)] : null;
  const src = current ? current.videoUrl : videoUrl;
  const poster = current ? current.posterUrl ?? null : posterUrl;

  const pickVersion = (i: number) => {
    if (i === versionIdx) return;
    videoRef.current?.pause();
    setVersionIdx(i);
    // 새 영상은 처음부터 — 큰 재생 버튼이 다시 보인다 (속도는 그대로 이어간다)
    seekRef.current = null;
    setPlaying(false);
    setError(false);
    setDuration(0);
    setAt(0);
  };

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (playing) {
      videoRef.current.pause();
    } else {
      videoRef.current.play();
    }
    setPlaying(!playing);
  };

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(speed);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setSpeed(next);
    if (videoRef.current) videoRef.current.playbackRate = next;
  };

  const goFullscreen = () => {
    videoRef.current?.requestFullscreen?.();
  };

  // Detect if it's a YouTube/external embed
  const reel = isInstagramUrl(src);
  const isEmbed = reel || src.includes("youtube") || src.includes("youtu.be") || src.includes("vimeo");
  // 영상 칸 — 16:9 기본 · 정해 준 비율은 화면 높이의 60% 를 넘지 않게
  const boxRatio = aspect && Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;

  const getEmbedUrl = (url: string) => {
    // 인스타 릴스 — 원래 글(캡션) 없이 영상만 (2026-11-16 영상으로 배우기 · 153플레이의 153복싱짐 릴스)
    if (reel) return instagramEmbedUrl(url) ?? url;
    if (url.includes("youtu.be/")) {
      const id = url.split("youtu.be/")[1]?.split("?")[0];
      // 소리 켠 채로 바로 (2026-11-16 · 누른 다음이라 휴대폰이 허락) · 아이폰은 화면 안에서
      return `https://www.youtube.com/embed/${id}?autoplay=1&playsinline=1&rel=0`;
    }
    if (url.includes("youtube.com/watch")) {
      const id = new URL(url).searchParams.get("v");
      return `https://www.youtube.com/embed/${id}?autoplay=1&playsinline=1&rel=0`;
    }
    return url;
  };

  return (
    // 아이폰: 위 X 가 시계 밑에 깔리지 않게 상태바·홈 막대 자리만큼 비운다 (2026-10-01)
    <div className="fixed inset-0 z-[70] flex flex-col bg-background pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h2 className="truncate text-body font-bold text-foreground">{title}</h2>
        <button onClick={onClose} className="rounded-full bg-secondary p-2 active:scale-95">
          <X className="h-5 w-5 text-secondary-foreground" />
        </button>
      </div>

      {/* Video — 인스타 릴스는 세로(9:16) 칸을 가운데에 */}
      <div
        className={reel ? "relative mx-auto w-full max-w-[340px] bg-foreground/5" : "relative w-full bg-foreground/5"}
        style={reel ? { aspectRatio: "9/16", maxHeight: "62vh" } : boxRatio === 16 / 9 ? { aspectRatio: "16/9" } : { aspectRatio: String(boxRatio), maxHeight: "60vh" }}
      >
        {error ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-muted">
            <span className="text-display">📹</span>
            <p className="text-body text-muted-foreground">영상을 불러올 수 없습니다</p>
            <button
              onClick={() => { setError(false); videoRef.current?.load(); }}
              className="flex items-center gap-1.5 rounded-xl bg-secondary px-4 py-2 text-body text-secondary-foreground active:scale-95"
            >
              <RotateCcw className="h-4 w-4" /> 다시 시도
            </button>
          </div>
        ) : isEmbed ? (
          <iframe
            key={src}
            src={getEmbedUrl(src)}
            title={title}
            className="h-full w-full"
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
          />
        ) : (
          <>
            <video
              key={src}
              ref={videoRef}
              src={src}
              poster={poster || undefined}
              className={`h-full w-full object-contain ${mirrored ? "-scale-x-100" : ""} ${current?.rotate180 ? "rotate-180" : ""}`}
              onError={() => setError(true)}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onTimeUpdate={(e) => { if (duration > SEEK_BAR_FROM_SEC) setAt(e.currentTarget.currentTime); }}
              // 버전을 바꾸면 새 영상이 기본 속도로 돌아가므로 고른 속도를 다시 건다
              onLoadedMetadata={(e) => {
                e.currentTarget.playbackRate = speed;
                setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0);
                const at = seekRef.current;
                if (at != null) {
                  seekRef.current = null;
                  const d = e.currentTarget.duration;
                  e.currentTarget.currentTime = Number.isFinite(d) && d > 0 ? Math.min(at, Math.max(0, d - 0.5)) : at;
                }
              }}
              playsInline
            />
            {/* Big play button overlay */}
            {!playing && (
              <button
                onClick={togglePlay}
                className="absolute inset-0 flex items-center justify-center"
              >
                <div className="flex h-20 w-20 items-center justify-center rounded-full bg-primary/90 shadow-lg transition-transform active:scale-90">
                  <Play className="ml-1 h-10 w-10 text-primary-foreground" fill="currentColor" />
                </div>
              </button>
            )}
          </>
        )}
      </div>

      {/* 실사 | 애니메이션 — 같은 동작의 다른 버전 */}
      {versions && (
        <div className="border-b border-border bg-card px-4 py-2.5">
          <VideoVariantTabs labels={versions.map((v) => v.label)} value={versionIdx} onChange={pickVersion} />
        </div>
      )}

      {/* 긴 영상 이동 막대 */}
      {!isEmbed && !error && duration > SEEK_BAR_FROM_SEC && (
        <div className="flex items-center gap-3 bg-card px-4 pt-3 text-label tabular-nums text-muted-foreground">
          <span>{clock(at)}</span>
          <input
            type="range"
            min={0}
            max={Math.floor(duration)}
            step={1}
            value={Math.min(Math.floor(at), Math.floor(duration))}
            onChange={(e) => {
              const to = Number(e.target.value);
              setAt(to);
              if (videoRef.current) videoRef.current.currentTime = to;
            }}
            aria-label="영상 위치"
            aria-valuetext={clock(at)}
            className="h-8 min-w-0 flex-1 accent-primary"
          />
          <span>{clock(duration)}</span>
        </div>
      )}

      {/* Controls (for native video only) */}
      {!isEmbed && !error && (
        <div className="flex items-center justify-center gap-4 border-b border-border bg-card px-4 py-2.5">
          <button onClick={togglePlay} className="rounded-full bg-secondary p-2.5 active:scale-95">
            {playing ? <Pause className="h-5 w-5 text-secondary-foreground" /> : <Play className="h-5 w-5 text-secondary-foreground" />}
          </button>
          <button
            onClick={cycleSpeed}
            className="rounded-full bg-secondary px-3 py-1.5 text-label font-bold text-secondary-foreground active:scale-95"
          >
            {speed}x
          </button>
          {mirrorable && (
            <button
              type="button"
              onClick={() => setMirrored((m) => !m)}
              aria-pressed={mirrored}
              className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-label font-bold active:scale-95 ${
                mirrored ? "bg-foreground text-background" : "bg-secondary text-secondary-foreground"
              }`}
            >
              <FlipHorizontal2 className="h-4 w-4" />
              거울
            </button>
          )}
          <button onClick={goFullscreen} className="rounded-full bg-secondary p-2.5 active:scale-95">
            <Maximize className="h-5 w-5 text-secondary-foreground" />
          </button>
        </div>
      )}

      {/* Key Points + CTA */}
      <div className="flex-1 overflow-y-auto px-4 py-4">
        {/* 2컷 동작 그림 — 영상 바로 아래 · 설명 바로 위 (2026-11-18) */}
        {illust && (
          <img
            src={illust}
            alt={`${title} 동작 그림`}
            loading="lazy"
            onError={() => setIllustFailed(illust)}
            className="mb-4 w-full rounded-2xl border border-border bg-card"
          />
        )}
        {guide && <LearnGuideBox guide={guide} className="mb-4" />}
        {description && <p className="mb-4 whitespace-pre-line text-body leading-relaxed text-foreground">{description}</p>}
        {keyPoints.filter(Boolean).length > 0 && (
          <div className="mb-4">
            <h3 className="mb-2 text-body font-bold text-foreground">💡 핵심 포인트</h3>
            <div className="space-y-2">
              {keyPoints.filter(Boolean).map((point, i) => (
                <div key={i} className="flex items-start gap-2 rounded-xl bg-primary/5 p-3">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-micro font-bold text-primary-foreground">
                    {i + 1}
                  </span>
                  <p className="text-body text-foreground">{point}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {onStartChallenge && (
          <button
            onClick={onStartChallenge}
            disabled={challengeDisabled}
            className="w-full rounded-2xl bg-primary py-4 text-center text-heading font-bold text-primary-foreground shadow-lg transition-all active:scale-[0.98] disabled:opacity-50"
          >
            {challengeLabel}
          </button>
        )}
      </div>
    </div>
  );
};

export default VideoPlayer;

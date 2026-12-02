/**
 * 📷 링 카메라 창 — 전체 메뉴 「링 카메라」 칸(`/missions?ringcam=1`)으로 연다 (2026-12-02 · 문서 64)
 *
 *   대표님 「타이머쪽에 배치말고 따로 메뉴만들어서 볼수있게 해줘」 → 타이머 「🥊 스파링 기록」 맨 위에 있던
 *   RingCameraCard(지금 화면 · 10초 영상 · 유튜브 보관 연결)를 이 창으로 옮겼다. 훈련 탭에는 줄을 그리지 않고
 *   주소만 듣는다(훈련 영상 · 타이머 칸과 같은 방식). 볼 수 있는 사람은 서버가 정한다(ringcam_can_view — 처음엔 대표님).
 *   [경기 영상 보기] = 노트북이 경기마다 잘라 올린 영상 → 「스파링 기록 › 오늘 경기」(`?timer=spar` — 12-02 대표님 승인 ③ ·
 *   전에는 「훈련 영상」 `?sparvid=1` 이었는데 그 창은 내 영상 · 우리 지점 공개 영상이라 오늘 경기 영상이 바로 안 보였다).
 *   12-02 미트 소리(대표님 「소리 일단 켜지게 해줘」): 링 카메라는 소리도 녹음 · 코치님 소리 동의 줄(MittSoundRow coach).
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import { Camera, ChevronRight, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import RingCameraCard from "./RingCameraCard";
import MittSoundRow from "./MittSoundRow";

const RingCameraWindow = ({ onClose, onMatches }: { onClose: () => void; onMatches: () => void }) => {
  useModalDismiss(true, onClose, { back: true });
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="링 카메라" className="fixed inset-0 z-[118] flex flex-col bg-background">
      <div className="flex items-center gap-2 px-4 pb-2 pt-[calc(env(safe-area-inset-top)+12px)]">
        <Camera className="h-5 w-5 shrink-0 text-primary" aria-hidden />
        <p className="min-w-0 flex-1 text-heading text-foreground">링 카메라</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="닫기"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary text-foreground active:scale-95"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-[calc(env(safe-area-inset-bottom)+24px)]">
        <RingCameraCard />
        <button
          type="button"
          onClick={onMatches}
          className="flex h-14 w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 text-left active:scale-[0.99]"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-body font-bold text-foreground">경기 영상 보기</span>
            <span className="block truncate text-micro text-muted-foreground">스파링 기록 › 오늘 경기 · 끝나면 노트북이 잘라서 올려요</span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>
        {/* 2026-12-02 대표님 「소리 일단 켜지게 해줘 cctv도 소리까지 모두 녹음되고있으니까 괜찮아」 — 링 카메라 소리 녹음을 켬 */}
        <MittSoundRow who="coach" />
        <p className="px-1 text-micro leading-relaxed text-muted-foreground">
          링 카메라는 소리도 녹음해요(원본은 노트북에서 7일 안에 지워요). 회원 영상에 소리가 들어가는 건 미트 영상뿐이에요 · 회원님과 잡아 주는
          코치님이 모두 소리 동의를 켰을 때만요. 스파링 영상 · 10초 영상은 소리 없이 와요.
        </p>
      </div>
    </div>,
    document.body,
  );
};

export default function RingCameraEntry() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const want = params.get("ringcam");
  const [open, setOpen] = useState(false);

  // 전체 메뉴에서 들어오면 연다 — 연 뒤 주소에서 지운다(새로고침 · 뒤로가기로 다시 열리지 않게)
  useEffect(() => {
    if (!want || !user) return;
    setOpen(true);
    const next = new URLSearchParams(params);
    next.delete("ringcam");
    setParams(next, { replace: true });
  }, [want, user, params, setParams]);

  if (!user || !open) return null;
  return (
    <RingCameraWindow
      onClose={() => setOpen(false)}
      onMatches={() => {
        setOpen(false);
        const next = new URLSearchParams(params);
        next.set("timer", "spar");
        setParams(next, { replace: true });
      }}
    />
  );
}

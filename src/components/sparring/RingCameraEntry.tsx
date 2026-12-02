/**
 * 📷 링 카메라 창 — 전체 메뉴 「링 카메라」 칸(`/missions?ringcam=1`)으로 연다 (2026-12-02 · 문서 64)
 *
 *   대표님 「타이머쪽에 배치말고 따로 메뉴만들어서 볼수있게 해줘」 → 타이머 「🥊 스파링 기록」 맨 위에 있던
 *   RingCameraCard(지금 화면 · 10초 영상 · 유튜브 보관 연결)를 이 창으로 옮겼다. 훈련 탭에는 줄을 그리지 않고
 *   주소만 듣는다(훈련 영상 · 타이머 칸과 같은 방식). 볼 수 있는 사람은 서버가 정한다(ringcam_can_view — 처음엔 대표님).
 *   [경기 영상 보기] = 노트북이 경기마다 잘라 올린 영상 → 「훈련 영상」(`?sparvid=1`, 코치 확인 칸).
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import { Camera, ChevronRight, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import RingCameraCard from "./RingCameraCard";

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
            <span className="block truncate text-micro text-muted-foreground">경기가 끝나면 노트북이 잘라서 올린 영상 · 훈련 영상</span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>
        {/* 2026-12-02 대표님 「안전한 방법으로 진행하자」 — 고정 카메라는 녹음하지 않는다(개인정보보호법 25조 5항) */}
        <p className="px-1 text-micro text-muted-foreground">
          링 카메라는 소리를 녹음하지 않아요. 미트 소리까지 들으려면 회원님이 휴대폰으로 찍어 「훈련 영상 › + 올리기」로 올린 영상을 보세요.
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
        next.set("sparvid", "1");
        setParams(next, { replace: true });
      }}
    />
  );
}

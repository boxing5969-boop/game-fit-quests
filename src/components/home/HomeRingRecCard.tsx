/**
 * 홈 「🎥 링 영상」 — 우리 지점에 링 카메라가 있는 회원 · 코치님에게만 (2026-12-03 밤 · 문서 64)
 *   대표님 「회원님들이 영상 촬영 홈화면에도 있고 전체 화면에도 있고 직관적이고 심플하게 촬영 버튼 누르고 촬영하고
 *   촬영끝누르면 언제 확인할수있는지 안내해줘」.
 *   누르면 훈련 탭 「링 영상 찍기 · 받기」 창이 그 칸으로 바로 열린다(/missions?selfrec=live · after → SparringVideoEntry).
 *   링 카메라가 없는 지점 · 보호자 계정 · 서버 함수가 없을 때는 아무것도 그리지 않는다.
 */
import { useNavigate } from "react-router-dom";
import { Video } from "lucide-react";

import { useAuth } from "@/contexts/AuthContext";
import { useRingRecOn } from "@/services/ringcamOn";

const HomeRingRecCard = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const on = useRingRecOn(!!user);
  if (!on) return null;
  return (
    <section className="rounded-2xl border border-border bg-card p-3 shadow-elev-1" aria-label="링 영상">
      <p className="mb-2 flex items-center gap-1.5 px-1 text-label font-bold text-foreground">
        <Video className="h-4 w-4 shrink-0 text-primary" aria-hidden />
        링 영상
        <span className="min-w-0 truncate font-normal text-muted-foreground">· 찍고 3~7분 뒤 「내 영상」에서 봐요</span>
      </p>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => navigate("/missions?selfrec=live")}
          className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-primary text-body font-bold text-primary-foreground transition-transform active:scale-[0.99]"
        >
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-red-500 ring-2 ring-primary-foreground/70" aria-hidden />
          지금 찍기
        </button>
        <button
          type="button"
          onClick={() => navigate("/missions?selfrec=after")}
          className="flex h-12 items-center justify-center rounded-2xl border border-primary/40 bg-card text-body font-bold text-foreground transition-transform active:scale-[0.99]"
        >
          끝나고 받기
        </button>
      </div>
    </section>
  );
};

export default HomeRingRecCard;

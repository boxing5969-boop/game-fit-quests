/**
 * 🧭 성향 검사 — 전체 메뉴 「성향 검사」 칸 (2026-12-24 대표님 「성향검사 메뉴를 따로 만들어서 전체메뉴에 보이게 해줘」)
 *   내 운동 기록 맨 아래쪽에 있던 두 카드(나의 153 성향 · 마음 지도)를 한 화면에서 바로 연다.
 *   카드 · 문항 · 저장은 그대로 같이 쓴다 — 내 운동 기록 카드와 TV 2번 QR(/mypage/attendance?style=1)도 그대로.
 */
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import MemberStyleCard from "@/components/attendance/MemberStyleCard";
import MindPlusEntry from "@/components/mind/MindPlusEntry";
import { useMemberStyleMe } from "@/services/memberStyleService";

const MyStylePage = () => {
  const navigate = useNavigate();
  const { data, isLoading, isError, refetch } = useMemberStyleMe();
  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate("/home", { replace: true });
  };
  return (
    <div className="mx-auto min-h-screen max-w-lg bg-background px-4 pb-24 pt-4 text-foreground">
      <div className="mb-3 flex items-center gap-2">
        <button type="button" onClick={goBack} className="rounded-lg p-1.5 active:scale-95" aria-label="뒤로">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="text-heading font-black">성향 검사</h1>
      </div>
      {isLoading ? (
        <div className="h-[220px] animate-pulse rounded-2xl bg-muted" aria-hidden />
      ) : isError ? (
        <div className="rounded-2xl bg-card px-4 py-8 text-center shadow-elev-1">
          <p className="text-body font-bold text-foreground">검사를 불러오지 못했어요</p>
          <button type="button" onClick={() => void refetch()} className="mt-4 h-12 rounded-xl border border-border px-6 text-body font-bold text-foreground">
            다시 불러오기
          </button>
        </div>
      ) : !data?.available || !data.on ? (
        <div className="rounded-2xl bg-card px-4 py-8 text-center shadow-elev-1">
          <p className="text-body font-bold text-foreground">승인된 회원님만 검사할 수 있어요</p>
          <p className="mt-1 text-label text-muted-foreground">가입 승인이 끝나면 이 화면에서 바로 시작할 수 있어요</p>
        </div>
      ) : (
        <div className="space-y-3">
          <MemberStyleCard />
          <MindPlusEntry who="member" />
        </div>
      )}
    </div>
  );
};

export default MyStylePage;

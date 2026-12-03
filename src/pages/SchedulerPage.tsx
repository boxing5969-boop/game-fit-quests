/**
 * 📅 마이복서153 스케줄러 — 전체 메뉴 「스케줄러」 칸 (2026-12-03 대표님 「마이복서153 스케줄러 기능 홈화면에서 빼주고 전체메뉴에 넣어줘」)
 *   예전 홈 첫 화면 '운동 달력' 카드(HomeWorkoutCalendar — 출석 도장 · 오늘의 체크 · 나만의 체크 · 운동 약속 · 153 일정 · 주간 돌아보기)를
 *   그대로 이 화면으로 옮겼다. 알림 링크 '/home?cal=날짜' 는 홈이 이 화면(/scheduler?cal=날짜)으로 넘겨 준다(HomePage).
 */
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useAttendanceHistory } from "@/hooks/useAttendanceHistory";
import HomeWorkoutCalendar from "@/components/home/HomeWorkoutCalendar";

const SchedulerPage = () => {
  const navigate = useNavigate();
  const { data, isLoading } = useAttendanceHistory(null);
  return (
    <div className="mx-auto min-h-screen max-w-lg bg-background px-4 pb-24 pt-4 text-foreground">
      <div className="mb-3 flex items-center gap-2">
        <button onClick={() => navigate(-1)} className="rounded-lg p-1.5 active:scale-95" aria-label="뒤로">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="text-heading font-black">스케줄러</h1>
      </div>
      {isLoading ? (
        <div className="h-[220px] animate-pulse rounded-2xl bg-muted" aria-hidden />
      ) : !data || data.total === 0 ? (
        <div className="rounded-2xl bg-card px-4 py-8 text-center shadow-elev-1">
          <p className="text-body font-bold text-foreground">첫 운동을 하면 달력이 열려요</p>
          <p className="mt-1 text-label text-muted-foreground">체육관에 출석한 날에 도장이 찍히고, 운동 약속 · 나만의 체크를 여기서 관리해요</p>
        </div>
      ) : (
        <HomeWorkoutCalendar />
      )}
    </div>
  );
};

export default SchedulerPage;

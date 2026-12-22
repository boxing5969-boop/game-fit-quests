/** TV 「오늘의 1분 성장」 글 — 홈 카드 · 2번 화면 오른쪽 칸(LiveBoardSideSlot)과 같은 캐시 · 번들 글이라 서버를 부르지 않는다 (2026-12-22) */
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { loadGrowthLessons, monthsFor, todayLesson } from "@/data/growthLessons";
import { kstToday } from "@/lib/attendanceCheer";
import { growthTvOn, tvGrowthOf } from "@/lib/growthStage2";

export const useTvGrowth = (branchName?: string) => {
  // 날짜가 바뀌면 오늘 글로 (1분마다 시계만 본다)
  const [today, setToday] = useState(() => kstToday(Date.now()));
  useEffect(() => {
    const t = window.setInterval(() => setToday(kstToday(Date.now())), 60_000);
    return () => window.clearInterval(t);
  }, []);
  const on = growthTvOn(branchName);
  const { data: lessons } = useQuery({
    queryKey: ["153growth", "lessons", monthsFor(today).join(",")],
    queryFn: () => loadGrowthLessons(today),
    enabled: on,
    staleTime: Infinity,
    placeholderData: (prev) => prev,
  });
  return on && lessons ? tvGrowthOf(todayLesson(today, lessons), today) : null;
};

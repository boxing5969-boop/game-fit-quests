/**
 * 키보드가 화면을 덮을 때 보이는 영역 — 화면을 그 영역에 붙여 입력창 · 머리글이 함께 보이게.
 *   처음엔 지점 회의실(OfficeRoomPage) 안에 있던 것을 메시지 대화방(MessageThreadPage)도 쓰려고 옮김
 *   (2026-12-05 봄 회원님 오류 신고 「톡방에서 글쓸 때 칸 한 번 더 누르면 한 번 더 올라가는 오류」 · Android 10 삼성 인터넷).
 *   쓰는 법: kb 가 있으면 화면을 fixed · top = kb.top · height = kb.h (+ 위 여백 safe-area), 없으면 평소 100dvh.
 */
import { useEffect, useState } from "react";

/**
 * 키보드가 화면을 덮고 있으면 보이는 영역 { 높이, 위치 } — 아니면 null.
 *   아이폰(사파리 · 앱) · 안드로이드 크롬은 키보드가 페이지 높이를 줄이지 않고 덮는다 → 보이는 높이에 맞춰 화면을 줄인다.
 */
export const useKeyboardViewport = () => {
  const [vv, setVv] = useState<{ h: number; top: number } | null>(null);
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const full = Math.max(window.innerHeight, document.documentElement.clientHeight);
        const open = full - v.height > 120 && Math.abs(v.scale - 1) < 0.01;
        const h = Math.round(v.height);
        const top = Math.round(v.offsetTop);
        setVv((prev) => (!open ? null : prev && prev.h === h && prev.top === top ? prev : { h, top }));
      });
    };
    update();
    v.addEventListener("resize", update);
    v.addEventListener("scroll", update);
    return () => {
      cancelAnimationFrame(raf);
      v.removeEventListener("resize", update);
      v.removeEventListener("scroll", update);
    };
  }, []);
  return vv;
};

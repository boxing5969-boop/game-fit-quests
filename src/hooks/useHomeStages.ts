/**
 * 홈 나눠 그리기 (2026-12-23 대표님 「진행하자」 · 문서 96 4단계)
 *
 *   회원 폰에서 앱이 뜬 뒤 홈이 그려지기까지 0.4~1.3초 — 칸 30여 개를 한 번에 그려서다. 세 번에 나눈다.
 *   ① 첫 화면(공지 · 내 카드 · 오늘의 목표 …)은 바로  ② `below` 바로 아래 칸은 첫 화면이 보인 다음
 *   ③ `far` 더 아래 칸(내 운동 · 순위 · 안내 카드 …)은 회원이 그 근처로 내려올 때 — 안 내려오면 그 칸의 요청도 안 나간다.
 *
 *   · **뒤로 가기**로 왔고 이 창에서 한 번 다 그렸으면 처음부터 다 그린다 — 보던 자리가 그대로.
 *     아래 메뉴 「홈」 · 단추로 오면 어차피 맨 위부터라(NewScreenScrollTop) 다시 나눠 그린다 — 누른 뒤 바뀌기까지가 절반 (2026-12-30)
 *   · 주소에 ?growth= 같은 것이 붙어 오면(알림 링크) 바로 다 그린다 — 그 칸이 스스로 열려야 한다.
 *   · IntersectionObserver 가 없는 기기는 기다리지 않고 다 그린다.
 */
import { startTransition, useCallback, useEffect, useState } from "react";

/** 화면 아래로 이만큼 남았을 때 미리 그린다(px) — 내려왔을 때 빈 칸을 보지 않게 */
export const NEAR_PX = 900;
/** 바로 아래 칸이 제 키를 갖출 때까지 기다렸다가 재기 시작한다. 그 전에 손을 대면 바로 */
export const WATCH_AFTER_MS = 1500;

let belowSeen = false;
let farSeen = false;

/** 시험용 */
export const resetHomeStages = () => {
  belowSeen = false;
  farSeen = false;
};

/** @param all 한 번에 다 그리기 · @param back 보던 자리로 돌아온 것(뒤로 가기) */
export function useHomeStages(all: boolean, back = true) {
  const [below, setBelow] = useState(all || (back && belowSeen));
  const [far, setFar] = useState(all || (back && farSeen));
  const [mark, setMark] = useState<HTMLElement | null>(null);
  /** 「더 아래 칸」 자리에 두는 표시 */
  const farRef = useCallback((el: HTMLElement | null) => setMark(el), []);

  useEffect(() => {
    if (!all) return;
    setBelow(true);
    setFar(true);
  }, [all]);

  useEffect(() => {
    if (below) {
      belowSeen = true;
      return;
    }
    // 첫 화면이 실제로 보인 다음(두 번째 프레임). 화면이 가려져 프레임이 안 돌면 300ms 뒤
    let raf = 0;
    const go = () => startTransition(() => setBelow(true));
    raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(go);
    });
    const t = window.setTimeout(go, 300);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [below]);

  useEffect(() => {
    if (far) {
      farSeen = true;
      return;
    }
    if (!mark) return;
    const go = () => startTransition(() => setFar(true));
    if (typeof IntersectionObserver === "undefined") {
      go();
      return;
    }
    let io: IntersectionObserver | null = null;
    const watch = () => {
      if (io) return;
      io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && go(), { rootMargin: `0px 0px ${NEAR_PX}px 0px` });
      io.observe(mark);
    };
    const t = window.setTimeout(watch, WATCH_AFTER_MS);
    window.addEventListener("scroll", watch, { passive: true, once: true });
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("scroll", watch);
      io?.disconnect();
    };
  }, [far, mark]);

  return { below, far: below && far, farRef };
}

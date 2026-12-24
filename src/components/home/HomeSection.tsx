/**
 * 홈 묶음 — 제목 하나 + 관련 카드들 (2026-12-24 대표님 「홈이 너무 복잡해서 나도 뭐가 어디어 있는지 모르겠어」 · 문서 98)
 *   홈 카드 대부분은 보여 줄 것이 없으면 스스로 아무것도 그리지 않는다 → 안에 그려진 카드가 하나도 없으면 제목도 숨긴다.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

const HomeSection = ({ title, children }: { title: string; children: ReactNode }) => {
  const box = useRef<HTMLDivElement>(null);
  const [empty, setEmpty] = useState(true);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const look = () => setEmpty(el.childElementCount === 0);
    look();
    if (typeof MutationObserver === "undefined") return;
    const mo = new MutationObserver(look);
    mo.observe(el, { childList: true });
    return () => mo.disconnect();
  }, []);
  return (
    <section aria-label={title} hidden={empty} className={empty ? undefined : "space-y-2.5 pt-2"}>
      <h2 className="px-1 text-heading text-foreground">{title}</h2>
      <div ref={box} className="space-y-2.5">
        {children}
      </div>
    </section>
  );
};

export default HomeSection;

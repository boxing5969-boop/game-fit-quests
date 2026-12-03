// 회원관리(관리자 홈) 「바로가기」 칸 (2026-12-03 대표님 「회원관리 너무 복잡해 … 심플하게 정리해줘」)
// 카드마다 붙어 있던 설명 줄을 빼고 그림 + 이름 한 단어만. 할 일 숫자는 위 「할 일」 카드에 한 번만 보인다.
import type { ReactNode } from "react";
import { icon3dSrc } from "@/lib/emoji3d/map";

export const QuickTile = ({ icon, label, onClick }: { icon: string; label: string; onClick: () => void }) => (
  <button
    type="button"
    onClick={onClick}
    className="flex min-h-[84px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-card px-1 py-3 text-center transition-all active:scale-95"
  >
    <img src={icon3dSrc(icon)} alt="" className="h-8 w-8 object-contain" loading="lazy" />
    <span className="text-label font-bold leading-tight text-foreground">{label}</span>
  </button>
);

export const QuickTileGrid = ({ children }: { children: ReactNode }) => (
  <section aria-label="바로가기" className="mt-6">
    <p className="mb-2 px-1 text-label font-bold text-muted-foreground">바로가기</p>
    <div className="grid grid-cols-4 gap-2">{children}</div>
  </section>
);

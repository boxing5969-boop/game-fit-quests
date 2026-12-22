/**
 * 라이브보드 TV 2번 머리 왼쪽 — 두 탭 표시 「마이복서153」 · 「체육관 공지사항」 (2026-11-26 대표님 「체육관 공지사항 탭하나 만들자」)
 *   지금 탭 = 민트 알약 + 지금 장면 · 공지 이름 칩 / 다른 탭 = 회색 글자. 누르는 곳은 없다(TV) — 1분마다 저절로 바뀐다(lib/gymNotices.ts).
 *   2026-12-22 업그레이드: 지금 탭 알약 앞에 그림(공지 = 확성기 · 마이복서153 = 휴대폰) — 멀리서 글을 읽기 전에 무슨 칸인지 보이게.
 *   글자 28px 이상.
 */
import { Megaphone, Smartphone } from "lucide-react";

export type Tv2TabId = "value" | "notice";

const TABS: readonly { id: Tv2TabId; label: string; Icon: typeof Megaphone }[] = [
  { id: "value", label: "마이복서153", Icon: Smartphone },
  { id: "notice", label: "체육관 공지사항", Icon: Megaphone },
];

const Tv2TabPills = ({ active, tag }: { active: Tv2TabId; tag: string }) => (
  <div className="flex shrink-0 items-center gap-4" role="tablist" aria-label="TV 2번 탭">
    {TABS.map((t) =>
      t.id === active ? (
        <span key={t.id} role="tab" aria-selected="true" className="flex items-center gap-3">
          <span className="inline-flex items-center gap-2 rounded-full bg-primary py-1 pl-3 pr-4 text-[28px] font-black leading-none text-gray-950">
            <t.Icon className="h-7 w-7 shrink-0" strokeWidth={2.5} aria-hidden />
            {t.label}
          </span>
          <span className="rounded-full bg-white/10 px-4 py-1 text-[28px] font-black leading-none text-white">{tag}</span>
        </span>
      ) : (
        <span key={t.id} role="tab" aria-selected="false" className="text-[28px] font-bold leading-none text-gray-500">
          {t.label}
        </span>
      ),
    )}
  </div>
);

export default Tv2TabPills;

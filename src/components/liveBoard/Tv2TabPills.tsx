/**
 * 라이브보드 TV 2번 맨 위 막대 가운데 — 두 탭 표시 「체육관 공지사항」 · 「마이복서153」 (2026-11-26 대표님 「체육관 공지사항 탭하나 만들자」)
 *   지금 탭 = 흰 알약 + 3D 아이콘 + 「1 / 5」 · 다른 탭 = 흐린 글자. 누르는 곳은 없다(TV) — 시계로 저절로 바뀐다(lib/gymNotices.ts).
 *   2026-12-22 「전체적인 디자인을 다시 해줘 대기업처럼」 → 탭이 카드 머리에서 TV 맨 위 막대로 올라갔다.
 *   지금 무엇을 보여 주는지는 포스터(GymNoticeBoard · AppValueReel)가 알린다(usePublishTv2Now) — 맨 위 막대는 받은 대로 그린다.
 *   공지가 없는 지점은 「마이복서153」 하나만 · 런칭 이벤트 보드(다시 열리면)일 때는 탭이 없다. 글자 28px 이상.
 */
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import { icon3dSrc } from "@/lib/emoji3d/map";
import { cn } from "@/lib/utils";

export type Tv2TabId = "value" | "notice" | "tech";

/** 지금 포스터 — 어느 탭의 몇 번째 / 모두 몇 장 · tabbed = 두 탭이 번갈아 도는 지점(공지가 있는 지점) */
export interface Tv2Now {
  tab: Tv2TabId;
  index: number;
  total: number;
  tabbed: boolean;
}

/** 「실전 기술」 영상 탭을 켠 지점인가(Tv2Screen 이 준다 · 2026-12-25) */
export const Tv2TechCtx = createContext(false);

const SetCtx = createContext<((now: Tv2Now | null) => void) | null>(null);
const NowCtx = createContext<Tv2Now | null>(null);

const same = (a: Tv2Now | null, b: Tv2Now | null) =>
  a === b || (!!a && !!b && a.tab === b.tab && a.index === b.index && a.total === b.total && a.tabbed === b.tabbed);

/** TV 2번 화면이 감싼다 — 포스터가 알린 「지금」을 맨 위 막대가 읽는다 */
export const Tv2NowProvider = ({ children }: { children: ReactNode }) => {
  const [now, setNow] = useState<Tv2Now | null>(null);
  const set = useCallback((n: Tv2Now | null) => setNow((prev) => (same(prev, n) ? prev : n)), []);
  return (
    <SetCtx.Provider value={set}>
      <NowCtx.Provider value={now}>{children}</NowCtx.Provider>
    </SetCtx.Provider>
  );
};

/** 포스터가 「지금 이것」을 알린다(감싼 화면이 없으면 아무것도 하지 않는다) — null = 탭 없음(런칭 이벤트 보드) */
export const usePublishTv2Now = (now: Tv2Now | null) => {
  const set = useContext(SetCtx);
  const key = now ? `${now.tab}:${now.index}:${now.total}:${now.tabbed ? 1 : 0}` : "";
  useEffect(() => {
    set?.(now);
    // 같은 값이면 다시 알리지 않는다(key)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [set, key]);
};

const TABS: readonly { id: Tv2TabId; label: string; icon: string }[] = [
  { id: "notice", label: "체육관 공지사항", icon: "megaphone" },
  { id: "value", label: "마이복서153", icon: "phone" },
  { id: "tech", label: "실전 기술", icon: "hero_gloves" },
];

/** 맨 위 막대 가운데 탭 — 감싼 화면(Tv2NowProvider) 안에서만 그린다 */
export const Tv2TopTabs = () => {
  const now = useContext(NowCtx);
  const tech = useContext(Tv2TechCtx);
  if (!now) return null;
  const tabs = now.tabbed ? TABS.filter((t) => t.id !== "tech" || tech) : TABS.filter((t) => t.id === "value");
  return (
    <div
      role="tablist"
      aria-label="TV 2번 탭"
      className="flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.04] p-[7px]"
    >
      {tabs.map((t) => {
        const on = t.id === now.tab;
        return (
          <span
            key={t.id}
            role="tab"
            aria-selected={on}
            className={cn(
              "flex items-center gap-2.5 whitespace-nowrap rounded-full py-[11px] text-[28px] font-extrabold leading-none",
              tech ? "px-[18px]" : "px-[26px]",
              on ? "bg-[#F4F7F8] text-[#0B0F12]" : "text-[#66727A]",
            )}
          >
            <img
              src={icon3dSrc(t.icon)}
              alt=""
              aria-hidden
              draggable={false}
              className={cn("-my-2 h-[38px] w-[38px] shrink-0", !on && "opacity-50")}
            />
            {t.label}
            {on && now.total > 1 && (
              <span className="ml-1 font-bold tabular-nums text-[#6F7C84]">
                {now.index + 1} / {now.total}
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
};

/** 런칭 이벤트 보드(다시 열리면)가 그려질 때 — 맨 위 막대 탭을 비운다(그리는 것은 없다) */
export const EventModeTabs = () => {
  usePublishTv2Now(null);
  return null;
};

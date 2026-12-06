/**
 * 🌱 성장하는 캐릭터 — 스튜디오 맨 위 캐릭터 장식 · 성장 단계 · 그날 한마디 (2026-12-06 캐릭터 1단계 · lib/characterGrowth)
 *   GrowthBadges  — 캐릭터 그림 위 장식: 바닥 링(글러브부터) · 스트랩 띠(스트랩부터) · 오라 빛(오라) · 단계 배지 · 불꽃
 *   GrowthSummary — 4단계 줄 · 다음 단계 안내 · 그날 한마디
 *   GrowthStagesCard — 「성장」 탭 맨 위: 이번 리그 4단계 설명
 *   가벼운 CSS 만 쓴다(움직임은 불꽃 하나).
 */
import { useMemo } from "react";

import {
  GROWTH_COLOR,
  GROWTH_STAGES,
  asGrowthLeague,
  growthLine,
  growthStage,
  kstDateKey,
  nextStageText,
  streakFlame,
} from "@/lib/characterGrowth";
import { RANK_LABELS } from "@/lib/rankLabels";
import { cn } from "@/lib/utils";

interface GrowthProps {
  league: string;
  /** 리그 안 레벨 1~10 */
  level: number;
  weekStreak?: number | null;
}

/** 뒤쪽 장식 — 바닥 링(글러브부터 · 스트랩부터 빛) · 오라 빛(오라). 캐릭터 그림보다 먼저(뒤에) 그린다 — 칭호 글자가 위에 오게.
 *  부모가 relative 여야 한다 */
export const GrowthGlow = ({ league, level }: { league: string; level: number }) => {
  const st = growthStage(level);
  if (st.no === 1) return null;
  const c = GROWTH_COLOR[asGrowthLeague(league)];
  return (
    <>
      {st.no === 4 && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-3 rounded-full"
          style={{ background: `radial-gradient(circle, ${c.glow} 0%, transparent 70%)` }}
        />
      )}
      <span
        aria-hidden
        className="pointer-events-none absolute bottom-4 left-1/2 h-5 w-32 -translate-x-1/2 rounded-[50%] border-2"
        style={{ borderColor: c.ring, boxShadow: st.no >= 3 ? `0 0 16px ${c.glow}` : undefined, opacity: st.no >= 3 ? 0.9 : 0.6 }}
      />
    </>
  );
};

/** 앞쪽 장식 — 단계 배지(왼쪽 아래) · 스트랩 띠(왼쪽 위 · 스트랩부터) · 불꽃(오른쪽 위). 캐릭터 그림 다음에 둔다. 부모가 relative 여야 한다 */
export const GrowthBadges = ({ league, level, weekStreak }: GrowthProps) => {
  const st = growthStage(level);
  const c = GROWTH_COLOR[asGrowthLeague(league)];
  const flame = streakFlame(weekStreak);
  return (
    <>
      {st.no >= 3 && (
        <span
          className="absolute left-0 top-1 z-[3] rounded-full px-2 py-0.5 text-micro font-black text-white shadow"
          style={{ background: c.ring }}
        >
          {RANK_LABELS[asGrowthLeague(league)]} 스트랩
        </span>
      )}
      <span
        className="absolute bottom-3 left-0 z-[3] flex h-9 w-9 items-center justify-center rounded-full border-2 bg-card text-body shadow"
        style={{ borderColor: c.ring }}
        title={`성장 ${st.no}단계 · ${st.name}`}
        aria-label={`성장 ${st.no}단계 ${st.name}`}
      >
        {st.icon}
      </span>
      {flame.on && (
        <span
          className={cn(
            "absolute right-0 top-1 z-[3] inline-flex items-center gap-0.5 rounded-full bg-orange-500 px-2 py-0.5 font-black text-white shadow",
            flame.big ? "text-label" : "text-micro",
          )}
          aria-label={`${flame.text} 트레이닝`}
        >
          <span className={flame.big ? "animate-pulse" : undefined} aria-hidden>
            🔥
          </span>
          {flame.text}
        </span>
      )}
    </>
  );
};

/** 4단계 줄 + 다음 단계 + 그날 한마디 */
export const GrowthSummary = ({ league, level, weekStreak, seed }: GrowthProps & { seed: string }) => {
  const st = growthStage(level);
  const c = GROWTH_COLOR[asGrowthLeague(league)];
  const line = useMemo(
    () => growthLine({ levelInLeague: level, weekStreak, dateKey: kstDateKey(), seed }),
    [level, weekStreak, seed],
  );
  return (
    <div className="mt-3 w-full max-w-xs space-y-2">
      <ol className="flex items-center justify-center gap-1" aria-label={`성장 ${st.no}단계 · ${st.name}`}>
        {GROWTH_STAGES.map((s) => {
          const reached = s.no <= st.no;
          const current = s.no === st.no;
          return (
            <li
              key={s.key}
              className={cn(
                "flex items-center gap-0.5 rounded-full px-2 py-0.5 text-micro font-bold",
                current ? "font-black" : reached ? "" : "text-muted-foreground",
              )}
              style={reached ? { background: c.soft, color: c.text, boxShadow: current ? `inset 0 0 0 1.5px ${c.ring}` : undefined } : undefined}
            >
              <span aria-hidden className={reached ? undefined : "grayscale opacity-50"}>
                {s.icon}
              </span>
              {s.name}
            </li>
          );
        })}
      </ol>
      <p className="text-center text-micro font-medium text-muted-foreground">{nextStageText(league, level)}</p>
      <p className="relative rounded-2xl border border-border bg-card px-3 py-2 text-center text-label font-bold leading-snug text-foreground shadow-elev-1">
        <span className="absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-l border-t border-border bg-card" aria-hidden />
        {line}
      </p>
    </div>
  );
};

/** 「성장」 탭 맨 위 — 이번 리그 4단계 */
export const GrowthStagesCard = ({ league, level }: { league: string; level: number }) => {
  const st = growthStage(level);
  const lg = asGrowthLeague(league);
  const c = GROWTH_COLOR[lg];
  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-elev-1" aria-label="성장 단계">
      <p className="text-label font-bold text-muted-foreground">{RANK_LABELS[lg]} 리그 성장 단계</p>
      <p className="mt-0.5 text-body font-black text-foreground">
        지금 {st.no}단계 · {st.name}
      </p>
      <ul className="mt-3 space-y-2">
        {GROWTH_STAGES.map((s) => {
          const reached = s.no <= st.no;
          return (
            <li
              key={s.key}
              className={cn("flex items-center gap-3 rounded-xl px-3 py-2", reached ? "" : "bg-muted/40")}
              style={reached ? { background: c.soft } : undefined}
            >
              <span className={cn("text-heading", reached ? undefined : "grayscale opacity-50")} aria-hidden>
                {s.icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-label font-black" style={reached ? { color: c.text } : undefined}>
                  {s.name} · 레벨 {s.from === s.to ? s.from : `${s.from}~${s.to}`}
                </span>
                <span className="block text-micro text-muted-foreground">{s.desc}</span>
              </span>
              {s.no === st.no && (
                <span className="shrink-0 rounded-full px-2 py-0.5 text-micro font-black text-white" style={{ background: c.ring }}>
                  지금
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-micro text-muted-foreground">{nextStageText(league, level)}</p>
    </section>
  );
};

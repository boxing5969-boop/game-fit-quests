/**
 * 🥊 대표선수단 「기술」 탭 (2차 1단계 · 2026-12-10 16:36 대표님 「1단계진행하자」 · 문서 86)
 *   153 시합 기술 7가지(누르면 통하는 까닭 · 토요일 연습 · 해냈다고 보는 기준) → 코치님 기술(대표님이 켠 것) →
 *   먼저 다녀온 사람들(우승자 인터뷰 — 실제로 만난 사람의 말만 2단계에 올린다, 지금은 예고 한 줄).
 */
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  COACH_TECH_COPY,
  TEAM153_INTERVIEW_SOON,
  TEAM153_TECHNIQUES,
  TEAM153_TECH_LEAD,
  TEAM153_TECH_NOTE,
  type MatchTechnique,
} from "@/data/team153Growth";
import { liveTechs, type Team153Tech } from "@/lib/team153Growth";
import type { Team153DemoKind } from "@/lib/team153";
import { useTeam153Techs } from "@/services/team153Service";

const Line = ({ label, text }: { label: string; text: string }) => (
  <div>
    <p className="text-micro font-black text-muted-foreground">{label}</p>
    <p className="mt-0.5 text-label leading-relaxed text-foreground/85">{text}</p>
  </div>
);

const MatchTechCard = ({ n, t, open, onToggle }: { n: number; t: MatchTechnique; open: boolean; onToggle: () => void }) => (
  <li className="overflow-hidden rounded-card border border-border bg-card shadow-elev-1">
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="flex w-full items-center gap-2.5 px-3.5 py-3 text-left active:bg-muted/40"
    >
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-foreground text-micro font-black text-background">{n}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-label font-black text-foreground">{t.name}</span>
        <span className="block text-micro text-muted-foreground">{t.short}</span>
      </span>
      <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
    </button>
    {open && (
      <div className="space-y-2.5 border-t border-border px-3.5 py-3">
        <Line label="생체에서 통하는 까닭" text={t.why} />
        <Line label="토요일 연습" text={t.drill} />
        <Line label="해냈다고 보는 기준" text={t.check} />
      </div>
    )}
  </li>
);

const CoachTechCard = ({ t }: { t: Team153Tech }) => (
  <li className="space-y-2.5 rounded-card border border-border bg-card p-3.5 shadow-elev-1">
    <div className="flex items-center gap-2.5">
      {t.authorAvatar ? (
        <img src={t.authorAvatar} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" loading="lazy" />
      ) : (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-label font-black text-emerald-700" aria-hidden>
          {t.authorName.slice(0, 1)}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-label font-black text-foreground">{t.title}</span>
        <span className="block truncate text-micro text-muted-foreground">{t.authorName} 코치님 기술</span>
      </span>
    </div>
    <Line label="생체에서 통하는 까닭" text={t.why} />
    <Line label="연습 방법" text={t.drill} />
    {t.check && <Line label="해냈다고 보는 기준" text={t.check} />}
  </li>
);

const Team153Skills = ({ demo }: { demo: Team153DemoKind | null }) => {
  const techs = useTeam153Techs(true, demo);
  const [open, setOpen] = useState<string | null>(TEAM153_TECHNIQUES[0]?.id ?? null);
  const coach = techs.data ? liveTechs(techs.data) : [];

  return (
    <div className="space-y-3">
      <div className="px-1">
        <p className="text-body font-black text-foreground">153 시합 기술 7가지</p>
        <p className="text-micro text-muted-foreground">{TEAM153_TECH_LEAD}</p>
      </div>
      <ol className="space-y-2">
        {TEAM153_TECHNIQUES.map((t, i) => (
          <MatchTechCard key={t.id} n={i + 1} t={t} open={open === t.id} onToggle={() => setOpen(open === t.id ? null : t.id)} />
        ))}
      </ol>
      <p className="rounded-xl bg-muted/60 px-3 py-2 text-micro text-muted-foreground">{TEAM153_TECH_NOTE}</p>

      <section aria-label={COACH_TECH_COPY.title} className="space-y-2 pt-1">
        <div className="px-1">
          <p className="text-body font-black text-foreground">{COACH_TECH_COPY.title}</p>
          <p className="text-micro text-muted-foreground">{COACH_TECH_COPY.lead}</p>
        </div>
        {techs.isLoading ? (
          <div className="h-24 animate-pulse rounded-card bg-muted" aria-hidden />
        ) : coach.length === 0 ? (
          <p className="rounded-card border border-dashed border-border bg-card px-3.5 py-4 text-center text-label text-muted-foreground">
            {techs.error ? techs.error.message : COACH_TECH_COPY.empty}
          </p>
        ) : (
          <ul className="space-y-2">
            {coach.map((t) => (
              <CoachTechCard key={t.id} t={t} />
            ))}
          </ul>
        )}
      </section>

      <section aria-label={TEAM153_INTERVIEW_SOON.title} className="rounded-card border border-border bg-card p-3.5 shadow-elev-1">
        <p className="text-label font-black text-foreground">{TEAM153_INTERVIEW_SOON.title}</p>
        <p className="mt-0.5 text-micro leading-relaxed text-muted-foreground">{TEAM153_INTERVIEW_SOON.body}</p>
      </section>
    </div>
  );
};

export default Team153Skills;

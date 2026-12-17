/**
 * 🥊 코치 경험치 · 레벨 — 코치 매일 리포트(CoachDailyCard) 안의 칸 (2026-12-17 대표님 「코치님들의 레벨업과 등급」 · 문서 94)
 *   코치님 = 내 레벨 · 다음 레벨까지 · 어제 받은 경험치(누르면 줄마다) — 2027-01-01부터.
 *   대표님(본사) = 코치님별 레벨 · 어제 · 이번 달 · 받는 법 — 1/1 전에는 미리보기 띠.
 *   글 · 정리 = lib/coachXp.ts · 데이터 = services/coachXpService.ts
 */
import { useState } from "react";
import { ChevronDown } from "lucide-react";

import { openMemberCard } from "@/lib/appEvents";
import { kstMdHm, mdDow } from "@/lib/coachDaily";
import {
  XP_NOTE,
  fmtXp,
  levelPct,
  toNextLevel,
  xpItemLine,
  xpKindShort,
  xpRuleLines,
  type CoachXpData,
  type XpCard,
} from "@/lib/coachXp";
import { cn } from "@/lib/utils";

const LevelBadge = ({ level }: { level: number }) => (
  <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-foreground text-background">
    <span className="text-micro font-bold leading-none">Lv</span>
    <span className="text-body font-black leading-none tabular-nums">{level}</span>
  </span>
);

const LevelBar = ({ card }: { card: XpCard }) => (
  <div className="mt-2">
    <div className="h-2 rounded-full bg-foreground/10" aria-hidden>
      <div className="h-2 rounded-full bg-primary" style={{ width: `${levelPct(card)}%` }} />
    </div>
    <p className="mt-1 text-micro tabular-nums text-muted-foreground">
      다음 레벨까지 {fmtXp(toNextLevel(card))} · Lv {card.level + 1}은 {fmtXp(card.levelTo)}
    </p>
  </div>
);

/** 최근 14일 — 날마다 받은 경험치 막대 */
const DayBars = ({ card }: { card: XpCard }) => {
  const max = Math.max(1, ...card.days.map((d) => d.xp));
  return (
    <div className="mt-2">
      <div className="flex h-8 items-end gap-0.5" aria-hidden>
        {card.days.map((d) => (
          <div
            key={d.day}
            className={cn("flex-1 rounded-[2px]", d.xp > 0 ? "bg-primary" : "bg-foreground/10")}
            style={{ height: d.xp > 0 ? `${Math.max(14, Math.round((d.xp / max) * 100))}%` : "8%" }}
          />
        ))}
      </div>
      <p className="mt-0.5 text-micro text-muted-foreground">최근 14일 · 날마다 받은 경험치</p>
    </div>
  );
};

/** 어제 받은 경험치 줄들 — 회원 줄은 누르면 회원 카드 */
const YesterdayItems = ({ card, built }: { card: XpCard; built: boolean }) => {
  if (!built) return <p className="text-label text-muted-foreground">어제 몫은 아침 06:44에 계산해요</p>;
  if (card.yesterday.items.length === 0)
    return <p className="text-label text-muted-foreground">{card.yesterday.worked ? "어제는 받은 경험치가 없어요" : "어제는 근무가 없었어요"}</p>;
  return (
    <ul className="space-y-1">
      {card.yesterday.items.map((i, n) => {
        const line = xpItemLine(i);
        return (
          <li key={`${i.kind}-${i.member ?? ""}-${n}`} className="flex items-start justify-between gap-2 text-label">
            {i.member ? (
              <button type="button" onClick={() => openMemberCard(i.member)} className="min-w-0 text-left text-foreground underline-offset-2 active:opacity-70">
                {line}
              </button>
            ) : (
              <span className="min-w-0 text-foreground">{line}</span>
            )}
            <span className="shrink-0 font-black tabular-nums text-foreground">+{fmtXp(i.xp)}</span>
          </li>
        );
      })}
    </ul>
  );
};

const MonthKinds = ({ card }: { card: XpCard }) =>
  card.kinds.length > 0 ? (
    <div className="flex flex-wrap gap-1">
      {card.kinds.map((k) => (
        <span key={k.kind} className="rounded-md bg-background px-1.5 py-0.5 text-micro font-bold tabular-nums text-foreground">
          {xpKindShort(k.kind)} {k.n > 1 ? `${k.n}번 ` : ""}+{fmtXp(k.xp)}
        </span>
      ))}
    </div>
  ) : null;

const Rules = ({ xp }: { xp: CoachXpData }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex items-center gap-1 text-micro font-bold text-muted-foreground">
        경험치 받는 법
        <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="mt-1 rounded-lg bg-secondary/60 p-2.5">
          <ul className="space-y-0.5">
            {xpRuleLines(xp.rules).map((r) => (
              <li key={r.label} className="flex items-start justify-between gap-2 text-micro text-foreground">
                <span className="min-w-0">{r.label}</span>
                <span className="shrink-0 font-black tabular-nums">{r.xp}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-micro text-muted-foreground">{XP_NOTE}</p>
        </div>
      )}
    </div>
  );
};

/** 코치님 — 내 레벨 */
export const CoachXpMine = ({ xp, card, className }: { xp: CoachXpData; card: XpCard; className?: string }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className={cn("rounded-lg bg-secondary/60 p-3", className)} aria-label="내 코치 레벨">
      <div className="flex items-center gap-3">
        <LevelBadge level={card.level} />
        <div className="min-w-0 flex-1">
          <p className="text-label font-black text-foreground">
            코치 레벨 <span className="text-muted-foreground">· {card.grade.name} 등급</span>
          </p>
          <p className="text-micro tabular-nums text-muted-foreground">쌓인 경험치 {fmtXp(card.total)}</p>
        </div>
        {xp.built && card.yesterday.xp > 0 && (
          <span className="shrink-0 rounded-full bg-foreground px-2.5 py-1 text-micro font-black tabular-nums text-background">어제 +{fmtXp(card.yesterday.xp)}</span>
        )}
      </div>
      <LevelBar card={card} />
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="mt-1.5 flex w-full items-center justify-between gap-2 text-left">
        <span className="text-label tabular-nums text-foreground">
          최근 7일 +{fmtXp(card.weekXp)} · 이번 달 +{fmtXp(card.monthXp)}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="mt-2 space-y-2 border-t border-border pt-2">
          <div>
            <p className="mb-1 text-micro font-bold text-muted-foreground">어제 받은 경험치</p>
            <YesterdayItems card={card} built={xp.built} />
          </div>
          <MonthKinds card={card} />
          <DayBars card={card} />
          <Rules xp={xp} />
        </div>
      )}
    </div>
  );
};

const TeamXpRow = ({ card, built }: { card: XpCard; built: boolean }) => {
  const [open, setOpen] = useState(false);
  return (
    <li className="py-2">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center gap-2.5 text-left">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-foreground text-label font-black tabular-nums text-background">{card.level}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-label font-black text-foreground">{card.name}</span>
          <span className="mt-1 block h-1.5 rounded-full bg-foreground/10" aria-hidden>
            <span className="block h-1.5 rounded-full bg-primary" style={{ width: `${levelPct(card)}%` }} />
          </span>
        </span>
        <span className="shrink-0 text-right text-micro tabular-nums text-muted-foreground">
          <span className="block font-black text-foreground">{fmtXp(card.total)}</span>
          {!built ? "어제 계산 전" : card.yesterday.worked || card.yesterday.xp > 0 ? `어제 +${fmtXp(card.yesterday.xp)}` : "어제 근무 없음"}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="mt-1.5 space-y-2 rounded-lg bg-secondary/60 p-2.5">
          <p className="text-micro tabular-nums text-muted-foreground">
            다음 레벨까지 {fmtXp(toNextLevel(card))} · 최근 7일 +{fmtXp(card.weekXp)} · 이번 달 +{fmtXp(card.monthXp)}
          </p>
          <YesterdayItems card={card} built={built} />
          <MonthKinds card={card} />
          <DayBars card={card} />
        </div>
      )}
    </li>
  );
};

/** 대표님 — 코치님별 레벨 */
export const CoachXpTeam = ({ xp, className }: { xp: CoachXpData; className?: string }) => {
  const team = xp.team ?? [];
  return (
    <div className={className} aria-label="코치 레벨">
      {xp.preview && (
        <p className="mb-2 rounded-lg bg-amber-100 px-3 py-2 text-label font-bold leading-snug text-amber-900 dark:bg-amber-500/20 dark:text-amber-200">
          미리보기 · {mdDow(xp.openDate)}부터 코치님은 내 레벨만 봐요. 지금은 대표님만 보여요.
        </p>
      )}
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="text-label font-black text-foreground">코치 레벨</h4>
        {xp.startDate && <span className="text-micro text-muted-foreground">{mdDow(xp.startDate)}부터 쌓음</span>}
      </div>
      {team.length === 0 ? (
        <p className="mt-1 text-label text-muted-foreground">아직 경험치가 없어요 · 매일 06:44에 어제 것을 계산해요</p>
      ) : (
        <ul className="divide-y divide-border">
          {team.map((c) => (
            <TeamXpRow key={c.coach} card={c} built={xp.built} />
          ))}
        </ul>
      )}
      <Rules xp={xp} />
      {xp.lastRun?.ranAt && (
        <p className={cn("mt-1 text-micro", xp.lastRun.error ? "font-bold text-red-600" : "text-muted-foreground")}>
          마지막 계산 {kstMdHm(xp.lastRun.ranAt)}
          {xp.lastRun.error ? " · 오류가 있었어요" : ""}
        </p>
      )}
    </div>
  );
};

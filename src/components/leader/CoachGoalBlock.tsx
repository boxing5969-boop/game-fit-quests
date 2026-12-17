/**
 * 🥊 코치 목표 · 체험 · 상담 기록 — 코치 매일 리포트(CoachDailyCard) 안의 칸 (2026-12-17 대표님 「목표 설정기능」 · 문서 94)
 *   ※ 미리보기(preview/coach-goal) — 운영 DB 에 함수가 없으면 칸을 그리지 않는다.
 *   코치님 = 이번 달 목표(막대 · 어떻게 · 대표님 응원) · 이번 주 할 일 · 팀 목표 · 다음 달 고르기 · 체험 · 상담 기록(+ 적기).
 *   대표님(본사) = 팀 목표 정하기 · 코치님별 목표(확인 · 대신 고르기) · 지점 체험 · 상담 기록 전체.
 *   글 · 정리 = lib/coachGoal.ts · 창 = CoachGoalSheets.tsx · 데이터 = services/coachGoalService.ts
 */
import { useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { toast } from "sonner";

import { GoalConfirmSheet, GoalPickSheet, TeamGoalSheet, TrialAddSheet, type GoalPickTarget } from "@/components/leader/CoachGoalSheets";
import { openMemberCard } from "@/lib/appEvents";
import {
  GOAL_KIND_LABEL,
  TRIAL_KIND_LABEL,
  fmtGoalNum,
  goalDone,
  goalLeftLine,
  goalMonthLabel,
  goalNote,
  goalPct,
  goalRuleLines,
  goalSummary,
  goalTargets,
  goalWindowLine,
  lastMonthLine,
  streakLine,
  teamGoalLine,
  teamGoalPct,
  trialCounts,
  trialStatusLine,
  trialWho,
  weekCheckLine,
  type CoachGoal,
  type CoachGoalData,
  type GoalCard,
  type TrialRow,
} from "@/lib/coachGoal";
import { mdDow } from "@/lib/coachDaily";
import { cn } from "@/lib/utils";
import { useRemoveCoachTrial } from "@/services/coachGoalService";

const md = (d: string | null): string => (d ? `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}` : "");
const smallBtn = "shrink-0 rounded-full bg-foreground px-3 py-1 text-micro font-black text-background active:scale-95";
const ghostBtn = "shrink-0 rounded-full bg-background px-3 py-1 text-micro font-black text-foreground active:scale-95";

const Bar = ({ pct, done }: { pct: number; done: boolean }) => (
  <div className="mt-1 h-2 rounded-full bg-foreground/10" aria-hidden>
    <div className={cn("h-2 rounded-full", done ? "bg-emerald-500" : "bg-primary")} style={{ width: `${pct}%` }} />
  </div>
);

/** 목표 한 줄 — 이름 · 지금/목표 · 막대 · (자세히) 남은 것 · 어떻게 · 대표님 응원 */
const GoalRow = ({ g, today, forHq = false, detail = true }: { g: CoachGoal; today: string | null; forHq?: boolean; detail?: boolean }) => {
  const done = goalDone(g);
  const changed = g.coachTarget !== null && g.coachTarget !== g.target;
  if (!detail) {
    return (
      <li className="py-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="min-w-0 truncate text-label font-bold text-foreground">{GOAL_KIND_LABEL[g.kind]}</span>
          <span className="shrink-0 text-label font-black tabular-nums text-foreground">
            {fmtGoalNum(g.kind, g.value)}
            <span className="font-bold text-muted-foreground"> / {fmtGoalNum(g.kind, g.target)}</span>
          </span>
        </div>
        <Bar pct={goalPct(g)} done={done} />
      </li>
    );
  }
  return (
    <li className="py-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 truncate text-label font-black text-foreground">{GOAL_KIND_LABEL[g.kind]}</span>
        <span className="shrink-0 text-label font-black tabular-nums text-foreground">
          {fmtGoalNum(g.kind, g.value)}
          <span className="font-bold text-muted-foreground"> / {fmtGoalNum(g.kind, g.target)}</span>
        </span>
      </div>
      <Bar pct={goalPct(g)} done={done} />
      <p className={cn("mt-1 text-micro tabular-nums", done ? "font-bold text-emerald-700 dark:text-emerald-300" : "text-muted-foreground")}>
        {goalLeftLine(g, today)}
        {!g.confirmed && !g.judged ? " · 대표님 확인 전" : ""}
      </p>
      {changed && (
        <p className="text-micro tabular-nums text-muted-foreground">
          {forHq ? "코치님" : "내가"} 고른 숫자 {fmtGoalNum(g.kind, g.coachTarget)} → 대표님 {fmtGoalNum(g.kind, g.target)}
        </p>
      )}
      {g.how && <p className="mt-0.5 text-micro text-foreground">어떻게 · {g.how}</p>}
      {g.cheer && <p className="mt-0.5 text-micro font-bold text-primary">대표님 · {g.cheer}</p>}
    </li>
  );
};

const TeamGoalLine = ({ goal }: { goal: CoachGoalData }) => {
  const tg = goal.teamGoal;
  if (!tg || !teamGoalLine(tg) || tg.target === null) return null;
  const done = tg.value >= tg.target;
  return (
    <div className="mt-2 rounded-lg bg-background p-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 truncate text-label font-bold text-foreground">팀 목표 · 지점 재등록</span>
        <span className="shrink-0 text-label font-black tabular-nums text-foreground">
          {tg.value}
          <span className="font-bold text-muted-foreground"> / {tg.target}명</span>
        </span>
      </div>
      <Bar pct={teamGoalPct(tg)} done={done} />
      <p className="mt-1 text-micro text-muted-foreground">
        {tg.note ? `${tg.note} · ` : ""}이루면 코치님 모두 +{goal.rules.teamXp}
      </p>
    </div>
  );
};

/** 체험 · 상담 기록 목록 — 줄을 누르면(등록했으면) 회원 카드 · X 는 한 번 더 눌러 지운다 */
const TrialList = ({
  goal,
  rows,
  showCoach,
  canRemove,
  onAdd,
  demo,
  open,
  onToggle,
}: {
  goal: CoachGoalData;
  rows: TrialRow[];
  showCoach: boolean;
  canRemove: (t: TrialRow) => boolean;
  onAdd: () => void;
  demo: boolean;
  /** 목록을 보이나(접혀 있으면 요약 · + 적기만) */
  open: boolean;
  /** 있으면 「기록 보기」 단추로 펴고 접는다 */
  onToggle?: () => void;
}) => {
  const remove = useRemoveCoachTrial();
  const [more, setMore] = useState(false);
  const [askId, setAskId] = useState<string | null>(null);
  const c = trialCounts(rows);
  const shown = more ? rows : rows.slice(0, 5);

  const onRemove = async (t: TrialRow) => {
    if (askId !== t.id) {
      setAskId(t.id);
      return;
    }
    setAskId(null);
    if (demo) {
      toast("예시 화면이에요");
      return;
    }
    try {
      await remove.mutateAsync(t.id);
      toast.success("지웠어요");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="mt-3 border-t border-border pt-2.5" aria-label="체험 · 상담 기록">
      <div className="flex items-center justify-between gap-2">
        <p className="text-label font-black text-foreground">체험 · 상담 기록</p>
        <button type="button" onClick={onAdd} className={smallBtn}>
          + 적기
        </button>
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 text-micro tabular-nums text-muted-foreground">
          {rows.length > 0
            ? `최근 45일 ${c.all}건 · 등록 ${c.joined} · 기다림 ${c.waiting}${c.expired > 0 ? ` · 지남 ${c.expired}` : ""}`
            : `손님이 오면 이름과 번호 뒤 4자리만 적어요 · ${goal.rules.trialDays}일 안에 등록하면 +${goal.rules.trialXp}`}
        </p>
        {onToggle && rows.length > 0 && (
          <button type="button" onClick={onToggle} aria-expanded={open} className="flex shrink-0 items-center gap-0.5 text-micro font-bold text-muted-foreground">
            {open ? "접기" : "기록 보기"}
            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} aria-hidden />
          </button>
        )}
      </div>
      {open && rows.length > 0 && (
        <ul className="mt-1 divide-y divide-border">
          {shown.map((t) => {
            const st = trialStatusLine(t, goal.rules);
            const removable = canRemove(t);
            const body = (
              <>
                <span className="block truncate text-label font-bold text-foreground">{trialWho(t)}</span>
                <span className="block truncate text-micro text-muted-foreground">
                  {TRIAL_KIND_LABEL[t.kind]} {md(t.day)}
                  {showCoach ? ` · ${t.coachName}` : ""}
                  {t.note ? ` · ${t.note}` : ""}
                </span>
              </>
            );
            return (
              <li key={t.id} className="flex items-center gap-2 py-1.5">
                {t.member ? (
                  <button type="button" onClick={() => openMemberCard(t.member)} className="min-w-0 flex-1 text-left active:opacity-70">
                    {body}
                  </button>
                ) : (
                  <span className="min-w-0 flex-1">{body}</span>
                )}
                <span
                  className={cn(
                    "shrink-0 rounded-md px-1.5 py-0.5 text-micro font-black tabular-nums",
                    st.tone === "good"
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200"
                      : st.tone === "wait"
                        ? "bg-background text-foreground"
                        : "text-muted-foreground",
                  )}
                >
                  {st.text}
                </span>
                {removable && (
                  <button
                    type="button"
                    onClick={() => onRemove(t)}
                    disabled={remove.isPending}
                    aria-label={askId === t.id ? "한 번 더 누르면 지워요" : `${t.name} 기록 지우기`}
                    className={cn(
                      "flex h-7 shrink-0 items-center justify-center rounded-full text-micro font-black active:scale-95",
                      askId === t.id ? "bg-destructive px-2 text-destructive-foreground" : "w-7 text-muted-foreground",
                    )}
                  >
                    {askId === t.id ? "지우기" : <X className="h-4 w-4" aria-hidden />}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {open && rows.length > 5 && (
        <button type="button" onClick={() => setMore((v) => !v)} className="mt-1 text-micro font-bold text-muted-foreground">
          {more ? "접기" : `${rows.length - 5}건 더 보기`}
        </button>
      )}
    </div>
  );
};

const GoalRules = ({ goal }: { goal: CoachGoalData }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex items-center gap-1 text-micro font-bold text-muted-foreground">
        목표 · 기록 받는 법
        <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="mt-1 rounded-lg bg-background p-2.5">
          <ul className="space-y-0.5">
            {goalRuleLines(goal.rules).map((r) => (
              <li key={r.label} className="flex items-start justify-between gap-2 text-micro text-foreground">
                <span className="min-w-0">{r.label}</span>
                <span className="shrink-0 font-black tabular-nums">{r.xp}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-micro text-muted-foreground">{goalNote(goal.rules)}</p>
        </div>
      )}
    </div>
  );
};

const withinDays = (from: string | null, today: string | null, n: number): boolean => {
  if (!from || !today) return false;
  const d = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
  return Number.isFinite(d) && d <= n;
};

/** 코치님 — 내 목표 · 체험 · 상담 기록 */
export const CoachGoalMine = ({ goal, card, demo = false, className }: { goal: CoachGoalData; card: GoalCard; demo?: boolean; className?: string }) => {
  const [pick, setPick] = useState<GoalPickTarget | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  // 접힌 칸 = 막대 · 이번 주 · 대표님 응원 하나 · 팀 목표 · + 적기 / 자세히 = 어떻게 · 남은 것 · 다음 달 · 기록 목록 · 받는 법
  const [open, setOpen] = useState(false);
  const goals = card.thisMonth.goals;
  const m0 = goalMonthLabel(card.thisMonth.month);
  const m1 = goalMonthLabel(card.nextMonth.month);
  const week = weekCheckLine(goals, goal.today);
  const streak = streakLine(card, goal.rules);
  const last = lastMonthLine(card);
  const next = card.nextMonth.goals;
  const cheer = goals.find((g) => g.cheer)?.cheer ?? null;

  return (
    <div className={cn("rounded-lg bg-secondary/60 p-3", className)} aria-label="내 목표">
      <div className="flex items-center justify-between gap-2">
        <p className="text-label font-black text-foreground">{m0} 목표</p>
        {goal.canSet.thisMonth && goals.length > 0 && (
          <button type="button" onClick={() => setPick({ card, which: "this" })} className={ghostBtn}>
            고치기
          </button>
        )}
      </div>
      {goals.length === 0 ? (
        goal.canSet.thisMonth ? (
          <button
            type="button"
            onClick={() => setPick({ card, which: "this" })}
            className="mt-2 h-11 w-full rounded-xl bg-foreground text-body font-black text-background active:scale-[0.99]"
          >
            {m0} 목표 고르기 · {goal.rules.lockDay}일까지
          </button>
        ) : (
          <p className="mt-1 text-label text-muted-foreground">{goalWindowLine(goal)}</p>
        )
      ) : (
        <ul className={cn(open && "divide-y divide-border")}>
          {goals.map((g) => (
            <GoalRow key={g.id} g={g} today={goal.today} detail={open} />
          ))}
        </ul>
      )}
      {!open && cheer && <p className="mt-1 text-micro font-bold text-primary">대표님 · {cheer}</p>}
      {week && <p className="mt-1.5 rounded-lg bg-background px-2.5 py-2 text-label font-bold leading-snug text-foreground">{week}</p>}
      {streak && <p className="mt-1.5 text-micro font-bold text-foreground">{streak}</p>}
      {open && last && <p className="mt-0.5 text-micro text-muted-foreground">{last}</p>}
      <TeamGoalLine goal={goal} />
      {(goal.canSet.nextMonth || (open && next.length > 0)) && (
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className="min-w-0 text-micro text-muted-foreground">
            {next.length > 0
              ? `${m1} 목표 · ${goalTargets(next)}${next.some((g) => !g.confirmed) ? " · 대표님 확인 전" : ""}`
              : `${m1} 목표를 골라요 · 말일까지`}
          </p>
          {goal.canSet.nextMonth && (
            <button type="button" onClick={() => setPick({ card, which: "next" })} className={ghostBtn}>
              {next.length > 0 ? "고치기" : `${m1} 목표 고르기`}
            </button>
          )}
        </div>
      )}
      <TrialList
        goal={goal}
        rows={goal.trials}
        showCoach={goal.trials.some((t) => t.coach !== card.coach)}
        canRemove={(t) => t.status !== "joined" && withinDays(t.made, goal.today, 7)}
        onAdd={() => setAddOpen(true)}
        demo={demo}
        open={open}
      />
      {open && <GoalRules goal={goal} />}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="mt-2 flex w-full items-center justify-center gap-1 text-micro font-bold text-muted-foreground"
      >
        {open ? "접기" : goal.trials.length > 0 ? "어떻게 · 기록 · 받는 법 보기" : "어떻게 · 받는 법 보기"}
        <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      <GoalPickSheet open={!!pick} onOpenChange={(v) => !v && setPick(null)} goal={goal} target={pick} asHq={false} demo={demo} />
      <TrialAddSheet open={addOpen} onOpenChange={setAddOpen} goal={goal} asHq={false} demo={demo} />
    </div>
  );
};

/** 대표님 — 코치님 한 줄(누르면 목표 · 확인 · 대신 고르기) */
const TeamCoachRow = ({
  goal,
  card,
  onPick,
  onConfirm,
}: {
  goal: CoachGoalData;
  card: GoalCard;
  onPick: (t: GoalPickTarget) => void;
  onConfirm: (card: GoalCard, which: "this" | "next") => void;
}) => {
  const [open, setOpen] = useState(false);
  const goals = card.thisMonth.goals;
  const next = card.nextMonth.goals;
  const waiting = goals.filter((g) => !g.confirmed).length + next.filter((g) => !g.confirmed).length;
  const m0 = goalMonthLabel(card.thisMonth.month);
  const m1 = goalMonthLabel(card.nextMonth.month);
  const thisOn = !!goal.goalStart && !!card.thisMonth.month && card.thisMonth.month >= goal.goalStart;
  const nextOn = !!goal.goalStart && !!card.nextMonth.month && card.nextMonth.month >= goal.goalStart;
  const streak = streakLine(card, goal.rules);
  const last = lastMonthLine(card);
  return (
    <li className="py-2">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center gap-2 text-left">
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-label font-black text-foreground">{card.name}</span>
            {waiting > 0 && (
              <span className="shrink-0 rounded-md bg-amber-100 px-1.5 py-0.5 text-micro font-black text-amber-900 dark:bg-amber-500/20 dark:text-amber-200">
                확인 전 {waiting}
              </span>
            )}
          </span>
          <span className="block truncate text-micro tabular-nums text-muted-foreground">
            {thisOn ? goalSummary(goals) : next.length > 0 ? `${m1} · ${goalTargets(next)}` : `${m1} 목표 없음`}
          </span>
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="mt-1.5 rounded-lg bg-secondary/60 p-2.5">
          {thisOn && (
            <>
              <div className="flex items-center justify-between gap-2">
                <p className="text-micro font-bold text-muted-foreground">{m0} 목표</p>
                <span className="flex gap-1">
                  {goals.length > 0 && (
                    <button type="button" onClick={() => onConfirm(card, "this")} className={smallBtn}>
                      확인 · 응원
                    </button>
                  )}
                  <button type="button" onClick={() => onPick({ card, which: "this" })} className={ghostBtn}>
                    {goals.length > 0 ? "고치기" : "대신 고르기"}
                  </button>
                </span>
              </div>
              {goals.length > 0 ? (
                <ul className="divide-y divide-border">
                  {goals.map((g) => (
                    <GoalRow key={g.id} g={g} today={goal.today} forHq />
                  ))}
                </ul>
              ) : (
                <p className="text-micro text-muted-foreground">아직 고르지 않았어요 · 코치님은 {goal.rules.lockDay}일까지 골라요</p>
              )}
              {streak && <p className="mt-1 text-micro font-bold text-foreground">{streak}</p>}
              {last && <p className="text-micro text-muted-foreground">{last}</p>}
            </>
          )}
          {nextOn && (
            <div className={cn(thisOn && "mt-2 border-t border-border pt-2")}>
              <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 text-micro font-bold text-muted-foreground">
                  {m1} 목표 · {goalTargets(next)}
                </p>
                <span className="flex gap-1">
                  {next.length > 0 && (
                    <button type="button" onClick={() => onConfirm(card, "next")} className={smallBtn}>
                      확인
                    </button>
                  )}
                  <button type="button" onClick={() => onPick({ card, which: "next" })} className={ghostBtn}>
                    {next.length > 0 ? "고치기" : "대신 고르기"}
                  </button>
                </span>
              </div>
              {next.map((g) => g.how && (
                <p key={g.id} className="text-micro text-foreground">
                  {GOAL_KIND_LABEL[g.kind]} · {g.how}
                </p>
              ))}
            </div>
          )}
          <p className="mt-1.5 text-micro tabular-nums text-muted-foreground">
            지난 4주 한 달 · 재등록 {fmtGoalNum("renew", card.base.renew ?? 0)} · 정착 {fmtGoalNum("starter", card.base.starter ?? 0)} · 체험 · 상담 {fmtGoalNum("trial", card.base.trial ?? 0)} · 출석 {fmtGoalNum("attend", card.base.attend ?? null)}
          </p>
        </div>
      )}
    </li>
  );
};

/** 대표님 — 팀 목표 · 코치님별 목표 · 지점 체험 · 상담 기록 */
export const CoachGoalTeam = ({ goal, demo = false, className }: { goal: CoachGoalData; demo?: boolean; className?: string }) => {
  const team = goal.team ?? [];
  const [pick, setPick] = useState<GoalPickTarget | null>(null);
  const [confirmFor, setConfirmFor] = useState<{ card: GoalCard; which: "this" | "next" } | null>(null);
  const [teamFor, setTeamFor] = useState<"this" | "next" | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [trialsOpen, setTrialsOpen] = useState(false);
  const tg = goal.teamGoal;
  const m0 = goalMonthLabel(goal.month);
  const m1 = goalMonthLabel(goal.nextMonth);
  const thisOn = !!goal.goalStart && !!goal.month && goal.month >= goal.goalStart;
  const nextOn = !!goal.goalStart && !!goal.nextMonth && goal.nextMonth >= goal.goalStart;
  const shownMonth = thisOn ? m0 : m1;

  return (
    <div className={className} aria-label="코치 목표">
      {goal.preview && (
        <p className="mb-2 rounded-lg bg-amber-100 px-3 py-2 text-label font-bold leading-snug text-amber-900 dark:bg-amber-500/20 dark:text-amber-200">
          미리보기 · {mdDow(goal.openDate)}부터 코치님이 목표를 고르고 체험 · 상담을 적어요. 지금은 대표님만 보여요.
        </p>
      )}
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="text-label font-black text-foreground">코치 목표 · {shownMonth}</h4>
        {goal.goalStart && <span className="text-micro text-muted-foreground">{mdDow(goal.goalStart)}부터</span>}
      </div>
      <p className="mt-0.5 text-micro leading-snug text-muted-foreground">{goalWindowLine(goal)}</p>

      <div className="mt-2 rounded-lg bg-secondary/60 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-micro font-bold text-muted-foreground">팀 목표 · 지점 재등록 · 이루면 모두 +{goal.rules.teamXp}</p>
        </div>
        {thisOn && (
          <div className="mt-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-label font-black tabular-nums text-foreground">
                {m0} {tg?.target !== null && tg?.target !== undefined ? `${tg.value}/${tg.target}명` : `지금까지 ${tg?.value ?? 0}명 · 목표 없음`}
              </span>
              <button type="button" onClick={() => setTeamFor("this")} className={ghostBtn}>
                {tg?.target ? "고치기" : "정하기"}
              </button>
            </div>
            {tg?.target ? <Bar pct={teamGoalPct(tg)} done={tg.value >= tg.target} /> : null}
            {tg?.note && <p className="mt-1 text-micro text-foreground">{tg.note}</p>}
          </div>
        )}
        {nextOn && (
          <div className={cn("flex items-center justify-between gap-2", thisOn ? "mt-2 border-t border-border pt-2" : "mt-1")}>
            <span className="min-w-0 text-label tabular-nums text-foreground">
              {m1} {tg?.next ? `${tg.next.target}명` : `목표 없음 · 추천 ${tg?.suggestNext ?? 1}명`}
            </span>
            <button type="button" onClick={() => setTeamFor("next")} className={ghostBtn}>
              {tg?.next ? "고치기" : "정하기"}
            </button>
          </div>
        )}
        <p className="mt-1 text-micro tabular-nums text-muted-foreground">
          지난달 재등록 {tg?.lastValue ?? 0}명
          {tg?.last ? ` · ${goalMonthLabel(tg.last.month)} 목표 ${tg.last.target}명 ${tg.last.achieved ? "이룸" : "못 이룸"}` : ""}
        </p>
      </div>

      {team.length === 0 ? (
        <p className="mt-2 text-label text-muted-foreground">근무 규칙이 있는 코치님이 아직 없어요</p>
      ) : (
        <ul className="mt-1 divide-y divide-border">
          {team.map((c) => (
            <TeamCoachRow key={c.coach} goal={goal} card={c} onPick={setPick} onConfirm={(card, which) => setConfirmFor({ card, which })} />
          ))}
        </ul>
      )}

      <TrialList
        goal={goal}
        rows={goal.trials}
        showCoach
        canRemove={() => true}
        onAdd={() => setAddOpen(true)}
        demo={demo}
        open={trialsOpen}
        onToggle={() => setTrialsOpen((v) => !v)}
      />
      {goal.goalError && <p className="mt-1 text-micro font-bold text-red-600">목표 · 기록 계산 오류 · {goal.goalError}</p>}
      <GoalRules goal={goal} />

      <GoalPickSheet open={!!pick} onOpenChange={(v) => !v && setPick(null)} goal={goal} target={pick} asHq demo={demo} />
      <GoalConfirmSheet
        open={!!confirmFor}
        onOpenChange={(v) => !v && setConfirmFor(null)}
        card={confirmFor?.card ?? null}
        which={confirmFor?.which ?? "this"}
        demo={demo}
      />
      <TeamGoalSheet open={!!teamFor} onOpenChange={(v) => !v && setTeamFor(null)} goal={goal} which={teamFor ?? "this"} demo={demo} />
      <TrialAddSheet open={addOpen} onOpenChange={setAddOpen} goal={goal} asHq demo={demo} />
    </div>
  );
};

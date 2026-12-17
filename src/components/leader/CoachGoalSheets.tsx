/**
 * 🥊 코치 목표 · 체험 · 상담 기록 — 아래에서 올라오는 창 4개 (문서 94 · 미리보기 — 운영 DB 에 아직 함수 없음)
 *   목표 고르기(코치님 내 것 · 대표님 대신) · 대표님 확인(숫자 · 응원 한 줄) · 팀 목표(대표님) · 체험 · 상담 10초 기록.
 *   예시 화면(demo)에서는 저장하지 않고 「예시 화면이에요」만 띄운다.
 */
import { useEffect, useState } from "react";
import { Check, Minus, Plus } from "lucide-react";
import { toast } from "sonner";

import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import {
  GOAL_HOW_HINT,
  GOAL_KINDS,
  GOAL_KIND_HELP,
  GOAL_KIND_LABEL,
  TRIAL_KIND_LABEL,
  clampGoal,
  fmtGoalNum,
  goalMonthLabel,
  goalRange,
  goalStartValue,
  goalUnit,
  last4Of,
  trialDayChoices,
  type CoachGoal,
  type CoachGoalData,
  type GoalCard,
  type GoalKind,
  type TrialKind,
} from "@/lib/coachGoal";
import { cn } from "@/lib/utils";
import { useAddCoachTrial, useConfirmCoachGoal, useSaveCoachGoals, useSaveTeamGoal } from "@/services/coachGoalService";

const input =
  "w-full rounded-xl border border-border bg-background px-3 py-2.5 text-body text-foreground outline-none focus:border-primary/60";
const mainBtn =
  "h-12 w-full rounded-xl bg-foreground text-body font-black text-background active:scale-[0.99] disabled:opacity-40";
const chip = (on: boolean) =>
  cn(
    "shrink-0 rounded-full px-3 py-1.5 text-label font-bold active:opacity-70",
    on ? "bg-foreground text-background" : "bg-secondary text-foreground",
  );

const demoToast = () => toast("예시 화면이에요");

/** − 숫자 + — 범위 밖은 칸을 떠날 때 맞춘다 */
const Stepper = ({ kind, value, onChange, label }: { kind: GoalKind; value: number; onChange: (n: number) => void; label: string }) => {
  const r = goalRange(kind);
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        aria-label={`${label} 줄이기`}
        onClick={() => onChange(clampGoal(kind, value - r.step))}
        disabled={value <= r.min}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-background text-foreground active:scale-95 disabled:opacity-40"
      >
        <Minus className="h-4 w-4" aria-hidden />
      </button>
      <input
        value={String(value)}
        inputMode="numeric"
        aria-label={`${label} 숫자`}
        onChange={(e) => {
          const n = Number(e.target.value.replace(/\D/g, "").slice(0, 3));
          onChange(Number.isFinite(n) ? n : r.min);
        }}
        onBlur={() => onChange(clampGoal(kind, value))}
        className="h-10 w-16 rounded-xl border border-border bg-background text-center text-body font-black tabular-nums text-foreground outline-none focus:border-primary/60"
      />
      <span className="text-label font-bold text-muted-foreground">{goalUnit(kind)}</span>
      <button
        type="button"
        aria-label={`${label} 늘리기`}
        onClick={() => onChange(clampGoal(kind, value + r.step))}
        disabled={value >= r.max}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-background text-foreground active:scale-95 disabled:opacity-40"
      >
        <Plus className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
};

type Pick = { target: number; how: string };

// ── 목표 고르기 ───────────────────────────────────────────────────

export interface GoalPickTarget {
  card: GoalCard;
  which: "this" | "next";
}

export const GoalPickSheet = ({
  open,
  onOpenChange,
  goal,
  target,
  asHq,
  demo = false,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  goal: CoachGoalData;
  target: GoalPickTarget | null;
  /** 대표님 칸에서 열었나(코치님 대신 고르기) — 없으면 role 로 */
  asHq?: boolean;
  demo?: boolean;
}) => {
  const save = useSaveCoachGoals();
  const [picked, setPicked] = useState<Partial<Record<GoalKind, Pick>>>({});
  const hq = asHq ?? goal.role === "admin";
  const card = target?.card ?? null;
  const month = target ? (target.which === "this" ? card?.thisMonth : card?.nextMonth) : null;

  useEffect(() => {
    if (!open || !month) return;
    const init: Partial<Record<GoalKind, Pick>> = {};
    for (const g of month.goals) init[g.kind] = { target: g.target, how: g.how };
    setPicked(init);
  }, [open, month]);

  if (!target || !card || !month?.month) return null;
  const m = goalMonthLabel(month.month);
  const kinds = GOAL_KINDS.filter((k) => picked[k]);
  const max = goal.rules.max;
  const needHow = !hq;
  const howOk = kinds.every((k) => !needHow || (picked[k]?.how.trim().length ?? 0) >= 4);
  const busy = save.isPending;

  const toggle = (k: GoalKind) => {
    setPicked((p) => {
      if (p[k]) {
        const rest = { ...p };
        delete rest[k];
        return rest;
      }
      if (Object.keys(p).length >= max) {
        toast(`목표는 ${max}개까지 골라요`);
        return p;
      }
      return { ...p, [k]: { target: goalStartValue(card, k), how: "" } };
    });
  };
  const setOne = (k: GoalKind, v: Partial<Pick>) => setPicked((p) => (p[k] ? { ...p, [k]: { ...p[k]!, ...v } } : p));

  const onSave = async () => {
    if (demo) {
      demoToast();
      onOpenChange(false);
      return;
    }
    try {
      await save.mutateAsync({
        month: month.month!,
        goals: kinds.map((k) => ({ kind: k, target: clampGoal(k, picked[k]!.target), how: picked[k]!.how.trim() })),
        coach: goal.role === "admin" ? card.coach : null,
        branch: goal.role === "admin" ? goal.branch : null,
      });
      toast.success(hq ? `${card.name}님 ${m} 목표를 정했어요` : `${m} 목표를 저장했어요 · 대표님께 보여요`);
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[92dvh]">
        <DrawerHeader className="text-left">
          <DrawerTitle className="text-heading font-black">{hq ? `${card.name}님 ${m} 목표` : `${m} 목표 고르기`}</DrawerTitle>
          <DrawerDescription className="text-label">
            1~{max}개 · 추천은 지난 4주를 한 달로 본 값보다 {Math.round((goal.rules.up - 1) * 100)}% 더 · {needHow ? "「어떻게」를 한 줄 적어요" : "대표님이 고르면 확인한 것으로 봐요"}
          </DrawerDescription>
        </DrawerHeader>
        <div className="overflow-y-auto px-4 pb-6">
          <ul className="space-y-2">
            {GOAL_KINDS.map((k) => {
              const p = picked[k];
              const base = card.base[k];
              const sug = card.suggest[k];
              return (
                <li key={k} className={cn("rounded-xl p-3", p ? "bg-secondary" : "bg-secondary/50")}>
                  <button type="button" onClick={() => toggle(k)} aria-pressed={!!p} className="flex w-full items-start gap-2.5 text-left">
                    <span
                      className={cn(
                        "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border",
                        p ? "border-foreground bg-foreground text-background" : "border-border bg-background",
                      )}
                    >
                      {p && <Check className="h-3.5 w-3.5" aria-hidden />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-body font-black text-foreground">{GOAL_KIND_LABEL[k]}</span>
                      <span className="block text-micro text-muted-foreground">{GOAL_KIND_HELP[k]}</span>
                      <span className="block text-micro tabular-nums text-muted-foreground">
                        지난 4주 한 달 {base === null || base === undefined ? "-" : fmtGoalNum(k, base)}
                        {sug !== undefined ? ` · 추천 ${fmtGoalNum(k, sug)}` : ""}
                      </span>
                    </span>
                  </button>
                  {p && (
                    <div className="mt-2.5 space-y-2 pl-7">
                      <Stepper kind={k} value={p.target} onChange={(n) => setOne(k, { target: n })} label={GOAL_KIND_LABEL[k]} />
                      <input
                        value={p.how}
                        maxLength={60}
                        onChange={(e) => setOne(k, { how: e.target.value })}
                        placeholder={GOAL_HOW_HINT[k]}
                        aria-label={`${GOAL_KIND_LABEL[k]} 어떻게`}
                        className={input}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {needHow && kinds.length > 0 && !howOk && (
            <p className="mt-2 text-micro font-bold text-amber-700 dark:text-amber-300">고른 목표마다 「어떻게」를 4자 넘게 적어 주세요 · 언제 무엇을 할지</p>
          )}
          <button type="button" onClick={onSave} disabled={busy || kinds.length === 0 || !howOk} className={cn(mainBtn, "mt-4")}>
            {busy ? "저장하는 중" : kinds.length === 0 ? "목표를 골라 주세요" : `${m} 목표 ${kinds.length}개 저장`}
          </button>
          {!hq && <p className="mt-2 text-center text-micro text-muted-foreground">대표님이 확인하고 응원 한 줄을 남겨요 · 숫자를 바꾸면 다시 확인해요</p>}
        </div>
      </DrawerContent>
    </Drawer>
  );
};

// ── 대표님 확인 ───────────────────────────────────────────────────

export const GoalConfirmSheet = ({
  open,
  onOpenChange,
  card,
  which,
  demo = false,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  card: GoalCard | null;
  which: "this" | "next";
  demo?: boolean;
}) => {
  const confirm = useConfirmCoachGoal();
  const [vals, setVals] = useState<Record<string, { target: number; cheer: string }>>({});
  const [busy, setBusy] = useState(false);
  const month = card ? (which === "this" ? card.thisMonth : card.nextMonth) : null;

  useEffect(() => {
    if (!open || !month) return;
    const init: Record<string, { target: number; cheer: string }> = {};
    for (const g of month.goals) init[g.id] = { target: g.target, cheer: g.cheer ?? "" };
    setVals(init);
  }, [open, month]);

  if (!card || !month) return null;
  const m = goalMonthLabel(month.month);

  const onSave = async () => {
    if (demo) {
      demoToast();
      onOpenChange(false);
      return;
    }
    setBusy(true);
    try {
      for (const g of month.goals) {
        const v = vals[g.id];
        if (!v) continue;
        await confirm.mutateAsync({ goal: g.id, target: clampGoal(g.kind, v.target), cheer: v.cheer.trim() });
      }
      toast.success(`${card.name}님 ${m} 목표를 확인했어요`);
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[92dvh]">
        <DrawerHeader className="text-left">
          <DrawerTitle className="text-heading font-black">
            {card.name}님 {m} 목표 확인
          </DrawerTitle>
          <DrawerDescription className="text-label">숫자를 고치거나 응원 한 줄을 남겨요 · 코치님 화면 목표 아래에 보여요</DrawerDescription>
        </DrawerHeader>
        <div className="overflow-y-auto px-4 pb-6">
          <ul className="space-y-2">
            {month.goals.map((g: CoachGoal) => {
              const v = vals[g.id] ?? { target: g.target, cheer: g.cheer ?? "" };
              return (
                <li key={g.id} className="rounded-xl bg-secondary p-3">
                  <p className="text-body font-black text-foreground">{GOAL_KIND_LABEL[g.kind]}</p>
                  <p className="text-micro tabular-nums text-muted-foreground">
                    {g.coachTarget !== null ? `코치님 ${fmtGoalNum(g.kind, g.coachTarget)}` : "대표님이 정함"}
                    {g.suggested !== null ? ` · 추천 ${fmtGoalNum(g.kind, g.suggested)}` : ""}
                    {g.base !== null ? ` · 지난 4주 한 달 ${fmtGoalNum(g.kind, g.base)}` : ""}
                  </p>
                  {g.how && <p className="mt-0.5 text-micro text-foreground">어떻게 · {g.how}</p>}
                  <div className="mt-2 space-y-2">
                    <Stepper
                      kind={g.kind}
                      value={v.target}
                      onChange={(n) => setVals((s) => ({ ...s, [g.id]: { ...v, target: n } }))}
                      label={GOAL_KIND_LABEL[g.kind]}
                    />
                    <input
                      value={v.cheer}
                      maxLength={60}
                      onChange={(e) => setVals((s) => ({ ...s, [g.id]: { ...v, cheer: e.target.value } }))}
                      placeholder="응원 한 줄(선택) · 예: 첫 달 같이 해 봐요"
                      aria-label={`${GOAL_KIND_LABEL[g.kind]} 응원 한 줄`}
                      className={input}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          <button type="button" onClick={onSave} disabled={busy || month.goals.length === 0} className={cn(mainBtn, "mt-4")}>
            {busy ? "확인하는 중" : "확인"}
          </button>
        </div>
      </DrawerContent>
    </Drawer>
  );
};

// ── 팀 목표 ───────────────────────────────────────────────────────

export const TeamGoalSheet = ({
  open,
  onOpenChange,
  goal,
  which,
  demo = false,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  goal: CoachGoalData;
  which: "this" | "next";
  demo?: boolean;
}) => {
  const save = useSaveTeamGoal();
  const tg = goal.teamGoal;
  const month = which === "this" ? goal.month : goal.nextMonth;
  const now = which === "this" ? (tg?.target ?? null) : (tg?.next?.target ?? null);
  const nowNote = which === "this" ? (tg?.note ?? "") : (tg?.next?.note ?? "");
  const suggest = which === "this" ? (tg?.suggest ?? 1) : (tg?.suggestNext ?? 1);
  const [target, setTarget] = useState(1);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!open) return;
    setTarget(now ?? suggest);
    setNote(nowNote ?? "");
  }, [open, now, nowNote, suggest]);

  if (!month) return null;
  const m = goalMonthLabel(month);
  const fix = (n: number) => Math.max(1, Math.min(500, Math.round(n)));

  const run = async (t: number | null) => {
    if (demo) {
      demoToast();
      onOpenChange(false);
      return;
    }
    try {
      await save.mutateAsync({ month, target: t === null ? null : fix(t), note: note.trim() || null, branch: goal.branch });
      toast.success(t === null ? `${m} 팀 목표를 지웠어요` : `${m} 팀 목표 ${fix(t)}명`);
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[92dvh]">
        <DrawerHeader className="text-left">
          <DrawerTitle className="text-heading font-black">{m} 팀 목표 · 지점 재등록</DrawerTitle>
          <DrawerDescription className="text-label">
            이루면 그달 근무한 코치님 모두 +{goal.rules.teamXp} · 지난달 {tg?.lastValue ?? 0}명 · 추천 {suggest}명
          </DrawerDescription>
        </DrawerHeader>
        <div className="overflow-y-auto px-4 pb-6">
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="팀 목표 줄이기"
              onClick={() => setTarget((n) => fix(n - 1))}
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-secondary text-foreground active:scale-95"
            >
              <Minus className="h-4 w-4" aria-hidden />
            </button>
            <input
              value={String(target)}
              inputMode="numeric"
              aria-label="팀 목표 숫자"
              onChange={(e) => setTarget(Number(e.target.value.replace(/\D/g, "").slice(0, 3)) || 0)}
              onBlur={() => setTarget((n) => fix(n))}
              className="h-11 w-20 rounded-xl border border-border bg-background text-center text-heading font-black tabular-nums text-foreground outline-none focus:border-primary/60"
            />
            <span className="text-body font-bold text-muted-foreground">명</span>
            <button
              type="button"
              aria-label="팀 목표 늘리기"
              onClick={() => setTarget((n) => fix(n + 1))}
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-secondary text-foreground active:scale-95"
            >
              <Plus className="h-4 w-4" aria-hidden />
            </button>
          </div>
          <input
            value={note}
            maxLength={60}
            onChange={(e) => setNote(e.target.value)}
            placeholder="한 줄(선택) · 예: 1월 다 같이 20명"
            aria-label="팀 목표 한 줄"
            className={cn(input, "mt-3")}
          />
          <button type="button" onClick={() => run(target)} disabled={save.isPending} className={cn(mainBtn, "mt-4")}>
            {save.isPending ? "저장하는 중" : "저장"}
          </button>
          {now !== null && (
            <button
              type="button"
              onClick={() => run(null)}
              disabled={save.isPending}
              className="mt-1 h-11 w-full rounded-xl text-label font-bold text-destructive active:bg-secondary/60 disabled:opacity-50"
            >
              {m} 팀 목표 지우기
            </button>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
};

// ── 체험 · 상담 10초 기록 ─────────────────────────────────────────

export const TrialAddSheet = ({
  open,
  onOpenChange,
  goal,
  asHq,
  demo = false,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  goal: CoachGoalData;
  /** 대표님 칸에서 열었나 — 맡은 코치님을 꼭 고른다 */
  asHq?: boolean;
  demo?: boolean;
}) => {
  const add = useAddCoachTrial();
  const hq = asHq ?? goal.role === "admin";
  // 코치님은 나로 시작 · 대표님 · 데스크(코치 명단에 없는 지도진)는 고르기
  const meId = hq ? null : (goal.me?.coach ?? null);
  const meIsCoach = !!meId && goal.coaches.some((c) => c.id === meId);
  const days = trialDayChoices(goal.today, goal.rules.trialBack);
  const [kind, setKind] = useState<TrialKind>("trial");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [day, setDay] = useState<string | null>(null);
  const [coach, setCoach] = useState<string | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!open) return;
    setKind("trial");
    setName("");
    setPhone("");
    setNote("");
    setDay(goal.today);
    setCoach(meIsCoach ? meId : null);
  }, [open, goal.today, meId, meIsCoach]);

  const digits = phone.replace(/\D/g, "");
  const l4 = last4Of(phone);
  const phoneBad = digits.length > 0 && !l4;
  const nameOk = name.trim().length >= 1;
  const coachOk = !!coach;
  const busy = add.isPending;

  const onSave = async () => {
    if (demo) {
      demoToast();
      onOpenChange(false);
      return;
    }
    try {
      const r = await add.mutateAsync({
        kind,
        name: name.trim(),
        last4: l4,
        day: day ?? goal.today ?? "",
        coach,
        branch: goal.role === "admin" ? goal.branch : null,
        note: note.trim() || null,
      });
      toast.success(r.same ? "이미 적은 기록이에요" : `적었어요 · ${goal.rules.trialDays}일 안에 등록하면 +${goal.rules.trialXp}`);
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[92dvh]">
        <DrawerHeader className="text-left">
          <DrawerTitle className="text-heading font-black">체험 · 상담 적기</DrawerTitle>
          <DrawerDescription className="text-label">
            이름과 번호 뒤 4자리면 돼요 · {goal.rules.trialDays}일 안에 등록하면 맡은 코치님 +{goal.rules.trialXp}
          </DrawerDescription>
        </DrawerHeader>
        <div className="space-y-3 overflow-y-auto px-4 pb-6">
          <div className="flex gap-1.5" role="group" aria-label="체험인지 상담인지">
            {(["trial", "consult"] as TrialKind[]).map((k) => (
              <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k} className={cn(chip(kind === k), "px-5 py-2 text-body")}>
                {TRIAL_KIND_LABEL[k]}
              </button>
            ))}
          </div>
          <div className="space-y-2">
            <input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} placeholder="이름" aria-label="손님 이름" className={input} />
            <input
              value={phone}
              inputMode="numeric"
              maxLength={13}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="번호 뒤 4자리"
              aria-label="번호 뒤 4자리"
              className={cn(input, "tabular-nums")}
            />
          </div>
          {phoneBad ? (
            <p className="text-micro font-bold text-amber-700 dark:text-amber-300">번호는 4자리를 적어 주세요(모르면 비워 두면 이름으로 찾아요)</p>
          ) : (
            <p className="text-micro text-muted-foreground">번호를 통째로 적어도 뒤 4자리만 남겨요 · 모르면 비워 두면 이름으로 찾아요</p>
          )}
          <div>
            <p className="mb-1 text-micro font-bold text-muted-foreground">온 날</p>
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {days.map((d) => (
                <button key={d.day} type="button" onClick={() => setDay(d.day)} aria-pressed={day === d.day} className={chip(day === d.day)}>
                  {d.label}
                </button>
              ))}
            </div>
          </div>
          {goal.coaches.length > 0 && (
            <div>
              <p className="mb-1 text-micro font-bold text-muted-foreground">맡은 코치님{meIsCoach ? "" : " · 골라 주세요"}</p>
              <div className="flex flex-wrap gap-1.5">
                {goal.coaches.map((c) => (
                  <button key={c.id} type="button" onClick={() => setCoach(c.id)} aria-pressed={coach === c.id} className={chip(coach === c.id)}>
                    {c.id === meId ? "나" : c.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          <input value={note} maxLength={60} onChange={(e) => setNote(e.target.value)} placeholder="메모(선택) · 예: 다이어트 · 저녁반" aria-label="메모" className={input} />
          <button type="button" onClick={onSave} disabled={busy || !nameOk || phoneBad || !coachOk || !day} className={mainBtn}>
            {busy ? "적는 중" : !coachOk ? "맡은 코치님을 골라 주세요" : "적기"}
          </button>
        </div>
      </DrawerContent>
    </Drawer>
  );
};

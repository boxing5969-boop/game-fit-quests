/**
 * 🥊 대표선수단 「우리 팀」 · 성장 여정 카드 (2차 1단계 · 2026-12-10 16:36 대표님 「1단계진행하자」 · 문서 86)
 *   「결과가 아니라 마음과 복싱 실력의 성장」 — 출발선을 남겨 두고 대회 뒤(3단계) 같은 칸과 나란히 본다.
 *   ① 나의 목표 셋(이기기 대신 링에서 해낼 것 · 고를 수 있는 예시) ② 출발선 마음 체크(자신감 · 걱정 1~5)
 *   ③ 출발선 영상(첫 토요일 1분 30초 섀도 — 「내 영상」으로) ④ 153 PB(기록이 체력 출발선). 대회 신청한 회원만.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Check, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { BASE_QUESTIONS, GOAL_LEN, GOAL_MAX, GOAL_SUGGESTIONS, JOURNEY_COPY, JOURNEY_LINKS } from "@/data/team153Growth";
import { goalsToSave, journeyProgress, type Team153Baseline, type Team153Journey } from "@/lib/team153Growth";
import { shortDate } from "@/lib/team153";
import { useTeam153BaselineSet, useTeam153GoalsSet } from "@/services/team153Service";

const kstDay = (iso: string | null): string | null => {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return new Date(t + 9 * 3600_000).toISOString().slice(0, 10);
};

const StepHead = ({ n, title, done, lead }: { n: number; title: string; done: boolean; lead: string }) => (
  <div className="flex items-start gap-2.5">
    <span
      className={cn(
        "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-micro font-black",
        done ? "bg-emerald-50 text-emerald-600" : "bg-muted text-muted-foreground",
      )}
      aria-hidden
    >
      {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : n}
    </span>
    <span className="min-w-0">
      <span className="block text-label font-black text-foreground">{title}</span>
      <span className="block text-micro text-muted-foreground">{lead}</span>
    </span>
  </div>
);

// ── ① 나의 목표 셋 ────────────────────────────────────────────

const GoalsBlock = ({ goals, demo }: { goals: string[]; demo: boolean }) => {
  const save = useTeam153GoalsSet(demo);
  const [editing, setEditing] = useState(goals.length === 0);
  const [drafts, setDrafts] = useState<string[]>(() => Array.from({ length: GOAL_MAX }, (_, i) => goals[i] ?? ""));
  useEffect(() => {
    if (!editing) setDrafts(Array.from({ length: GOAL_MAX }, (_, i) => goals[i] ?? ""));
  }, [goals, editing]);

  const clean = goalsToSave(drafts);
  const dirty = clean.join("\n") !== goals.join("\n");
  const pick = (g: string) => {
    if (drafts.some((d) => d.trim() === g)) return;
    const i = drafts.findIndex((d) => d.trim() === "");
    if (i < 0) {
      toast("목표는 세 개까지예요");
      return;
    }
    setDrafts(drafts.map((d, k) => (k === i ? g : d)));
  };
  const onSave = () =>
    save.mutate(drafts, {
      onSuccess: (r) => {
        if (!r.ok) {
          toast.error(r.message);
          return;
        }
        toast.success(r.value.length > 0 ? "목표를 적어 뒀어요" : "목표를 비웠어요");
        setEditing(r.value.length === 0);
      },
      onError: (e) => toast.error(e.message),
    });

  return (
    <div className="space-y-2">
      <StepHead n={1} title={JOURNEY_COPY.goalsTitle} done={goals.length > 0} lead={JOURNEY_COPY.goalsLead} />
      {!editing ? (
        <div className="pl-8">
          <ol className="space-y-1">
            {goals.map((g, i) => (
              <li key={g} className="flex items-baseline gap-2 text-label text-foreground">
                <span className="text-micro font-black text-muted-foreground">{i + 1}</span>
                <span className="min-w-0 break-keep">{g}</span>
              </li>
            ))}
          </ol>
          <button type="button" onClick={() => setEditing(true)} className="mt-1.5 text-micro font-black text-primary">
            고치기
          </button>
        </div>
      ) : (
        <div className="space-y-2 pl-8">
          <div className="flex flex-wrap gap-1.5">
            {GOAL_SUGGESTIONS.map((g) => {
              const on = drafts.some((d) => d.trim() === g);
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => pick(g)}
                  aria-pressed={on}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-micro font-bold ring-1 transition-colors",
                    on ? "bg-foreground text-background ring-foreground" : "bg-background text-foreground ring-border",
                  )}
                >
                  {g}
                </button>
              );
            })}
          </div>
          {drafts.map((d, i) => (
            <input
              key={i}
              value={d}
              maxLength={GOAL_LEN}
              onChange={(e) => setDrafts(drafts.map((x, k) => (k === i ? e.target.value : x)))}
              placeholder={`목표 ${i + 1}`}
              aria-label={`목표 ${i + 1}`}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-label text-foreground outline-none focus:ring-2 focus:ring-primary/40"
            />
          ))}
          <div className="flex gap-2">
            {goals.length > 0 && (
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="flex-1 rounded-xl bg-muted px-3 py-2 text-label font-black text-foreground"
              >
                그대로 두기
              </button>
            )}
            <button
              type="button"
              disabled={!dirty || save.isPending}
              onClick={onSave}
              className="flex-1 rounded-xl bg-foreground px-3 py-2 text-label font-black text-background disabled:opacity-30"
            >
              저장
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// ── ② 출발선 마음 체크 ─────────────────────────────────────────

type BaseKey = (typeof BASE_QUESTIONS)[number]["key"];

const BaselineBlock = ({ baseline, open, demo }: { baseline: Team153Baseline | null; open: boolean; demo: boolean }) => {
  const save = useTeam153BaselineSet(demo);
  const [editing, setEditing] = useState(!baseline);
  const [vals, setVals] = useState<Record<BaseKey, number | null>>({ conf: baseline?.conf ?? null, worry: baseline?.worry ?? null });
  useEffect(() => {
    if (!editing) setVals({ conf: baseline?.conf ?? null, worry: baseline?.worry ?? null });
  }, [baseline, editing]);

  const ready = vals.conf !== null && vals.worry !== null;
  const day = kstDay(baseline?.at ?? null);
  const onSave = () => {
    if (vals.conf === null || vals.worry === null) return;
    save.mutate(
      { conf: vals.conf, worry: vals.worry },
      {
        onSuccess: (r) => {
          if (!r.ok) {
            toast.error(r.message);
            return;
          }
          toast.success("출발선을 남겼어요");
          setEditing(false);
        },
        onError: (e) => toast.error(e.message),
      },
    );
  };

  return (
    <div className="space-y-2">
      <StepHead n={2} title={JOURNEY_COPY.baseTitle} done={!!baseline} lead={JOURNEY_COPY.baseLead} />
      {!editing && baseline ? (
        <div className="pl-8">
          <p className="text-label text-foreground">
            자신감 <b className="font-black">{baseline.conf}</b>/5 · 걱정 <b className="font-black">{baseline.worry}</b>/5
          </p>
          {day && <p className="text-micro text-muted-foreground">{shortDate(day)}에 남겼어요</p>}
          {open && (
            <button type="button" onClick={() => setEditing(true)} className="mt-1.5 text-micro font-black text-primary">
              고치기
            </button>
          )}
        </div>
      ) : !open ? (
        <p className="pl-8 text-micro text-muted-foreground">대회 날부터는 출발선을 고칠 수 없어요</p>
      ) : (
        <div className="space-y-2.5 pl-8">
          {BASE_QUESTIONS.map((q) => (
            <div key={q.key}>
              <p className="text-micro font-black text-foreground">{q.label}</p>
              <div className="mt-1 grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={q.label}>
                {[1, 2, 3, 4, 5].map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={vals[q.key] === v}
                    onClick={() => setVals({ ...vals, [q.key]: v })}
                    className={cn(
                      "rounded-xl py-2 text-label font-black ring-1",
                      vals[q.key] === v ? "bg-foreground text-background ring-foreground" : "bg-background text-foreground ring-border",
                    )}
                  >
                    {v}
                  </button>
                ))}
              </div>
              <div className="mt-0.5 flex justify-between text-micro text-muted-foreground">
                <span>{q.low}</span>
                <span>{q.high}</span>
              </div>
            </div>
          ))}
          <div className="flex gap-2">
            {baseline && (
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="flex-1 rounded-xl bg-muted px-3 py-2 text-label font-black text-foreground"
              >
                그대로 두기
              </button>
            )}
            <button
              type="button"
              disabled={!ready || save.isPending}
              onClick={onSave}
              className="flex-1 rounded-xl bg-foreground px-3 py-2 text-label font-black text-background disabled:opacity-30"
            >
              저장
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// ── ③ ④ 바로가기 ──────────────────────────────────────────────

const LinkStep = ({ n, title, lead, to, label, demo }: { n: number; title: string; lead: string; to: string; label: string; demo: boolean }) => (
  <div className="space-y-1.5">
    <StepHead n={n} title={title} done={false} lead={lead} />
    <div className="pl-8">
      {demo ? (
        <button
          type="button"
          onClick={() => toast("예시 화면이라 열지 않아요")}
          className="inline-flex items-center gap-1 rounded-xl bg-muted px-3 py-1.5 text-micro font-black text-foreground"
        >
          {label}
          <ChevronRight className="h-3.5 w-3.5" aria-hidden />
        </button>
      ) : (
        <Link to={to} className="inline-flex items-center gap-1 rounded-xl bg-muted px-3 py-1.5 text-micro font-black text-foreground">
          {label}
          <ChevronRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      )}
    </div>
  </div>
);

interface Props {
  journey: Team153Journey | undefined;
  loading: boolean;
  demo: boolean;
}

const Team153Journey = ({ journey, loading, demo }: Props) => {
  if (loading) return <div className="h-40 animate-pulse rounded-card bg-muted" aria-hidden />;
  if (!journey?.on || !journey.canEdit) return null;
  const p = journeyProgress(journey);
  return (
    <section id="team153-journey" aria-label={JOURNEY_COPY.title} className="scroll-mt-4 space-y-3.5 rounded-card border border-border bg-card p-3.5 shadow-elev-1">
      <div>
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-body font-black text-foreground">{JOURNEY_COPY.title}</h2>
          <span className="text-micro font-bold text-muted-foreground">
            출발선 <span className="text-foreground">{p.done}</span>/{p.total}
          </span>
        </div>
        <p className="mt-0.5 text-micro leading-relaxed text-muted-foreground">{JOURNEY_COPY.lead}</p>
      </div>
      <GoalsBlock goals={journey.goals} demo={demo} />
      <BaselineBlock baseline={journey.baseline} open={journey.open} demo={demo} />
      <LinkStep n={3} title={JOURNEY_COPY.videoTitle} lead={JOURNEY_COPY.videoLead} to={JOURNEY_LINKS.video} label="내 영상 열기" demo={demo} />
      <LinkStep n={4} title={JOURNEY_COPY.pbTitle} lead={JOURNEY_COPY.pbLead} to={JOURNEY_LINKS.pb} label="153 PB 보기" demo={demo} />
    </section>
  );
};

export default Team153Journey;

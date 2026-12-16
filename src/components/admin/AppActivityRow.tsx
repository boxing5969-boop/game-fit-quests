/**
 * 「앱 현황」 칸 한 줄 — 누가 · 무엇 · 언제 · 진행 단계(신청 → 승인 → 브로제이) · 지금 상태 · 브로제이 단추
 *   (2026-12-16 대표님 「앱통해서 홀딩이나 결제를 하고 브로제이까지 완료된 사람들 … 직관적으로」 · 문서 75)
 *   글 · 상태는 lib/appActivity.ts — 이 파일은 그리기만. 줄을 누르면 회원 상세(수강권 칸).
 */
import { AlertCircle, Check, ChevronRight, Circle, Clock, Minus, type LucideIcon } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";
import { requestMemberPath } from "@/lib/memberRequestLabel";
import { branchShort, won, type ActButton, type ActRow, type BrojNowView, type StepState } from "@/lib/appActivity";
import type { BrojTone } from "@/lib/brojControl";

const TONE_TEXT: Record<BrojTone, string> = {
  ok: "text-primary",
  wait: "text-muted-foreground",
  warn: "text-amber-600",
  bad: "text-destructive",
  muted: "text-muted-foreground",
};

const TONE_PILL: Record<BrojTone, string> = {
  ok: "bg-primary/10 text-primary",
  wait: "bg-secondary text-secondary-foreground",
  warn: "bg-amber-500/15 text-amber-600",
  bad: "bg-destructive/10 text-destructive",
  muted: "bg-muted text-muted-foreground",
};

const STEP_CLS: Record<StepState, string> = {
  done: "bg-primary/10 text-primary",
  now: "bg-amber-500/15 text-amber-600",
  bad: "bg-destructive/10 text-destructive",
  skip: "bg-muted text-muted-foreground",
  wait: "border border-dashed border-border text-muted-foreground",
};

const STEP_ICON: Record<StepState, LucideIcon> = { done: Check, now: Clock, bad: AlertCircle, skip: Minus, wait: Circle };

/** 진행 단계 — ✓ 신청 ─ ⏱ 승인 ─ ○ 브로제이 */
export const ActivitySteps = ({ steps }: { steps: ActRow["steps"] }) => (
  <ol className="mt-2 flex flex-wrap items-center gap-y-1" aria-label="진행 단계">
    {steps.map((s, i) => {
      const Icon = STEP_ICON[s.state];
      return (
        <li key={`${s.label}-${i}`} className="flex items-center">
          {i > 0 && <span aria-hidden className={cn("mx-1 h-px w-3", s.state === "wait" || s.state === "skip" ? "bg-border" : "bg-primary/40")} />}
          <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-micro font-bold", STEP_CLS[s.state])}>
            <Icon className="h-3.5 w-3.5" aria-hidden /> {s.label}
          </span>
        </li>
      );
    })}
  </ol>
);

interface Props {
  row: ActRow;
  busy: string | null;
  onButton: (row: ActRow, b: ActButton) => void;
  /** 지점이 둘 이상일 때만 지점 이름을 붙인다 */
  showBranch: boolean;
  /** 2단계 — 브로제이 실제 상태(153OS 스냅숏) 한 줄 · 앱과 다르면 주황 */
  brojNow?: BrojNowView;
}

const AppActivityRow = ({ row: r, busy, onButton, showBranch, brojNow }: Props) => {
  const navigate = useNavigate();
  const to = r.userId ? (r.kind === "pay" ? `/manager/member/${r.userId}` : requestMemberPath(r.userId)) : null;
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-body font-black text-foreground">
            {r.name}
            {(r.sub || r.tail) && (
              <span className="ml-1.5 text-micro font-bold text-muted-foreground">
                {[r.sub, r.tail].filter(Boolean).join(" · ")}
              </span>
            )}
          </p>
          <p className="text-label font-bold text-foreground">{r.title}</p>
        </div>
        <div className="shrink-0 text-right">
          {r.amount != null && (
            <p className={cn("text-body font-black tabular-nums", r.struck ? "text-muted-foreground line-through" : "text-foreground")}>
              {won(r.amount)}
            </p>
          )}
          <span className={cn("inline-block rounded-full px-2 py-0.5 text-micro font-bold", TONE_PILL[r.badge.tone])}>{r.badge.label}</span>
        </div>
      </div>

      <ActivitySteps steps={r.steps} />

      <div className="mt-1.5 space-y-0.5">
        {r.lines.map((l, i) => (
          <p key={i} className="text-micro text-foreground">{l}</p>
        ))}
        <p className="flex items-center justify-between gap-2 text-micro text-muted-foreground">
          <span>
            {r.when}
            {showBranch && r.branch ? ` · ${branchShort(r.branch)}` : ""}
          </span>
          {to && <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />}
        </p>
        {r.broj && (
          <p className={cn("text-micro font-bold", TONE_TEXT[r.broj.tone])}>
            {r.broj.label}
            {r.broj.note && <span className="block font-normal text-muted-foreground">{r.broj.note}</span>}
          </p>
        )}
        {r.now && (
          <p className="text-micro text-foreground">
            <span className="font-bold">지금</span> · {r.now}
          </p>
        )}
        {brojNow && (
          <p className={cn("text-micro", brojNow.warn ? "text-amber-600" : "text-muted-foreground")}>
            <span className="font-bold">브로제이 지금</span> · {brojNow.line}
            {brojNow.warn && <span className="block font-bold">다른 곳: {brojNow.warn}</span>}
          </p>
        )}
      </div>
    </>
  );

  return (
    <li className="rounded-2xl bg-card p-3 shadow-elev-1">
      {to ? (
        <button
          type="button"
          onClick={() => navigate(to)}
          aria-label={`${r.name}님 회원 정보 보기`}
          className="block w-full text-left transition-transform active:scale-[0.99]"
        >
          {body}
        </button>
      ) : (
        body
      )}
      {r.buttons.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {r.buttons.map((b, i) => (
            <button
              key={b.label}
              type="button"
              onClick={() => onButton(r, b)}
              disabled={busy === `${r.key}:${b.label}`}
              className={cn(
                "min-h-[40px] flex-1 rounded-xl px-3 py-2 text-label font-bold active:scale-[0.98] disabled:opacity-60",
                i === 0 ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground",
              )}
            >
              {busy === `${r.key}:${b.label}` ? "처리 중..." : b.label}
            </button>
          ))}
        </div>
      )}
    </li>
  );
};

export default AppActivityRow;

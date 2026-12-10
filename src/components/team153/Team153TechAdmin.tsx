/**
 * 🥊 대표선수단 「운영」 탭 · 코치님 기술 (2차 1단계 · 2026-12-10 16:36 대표님 「1단계진행하자」 · 문서 86)
 *   코치님: 생체 때 쓸 기술 쓰기 · 고치기(고치면 다시 확인 대기) · 켜지기 전 지우기 — 한 사람 다섯 개까지.
 *   대표님 · 관리자: 확인 대기 기술 켜기 · 숨기기(켜면 대표선수 모두의 「기술」 탭에 보이고, 쓴 코치님께 알림).
 *   영상(10초 시범)은 2단계.
 */
import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { COACH_TECH_COPY, COACH_TECH_LIMITS } from "@/data/team153Growth";
import { TECH_STATUS_LABEL, type Team153Tech } from "@/lib/team153Growth";
import type { Team153DemoKind } from "@/lib/team153";
import { useTeam153TechDelete, useTeam153TechSave, useTeam153TechSet, useTeam153Techs, type TechDraft } from "@/services/team153Service";

const EMPTY: TechDraft = { id: null, title: "", why: "", drill: "", check: "" };

const field =
  "w-full rounded-xl border border-border bg-background px-3 py-2 text-label text-foreground outline-none focus:ring-2 focus:ring-primary/40";

const TechForm = ({ draft, setDraft, onSave, onCancel, pending }: {
  draft: TechDraft;
  setDraft: (d: TechDraft) => void;
  onSave: () => void;
  onCancel: () => void;
  pending: boolean;
}) => {
  const ready = draft.title.trim() !== "" && draft.why.trim() !== "" && draft.drill.trim() !== "";
  return (
    <div className="space-y-2">
      <input
        value={draft.title}
        maxLength={COACH_TECH_LIMITS.title}
        onChange={(e) => setDraft({ ...draft, title: e.target.value })}
        placeholder="기술 이름 (예: 잽으로 거리 재기)"
        aria-label="기술 이름"
        className={field}
      />
      <textarea
        value={draft.why}
        maxLength={COACH_TECH_LIMITS.why}
        onChange={(e) => setDraft({ ...draft, why: e.target.value })}
        placeholder="생체에서 통하는 까닭 한두 줄"
        aria-label="생체에서 통하는 까닭"
        rows={2}
        className={cn(field, "resize-none")}
      />
      <textarea
        value={draft.drill}
        maxLength={COACH_TECH_LIMITS.drill}
        onChange={(e) => setDraft({ ...draft, drill: e.target.value })}
        placeholder="연습 방법 (예: 섀도 1분: 잽 두 번 뒤 원투)"
        aria-label="연습 방법"
        rows={2}
        className={cn(field, "resize-none")}
      />
      <input
        value={draft.check}
        maxLength={COACH_TECH_LIMITS.check}
        onChange={(e) => setDraft({ ...draft, check: e.target.value })}
        placeholder="해냈다고 보는 기준 (빈칸이어도 돼요)"
        aria-label="해냈다고 보는 기준"
        className={field}
      />
      <div className="flex gap-2">
        {draft.id && (
          <button type="button" onClick={onCancel} className="flex-1 rounded-xl bg-muted px-3 py-2 text-label font-black text-foreground">
            그만 고치기
          </button>
        )}
        <button
          type="button"
          disabled={!ready || pending}
          onClick={onSave}
          className="flex-1 rounded-xl bg-foreground px-3 py-2 text-label font-black text-background disabled:opacity-30"
        >
          {draft.id ? "고친 내용 저장" : "기술 올리기"}
        </button>
      </div>
    </div>
  );
};

const statusClass = (s: Team153Tech["status"]) =>
  s === "live" ? "bg-emerald-50 text-emerald-700" : s === "hidden" ? "bg-muted text-muted-foreground" : "bg-amber-100 text-amber-700";

const Team153TechAdmin = ({ demo }: { demo: Team153DemoKind | null }) => {
  const techs = useTeam153Techs(true, demo);
  const save = useTeam153TechSave(!!demo);
  const setStatus = useTeam153TechSet(!!demo);
  const del = useTeam153TechDelete(!!demo);
  const [draft, setDraft] = useState<TechDraft>(EMPTY);
  const [armed, setArmed] = useState<string | null>(null);

  const data = techs.data;
  if (techs.isLoading) return <div className="h-40 animate-pulse rounded-card bg-muted" aria-hidden />;
  if (!data?.on || !data.canWrite) return null;
  const canApprove = data.canApprove;
  const list = data.techs.filter((t) => t.mine || canApprove);
  const waiting = list.filter((t) => t.status === "draft").length;

  const onSave = () =>
    save.mutate(draft, {
      onSuccess: (r) => {
        if (!r.ok) {
          toast.error(r.message);
          return;
        }
        toast.success(r.value.status === "live" ? "올렸어요 · 대표선수 모두에게 보여요" : "올렸어요 · 대표님이 확인하면 보여요");
        setDraft(EMPTY);
      },
      onError: (e) => toast.error(e.message),
    });

  const onStatus = (t: Team153Tech, status: Team153Tech["status"]) =>
    setStatus.mutate(
      { id: t.id, status },
      {
        onSuccess: (r) => (r.ok ? toast.success(status === "live" ? "켰어요 · 대표선수 모두에게 보여요" : "숨겼어요") : toast.error(r.message)),
        onError: (e) => toast.error(e.message),
      },
    );

  const onDelete = (t: Team153Tech) => {
    if (armed !== t.id) {
      setArmed(t.id);
      return;
    }
    del.mutate(t.id, {
      onSuccess: (r) => (r.ok ? toast.success("지웠어요") : toast.error(r.message)),
      onError: (e) => toast.error(e.message),
      onSettled: () => setArmed(null),
    });
  };

  return (
    <section aria-label={COACH_TECH_COPY.title} className="space-y-3 rounded-card border border-border bg-card p-3.5 shadow-elev-1">
      <div>
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-body font-black text-foreground">{COACH_TECH_COPY.title}</h2>
          {canApprove && waiting > 0 && <span className="text-micro font-black text-amber-700">확인 대기 {waiting}</span>}
        </div>
        <p className="mt-0.5 text-micro text-muted-foreground">{COACH_TECH_COPY.formLead}</p>
      </div>

      <TechForm draft={draft} setDraft={setDraft} onSave={onSave} onCancel={() => setDraft(EMPTY)} pending={save.isPending} />

      {list.length > 0 && (
        <ul className="divide-y divide-border">
          {list.map((t) => (
            <li key={t.id} className="py-2.5">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label font-black text-foreground">{t.title}</span>
                  <span className="block truncate text-micro text-muted-foreground">{t.mine ? "내가 쓴 기술" : `${t.authorName} 코치님`}</span>
                </span>
                <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-micro font-black", statusClass(t.status))}>{TECH_STATUS_LABEL[t.status]}</span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {canApprove && t.status !== "live" && (
                  <button type="button" onClick={() => onStatus(t, "live")} className="rounded-lg bg-foreground px-2.5 py-1 text-micro font-black text-background">
                    켜기
                  </button>
                )}
                {canApprove && t.status === "live" && (
                  <button type="button" onClick={() => onStatus(t, "hidden")} className="rounded-lg bg-muted px-2.5 py-1 text-micro font-black text-foreground">
                    숨기기
                  </button>
                )}
                {(t.mine || canApprove) && (
                  <button
                    type="button"
                    onClick={() => setDraft({ id: t.id, title: t.title, why: t.why, drill: t.drill, check: t.check ?? "" })}
                    className="rounded-lg bg-muted px-2.5 py-1 text-micro font-black text-foreground"
                  >
                    고치기
                  </button>
                )}
                {(canApprove || (t.mine && t.status !== "live")) && (
                  <button
                    type="button"
                    onClick={() => onDelete(t)}
                    className={cn("rounded-lg px-2.5 py-1 text-micro font-black", armed === t.id ? "bg-red-600 text-white" : "bg-muted text-foreground")}
                  >
                    {armed === t.id ? "한 번 더 누르면 지워요" : "지우기"}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default Team153TechAdmin;

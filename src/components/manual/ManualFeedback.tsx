/**
 * 💬 153 매뉴얼 — 피드백 (2026-12-04 대표님 「코치님들에게 피드백할수있는 기능 만들자 메뉴얼 탭에 코치님별로
 *   나 혹은 지점장님이 피드백 · 지점장은 코치님에게 피드백 할수있고」)
 *   같은 피드백함(coach_notes · 153 기준 「맞춤 피드백」)을 쓴다 — 받은 피드백은 어디서 보내도 한 곳에 모인다.
 *   · 받은 피드백(모두): 확인 · 한마디
 *   · 대표님 · 지점장님: 코치님별 줄(보낸 수 · 마지막 날 · 확인 안 한 수) → 「피드백 쓰기」(그 코치님만 골라 열림) · 보낸 피드백 보기
 *   보낼 수 있는 분은 서버가 정한다 — 지점장님 = 그 지점 코치님 · 대표님 = 코치님과 지점장님(coach_mind_state team · coach_note_send)
 */
import { useMemo, useState } from "react";
import { ChevronRight, PenLine } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { ReceivedNote, SentNote } from "@/lib/coachMind";
import { manualDate } from "@/lib/coachManual/progress";
import { useAckNote, useCoachMindState } from "@/services/coachMindService";
import { useManualBoard } from "@/services/coachManualService";
import { NotesList } from "@/components/coach153/CoachMindCards";
import { NoteComposeSheet, NoteReplySheet, NoteStatusSheet } from "@/components/coach153/CoachMindSheets";

export default function ManualFeedback({ reviewer }: { reviewer: boolean }) {
  const [branch, setBranch] = useState<string | null>(null);
  const q = useCoachMindState(branch);
  const md = q.data;
  // 대표님 지점 고르기 — 읽음 현황과 같은 지점 목록(서버 _strategy_scope)
  const boardQ = useManualBoard("book1", null, !!md?.hq);
  const branches = boardQ.data?.branches ?? [];
  const ack = useAckNote();
  const [replyNote, setReplyNote] = useState<ReceivedNote | null>(null);
  const [compose, setCompose] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<SentNote | null>(null);
  const [openPerson, setOpenPerson] = useState<string | null>(null);

  const team = useMemo(() => md?.team ?? [], [md]);
  const sent = useMemo(() => md?.sent ?? [], [md]);
  // 코치님마다 — 그분께 간 피드백(최근 10개 안에서)
  const rows = useMemo(
    () =>
      team
        .filter((t) => !!t.person?.user_id)
        .map((t) => {
          const id = t.person!.user_id;
          const mine = sent.filter((n) => n.items.some((i) => i.person?.user_id === id));
          const items = mine.map((n) => n.items.find((i) => i.person?.user_id === id)!);
          return { t, id, notes: mine, last: mine[0]?.created_at ?? null, unacked: items.filter((i) => !i.acked_at).length };
        }),
    [team, sent],
  );

  const onAck = (n: ReceivedNote) =>
    ack.mutate(
      { id: n.id },
      {
        onSuccess: () => toast.success("확인했어요 — 오늘 수업에서 한 가지만 해 봐요"),
        onError: (e) => toast.error((e as Error).message),
      },
    );

  if (q.isLoading) return <div className="h-40 animate-pulse rounded-2xl bg-card shadow-elev-1" aria-hidden />;
  if (q.isError || !md?.staff) {
    return (
      <p className="rounded-2xl bg-card px-5 py-8 text-center text-body text-muted-foreground shadow-elev-1">
        {q.isError ? (q.error as Error).message : "코치님 · 지점장님 · 대표님만 볼 수 있어요"}
      </p>
    );
  }
  const notes = md.notes ?? [];
  const canWrite = reviewer && !!md.can_direct;

  return (
    <div className="space-y-3">
      {notes.length > 0 ? (
        <>
          <p className="px-1 text-label font-bold text-muted-foreground">받은 피드백</p>
          <NotesList notes={notes} onAck={onAck} onReply={setReplyNote} ackPending={ack.isPending} />
        </>
      ) : (
        !canWrite && (
          <p className="rounded-2xl bg-card px-5 py-8 text-center text-body text-muted-foreground shadow-elev-1">
            아직 받은 피드백이 없어요 · 오면 알림으로 알려 드려요
          </p>
        )
      )}

      {canWrite && (
        <>
          {md.hq && branches.length > 1 && (
            <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
              {branches.map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBranch(b)}
                  className={cn(
                    "shrink-0 rounded-full border px-3 py-1.5 text-label font-bold active:scale-95",
                    b === md.branch ? "border-foreground bg-foreground text-background" : "border-border bg-background text-foreground",
                  )}
                >
                  {b}
                </button>
              ))}
            </div>
          )}
          <p className="px-1 text-label font-bold text-muted-foreground">
            {md.branch} · {md.hq ? "코치님 · 지점장님" : "코치님"}께 피드백
          </p>
          {rows.length === 0 ? (
            <p className="rounded-2xl bg-card px-5 py-8 text-center text-body text-muted-foreground shadow-elev-1">피드백을 보낼 분이 아직 없어요</p>
          ) : (
            <ul className="overflow-hidden rounded-2xl border bg-card">
              {rows.map((r) => (
                <li key={r.id} className="border-b border-border/70 last:border-b-0">
                  <div className="flex items-center gap-3 px-4 py-3.5">
                    <button
                      type="button"
                      onClick={() => setOpenPerson(openPerson === r.id ? null : r.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      aria-expanded={openPerson === r.id}
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary text-body font-black text-foreground">
                        {r.t.person!.name.slice(0, 1)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-1.5">
                          <span className="truncate text-body font-black text-foreground">{r.t.person!.name}</span>
                          <span className="shrink-0 text-label text-muted-foreground">{r.t.person!.title}</span>
                        </span>
                        <span className="mt-0.5 block text-label text-muted-foreground">
                          {r.notes.length === 0
                            ? "보낸 피드백 없음"
                            : `${r.notes.length}개 · 마지막 ${manualDate(r.last)}${r.unacked ? ` · 확인 전 ${r.unacked}` : ""}`}
                        </span>
                      </span>
                      {r.notes.length > 0 && (
                        <ChevronRight className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", openPerson === r.id && "rotate-90")} />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCompose(r.id)}
                      className="flex shrink-0 items-center gap-1 rounded-full bg-foreground px-3 py-2 text-label font-black text-background active:scale-95"
                    >
                      <PenLine className="h-3.5 w-3.5" />
                      쓰기
                    </button>
                  </div>
                  {openPerson === r.id && r.notes.length > 0 && (
                    <ul className="space-y-1.5 px-4 pb-3.5">
                      {r.notes.map((n) => {
                        const it = n.items.find((i) => i.person?.user_id === r.id)!;
                        return (
                          <li key={n.id}>
                            <button
                              type="button"
                              onClick={() => setStatusNote(n)}
                              className="flex w-full items-center gap-3 rounded-2xl bg-secondary/60 px-3.5 py-2.5 text-left active:scale-[0.99]"
                            >
                              <span className="min-w-0 flex-1 truncate text-body font-bold text-foreground">{n.title}</span>
                              <span className="shrink-0 text-label font-bold text-muted-foreground">
                                {manualDate(n.created_at)} · {it.acked_at ? "확인" : it.seen_at ? "읽음" : "안 읽음"}
                                {it.reply_at ? " · 한마디" : ""}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="px-1 text-label text-muted-foreground">
            쓰면 오삼코치가 기준으로 정리하고, 성향 카드가 있는 분께는 그분이 알아듣기 쉬운 말로 맞춰 보내요
          </p>
        </>
      )}

      <NoteComposeSheet
        open={!!compose}
        onClose={() => setCompose(null)}
        team={team}
        branch={md.branch ?? branch}
        ai={!!md.ai}
        preselect={compose ? [compose] : null}
      />
      <NoteStatusSheet open={!!statusNote} onClose={() => setStatusNote(null)} note={statusNote} canRemove={!!statusNote && (statusNote.mine || !!md.hq)} />
      <NoteReplySheet open={!!replyNote} onClose={() => setReplyNote(null)} note={replyNote} />
    </div>
  );
}

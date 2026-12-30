/**
 * 🥊 대표선수단 「모임 공지」 · 코치진만 보는 답 현황 (2026-12-30 · 문서 86)
 *   갈게요 · 못 가요 · 아직 — 사람마다 한마디, 앱 연결 전 · 알림 꺼짐 표시(그분들은 앱 알림이 휴대폰에 울리지 않는다).
 *   올린 코치님 · 대표님은 다시 알리기 · 공지 글 복사 · 고치기 · 모집 마감 · 모임 취소까지. 다른 코치님은 보기만.
 */
import { useState } from "react";
import { toast } from "sonner";
import { ChevronDown, Copy } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  meetBoard,
  meetPhase,
  meetShareText,
  nudgeWhy,
  sentText,
  shortBranch,
  type BoardRow,
  type MeetPerson,
  type MeetStatus,
  type TeamMeet,
} from "@/lib/team153Meet";
import type { Team153DemoKind } from "@/lib/team153";
import { useTeam153MeetNudge, useTeam153MeetSet, type MeetResult } from "@/services/team153MeetService";

const Group = ({ title, rows, tags }: { title: string; rows: readonly BoardRow[]; tags: boolean }) =>
  rows.length === 0 ? null : (
    <div>
      <p className="text-micro font-black text-muted-foreground">
        {title} {rows.length}
      </p>
      <ul className="mt-1 space-y-1">
        {rows.map(({ person: p, note, stale }) => (
          <li key={p.id} className="flex flex-wrap items-baseline gap-x-1.5 text-label text-foreground">
            <span className="font-bold">{p.name}</span>
            <span className="text-micro text-muted-foreground">{shortBranch(p.branch)}</span>
            {stale && <span className="text-micro font-bold text-amber-700">바뀌기 전에 답함</span>}
            {tags && !p.userId && <span className="text-micro font-bold text-red-600">앱 연결 전</span>}
            {tags && p.userId && !p.push && <span className="text-micro font-bold text-amber-700">알림 꺼짐</span>}
            {note && <span className="w-full text-micro text-foreground/80">「{note}」</span>}
          </li>
        ))}
      </ul>
    </div>
  );

const small = "rounded-lg px-2.5 py-1.5 text-micro font-black transition-transform active:scale-95 disabled:opacity-40";

interface Props {
  meet: TeamMeet;
  people: readonly MeetPerson[];
  demo: Team153DemoKind | null;
  onEdit: () => void;
}

const Team153MeetBoard = ({ meet: m, people, demo, onEdit }: Props) => {
  const [open, setOpen] = useState(false);
  const [armed, setArmed] = useState(false);
  const nudge = useTeam153MeetNudge(demo);
  const set = useTeam153MeetSet(demo);

  const board = meetBoard(m, people);
  const phase = meetPhase(m);
  const live = phase !== "canceled" && phase !== "past";
  const busy = nudge.isPending || set.isPending;
  const mute = board.none.filter((r) => !r.person.push).length;

  const said = (ok: (r: MeetResult) => void) => ({
    onSuccess: (r: MeetResult) => (r.ok ? ok(r) : void toast.error(r.message)),
    onError: (e: Error) => void toast.error(e.message),
  });
  const tell = (to: "none" | "yes", count: number) => {
    const why = nudgeWhy(m, to);
    if (why) toast(why);
    else nudge.mutate({ id: m.id, to, count }, said((r) => void (r.sent?.failed ? toast.error : toast.success)(r.sent ? sentText(r.sent) : "알렸어요")));
  };
  const change = (status: MeetStatus, ok: string) =>
    set.mutate(
      { id: m.id, status },
      said((r) => void (r.sent?.failed ? toast.warning : toast.success)(ok, status === "canceled" && r.sent ? { description: sentText(r.sent) } : undefined)),
    );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(meetShareText(m));
      toast.success("공지 글을 복사했어요", { description: "문자나 카톡에 붙여 넣으면 돼요" });
    } catch {
      toast.error("복사가 막혀 있어요");
    }
  };

  return (
    <div className="space-y-2.5 rounded-2xl bg-muted/50 p-3">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2 text-left">
        <span className="min-w-0 flex-1 text-label font-black text-foreground">
          갈게요 {board.yes.length} · 못 가요 {board.no.length} · 아직 {board.none.length}
        </span>
        <span className="text-micro font-bold text-muted-foreground">{open ? "접기" : "누가 답했나"}</span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
      </button>

      {open && (
        <div className="space-y-2.5">
          <Group title="갈게요" rows={board.yes} tags={false} />
          <Group title="못 가요" rows={board.no} tags={false} />
          <Group title="아직" rows={board.none} tags />
        </div>
      )}

      {live && mute > 0 && (
        <p className="text-micro leading-relaxed text-muted-foreground">
          답이 없는 분 중 {mute}명은 앱 알림이 닿지 않아요. 공지 글을 복사해 문자나 카톡으로 보내 주세요.
        </p>
      )}

      {live && (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={copy} className={cn(small, "flex items-center gap-1 bg-card text-foreground")}>
            <Copy className="h-3 w-3" aria-hidden />
            공지 글 복사
          </button>
          {m.canEdit && (
            <>
              {phase !== "closed" && board.askable > 0 && (
                <button type="button" disabled={busy} onClick={() => tell("none", board.askable)} className={cn(small, "bg-foreground text-background")}>
                  답 기다리는 {board.askable}명에게 알리기
                </button>
              )}
              {board.yes.length > 0 && (
                <button type="button" disabled={busy} onClick={() => tell("yes", board.yes.length)} className={cn(small, "bg-card text-foreground")}>
                  오기로 한 {board.yes.length}명에게 알리기
                </button>
              )}
              <button type="button" disabled={busy} onClick={onEdit} className={cn(small, "bg-card text-foreground")}>
                고치기
              </button>
              {m.status === "closed" ? (
                <button type="button" disabled={busy} onClick={() => change("open", "다시 모집해요")} className={cn(small, "bg-card text-foreground")}>
                  다시 모집
                </button>
              ) : (
                <button type="button" disabled={busy} onClick={() => change("closed", "모집을 마감했어요")} className={cn(small, "bg-card text-foreground")}>
                  모집 마감
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => (armed ? change("canceled", "모임을 취소했어요") : setArmed(true))}
                onBlur={() => setArmed(false)}
                className={cn(small, armed ? "bg-red-600 text-white" : "bg-card text-muted-foreground")}
              >
                {armed ? "한 번 더 누르면 취소하고 모두에게 알려요" : "모임 취소"}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default Team153MeetBoard;

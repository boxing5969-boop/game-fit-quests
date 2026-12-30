/**
 * 🥊 대표선수단 「모임 공지」 · 모임 한 장 (2026-12-30 · 문서 86)
 *   날짜 · 시간 · 장소 · 알릴 말 · 오는 사람 → 신청 회원은 「갈게요 · 못 가요」 + 코치님께 한마디(코치진만 본다).
 *   아직 안 눌렀을 때(민트)와 답한 뒤(검정 + 체크)가 한눈에 다르다. 답한 뒤 날짜 · 시간 · 장소가 바뀌면 다시 눌러 달라고 한다.
 *   코치진에게는 아래에 답 현황(Team153MeetBoard).
 */
import { useState } from "react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { md } from "@/lib/team153Band";
import type { Team153DemoKind } from "@/lib/team153";
import {
  MEET_LIMITS,
  answerStale,
  canSayYes,
  meetAuthor,
  meetDday,
  meetPhase,
  meetTime,
  meetYmd,
  type MeetAnswer,
  type MeetPerson,
  type MeetPhase,
  type TeamMeet,
} from "@/lib/team153Meet";
import { useTeam153MeetAnswer } from "@/services/team153MeetService";
import Team153MeetBoard from "@/components/team153/Team153MeetBoard";

const DOW = "일월화수목금토";

const PHASE_TAG: Partial<Record<MeetPhase, { text: string; cls: string }>> = {
  full: { text: "자리 참", cls: "bg-amber-100 text-amber-700" },
  closed: { text: "모집 마감", cls: "bg-muted text-muted-foreground" },
  canceled: { text: "취소됐어요", cls: "bg-red-50 text-red-600" },
  past: { text: "시작했어요", cls: "bg-muted text-muted-foreground" },
};

/** 갈게요 · 못 가요 + 코치님께 한마디 */
const Answer = ({ meet: m, demo }: { meet: TeamMeet; demo: Team153DemoKind | null }) => {
  const send = useTeam153MeetAnswer(demo);
  const [note, setNote] = useState<string | null>(null);
  const my = m.my;
  const stale = answerStale(my, m.movedAt);
  /** 지금도 맞는 내 답 — 바뀐 뒤라면 다시 고르기 전까지 없는 것으로 */
  const picked = stale ? null : (my?.answer ?? null);
  const yesOk = canSayYes(m);

  const answer = (a: MeetAnswer, text: string | null, ok: string) =>
    send.mutate(
      { id: m.id, answer: a, note: text },
      {
        onSuccess: (r) => {
          if (r.ok) {
            toast.success(ok);
            setNote(null);
          } else toast.error(r.message);
        },
        onError: (e) => toast.error(e.message),
      },
    );
  // 같은 단추를 다시 누르면 — 바뀐 모임에 다시 답할 때만 보낸다
  const press = (a: MeetAnswer) => {
    if (my?.answer === a && !stale) return;
    answer(a, my?.answer === a ? my.note : null, a === "yes" ? "갈게요로 답했어요" : "못 가요로 답했어요");
  };

  if (!my && !yesOk) {
    return <p className="rounded-xl bg-muted/60 px-3 py-2 text-label text-muted-foreground">오고 싶으면 코치님께 말해 주세요</p>;
  }

  const btn = (a: MeetAnswer) => (
    <button
      type="button"
      aria-pressed={picked === a}
      disabled={send.isPending || (a === "yes" && !yesOk)}
      onClick={() => press(a)}
      className={cn(
        "flex flex-1 items-center justify-center gap-1.5 rounded-2xl px-3 py-3 text-label font-black transition-transform active:scale-[0.98] disabled:opacity-40",
        picked === a
          ? "bg-foreground text-background"
          : picked
            ? "bg-muted text-muted-foreground"
            : a === "yes"
              ? "bg-primary text-primary-foreground"
              : "bg-muted text-foreground",
      )}
    >
      {picked === a && <Check className="h-4 w-4" strokeWidth={3} aria-hidden />}
      {a === "yes" ? "갈게요" : "못 가요"}
    </button>
  );

  return (
    <div className="space-y-2">
      {stale ? (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-label font-bold text-amber-700 ring-1 ring-amber-200">
          답한 뒤에 날짜나 장소가 바뀌었어요 · 다시 눌러 주세요
        </p>
      ) : (
        !picked && <p className="text-label font-black text-foreground">올 수 있나요?</p>
      )}
      <div className="flex gap-2">
        {btn("yes")}
        {btn("no")}
      </div>
      {my && !stale && note === null && (
        <button type="button" onClick={() => setNote(my.note ?? "")} className="text-micro font-bold text-primary underline-offset-2 hover:underline">
          {my.note ? `코치님께 남긴 말 「${my.note}」 고치기` : "코치님께 한마디 남기기"}
        </button>
      )}
      {my && !stale && note !== null && (
        <div className="space-y-1">
          <div className="flex gap-2">
            <input
              value={note}
              maxLength={MEET_LIMITS.note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={my.answer === "yes" ? "예) 10분 늦어요" : "예) 그날 시험이 있어요"}
              aria-label="코치님께 한마디"
              className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-2 text-body text-foreground outline-none focus:ring-2 focus:ring-primary/40"
            />
            <button
              type="button"
              disabled={send.isPending}
              onClick={() => answer(my.answer, note.trim() || null, note.trim() ? "코치님께 보냈어요" : "한마디를 지웠어요")}
              className="shrink-0 rounded-xl bg-foreground px-3.5 text-label font-black text-background disabled:opacity-40"
            >
              보내기
            </button>
          </div>
          <p className="text-micro text-muted-foreground">코치님만 봐요</p>
        </div>
      )}
    </div>
  );
};

interface Props {
  meet: TeamMeet;
  canAnswer: boolean;
  canWrite: boolean;
  people: readonly MeetPerson[];
  demo: Team153DemoKind | null;
  /** 알림 · 홈 카드에서 이 모임으로 왔다 */
  focus: boolean;
  onEdit: () => void;
}

const Team153MeetCard = ({ meet: m, canAnswer, canWrite, people, demo, focus, onEdit }: Props) => {
  const phase = meetPhase(m);
  const ymd = meetYmd(m.startsAt);
  const dday = meetDday(m);
  const tag = PHASE_TAG[phase];
  const off = phase === "canceled";

  return (
    <article
      id={`team153-meet-${m.id}`}
      aria-label={m.title}
      className={cn(
        "scroll-mt-4 space-y-3 rounded-card border bg-card p-3.5 shadow-elev-1",
        focus ? "border-primary ring-2 ring-primary/30" : "border-border",
      )}
    >
      <div className={cn("flex items-start gap-3", off && "opacity-60")}>
        <span className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-2xl bg-foreground text-center leading-none text-background">
          <span className="text-label font-black">{md(ymd)}</span>
          <span className="mt-1 text-micro font-bold">{DOW[new Date(`${ymd}T00:00:00Z`).getUTCDay()]}</span>
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="text-body font-black leading-snug text-foreground">{m.title}</h3>
            {tag && <span className={cn("rounded-full px-2 py-0.5 text-micro font-black", tag.cls)}>{tag.text}</span>}
          </div>
          <p className="text-label font-bold text-foreground">
            {meetTime(m.startsAt, m.endsAt)} · {m.place}
          </p>
          <p className="text-micro text-muted-foreground">{m.mine ? "내가 올린 모임" : `${meetAuthor(m)}이 올렸어요`}</p>
        </div>
        {dday && !off && <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-micro font-black text-foreground">{dday}</span>}
      </div>

      {m.body && <p className={cn("whitespace-pre-line break-words text-label leading-relaxed text-foreground/85", off && "opacity-60")}>{m.body}</p>}

      {!off && m.yes > 0 && (
        <div className="flex items-center gap-2">
          <span className="flex -space-x-2" aria-hidden>
            {m.going.slice(0, 5).map((g) => (
              <span key={g.userId} className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full bg-muted text-micro font-black text-muted-foreground ring-2 ring-card">
                {g.avatarUrl ? <img src={g.avatarUrl} alt="" className="h-full w-full object-cover" loading="lazy" /> : g.name.slice(0, 1)}
              </span>
            ))}
          </span>
          <p className="min-w-0 flex-1 text-micro text-muted-foreground">
            <span className="font-black text-foreground">
              갈게요 {m.yes}명{m.capacity !== null ? ` / 정원 ${m.capacity}명` : ""}
            </span>{" "}
            {m.going.map((g) => (g.me ? "나" : g.name)).join(" · ")}
          </p>
        </div>
      )}

      {canAnswer && !m.mine && !off && phase !== "past" && <Answer meet={m} demo={demo} />}
      {canWrite && <Team153MeetBoard meet={m} people={people} demo={demo} onEdit={onEdit} />}
    </article>
  );
};

export default Team153MeetCard;

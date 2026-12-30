/**
 * 🥊 대표선수단 「우리 팀」 맨 위 · 모임 공지 (2026-12-30 16:31 대표님 「앱에서 소통하자 … 대회 메뉴에 합동훈련 공지할테니 앱 설치하고
 *   알림 설정하라고 … 대회 메뉴에 코치님이 모임 공지 올릴수있는 기능 만들어줘」 · 문서 86)
 *   코치진: 「모임 올리기」 → 대회 신청 회원 모두에게 알림. 신청 회원: 갈게요 · 못 가요. 신청하지 않은 회원에게는 보이지 않는다.
 *   알림 링크 /team?meet=<id> 로 오면 그 모임으로 내려가 테두리로 알려 준다.
 */
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ChevronDown, Megaphone } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import PushOptInCard from "@/components/notifications/PushOptInCard";
import Team153MeetCard from "@/components/team153/Team153MeetCard";
import Team153MeetForm from "@/components/team153/Team153MeetForm";
import type { Team153DemoKind } from "@/lib/team153";
import { meetDraftOf, newMeetDraft, sentText, splitMeets, type MeetArgs, type MeetDraft, type TeamMeet } from "@/lib/team153Meet";
import { useTeam153MeetSave, useTeam153Meets } from "@/services/team153MeetService";

interface Props {
  demo: Team153DemoKind | null;
  /** 알림 · 홈 카드 · 일정에서 고른 모임 */
  focusId: string | null;
  eventDate: string | null;
  /** 볼 수 있는지 서버 답이 오기 전 — 신청 회원 · 코치진에게만 자리를 비워 둔다 */
  expect: boolean;
}

const Team153Meets = ({ demo, focusId, eventDate, expect }: Props) => {
  const { user } = useAuth();
  const { data, isLoading, error, refetch, isFetching } = useTeam153Meets(true, demo, true);
  const save = useTeam153MeetSave(demo);
  const [draft, setDraft] = useState<MeetDraft | null>(null);
  const [showPast, setShowPast] = useState(false);

  // 알림으로 온 모임으로 한 번만 내려간다(뒤에 새로 받을 때 화면이 다시 튀지 않게)
  const went = useRef<string | null>(null);
  const found = !!focusId && !!data?.meets.some((m) => m.id === focusId);
  useEffect(() => {
    if (!found || went.current === focusId) return;
    went.current = focusId;
    const t = window.setTimeout(
      () => document.getElementById(`team153-meet-${focusId}`)?.scrollIntoView({ behavior: "smooth", block: "start" }),
      80,
    );
    return () => window.clearTimeout(t);
  }, [found, focusId]);

  if (isLoading) return expect ? <div className="h-32 animate-pulse rounded-card bg-muted" aria-hidden /> : null;
  if (error && !data) {
    return !expect ? null : (
      <section aria-label="모임 공지" className="flex items-center gap-3 rounded-card border border-border bg-card p-3.5 shadow-elev-1">
        <p className="min-w-0 flex-1 text-label text-foreground">모임 공지를 불러오지 못했어요</p>
        <button
          type="button"
          disabled={isFetching}
          onClick={() => void refetch()}
          className="shrink-0 rounded-full bg-foreground px-3 py-1.5 text-micro font-black text-background disabled:opacity-40"
        >
          다시 받기
        </button>
      </section>
    );
  }
  if (!data?.on || !data.canSee) return null;

  const { upcoming, past } = splitMeets(data.meets);
  const onSave = (args: MeetArgs) =>
    save.mutate(
      { id: draft?.id ?? null, args },
      {
        onSuccess: (r) => {
          if (!r.ok) {
            toast.error(r.message);
            return;
          }
          // 글만 고친 것은 알림이 없다(0명) · 새로 올린 것은 0명이어도 알려 준다
          const tell = r.sent && (!draft?.id || r.sent.told > 0 || r.sent.failed) ? { description: sentText(r.sent) } : undefined;
          (r.sent?.failed ? toast.warning : toast.success)(draft?.id ? "고쳤어요" : "모임을 올렸어요", tell);
          setDraft(null);
        },
        onError: (e) => toast.error(e.message),
      },
    );

  const card = (m: TeamMeet) =>
    draft?.id === m.id ? (
      <Team153MeetForm
        key={m.id}
        draft={draft}
        setDraft={setDraft}
        old={m}
        people={data.people}
        myId={user?.id ?? null}
        eventDate={eventDate}
        pending={save.isPending}
        onSave={onSave}
        onCancel={() => setDraft(null)}
      />
    ) : (
      <Team153MeetCard
        key={m.id}
        meet={m}
        canAnswer={data.canAnswer}
        canWrite={data.canWrite}
        people={data.people}
        demo={demo}
        focus={m.id === focusId}
        onEdit={() => setDraft(meetDraftOf(m))}
      />
    );

  return (
    <section aria-label="모임 공지" className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="min-w-0">
          <h2 className="text-body font-black text-foreground">모임 공지</h2>
          <p className="text-micro text-muted-foreground">
            {data.canWrite ? "올리면 대회 신청 회원에게 알림이 가요" : "합동훈련 날짜와 장소가 여기에 올라와요"}
          </p>
        </div>
        {data.canWrite && !draft && (
          <button
            type="button"
            onClick={() => setDraft(newMeetDraft())}
            className="flex shrink-0 items-center gap-1.5 rounded-full bg-foreground px-3.5 py-2 text-label font-black text-background transition-transform active:scale-95"
          >
            <Megaphone className="h-4 w-4" aria-hidden />
            모임 올리기
          </button>
        )}
      </div>

      {data.canAnswer && !demo && <PushOptInCard variant="team" />}

      {draft && !draft.id && (
        <Team153MeetForm
          draft={draft}
          setDraft={setDraft}
          old={null}
          people={data.people}
          myId={user?.id ?? null}
          eventDate={eventDate}
          pending={save.isPending}
          onSave={onSave}
          onCancel={() => setDraft(null)}
        />
      )}

      {upcoming.map(card)}
      {upcoming.length === 0 && !draft && (
        <p className="rounded-card border border-dashed border-border bg-card px-3.5 py-5 text-center text-label text-muted-foreground">
          {data.canWrite ? "올라온 모임이 없어요 · 「모임 올리기」로 합동훈련을 알려 보세요" : "아직 올라온 모임이 없어요"}
        </p>
      )}

      {data.canWrite && past.length > 0 && (
        <>
          <button
            type="button"
            onClick={() => setShowPast(!showPast)}
            aria-expanded={showPast}
            className="flex w-full items-center justify-center gap-1 py-1 text-micro font-bold text-muted-foreground"
          >
            지난 모임 {past.length}
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showPast ? "rotate-180" : ""}`} aria-hidden />
          </button>
          {showPast && past.map(card)}
        </>
      )}
    </section>
  );
};

export default Team153Meets;

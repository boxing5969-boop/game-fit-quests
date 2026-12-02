/**
 * 🎥 회원 셀프 촬영 — 「훈련 영상」 [촬영] (2026-12-02 대표님 「셀프 촬영 만들어」 · docs/features/64-스파링-영상.md 「회원 셀프 촬영」)
 *
 *   · 스파링 = 오늘 같은 지점에 출석한 회원 고르기 → 상대 휴대폰에 「○○ 님이 스파링 영상 촬영을 요청했어요」 → 수락하면 바로 촬영
 *   · 미트 = 혼자 바로 시작 (코치님과 미트를 시작할 때)
 *   · 링 카메라는 늘 녹화 중이라 여기서는 시작 · 끝 시각만 남긴다 → 노트북이 그 시간만 잘라 두 사람 「내 영상」(비공개 · 30일)
 *   · 인증은 서버(sparvid_self_*): 오늘 출석 · 영상 동의(없으면 이 창에서 동의서) · 상대 수락 · 보호자 계정 아님
 *   · 상태는 SparringVideoEntry 가 한 번 불러 넘긴다(간격도 그쪽 — 촬영 · 기다림 중엔 3초)
 *   · 12-02 대표님 「미트트레이닝도 소리 동의서 받고 소리 나오게 해줘 그리고 코치님들도 검색가능하게 해줘」:
 *     우리 지점 코치님도 목록에(출석 없이 · 스파링 상대 · 미트 잡아 주는 코치님) · 미트 소리 동의(MittSoundRow) ·
 *     이번 영상에 소리가 들어갈지 미리 한 줄(mittAudioPreview — 나와 잡아 주는 코치님 모두 동의해야)
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, Loader2, Search, Video, X } from "lucide-react";
import { toast } from "sonner";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import { clockText } from "@/lib/boxingTimer";
import { cn } from "@/lib/utils";
import SparringConsentModal from "@/components/SparringConsentModal";
import MittSoundRow from "./MittSoundRow";
import {
  SELF_DEFAULTS,
  SELF_REST_SECS,
  SELF_ROUNDS,
  SELF_ROUND_SECS,
  consentFixable,
  UPLOAD_WAIT_TEXT,
  hhmmOf,
  kindLabel,
  matchLengthSec,
  mittAudioPreview,
  secondsLeft,
  selfLivePhase,
  selfPairLabel,
  selfRoundsLine,
} from "@/lib/sparringVideo";
import {
  selfCancel,
  selfEnd,
  selfRequest,
  selfRespond,
  useSelfPartners,
  type SelfCoach,
  type SelfIncoming,
  type SelfLive,
  type SelfStatus,
} from "@/services/sparringVideoService";

type Kind = "sparring" | "mitt";

const errText = (e: unknown) => (e instanceof Error && e.message ? e.message : "다시 눌러 주세요");
const secText = (s: number) => {
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m && r ? `${m}분 ${r}초` : m ? `${m}분` : `${r}초`;
};

const Card = ({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "primary" | "warn" }) => (
  <div
    className={cn(
      "rounded-2xl border p-4",
      tone === "primary" ? "border-primary/40 bg-primary/5" : tone === "warn" ? "border-amber-300 bg-amber-50" : "border-border bg-card",
    )}
  >
    {children}
  </div>
);

const Chips = <T extends number>({
  label,
  values,
  value,
  onPick,
  text,
}: {
  label: string;
  values: readonly T[];
  value: number;
  onPick: (v: T) => void;
  text: (v: T) => string;
}) => (
  <div>
    <p className="mb-1.5 text-label font-bold text-foreground">{label}</p>
    <div className="flex gap-2">
      {values.map((v) => (
        <button
          key={v}
          type="button"
          onClick={() => onPick(v)}
          className={cn(
            "h-10 min-w-0 flex-1 rounded-xl border text-label font-bold transition-all",
            value === v ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground",
          )}
        >
          {text(v)}
        </button>
      ))}
    </div>
  </div>
);

/** 고르기 한 줄 — 회원 · 코치님(코치 표시) */
const PersonRow = ({
  name,
  side,
  coach = false,
  on,
  onClick,
}: {
  name: string;
  side: string;
  coach?: boolean;
  on: boolean;
  onClick: () => void;
}) => (
  <li>
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition-all",
        on ? "border-primary bg-primary/10" : "border-border bg-card",
      )}
    >
      <span
        className={cn(
          "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border",
          on ? "border-primary bg-primary text-primary-foreground" : "border-border",
        )}
      >
        {on && <Check className="h-4 w-4" />}
      </span>
      <span className="min-w-0 flex-1 truncate text-body font-bold text-foreground">
        {name}
        {coach && <span className="ml-1.5 rounded-full bg-primary/10 px-2 py-0.5 text-micro font-bold text-primary">코치</span>}
      </span>
      <span className="shrink-0 text-label text-muted-foreground">{side}</span>
    </button>
  </li>
);

/** 촬영 중 — 큰 시계 하나 · 끝 */
const LiveCard = ({
  live,
  now,
  busy,
  onEnd,
}: {
  live: SelfLive;
  now: number;
  busy: boolean;
  onEnd: (cancel: boolean) => void;
}) => {
  const [askCancel, setAskCancel] = useState(false);
  const p = selfLivePhase(live, now);
  const label =
    p.kind === "over"
      ? "라운드 끝"
      : p.kind === "rest"
        ? "쉬는 시간"
        : live.rounds > 1 && p.round === live.rounds
          ? "마지막 라운드"
          : `${p.round}라운드`;
  return (
    <Card tone="primary">
      <p className="flex items-center gap-2 text-label font-bold text-foreground">
        <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", live.film_ok ? "animate-pulse bg-red-500" : "bg-muted-foreground")} aria-hidden />
        {live.film_ok ? "링 카메라가 찍고 있어요" : "영상 동의가 없어 이번엔 영상으로 남기지 않아요"}
      </p>
      <p className="mt-3 truncate text-heading text-foreground">{selfPairLabel(live.a_name, live.b_name)}</p>
      <p className="text-label text-muted-foreground">
        {kindLabel(live.kind)} · {selfRoundsLine(live.rounds, live.round_sec, live.rest_sec)}
      </p>
      {live.kind === "mitt" && live.film_ok && (
        <p className={cn("mt-1 text-label font-bold", live.audio ? "text-primary" : "text-muted-foreground")}>
          {live.audio ? "🔊 미트 소리도 함께 담겨요" : "소리 없이 찍어요"}
          {live.holder_name ? ` · 잡아 주는 ${live.holder_name}` : ""}
        </p>
      )}
      <div className="my-5 text-center">
        <p className="text-body font-bold text-primary">{label}</p>
        <p className="font-black tabular-nums text-foreground" style={{ fontSize: "4.5rem", lineHeight: 1.05 }}>
          {p.kind === "over" ? `+${clockText(p.overSec * 1000)}` : clockText(p.remainingSec * 1000)}
        </p>
        {p.kind === "over" && (
          <p className="mt-1 text-label text-muted-foreground">다 끝났으면 「끝」을 눌러 주세요 · 안 누르면 5분 뒤 저절로 끝나요</p>
        )}
      </div>
      {live.can_end ? (
        askCancel ? (
          <div className="space-y-2">
            <p className="text-center text-label text-foreground">이번 촬영을 취소할까요? 영상이 만들어지지 않아요</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setAskCancel(false)}
                className="h-12 rounded-2xl bg-secondary text-body font-bold text-foreground active:scale-[0.99] disabled:opacity-40"
              >
                아니요
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => onEnd(true)}
                className="h-12 rounded-2xl bg-destructive text-body font-bold text-destructive-foreground active:scale-[0.99] disabled:opacity-40"
              >
                네, 취소
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => onEnd(false)}
              className="h-14 w-full rounded-2xl bg-primary text-heading text-primary-foreground transition-all active:scale-[0.99] disabled:opacity-40"
            >
              {busy ? "끝내는 중…" : live.film_ok ? "끝 · 영상 만들기" : "끝"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setAskCancel(true)}
              className="h-10 w-full text-label font-bold text-muted-foreground disabled:opacity-40"
            >
              잘못 눌렀어요 · 영상 안 만들기
            </button>
          </div>
        )
      ) : (
        <p className="text-center text-label text-muted-foreground">코치님이 기록하고 있어요 · 끝은 코치님이 눌러요</p>
      )}
    </Card>
  );
};

/** 받은 요청 — 수락하면 바로 촬영 */
const IncomingCard = ({
  r,
  now,
  checkedIn,
  busy,
  onAnswer,
}: {
  r: SelfIncoming;
  now: number;
  checkedIn: boolean;
  busy: boolean;
  onAnswer: (accept: boolean) => void;
}) => {
  const left = secondsLeft(r.expires_at, now);
  return (
    <Card tone="primary">
      <p className="text-body font-bold text-foreground">🎥 {r.from_name} 님이 스파링 영상 촬영을 요청했어요</p>
      <p className="mt-0.5 text-label text-muted-foreground">{selfRoundsLine(r.rounds, r.round_sec, r.rest_sec)}</p>
      {left <= 0 ? (
        <p className="mt-3 text-label font-bold text-muted-foreground">답할 시간(3분)이 지났어요 · 다시 요청해 달라고 해 주세요</p>
      ) : (
        <>
          <p className="mt-3 text-label text-foreground">
            <span className="font-bold tabular-nums text-primary">{clockText(left * 1000)}</span> 안에 수락하면 바로 링 카메라가 찍어요
          </p>
          {!checkedIn && <p className="mt-1 text-label font-bold text-amber-700">출석 체크를 먼저 해 주세요</p>}
          <div className="mt-3 grid grid-cols-5 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => onAnswer(false)}
              className="col-span-2 h-12 rounded-2xl bg-secondary text-label font-bold text-foreground active:scale-[0.99] disabled:opacity-40"
            >
              이번엔 넘기기
            </button>
            <button
              type="button"
              disabled={busy || !checkedIn}
              onClick={() => onAnswer(true)}
              className="col-span-3 h-12 rounded-2xl bg-primary text-body font-bold text-primary-foreground active:scale-[0.99] disabled:opacity-40"
            >
              {busy ? "답하는 중…" : "수락하고 촬영 시작"}
            </button>
          </div>
        </>
      )}
    </Card>
  );
};

type Ended = { filmOk: boolean; pair: string; kind: Kind; byOther: boolean; cancelled: boolean };

const Body = ({
  status,
  loading,
  errorText,
  focusId,
  myName,
  defaultName,
  onRefresh,
  onClose,
  onOpenVideos,
}: {
  status: SelfStatus | undefined;
  loading: boolean;
  errorText: string | null;
  focusId: string | null;
  myName: string;
  defaultName: string;
  onRefresh: () => Promise<unknown>;
  onClose: () => void;
  onOpenVideos: () => void;
}) => {
  useModalDismiss(true, onClose, { back: true });
  const [kind, setKind] = useState<Kind>("sparring");
  const [rounds, setRounds] = useState(SELF_DEFAULTS.sparring.rounds);
  const [roundSec, setRoundSec] = useState(SELF_DEFAULTS.sparring.roundSec);
  const [restSec, setRestSec] = useState(SELF_DEFAULTS.sparring.restSec);
  const [partner, setPartner] = useState<{ user_id: string; name: string; coach?: boolean } | null>(null);
  const [holder, setHolder] = useState<SelfCoach | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [consent, setConsent] = useState<{ retry: (() => void) | null } | null>(null);
  const [ended, setEnded] = useState<Ended | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const s = status;
  // 내가 끝낸 촬영은 늦게 온 상태(아직 live)로 다시 살아나지 않게
  const endedIds = useRef<Set<string>>(new Set());
  const live = s?.live && !endedIds.current.has(s.live.id) ? s.live : null;
  const incoming = useMemo(() => {
    const list = s?.incoming ?? [];
    return focusId ? [...list].sort((a, b) => Number(b.id === focusId) - Number(a.id === focusId)) : list;
  }, [s?.incoming, focusId]);
  const outgoing = s?.outgoing ?? null;
  const waiting = outgoing?.status === "pending" ? outgoing : null;
  const answered = outgoing && (outgoing.status === "declined" || outgoing.status === "expired") ? outgoing : null;
  const checkedIn = !!s?.checked_in;
  const block = s?.my_block ?? null;
  // 받은 요청이 있으면 답하기에만 집중(넘기면 다시 고르기가 보인다)
  const setup = !!s?.available && !live && !waiting && checkedIn && !block && incoming.length === 0;

  const partnersQ = useSelfPartners(setup);
  const people = useMemo(() => partnersQ.data?.people ?? [], [partnersQ.data]);
  const coaches = useMemo(() => partnersQ.data?.coaches ?? [], [partnersQ.data]);
  const shown = useMemo(() => {
    const t = q.trim();
    return t ? people.filter((p) => p.name.includes(t)) : people;
  }, [people, q]);
  const shownCoaches = useMemo(() => {
    const t = q.trim();
    return t ? coaches.filter((c) => c.name.includes(t) || c.title.includes(t)) : coaches;
  }, [coaches, q]);
  const audioPreview = mittAudioPreview(s?.audio_me, holder);

  // 촬영 · 요청이 있을 때만 1초마다 시계
  const ticking = !!live || incoming.length > 0 || !!waiting;
  useEffect(() => {
    if (!ticking) return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [ticking]);

  // 상대가 끝을 눌렀거나 저절로 닫혔을 때도 「끝났어요」를 보여 준다
  const lastLive = useRef<SelfLive | null>(null);
  useEffect(() => {
    const prev = lastLive.current;
    lastLive.current = live;
    if (prev && !live && !endedIds.current.has(prev.id)) {
      setEnded((e) => e ?? { filmOk: prev.film_ok, pair: selfPairLabel(prev.a_name, prev.b_name), kind: prev.kind, byOther: true, cancelled: false });
    }
    if (live) setEnded(null);
  }, [live]);

  // 고른 상대 · 잡아 주는 코치님이 목록에서 빠지면 고르기를 푼다
  useEffect(() => {
    if (!partnersQ.data) return;
    if (partner && !people.some((p) => p.user_id === partner.user_id) && !coaches.some((c) => c.user_id === partner.user_id))
      setPartner(null);
    if (holder) {
      const now = coaches.find((c) => c.user_id === holder.user_id);
      if (!now) setHolder(null);
      else if (now.audio_ok !== holder.audio_ok) setHolder(now);
    }
  }, [partner, holder, partnersQ.data, people, coaches]);

  const pickKind = (k: Kind) => {
    setKind(k);
    setRounds(SELF_DEFAULTS[k].rounds);
    setRoundSec(SELF_DEFAULTS[k].roundSec);
    setRestSec(SELF_DEFAULTS[k].restSec);
  };

  const askConsent = (retry: (() => void) | null) => setConsent({ retry });

  const start = async () => {
    if (busy) return;
    if (kind === "sparring" && !partner) return;
    setBusy("start");
    try {
      const r = await selfRequest(kind, kind === "sparring" ? partner!.user_id : holder?.user_id ?? null, rounds, roundSec, restSec);
      if (!r.ok) askConsent(() => void start());
      else if (r.status === "live") {
        setEnded(null);
        toast.success("촬영 시작! 링 카메라가 찍고 있어요");
      } else toast.success(`${r.partner_name} 님에게 촬영 요청을 보냈어요`);
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
      await onRefresh();
    }
  };

  const answer = async (r: SelfIncoming, accept: boolean) => {
    if (busy) return;
    setBusy(r.id);
    try {
      const res = await selfRespond(r.id, accept);
      if (!res.ok && "need_consent" in res) askConsent(() => void answer(r, true));
      else if (!res.ok) toast.error("답할 시간(3분)이 지났어요 · 다시 요청해 달라고 해 주세요");
      else if (res.status === "live") {
        setEnded(null);
        toast.success("촬영 시작! 링 카메라가 찍고 있어요");
      } else toast.success("넘겼어요 · 다음에 같이 찍어요");
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
      await onRefresh();
    }
  };

  const cancelWaiting = async () => {
    if (!waiting || busy) return;
    setBusy("cancel");
    try {
      await selfCancel(waiting.id);
      toast.success("요청을 취소했어요");
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
      await onRefresh();
    }
  };

  const end = async (cancel: boolean) => {
    if (!live || busy) return;
    setBusy("end");
    const snap = live;
    try {
      const r = await selfEnd(snap.id, cancel);
      endedIds.current.add(snap.id); // 내가 끝냈다 — 「촬영이 끝났어요(상대)」로 보이지 않게
      setEnded({
        filmOk: !cancel && (r.film_ok ?? snap.film_ok),
        pair: selfPairLabel(snap.a_name, snap.b_name),
        kind: snap.kind,
        byOther: false,
        cancelled: cancel,
      });
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
      await onRefresh();
    }
  };

  const total = matchLengthSec(rounds, roundSec, rounds > 1 ? restSec : 0);
  const canStart = setup && !busy && (kind === "mitt" || !!partner);
  const waitLeft = waiting ? secondsLeft(waiting.expires_at, now) : 0;

  return (
    <div role="dialog" aria-modal="true" aria-label="영상 촬영" className="fixed inset-0 z-[124] flex flex-col bg-background">
      <div className="flex items-center gap-2 px-4 pb-2 pt-[calc(env(safe-area-inset-top)+12px)]">
        <Video className="h-5 w-5 shrink-0 text-primary" aria-hidden />
        <p className="min-w-0 flex-1 text-heading text-foreground">영상 촬영</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="닫기"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary text-foreground active:scale-95"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-6">
        {!s && loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-label text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> 불러오는 중…
          </div>
        ) : !s && errorText ? (
          <Card>
            <p className="text-body font-bold text-foreground">{errorText}</p>
            <button
              type="button"
              onClick={() => void onRefresh()}
              className="mt-3 h-11 w-full rounded-xl bg-secondary text-label font-bold text-foreground active:scale-[0.99]"
            >
              다시 불러오기
            </button>
          </Card>
        ) : !s?.available ? (
          <Card>
            <p className="text-body font-bold text-foreground">우리 지점에는 아직 링 카메라가 없어요</p>
            <p className="mt-1 text-label leading-relaxed text-muted-foreground">
              휴대폰으로 찍은 영상은 「+ 올리기」로 올리고 코치님 피드백을 받을 수 있어요
            </p>
          </Card>
        ) : live ? (
          <LiveCard live={live} now={now} busy={busy === "end"} onEnd={(c) => void end(c)} />
        ) : (
          <>
            {incoming.map((r) => (
              <IncomingCard key={r.id} r={r} now={now} checkedIn={checkedIn} busy={busy === r.id} onAnswer={(a) => void answer(r, a)} />
            ))}

            {ended && (
              <Card tone={ended.filmOk ? "primary" : "plain"}>
                <p className="text-body font-bold text-foreground">
                  {ended.cancelled ? "촬영을 취소했어요" : ended.byOther ? "촬영이 끝났어요" : "수고했어요!"}
                </p>
                <p className="mt-1 text-label leading-relaxed text-muted-foreground">
                  {ended.filmOk
                    ? `${ended.pair} · 노트북이 영상을 잘라 올리면 알림이 가요(${UPLOAD_WAIT_TEXT}) · ${ended.kind === "sparring" ? "두 사람 " : ""}「내 영상」에서 30일 동안 다시 봐요`
                    : "이번 촬영은 영상으로 남기지 않아요"}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEnded(null)}
                    className="h-11 rounded-xl bg-secondary text-label font-bold text-foreground active:scale-[0.99]"
                  >
                    한 번 더 찍기
                  </button>
                  <button
                    type="button"
                    onClick={onOpenVideos}
                    className="h-11 rounded-xl bg-primary text-label font-bold text-primary-foreground active:scale-[0.99]"
                  >
                    내 영상 열기
                  </button>
                </div>
              </Card>
            )}

            {ended ? null : waiting ? (
              <Card>
                <p className="text-body font-bold text-foreground">{waiting.partner_name} 님에게 촬영 요청을 보냈어요</p>
                {waitLeft > 0 ? (
                  <p className="mt-1 text-label text-muted-foreground">
                    상대 회원님이 수락하면 바로 찍기 시작해요 ·{" "}
                    <span className="font-bold tabular-nums text-primary">{clockText(waitLeft * 1000)}</span> 남음
                  </p>
                ) : (
                  <p className="mt-1 text-label text-muted-foreground">답이 없어요 · 다시 요청하거나 다른 회원님을 골라 주세요</p>
                )}
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => void cancelWaiting()}
                  className="mt-3 h-11 w-full rounded-xl bg-secondary text-label font-bold text-foreground active:scale-[0.99] disabled:opacity-40"
                >
                  {busy === "cancel" ? "취소하는 중…" : "요청 취소"}
                </button>
              </Card>
            ) : (
              <>
                {answered && (
                  <p className="rounded-2xl bg-secondary px-4 py-3 text-label text-foreground">
                    {answered.status === "declined"
                      ? `${answered.partner_name} 님이 이번 촬영은 넘겼어요`
                      : `${answered.partner_name} 님이 3분 안에 답하지 않았어요`}
                  </p>
                )}

                {!checkedIn ? (
                  <Card>
                    <p className="text-body font-bold text-foreground">오늘 출석한 뒤에 촬영할 수 있어요</p>
                    <p className="mt-1 text-label leading-relaxed text-muted-foreground">
                      체육관에 오면 출석 체크부터 해 주세요 · 같이 찍는 회원님도 오늘 출석해야 해요
                    </p>
                  </Card>
                ) : block ? (
                  <Card tone="warn">
                    <p className="text-body font-bold text-foreground">
                      {consentFixable(block) ? "영상 촬영 동의가 필요해요" : "만 14세 미만은 영상으로 남기지 않아요"}
                    </p>
                    <p className="mt-1 text-label leading-relaxed text-muted-foreground">
                      {consentFixable(block)
                        ? `지금: ${block} · 스파링 동의서에서 「영상 촬영」에 동의하면 바로 찍을 수 있어요`
                        : "스파링 · 미트는 그대로 하고 영상만 만들지 않아요"}
                    </p>
                    {consentFixable(block) && (
                      <button
                        type="button"
                        onClick={() => askConsent(null)}
                        className="mt-3 h-11 w-full rounded-xl bg-primary text-label font-bold text-primary-foreground active:scale-[0.99]"
                      >
                        동의서 쓰기
                      </button>
                    )}
                  </Card>
                ) : incoming.length > 0 ? null : (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      {(["sparring", "mitt"] as const).map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => pickKind(k)}
                          className={cn(
                            "rounded-2xl border p-3 text-left transition-all",
                            kind === k ? "border-primary bg-primary/10" : "border-border bg-card",
                          )}
                        >
                          <span className={cn("block text-body font-bold", kind === k ? "text-primary" : "text-foreground")}>
                            🥊 {kindLabel(k)}
                          </span>
                          <span className="block text-label text-muted-foreground">
                            {k === "sparring" ? "상대 회원님이 수락하면 시작" : "누르면 바로 시작"}
                          </span>
                        </button>
                      ))}
                    </div>

                    <div className="space-y-3 rounded-2xl border border-border bg-card p-3">
                      <Chips label="라운드" values={SELF_ROUNDS} value={rounds} onPick={setRounds} text={(v) => `${v}`} />
                      <Chips label="라운드 시간" values={SELF_ROUND_SECS} value={roundSec} onPick={setRoundSec} text={secText} />
                      {rounds > 1 && <Chips label="쉬는 시간" values={SELF_REST_SECS} value={restSec} onPick={setRestSec} text={secText} />}
                      <p className="text-label text-muted-foreground">
                        모두 <span className="font-bold text-foreground">{secText(total)}</span> 찍어요 · 일찍 끝나면 「끝」을 누르면 돼요
                      </p>
                    </div>

                    {(kind === "mitt" ? coaches.length : people.length + coaches.length) > 8 && (
                      <label className="flex h-11 items-center gap-2 rounded-xl border border-border bg-background px-3">
                        <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                        <input
                          value={q}
                          onChange={(e) => setQ(e.target.value)}
                          placeholder={kind === "mitt" ? "코치님 이름으로 찾기" : "이름으로 찾기 · 코치님도 찾을 수 있어요"}
                          className="min-w-0 flex-1 bg-transparent text-body text-foreground placeholder:text-muted-foreground focus:outline-none"
                        />
                      </label>
                    )}

                    {kind === "sparring" ? (
                      <div>
                        <p className="mb-1.5 text-label font-bold text-foreground">같이 찍을 사람 · 오늘 출석한 회원 · 우리 지점 코치님</p>
                        {partnersQ.isLoading ? (
                          <div className="h-14 animate-pulse rounded-2xl bg-muted" />
                        ) : partnersQ.isError ? (
                          <p className="rounded-2xl border border-dashed border-border p-4 text-center text-label text-muted-foreground">
                            {errText(partnersQ.error)}
                          </p>
                        ) : shown.length === 0 && shownCoaches.length === 0 ? (
                          <p className="rounded-2xl border border-dashed border-border p-4 text-center text-label leading-relaxed text-muted-foreground">
                            {people.length + coaches.length === 0 ? "오늘 출석한 다른 회원님이 아직 없어요" : "찾는 이름이 없어요"}
                          </p>
                        ) : (
                          <ul className="space-y-1.5">
                            {shownCoaches.map((c) => (
                              <PersonRow
                                key={c.user_id}
                                name={c.name}
                                side={`${c.title}`}
                                coach
                                on={partner?.user_id === c.user_id}
                                onClick={() => setPartner(partner?.user_id === c.user_id ? null : { user_id: c.user_id, name: c.name, coach: true })}
                              />
                            ))}
                            {shown.map((p) => (
                              <PersonRow
                                key={p.user_id}
                                name={p.name}
                                side={`${hhmmOf(p.checked_in_at)} 출석`}
                                on={partner?.user_id === p.user_id}
                                onClick={() => setPartner(partner?.user_id === p.user_id ? null : { user_id: p.user_id, name: p.name })}
                              />
                            ))}
                          </ul>
                        )}
                        <p className="mt-2 text-micro leading-relaxed text-muted-foreground">
                          상대 휴대폰에 요청이 가요 · 3분 안에 수락하면 바로 찍어요 · 상대도 영상 촬영에 동의해야 해요(코치님은 출석 없이 돼요)
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <p className="rounded-2xl bg-secondary px-4 py-3 text-label leading-relaxed text-foreground">
                          코치님과 미트를 시작할 때 눌러 주세요 · 누르는 순간부터 링 카메라 영상이 남아요
                        </p>
                        {/* 소리가 먼저(12-02 라이브 확인 — 코치님 목록 11줄 밑에 묻혀 있었다) · 코치님은 두 줄 칸으로 짧게 */}
                        <p className={cn("px-1 text-label font-bold", audioPreview.on ? "text-primary" : "text-muted-foreground")}>
                          {audioPreview.text}
                        </p>
                        <MittSoundRow />
                        {coaches.length > 0 && (
                          <div>
                            <p className="mb-1.5 text-label font-bold text-foreground">
                              잡아 주는 코치님 <span className="font-normal text-muted-foreground">· 고르면 코치님께도 알림이 가요(안 골라도 돼요)</span>
                            </p>
                            {shownCoaches.length === 0 ? (
                              <p className="rounded-2xl border border-dashed border-border p-3 text-center text-label text-muted-foreground">
                                찾는 이름이 없어요
                              </p>
                            ) : (
                              <div className="grid grid-cols-2 gap-1.5">
                                {shownCoaches.map((c) => {
                                  const on = holder?.user_id === c.user_id;
                                  return (
                                    <button
                                      key={c.user_id}
                                      type="button"
                                      aria-pressed={on}
                                      onClick={() => setHolder(on ? null : c)}
                                      className={cn(
                                        "flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-2 text-left transition-all",
                                        on ? "border-primary bg-primary/10" : "border-border bg-card",
                                      )}
                                    >
                                      {on && <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden />}
                                      <span className="min-w-0 flex-1 truncate text-label font-bold text-foreground">{c.name}</span>
                                      <span className="shrink-0 text-micro text-muted-foreground">{c.audio_ok ? "🔊" : c.title}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                            <p className="mt-1.5 text-micro text-muted-foreground">🔊 = 미트 소리에 동의한 코치님</p>
                          </div>
                        )}
                      </div>
                    )}
                    <p className="text-micro leading-relaxed text-muted-foreground">
                      영상은 나와 같이 나온 사람 · 우리 지점 코치님만 봐요 · 30일 뒤 저절로 지워져요 · 소리는 미트 영상에만(소리 동의한 분)
                      {myName ? ` · 제목은 「${kind === "sparring" ? `${myName} vs 상대` : `${myName} · 미트`}」로 보여요` : ""}
                    </p>
                  </>
                )}
              </>
            )}
          </>
        )}
      </div>

      {setup && !ended && (
        <div className="border-t border-border bg-background px-4 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-3">
          <button
            type="button"
            onClick={() => void start()}
            disabled={!canStart}
            className="h-14 w-full rounded-2xl bg-primary text-heading text-primary-foreground transition-all active:scale-[0.99] disabled:opacity-40"
          >
            {busy === "start"
              ? "보내는 중…"
              : kind === "mitt"
                ? holder
                  ? `${holder.name} 코치님과 미트 촬영 시작`
                  : "미트 촬영 시작"
                : partner
                  ? `${partner.name} ${partner.coach ? "코치님" : "님"}에게 촬영 요청`
                  : "같이 찍을 사람을 골라 주세요"}
          </button>
        </div>
      )}

      {consent && (
        <SparringConsentModal
          participantDefaultName={defaultName}
          onClose={() => setConsent(null)}
          onSigned={(row) => {
            const retry = consent.retry;
            setConsent(null);
            void onRefresh();
            if (row.video_ok && retry) retry();
            else if (!row.video_ok) toast.message("영상 촬영에 동의하면 찍을 수 있어요");
          }}
        />
      )}
    </div>
  );
};

const SelfRecordSheet = ({
  open,
  ...rest
}: {
  open: boolean;
  status: SelfStatus | undefined;
  loading: boolean;
  errorText: string | null;
  focusId: string | null;
  myName: string;
  defaultName: string;
  onRefresh: () => Promise<unknown>;
  onClose: () => void;
  onOpenVideos: () => void;
}) => {
  if (!open || typeof document === "undefined") return null;
  return createPortal(<Body {...rest} />, document.body);
};

export default SelfRecordSheet;

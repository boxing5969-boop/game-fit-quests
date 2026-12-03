/**
 * 🎥 링 영상 받기 — 「훈련 영상」 [받기] (docs/features/64-스파링-영상.md 「운동 끝나고 받기」)
 *
 *   2026-12-03 대표님 「스파링영상 회원님들이 폰을 꺼내서 한다는게 너무 불편할것같은데 … 계속 운동하거든 쉬는시간 건너뛸때도있고」
 *   → 「해줘 기존에 미트영상 촬영 혹은 스파링영상 촬영 선택할수있게 해주고」 · 「스파링소리도 넣자 모두동의하면 넣기 해서」:
 *   · 운동 중엔 폰을 꺼내지 않는다. 링 카메라는 늘 찍고, 노트북이 2분 조각마다 링 움직임을 올린다.
 *   · 끝나고 여기서 「미트 · 스파링」을 고르고 → 내 출석 시간 안에 링에서 움직인 덩어리를 열어 → 2분 칸을 골라 받는다(30분까지).
 *   · 미트 = 바로(잡아 준 코치님은 골라도 되고 안 골라도 됨) · 스파링 = 같이 한 사람이 한 번 확인(하루 안) —
 *     그 사람이 「같이 찍힌 영상 자동으로 받기」를 켜 두었으면 바로.
 *   · 노트북이 원본에서 그 시간만 잘라 두 사람 「내 영상」(비공개 · 30일). 소리는 같이 나온 사람이 모두 「영상 소리」를 켰을 때만.
 *   · 인증은 서버(sparvid_after_* · sparvid_self_respond): 출석 시간 안 · 원본이 남아 있는 구간 · 영상 동의 · 보호자 계정 아님.
 *   · 18:36 대표님 「예전처럼 수동으로 미트 영상 촬영 혹은 스파링 영상 촬영 처럼 수동으로도 촬영할수있게해줘」 → 위 칸 「지금 찍기 · 끝나고 받기」.
 *     지금 찍기 = 옛 라이브 촬영(sparvid_self_request · respond · end · cancel)을 라운드 고르기 없이: 미트는 누르면 바로 ·
 *     스파링은 오늘 출석한 상대가 3분 안에 수락하면 바로 · 「끝」을 누를 때까지(최대 30분 = 6 × 300초 · 쉬기 0 · LiveCard 는 지난 시간).
 *     고른 칸은 기기에 기억(rec-mode) · 코치님이 기록 중인 경기 · 옛 앱이 시작한 라운드 촬영도 LiveCard 가 그대로 보여 준다.
 *   · 상태(sparvid_self_status)는 SparringVideoEntry 가 불러 넘긴다 · 덩어리(sparvid_after_blocks)는 「끝나고 받기」를 연 동안 1분마다.
 *   · 전체 관리자는 서버가 코치님처럼 3일 내내 모든 구간을 준다(12-03 저녁 「관리자인나는 모든 영상을 볼수있게」).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, RefreshCw, Search, Video, X } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import { clockText } from "@/lib/boxingTimer";
import { cn } from "@/lib/utils";
import SparringConsentModal from "@/components/SparringConsentModal";
import MittSoundRow from "./MittSoundRow";
import {
  SELF_LIVE_MAX_MIN,
  SELF_LIVE_ROUNDS,
  SELF_LIVE_ROUND_SEC,
  UPLOAD_WAIT_TEXT,
  consentFixable,
  hhmmOf,
  kindLabel,
  mittAudioPreview,
  secondsLeft,
  selfIsContinuous,
  selfLivePhase,
  selfPairLabel,
  selfRoundsLine,
} from "@/lib/sparringVideo";
import {
  AFTER_MAX_SEC,
  afterChips,
  afterDefaultSel,
  afterPick,
  afterRange,
  afterSelCheck,
  afterStatusText,
  afterWhen,
  minutesText,
  sparAudioPreview,
  type AfterBlock,
  type AfterChip,
  type AfterItem,
  type AfterSel,
} from "@/lib/sparvidAfter";
import {
  SPARVID_KEY,
  afterRequest,
  selfCancel,
  selfEnd,
  selfRequest,
  selfRespond,
  setAfterAuto,
  useAfterBlocks,
  useAfterPartners,
  useSelfPartners,
  type AfterCoach,
  type SelfCoach,
  type SelfIncoming,
  type SelfLive,
  type SelfStatus,
} from "@/services/sparringVideoService";

type Kind = "sparring" | "mitt";
/** live = 지금 찍기(시작 · 끝) · after = 끝나고 받기(구간 고르기) */
type Mode = "live" | "after";

const MODE_KEY = "153sparvid.rec-mode";
const readMode = (): Mode => {
  try {
    return window.localStorage.getItem(MODE_KEY) === "live" ? "live" : "after";
  } catch {
    return "after";
  }
};
const saveMode = (m: Mode) => {
  try {
    window.localStorage.setItem(MODE_KEY, m);
  } catch {
    /* 저장이 안 되는 기기면 이번에만 */
  }
};

const errText = (e: unknown) => (e instanceof Error && e.message ? e.message : "다시 눌러 주세요");
const iso = (ms: number) => new Date(ms).toISOString();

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

/** 촬영 중 — 코치님이 기록하는 경기 · 「지금 찍기」(지난 시간) · 옛 앱이 시작한 라운드 촬영(라운드 시계) */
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
  const coach = live.started_via === "coach";
  // 「지금 찍기」 = 라운드 없이 끝 누를 때까지 — 코치님 기록처럼 지난 시간을 보여 준다
  const flow = !coach && selfIsContinuous(live);
  const p = selfLivePhase(live, now);
  const elapsed = Math.max(0, now - Date.parse(live.started_at));
  const label = coach
    ? "기록 중"
    : flow
      ? p.kind === "over"
        ? "최대 시간이 지났어요"
        : "찍는 중"
      : p.kind === "over"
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
        {kindLabel(live.kind)} · {coach ? `${hhmmOf(live.started_at)} 시작` : selfRoundsLine(live.rounds, live.round_sec, live.rest_sec)}
      </p>
      {live.film_ok && (
        <p className={cn("mt-1 text-label font-bold", live.audio ? "text-primary" : "text-muted-foreground")}>
          {live.audio ? "🔊 소리도 함께 담겨요" : "소리 없이 찍어요"}
          {live.holder_name ? ` · 잡아 주는 ${live.holder_name}` : ""}
        </p>
      )}
      <div className="my-5 text-center">
        <p className="text-body font-bold text-primary">{label}</p>
        <p className="font-black tabular-nums text-foreground" style={{ fontSize: "4.5rem", lineHeight: 1.05 }}>
          {coach || flow ? clockText(elapsed) : p.kind === "over" ? `+${clockText(p.overSec * 1000)}` : clockText(p.remainingSec * 1000)}
        </p>
        {flow && p.kind !== "over" && (
          <p className="mt-1 text-label text-muted-foreground">다 하면 「끝」을 눌러 주세요 · 쉬는 동안에도 그대로 찍어요</p>
        )}
        {!coach && p.kind === "over" && (
          <p className="mt-1 text-label text-muted-foreground">
            {flow ? "「끝」을 눌러 주세요 · 안 누르면 5분 뒤 저절로 끝나고 처음 30분이 영상이 돼요" : "다 끝났으면 「끝」을 눌러 주세요 · 안 누르면 5분 뒤 저절로 끝나요"}
          </p>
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

/** 「지금 찍기」 스파링 요청(3분) — 수락하면 바로 촬영 (옛 앱의 라운드 요청도 같은 카드) */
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

/** 운동 끝나고 받기 확인 요청 — 「○○ 님이 같이 찍힌 스파링 영상을 받으려고 해요」 */
const AfterIncomingCard = ({
  r,
  autoOn,
  busy,
  onAnswer,
}: {
  r: SelfIncoming;
  autoOn: boolean;
  busy: boolean;
  onAnswer: (accept: boolean, auto: boolean) => void;
}) => {
  const [auto, setAuto] = useState(false);
  const sec = r.start_at && r.end_at ? (Date.parse(r.end_at) - Date.parse(r.start_at)) / 1000 : 0;
  return (
    <Card tone="primary">
      <p className="text-body font-bold text-foreground">🎥 {r.from_name} 님이 같이 찍힌 스파링 영상을 받으려고 해요</p>
      {r.start_at && r.end_at && (
        <p className="mt-0.5 text-label text-muted-foreground">
          {afterWhen(r.start_at, r.end_at)} · {minutesText(sec)}
        </p>
      )}
      <p className="mt-2 text-label leading-relaxed text-foreground">
        확인하면 두 분 「내 영상」에 들어와요. 나와 같이 나온 사람 · 우리 지점 코치님만 봐요.
      </p>
      {!autoOn && (
        <label className="mt-3 flex items-center gap-2 text-label text-foreground">
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="h-5 w-5 accent-primary" />
          다음부터 묻지 않고 자동으로 받기
        </label>
      )}
      <div className="mt-3 grid grid-cols-5 gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => onAnswer(false, false)}
          className="col-span-2 h-12 rounded-2xl bg-secondary text-label font-bold text-foreground active:scale-[0.99] disabled:opacity-40"
        >
          이번엔 넘기기
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onAnswer(true, auto)}
          className="col-span-3 h-12 rounded-2xl bg-primary text-body font-bold text-primary-foreground active:scale-[0.99] disabled:opacity-40"
        >
          {busy ? "확인하는 중…" : "확인 · 같이 받기"}
        </button>
      </div>
    </Card>
  );
};

const LV_STRIP = ["bg-muted", "bg-primary/30", "bg-primary/55", "bg-primary/80"] as const;
/** 칸 아래 작은 막대 — 움직임 세기(조용한 칸은 회색 점) */
const LV_BAR = ["w-1.5 bg-muted-foreground/30", "w-3 bg-primary/40", "w-5 bg-primary/60", "w-7 bg-primary"] as const;

/** 2분 칸 — 처음 칸과 끝 칸을 누른다(막대가 길수록 링에서 많이 움직인 칸) · 고른 칸은 꽉 찬 색 */
const ChipGrid = ({ chips, sel, onPick }: { chips: AfterChip[]; sel: AfterSel; onPick: (i: number) => void }) => (
  <div className="grid grid-cols-5 gap-1.5">
    {chips.map((c) => {
      const on = !!sel && c.i >= sel.a && c.i <= sel.b;
      const edge = !!sel && (c.i === sel.a || c.i === sel.b);
      return (
        <button
          key={c.i}
          type="button"
          disabled={!!c.taken}
          aria-pressed={on}
          aria-label={`${c.label}${c.taken ? " 받은 칸" : ""}`}
          onClick={() => onPick(c.i)}
          className={cn(
            "flex h-12 flex-col items-center justify-center gap-1 rounded-xl border text-micro font-bold tabular-nums transition-all active:scale-95",
            c.taken
              ? "border-dashed border-border bg-secondary/40 text-muted-foreground"
              : on
                ? edge
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-primary bg-primary/75 text-primary-foreground"
                : "border-border bg-card text-foreground",
          )}
        >
          <span>{c.label}</span>
          {c.taken ? (
            <span className="font-medium">받음</span>
          ) : (
            <span className={cn("h-1 rounded-full", on ? "w-5 bg-primary-foreground/80" : LV_BAR[c.lv])} aria-hidden />
          )}
        </button>
      );
    })}
  </div>
);

/** 덩어리 한 줄 — 접힌 모습(시각 · 길이 · 움직임 띠) */
const BlockHead = ({ b, open }: { b: AfterBlock; open: boolean }) => {
  const sec = (Date.parse(b.end) - Date.parse(b.start)) / 1000;
  return (
    <>
      <div className="flex items-center gap-2">
        <span className={cn("min-w-0 flex-1 truncate text-body font-bold", open ? "text-primary" : "text-foreground")}>
          {afterWhen(b.start, b.end)}
        </span>
        <span className="shrink-0 text-label text-muted-foreground">{minutesText(sec)}</span>
      </div>
      <div className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {b.segs.map(([t, s, lv]) => (
          <span key={t} style={{ flexGrow: Math.max(1, s) }} className={cn("h-full", LV_STRIP[Math.max(0, Math.min(3, lv))])} />
        ))}
      </div>
    </>
  );
};

/** 받은 영상 한 줄 */
const AfterRow = ({ it, onOpenVideos }: { it: AfterItem; onOpenVideos: () => void }) => {
  const st = afterStatusText(it);
  const who = it.kind === "mitt" ? (it.holder_name ? `미트 · ${it.holder_name}` : "미트") : `스파링 · ${it.other_name ?? "상대"}`;
  return (
    <li className="flex items-center gap-2 rounded-2xl border border-border bg-card px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="truncate text-label font-bold text-foreground">
          {afterWhen(it.start_at, it.end_at)} · {who}
        </p>
        <p className={cn("truncate text-micro", st.tone === "ok" ? "text-primary" : st.tone === "wait" ? "text-foreground" : "text-muted-foreground")}>
          {st.text}
        </p>
      </div>
      {it.video_id && (
        <button
          type="button"
          onClick={onOpenVideos}
          className="h-9 shrink-0 rounded-full bg-primary px-3 text-micro font-bold text-primary-foreground active:scale-95"
        >
          보기
        </button>
      )}
    </li>
  );
};

type Ended = { filmOk: boolean; pair: string; kind: Kind; byOther: boolean; cancelled: boolean };
type Done = { kind: Kind; pending: boolean; auto: boolean; name: string | null; when: string; audio: boolean; filmOk: boolean };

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
  const qc = useQueryClient();
  const [kind, setKind] = useState<Kind>("sparring");
  const [mode, setModeState] = useState<Mode>(() => (status?.outgoing?.status === "pending" ? "live" : readMode()));
  const [livePartner, setLivePartner] = useState<{ user_id: string; name: string; coach?: boolean; audio_all?: boolean } | null>(null);
  const [liveHolder, setLiveHolder] = useState<SelfCoach | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [sel, setSel] = useState<AfterSel>(null);
  const [partner, setPartner] = useState<{ user_id: string; name: string; coach?: boolean; audio_all?: boolean } | null>(null);
  const [holder, setHolder] = useState<AfterCoach | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [consent, setConsent] = useState<{ retry: (() => void) | null } | null>(null);
  const [ended, setEnded] = useState<Ended | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const s = status;
  // 내가 끝낸 촬영은 늦게 온 상태(아직 live)로 다시 살아나지 않게
  const endedIds = useRef<Set<string>>(new Set());
  const live = s?.live && !endedIds.current.has(s.live.id) ? s.live : null;
  const incoming = useMemo(() => {
    const list = s?.incoming ?? [];
    return focusId ? [...list].sort((a, b) => Number(b.id === focusId) - Number(a.id === focusId)) : list;
  }, [s?.incoming, focusId]);
  const checkedIn = !!s?.checked_in;
  const block = s?.my_block ?? null;
  const autoOn = !!s?.auto_accept;
  const afterList = s?.after ?? [];
  const picking = !!s?.available && !live && !block && !done && !ended;
  const liveMode = mode === "live";
  // 「지금 찍기」 스파링 — 상대 수락을 기다리는 내 요청(3분)
  const waiting = s?.outgoing?.status === "pending" ? s.outgoing : null;
  const setMode = (m: Mode) => {
    setModeState(m);
    saveMode(m);
    setQ("");
  };

  const blocksQ = useAfterBlocks(!!s?.available && !live && !liveMode);
  const bd = blocksQ.data;
  const blocks = useMemo(() => bd?.blocks ?? [], [bd]);
  const mine = useMemo(() => bd?.mine ?? [], [bd]);
  const cur = blocks.find((b) => b.start === openKey) ?? blocks[0] ?? null;
  const chips = useMemo(() => (cur ? afterChips(cur, mine) : []), [cur, mine]);
  const range = afterRange(chips, sel);
  const check = afterSelCheck(chips, sel);
  const rangeIso = useMemo(
    () => (range && check.ok ? { start: iso(range.start), end: iso(range.end) } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 시작 · 끝 숫자만 보면 된다
    [range?.start, range?.end, check.ok],
  );
  const partnersQ = useAfterPartners(picking && !liveMode ? rangeIso : null);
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
  // 지금 찍기 — 오늘 출석한 회원 · 우리 지점 코치님(서버가 내 출석도 본다)
  const livePartnersQ = useSelfPartners(picking && liveMode && checkedIn);
  const livePeople = useMemo(() => livePartnersQ.data?.people ?? [], [livePartnersQ.data]);
  const liveCoaches = useMemo(() => livePartnersQ.data?.coaches ?? [], [livePartnersQ.data]);
  const liveShown = useMemo(() => {
    const t = q.trim();
    return t ? livePeople.filter((p) => p.name.includes(t)) : livePeople;
  }, [livePeople, q]);
  const liveShownCoaches = useMemo(() => {
    const t = q.trim();
    return t ? liveCoaches.filter((c) => c.name.includes(t) || c.title.includes(t)) : liveCoaches;
  }, [liveCoaches, q]);
  const audioPreview = liveMode
    ? kind === "mitt"
      ? mittAudioPreview(s?.audio_me, liveHolder)
      : sparAudioPreview(s?.audio_all_me, livePartner ? { name: livePartner.name, audio_all: livePartner.audio_all } : null)
    : kind === "mitt"
      ? mittAudioPreview(s?.audio_me, holder)
      : sparAudioPreview(s?.audio_all_me, partner ? { name: partner.name, audio_all: partner.audio_all } : null);

  // 덩어리를 바꾸거나 받은 구간이 늘면 고르기를 처음으로(30분 안이면 전체)
  const curKey = cur?.start ?? "";
  useEffect(() => {
    setSel(afterDefaultSel(chips));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 덩어리 · 받은 구간 수가 바뀔 때만
  }, [curKey, mine.length]);

  // 고른 사람이 목록에서 빠지면 풀기 · 소리 동의가 바뀌면 새 값으로
  useEffect(() => {
    if (!partnersQ.data) return;
    if (partner) {
      const p = people.find((x) => x.user_id === partner.user_id) ?? coaches.find((x) => x.user_id === partner.user_id);
      if (!p) setPartner(null);
      else if (!!p.audio_all !== !!partner.audio_all) setPartner({ ...partner, audio_all: !!p.audio_all });
    }
    if (holder) {
      const c = coaches.find((x) => x.user_id === holder.user_id);
      if (!c) setHolder(null);
      else if (c.audio_ok !== holder.audio_ok) setHolder(c);
    }
  }, [partner, holder, partnersQ.data, people, coaches]);

  // 지금 찍기 — 고른 사람이 오늘 목록에서 빠지면 풀기 · 소리 동의가 바뀌면 새 값으로
  useEffect(() => {
    if (!livePartnersQ.data) return;
    if (livePartner) {
      const p = livePeople.find((x) => x.user_id === livePartner.user_id) ?? liveCoaches.find((x) => x.user_id === livePartner.user_id);
      if (!p) setLivePartner(null);
      else if (!!p.audio_all !== !!livePartner.audio_all) setLivePartner({ ...livePartner, audio_all: !!p.audio_all });
    }
    if (liveHolder) {
      const c = liveCoaches.find((x) => x.user_id === liveHolder.user_id);
      if (!c) setLiveHolder(null);
      else if (c.audio_ok !== liveHolder.audio_ok) setLiveHolder(c);
    }
  }, [livePartner, liveHolder, livePartnersQ.data, livePeople, liveCoaches]);

  // 수락을 기다리는 요청이 있으면 「지금 찍기」 칸을 보여 준다(띠 「보기」로 들어왔을 때)
  const waitingId = waiting?.id ?? null;
  useEffect(() => {
    if (waitingId) setModeState("live");
  }, [waitingId]);

  // 촬영 중 · 3분 요청 · 수락 기다림이 있을 때만 1초 시계
  const ticking = !!live || !!waiting || incoming.some((r) => (r.mode ?? "live") === "live");
  useEffect(() => {
    if (!ticking) return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [ticking]);

  // 코치님이 끝냈거나 저절로 닫혔을 때도 「끝났어요」
  const lastLive = useRef<SelfLive | null>(null);
  useEffect(() => {
    const prev = lastLive.current;
    lastLive.current = live;
    if (prev && !live && !endedIds.current.has(prev.id)) {
      setEnded((e) => e ?? { filmOk: prev.film_ok, pair: selfPairLabel(prev.a_name, prev.b_name), kind: prev.kind, byOther: true, cancelled: false });
    }
    if (live) setEnded(null);
  }, [live]);

  const refreshAll = async () => {
    void qc.invalidateQueries({ queryKey: [...SPARVID_KEY, "after-blocks"] });
    await onRefresh();
  };
  const askConsent = (retry: (() => void) | null) => setConsent({ retry });

  const submit = async () => {
    if (!range || !check.ok || busy) return;
    if (kind === "sparring" && !partner) return;
    setBusy("send");
    try {
      const r = await afterRequest(kind, iso(range.start), iso(range.end), kind === "sparring" ? partner!.user_id : (holder?.user_id ?? null));
      if (!r.ok) {
        askConsent(() => void submit());
        return;
      }
      const when = r.when ?? afterWhen(range.start, range.end);
      if (r.status === "pending") {
        setDone({ kind, pending: true, auto: false, name: r.partner_name, when, audio: false, filmOk: true });
      } else {
        setDone({
          kind,
          pending: false,
          auto: !!r.auto,
          name: r.partner_name ?? holder?.name ?? null,
          when,
          audio: !!r.match.audio,
          filmOk: !!r.match.film_ok,
        });
      }
      setPartner(null);
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
      await refreshAll();
    }
  };

  const answerAfter = async (r: SelfIncoming, accept: boolean, auto: boolean) => {
    if (busy) return;
    setBusy(r.id);
    try {
      if (accept && auto) await setAfterAuto(true);
      const res = await selfRespond(r.id, accept);
      if (!res.ok && "need_consent" in res) askConsent(() => void answerAfter(r, true, false));
      else if (!res.ok) toast.error(res.status === "gone" ? "그 시간 링 영상 원본이 지워져서 만들 수 없어요" : "확인 시간(하루)이 지났어요");
      else if (res.status === "declined") toast.success("넘겼어요");
      else toast.success(`확인했어요 · 두 분 「내 영상」에 들어와요(${UPLOAD_WAIT_TEXT})`);
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
      await refreshAll();
    }
  };

  // 지금 찍기 — 미트는 바로 · 스파링은 상대에게 3분 요청(라운드 없이 끝 누를 때까지 · 최대 30분)
  const startLive = async () => {
    if (busy || !checkedIn || waiting) return;
    if (kind === "sparring" && !livePartner) return;
    setBusy("start");
    try {
      const r = await selfRequest(
        kind,
        kind === "sparring" ? livePartner!.user_id : (liveHolder?.user_id ?? null),
        SELF_LIVE_ROUNDS,
        SELF_LIVE_ROUND_SEC,
        0,
      );
      if (!r.ok) {
        askConsent(() => void startLive());
        return;
      }
      if (r.status === "live") {
        setEnded(null);
        toast.success("찍기 시작! 다 하면 「끝」을 눌러 주세요");
      } else {
        toast.success(`${r.partner_name} 님에게 보냈어요 · 3분 안에 수락하면 바로 찍어요`);
      }
      setLivePartner(null);
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
      await onRefresh();
    }
  };

  const cancelWait = async () => {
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

  // 받은 3분 촬영 요청(지금 찍기 · 옛 앱)
  const answerLive = async (r: SelfIncoming, accept: boolean) => {
    if (busy) return;
    setBusy(r.id);
    try {
      const res = await selfRespond(r.id, accept);
      if (!res.ok && "need_consent" in res) askConsent(() => void answerLive(r, true));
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

  const toggleAuto = async (on: boolean) => {
    if (busy) return;
    setBusy("auto");
    try {
      await setAfterAuto(on);
      toast.success(on ? "같이 찍힌 스파링 영상을 자동으로 받아요" : "자동 받기를 껐어요 · 다음부터 확인을 물어봐요");
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
      await refreshAll();
    }
  };

  const end = async (cancel: boolean) => {
    if (!live || busy) return;
    setBusy("end");
    const snap = live;
    try {
      const r = await selfEnd(snap.id, cancel);
      endedIds.current.add(snap.id);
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

  const canSend = picking && !liveMode && check.ok && !busy && (kind === "mitt" || !!partner);
  const canStart = picking && liveMode && checkedIn && !waiting && !busy && (kind === "mitt" || !!livePartner);
  const hasWindows = (bd?.windows?.length ?? 0) > 0 || !!bd?.staff;
  const waitLeft = waiting ? secondsLeft(waiting.expires_at, now) : 0;

  return (
    <div role="dialog" aria-modal="true" aria-label="링 영상 찍기 · 받기" className="fixed inset-0 z-[124] flex flex-col bg-background">
      <div className="flex items-center gap-2 px-4 pb-2 pt-[calc(env(safe-area-inset-top)+12px)]">
        <Video className="h-5 w-5 shrink-0 text-primary" aria-hidden />
        <p className="min-w-0 flex-1 text-heading text-foreground">링 영상 찍기 · 받기</p>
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
            {incoming.map((r) =>
              (r.mode ?? "live") === "after" ? (
                <AfterIncomingCard key={r.id} r={r} autoOn={autoOn} busy={busy === r.id} onAnswer={(a, au) => void answerAfter(r, a, au)} />
              ) : (
                <IncomingCard key={r.id} r={r} now={now} checkedIn={checkedIn} busy={busy === r.id} onAnswer={(a) => void answerLive(r, a)} />
              ),
            )}

            {waiting && (
              <Card tone="primary">
                <p className="text-body font-bold text-foreground">⏳ {waiting.partner_name} 님 수락을 기다려요</p>
                <p className="mt-1 text-label leading-relaxed text-muted-foreground">
                  {waitLeft > 0 ? (
                    <>
                      <span className="font-bold tabular-nums text-primary">{clockText(waitLeft * 1000)}</span> 안에 수락하면 바로 링 카메라가 찍어요 ·
                      상대 휴대폰에 알림이 갔어요
                    </>
                  ) : (
                    "답이 없어 요청이 곧 닫혀요 · 다시 보내 주세요"
                  )}
                </p>
                <button
                  type="button"
                  disabled={busy === "cancel"}
                  onClick={() => void cancelWait()}
                  className="mt-3 h-11 w-full rounded-xl bg-secondary text-label font-bold text-foreground active:scale-[0.99] disabled:opacity-40"
                >
                  {busy === "cancel" ? "취소하는 중…" : "요청 취소"}
                </button>
              </Card>
            )}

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
                    닫기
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

            {done && (
              <Card tone="primary">
                <p className="text-body font-bold text-foreground">{done.pending ? "확인을 보냈어요" : "받았어요!"}</p>
                <p className="mt-1 text-label leading-relaxed text-muted-foreground">
                  {done.when} · {kindLabel(done.kind)}
                  {done.name ? ` · ${done.name}` : ""}
                </p>
                <p className="mt-2 text-label leading-relaxed text-foreground">
                  {done.pending
                    ? `${done.name ?? "상대"} 님이 확인하면 두 분 「내 영상」에 들어와요 · 내일 이 시각까지 확인할 수 있어요`
                    : !done.filmOk
                      ? "영상 동의가 없는 분이 있어 영상으로 만들지 않아요"
                      : `${done.auto ? `${done.name} 님이 「자동으로 받기」를 켜 두셔서 바로 만들어요 · ` : ""}노트북이 잘라서 올리면 알림이 가요(${UPLOAD_WAIT_TEXT})${done.audio ? " · 🔊 소리도 담겨요" : ""}`}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDone(null)}
                    className="h-11 rounded-xl bg-secondary text-label font-bold text-foreground active:scale-[0.99]"
                  >
                    다른 구간 받기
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

            {block ? (
              <Card tone="warn">
                <p className="text-body font-bold text-foreground">
                  {consentFixable(block) ? "영상 촬영 동의가 필요해요" : "만 14세 미만은 영상으로 남기지 않아요"}
                </p>
                <p className="mt-1 text-label leading-relaxed text-muted-foreground">
                  {consentFixable(block)
                    ? `지금: ${block} · 스파링 동의서에서 「영상 촬영」에 동의하면 바로 받을 수 있어요`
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
            ) : picking ? (
              <>
                <div className="grid grid-cols-2 gap-1 rounded-full bg-secondary p-1" role="tablist" aria-label="찍기 · 받기">
                  {(
                    [
                      ["live", "지금 찍기"],
                      ["after", "끝나고 받기"],
                    ] as const
                  ).map(([m, label]) => (
                    <button
                      key={m}
                      type="button"
                      role="tab"
                      aria-selected={mode === m}
                      onClick={() => setMode(m)}
                      className={cn(
                        "h-10 rounded-full text-label font-bold transition-all",
                        mode === m ? "bg-card text-foreground shadow-elev-1" : "text-muted-foreground",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <p className="px-1 text-label leading-relaxed text-muted-foreground">
                  {liveMode
                    ? `지금 링에서 할 때 · 시작을 누르면 링 카메라가 찍고, 다 하면 「끝」을 눌러요(최대 ${SELF_LIVE_MAX_MIN}분)`
                    : "운동은 폰 없이 하세요 · 끝나고 여기서 내 운동 시간을 골라 받아요(오늘 · 어제 · 그제)"}
                </p>

                {!liveMode && afterList.length > 0 && (
                  <section>
                    <p className="mb-1.5 text-label font-bold text-foreground">받은 영상</p>
                    <ul className="space-y-1.5">
                      {afterList.map((it) => (
                        <AfterRow key={it.id} it={it} onOpenVideos={onOpenVideos} />
                      ))}
                    </ul>
                  </section>
                )}

                <div className="grid grid-cols-2 gap-2">
                  {(["sparring", "mitt"] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setKind(k)}
                      aria-pressed={kind === k}
                      className={cn(
                        "rounded-2xl border p-3 text-left transition-all",
                        kind === k ? "border-primary bg-primary/10" : "border-border bg-card",
                      )}
                    >
                      <span className={cn("block text-body font-bold", kind === k ? "text-primary" : "text-foreground")}>
                        🥊 {kindLabel(k)}
                      </span>
                      <span className="block text-label text-muted-foreground">
                        {liveMode
                          ? k === "sparring"
                            ? "상대가 수락하면 바로 찍어요"
                            : "누르면 바로 찍어요"
                          : k === "sparring"
                            ? "같이 한 분이 확인하면 두 분 영상"
                            : "고르면 바로 내 영상"}
                      </span>
                    </button>
                  ))}
                </div>

                {liveMode ? (
                  !checkedIn ? (
                    <Card tone="warn">
                      <p className="text-body font-bold text-foreground">오늘 출석 체크를 먼저 해 주세요</p>
                      <p className="mt-1 text-label leading-relaxed text-muted-foreground">
                        출석한 뒤에 링 카메라로 찍을 수 있어요 · 운동이 끝났으면 「끝나고 받기」에서 받아도 돼요
                      </p>
                    </Card>
                  ) : (
                    <section className="space-y-2">
                      <p className={cn("px-1 text-label font-bold", audioPreview.on ? "text-primary" : "text-muted-foreground")}>{audioPreview.text}</p>
                      <MittSoundRow />
                      {(livePeople.length + liveCoaches.length > 8 || q) && (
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
                      {livePartnersQ.isLoading ? (
                        <div className="h-14 animate-pulse rounded-2xl bg-muted" />
                      ) : livePartnersQ.isError ? (
                        <p className="rounded-2xl border border-dashed border-border p-4 text-center text-label text-muted-foreground">
                          {errText(livePartnersQ.error)}
                        </p>
                      ) : kind === "sparring" ? (
                        <div>
                          <p className="mb-1.5 text-label font-bold text-foreground">같이 찍을 사람 · 오늘 출석한 회원 · 우리 지점 코치님</p>
                          {liveShown.length === 0 && liveShownCoaches.length === 0 ? (
                            <p className="rounded-2xl border border-dashed border-border p-4 text-center text-label text-muted-foreground">
                              {livePeople.length + liveCoaches.length === 0 ? "오늘 출석한 다른 회원님이 아직 없어요" : "찾는 이름이 없어요"}
                            </p>
                          ) : (
                            <ul className="space-y-1.5">
                              {liveShownCoaches.map((c) => (
                                <PersonRow
                                  key={c.user_id}
                                  name={c.name}
                                  side={c.audio_all ? `🔊 ${c.title}` : c.title}
                                  coach
                                  on={livePartner?.user_id === c.user_id}
                                  onClick={() =>
                                    setLivePartner(
                                      livePartner?.user_id === c.user_id ? null : { user_id: c.user_id, name: c.name, coach: true, audio_all: !!c.audio_all },
                                    )
                                  }
                                />
                              ))}
                              {liveShown.map((p) => (
                                <PersonRow
                                  key={p.user_id}
                                  name={p.name}
                                  side={`${p.audio_all ? "🔊 " : ""}${hhmmOf(p.checked_in_at)} 출석`}
                                  on={livePartner?.user_id === p.user_id}
                                  onClick={() =>
                                    setLivePartner(livePartner?.user_id === p.user_id ? null : { user_id: p.user_id, name: p.name, audio_all: !!p.audio_all })
                                  }
                                />
                              ))}
                            </ul>
                          )}
                          <p className="mt-2 text-micro leading-relaxed text-muted-foreground">
                            상대 휴대폰에 알림이 가요 · 3분 안에 수락하면 바로 찍어요 · 🔊 = 영상 소리에 동의한 분
                          </p>
                        </div>
                      ) : (
                        liveCoaches.length > 0 && (
                          <div>
                            <p className="mb-1.5 text-label font-bold text-foreground">
                              잡아 주는 코치님 <span className="font-normal text-muted-foreground">· 안 골라도 돼요</span>
                            </p>
                            {liveShownCoaches.length === 0 ? (
                              <p className="rounded-2xl border border-dashed border-border p-3 text-center text-label text-muted-foreground">찾는 이름이 없어요</p>
                            ) : (
                              <div className="grid grid-cols-2 gap-1.5">
                                {liveShownCoaches.map((c) => {
                                  const on = liveHolder?.user_id === c.user_id;
                                  return (
                                    <button
                                      key={c.user_id}
                                      type="button"
                                      aria-pressed={on}
                                      onClick={() => setLiveHolder(on ? null : c)}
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
                            <p className="mt-1.5 text-micro text-muted-foreground">🔊 = 영상 소리에 동의한 코치님</p>
                          </div>
                        )
                      )}
                    </section>
                  )
                ) : (
                <>
                <section>
                  <div className="mb-1.5 flex items-center gap-2">
                    <p className="min-w-0 flex-1 text-label font-bold text-foreground">링에서 움직인 시간 · 내 출석 시간 안</p>
                    <button
                      type="button"
                      onClick={() => void blocksQ.refetch()}
                      aria-label="새로 불러오기"
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-foreground active:scale-95"
                    >
                      <RefreshCw className={cn("h-4 w-4", blocksQ.isFetching && "animate-spin")} />
                    </button>
                  </div>
                  {blocksQ.isLoading ? (
                    <div className="h-24 animate-pulse rounded-2xl bg-muted" />
                  ) : blocksQ.isError ? (
                    <p className="rounded-2xl border border-dashed border-border p-4 text-center text-label text-muted-foreground">
                      {errText(blocksQ.error)}
                    </p>
                  ) : !hasWindows ? (
                    <p className="rounded-2xl border border-dashed border-border p-4 text-center text-label leading-relaxed text-muted-foreground">
                      최근 3일 안에 출석한 기록이 없어요 · 출석 체크를 해야 내 운동 시간을 찾을 수 있어요
                    </p>
                  ) : blocks.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-border p-4 text-center text-label leading-relaxed text-muted-foreground">
                      출석한 시간에 링에서 움직임이 아직 없어요 · 링 카메라는 2분마다 기록해요 · 운동이 끝나고 1~2분 뒤에 다시 열어 주세요
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {blocks.map((b) => {
                        const open = cur?.start === b.start;
                        return (
                          <li key={b.start} className={cn("rounded-2xl border p-3", open ? "border-primary bg-primary/5" : "border-border bg-card")}>
                            {open ? (
                              <>
                                <BlockHead b={b} open />
                                <p className="mt-3 text-label text-foreground">
                                  {range ? (
                                    <>
                                      고른 구간 <span className="font-bold tabular-nums text-primary">{afterWhen(range.start, range.end).split(" ").pop()}</span> ·{" "}
                                      {minutesText(range.sec)}
                                    </>
                                  ) : (
                                    "내가 운동한 처음 칸과 끝 칸을 눌러 주세요"
                                  )}
                                </p>
                                <div className="mt-2">
                                  <ChipGrid chips={chips} sel={sel} onPick={(i) => setSel((v) => afterPick(v, i))} />
                                </div>
                                <p className={cn("mt-2 text-micro leading-relaxed", check.reason ? "font-bold text-amber-700" : "text-muted-foreground")}>
                                  {check.reason ?? `막대가 길수록 링에서 많이 움직인 칸이에요 · 한 칸 2분 · 한 번에 ${AFTER_MAX_SEC / 60}분까지`}
                                </p>
                              </>
                            ) : (
                              <button type="button" onClick={() => setOpenKey(b.start)} className="block w-full text-left active:scale-[0.99]">
                                <BlockHead b={b} open={false} />
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>

                {check.ok && (
                  <section className="space-y-2">
                    <p className={cn("px-1 text-label font-bold", audioPreview.on ? "text-primary" : "text-muted-foreground")}>{audioPreview.text}</p>
                    <MittSoundRow />
                    {(people.length + coaches.length > 8 || q) && (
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
                        <p className="mb-1.5 text-label font-bold text-foreground">같이 한 사람 · 그 시간에 출석한 회원 · 우리 지점 코치님</p>
                        {partnersQ.isLoading ? (
                          <div className="h-14 animate-pulse rounded-2xl bg-muted" />
                        ) : partnersQ.isError ? (
                          <p className="rounded-2xl border border-dashed border-border p-4 text-center text-label text-muted-foreground">
                            {errText(partnersQ.error)}
                          </p>
                        ) : shown.length === 0 && shownCoaches.length === 0 ? (
                          <p className="rounded-2xl border border-dashed border-border p-4 text-center text-label text-muted-foreground">
                            {people.length + coaches.length === 0 ? "그 시간에 출석한 다른 회원님이 없어요" : "찾는 이름이 없어요"}
                          </p>
                        ) : (
                          <ul className="space-y-1.5">
                            {shownCoaches.map((c) => (
                              <PersonRow
                                key={c.user_id}
                                name={c.name}
                                side={c.audio_all ? `🔊 ${c.title}` : c.title}
                                coach
                                on={partner?.user_id === c.user_id}
                                onClick={() =>
                                  setPartner(partner?.user_id === c.user_id ? null : { user_id: c.user_id, name: c.name, coach: true, audio_all: !!c.audio_all })
                                }
                              />
                            ))}
                            {shown.map((p) => (
                              <PersonRow
                                key={p.user_id}
                                name={p.name}
                                side={`${p.audio_all ? "🔊 " : ""}${hhmmOf(p.checked_in_at)} 출석`}
                                on={partner?.user_id === p.user_id}
                                onClick={() =>
                                  setPartner(partner?.user_id === p.user_id ? null : { user_id: p.user_id, name: p.name, audio_all: !!p.audio_all })
                                }
                              />
                            ))}
                          </ul>
                        )}
                        <p className="mt-2 text-micro leading-relaxed text-muted-foreground">
                          상대 휴대폰에 확인 알림이 가요 · 상대가 「자동으로 받기」를 켰으면 바로 만들어요 · 🔊 = 영상 소리에 동의한 분
                        </p>
                      </div>
                    ) : (
                      coaches.length > 0 && (
                        <div>
                          <p className="mb-1.5 text-label font-bold text-foreground">
                            잡아 준 코치님 <span className="font-normal text-muted-foreground">· 고르면 영상이 올라올 때 코치님께도 알림(안 골라도 돼요)</span>
                          </p>
                          {shownCoaches.length === 0 ? (
                            <p className="rounded-2xl border border-dashed border-border p-3 text-center text-label text-muted-foreground">찾는 이름이 없어요</p>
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
                          <p className="mt-1.5 text-micro text-muted-foreground">🔊 = 영상 소리에 동의한 코치님</p>
                        </div>
                      )
                    )}
                  </section>
                )}

                <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-body font-bold text-foreground">같이 찍힌 영상 자동으로 받기</p>
                    <p className="text-label leading-relaxed text-muted-foreground">
                      다른 회원님이 나와 같이 한 스파링 영상을 받으면 묻지 않고 나도 받아요
                    </p>
                  </div>
                  <Switch checked={autoOn} disabled={busy === "auto"} onCheckedChange={(v) => void toggleAuto(v)} aria-label="같이 찍힌 영상 자동으로 받기" />
                </div>
                </>
                )}

                <p className="text-micro leading-relaxed text-muted-foreground">
                  영상은 나와 같이 나온 사람 · 우리 지점 코치님만 봐요 · 30일 뒤 저절로 지워져요 · 소리는 같이 나온 사람이 모두 「영상 소리」를 켰을 때만
                  {myName ? ` · 제목은 「${kind === "sparring" ? `${myName} vs 상대` : `${myName} · 미트`}」로 보여요` : ""}
                </p>
              </>
            ) : null}
          </>
        )}
      </div>

      {picking && liveMode && checkedIn && !waiting && (
        <div className="border-t border-border bg-background px-4 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-3">
          <button
            type="button"
            onClick={() => void startLive()}
            disabled={!canStart}
            className="h-14 w-full rounded-2xl bg-primary text-heading text-primary-foreground transition-all active:scale-[0.99] disabled:opacity-40"
          >
            {busy === "start"
              ? "시작하는 중…"
              : kind === "mitt"
                ? "● 미트 찍기 시작"
                : livePartner
                  ? `${livePartner.name} ${livePartner.coach ? "코치님" : "님"}에게 찍기 요청`
                  : "같이 찍을 사람을 골라 주세요"}
          </button>
        </div>
      )}

      {picking && !liveMode && cur && check.ok && (
        <div className="border-t border-border bg-background px-4 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-3">
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!canSend}
            className="h-14 w-full rounded-2xl bg-primary text-heading text-primary-foreground transition-all active:scale-[0.99] disabled:opacity-40"
          >
            {busy === "send"
              ? "보내는 중…"
              : kind === "mitt"
                ? `미트 영상 받기 · ${range ? minutesText(range.sec) : ""}`
                : partner
                  ? `${partner.name} ${partner.coach ? "코치님" : "님"}과 영상 받기`
                  : "같이 한 사람을 골라 주세요"}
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
            else if (!row.video_ok) toast.message("영상 촬영에 동의하면 받을 수 있어요");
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

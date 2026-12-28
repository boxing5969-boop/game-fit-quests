/**
 * 🎥 링 영상 찍기 · 받기 — 「훈련 영상」 큰 단추 「● 지금 찍기」 · 「끝나고 받기」 (docs/features/64-스파링-영상.md)
 *
 *   2026-12-03 대표님 「스파링영상 회원님들이 폰을 꺼내서 한다는게 너무 불편할것같은데 … 계속 운동하거든 쉬는시간 건너뛸때도있고」
 *   → 「해줘 기존에 미트영상 촬영 혹은 스파링영상 촬영 선택할수있게 해주고」 · 「스파링소리도 넣자 모두동의하면 넣기 해서」:
 *   · 링 카메라는 늘 찍고, 노트북이 2분 조각마다 링 움직임을 올린다.
 *   · 18:36 「예전처럼 수동으로도 촬영할수있게」 → 위 칸 「지금 찍기 · 끝나고 받기」.
 *   · 19:42 「회원님들이나 코치님들이 간편하게 … ui직관적이고 간편해야해」 → 20:48 「해줘」(계획 1~6):
 *     - 지금 찍기 = 시작 · 끝 시각만(sparvid_live_start · end — 경기 표는 「끝」 때 서버가 만든다).
 *       미트는 「시작」 한 번 · 스파링은 상대만 고르면 바로(수락 기다림 없음) → 끝난 뒤 상대가 한 번 확인(하루) ·
 *       상대가 「자동으로 받기」를 켰거나 상대가 직접 「끝」을 눌렀으면 바로.
 *     - 끝나고 받기 = 2분 칸 대신 손잡이 두 개 시간 막대 · 처음엔 내 시간 안에서 가장 많이 움직인 10분.
 *     - 코치님 · 전체 관리자는 미트를 「누구 미트?」로 회원을 골라 그 회원 영상으로(지금 찍기 · 끝나고 받기 모두).
 *     - 소리 동의 · 자동 받기 · 설명은 맨 아래 「설정」에 접어 둔다.
 *     - 끝나고 받은 영상은 처음엔 「나만」(서버 _sparvid_rec_done) — 다른 회원이 같이 찍혔을 수 있어서.
 *   2026-12-22 대표님 「조금더 심플하고 쉽게 영상촬영하고 확인할수있도록하자」:
 *     - 첫 화면 = 큰 단추 둘 「미트 찍기」(회원은 누르면 바로) · 「스파링 찍기」(이름을 누르면 바로). 아래 「시작」 단추 · 위 두 칸 · 잡아 주는 코치님 고르기는 뺐다.
 *     - 「끝나고 받기」는 아래 한 줄로. 링 카메라가 꺼져 있으면(sparvid_ring_ready) 처음부터 「휴대폰으로 찍기」.
 *   · 상태(sparvid_self_status)는 SparringVideoEntry 가 불러 넘긴다 · 덩어리(sparvid_after_blocks)는 「끝나고 받기」를 연 동안 1분마다.
 *   · 코치님이 기록 중인 경기 · 옛 앱이 시작한 라운드 촬영 · 옛 3분 요청도 그대로 보여 준다(LiveCard · IncomingCard · 기다림 카드).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import * as SliderPrimitive from "@radix-ui/react-slider";
import { Check, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Loader2, RefreshCw, Search, Smartphone, Video, X } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import { clockText } from "@/lib/boxingTimer";
import { cn } from "@/lib/utils";
import SparringConsentModal from "@/components/SparringConsentModal";
import FilmConsentSheet, { AdultCheck, FilmPoints } from "./FilmConsentSheet";
import MittSoundRow from "./MittSoundRow";
import RingPowerButton from "./RingPowerButton";
import {
  SELF_LIVE_MAX_MIN,
  UPLOAD_WAIT_TEXT,
  consentFixable,
  hhmmOf,
  kindLabel,
  mittAudioPreview,
  readyAtText,
  secondsLeft,
  selfIsContinuous,
  selfLivePhase,
  selfPairLabel,
  selfRoundsLine,
} from "@/lib/sparringVideo";
import {
  AFTER_DEFAULT_SEC,
  AFTER_MAX_SEC,
  AFTER_STEP_SEC,
  afterBestSpan,
  afterSpanCheck,
  afterSpanMove,
  afterSpanRange,
  afterStatusText,
  afterTakenSpans,
  afterWhen,
  blockLenSec,
  minutesText,
  sparAudioPreview,
  type AfterBlock,
  type AfterItem,
  type AfterMine,
  type AfterSpan,
} from "@/lib/sparvidAfter";
import {
  SPARVID_KEY,
  afterMittFor,
  afterRequest,
  liveEnd,
  liveStart,
  selfCancel,
  selfEnd,
  selfRespond,
  setAfterAuto,
  setFilmConsent,
  useAfterBlocks,
  useAfterPartners,
  useFilmMy,
  useSelfPartners,
  type AfterCoach,
  type SelfCoach,
  type SelfIncoming,
  type SelfLive,
  type SelfStatus,
} from "@/services/sparringVideoService";

type Kind = "sparring" | "mitt";
/** live = 지금 찍기(시작 · 끝) · after = 끝나고 받기(구간 고르기) */
export type RecMode = "live" | "after";
type Pick = { user_id: string; name: string; coach?: boolean; audio_all?: boolean };
/** 코치님 「누구 미트?」 — user_id null = 나(코치님 본인 미트) */
type Target = { user_id: string | null; name: string };

const errText = (e: unknown) => (e instanceof Error && e.message ? e.message : "다시 눌러 주세요");
const iso = (ms: number) => new Date(ms).toISOString();
const hhmmMs = (ms: number) => hhmmOf(new Date(ms).toISOString());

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
  disabled = false,
  onClick,
}: {
  name: string;
  side: string;
  coach?: boolean;
  on: boolean;
  disabled?: boolean;
  onClick: () => void;
}) => (
  <li>
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={on}
      className={cn(
        "flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition-all disabled:opacity-45",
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

/** 찾기 칸 — 8명 넘으면 */
const SearchBox = ({ q, setQ, placeholder }: { q: string; setQ: (v: string) => void; placeholder: string }) => (
  <label className="flex h-11 items-center gap-2 rounded-xl border border-border bg-background px-3">
    <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
    <input
      value={q}
      onChange={(e) => setQ(e.target.value)}
      placeholder={placeholder}
      className="min-w-0 flex-1 bg-transparent text-body text-foreground placeholder:text-muted-foreground focus:outline-none"
    />
  </label>
);

/** 촬영 중 — 「지금 찍기」(지난 시간) · 코치님이 기록하는 경기 · 옛 앱이 시작한 라운드 촬영(라운드 시계) */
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
          <p className="mt-1 text-label text-muted-foreground">다 하면 「끝」을 눌러요 · 쉬는 동안에도 그대로 찍어요</p>
        )}
        {live.can_end && live.film_ok && (
          <p className="mt-2 text-label font-bold text-foreground">
            지금 끝내면 <span className="tabular-nums text-primary">{readyAtText(now, Math.min(1800, elapsed / 1000))}</span> 「내 영상」에서 봐요
          </p>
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

/** 옛 앱의 3분 스파링 요청 — 수락하면 바로 촬영 */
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

/** 스파링 영상 확인 요청(하루) — 끝나고 받기 · 지금 찍기로 같이 찍고 끝난 것 */
const AfterIncomingCard = ({
  r,
  autoOn,
  busy,
  consent,
  onAnswer,
}: {
  r: SelfIncoming;
  autoOn: boolean;
  busy: boolean;
  /** 아직 촬영 동의 전 — 이 카드의 단추 하나로 동의와 확인을 같이 한다(12-22) */
  consent: { needAdult: boolean } | null;
  onAnswer: (accept: boolean, auto: boolean, agree?: { adult: boolean }) => void;
}) => {
  const [auto, setAuto] = useState(false);
  const [adult, setAdult] = useState(false);
  const sec = r.start_at && r.end_at ? (Date.parse(r.end_at) - Date.parse(r.start_at)) / 1000 : 0;
  return (
    <Card tone="primary">
      <p className="text-body font-bold text-foreground">
        {r.origin === "live"
          ? `🎥 ${r.from_name} 님과 방금 같이 찍은 스파링 영상이에요`
          : `🎥 ${r.from_name} 님이 같이 찍힌 스파링 영상을 받으려고 해요`}
      </p>
      {r.start_at && r.end_at && (
        <p className="mt-0.5 text-label text-muted-foreground">
          {afterWhen(r.start_at, r.end_at)} · {minutesText(sec)}
        </p>
      )}
      <p className="mt-2 text-label leading-relaxed text-foreground">
        확인하면 두 분 「내 영상」에 들어와요.{consent ? "" : " 나와 같이 나온 사람 · 우리 지점 코치님만 봐요."}
      </p>
      {consent && (
        <div className="mt-2">
          <FilmPoints />
          {consent.needAdult && <AdultCheck checked={adult} onChange={setAdult} />}
        </div>
      )}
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
          disabled={busy || (!!consent?.needAdult && !adult)}
          onClick={() => onAnswer(true, auto, consent ? { adult } : undefined)}
          className="col-span-3 h-12 rounded-2xl bg-primary text-body font-bold text-primary-foreground active:scale-[0.99] disabled:opacity-40"
        >
          {busy ? "확인하는 중…" : consent ? "동의하고 같이 받기" : "확인 · 같이 받기"}
        </button>
      </div>
    </Card>
  );
};

const LV_STRIP = ["bg-muted-foreground/15", "bg-primary/30", "bg-primary/55", "bg-primary/80"] as const;
const lvOf = (lv: number) => LV_STRIP[Math.max(0, Math.min(3, Math.round(lv)))];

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
      {!open && (
        <div className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
          {b.segs.map(([t, s, lv]) => (
            <span key={t} style={{ flexGrow: Math.max(1, s) }} className={cn("h-full", lvOf(lv))} />
          ))}
        </div>
      )}
    </>
  );
};

/**
 * 시간 막대 — 움직임 띠 위에 손잡이 두 개(처음 · 끝) · 30초 단위 · 30분까지.
 * 진한 칸 = 링에서 많이 움직인 시간 · 빗금 = 이미 받은 구간.
 */
const SpanBar = ({
  block,
  mine,
  span,
  onChange,
}: {
  block: AfterBlock;
  mine: readonly AfterMine[];
  span: AfterSpan;
  onChange: (s: AfterSpan) => void;
}) => {
  const len = Math.max(1, blockLenSec(block));
  const s0 = Date.parse(block.start);
  const s0sec = Math.round(s0 / 1000);
  const taken = afterTakenSpans(block, mine);
  const value = span ? [span.a, span.b] : [0, Math.min(len, AFTER_DEFAULT_SEC)];
  const pct = (x: number) => `${Math.max(0, Math.min(100, (x / len) * 100))}%`;
  const at = (sec: number) => hhmmMs(s0 + sec * 1000);
  return (
    <div>
      <div className="relative h-16">
        <div className="absolute inset-x-0 top-2 h-12 overflow-hidden rounded-xl bg-muted" aria-hidden>
          {block.segs.map(([t, sec, lv]) => (
            <span
              key={t}
              className={cn("absolute top-0 h-full", lvOf(lv))}
              style={{ left: pct(t - s0sec), width: pct(Math.max(1, sec)) }}
            />
          ))}
          {taken.map((t) => (
            <span
              key={`${t.a}-${t.b}`}
              className="absolute top-0 h-full bg-foreground/30"
              style={{
                left: pct(t.a),
                width: pct(t.b - t.a),
                backgroundImage: "repeating-linear-gradient(135deg, transparent 0 6px, rgba(255,255,255,0.55) 6px 9px)",
              }}
            />
          ))}
        </div>
        <SliderPrimitive.Root
          className="absolute inset-0 flex touch-none select-none items-center"
          min={0}
          max={len}
          step={AFTER_STEP_SEC}
          minStepsBetweenThumbs={1}
          value={value}
          onValueChange={(v) => onChange(afterSpanMove(span, v, len))}
          aria-label="받을 구간"
        >
          <SliderPrimitive.Track className="relative h-16 w-full grow">
            <SliderPrimitive.Range className="absolute top-1 h-14 rounded-xl border-[3px] border-primary bg-primary/10" />
          </SliderPrimitive.Track>
          <SliderPrimitive.Thumb
            aria-label="처음"
            aria-valuetext={at(value[0])}
            className="flex h-16 w-6 items-center justify-center rounded-lg border-2 border-primary bg-background shadow-elev-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="h-6 w-0.5 rounded-full bg-primary" aria-hidden />
          </SliderPrimitive.Thumb>
          <SliderPrimitive.Thumb
            aria-label="끝"
            aria-valuetext={at(value[1])}
            className="flex h-16 w-6 items-center justify-center rounded-lg border-2 border-primary bg-background shadow-elev-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="h-6 w-0.5 rounded-full bg-primary" aria-hidden />
          </SliderPrimitive.Thumb>
        </SliderPrimitive.Root>
      </div>
      <div className="mt-1 flex justify-between text-micro tabular-nums text-muted-foreground">
        <span>{at(0)}</span>
        <span>{at(len)}</span>
      </div>
    </div>
  );
};

/**
 * 「사용법」 — 화면만 봐도 알 수 있게 만들고, 그래도 궁금하면 머리글 「사용법」으로(12-03 밤 대표님
 * 「처음에는 설명이 없어도 알정도로 쉽고 심플하게 그럼에도 설명도 해줘」).
 */
const HowTo = ({ staff, onClose }: { staff: boolean; onClose: () => void }) => {
  const steps = [
    {
      t: "「미트 찍기」 · 「스파링 찍기」 누르기",
      d: staff ? "이름을 누르면 링 카메라가 바로 찍어요" : "미트는 바로 · 스파링은 상대 이름을 누르면 링 카메라가 찍어요",
    },
    { t: "폰은 내려놓고 운동하기", d: "쉬는 동안에도 그대로 찍어요" },
    { t: "다 하면 「끝」", d: "몇 분 뒤 「내 영상」에 와요 · 볼 수 있는 시각을 알려 드리고, 다 되면 알림이 가요" },
  ];
  return (
    <Card>
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 text-body font-bold text-foreground">사용법</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="사용법 닫기"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-foreground active:scale-95"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <ol className="mt-3 space-y-3">
        {steps.map((s, i) => (
          <li key={s.t} className="flex gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-label font-black text-primary-foreground">
              {i + 1}
            </span>
            <span className="min-w-0">
              <span className="block text-body font-bold text-foreground">{s.t}</span>
              <span className="block text-label leading-relaxed text-muted-foreground">{s.d}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3 rounded-xl bg-secondary p-3 text-label leading-relaxed text-foreground">
        <span className="font-bold">운동 중에 폰을 안 꺼냈다면</span> 「끝나고 받기」에서 내 운동 시간을 손잡이로 맞춰 받아요(오늘 · 어제 · 그제)
      </p>
      <ul className="mt-3 space-y-1 text-micro leading-relaxed text-muted-foreground">
        <li>· 끝나고 받은 영상은 처음엔 나만 보여요 · 우리 지점에 보이려면 영상 화면에서 켜요</li>
        <li>· 스파링은 상대가 한 번 확인해요 · 「자동으로 받기」를 켠 분은 바로</li>
        <li>· 한 번에 30분까지 · 「끝」을 안 누르면 35분에 처음 30분으로 저절로 끝나요</li>
        <li>· 소리는 같이 나온 사람이 모두 「영상 소리」를 켰을 때만 · 영상은 30일 뒤 저절로 지워져요</li>
      </ul>
    </Card>
  );
};

/** 최근 영상 한 줄(이틀) — 끝나고 받기 · 지금 찍기 · 코치님이 보내 준 미트 */
const AfterRow = ({ it, onOpenVideos }: { it: AfterItem; onOpenVideos: () => void }) => {
  const st = afterStatusText(it);
  const who =
    it.kind === "mitt"
      ? it.origin === "coach"
        ? it.mine
          ? `미트 · ${it.other_name ?? "회원"} 님에게`
          : `미트 · ${it.holder_name ?? "코치님"}`
        : it.holder_name
          ? `미트 · ${it.holder_name}`
          : "미트"
      : `스파링 · ${it.other_name ?? "상대"}`;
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

type Ended = {
  filmOk: boolean;
  pair: string;
  kind: Kind;
  byOther: boolean;
  cancelled: boolean;
  /** 20초 안에 끝나 저절로 취소 */
  short?: boolean;
  /** 지금 찍기 스파링 — 상대 확인을 기다리는 중(상대 이름) */
  pendingName?: string | null;
  /** 코치님이 찍은 회원 미트(회원 이름) */
  forMember?: string | null;
  /** 지금 찍기 표시(끝은 상대가 눌렀을 수 있다) */
  mark?: boolean;
  /** 「21:45~21:49쯤」 — 「내 영상」에 오는 때 */
  readyAt?: string | null;
};
type Done = {
  kind: Kind;
  pending: boolean;
  auto: boolean;
  name: string | null;
  when: string;
  audio: boolean;
  filmOk: boolean;
  /** 코치님이 회원에게 보낸 미트(회원 이름) */
  forMember?: string | null;
  /** 「21:45~21:49쯤」 — 「내 영상」에 오는 때 */
  readyAt?: string | null;
};

/** 끝난 카드에 「21:45~21:49쯤 볼 수 있어요」를 크게 보이나 */
const endedEta = (e: Ended): boolean => !e.cancelled && e.filmOk && !e.pendingName && !!e.readyAt;

const endedText = (e: Ended): string => {
  if (e.cancelled) return e.short ? "20초 안에 끝나서 영상으로 만들지 않았어요 · 다시 시작해 주세요" : "이번 촬영은 영상으로 남기지 않아요";
  if (e.pendingName) return `${e.pendingName} 님이 확인하면 몇 분 뒤 두 분 「내 영상」에 들어와요 · 상대 휴대폰에 알림이 갔어요(내일 이 시각까지)`;
  if (!e.filmOk) return "영상 동의가 없는 분이 있어 이번엔 영상으로 남기지 않아요";
  if (e.forMember) return `${e.forMember} 님 「내 영상」에 들어가요 · 다 되면 ${e.forMember} 님께 알림이 가요`;
  if (e.byOther && e.mark) return "같이 찍은 분이 「끝」을 눌렀어요 · 「훈련 영상 › 내 영상」에 들어와요 · 확인할 일이 있으면 위에 보여요";
  if (!e.readyAt) return `${e.pair} · 노트북이 영상을 잘라 올리면 알림이 가요(${UPLOAD_WAIT_TEXT}) · 「내 영상」에서 30일 동안 다시 봐요`;
  return `「훈련 영상 › 내 영상」에 들어와요 · 다 되면 알림이 가요 · 30일 동안 다시 봐요`;
};

const Body = ({
  status,
  loading,
  errorText,
  focusId,
  initialMode,
  myName,
  defaultName,
  onRefresh,
  onClose,
  onOpenVideos,
  onPhone,
  ringReady,
}: {
  status: SelfStatus | undefined;
  loading: boolean;
  errorText: string | null;
  focusId: string | null;
  initialMode: RecMode | null;
  myName: string;
  defaultName: string;
  onRefresh: () => Promise<unknown>;
  onClose: () => void;
  onOpenVideos: () => void;
  /** 휴대폰으로 찍기(올리기 창) */
  onPhone: () => void;
  /** 링 카메라가 지금 찍고 있나 — 꺼져 있으면 휴대폰으로 안내 */
  ringReady: boolean;
}) => {
  useModalDismiss(true, onClose, { back: true });
  const qc = useQueryClient();
  const s = status;
  // 미트가 먼저 — 고를 사람 없이 「● 찍기 시작」 한 번이면 된다(12-03 밤 「촬영 버튼 누르고 촬영하고」)
  const [kind, setKindState] = useState<Kind>("mitt");
  const [mode, setModeState] = useState<RecMode>(initialMode ?? "live");
  // 지금 찍기 — 사람을 고르는 중인 칸(스파링 상대 · 코치님 「누구 미트?」). 이름을 누르면 바로 찍는다 (2026-12-22 「조금더 심플하고 쉽게」)
  const [choosing, setChoosing] = useState<Kind | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [span, setSpan] = useState<AfterSpan>(null);
  const [partner, setPartner] = useState<Pick | null>(null);
  const [holder, setHolder] = useState<AfterCoach | null>(null);
  const [afterTarget, setAfterTarget] = useState<Target | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [consent, setConsent] = useState<{ retry: (() => void) | null } | null>(null);
  const [ended, setEnded] = useState<Ended | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [askOff, setAskOff] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  // 내가 끝낸 촬영은 늦게 온 상태(아직 live)로 다시 살아나지 않게
  const endedIds = useRef<Set<string>>(new Set());
  const live = s?.live && !endedIds.current.has(s.live.id) ? s.live : null;
  const incoming = useMemo(() => {
    const list = s?.incoming ?? [];
    return focusId ? [...list].sort((a, b) => Number(b.id === focusId) - Number(a.id === focusId)) : list;
  }, [s?.incoming, focusId]);
  const checkedIn = !!s?.checked_in;
  // 코치님 · 전체 관리자 — 출석 없이 찍고, 미트는 「누구 미트?」
  const staff = !!s?.staff;
  const canLive = checkedIn || staff;
  // 영상 촬영 동의(12-22) — 만 18세 이상은 막지 않고, 찍기를 누를 때 「동의하고 찍기」 한 번. 18세 미만 · 옛 서버는 동의서 카드 그대로
  const filmQ = useFilmMy(!!s?.available);
  const film = filmQ.data ?? null;
  const quickConsent = consentFixable(s?.my_block) && !!film?.quick;
  const block = quickConsent ? null : (s?.my_block ?? null);
  const autoOn = !!s?.auto_accept;
  const afterList = s?.after ?? [];
  const picking = !!s?.available && !live && !block && !done && !ended;
  const liveMode = mode === "live";
  // 옛 앱 「지금 찍기」 스파링 — 상대 수락을 기다리는 요청(3분)
  const waiting = s?.outgoing?.status === "pending" ? s.outgoing : null;
  const setMode = (m: RecMode) => {
    setModeState(m);
    setChoosing(null);
    setQ("");
  };
  const setKind = (k: Kind) => {
    setKindState(k);
    setQ("");
  };

  const blocksQ = useAfterBlocks(!!s?.available && !live && !liveMode);
  const bd = blocksQ.data;
  const blocks = useMemo(() => bd?.blocks ?? [], [bd]);
  const mine = useMemo(() => bd?.mine ?? [], [bd]);
  const cur = blocks.find((b) => b.start === openKey) ?? blocks[0] ?? null;
  const range = cur ? afterSpanRange(cur, span) : null;
  const check = cur ? afterSpanCheck(cur, mine, span) : { ok: false, reason: null };
  const rangeIso = useMemo(
    () => (range && check.ok ? { start: iso(range.start), end: iso(range.end) } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 시작 · 끝 숫자만 보면 된다
    [range?.start, range?.end, check.ok],
  );
  const partnersQ = useAfterPartners(picking && !liveMode ? rangeIso : null);
  const people = useMemo(() => partnersQ.data?.people ?? [], [partnersQ.data]);
  const coaches = useMemo(() => partnersQ.data?.coaches ?? [], [partnersQ.data]);
  const match = (name: string) => !q.trim() || name.includes(q.trim());
  const shown = useMemo(() => people.filter((p) => !q.trim() || p.name.includes(q.trim())), [people, q]);
  const shownCoaches = useMemo(
    () => coaches.filter((c) => !q.trim() || c.name.includes(q.trim()) || c.title.includes(q.trim())),
    [coaches, q],
  );
  // 지금 찍기 — 오늘 출석한 회원 · 우리 지점 코치님(코치님은 출석 없이)
  const livePartnersQ = useSelfPartners(picking && liveMode && canLive && !!choosing);
  const livePeople = useMemo(() => livePartnersQ.data?.people ?? [], [livePartnersQ.data]);
  const liveCoaches = useMemo(() => livePartnersQ.data?.coaches ?? [], [livePartnersQ.data]);
  const liveShown = useMemo(() => livePeople.filter((p) => !q.trim() || p.name.includes(q.trim())), [livePeople, q]);
  const liveShownCoaches = useMemo(
    () => liveCoaches.filter((c) => !q.trim() || c.name.includes(q.trim()) || c.title.includes(q.trim())),
    [liveCoaches, q],
  );
  // 코치님이 회원 미트를 찍으면 소리는 그 회원도 동의했을 때만(회원 미트 소리 동의는 목록에 없어 서버가 정한다)
  const staffTarget = liveMode ? null : afterTarget;
  // 12-04 링 소리 스위치(서버 app_settings sparvid_ring_audio · 처음엔 꺼짐)가 꺼진 지점 — 소리 줄 · 🔊 표시를 다 숨긴다
  const ringAudio = s?.ring_audio !== false;
  const audioPreview = !ringAudio
    ? { on: false, text: "소리 없이 와요 · 지금은 링 영상에 소리를 넣지 않아요" }
    : kind === "mitt" && staff && staffTarget?.user_id
      ? s?.audio_me
        ? { on: false, text: `${staffTarget.name} 님도 「영상 소리」를 켰으면 미트 소리도 담겨요` }
        : mittAudioPreview(false, null)
      : kind === "mitt"
        ? mittAudioPreview(s?.audio_me, staff || liveMode ? null : holder)
        : sparAudioPreview(s?.audio_all_me, partner ? { name: partner.name, audio_all: partner.audio_all } : null);

  // 덩어리를 바꾸거나 받은 구간이 늘면 처음 구간을 다시(가장 많이 움직인 10분)
  const curKey = cur?.start ?? "";
  useEffect(() => {
    setSpan(cur ? afterBestSpan(cur, mine) : null);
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
    if (afterTarget?.user_id && !people.some((x) => x.user_id === afterTarget.user_id)) setAfterTarget(null);
  }, [partner, holder, afterTarget, partnersQ.data, people, coaches]);

  // 수락을 기다리는 옛 요청이 있으면 「지금 찍기」 칸을 보여 준다(띠 「보기」로 들어왔을 때)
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

  // 상대 · 코치님이 끝냈거나 저절로 닫혔을 때도 「끝났어요」
  const lastLive = useRef<SelfLive | null>(null);
  useEffect(() => {
    const prev = lastLive.current;
    lastLive.current = live;
    if (prev && !live && !endedIds.current.has(prev.id)) {
      setEnded(
        (e) =>
          e ?? {
            filmOk: prev.film_ok,
            pair: selfPairLabel(prev.a_name, prev.b_name),
            kind: prev.kind,
            byOther: true,
            cancelled: false,
            mark: prev.source === "mark",
            readyAt: readyAtText(Date.now(), Math.min(1800, (Date.now() - Date.parse(prev.started_at)) / 1000)),
          },
      );
    }
    if (live) setEnded(null);
  }, [live]);

  const refreshAll = async () => {
    void qc.invalidateQueries({ queryKey: [...SPARVID_KEY, "after-blocks"] });
    await onRefresh();
  };
  const askConsent = (retry: (() => void) | null) => setConsent({ retry });
  const filmOff = async () => {
    setBusy("film-off");
    try {
      const r = await setFilmConsent(false);
      toast.success(r.removed > 0 ? `촬영 동의를 거뒀어요 · 영상 ${r.removed}개를 지웠어요` : "촬영 동의를 거뒀어요");
      setAskOff(false);
      void qc.invalidateQueries({ queryKey: SPARVID_KEY });
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
      await refreshAll();
    }
  };

  // 끝나고 받기 — 미트(나 · 코치님은 고른 회원) · 스파링(같이 한 사람 확인)
  const submit = async () => {
    if (!range || !check.ok || busy) return;
    if (kind === "sparring" && !partner) return;
    if (kind === "mitt" && staff && !afterTarget) return;
    setBusy("send");
    try {
      const when0 = afterWhen(range.start, range.end);
      if (kind === "mitt" && staff && afterTarget?.user_id) {
        const r = await afterMittFor(afterTarget.user_id, iso(range.start), iso(range.end));
        const name = r.member_name ?? afterTarget.name;
        setDone({
          kind,
          pending: false,
          auto: false,
          name,
          when: r.when ?? when0,
          audio: !!r.match?.audio,
          filmOk: !!r.match?.film_ok,
          forMember: name,
          readyAt: readyAtText(Date.now(), range.sec),
        });
        setAfterTarget(null);
        return;
      }
      const r = await afterRequest(kind, iso(range.start), iso(range.end), kind === "sparring" ? partner!.user_id : (holder?.user_id ?? null));
      if (!r.ok) {
        askConsent(() => void submit());
        return;
      }
      const when = r.when ?? when0;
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
          readyAt: readyAtText(Date.now(), range.sec),
        });
      }
      setPartner(null);
      setAfterTarget(null);
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
      await refreshAll();
    }
  };

  const answerAfter = async (r: SelfIncoming, accept: boolean, auto: boolean, agree?: { adult: boolean }) => {
    if (busy) return;
    setBusy(r.id);
    try {
      if (accept && agree) await setFilmConsent(true, agree.adult);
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

  // 지금 찍기 — 미트는 누르면 바로 · 스파링과 코치님 미트는 이름을 누르면 바로(끝난 뒤 상대 확인)
  const startLive = async (k: Kind, who: string | null) => {
    if (busy || !canLive || waiting) return;
    setKindState(k);
    setBusy(`start:${who ?? "me"}`);
    try {
      const r = await liveStart(k, k === "sparring" ? { partner: who! } : staff ? { member: who } : { holder: null });
      if (!r.ok) {
        askConsent(() => void startLive(k, who));
        return;
      }
      setEnded(null);
      setChoosing(null);
    } catch (e) {
      toast.error(errText(e));
    } finally {
      try {
        await onRefresh(); // 새 상태를 받은 뒤에 단추를 푼다 — 잠깐 처음 모습으로 돌아와 두 번 누르게 되던 것
      } finally {
        setBusy(null);
      }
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

  // 받은 3분 촬영 요청(옛 앱)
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
    const pair = selfPairLabel(snap.a_name, snap.b_name);
    const endMs = Date.now();
    const readyAt = readyAtText(endMs, Math.min(1800, Math.max(0, (endMs - Date.parse(snap.started_at)) / 1000)));
    try {
      if (snap.source === "mark") {
        const r = await liveEnd(snap.id, cancel);
        endedIds.current.add(snap.id);
        if (r.status === "cancelled") {
          setEnded({ filmOk: false, pair, kind: snap.kind, byOther: false, cancelled: true, short: !cancel && !!r.short });
        } else if (r.status === "pending") {
          setEnded({ filmOk: snap.film_ok, pair, kind: snap.kind, byOther: false, cancelled: false, pendingName: r.partner_name });
        } else {
          setEnded({
            filmOk: r.match?.film_ok ?? snap.film_ok,
            pair,
            kind: snap.kind,
            byOther: false,
            cancelled: false,
            forMember: snap.for_member && staff ? (r.member_name ?? snap.a_name) : null,
            readyAt,
          });
        }
      } else {
        const r = await selfEnd(snap.id, cancel);
        endedIds.current.add(snap.id);
        setEnded({ filmOk: !cancel && (r.film_ok ?? snap.film_ok), pair, kind: snap.kind, byOther: false, cancelled: cancel, readyAt });
      }
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
      await refreshAll();
    }
  };

  const canSend = picking && !liveMode && check.ok && !busy && (kind === "sparring" ? !!partner : !staff || !!afterTarget);
  const hasWindows = (bd?.windows?.length ?? 0) > 0 || !!bd?.staff;
  const waitLeft = waiting ? secondsLeft(waiting.expires_at, now) : 0;
  const curLen = cur ? blockLenSec(cur) : 0;

  /** 코치님 「누구 미트?」 — 맨 위 「나」 · 그 아래 회원(동의 전은 흐리게) */
  const targetList = (
    list: readonly { user_id: string; name: string; checked_in_at: string; film_ok?: boolean }[],
    target: Target | null,
    setTarget: (t: Target | null) => void,
    emptyText: string,
    title = "누구 미트예요?",
  ) => {
    const shownList = list.filter((p) => match(p.name));
    return (
      <div>
        <p className="mb-1.5 text-body font-bold text-foreground">{title}</p>
        {list.length > 8 && <div className="mb-1.5"><SearchBox q={q} setQ={setQ} placeholder="회원 이름으로 찾기" /></div>}
        <ul className="space-y-1.5">
          <PersonRow
            name="나 · 내 미트"
            side="코치님 본인"
            on={!!target && target.user_id === null}
            onClick={() => setTarget(target && target.user_id === null ? null : { user_id: null, name: "나" })}
          />
          {shownList.map((p) => (
            <PersonRow
              key={p.user_id}
              name={p.name}
              side={p.film_ok === false ? "영상 동의 전" : `${hhmmOf(p.checked_in_at)} 출석`}
              disabled={p.film_ok === false}
              on={target?.user_id === p.user_id}
              onClick={() => setTarget(target?.user_id === p.user_id ? null : { user_id: p.user_id, name: p.name })}
            />
          ))}
        </ul>
        {list.length === 0 && <p className="mt-1.5 px-1 text-label text-muted-foreground">{emptyText}</p>}
        <p className="mt-2 text-micro leading-relaxed text-muted-foreground">고른 회원 「내 영상」에 들어가요 · 잡아 준 코치님은 나로 남아요</p>
      </div>
    );
  };

  /** 회원 미트 — 잡아 주는(준) 코치님 · 안 골라도 돼요 */
  const holderChips = (list: readonly SelfCoach[], h: SelfCoach | null, setH: (c: SelfCoach | null) => void, title: string) =>
    list.length > 0 && (
      <div>
        <p className="mb-1.5 text-label font-bold text-foreground">
          {title} <span className="font-normal text-muted-foreground">· 안 골라도 돼요</span>
        </p>
        <div className="grid grid-cols-2 gap-1.5">
          {list.map((c) => {
            const on = h?.user_id === c.user_id;
            return (
              <button
                key={c.user_id}
                type="button"
                aria-pressed={on}
                onClick={() => setH(on ? null : c)}
                className={cn(
                  "flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-2 text-left transition-all",
                  on ? "border-primary bg-primary/10" : "border-border bg-card",
                )}
              >
                {on && <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden />}
                <span className="min-w-0 flex-1 truncate text-label font-bold text-foreground">{c.name}</span>
                <span className="shrink-0 text-micro text-muted-foreground">{ringAudio && c.audio_ok ? "🔊" : c.title}</span>
              </button>
            );
          })}
        </div>
      </div>
    );

  /** 스파링 상대 — 코치님 · 회원 */
  const partnerList = (
    title: string,
    peopleList: readonly { user_id: string; name: string; checked_in_at: string; audio_all?: boolean }[],
    coachList: readonly SelfCoach[],
    total: number,
    p: Pick | null,
    setP: (x: Pick | null) => void,
    emptyText: string,
    foot: string,
  ) => (
    <div>
      <p className="mb-1.5 text-body font-bold text-foreground">{title}</p>
      {total > 8 && <div className="mb-1.5"><SearchBox q={q} setQ={setQ} placeholder="이름으로 찾기 · 코치님도 찾을 수 있어요" /></div>}
      {peopleList.length === 0 && coachList.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-4 text-center text-label text-muted-foreground">
          {total === 0 ? emptyText : "찾는 이름이 없어요"}
        </p>
      ) : (
        <ul className="space-y-1.5">
          {coachList.map((c) => (
            <PersonRow
              key={c.user_id}
              name={c.name}
              side={ringAudio && c.audio_all ? `🔊 ${c.title}` : c.title}
              coach
              on={p?.user_id === c.user_id}
              onClick={() => setP(p?.user_id === c.user_id ? null : { user_id: c.user_id, name: c.name, coach: true, audio_all: !!c.audio_all })}
            />
          ))}
          {peopleList.map((x) => (
            <PersonRow
              key={x.user_id}
              name={x.name}
              side={`${ringAudio && x.audio_all ? "🔊 " : ""}${hhmmOf(x.checked_in_at)} 출석`}
              on={p?.user_id === x.user_id}
              onClick={() => setP(p?.user_id === x.user_id ? null : { user_id: x.user_id, name: x.name, audio_all: !!x.audio_all })}
            />
          ))}
        </ul>
      )}
      <p className="mt-2 text-micro leading-relaxed text-muted-foreground">{foot}</p>
    </div>
  );

  const sendLabel =
    busy === "send"
      ? "보내는 중…"
      : kind === "sparring"
        ? partner
          ? `${partner.name} ${partner.coach ? "코치님" : "님"}과 영상 받기`
          : "같이 한 사람을 골라 주세요"
        : staff
          ? afterTarget
            ? afterTarget.user_id === null
              ? `내 미트 영상 받기 · ${range ? minutesText(range.sec) : ""}`
              : `${afterTarget.name} 님에게 미트 영상 보내기 · ${range ? minutesText(range.sec) : ""}`
            : "누구 미트인지 골라 주세요"
          : `미트 영상 받기 · ${range ? minutesText(range.sec) : ""}`;

  return (
    <div role="dialog" aria-modal="true" aria-label="영상 찍기" className="fixed inset-0 z-[124] flex flex-col bg-background">
      <div className="flex items-center gap-2 px-4 pb-2 pt-[calc(env(safe-area-inset-top)+12px)]">
        <Video className="h-5 w-5 shrink-0 text-primary" aria-hidden />
        <p className="min-w-0 flex-1 text-heading text-foreground">{liveMode ? "영상 찍기" : "끝나고 받기"}</p>
        {s?.available && (
          <button
            type="button"
            onClick={() => setGuideOpen((v) => !v)}
            aria-expanded={guideOpen}
            className={cn(
              "flex h-10 shrink-0 items-center gap-1 rounded-full px-3 text-label font-bold active:scale-95",
              guideOpen ? "bg-primary/15 text-primary" : "bg-secondary text-foreground",
            )}
          >
            <CircleHelp className="h-4 w-4" aria-hidden /> 사용법
          </button>
        )}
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
        {guideOpen && s?.available && <HowTo staff={staff} onClose={() => setGuideOpen(false)} />}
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
                <AfterIncomingCard key={r.id} r={r} autoOn={autoOn} busy={busy === r.id} consent={quickConsent ? { needAdult: !!film?.need_adult } : null} onAnswer={(a, au, ag) => void answerAfter(r, a, au, ag)} />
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
              <Card tone={ended.filmOk && !ended.cancelled ? "primary" : "plain"}>
                <p className="text-body font-bold text-foreground">
                  {ended.cancelled ? (ended.short ? "너무 짧아서 남기지 않았어요" : "촬영을 취소했어요") : ended.byOther ? "촬영이 끝났어요" : "수고했어요!"}
                </p>
                {endedEta(ended) && (
                  <p className="mt-2 text-heading font-black text-foreground">
                    <span className="tabular-nums text-primary">{ended.readyAt}</span> 볼 수 있어요
                  </p>
                )}
                <p className="mt-1 text-label leading-relaxed text-muted-foreground">{endedText(ended)}</p>
                <div className={cn("mt-3 grid gap-2", ended.forMember || ended.cancelled ? "grid-cols-1" : "grid-cols-2")}>
                  <button
                    type="button"
                    onClick={() => setEnded(null)}
                    className="h-11 rounded-xl bg-secondary text-label font-bold text-foreground active:scale-[0.99]"
                  >
                    {ended.cancelled ? "다시 찍기" : "닫기"}
                  </button>
                  {!ended.forMember && !ended.cancelled && (
                    <button
                      type="button"
                      onClick={onOpenVideos}
                      className="h-11 rounded-xl bg-primary text-label font-bold text-primary-foreground active:scale-[0.99]"
                    >
                      내 영상 열기
                    </button>
                  )}
                </div>
              </Card>
            )}

            {done && (
              <Card tone="primary">
                <p className="text-body font-bold text-foreground">{done.pending ? "확인을 보냈어요" : done.forMember ? "보냈어요!" : "받았어요!"}</p>
                <p className="mt-1 text-label leading-relaxed text-muted-foreground">
                  {done.when} · {kindLabel(done.kind)}
                  {done.name ? ` · ${done.name}` : ""}
                </p>
                {!done.pending && done.filmOk && done.readyAt && (
                  <p className="mt-2 text-heading font-black text-foreground">
                    <span className="tabular-nums text-primary">{done.readyAt}</span> 볼 수 있어요
                  </p>
                )}
                <p className="mt-2 text-label leading-relaxed text-foreground">
                  {done.pending
                    ? `${done.name ?? "상대"} 님이 확인하면 몇 분 뒤 두 분 「내 영상」에 들어와요 · 내일 이 시각까지 확인할 수 있어요`
                    : !done.filmOk
                      ? "영상 동의가 없는 분이 있어 영상으로 만들지 않아요"
                      : done.forMember
                        ? `${done.forMember} 님 「내 영상」에 들어가요 · 처음엔 ${done.forMember} 님만 봐요 · 다 되면 알림이 가요`
                        : `${done.auto ? `${done.name} 님이 「자동으로 받기」를 켜 두셔서 바로 만들어요 · ` : ""}「내 영상」에 들어와요 · 다 되면 알림이 가요 · 처음엔 나만 보여요${done.audio ? " · 🔊 소리도 담겨요" : ""}`}
                </p>
                <div className={cn("mt-3 grid gap-2", done.forMember ? "grid-cols-1" : "grid-cols-2")}>
                  <button
                    type="button"
                    onClick={() => setDone(null)}
                    className="h-11 rounded-xl bg-secondary text-label font-bold text-foreground active:scale-[0.99]"
                  >
                    다른 구간 받기
                  </button>
                  {!done.forMember && (
                    <button
                      type="button"
                      onClick={onOpenVideos}
                      className="h-11 rounded-xl bg-primary text-label font-bold text-primary-foreground active:scale-[0.99]"
                    >
                      내 영상 열기
                    </button>
                  )}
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
                    ? `지금: ${block} · 만 18세 미만은 보호자와 함께 동의서를 쓰면 찍을 수 있어요`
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
                {(!liveMode || choosing) && (
                  <button
                    type="button"
                    onClick={() => (choosing ? setChoosing(null) : setMode("live"))}
                    className="flex h-10 items-center gap-1 rounded-full bg-secondary pl-2 pr-4 text-label font-bold text-foreground active:scale-95"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden /> 뒤로
                  </button>
                )}

                {!liveMode && (<div className="grid grid-cols-2 gap-2">
                  {(["mitt", "sparring"] as const).map((k) => (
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
                        {k === "sparring"
                          ? "같이 한 분이 확인하면 두 분 영상"
                          : staff
                            ? "회원을 고르면 그 회원 영상"
                            : "고르면 바로 내 영상"}
                      </span>
                    </button>
                  ))}
                </div>)}

                {liveMode ? (
                  !canLive ? (
                    <Card tone="warn">
                      <p className="text-body font-bold text-foreground">오늘 출석 체크를 먼저 해 주세요</p>
                      <p className="mt-1 text-label leading-relaxed text-muted-foreground">출석하면 링 카메라로 바로 찍을 수 있어요</p>
                    </Card>
                  ) : !ringReady ? (
                    <Card tone="warn">
                      <p className="text-body font-bold text-foreground">지금은 링 카메라가 꺼져 있어요</p>
                      <p className="mt-1 text-label leading-relaxed text-muted-foreground">휴대폰으로 찍으면 똑같이 「내 영상」에 모여요 · 60초까지</p>
                      <button
                        type="button"
                        onClick={onPhone}
                        className="mt-3 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-heading text-primary-foreground active:scale-[0.99]"
                      >
                        <Smartphone className="h-5 w-5" aria-hidden /> 휴대폰으로 찍기
                      </button>
                      <RingPowerButton />
                    </Card>
                  ) : !choosing ? (
                    !waiting && (
                      <div className="space-y-2">
                        {(["mitt", "sparring"] as const).map((k) => {
                          const direct = k === "mitt" && !staff;
                          return (
                            <button
                              key={k}
                              type="button"
                              disabled={!!busy}
                              onClick={() => {
                                if (direct) return void startLive("mitt", null);
                                setQ("");
                                setKindState(k);
                                setChoosing(k);
                              }}
                              className="flex min-h-[88px] w-full items-center gap-4 rounded-2xl border border-primary/40 bg-card p-4 text-left active:scale-[0.99] disabled:opacity-50"
                            >
                              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-red-500/10" aria-hidden>
                                <span className="h-5 w-5 rounded-full bg-red-500" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block text-heading text-foreground">{busy === "start:me" && direct ? "시작하는 중…" : `${kindLabel(k)} 찍기`}</span>
                                <span className="block text-label text-muted-foreground">
                                  {direct ? "누르면 바로 찍어요" : k === "mitt" ? "회원 이름을 누르면 바로 찍어요" : "상대 이름을 누르면 바로 찍어요"}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                        <p className="px-1 text-label leading-relaxed text-muted-foreground">
                          휴대폰은 내려놓고 운동하세요 · 다 하면 「끝」 · 최대 {SELF_LIVE_MAX_MIN}분
                        </p>
                      </div>
                    )
                  ) : livePartnersQ.isLoading ? (
                    <div className="h-14 animate-pulse rounded-2xl bg-muted" />
                  ) : livePartnersQ.isError ? (
                    <p className="rounded-2xl border border-dashed border-border p-4 text-center text-label text-muted-foreground">
                      {errText(livePartnersQ.error)}
                    </p>
                  ) : choosing === "sparring" ? (
                    partnerList(
                      "누구랑 해요? 누르면 바로 찍어요",
                      liveShown,
                      liveShownCoaches,
                      livePeople.length + liveCoaches.length,
                      null,
                      (p) => p && void startLive("sparring", p.user_id),
                      "오늘 출석한 다른 회원님이 아직 없어요",
                      `끝나면 상대가 한 번 확인해요${ringAudio ? " · 🔊 = 소리 동의" : ""}`,
                    )
                  ) : (
                    targetList(livePeople, null, (t) => t && void startLive("mitt", t.user_id), "오늘 출석한 회원님이 아직 없어요", "누구 미트예요? 누르면 바로 찍어요")
                  )
                ) : (
                  <>
                    {afterList.length > 0 && (
                      <section>
                        <p className="mb-1.5 text-label font-bold text-foreground">최근 영상</p>
                        <ul className="space-y-1.5">
                          {afterList.map((it) => (
                            <AfterRow key={it.id} it={it} onOpenVideos={onOpenVideos} />
                          ))}
                        </ul>
                      </section>
                    )}

                    <section>
                      <div className="mb-1.5 flex items-center gap-2">
                        <p className="min-w-0 flex-1 text-body font-bold text-foreground">{staff ? "링에서 움직인 시간" : "링에서 움직인 시간 · 내 출석 시간 안"}</p>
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
                                    <p className="mt-3 text-body text-foreground">
                                      {range ? (
                                        <>
                                          고른 구간{" "}
                                          <span className="font-bold tabular-nums text-primary">
                                            {hhmmMs(range.start)}~{hhmmMs(range.end)}
                                          </span>{" "}
                                          · <span className="font-bold">{minutesText(range.sec)}</span>
                                        </>
                                      ) : (
                                        "이 시간은 이미 받았어요"
                                      )}
                                    </p>
                                    <div className="mt-1">
                                      <SpanBar block={b} mine={mine} span={span} onChange={setSpan} />
                                    </div>
                                    <p className={cn("mt-1 text-micro leading-relaxed", check.reason ? "font-bold text-amber-700" : "text-muted-foreground")}>
                                      {check.reason ?? `손잡이를 밀어 처음과 끝을 맞춰요 · 진할수록 많이 움직인 시간 · ${AFTER_MAX_SEC / 60}분까지`}
                                    </p>
                                    {curLen > AFTER_DEFAULT_SEC && (
                                      <div className="mt-2 flex flex-wrap gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => setSpan(afterBestSpan(b, mine))}
                                          className="h-9 rounded-full border border-border bg-card px-3 text-micro font-bold text-foreground active:scale-95"
                                        >
                                          가장 많이 움직인 10분
                                        </button>
                                        {curLen <= AFTER_MAX_SEC && (
                                          <button
                                            type="button"
                                            onClick={() => setSpan({ a: 0, b: curLen })}
                                            className="h-9 rounded-full border border-border bg-card px-3 text-micro font-bold text-foreground active:scale-95"
                                          >
                                            전체 {minutesText(curLen)}
                                          </button>
                                        )}
                                      </div>
                                    )}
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

                    {check.ok &&
                      (partnersQ.isLoading ? (
                        <div className="h-14 animate-pulse rounded-2xl bg-muted" />
                      ) : partnersQ.isError ? (
                        <p className="rounded-2xl border border-dashed border-border p-4 text-center text-label text-muted-foreground">
                          {errText(partnersQ.error)}
                        </p>
                      ) : kind === "sparring" ? (
                        partnerList(
                          "누구랑 했어요?",
                          shown,
                          shownCoaches,
                          people.length + coaches.length,
                          partner,
                          setPartner,
                          "그 시간에 출석한 다른 회원님이 없어요",
                          `상대 휴대폰에 확인 알림이 가요 · 상대가 「자동으로 받기」를 켰으면 바로 만들어요${ringAudio ? " · 🔊 = 소리 동의" : ""}`,
                        )
                      ) : staff ? (
                        targetList(people, afterTarget, setAfterTarget, "그 시간에 출석한 회원님이 없어요")
                      ) : (
                        holderChips(shownCoaches, holder, setHolder, "잡아 준 코치님")
                      ))}
                  </>
                )}

                {liveMode && !choosing && (
                  <div className="divide-y divide-border rounded-2xl border border-border bg-card">
                    <button type="button" onClick={() => setMode("after")} className="flex min-h-[52px] w-full items-center gap-2 px-4 text-left">
                      <span className="min-w-0 flex-1 text-body text-foreground">깜빡하고 못 찍었어요</span>
                      <span className="shrink-0 text-label font-bold text-primary">끝나고 받기</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                    </button>
                    {ringReady && (
                      <button type="button" onClick={onPhone} className="flex min-h-[52px] w-full items-center gap-2 px-4 text-left">
                        <span className="min-w-0 flex-1 text-body text-foreground">링 밖에서 찍을래요</span>
                        <span className="shrink-0 text-label font-bold text-primary">휴대폰으로 찍기</span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                      </button>
                    )}
                  </div>
                )}

                {!choosing && (
                <section className="rounded-2xl border border-border bg-card">
                  <button
                    type="button"
                    onClick={() => setSettingsOpen((v) => !v)}
                    aria-expanded={settingsOpen}
                    className="flex w-full items-center gap-2 px-3 py-3 text-left"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-label font-bold text-foreground">설정 · 소리 · 자동 받기</span>
                      {/* 첫 화면(지금 찍기)은 한 줄만 */}
                      {!liveMode && (
                        <>
                      {/* 소리 미리 보기 첫 마디(「🔊 미트 소리도 담겨요」 · 「소리 없이 와요」 · 「○○ 님도 … 켰으면」) */}
                      <span className={cn("block truncate text-micro", audioPreview.on ? "text-primary" : "text-muted-foreground")}>
                        {audioPreview.text.split(" · ")[0]}
                      </span>
                      <span className="block truncate text-micro text-muted-foreground">같이 찍힌 영상 자동으로 받기 {autoOn ? "켬" : "끔"}</span>
                        </>
                      )}
                    </span>
                    <ChevronDown className={cn("h-5 w-5 shrink-0 text-muted-foreground transition-transform", settingsOpen && "rotate-180")} aria-hidden />
                  </button>
                  {settingsOpen && (
                    <div className="space-y-3 border-t border-border px-3 pb-3 pt-3">
                      <p className={cn("text-label font-bold", audioPreview.on ? "text-primary" : "text-muted-foreground")}>{audioPreview.text}</p>
                      <MittSoundRow />
                      <div className="flex items-center gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-body font-bold text-foreground">같이 찍힌 영상 자동으로 받기</p>
                          <p className="text-label leading-relaxed text-muted-foreground">
                            다른 회원님이 나와 같이 한 스파링 영상을 받으면 묻지 않고 나도 받아요
                          </p>
                        </div>
                        <Switch checked={autoOn} disabled={busy === "auto"} onCheckedChange={(v) => void toggleAuto(v)} aria-label="같이 찍힌 영상 자동으로 받기" />
                      </div>
                      {film?.on && (
                        <div className="flex items-center gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="text-body font-bold text-foreground">영상 촬영 동의</p>
                            <p className="text-label leading-relaxed text-muted-foreground">
                              {askOff ? "거두면 링 카메라로 찍은 내 영상도 지워요 · 같이 나온 분에게서도 사라져요" : "동의했어요"}
                            </p>
                          </div>
                          {askOff && (
                            <button type="button" onClick={() => setAskOff(false)} className="h-9 shrink-0 rounded-full bg-secondary px-3.5 text-label font-bold text-foreground">
                              아니요
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy === "film-off"}
                            onClick={() => (askOff ? void filmOff() : setAskOff(true))}
                            className={cn(
                              "h-9 shrink-0 rounded-full px-3.5 text-label font-bold disabled:opacity-40",
                              askOff ? "bg-destructive text-destructive-foreground" : "bg-secondary text-foreground",
                            )}
                          >
                            {askOff ? "거두고 지우기" : "거두기"}
                          </button>
                        </div>
                      )}
                      <p className="text-micro leading-relaxed text-muted-foreground">
                        영상은 나와 같이 나온 사람 · 우리 지점 코치님만 봐요 · 끝나고 받은 영상은 처음엔 나만 보여요 · 30일 뒤 저절로 지워져요 ·
                        {ringAudio ? " 소리는 같이 나온 사람이 모두 「영상 소리」를 켰을 때만" : " 지금은 소리 없이 와요"}
                        {myName ? ` · 제목은 「${kind === "sparring" ? `${myName} vs 상대` : `${myName} · 미트`}」로 보여요` : ""}
                      </p>
                    </div>
                  )}
                </section>
                )}
              </>
            ) : null}
          </>
        )}
      </div>

      {picking && !liveMode && cur && check.ok && (
        <div className="border-t border-border bg-background px-4 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-3">
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!canSend}
            className="h-14 w-full rounded-2xl bg-primary text-heading text-primary-foreground transition-all active:scale-[0.99] disabled:opacity-40"
          >
            {sendLabel}
          </button>
          {range && (
            <p className="mt-2 text-center text-label text-muted-foreground">
              <span className="font-bold tabular-nums text-foreground">{readyAtText(Date.now(), range.sec)}</span> 「내 영상」에서 봐요 · 처음엔 나만
            </p>
          )}
        </div>
      )}

      {consent && film?.quick && (
        <FilmConsentSheet
          needAdult={!!film.need_adult}
          actionLabel={liveMode ? "동의하고 찍기" : "동의하고 받기"}
          onClose={() => setConsent(null)}
          onAgreed={() => {
            const retry = consent.retry;
            setConsent(null);
            void qc.invalidateQueries({ queryKey: [...SPARVID_KEY, "film-me"] });
            void onRefresh();
            retry?.();
          }}
        />
      )}
      {consent && !film?.quick && (
        <SparringConsentModal
          participantDefaultName={defaultName}
          onClose={() => setConsent(null)}
          onSigned={(row) => {
            const retry = consent.retry;
            setConsent(null);
            void onRefresh();
            if (row.video_ok && retry) retry();
            else if (!row.video_ok) toast.message("영상 촬영에 동의하면 찍고 받을 수 있어요");
          }}
        />
      )}
    </div>
  );
};

const SelfRecordSheet = ({
  open,
  initialMode = null,
  ...rest
}: {
  open: boolean;
  /** 「훈련 영상」 큰 단추로 열면 그 칸으로(없으면 지난번 칸) */
  initialMode?: RecMode | null;
  status: SelfStatus | undefined;
  loading: boolean;
  errorText: string | null;
  focusId: string | null;
  myName: string;
  defaultName: string;
  onRefresh: () => Promise<unknown>;
  onClose: () => void;
  onOpenVideos: () => void;
  /** 휴대폰으로 찍기(올리기 창) */
  onPhone: () => void;
  /** 링 카메라가 지금 찍고 있나 — 꺼져 있으면 휴대폰으로 안내 */
  ringReady: boolean;
}) => {
  if (!open || typeof document === "undefined") return null;
  return createPortal(<Body initialMode={initialMode} {...rest} />, document.body);
};

export default SelfRecordSheet;

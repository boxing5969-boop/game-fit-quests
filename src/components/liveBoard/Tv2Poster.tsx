/**
 * 라이브보드 TV 2번 포스터 한 장 — 「체육관 공지사항」(GymNoticeBoard)과 「마이복서153」(AppValueReel)이 같이 쓰는 틀
 * (2026-12-22 대표님 「전체적인 디자인을 다시 해줘 대기업처럼 너의 최고성능 프름프트로」 → 시안 4장 → 「적용하자」)
 *
 *   왼쪽 어두운 글 칸: 칩(칸 색) → 상황 한 줄 → 큰 제목 두 줄(둘째 줄은 칸 색으로 칠함) → 답(칸 색 글) → 내용 세 줄(체크) → 맺는 한 줄(맨 아래)
 *   오른쪽 색 칸: 그림(3D 아이콘 · 큰 숫자 · 사진 — hero) → 흰 QR 판 하나(없으면 그림이 칸을 다 쓴다)
 *   왼쪽 위 칸 막대 = 이번에 도는 장 수 · 지금 장이 시간 동안 찬다(칸 색).
 * 나타날 때 차례 페이드 한 번씩(beats) · 무한 움직임 없음. 넘치면(높이 · 너비) 왼쪽 글 · 오른쪽 칸을 따로 한 단계씩 작게
 *   — 칸 높이가 바뀌거나 글꼴이 늦게 오면 0단계부터 다시(tv2CardFit.ts). 글자 28px 이상.
 * 맨 위 막대 탭(Tv2TopTabs)에는 지금 장을 알린다(usePublishTv2Now).
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Check, ShieldCheck } from "lucide-react";

import {
  HERO_ICON_SCALE,
  POSTER_LEFT,
  POSTER_QR,
  TV2_ICON_SHADOW,
  TV2_MAX_LEVEL,
  TV2_POSTER_BG,
  TV2_TONE,
  TV2_XMAS_POSTER_BG,
  TV2_XMAS_TONE,
  innerOverflows,
  isLightTone,
  nextTv2Level,
  overflows,
  type Tv2Level,
  type Tv2Tone,
} from "@/components/liveBoard/tv2CardFit";
import { usePublishTv2Now, type Tv2Now } from "@/components/liveBoard/Tv2TabPills";
import { PanelXmasDecor } from "@/components/liveBoard/xmas/XmasDecor";
import { useXmas } from "@/components/liveBoard/xmas/xmasContext";
import { icon3dSrc } from "@/lib/emoji3d/map";
import { cn } from "@/lib/utils";

/** 색 칸 위 3D 아이콘(public/assets 의 153 입체 아이콘) — 기본 크기 × 단계 배율 · 4단계는 그리지 않는다(글이 먼저) */
export const PosterIcon = ({ name, base, level }: { name: string; base: number; level: Tv2Level }) => {
  const size = Math.round(base * HERO_ICON_SCALE[level]);
  if (!size) return null;
  return (
    <img
      src={icon3dSrc(name)}
      alt=""
      aria-hidden
      draggable={false}
      width={size}
      height={size}
      className="shrink-0 select-none"
      style={{ width: size, height: size, ...TV2_ICON_SHADOW }}
    />
  );
};


/** 나타날 때 페이드 한 번 — 중간에 켜졌으면 지난 차례는 바로 보인다 */
const beat = (ms: number, offset: number) => ({
  animationDelay: `${Math.max(0, ms - offset)}ms`,
  animationFillMode: "both" as const,
});
// transition-none: 글 크기 단계를 바꿀 때 천천히 바뀌면 넘침을 잴 때 옛 크기를 읽는다(2026-11-18 화면 시험에서 찾은 함정)
const FADE = "animate-in fade-in duration-500 transition-none";

/** 왼쪽 위 칸 막대 — 지난 칸은 찼고, 지금 칸은 칸 색으로 ms 동안 찬다 */
const Segments = ({ index, total, offset, ms }: { index: number; total: number; offset: number; ms: number }) => {
  const [full, setFull] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setFull(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const start = ms > 0 ? Math.min(1, offset / ms) : 1;
  return (
    <div className="absolute left-16 top-[30px] z-10 flex w-[520px] gap-2" aria-hidden>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.12]">
          {i < index && <span className="block h-full w-full bg-white/[0.42]" />}
          {i === index && (
            <span
              className="block h-full w-full origin-left bg-[color:var(--c)]"
              style={{
                transform: `scaleX(${full ? 1 : start})`,
                transition: full ? `transform ${Math.max(0, ms - offset)}ms linear` : "none",
              }}
            />
          )}
        </span>
      ))}
    </div>
  );
};

export interface PosterBeats {
  answer: number;
  visual: number;
  proofs: readonly number[];
  ease: number;
  qr: number;
}

export interface Tv2PosterProps {
  /** 화면 읽기 이름 · data-* (시험 · 캡처 검수) */
  label: string;
  data: Record<`data-${string}`, string>;
  tone: Tv2Tone;
  tag: string;
  kicker: string;
  hook: readonly string[];
  answer: string;
  proofs: readonly string[];
  ease: string;
  /** 오른쪽 색 칸의 그림 — 단계가 오를수록 작게 */
  hero: (level: Tv2Level) => ReactNode;
  qr?: { url: string; caption: readonly [string, string] } | null;
  /** 이 장이 시작한 시각(ms) · 한 장 길이(ms) · 칸 막대(이번에 도는 장 중 몇 번째 / 모두) */
  startedAt: number;
  ms: number;
  index: number;
  total: number;
  beats: PosterBeats;
  /** 맨 위 막대 탭에 알릴 것 */
  now: Tv2Now;
}

const Tv2Poster = ({
  label,
  data,
  tone,
  tag,
  kicker,
  hook,
  answer,
  proofs,
  ease,
  hero,
  qr,
  startedAt,
  ms,
  index,
  total,
  beats,
  now,
}: Tv2PosterProps) => {
  usePublishTv2Now(now);
  // 🎄 크리스마스 옷(12/23~12/31) — 칸 색 값 · 바탕만 바꾸고 색 칸 위에 전구 줄 · 리본 · 눈송이(XmasDecor)
  const xmas = useXmas();
  const [offset] = useState(() => Math.min(ms, Math.max(0, Date.now() - startedAt)));
  const rootRef = useRef<HTMLElement | null>(null);
  const leftRef = useRef<HTMLDivElement | null>(null);
  const heroRef = useRef<HTMLDivElement | null>(null);
  const [leftLevel, setLeftLevel] = useState<Tv2Level>(0);
  const [rightLevel, setRightLevel] = useState<Tv2Level>(0);
  const [measure, setMeasure] = useState(0);

  // 칸 크기가 바뀌거나 글꼴이 오면(웹 글꼴은 글자 묶음마다 늦게 온다) 0단계부터 다시
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    let last = `${el.clientWidth}x${el.clientHeight}`;
    let alive = true;
    const restart = () => {
      if (!alive) return;
      setLeftLevel(0);
      setRightLevel(0);
      setMeasure((m) => m + 1);
    };
    const fonts = typeof document === "undefined" ? undefined : document.fonts;
    fonts?.ready?.then(restart).catch(() => {});
    fonts?.addEventListener?.("loadingdone", restart);
    // 글꼴 · 아래 막대가 늦게 자리 잡는 TV 도 있어 처음 몇 초 안에 두 번 더(다시 재는 동안은 그리기 전이라 보이지 않는다)
    const timers = [1_200, 3_500].map((t) => window.setTimeout(restart, t));
    const ro =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => {
            const size = `${el.clientWidth}x${el.clientHeight}`;
            if (size !== last) {
              last = size;
              restart();
            }
          });
    ro?.observe(el);
    return () => {
      alive = false;
      timers.forEach((t) => window.clearTimeout(t));
      fonts?.removeEventListener?.("loadingdone", restart);
      ro?.disconnect();
    };
  }, []);

  // 그린 뒤 넘치면 그쪽만 한 단계 작게(4단계가 끝) — 왼쪽 글은 칸의 높이 · 너비, 색 칸은 그림 판이 그림 칸보다 큰지
  useLayoutEffect(() => {
    if (leftLevel < TV2_MAX_LEVEL && overflows(leftRef.current)) setLeftLevel(nextTv2Level);
    if (rightLevel < TV2_MAX_LEVEL && innerOverflows(heroRef.current)) setRightLevel(nextTv2Level);
  }, [leftLevel, rightLevel, measure]);

  const f = POSTER_LEFT[leftLevel];
  const q = POSTER_QR[rightLevel];
  const lastHook = hook.length - 1;
  return (
    <article
      ref={rootRef}
      aria-label={label}
      {...data}
      data-fit={`${leftLevel}-${rightLevel}`}
      data-tone={tone}
      data-season={xmas ? "xmas" : undefined}
      className="relative flex h-full min-h-0 overflow-hidden rounded-[36px] text-[#F4F7F8] animate-in fade-in duration-500"
      style={xmas ? { ...TV2_XMAS_TONE[tone], ...TV2_XMAS_POSTER_BG } : { ...TV2_TONE[tone], ...TV2_POSTER_BG }}
    >
      <Segments index={index} total={total} offset={offset} ms={ms} />

      {/* 왼쪽 글 칸 — 줄 높이는 cn 에서 글 크기 뒤에(tailwind-merge 는 뒤에 오는 글 크기가 앞의 leading 을 지운다) ·
          상황 · 제목 · 답 · 내용은 한 줄씩(whitespace-nowrap) — 칸보다 길면 너비 넘침으로 한 단계 작게 */}
      <div ref={leftRef} className="flex min-w-0 flex-1 flex-col overflow-hidden pb-[50px] pl-16 pr-10 pt-[72px]">
        <span
          className={cn(
            "inline-flex items-center gap-3 self-start rounded-full bg-[color:var(--cs)] text-[28px] font-extrabold leading-none text-[color:var(--a)]",
            f.chip,
          )}
        >
          <span className="h-3 w-3 shrink-0 rounded-full bg-[color:var(--a)]" aria-hidden />
          {tag}
        </span>
        <p className={cn("whitespace-nowrap font-bold text-[#A9B4BB]", f.kicker, "leading-[1.25]")}>{kicker}</p>
        <h2 className={cn("whitespace-nowrap font-black tracking-[-0.035em]", f.hook, "leading-[1.08]")}>
          {hook.map((line, i) =>
            i === lastHook && hook.length > 1 ? (
              <span key={i} className="block">
                <span className={cn("inline-block bg-[color:var(--c)] text-[color:var(--ci)]", f.hl)}>{line}</span>
              </span>
            ) : (
              <span key={i} className="block">
                {line}
              </span>
            ),
          )}
        </h2>
        <p
          className={cn("whitespace-nowrap font-extrabold text-[color:var(--a)]", FADE, f.answer, "leading-[1.2]")}
          style={beat(beats.answer, offset)}
        >
          {answer}
        </p>
        <ul className={cn("flex flex-col", f.proofs)}>
          {proofs.map((p, i) => (
            <li
              key={p}
              className={cn("flex items-center font-bold text-[#E6ECEF]", FADE, f.proof, "leading-[1.3]")}
              style={beat(beats.proofs[Math.min(i, beats.proofs.length - 1)], offset)}
            >
              <span
                className={cn("flex shrink-0 items-center justify-center rounded-full bg-[color:var(--cs)]", f.check)}
                aria-hidden
              >
                <Check className={cn("text-[color:var(--a)]", f.checkIcon)} strokeWidth={3.4} />
              </span>
              <span className="min-w-0 whitespace-nowrap">{p}</span>
            </li>
          ))}
        </ul>
        <p
          className={cn("mt-auto flex items-center gap-3.5 whitespace-nowrap font-bold text-[#A9B4BB]", FADE, f.ease, "leading-[1.3]")}
          style={beat(beats.ease, offset)}
        >
          <ShieldCheck className={cn("shrink-0", f.shield)} strokeWidth={2.2} aria-hidden />
          {ease}
        </p>
      </div>

      {/* 오른쪽 색 칸 — 그림(가운데) → QR 판 */}
      {/* 폭 = 포스터의 34% (492 ~ 620px) — 오른쪽 기둥이 없는 지점(포스터가 무대를 다 쓴다)은 색 칸도 넓게 */}
      <div className={cn("relative flex w-[clamp(492px,34%,620px)] shrink-0 flex-col bg-[color:var(--c)] text-[color:var(--ci)]", q.panel, q.gap)}>
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{ backgroundImage: "radial-gradient(420px 380px at 50% 28%, rgba(255,255,255,0.28), transparent 70%)" }}
        />
        {xmas && <PanelXmasDecor light={tone === "gold" || isLightTone(tone)} />}
        <div
          ref={heroRef}
          className={cn("relative flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden", FADE)}
          style={beat(beats.visual, offset)}
        >
          {/* 그림 판 — overflow-hidden 이라 판 안의 한 줄 글이 판보다 길면 scrollWidth 로 잡힌다(innerOverflows) */}
          <div className="flex w-full flex-col items-center overflow-hidden text-center">{hero(rightLevel)}</div>
        </div>
        {qr && (
          <div
            className={cn(
              "relative flex w-full shrink-0 items-center rounded-[28px] bg-white text-left",
              isLightTone(tone)
                ? "shadow-[0_0_0_2px_rgba(11,15,18,0.09),0_14px_30px_rgba(0,0,0,0.08)]"
                : "shadow-[0_14px_34px_rgba(0,0,0,0.22)]",
              q.pad,
              FADE,
            )}
            style={beat(beats.qr, offset)}
          >
            <QRCodeSVG value={qr.url} size={q.qr} level="M" marginSize={0} className="shrink-0" />
            <div className="min-w-0">
              <p className={cn("whitespace-nowrap font-black text-[#0B0F12]", q.cap, "leading-[1.15]")}>
                {q.oneLine ? (
                  `${qr.caption[0]} ${qr.caption[1]}`
                ) : (
                  <>
                    {qr.caption[0]}
                    <br />
                    {qr.caption[1]}
                  </>
                )}
              </p>
              <p className="mt-2.5 whitespace-nowrap text-[28px] font-bold leading-none text-[#6F7C84]">카메라로 찍어요</p>
            </div>
          </div>
        )}
      </div>
    </article>
  );
};

export default Tv2Poster;

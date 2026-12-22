/**
 * 라이브보드 TV 2번 「체육관 공지사항」 탭 — 공지 한 장 (2026-11-26 대표님 「우리 런칭이벤트 했던 사이니지 모니터에 체육관 공지사항 탭하나 만들자」)
 *
 * 가치 전달 장면(AppValueReel)과 같은 틀 · 같은 글 크기 단계(tv2CardFit.ts):
 *   왼쪽 = 1줄 상황 → 2줄 제목(둘째 줄 민트 칠) → 답 → 내용 세 줄 → 맺는 한 줄 / 오른쪽 = 그림 → QR 하나(체육관 소식은 QR 없이 그림만).
 * 공지는 12초(5장일 때) — 나타날 때 차례 페이드를 짧게(3초 안에 다 보임 · NOTICE_BEATS) · 무한 움직임 없음 · 맨 위 칸 막대가 이번 1분에
 *   도는 공지 수만큼 나뉘어 지금 공지가 찬다. 머리 왼쪽은 두 탭 표시(Tv2TabPills — 「체육관 공지사항」이 민트).
 * 글자 28px 이상. 넘치면(높이 · 너비) 왼쪽 글 · 오른쪽 그림을 따로 한 단계씩 작게(가치 전달과 같은 방식 · 칸 높이가 바뀌거나 글꼴이 늦게 오면 0단계부터 다시).
 * 2026-12-22 대표님 「라이브 보드2번도 업그레이드 하자 현재 공지사항용」: 아래 띠가 세 줄로 줄어 커진 카드를 채운다 —
 *   넉넉한 단계(0 · 제목 68px · QR 148) · 왼쪽 글은 세 묶음(상황 · 제목 · 답 / 내용 / 맺는 한 줄)이 칸 높이에 고르게 · 내용 줄은 민트 동그라미 체크 ·
 *   그림은 칸을 채우게 크게 · 카드 바탕에 은은한 민트 빛(움직이지 않음).
 * 글은 src/data/gymNotices.ts — 이 파일은 그리기만.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { ArrowDown, Check, Medal, ShieldCheck } from "lucide-react";

import Tv2TabPills from "@/components/liveBoard/Tv2TabPills";
import {
  TV2_CARD_BG,
  TV2_FIT_LEFT,
  TV2_FIT_QR,
  TV2_MAX_LEVEL,
  nextTv2Level,
  overflows,
  tv2PanelBase,
  tv2PanelPad,
  visualOverflows,
  type Tv2Level,
} from "@/components/liveBoard/tv2CardFit";
import { REEL_SIGN } from "@/lib/appValueReel";
import { NOTICE_BEATS, noticeQrUrl, type GymNotice, type GymNoticeVisual } from "@/lib/gymNotices";
import { cn } from "@/lib/utils";

/** 나타날 때 페이드 한 번 — 공지 중간에 켜졌으면 지난 차례는 바로 보인다 */
const beat = (ms: number, offset: number) => ({
  animationDelay: `${Math.max(0, ms - offset)}ms`,
  animationFillMode: "both" as const,
});
// transition-none: 글 크기 단계를 바꿀 때 천천히 바뀌면 넘침을 잴 때 옛 크기를 읽는다(AppValueReel 과 같은 함정)
const FADE = "animate-in fade-in duration-500 transition-none";

/** 맨 위 공지 칸 — 지난 칸은 찼고, 지금 칸은 공지 시간 동안 찬다 */
const Segments = ({ index, total, offset, ms }: { index: number; total: number; offset: number; ms: number }) => {
  const [full, setFull] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setFull(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const start = ms > 0 ? Math.min(1, offset / ms) : 1;
  return (
    <div className="flex gap-1.5" aria-hidden>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className="h-2 flex-1 overflow-hidden rounded-full bg-white/15">
          {i < index && <span className="block h-full w-full bg-primary/60" />}
          {i === index && (
            <span
              className="block h-full w-full origin-left bg-primary"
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

const panel = (level: Tv2Level) => cn(tv2PanelBase, tv2PanelPad(level));

/** 예시 표시 — 지어낸 값이 아니라 화면 모양이라는 것 */
const Sample = () => (
  <span className="shrink-0 rounded-full bg-white/10 px-3 text-[28px] font-bold leading-snug text-gray-300">예시</span>
);

/** 오른쪽 그림 — 공지마다 다른 틀(샤워실 · 행사 · 성향 막대 · 타이머 · 브랜드 · 수강권 이어짐). level 0 = 넉넉(2026-12-22) · 1~4 = 예전 0~3 */
const NoticeVisual = ({ visual, level }: { visual: GymNoticeVisual; level: Tv2Level }) => {
  const roomy = level === 0;
  switch (visual.kind) {
    case "shower":
      // 린나이 보일러 제품 사진(흰 판 위) + 알약 — 2026-12-02 대표님 「불모양 이모티콘 대신 린나이 보일러 이미지」
      //  (그 전: 물방울 + 불꽃 아이콘 · 샤워기 아이콘은 사선이 '금지' 표시처럼 보여서 쓰지 않는다)
      return (
        <div className={cn(panel(level), "items-center text-center")}>
          <span
            className={cn(
              "relative flex w-full shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white",
              roomy ? "h-[440px] p-6" : level < 3 ? "h-[400px] p-5" : level === 3 ? "h-[320px] p-4" : "h-[250px] p-3",
            )}
          >
            <img src={visual.photo} alt={visual.photoAlt} className="h-full w-auto max-w-full object-contain" decoding="async" />
            {visual.photoNote && (
              <span className="absolute bottom-2 right-3 text-[20px] font-bold leading-none text-gray-400">{visual.photoNote}</span>
            )}
          </span>
          <p
            className={cn(
              "inline-flex items-center gap-2 rounded-full bg-primary px-5 py-1.5 font-black text-gray-950",
              roomy ? "mt-6 text-[34px]" : level < 3 ? "mt-5 text-[32px]" : "mt-3 text-[32px]",
              "leading-snug",
            )}
          >
            <Check className="h-8 w-8 shrink-0" strokeWidth={3} />
            {visual.status}
          </p>
        </div>
      );
    case "event":
      // 하루 행사(선수 방문 · 대회) — 금빛 테두리 카드 · 선수 사진(허락받은 사진이 있을 때) 또는 메달 엠블럼 · 큰 날짜 · 시간 · 장소
      return (
        <div
          className={cn(
            "relative flex h-full min-h-0 flex-col items-center justify-center overflow-hidden rounded-3xl text-center",
            "bg-[radial-gradient(120%_90%_at_50%_0%,rgba(251,191,36,0.28),rgba(15,23,42,0.2)_55%,transparent)] ring-2 ring-inset ring-amber-300/60",
            tv2PanelPad(level),
          )}
        >
          <span aria-hidden className="pointer-events-none absolute -left-10 top-10 h-40 w-40 rounded-full bg-primary/20 blur-3xl" />
          <span aria-hidden className="pointer-events-none absolute -right-10 bottom-6 h-40 w-40 rounded-full bg-amber-400/25 blur-3xl" />
          {/* 넉넉한 단계: 엠블럼 · 알약을 한 줄로 — 큰 QR(148) 아래에서도 날짜 · 시간 · 장소가 다 들어가게(2026-12-22) ·
              알약이 길면 다음 줄로 내려가 높이 넘침으로 한 단계 작게 */}
          {roomy && (
            <div className="relative flex flex-wrap items-center justify-center gap-4">
              {visual.photo ? (
                <img
                  src={visual.photo}
                  alt={visual.photoAlt ?? visual.name}
                  decoding="async"
                  className="h-[84px] w-[84px] shrink-0 rounded-full object-cover object-top ring-4 ring-amber-300 shadow-[0_0_32px_rgba(251,191,36,0.45)]"
                />
              ) : (
                <span className="flex h-[84px] w-[84px] shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-amber-200 to-amber-500 ring-4 ring-amber-100/40 shadow-[0_0_32px_rgba(251,191,36,0.5)]">
                  <Medal className="h-11 w-11 text-gray-950" strokeWidth={2.25} />
                </span>
              )}
              <p className="inline-flex items-center rounded-full bg-amber-300 px-5 py-1 text-[30px] font-black leading-snug text-gray-950">
                {visual.badge}
              </p>
            </div>
          )}
          {!roomy &&
            level < 4 &&
            (visual.photo ? (
              <img
                src={visual.photo}
                alt={visual.photoAlt ?? visual.name}
                decoding="async"
                className={cn(
                  "relative shrink-0 rounded-full object-cover object-top ring-4 ring-amber-300 shadow-[0_0_40px_rgba(251,191,36,0.45)]",
                  level < 3 ? "h-40 w-40" : "h-32 w-32",
                )}
              />
            ) : (
              <span
                className={cn(
                  "relative flex shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-amber-200 to-amber-500 ring-4 ring-amber-100/40 shadow-[0_0_40px_rgba(251,191,36,0.5)]",
                  level < 3 ? "h-32 w-32" : "h-24 w-24",
                )}
              >
                <Medal className={cn("text-gray-950", level < 3 ? "h-16 w-16" : "h-12 w-12")} strokeWidth={2.25} />
              </span>
            ))}
          {!roomy && (
            <p
              className={cn(
                "relative inline-flex items-center gap-2 rounded-full bg-amber-300 px-5 py-1 font-black text-gray-950",
                level < 4 ? "mt-4 text-[28px]" : "text-[28px]",
                "leading-snug",
              )}
            >
              {visual.badge}
            </p>
          )}
          <p
            className={cn(
              "relative whitespace-nowrap font-black text-white [text-shadow:0_0_24px_rgba(251,191,36,0.35)]",
              roomy ? "mt-5 text-[68px]" : level === 1 ? "mt-4 text-[68px]" : level === 2 ? "mt-3 text-[60px]" : "mt-3 text-[54px]",
              "leading-none",
            )}
          >
            {visual.date}
          </p>
          <p
            className={cn(
              "relative font-black text-primary",
              roomy ? "mt-3 text-[46px]" : level < 3 ? "mt-2 text-[42px]" : "mt-1 text-[36px]",
              "leading-snug",
            )}
          >
            {visual.time}
          </p>
          {level < 3 && (
            <p className={cn("relative mt-1 font-bold text-gray-300", roomy ? "text-[30px]" : "text-[28px]", "leading-snug")}>{visual.sub}</p>
          )}
        </div>
      );
    case "style":
      return (
        <div className={panel(level)}>
          <div className="flex items-center justify-between gap-3">
            <p className={cn("truncate font-black text-white", roomy ? "text-[34px]" : "text-[30px]", "leading-snug")}>{visual.title}</p>
            <Sample />
          </div>
          <div className={roomy ? "mt-6 space-y-5" : level === 1 ? "mt-4 space-y-3" : "mt-3 space-y-2"}>
            {(level === 4 ? visual.bars.slice(0, 2) : visual.bars).map((b) => (
              <div key={b.label} className={cn("flex items-center", roomy ? "gap-4" : "gap-3")}>
                <span
                  className={cn(
                    "shrink-0 truncate font-bold text-gray-200",
                    roomy ? "w-[210px] text-[32px]" : "w-[180px] text-[28px]",
                    "leading-snug",
                  )}
                >
                  {b.label}
                </span>
                <span className={cn("flex-1 overflow-hidden rounded-full bg-white/10", roomy ? "h-6" : "h-4")}>
                  <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(5, b.value))}%` }} />
                </span>
              </div>
            ))}
          </div>
          {level < 3 && (
            <p className={cn("truncate font-bold text-gray-400", roomy ? "mt-6 text-[30px]" : "mt-3 text-[28px]", "leading-snug")}>
              {visual.foot}
            </p>
          )}
        </div>
      );
    case "timer":
      return (
        <div className={cn(panel(level), "items-center text-center")}>
          <p className={cn("font-bold text-gray-300", roomy ? "text-[32px]" : "text-[28px]", "leading-snug")}>{visual.preset}</p>
          <p
            className={cn(
              "font-black tabular-nums text-primary",
              roomy ? "mt-3 text-[150px]" : level === 1 ? "mt-1 text-[104px]" : level === 2 ? "text-[92px]" : "text-[80px]",
              "leading-none",
            )}
          >
            {visual.clock}
          </p>
          <div className={cn("flex items-center", roomy ? "mt-4 gap-4" : "mt-2 gap-3")}>
            <span className={cn("font-black text-white", roomy ? "text-[34px]" : "text-[30px]", "leading-snug")}>{visual.round}</span>
            <span className={cn("flex", roomy ? "gap-2" : "gap-1.5")} aria-hidden>
              {Array.from({ length: visual.rounds }, (_, i) => (
                <span
                  key={i}
                  className={cn("rounded-full", roomy ? "h-5 w-5" : "h-3.5 w-3.5", i === 0 ? "bg-primary" : "bg-white/20")}
                />
              ))}
            </span>
          </div>
          {level < 4 && (
            <p className={cn("font-bold text-gray-400", roomy ? "mt-2 text-[30px]" : "mt-1 text-[28px]", "leading-snug")}>{visual.sub}</p>
          )}
        </div>
      );
    case "brand":
      // 제휴 브랜드(BOXRAW) — 어두운 TV 위에 흰 판 + 공식 로고(검정) · 알약 · 지점 한 줄
      return (
        <div className={cn(panel(level), "items-center text-center")}>
          <span
            className={cn(
              "flex w-full items-center justify-center rounded-2xl bg-white",
              roomy ? "px-12 py-12" : level < 3 ? "px-10 py-8" : "px-8 py-6",
            )}
          >
            <img src={visual.logo} alt={visual.logoAlt} className={cn("h-auto w-full", roomy ? "max-w-[340px]" : "max-w-[300px]")} />
          </span>
          <p
            className={cn(
              "inline-flex items-center gap-2 rounded-full bg-primary px-5 py-1.5 font-black text-gray-950",
              roomy ? "mt-6 text-[32px]" : level < 3 ? "mt-5 text-[30px]" : "mt-3 text-[30px]",
              "leading-snug",
            )}
          >
            <ShieldCheck className="h-8 w-8 shrink-0" strokeWidth={2.5} />
            {visual.badge}
          </p>
          {level < 4 && (
            <p className={cn("font-bold text-gray-300", roomy ? "mt-3 text-[30px]" : "mt-2 text-[28px]", "leading-snug")}>{visual.sub}</p>
          )}
        </div>
      );
    case "pass":
      // 넉넉한 단계는 이름 · 설명을 두 줄로(카드가 칸을 채우게) · 나머지는 한 줄(이름 ↔ 설명)
      return (
        <div className={panel(level)}>
          <div
            className={cn(
              "rounded-2xl bg-white/[0.06] ring-1 ring-inset ring-white/10",
              roomy ? "px-6 py-4" : "flex items-baseline justify-between gap-3 px-4 py-2",
            )}
          >
            <span className={cn("shrink-0 font-black text-gray-200", roomy ? "block text-[34px]" : "text-[30px]", "leading-snug")}>
              {visual.nowLabel}
            </span>
            <span className={cn("truncate font-bold text-gray-400", roomy ? "mt-1 block text-[30px]" : "text-[28px]", "leading-snug")}>
              {visual.nowSub}
            </span>
          </div>
          <ArrowDown
            className={cn("mx-auto shrink-0 text-primary", roomy ? "my-3 h-12 w-12" : level < 3 ? "my-2 h-9 w-9" : "my-1 h-7 w-7")}
            strokeWidth={3}
            aria-hidden
          />
          <div
            className={cn(
              "rounded-2xl bg-primary/10 ring-2 ring-inset ring-primary/60",
              roomy ? "px-6 py-4" : "flex items-baseline justify-between gap-3 px-4 py-2",
            )}
          >
            <span className={cn("shrink-0 font-black text-white", roomy ? "block text-[34px]" : "text-[30px]", "leading-snug")}>
              {visual.nextLabel}
            </span>
            <span className={cn("truncate font-bold text-primary", roomy ? "mt-1 block text-[30px]" : "text-[28px]", "leading-snug")}>
              {visual.nextSub}
            </span>
          </div>
        </div>
      );
  }
};

interface Props {
  notice: GymNotice;
  /** 이번 1분 안의 몇 번째 공지 · 이번 1분에 모두 몇 장(맨 위 칸 막대) */
  index: number;
  total: number;
  /** 이 공지가 시작한 시각(ms) · 한 장 길이(ms) */
  startedAt: number;
  ms: number;
}

const GymNoticeBoard = ({ notice, index, total, startedAt, ms }: Props) => {
  const [offset] = useState(() => Math.min(ms, Math.max(0, Date.now() - startedAt)));
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const leftRef = useRef<HTMLDivElement | null>(null);
  const visualRef = useRef<HTMLDivElement | null>(null);
  const [leftLevel, setLeftLevel] = useState<Tv2Level>(0);
  const [rightLevel, setRightLevel] = useState<Tv2Level>(0);
  const [measure, setMeasure] = useState(0);

  // 칸 높이가 바뀌거나 글꼴이 오면 0단계부터 다시 (가치 전달과 같은 방식)
  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    let last = el.clientHeight;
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
    const timers = [1_200, 3_500].map((t) => window.setTimeout(restart, t));
    const ro =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => {
            const h = el.clientHeight;
            if (Math.abs(h - last) > 2) {
              last = h;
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

  // 그린 뒤 넘치면(높이 · 너비 — 1px 넘침도 넘침 · 그림은 안쪽 판의 높이까지) 그쪽만 한 단계 작게(4단계가 끝)
  useLayoutEffect(() => {
    if (leftLevel < TV2_MAX_LEVEL && overflows(leftRef.current)) setLeftLevel(nextTv2Level);
    if (rightLevel < TV2_MAX_LEVEL && visualOverflows(visualRef.current)) setRightLevel(nextTv2Level);
  }, [leftLevel, rightLevel, measure]);

  const f = TV2_FIT_LEFT[leftLevel];
  const q = TV2_FIT_QR[rightLevel];
  return (
    <article
      aria-label={`체육관 공지 · ${notice.tag}`}
      data-notice={notice.id}
      data-fit={`${leftLevel}-${rightLevel}`}
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-3xl border border-white/10 px-8 pb-5 pt-4 animate-in fade-in duration-500"
      style={TV2_CARD_BG}
    >
      <Segments index={index} total={total} offset={offset} ms={ms} />

      <header className="mt-3 flex items-center justify-between gap-6">
        <Tv2TabPills active="notice" tag={notice.tag} />
        <span className="min-w-0 truncate text-[28px] font-bold leading-none text-gray-400">{REEL_SIGN}</span>
      </header>

      <div ref={bodyRef} className="mt-4 flex min-h-0 flex-1 gap-8">
        {/* 왼쪽: 세 묶음 — 상황 · 제목 · 답 / 내용 / 맺는 한 줄 — 칸 높이에 고르게(빈 칸이 한쪽에 몰리지 않게) */}
        <div ref={leftRef} className="flex min-w-0 flex-1 flex-col justify-between overflow-hidden">
          <div>
            {/* 줄 높이는 글 크기 뒤에 — cn(tailwind-merge)은 뒤에 오는 글 크기가 앞의 leading 을 지운다.
                상황 · 제목 · 답은 한 줄씩(whitespace-nowrap) — 칸보다 길면 너비 넘침으로 한 단계 작게 */}
            <p className={cn("whitespace-nowrap font-bold text-gray-300", f.kicker, "leading-tight")}>{notice.kicker}</p>
            <h2 className={cn("whitespace-nowrap font-black text-white", f.hook)}>
              <span className="block">{notice.hook[0]}</span>
              <span className="block">
                <span className="rounded-xl bg-primary px-3 text-gray-950 [box-decoration-break:clone]">{notice.hook[1]}</span>
              </span>
            </h2>
            <p
              className={cn("whitespace-nowrap font-black text-primary", FADE, f.answer, "leading-tight")}
              style={beat(NOTICE_BEATS.answer, offset)}
            >
              {notice.answer}
            </p>
          </div>
          <ul className={f.proofs}>
            {notice.proofs.map((p, i) => (
              <li
                key={p}
                className={cn("flex items-center gap-3", FADE)}
                style={beat(NOTICE_BEATS.proofs[Math.min(i, NOTICE_BEATS.proofs.length - 1)], offset)}
              >
                <span className={cn("flex shrink-0 items-center justify-center rounded-full bg-primary/15", f.chip)} aria-hidden>
                  <Check className={cn("text-primary", f.check)} strokeWidth={3.2} />
                </span>
                <span className={cn("min-w-0 truncate font-bold text-gray-100", f.proof)}>{p}</span>
              </li>
            ))}
          </ul>
          <div className={cn(f.ease, FADE)} style={beat(NOTICE_BEATS.ease, offset)}>
            <p
              className={cn(
                "inline-flex max-w-full items-center gap-3 rounded-2xl bg-white/[0.07] px-4 ring-1 ring-inset ring-white/10",
                f.pill,
              )}
            >
              <ShieldCheck className="h-8 w-8 shrink-0 text-primary" />
              <span className="truncate text-[28px] font-bold leading-snug text-gray-100">{notice.ease}</span>
            </p>
          </div>
        </div>

        {/* 오른쪽: 그림 → QR 하나(있을 때만) */}
        <div className="flex w-[440px] shrink-0 flex-col gap-3">
          <div
            ref={visualRef}
            className={cn("min-h-0 flex-1 overflow-hidden", FADE)}
            style={beat(NOTICE_BEATS.visual, offset)}
          >
            <NoticeVisual visual={notice.visual} level={rightLevel} />
          </div>
          {notice.qr && (
            <div
              className={cn("flex shrink-0 items-center rounded-2xl bg-white", rightLevel === 0 ? "gap-5 p-3.5" : "gap-4 p-3", FADE)}
              style={beat(NOTICE_BEATS.qr, offset)}
            >
              <QRCodeSVG value={noticeQrUrl(notice.qr.path)} size={q.qr} level="M" marginSize={0} />
              <div className="min-w-0">
                <p
                  className={cn(
                    "whitespace-nowrap font-black text-gray-900",
                    rightLevel === 0 ? "text-[32px]" : "text-[30px]",
                    "leading-tight",
                  )}
                >
                  {q.oneLine ? (
                    `${notice.qr.caption[0]} ${notice.qr.caption[1]}`
                  ) : (
                    <>
                      {notice.qr.caption[0]}
                      <br />
                      {notice.qr.caption[1]}
                    </>
                  )}
                </p>
                <p className="mt-1 text-[28px] font-bold leading-tight text-gray-500">카메라로 찍어요</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </article>
  );
};

export default GymNoticeBoard;

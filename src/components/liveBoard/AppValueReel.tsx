/**
 * 라이브보드 TV 2번 「마이복서153 가치 전달」 (2026-11-18 대표님 「마이복서153 가치전달하는 영상을 돌리자 1분 간격으로 …
 * 너의 최고성능 프롬프트로 설득력있게 작성해줘」)
 *
 * 1분마다 장면 하나 — 영상처럼 차례로 나타난다(나타날 때 페이드 한 번씩 · 그 뒤엔 그대로 · 무한 움직임 없음):
 *   0초 훅(1줄 상황 + 2줄 빈칸 질문 — 2줄째 민트 칠, 153 쇼츠 프레임) → 2.5초 답 → 3.5초 그림 → 4.5 · 5.5 · 6.5초 증거 세 줄 →
 *   8초 의심 해소 → 9.5초 QR. 맨 위 막대가 장면 수만큼 칸으로 나뉘어 지금 장면이 1분 동안 찬다(인스타 스토리처럼).
 * 장면은 시계로 고른다(분 % 장면 수) — TV 를 껐다 켜도 · 20분 새로고침에도 이어서, 중간에 켜면 그 장면의 그 자리부터.
 * 숫자는 board_app_pulse(TV 열쇠 · 지난 28일 합계) — 함수가 없거나 못 읽으면 숫자 없이 같은 장면(글은 src/lib/appValueReel.ts).
 * 글자는 28px 이상. 칸 높이에 맞춰 네 단계 중 넘치지 않는 가장 큰 것 — 왼쪽 글(FIT_LEFT)과 오른쪽 그림 · QR(FIT_RIGHT)을 따로 잰다.
 *   칸 높이가 바뀌면(153 RECORD 띠가 생기고 사라질 때 · 글꼴이 늦게 올 때) 0단계부터 다시 잰다.
 * 2026-11-26 「체육관 공지사항」 탭: 공지가 있는 지점은 Tv2Tabs 가 이 장면과 공지를 1분씩 번갈아 — 그때는 tabs 로 시계 · 두 분에 한 장면 ·
 *   머리 두 탭 표시를 받는다(없으면 예전 그대로).
 * 2026-12-22 「라이브 보드2번도 업그레이드」: 공지 카드(GymNoticeBoard)와 같은 틀 · 같은 단계(tv2CardFit.ts) — 넉넉한 단계(0)를 더해
 *   아래 띠가 세 줄로 줄어 커진 카드를 채운다 · 왼쪽 세 묶음이 칸 높이에 고르게 · 넘침은 높이와 너비 모두 잰다.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { Check, ShieldCheck } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { readBoardKey } from "@/lib/boardKey";
import { kstToday } from "@/lib/attendanceCheer";
import {
  REEL_SIGN,
  SCENE_BEATS,
  SCENE_MS,
  buildReel,
  normalizePulse,
  sceneIndexAt,
  type AppPulse,
  type MileageRules,
  type ValueScene,
} from "@/lib/appValueReel";
import { AppValueVisual } from "@/components/liveBoard/AppValueVisuals";
import Tv2TabPills from "@/components/liveBoard/Tv2TabPills";
import {
  TV2_CARD_BG,
  TV2_FIT_LEFT,
  TV2_FIT_QR,
  TV2_MAX_LEVEL,
  nextTv2Level,
  overflows,
  visualOverflows,
  type Tv2Level,
} from "@/components/liveBoard/tv2CardFit";
import { cn } from "@/lib/utils";

// 글 크기 단계(왼쪽 글 · 오른쪽 그림 · QR)는 공지 카드와 같은 표 — tv2CardFit.ts (2026-12-22 · 예전엔 이 파일에 네 단계 표가 따로 있었다)

async function fetchAppPulse(branchName: string): Promise<AppPulse | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any).rpc("board_app_pulse", {
      p_branch: branchName,
      p_key: readBoardKey(branchName),
    });
    if (error) return null;
    return normalizePulse(data);
  } catch {
    return null;
  }
}

/** 나타날 때 페이드 한 번 — 장면 중간에 켜졌으면 지난 차례는 바로 보인다 */
const beat = (ms: number, offset: number) => ({
  animationDelay: `${Math.max(0, ms - offset)}ms`,
  animationFillMode: "both" as const,
});
// transition-none: duration-700 은 transition-duration 도 함께 정한다 — 그러면 글 크기 단계를 바꿀 때 글자 · 여백이 0.7초 동안
// 천천히 바뀌어 넘치는지 잴 때 옛 크기를 읽는다(2026-11-18 화면 시험에서 찾음). 나타날 때 페이드만 남긴다.
const FADE = "animate-in fade-in duration-700 transition-none";

/** 맨 위 장면 칸 — 지난 칸은 찼고, 지금 칸은 1분 동안 찬다 */
const Segments = ({ index, total, offset }: { index: number; total: number; offset: number }) => {
  const [full, setFull] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setFull(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const start = Math.min(1, offset / SCENE_MS);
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
                transition: full ? `transform ${Math.max(0, SCENE_MS - offset)}ms linear` : "none",
              }}
            />
          )}
        </span>
      ))}
    </div>
  );
};

const SceneView = ({
  scene,
  startedAt,
  index,
  total,
  tabbed = false,
}: {
  scene: ValueScene;
  startedAt: number;
  index: number;
  total: number;
  /** 「체육관 공지사항」 탭과 번갈아 도는 지점 — 머리 왼쪽을 두 탭 표시로 */
  tabbed?: boolean;
}) => {
  const [offset] = useState(() => Math.min(SCENE_MS, Math.max(0, Date.now() - startedAt)));
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const leftRef = useRef<HTMLDivElement | null>(null);
  const visualRef = useRef<HTMLDivElement | null>(null);
  const [leftLevel, setLeftLevel] = useState<Tv2Level>(0);
  const [rightLevel, setRightLevel] = useState<Tv2Level>(0);
  const [measure, setMeasure] = useState(0);

  // 칸 높이가 바뀌거나 글꼴이 오면(웹 글꼴은 글자 묶음마다 늦게 온다) 0단계부터 다시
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
    // 글꼴 · 아래 띠가 늦게 자리 잡는 TV 도 있어 처음 몇 초 안에 두 번 더(다시 재는 동안은 그리기 전이라 보이지 않는다)
    const timers = [1_200, 3_500].map((ms) => window.setTimeout(restart, ms));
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

  // 그린 뒤 넘치면(높이 · 너비 — 1px 넘침도 넘침 · 둥근 테두리 아래가 잘린다 · 그림은 안쪽 판의 높이까지) 그쪽만 한 단계 작게(4단계가 끝)
  useLayoutEffect(() => {
    if (leftLevel < TV2_MAX_LEVEL && overflows(leftRef.current)) setLeftLevel(nextTv2Level);
    if (rightLevel < TV2_MAX_LEVEL && visualOverflows(visualRef.current)) setRightLevel(nextTv2Level);
  }, [leftLevel, rightLevel, measure]);

  const f = TV2_FIT_LEFT[leftLevel];
  const r = TV2_FIT_QR[rightLevel];
  return (
    <article
      aria-label={`마이복서153 · ${scene.tag}`}
      data-scene={scene.id}
      data-fit={`${leftLevel}-${rightLevel}`}
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-3xl border border-white/10 px-8 pb-5 pt-4 animate-in fade-in duration-500"
      style={TV2_CARD_BG}
    >
      <Segments index={index} total={total} offset={offset} />

      <header className="mt-3 flex items-center justify-between gap-6">
        {tabbed ? (
          <Tv2TabPills active="value" tag={scene.tag} />
        ) : (
          <div className="flex shrink-0 items-center gap-3">
            <span className="text-[28px] font-black leading-none text-primary">마이복서153</span>
            <span className="rounded-full bg-white/10 px-4 py-1 text-[28px] font-black leading-none text-white">
              {scene.tag}
            </span>
          </div>
        )}
        <span className="min-w-0 truncate text-[28px] font-bold leading-none text-gray-400">{REEL_SIGN}</span>
      </header>

      <div ref={bodyRef} className="mt-4 flex min-h-0 flex-1 gap-8">
        {/* 왼쪽: 세 묶음 — 훅 · 답 / 증거 / 의심 해소 — 칸 높이에 고르게(빈 칸이 한쪽에 몰리지 않게) */}
        <div ref={leftRef} className="flex min-w-0 flex-1 flex-col justify-between overflow-hidden">
          <div>
            {/* 줄 높이는 글 크기 뒤에 — cn(tailwind-merge)은 뒤에 오는 글 크기가 앞의 leading 을 지운다.
                상황 · 제목 · 답은 한 줄씩(whitespace-nowrap) — 칸보다 길면 너비 넘침으로 한 단계 작게 */}
            <p className={cn("whitespace-nowrap font-bold text-gray-300", f.kicker, "leading-tight")}>{scene.kicker}</p>
            <h2 className={cn("whitespace-nowrap font-black text-white", f.hook)}>
              {scene.hook.map((line, i) =>
                i === scene.hook.length - 1 && scene.hook.length > 1 ? (
                  <span key={i} className="block">
                    <span className="rounded-xl bg-primary px-3 text-gray-950 [box-decoration-break:clone]">{line}</span>
                  </span>
                ) : (
                  <span key={i} className="block">
                    {line}
                  </span>
                ),
              )}
            </h2>
            <p
              className={cn("whitespace-nowrap font-black text-primary", FADE, f.answer, "leading-tight")}
              style={beat(SCENE_BEATS.answer, offset)}
            >
              {scene.answer}
            </p>
          </div>
          <ul className={f.proofs}>
            {scene.proofs.map((p, i) => (
              <li
                key={p}
                className={cn("flex items-center gap-3", FADE)}
                style={beat(SCENE_BEATS.proofs[Math.min(i, SCENE_BEATS.proofs.length - 1)], offset)}
              >
                <span className={cn("flex shrink-0 items-center justify-center rounded-full bg-primary/15", f.chip)} aria-hidden>
                  <Check className={cn("text-primary", f.check)} strokeWidth={3.2} />
                </span>
                <span className={cn("min-w-0 truncate font-bold text-gray-100", f.proof)}>{p}</span>
              </li>
            ))}
          </ul>
          <div className={cn(f.ease, FADE)} style={beat(SCENE_BEATS.ease, offset)}>
            <p
              className={cn(
                "inline-flex max-w-full items-center gap-3 rounded-2xl bg-white/[0.07] px-4 ring-1 ring-inset ring-white/10",
                f.pill,
              )}
            >
              <ShieldCheck className="h-8 w-8 shrink-0 text-primary" />
              <span className="truncate text-[28px] font-bold leading-snug text-gray-100">{scene.ease}</span>
            </p>
          </div>
        </div>

        {/* 오른쪽: 그림 → QR 하나 */}
        <div className="flex w-[440px] shrink-0 flex-col gap-3">
          <div ref={visualRef} className={cn("min-h-0 flex-1 overflow-hidden", FADE)} style={beat(SCENE_BEATS.visual, offset)}>
            <AppValueVisual visual={scene.visual} level={rightLevel} />
          </div>
          <div
            className={cn("flex shrink-0 items-center rounded-2xl bg-white", rightLevel === 0 ? "gap-5 p-3.5" : "gap-4 p-3", FADE)}
            style={beat(SCENE_BEATS.qr, offset)}
          >
            <QRCodeSVG value={scene.qr.url} size={r.qr} level="M" marginSize={0} />
            <div className="min-w-0">
              <p
                className={cn(
                  "whitespace-nowrap font-black text-gray-900",
                  rightLevel === 0 ? "text-[32px]" : "text-[30px]",
                  "leading-tight",
                )}
              >
                {r.oneLine ? (
                  `${scene.qr.caption[0]} ${scene.qr.caption[1]}`
                ) : (
                  <>
                    {scene.qr.caption[0]}
                    <br />
                    {scene.qr.caption[1]}
                  </>
                )}
              </p>
              <p className="mt-1 text-[28px] font-bold leading-tight text-gray-500">카메라로 찍어요</p>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
};

interface Props {
  branchName: string;
  /** 수상자 축하가 읽은 마일리지 규칙 — board_app_pulse 가 없을 때 예비 */
  awardsRules?: MileageRules | null;
  /**
   * 「체육관 공지사항」 탭과 번갈아 돌 때(Tv2Tabs · 2026-11-26) — 바깥이 주는 시계(now) · 몇 분에 한 장면씩(pace) · 머리에 두 탭 표시.
   * 없으면 예전 그대로(자기 시계 · 1분마다 · 머리 「마이복서153」).
   */
  tabs?: { now: number; pace: number };
}

const AppValueReel = ({ branchName, awardsRules = null, tabs }: Props) => {
  const { data: pulse, isPending } = useQuery({
    queryKey: ["153tv", "app-pulse", branchName],
    queryFn: () => fetchAppPulse(branchName),
    staleTime: 30 * 60 * 1000,
    refetchInterval: 30 * 60 * 1000,
    retry: 1,
    enabled: !!branchName,
  });

  // 1분이 바뀌는 순간마다 다시 그린다(시계 기준) — 탭 보드가 시계를 주면(tabs) 자기 시계는 쉰다
  const driven = !!tabs;
  const [ownNow, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (driven) return;
    let t = 0;
    const schedule = () => {
      const wait = SCENE_MS - (Date.now() % SCENE_MS) + 40;
      t = window.setTimeout(() => {
        setNow(Date.now());
        schedule();
      }, wait);
    };
    schedule();
    return () => window.clearTimeout(t);
  }, [driven]);
  const now = tabs?.now ?? ownNow;

  const today = kstToday(now);
  const scenes = useMemo(
    () => buildReel({ branch: branchName, pulse: pulse ?? null, awardsRules, today }),
    [branchName, pulse, awardsRules, today],
  );

  // 숫자를 읽는 동안은 비워 둔다(장면 수가 바뀌며 바로 다른 장면으로 넘어가지 않게) — 못 읽으면 숫자 없이
  if (isPending && !!branchName) return null;
  if (!scenes.length) return null;

  const index = sceneIndexAt(now, scenes.length, tabs?.pace ?? 1);
  const scene = scenes[index];
  const startedAt = now - (now % SCENE_MS);
  return (
    <SceneView
      key={`${scene.id}:${startedAt}`}
      scene={scene}
      startedAt={startedAt}
      index={index}
      total={scenes.length}
      tabbed={driven}
    />
  );
};

export default AppValueReel;

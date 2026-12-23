/**
 * 🌱 라이브보드 2번 화면 오른쪽 기둥 — 「오늘의 1분 성장」 (2026-11-17 대표님 「다음진행」 · 오늘의 1분 성장 2단계 · 선릉역점부터)
 *   보고서 「2단계. 체육관으로」: 앱 카드는 평일 하루 17명, 체육관에는 43명 — 같은 글을 TV 로도 만나게.
 *   · 그날 글의 코너 · 제목 · 한 줄 · 오늘 하나. 사이니지에는 퀴즈를 올리지 않는다(같은 날 대표님 「사이니지에 퀴즈는 올리지마」)
 *     — 화요일 O/X 날도 문제 · O · X · '정답' 없이 같은 모양(코너는 「복싱 상식」), 문제는 앱 홈 카드에만.
 *   · 날짜는 쓰지 않는다 — 바로 위 TV 막대에 날짜 · 시각이 있다(같은 숫자는 한 화면에 한 번).
 *   · 번들에 든 글로만 그린다(서버를 부르지 않는다 — 통신이 끊겨도 나온다). 글자는 28px 이상 · 움직임은 나타날 때 페이드 한 번.
 * 2026-12-22 대표님 「전체적인 디자인을 다시 해줘 대기업처럼」 → 시안 → 「적용하자」: 포스터 옆 둥근 기둥(폭 452px) —
 *   새싹 3D · 코너 알약 · 큰 제목 · 한 줄 · 「오늘 하나」 판 · 맨 아래 흰 QR 판(앱 홈 — 예전 맨 위 「내 레벨 보기」 QR 과 같은 주소).
 *   글이 길어 넘치면 다섯 단계로 작게(제목 60 → 40px · 마지막엔 한 줄 · 설명을 뺀다).
 *   글 · 계산은 src/lib/growthStage2.ts (tvGrowthOf).
 */
import { useLayoutEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";

import { TV2_MAX_LEVEL, TV2_RAIL_BG, TV2_XMAS_RAIL_BG, innerOverflows, nextTv2Level, pickLevel, type Tv2Level } from "@/components/liveBoard/tv2CardFit";
import { useXmas } from "@/components/liveBoard/xmas/xmasContext";
import { icon3dSrc } from "@/lib/emoji3d/map";
import type { TvGrowth } from "@/lib/growthStage2";
import { cn } from "@/lib/utils";

/** 앱 홈 QR — 예전 TV 2번 머리의 「내 레벨 보기」 QR 과 같은 주소(어디서 왔는지 from=tv) */
export const TV_APP_QR_URL = "https://myboxer153.com/?from=tv";

const LiveBoardGrowthCard = ({ model }: { model: TvGrowth }) => {
  const xmas = useXmas(); // 🎄 12/23~12/31 — 바탕만 상록빛 · 금실 테두리
  const rootRef = useRef<HTMLElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [level, setLevel] = useState<Tv2Level>(0);
  const [measure, setMeasure] = useState(0);
  const key = `${model.headline}|${model.sub}|${model.actionTitle}|${model.actionBody}`;

  // 글이 바뀌거나 · 칸 크기가 바뀌거나 · 글꼴이 오면 0단계부터 다시
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    let alive = true;
    let last = `${el.clientWidth}x${el.clientHeight}`;
    const restart = () => {
      if (!alive) return;
      setLevel(0);
      setMeasure((m) => m + 1);
    };
    restart();
    const fonts = typeof document === "undefined" ? undefined : document.fonts;
    fonts?.ready?.then(restart).catch(() => {});
    fonts?.addEventListener?.("loadingdone", restart);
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
  }, [key]);

  // 그린 뒤 제목 칸이 넘치면 한 단계 작게
  useLayoutEffect(() => {
    if (level < TV2_MAX_LEVEL && innerOverflows(bodyRef.current)) setLevel(nextTv2Level);
  }, [level, measure]);

  return (
    <aside
      ref={rootRef}
      aria-label="오늘의 1분 성장"
      data-fit={level}
      className="flex h-full min-h-0 w-full flex-col overflow-hidden rounded-[36px] px-9 pb-8 pt-10 text-[#F4F7F8] animate-in fade-in duration-700"
      style={xmas ? TV2_XMAS_RAIL_BG : TV2_RAIL_BG}
    >
      <div className="flex shrink-0 items-center gap-3">
        <img src={icon3dSrc("seedling")} alt="" aria-hidden draggable={false} className="-my-1 h-[46px] w-[46px] shrink-0" />
        <span className="whitespace-nowrap text-[30px] font-extrabold leading-none text-[#7CF0D2]">오늘의 1분 성장</span>
      </div>

      {/* 코너 · 제목 · 한 줄 — 남는 높이의 가운데 */}
      <div ref={bodyRef} className="flex min-h-0 flex-1 items-center overflow-hidden">
        <div className="w-full">
          {model.corner && (
            <span
              className={cn(
                "inline-block rounded-full bg-white px-[18px] py-[9px] text-[28px] font-extrabold leading-none text-[#0B0F12]",
                level <= 1 ? "mb-[22px]" : "mb-4",
              )}
            >
              {model.corner}
            </span>
          )}
          {/* 줄 간격은 크기 뒤에 — cn(tailwind-merge)은 뒤에 오는 글씨 크기가 앞의 leading 을 지운다 */}
          <h2
            className={cn(
              "break-keep font-black tracking-[-0.03em]",
              pickLevel(level, ["text-[60px]", "text-[54px]", "text-[48px]", "text-[44px]", "text-[40px]"] as const),
              "leading-[1.14]",
            )}
          >
            {model.headline}
          </h2>
          {model.sub && level < 4 && (
            <p
              className={cn(
                "break-keep font-bold text-[#A9B4BB]",
                pickLevel(level, ["mt-[18px] text-[32px]", "mt-4 text-[30px]", "mt-3.5 text-[28px]", "mt-3 text-[28px]", "mt-3 text-[28px]"] as const),
                "leading-[1.35]",
              )}
            >
              {model.sub}
            </p>
          )}
        </div>
      </div>

      {model.actionTitle && (
        <div
          className={cn(
            "shrink-0 rounded-[26px] border border-white/[0.08] bg-white/[0.05]",
            level <= 1 ? "px-[26px] py-6" : "px-6 py-5",
          )}
        >
          <p className="text-[28px] font-extrabold leading-none text-[#7CF0D2]">오늘 하나</p>
          <p
            className={cn(
              "mt-3 break-keep font-black",
              pickLevel(level, ["text-[38px]", "text-[34px]", "text-[32px]", "text-[30px]", "text-[30px]"] as const),
              "leading-[1.2]",
            )}
          >
            {model.actionTitle}
          </p>
          {model.actionBody && level < 3 && (
            <p className={cn("mt-2.5 break-keep text-[28px] font-semibold text-[#A9B4BB]", level === 0 ? "leading-[1.4]" : "leading-[1.35]")}>
              {model.actionBody}
            </p>
          )}
        </div>
      )}

      {/* 앱 홈 QR — 이야기 전체는 앱 홈 카드에 */}
      <div className="mt-[18px] flex shrink-0 items-center gap-[18px] rounded-[24px] bg-white px-[18px] py-3.5">
        <QRCodeSVG value={TV_APP_QR_URL} size={level <= 1 ? 96 : 84} level="M" marginSize={0} className="shrink-0" />
        <div className="min-w-0">
          <p className="break-keep text-[30px] font-black leading-[1.15] text-[#0B0F12]">{model.foot}</p>
          <p className="mt-2 whitespace-nowrap text-[28px] font-bold leading-none text-[#6F7C84]">카메라로 찍어요</p>
        </div>
      </div>
    </aside>
  );
};

export default LiveBoardGrowthCard;

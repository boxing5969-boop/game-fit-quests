/**
 * 📺 라이브보드 TV 2번(/tv/<지점>/2) 화면 전체 — 2026-12-22 대표님 「라이브 보드2번도 업그레이드 하자 현재 공지사항용」 →
 *    「뭐가 달라진거야? 전체적인 디자인을 다시 해줘 대기업처럼 너의 최고성능 프름프트로」 → 시안 4장 → 「적용하자」.
 *
 *   ┌ 맨 위 막대(112px) ── 153 로고 · 지점 · 「153 건강과 행복.」 │ 가운데 탭(체육관 공지사항 1 / 5 · 마이복서153) │ ● n명 운동 중 · 날짜 · 시각
 *   ├ 무대 ─────────────── 포스터(공지 · 가치 전달 — LaunchEventBoard › Tv2Tabs) │ 오른쪽 기둥 「오늘의 1분 성장」 + 앱 홈 QR
 *   └ 아래 막대(80px) ──── 오늘 다녀간 회원(천천히 흐름) │ 🏆 랭킹 1 · 2 · 3위
 *   · 예전 2번 화면의 코치진 · 153 RECORD · 명예의 전당 띠는 없다(4번 화면 · 기본 화면에 그대로) — 이 화면은 공지 · 앱 소개가 주인공.
 *   · 오른쪽 기둥이 없는 지점(「오늘의 1분」을 켜지 않은 지점)은 앱 QR 을 맨 위 막대 오른쪽에 둔다(예전 「내 레벨 보기」 자리).
 *   · 글자 28px 이상(랭킹 이름 아래 리그 · 레벨 줄만 22px — 보조 정보) · 움직이는 것은 이름 띠 하나(TV 가볍게에서도) · 크롬 94(LG 웹OS)에서 그려지게.
 * 데이터(활동 중 인원 · 오늘 방문 · 랭킹 · 연결)는 LiveBoardPage 가 그대로 읽어 넘긴다 — 이 파일은 그리기만.
 */
import type { ReactNode } from "react";
import { QRCodeSVG } from "qrcode.react";

import logoWhite from "@/assets/branding/153-logo-white.png";
import birthdayCake from "@/assets/birthday/cake.webp";
import MedalMark from "@/components/MedalMark";
import LaunchEventBoard from "@/components/liveBoard/LaunchEventBoard";
import { TV_APP_QR_URL } from "@/components/liveBoard/LiveBoardGrowthCard";
import { Tv2SideRail, useTv2Side } from "@/components/liveBoard/LiveBoardSideSlot";
import { Tv2NowProvider, Tv2TechCtx, Tv2TopTabs } from "@/components/liveBoard/Tv2TabPills";
import { TV2_SCREEN_BG, TV2_XMAS_SCREEN_BG } from "@/components/liveBoard/tv2CardFit";
import { LightString, MerryChristmas, XmasSnow } from "@/components/liveBoard/xmas/XmasDecor";
import { XmasProvider } from "@/components/liveBoard/xmas/xmasContext";
import { icon3dSrc } from "@/lib/emoji3d/map";
import { REAL_TECH } from "@/data/realTech";
import { tvTechVideosFor } from "@/lib/tv2Tech";
import { RANK_LABELS, toGlobalLevel } from "@/lib/rankLabels";
import { cn } from "@/lib/utils";

export interface Tv2Visit {
  id: string;
  name: string;
  /** 지금 운동 중 — 밝게 + 민트 점 */
  active: boolean;
  birthday: boolean;
}

export interface Tv2Rank {
  id: string;
  name: string;
  rank: string;
  level: number;
}

/** 1 · 2 · 3위 동그라미 색 — 금 · 은 · 동 */
const RANK_DOT = ["#F7C948", "#D5DBE0", "#E0A36B"] as const;

interface Props {
  branchName: string;
  activeCount: number;
  now: Date;
  /** 실시간 연결 — 끊겼을 때만 시각 옆에 빨간 점 */
  connected: boolean;
  visits: Tv2Visit[];
  ranks: Tv2Rank[];
  /** 관리자로 열었을 때만 — 지점 전환 · 초기화 */
  tools?: ReactNode;
  /** 맨 위 가운데 알림(TV 열쇠 없음 등) */
  banner?: ReactNode;
  /** 화면 위에 뜨는 것(레벨업 · 시험 패널 · 소리 안내) */
  children?: ReactNode;
  /** 🎄 크리스마스 옷(xmasSkin.ts — 12/23~12/31) — 바탕 · 눈 · 맨 위 전구 줄 · 「Merry Christmas」 · 포스터 크리스마스 색 */
  xmas?: boolean;
}

/** 오늘 다녀간 회원 — 한 줄에 다 안 들어가니 아주 느리게 흘려 모두가 한 번씩 지나가게(두 벌을 이어 -50% 까지) */
const VisitsTicker = ({ visits }: { visits: Tv2Visit[] }) => (
  <div className="flex min-w-0 flex-1 items-center gap-[22px] overflow-hidden rounded-[22px] bg-[#0F1418] px-[26px]">
    <h2 className="shrink-0 whitespace-nowrap text-[28px] font-extrabold leading-none text-[#66727A]">오늘 다녀간 회원</h2>
    <div
      className="relative min-w-0 flex-1 overflow-hidden tv-mask"
      style={{
        maskImage: "linear-gradient(to right, transparent 0, #000 56px, #000 calc(100% - 56px), transparent 100%)",
        WebkitMaskImage: "linear-gradient(to right, transparent 0, #000 56px, #000 calc(100% - 56px), transparent 100%)",
      }}
    >
      <div
        className="flex w-max items-center whitespace-nowrap"
        style={{ animation: `tv-marquee ${Math.max(30, visits.length * 2.4)}s linear infinite` }}
      >
        {[0, 1].map((copy) => (
          <div key={copy} className="flex items-center gap-7 pr-7" aria-hidden={copy === 1}>
            {visits.map((v) => (
              <span key={`${copy}-${v.id}`} className="flex items-center gap-2">
                {v.active && <span className="h-[11px] w-[11px] shrink-0 rounded-full bg-[#2FD3A7]" aria-hidden />}
                <span className={cn("text-[30px] font-bold leading-none", v.active ? "text-white" : "text-white/50")}>{v.name}</span>
                {v.birthday && <img src={birthdayCake} alt="오늘 생일" draggable={false} className="h-7 w-7 shrink-0 select-none" />}
                <MedalMark animated userId={v.id} className="text-[24px]" />
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  </div>
);

/** 🏆 랭킹 1 · 2 · 3위 — 앱 랭킹 '전체'와 같은 순서(get_live_board_top3) */
const RankStrip = ({ ranks }: { ranks: Tv2Rank[] }) => (
  <div className="flex shrink-0 items-center gap-[18px] rounded-[22px] bg-[#0F1418] px-[22px]" aria-label="랭킹">
    <h2 className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[28px] font-extrabold leading-none text-[#F7C948]">
      <img src={icon3dSrc("trophy")} alt="" aria-hidden draggable={false} className="h-10 w-10" />
      랭킹
    </h2>
    {ranks.slice(0, 3).map((r, i) => (
      <div key={r.id} className="flex min-w-0 items-center gap-2.5">
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[22px] font-black leading-none text-[#0B0F12]"
          style={{ backgroundColor: RANK_DOT[i] ?? RANK_DOT[2] }}
        >
          {i + 1}
        </span>
        <div className="min-w-0">
          <p className="flex items-center gap-1 text-[28px] font-extrabold leading-none text-white">
            <span className="max-w-[170px] truncate">{r.name}</span>
            <MedalMark animated userId={r.id} />
          </p>
          <p className="mt-1.5 whitespace-nowrap text-[22px] font-bold leading-none tracking-[0.02em] text-[#66727A]">
            {RANK_LABELS[r.rank] ?? r.rank} · LV.{toGlobalLevel(r.rank, r.level)}
          </p>
        </div>
      </div>
    ))}
  </div>
);

const Tv2Screen = ({ branchName, activeCount, now, connected, visits, ranks, tools, banner, children, xmas = false }: Props) => {
  const side = useTv2Side(branchName);
  // 오른쪽 기둥(오늘의 1분)이 없으면 앱 QR 을 맨 위 막대에 (사전예약을 읽는 동안은 비워 둔다 — 자리가 바뀌며 깜빡이지 않게)
  const topQr = !!branchName && !side.pending && side.side !== "growth";
  const tech = tvTechVideosFor(branchName, REAL_TECH).length > 0;
  const bottom = visits.length > 0 || ranks.length > 0;
  return (
    <div
      className="fixed inset-0 flex select-none flex-col overflow-hidden text-[#F4F7F8]"
      style={xmas ? TV2_XMAS_SCREEN_BG : TV2_SCREEN_BG}
      data-season={xmas ? "xmas" : undefined}
    >
      {/* 🎄 눈은 바탕 바로 위(z -1 — 카드 뒤로만 보인다) · 전구 줄은 맨 위 가장자리(글은 그만큼 조금 아래로) */}
      {xmas && <XmasSnow className="-z-10 opacity-70" />}
      {xmas && <LightString className="pointer-events-none absolute inset-x-0 top-0" width={1920} span={160} sag={7} bulb={10} per={4} top={0} slice />}
      {banner}
      <XmasProvider value={xmas}>
      <Tv2TechCtx.Provider value={tech}>
      <Tv2NowProvider>
        {/* ── 맨 위 막대 ── */}
        <header className={cn("flex h-[112px] shrink-0 items-center px-10", xmas && "pt-4")}>
          <div className="flex min-w-0 items-center gap-[22px]">
            {/* 153 공식 로고 — 원본 비율 그대로(w-auto) */}
            <img src={logoWhite} alt="153 BOXING GYM" className="h-14 w-auto shrink-0" draggable={false} />
            <div className="flex min-w-0 flex-col gap-2 border-l-2 border-white/[0.08] pl-[22px]">
              <p className="truncate text-[32px] font-extrabold leading-none">{branchName || "지점"}</p>
              {xmas ? (
                <MerryChristmas size={40} className="-mb-2 -ml-[0.22em] -mt-2.5" />
              ) : (
                <p className="whitespace-nowrap text-[28px] font-semibold leading-none text-[#A9B4BB]">153 건강과 행복.</p>
              )}
            </div>
          </div>
          {/* 가운데 탭 — 양옆 사이 가운데(양옆 너비가 비슷해 화면 가운데에 온다 · 앱 QR 이 맨 위에 오는 지점도 겹치지 않게) */}
          <div className="flex min-w-0 flex-1 justify-center px-8">
            <Tv2TopTabs />
          </div>
          <div className="flex shrink-0 items-center gap-[30px]">
            {tools}
            <p className="flex items-baseline gap-2.5 whitespace-nowrap text-[30px] font-extrabold leading-none" aria-label={`${activeCount}명 운동 중`}>
              <span className="h-4 w-4 self-center rounded-full bg-[#2FD3A7] shadow-[0_0_18px_#2FD3A7]" aria-hidden />
              <span className="text-[48px] font-black tabular-nums text-[#2FD3A7]">{activeCount}</span>명 운동 중
            </p>
            <div className="text-right">
              {/* 사이니지 기기는 공장 초기 표준시(UTC 등)로 놓인 경우가 많아 timeZone 을 못 박는다 */}
              <p className="whitespace-nowrap text-[28px] font-semibold leading-none text-[#A9B4BB]">
                {now.toLocaleDateString("ko-KR", { month: "long", day: "numeric", weekday: "long", timeZone: "Asia/Seoul" })}
              </p>
              <p className="mt-2 flex items-center justify-end gap-2.5 whitespace-nowrap text-[44px] font-extrabold leading-none tabular-nums">
                {!connected && <span className="h-3 w-3 rounded-full bg-destructive" aria-label="연결 끊김" />}
                {now.toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Seoul" })}
              </p>
            </div>
            {topQr && (
              <div className="flex shrink-0 items-center gap-3 rounded-[18px] bg-white px-3 py-2.5">
                <QRCodeSVG value={TV_APP_QR_URL} size={72} level="M" marginSize={0} />
                <p className="text-[28px] font-black leading-[1.15] text-[#0B0F12]">
                  내 레벨
                  <br />
                  보기
                </p>
              </div>
            )}
          </div>
        </header>

        {/* ── 무대 — 포스터 + 오른쪽 기둥 ── */}
        <main className={cn("flex min-h-0 flex-1 gap-6 px-10 pt-3", !bottom && "pb-5")}>
          <div className="min-w-0 flex-1">{branchName && <LaunchEventBoard branchName={branchName} />}</div>
          <Tv2SideRail branchName={branchName} state={side} />
        </main>

        {/* ── 아래 막대 — 오늘 다녀간 회원 · 랭킹 ── */}
        {bottom && (
          <footer className="mb-5 mt-5 flex h-20 shrink-0 gap-4 px-10">
            {visits.length > 0 ? <VisitsTicker visits={visits} /> : <div className="flex-1" />}
            {ranks.length > 0 && <RankStrip ranks={ranks} />}
          </footer>
        )}
      </Tv2NowProvider>
      </Tv2TechCtx.Provider>
      </XmasProvider>
      {children}
    </div>
  );
};

export default Tv2Screen;

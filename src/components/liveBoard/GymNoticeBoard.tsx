/**
 * 라이브보드 TV 2번 「체육관 공지사항」 탭 — 공지 한 장 (2026-11-26 대표님 「우리 런칭이벤트 했던 사이니지 모니터에 체육관 공지사항 탭하나 만들자」)
 *
 * 2026-12-22 대표님 「전체적인 디자인을 다시 해줘 대기업처럼」 → 시안 → 「적용하자」: 가치 전달 장면과 같은 포스터 틀(Tv2Poster) —
 *   왼쪽 = 칩 → 상황 → 큰 제목 두 줄(둘째 줄 칸 색 칠) → 답 → 내용 세 줄 → 맺는 한 줄 / 오른쪽 = 공지 종류마다 색 칸 하나 + 그림 → QR 하나.
 *   칸 색: 행사 = 금 · 샤워실 = 크림 · 제휴 브랜드 = 흰 · 성향 검사 = 민트 · 타이머 = 산호 · 수강권 = 파랑(tv2ToneOfNotice).
 *   그림은 칸 색 위 글(칸 색 변수 · tv2CardFit.ts) + 3D 아이콘(메달 · 초시계 · 뇌 · 티켓 · 물방울) · 제품 사진.
 * 공지는 12초(5장일 때) — 나타날 때 차례 페이드(3초 안에 다 보임 · NOTICE_BEATS) · 무한 움직임 없음.
 * 글은 src/data/gymNotices.ts — 이 파일은 그리기만.
 */
import { useState } from "react";
import { ArrowDown, Check, ShieldCheck } from "lucide-react";

import Tv2Poster, { PosterIcon as Icon3d } from "@/components/liveBoard/Tv2Poster";
import { MerryChristmas, XmasTree } from "@/components/liveBoard/xmas/XmasDecor";
import { icon3dSrc } from "@/lib/emoji3d/map";
import { BOX, BOX2, INK2, SOLID, TV2_ICON_SHADOW, pickLevel as pick, type Tv2Level, type Tv2Tone } from "@/components/liveBoard/tv2CardFit";
import { NOTICE_BEATS, noticeQrUrl, type GymNotice, type GymNoticeVisual } from "@/lib/gymNotices";
import { REAL_TECH_ASPECT, tvRealTechPick } from "@/lib/realTech";
import { REAL_TECH } from "@/data/realTech";
import { cn } from "@/lib/utils";

/** 공지 → 칸 색 — 공지가 정했으면 그 색, 아니면 공지 종류로 */
const tv2ToneOfNotice = (n: GymNotice): Tv2Tone => {
  if (n.tone) return n.tone;
  const v = n.visual;
  switch (v.kind) {
    case "event":
      return "gold";
    case "shower":
      return "cream";
    case "brand":
      return "white";
    case "style":
      return "mint";
    case "timer":
      return "coral";
    case "tech":
      return "white";
    case "pass":
      return "blue";
  }
};

/** 「1월 23일 토」 → 큰 날짜 「1월 23일」 + 「토요일」 — 요일이 없으면 그대로 */
const splitDay = (date: string): { day: string; week: string | null } => {
  const m = /^(.*\S)\s+([월화수목금토일])$/.exec(date.trim());
  return m ? { day: m[1], week: `${m[2]}요일` } : { day: date.trim(), week: null };
};

/** 🎄 크리스마스 카드 그림(art "christmas") — 금박 「Merry Christmas」 → 백화점 트리 + 선물 → 검은 알약 → 큰 날짜 → 요일 · 한 줄 → 한 줄
 *  (2026-12-23 대표님 「서울에 백화점들 처럼 크리스마스 분위기가 나는 메리크리스마스 버전으로」) · 4단계는 트리 · 선물 없이 */
const ChristmasHero = ({ visual, level }: { visual: Extract<GymNoticeVisual, { kind: "event" }>; level: Tv2Level }) => {
  const { day, week } = splitDay(visual.date);
  const tree = pick(level, [262, 226, 192, 156, 0] as const);
  const gift = pick(level, [96, 84, 72, 60, 0] as const);
  return (
    <>
      {/* 색 칸이 좁은 날(492px)에도 한 줄로 — 필기체가 넘치면 트리까지 같이 작아지므로 글씨는 작게 두고 트리를 크게 */}
      <MerryChristmas size={pick(level, [62, 58, 54, 50, 46] as const)} className="-mb-2" />
      {tree > 0 && (
        <span className="relative mt-1 inline-flex shrink-0 items-end justify-center" style={{ height: tree, width: tree * 1.18 }}>
          <XmasTree height={tree} style={TV2_ICON_SHADOW} />
          {gift > 0 && (
            <img
              src={icon3dSrc(visual.icon ?? "gift")}
              alt=""
              aria-hidden
              draggable={false}
              decoding="async"
              className="absolute bottom-[-4px] right-0 select-none"
              style={{ width: gift, height: gift, ...TV2_ICON_SHADOW }}
            />
          )}
        </span>
      )}
      <p
        className={cn(
          "whitespace-nowrap rounded-full bg-[#0B0F12] font-black tracking-[0.04em] text-[#F3D27E]",
          pick(level, ["mt-5 px-[26px] py-3 text-[32px]", "mt-4 px-6 py-2.5 text-[30px]", "mt-3.5 px-5 py-2 text-[28px]", "mt-3 px-5 py-2 text-[28px]", "mt-2 px-5 py-2 text-[28px]"] as const),
          "leading-none",
        )}
      >
        {visual.badge}
      </p>
      <p
        className={cn(
          "whitespace-nowrap font-black tracking-[-0.04em]",
          pick(level, ["mt-5 text-[88px]", "mt-4 text-[80px]", "mt-3.5 text-[70px]", "mt-3 text-[62px]", "mt-3 text-[56px]"] as const),
          "leading-none",
        )}
      >
        {day}
      </p>
      <p
        className={cn(
          "whitespace-nowrap font-extrabold",
          pick(level, ["mt-3 text-[38px]", "mt-3 text-[34px]", "mt-2.5 text-[32px]", "mt-2 text-[30px]", "mt-2 text-[28px]"] as const),
          "leading-[1.1]",
        )}
      >
        {week ? `${week} · ${visual.time}` : visual.time}
      </p>
      <p className={cn("mt-2 whitespace-nowrap font-bold", INK2, level === 0 ? "text-[30px]" : "text-[28px]", "leading-tight")}>{visual.sub}</p>
    </>
  );
};

/** 실전 기술 — 최근 영상 한 편을 소리 없이(공지가 나올 때마다 다음 편) · 그 아래 영상 제목. 목록이 비면 글러브 3D (2026-12-24 · 문서 98) */
const TechHero = ({ badge, level }: { badge: string; level: Tv2Level }) => {
  const [at] = useState(() => Date.now());
  const row = tvRealTechPick(REAL_TECH, at);
  const w = pick(level, [440, 400, 360, 320, 280] as const);
  if (!row) return <Icon3d name="hero_gloves" base={184} level={level} />;
  return (
    <>
      <p className={cn("whitespace-nowrap rounded-full px-5 py-2 text-[28px] font-black", SOLID, "leading-none")}>{badge}</p>
      <video
        key={row.id}
        src={row.video_url}
        poster={row.poster_url ?? undefined}
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        className="mt-4 shrink-0 rounded-[24px] bg-[#F4F3EE] object-cover shadow-[0_18px_40px_rgba(11,15,18,0.18)]"
        style={{ width: w, height: Math.round(w / REAL_TECH_ASPECT) }}
      />
    </>
  );
};

/** 오른쪽 색 칸 그림 — 공지마다 다른 틀. level 0 = 넉넉 … 4 = 가장 촘촘(아이콘 없이) */
const NoticeHero = ({ visual, level }: { visual: GymNoticeVisual; level: Tv2Level }) => {
  switch (visual.kind) {
    case "event": {
      if (visual.art === "christmas") return <ChristmasHero visual={visual} level={level} />;
      // 하루 행사(대회 · 선수 방문 · 휴무) — 금빛 칸 · 메달(허락받은 선수 사진이 있으면 사진 · 아이콘을 정했으면 그 아이콘) · 검은 알약 · 큰 날짜 · 요일 · 시간 · 장소
      const { day, week } = splitDay(visual.date);
      const photo = pick(level, [184, 156, 130, 104, 0] as const);
      return (
        <>
          {visual.photo ? (
            photo > 0 && (
              <img
                src={visual.photo}
                alt={visual.photoAlt ?? visual.name}
                decoding="async"
                className="shrink-0 rounded-full object-cover object-top ring-[6px] ring-white/70"
                style={{ width: photo, height: photo, ...TV2_ICON_SHADOW }}
              />
            )
          ) : (
            <Icon3d name={visual.icon ?? "medal_gold"} base={184} level={level} />
          )}
          <p
            className={cn(
              "whitespace-nowrap rounded-full bg-[#0B0F12] font-black tracking-[0.04em] text-[#F7C948]",
              pick(level, ["mt-[18px] px-[26px] py-3 text-[32px]", "mt-4 px-6 py-2.5 text-[30px]", "mt-3.5 px-5 py-2 text-[28px]", "mt-3 px-5 py-2 text-[28px]", "px-5 py-2 text-[28px]"] as const),
              "leading-none",
            )}
          >
            {visual.badge}
          </p>
          <p
            className={cn(
              "whitespace-nowrap font-black tracking-[-0.04em]",
              pick(level, ["mt-6 text-[100px]", "mt-5 text-[88px]", "mt-4 text-[76px]", "mt-3 text-[68px]", "mt-3 text-[60px]"] as const),
              "leading-none",
            )}
          >
            {day}
          </p>
          <p
            className={cn(
              "whitespace-nowrap font-extrabold",
              pick(level, ["mt-3.5 text-[40px]", "mt-3 text-[36px]", "mt-2.5 text-[34px]", "mt-2 text-[32px]", "mt-2 text-[30px]"] as const),
              "leading-[1.1]",
            )}
          >
            {week ? `${week} · ${visual.time}` : visual.time}
          </p>
          <p className={cn("mt-2.5 whitespace-nowrap font-bold", INK2, level === 0 ? "text-[30px]" : "text-[28px]", "leading-tight")}>
            {visual.sub}
          </p>
        </>
      );
    }
    case "shower": {
      // 샤워실 — 물방울 3D · 린나이 보일러 제품 사진(흰 판) · 검은 알약 (2026-12-02 대표님 「불모양 이모티콘 대신 린나이 보일러 이미지」)
      const h = pick(level, [380, 340, 300, 250, 210] as const);
      return (
        <>
          <Icon3d name="droplet" base={120} level={level} />
          <span
            className={cn(
              "relative flex w-full shrink-0 items-center justify-center rounded-[28px] bg-white p-6 shadow-[0_0_0_2px_rgba(11,15,18,0.06),0_18px_40px_rgba(11,15,18,0.12)]",
              level < 4 && "mt-5",
            )}
            style={{ height: h }}
          >
            <img src={visual.photo} alt={visual.photoAlt} className="h-full w-auto max-w-full object-contain" decoding="async" />
            {visual.photoNote && (
              <span className="absolute bottom-3 right-4 text-[22px] font-bold leading-none text-gray-400">{visual.photoNote}</span>
            )}
          </span>
          <p
            className={cn(
              "inline-flex items-center gap-2.5 whitespace-nowrap rounded-full font-black",
              SOLID,
              pick(level, ["mt-7 px-7 py-3 text-[34px]", "mt-6 px-6 py-2.5 text-[32px]", "mt-5 px-6 py-2.5 text-[30px]", "mt-4 px-5 py-2 text-[30px]", "mt-4 px-5 py-2 text-[28px]"] as const),
              "leading-none",
            )}
          >
            <Check className="h-8 w-8 shrink-0" strokeWidth={3.2} aria-hidden />
            {visual.status}
          </p>
        </>
      );
    }
    case "brand": {
      // 제휴 브랜드(BOXRAW) — 흰 칸 · 공식 로고(검정) · 검은 알약 · 제품 사진 두 장
      const logo = pick(level, [300, 270, 240, 220, 200] as const);
      const photo = pick(level, [[196, 268], [176, 240], [156, 214], [136, 186], [0, 0]] as const);
      return (
        <>
          <img src={visual.logo} alt={visual.logoAlt} className="h-auto shrink-0" style={{ width: logo }} />
          <p
            className={cn(
              "inline-flex items-center gap-2.5 whitespace-nowrap rounded-full font-extrabold",
              SOLID,
              pick(level, ["mt-5 px-6 py-3 text-[30px]", "mt-4 px-6 py-2.5 text-[30px]", "mt-4 px-5 py-2.5 text-[28px]", "mt-3.5 px-5 py-2 text-[28px]", "mt-3.5 px-5 py-2 text-[28px]"] as const),
              "leading-none",
            )}
          >
            <ShieldCheck className="h-8 w-8 shrink-0" strokeWidth={2.4} aria-hidden />
            {visual.badge}
          </p>
          {visual.photos && visual.photos.length > 0 && photo[0] > 0 && (
            <div className={cn("flex gap-3.5", level <= 1 ? "mt-[26px]" : "mt-5")}>
              {visual.photos.slice(0, 2).map((src) => (
                <img
                  key={src}
                  src={src}
                  alt=""
                  aria-hidden
                  decoding="async"
                  className="rounded-[22px] bg-[#F3F3F3] object-cover"
                  style={{ width: photo[0], height: photo[1] }}
                />
              ))}
            </div>
          )}
        </>
      );
    }
    case "style": {
      // 나의 153 성향 — 뇌 3D · 제목 + 「예시」 · 막대 세 줄(칸 색 위 짙은 막대) · 맺는 줄
      const bars = level === 4 ? visual.bars.slice(0, 2) : visual.bars;
      return (
        <>
          <Icon3d name="brain" base={150} level={level} />
          <div className={cn("flex items-center gap-3", level < 4 ? "mt-4" : "")}>
            <p className={cn("whitespace-nowrap font-black", level === 0 ? "text-[36px]" : "text-[32px]", "leading-tight")}>
              {visual.title}
            </p>
            <span className={cn("shrink-0 rounded-full px-3 py-1 text-[28px] font-bold leading-none", BOX2)}>예시</span>
          </div>
          <div className={cn("w-full text-left", pick(level, ["mt-7 space-y-5", "mt-6 space-y-4", "mt-5 space-y-3.5", "mt-4 space-y-3", "mt-3 space-y-2.5"] as const))}>
            {bars.map((b) => (
              <div key={b.label} className="flex items-center gap-4">
                <span
                  className={cn(
                    "w-[180px] shrink-0 truncate font-extrabold",
                    level <= 1 ? "text-[30px]" : "text-[28px]",
                    "leading-snug",
                  )}
                >
                  {b.label}
                </span>
                <span className={cn("flex-1 overflow-hidden rounded-full", BOX2, level <= 1 ? "h-[22px]" : "h-[18px]")}>
                  <span
                    className="block h-full rounded-full bg-[color:var(--ci)]"
                    style={{ width: `${Math.min(100, Math.max(5, b.value))}%` }}
                  />
                </span>
              </div>
            ))}
          </div>
          {level < 3 && (
            <p className={cn("whitespace-nowrap font-bold", INK2, level === 0 ? "mt-7 text-[30px]" : "mt-5 text-[28px]", "leading-snug")}>
              {visual.foot}
            </p>
          )}
        </>
      );
    }
    case "timer":
      // 복싱 타이머 — 초시계 3D · 틀 이름 · 큰 3:00 · 라운드 점 · 설정 한 줄
      return (
        <>
          <Icon3d name="stopwatch" base={170} level={level} />
          <p className={cn("whitespace-nowrap rounded-full px-5 py-1.5 font-extrabold", BOX2, level <= 1 ? "mt-3 text-[30px]" : "mt-2 text-[28px]", "leading-snug")}>
            {visual.preset}
          </p>
          <p
            className={cn(
              "whitespace-nowrap font-black tabular-nums tracking-[-0.04em]",
              pick(level, ["mt-1 text-[168px]", "text-[148px]", "text-[128px]", "text-[112px]", "text-[100px]"] as const),
              "leading-none",
            )}
          >
            {visual.clock}
          </p>
          <div className={cn("flex items-center", level <= 1 ? "mt-4 gap-3.5" : "mt-3 gap-3")}>
            <span className={cn("whitespace-nowrap font-black", level <= 1 ? "text-[38px]" : "text-[32px]", "leading-none")}>{visual.round}</span>
            <span className="flex gap-2" aria-hidden>
              {Array.from({ length: visual.rounds }, (_, i) => (
                <span
                  key={i}
                  className={cn(
                    "rounded-full",
                    level <= 1 ? "h-[18px] w-[18px]" : "h-4 w-4",
                    i === 0 ? "bg-[color:var(--ci)]" : "bg-[color:var(--pring)]",
                  )}
                />
              ))}
            </span>
          </div>
          <p className={cn("whitespace-nowrap font-bold", INK2, level <= 1 ? "mt-3 text-[30px]" : "mt-2 text-[28px]", "leading-snug")}>
            {visual.sub}
          </p>
        </>
      );
    case "tech":
      return <TechHero badge={visual.badge} level={level} />;
    case "pass": {
      // 수강권 결제 — 티켓 3D · 지금 수강권(흐린 판) → 새 수강권(흰 판 · 이어짐)
      const card = pick(level, ["rounded-[24px] px-7 py-5", "rounded-[22px] px-6 py-4", "rounded-[20px] px-6 py-3.5", "rounded-[18px] px-5 py-3", "rounded-[18px] px-5 py-2.5"] as const);
      const label = level <= 1 ? "text-[34px]" : "text-[30px]";
      const sub = level <= 1 ? "text-[30px]" : "text-[28px]";
      return (
        <>
          <Icon3d name="ticket" base={150} level={level} />
          <div className={cn("w-full text-left ring-2 ring-inset ring-[color:var(--pring)]", BOX, card, level < 4 ? "mt-5" : "")}>
            <p className={cn("whitespace-nowrap font-black", label, "leading-tight")}>{visual.nowLabel}</p>
            <p className={cn("mt-1 whitespace-nowrap font-bold", INK2, sub, "leading-snug")}>{visual.nowSub}</p>
          </div>
          <ArrowDown className={cn("shrink-0", level <= 1 ? "my-3 h-12 w-12" : "my-2 h-10 w-10")} strokeWidth={3} aria-hidden />
          <div className={cn("w-full text-left shadow-[0_14px_30px_rgba(0,0,0,0.18)]", SOLID, card)}>
            <p className={cn("whitespace-nowrap font-black", label, "leading-tight")}>{visual.nextLabel}</p>
            <p className={cn("mt-1 whitespace-nowrap font-bold", sub, "leading-snug")}>{visual.nextSub}</p>
          </div>
        </>
      );
    }
  }
};

interface Props {
  notice: GymNotice;
  /** 이번 1분 안의 몇 번째 공지 · 이번 1분에 모두 몇 장(왼쪽 위 칸 막대 · 맨 위 탭 「1 / 5」) */
  index: number;
  total: number;
  /** 이 공지가 시작한 시각(ms) · 한 장 길이(ms) */
  startedAt: number;
  ms: number;
}

const GymNoticeBoard = ({ notice, index, total, startedAt, ms }: Props) => (
  <Tv2Poster
    label={`체육관 공지 · ${notice.tag}`}
    data={{ "data-notice": notice.id }}
    tone={tv2ToneOfNotice(notice)}
    tag={notice.tag}
    kicker={notice.kicker}
    hook={notice.hook}
    answer={notice.answer}
    proofs={notice.proofs}
    ease={notice.ease}
    hero={(level) => <NoticeHero visual={notice.visual} level={level} />}
    qr={notice.qr ? { url: noticeQrUrl(notice.qr.path), caption: notice.qr.caption } : null}
    startedAt={startedAt}
    ms={ms}
    index={index}
    total={total}
    beats={NOTICE_BEATS}
    now={{ tab: "notice", index, total, tabbed: true }}
  />
);

export default GymNoticeBoard;

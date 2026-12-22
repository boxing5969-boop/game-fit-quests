/**
 * 라이브보드 TV 2번 「마이복서153 가치 전달」 — 장면 오른쪽 색 칸 그림 (2026-11-18)
 *   장면마다 다른 틀(큰 숫자 · 리그 길 · 칸 · 사다리 · 달력 · 요일과 알림 · 모집 카드 · 두 카드 · 가격 비교) — 대표님 「같은 템플릿만 쓰지 말고」.
 *   글자는 28px 이상 · 움직임 없음(나타날 때 페이드는 포스터 쪽에서) · 예시 숫자에는 「예시」 표시.
 * 2026-12-22 대표님 「전체적인 디자인을 다시 해줘 대기업처럼」 → 시안 → 「적용하자」: 그림이 어두운 판에서 장면의 색 칸 위로 —
 *   맨 위 3D 아이콘(차트 · 트로피 · 슬레이트 · 코인 · 달력 · 알람 · 사람들 · 근육 · 가격표) + 칸 색 위 짙은 글(칸 색 변수 · tv2CardFit.ts).
 *   level 0 = 넉넉 … 4 = 가장 촘촘(아이콘 · 서버 숫자 칸을 뺀다) — 넘치면 포스터가 한 단계씩 올린다.
 *   글 · 숫자는 모두 src/lib/appValueReel.ts — 이 파일은 그리기만.
 */
import {
  Bell,
  CalendarCheck,
  Check,
  Clock,
  Coins,
  Crown,
  MessageCircle,
  Star,
  TrendingUp,
  Umbrella,
  UserRound,
} from "lucide-react";

import { PosterIcon } from "@/components/liveBoard/Tv2Poster";
import { BOX, BOX2, INK2, SOLID, pickLevel as pick, type Tv2Level } from "@/components/liveBoard/tv2CardFit";
import type { LeagueId, PulseChip, SceneVisual } from "@/lib/appValueReel";
import { cn } from "@/lib/utils";

/** 0 = 넉넉 … 4 = 가장 촘촘 */
export type FitLevel = Tv2Level;

/** 서버 숫자 한 칸 — 칸 글 색으로 칠한 알약(이름표 + 값) */
const Chip = ({ chip, level }: { chip: PulseChip; level: FitLevel }) => (
  <p
    className={cn(
      "inline-flex max-w-full flex-wrap items-baseline justify-center gap-x-2.5 rounded-[20px] px-5",
      SOLID,
      level <= 1 ? "mt-5 py-2.5" : "mt-3.5 py-2",
    )}
  >
    <span className="whitespace-nowrap text-[28px] font-bold leading-snug opacity-80">{chip.label}</span>
    <span className="whitespace-nowrap text-[30px] font-black leading-snug">{chip.value}</span>
  </p>
);

/** 예시 표시 — 지어낸 숫자가 아니라 화면 모양이라는 것 */
const Sample = () => (
  <span className={cn("shrink-0 rounded-full px-3 py-1 text-[28px] font-bold leading-none", BOX2)}>예시</span>
);

const FLOW_ICON: Record<string, typeof Clock> = {
  출석: CalendarCheck,
  "운동 시간": Clock,
  레벨: TrendingUp,
  마일리지: Coins,
};

/** 리그 색 막대 — 흰 칸 위에서도 보이게 화이트는 테두리를 두른다 */
const LEAGUE_BAR: Record<LeagueId, string> = {
  white: "bg-[#C9D1D5] ring-2 ring-inset ring-[#8F9AA0]",
  blue: "bg-[#2F6FB8]",
  red: "bg-[#C8461F]",
  black: "bg-[#0B0F12] ring-2 ring-yellow-400/80",
};

type CellKind = "none" | "stamp" | "rain" | "star" | "coach" | "promise";
/** 달력 그림 — 날짜 없이 모양만(어느 회원의 달력도 아니다). 4주 · 월요일부터 */
const CAL_CELLS: CellKind[] = [
  "none", "stamp", "none", "stamp", "none", "none", "none",
  "stamp", "none", "rain", "none", "stamp", "none", "none",
  "none", "star", "none", "stamp", "none", "coach", "none",
  "stamp", "none", "promise", "none", "none", "none", "none",
];
const WEEK = ["월", "화", "수", "목", "금", "토", "일"];

/** 달력 한 칸 — 온 날 = 칸 글 색 동그라미(체크는 칸 색) · 다 채운 날 = 금색 별 · 약속한 날 = 점선 */
const CalCell = ({ kind, size }: { kind: CellKind; size: number }) => {
  const box = { width: size, height: size };
  const icon = size >= 50 ? "h-7 w-7" : "h-6 w-6";
  if (kind === "none") return <span className={cn("rounded-[14px]", BOX)} style={box} />;
  if (kind === "promise")
    return <span className="rounded-full border-[3px] border-dashed border-[color:var(--ci)] opacity-70" style={box} />;
  if (kind === "star")
    return (
      <span className="flex items-center justify-center rounded-full bg-[#F7C948] ring-2 ring-inset ring-[#0B0F12]/15" style={box}>
        <Star className={cn(icon, "fill-[#1B1404] text-[#1B1404]")} strokeWidth={2.2} />
      </span>
    );
  return (
    <span className="relative flex items-center justify-center rounded-full bg-[color:var(--ci)]" style={box}>
      {kind === "rain" ? (
        <Umbrella className={cn(icon, "text-[color:var(--c)]")} strokeWidth={2.6} />
      ) : (
        <Check className={cn(icon, "text-[color:var(--c)]")} strokeWidth={3.2} />
      )}
      {kind === "coach" && (
        <span className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-white shadow">
          <MessageCircle className="h-4 w-4 fill-gray-900 text-gray-900" />
        </span>
      )}
    </span>
  );
};

type P<K extends SceneVisual["kind"]> = { v: Extract<SceneVisual, { kind: K }>; level: FitLevel };

/** ① 기록 — 큰 숫자(지난 4주 운동 시간) · 숫자가 없으면 흐름 네 칸 */
const PulseVisual = ({ v, level }: P<"pulse">) => {
  const m = v.hero ? /^([\d,]+)(.*)$/.exec(v.hero) : null;
  if (v.hero && m) {
    return (
      <>
        <PosterIcon name="chart" base={176} level={level} />
        <p className={cn("whitespace-nowrap font-extrabold opacity-80", level < 4 ? "mt-3.5" : "", level <= 1 ? "text-[30px]" : "text-[28px]", "leading-tight")}>
          {v.caption}
        </p>
        {/* 한 줄 — 숫자가 칸보다 길면 너비 넘침으로 한 단계 작게 */}
        <p className="mt-1.5 flex items-baseline gap-2 whitespace-nowrap font-black">
          <span className={cn("tabular-nums tracking-[-0.04em]", pick(level, ["text-[116px]", "text-[104px]", "text-[92px]", "text-[84px]", "text-[76px]"] as const), "leading-none")}>
            {m[1]}
          </span>
          <span className={cn(pick(level, ["text-[48px]", "text-[44px]", "text-[40px]", "text-[36px]", "text-[34px]"] as const), "leading-none")}>{m[2]}</span>
        </p>
        <p className={cn("break-keep font-bold opacity-80", level <= 1 ? "mt-3.5 text-[30px]" : "mt-2.5 text-[28px]", "leading-snug")}>
          {v.heroLabel}
        </p>
      </>
    );
  }
  return (
    <>
      <PosterIcon name="chart" base={160} level={level} />
      <div className={cn("w-full text-left", level < 4 ? "mt-5" : "", pick(level, ["space-y-3", "space-y-2.5", "space-y-2", "space-y-2", "space-y-1.5"] as const))}>
        {v.flow.map((f) => {
          const Icon = FLOW_ICON[f] ?? Check;
          return (
            <div key={f} className={cn("flex items-center gap-4 rounded-[20px] px-5", BOX, level <= 1 ? "py-3" : "py-2")}>
              <Icon className={cn("shrink-0", level <= 1 ? "h-9 w-9" : "h-8 w-8")} strokeWidth={2.4} />
              <span className={cn("font-black", level <= 1 ? "text-[32px]" : "text-[30px]", "leading-snug")}>{f}</span>
            </div>
          );
        })}
      </div>
    </>
  );
};

/** ② 레벨 — 트로피 · 네 리그 길(막대 · 이름 · 레벨 범위) · 지난 4주 레벨업 수 */
const LeaguesVisual = ({ v, level }: P<"leagues">) => (
  <>
    <PosterIcon name="trophy" base={136} level={level} />
    <div className={cn("w-full text-left", level < 4 ? "mt-4" : "", pick(level, ["space-y-3", "space-y-2.5", "space-y-2", "space-y-1.5", "space-y-1.5"] as const))}>
      {v.leagues.map((l) => (
        <div key={l.id} className={cn("flex items-center gap-4 rounded-[20px] px-5", BOX, level <= 1 ? "py-2.5" : "py-1.5")}>
          <span className={cn("shrink-0 rounded-full", level <= 1 ? "h-10 w-3.5" : "h-8 w-3", LEAGUE_BAR[l.id])} />
          <span className={cn("w-[96px] shrink-0 font-black", level <= 1 ? "text-[32px]" : "text-[30px]", "leading-tight")}>{l.name}</span>
          <span className={cn("min-w-0 flex-1 whitespace-nowrap font-bold tabular-nums", INK2, level <= 1 ? "text-[30px]" : "text-[28px]", "leading-tight")}>
            {l.range}
          </span>
          {l.id === "black" && <Crown className="h-8 w-8 shrink-0 text-[#B8860B]" strokeWidth={2.4} />}
        </div>
      ))}
    </div>
    {v.chip && level < 4 && <Chip chip={v.chip} level={level} />}
  </>
);

/** ③ 영상으로 배우기 — 슬레이트 · 회원 칸(흰 알약 · 칸 색 점) */
const ShelvesVisual = ({ v, level }: P<"shelves">) => (
  <>
    <PosterIcon name="clapper" base={150} level={level} />
    <div className={cn("grid w-full grid-cols-2 text-left", level < 4 ? "mt-5" : "", level <= 1 ? "gap-3" : "gap-2")}>
      {v.shelves.map((s) => (
        <span
          key={s.label}
          className={cn(
            "flex items-center gap-3 rounded-[18px] bg-white/90 px-4 text-[#0B0F12] shadow-[0_6px_14px_rgba(32,11,7,0.12)]",
            pick(level, ["py-2.5", "py-2", "py-1.5", "py-1", "py-1"] as const),
          )}
        >
          <span className={cn("shrink-0 rounded-full", level <= 1 ? "h-[18px] w-[18px]" : "h-4 w-4")} style={{ backgroundColor: s.color }} />
          <span className="truncate text-[28px] font-extrabold leading-snug">{s.label}</span>
        </span>
      ))}
    </div>
  </>
);

/** ④ 153 마일리지 — 코인 · 사다리(오는 날 · 레벨업 · 타이틀매치 · 153 레코드) · 지난 4주 쌓인 점수 */
const LadderVisual = ({ v, level }: P<"ladder">) => (
  <>
    <PosterIcon name="coin" base={136} level={level} />
    <div className={cn("w-full text-left", level < 4 ? "mt-4" : "", pick(level, ["space-y-3", "space-y-2.5", "space-y-2", "space-y-1.5", "space-y-1.5"] as const))}>
      {v.rows.map((r) => (
        <div
          key={r.label}
          className={cn(
            "flex items-baseline justify-between gap-3 rounded-[20px] px-5",
            r.big ? SOLID : BOX,
            level <= 1 ? "py-3" : "py-2",
          )}
        >
          <span className={cn("min-w-0 whitespace-nowrap font-bold", r.big ? "" : INK2, level <= 1 ? "text-[32px]" : "text-[30px]", "leading-tight")}>
            {r.label}
          </span>
          <span
            className={cn(
              "shrink-0 font-black tabular-nums",
              r.big
                ? pick(level, ["text-[44px]", "text-[40px]", "text-[38px]", "text-[36px]", "text-[34px]"] as const)
                : pick(level, ["text-[38px]", "text-[36px]", "text-[34px]", "text-[32px]", "text-[30px]"] as const),
              "leading-tight",
            )}
          >
            {r.plus}
          </span>
        </div>
      ))}
    </div>
    {v.chip && level < 4 && <Chip chip={v.chip} level={level} />}
  </>
);

/** ⑤ 운동 달력 — 달력 3D · 4주 칸(온 날 · 비 오는 날 · 금색 별 · 코치 한마디 · 약속한 날) */
const CalendarVisual = ({ v, level }: P<"calendar">) => {
  const size = pick(level, [50, 48, 46, 42, 40] as const);
  return (
    <>
      <PosterIcon name="calendar" base={132} level={level} />
      <div className={cn("grid grid-cols-7 gap-[6px]", level < 4 ? "mt-5" : "")}>
        {WEEK.map((d) => (
          <span key={d} className={cn("pb-1 text-center text-[28px] font-bold leading-none", INK2)}>
            {d}
          </span>
        ))}
        {CAL_CELLS.map((k, i) => {
          const kind: CellKind =
            (k === "rain" && !v.weather) || (k === "coach" && !v.coach)
              ? "stamp"
              : k === "promise" && !v.promise
                ? "none"
                : k;
          return <CalCell key={i} kind={kind} size={size} />;
        })}
      </div>
    </>
  );
};

/** ⑥ 운동 약속 — 알람 3D · 요일 일곱 칸(약속한 날 점선 · 온 날 체크) · 앱 알림 한 장 */
const PromiseVisual = ({ v, level }: P<"promise">) => (
  <>
    <PosterIcon name="alarm" base={146} level={level} />
    <div className={cn("flex w-full justify-between", level < 4 ? "mt-6" : "")}>
      {v.days.map((d, i) => {
        const picked = v.picked.includes(i);
        const done = v.done.includes(i);
        return (
          <span
            key={d}
            className={cn(
              "flex items-center justify-center rounded-full font-black",
              level <= 1 ? "h-[52px] w-[52px] text-[30px]" : "h-[46px] w-[46px] text-[28px]",
              "leading-none",
              done
                ? SOLID
                : picked
                  ? "border-[3px] border-dashed border-[color:var(--ci)]"
                  : cn(BOX2, INK2),
            )}
          >
            {done ? <Check className={level <= 1 ? "h-8 w-8" : "h-7 w-7"} strokeWidth={3.2} /> : d}
          </span>
        );
      })}
    </div>
    <div
      className={cn(
        "flex w-full items-center gap-4 rounded-[24px] text-left shadow-[0_14px_30px_rgba(0,0,0,0.16)]",
        SOLID,
        level <= 1 ? "mt-6 p-5" : "mt-4 p-4",
      )}
    >
      <span className={cn("flex shrink-0 items-center justify-center rounded-2xl bg-[color:var(--c)]", level <= 1 ? "h-14 w-14" : "h-12 w-12")}>
        <Bell className={cn("text-[color:var(--ci)]", level <= 1 ? "h-8 w-8" : "h-7 w-7")} />
      </span>
      <div className="min-w-0">
        {level <= 2 && <p className="text-[28px] font-bold leading-tight opacity-75">마이복서153</p>}
        <p className={cn("break-keep font-black", level <= 1 ? "text-[30px]" : "text-[28px]", "leading-snug")}>{v.notice}</p>
      </div>
    </div>
  </>
);

/** ⑦ 같이 해요 — 사람들 3D · 흰 모집 카드(제목 · 모집 글 · 저요! 3명) */
const TogetherVisual = ({ v, level }: P<"together">) => (
  <>
    <PosterIcon name="people" base={150} level={level} />
    <div
      className={cn(
        "w-full rounded-[24px] bg-white text-left text-[#0B0F12] shadow-[0_14px_30px_rgba(32,11,7,0.18)]",
        level < 4 ? "mt-5" : "",
        level <= 1 ? "p-6" : "p-5",
      )}
    >
      <span className="inline-block rounded-full bg-[#FF6B57]/15 px-4 py-1.5 text-[28px] font-extrabold leading-none text-[#C2412F]">
        {v.title}
      </span>
      <p className={cn("mt-3 break-keep font-black", level <= 1 ? "text-[38px]" : "text-[34px]", "leading-tight")}>{v.call}</p>
      <div className={cn("flex items-center gap-3", level <= 1 ? "mt-4" : "mt-3")}>
        <div className="flex -space-x-3">
          {[0, 1, 2].map((i) => (
            <span key={i} className="flex h-12 w-12 items-center justify-center rounded-full bg-[#E9EEEC] ring-4 ring-white">
              <UserRound className="h-7 w-7 text-[#5A666C]" />
            </span>
          ))}
        </div>
        <span className="whitespace-nowrap text-[30px] font-black leading-none">{v.joined}</span>
        {level <= 2 && (
          <span className="ml-auto whitespace-nowrap rounded-2xl bg-[#FF6B57] px-5 py-2 text-[28px] font-black leading-none text-white">저요!</span>
        )}
      </div>
    </div>
  </>
);

/** ⑧ 몸과 마음 — 근육 3D · 두 카드(몸 · 마음 — 예시) · 기준 한 줄 */
const BodyMindVisual = ({ v, level }: P<"bodymind">) => (
  <>
    <PosterIcon name="muscle" base={132} level={level} />
    <div className={cn("w-full text-left", level < 4 ? "mt-4" : "", level <= 1 ? "space-y-3.5" : "space-y-2.5")}>
      {v.cards.map((c) => (
        <div
          key={c.tag}
          className={cn("rounded-[24px] ring-2 ring-inset ring-[color:var(--pring)]", BOX, level <= 1 ? "px-6 py-4" : "px-5 py-3")}
        >
          <div className="flex items-center gap-3">
            <span className={cn("shrink-0 rounded-full px-3.5 py-1 text-[28px] font-black leading-none", SOLID)}>{c.tag}</span>
            <span className={cn("min-w-0 flex-1 truncate text-[28px] font-bold leading-snug", INK2)}>{c.label}</span>
            <Sample />
          </div>
          <p className={cn("mt-2 break-keep font-black", pick(level, ["text-[36px]", "text-[34px]", "text-[32px]", "text-[30px]", "text-[30px]"] as const), "leading-tight")}>
            {c.value}
          </p>
        </div>
      ))}
    </div>
    {level < 4 && (
      <p className={cn("mt-3 w-full truncate text-[28px] font-bold leading-snug", INK2)}>{v.source}</p>
    )}
  </>
);

/** ⑨ 153 마켓 — 가격표 3D · 153 마켓 + 용품 수 · 두 줄(이름 · 예시 · 최저가보다 얼마) */
const MarketVisual = ({ v, level }: P<"market">) => (
  <>
    <PosterIcon name="tag" base={140} level={level} />
    <div className={cn("flex w-full items-center gap-3", level < 4 ? "mt-4" : "")}>
      <span className={cn("whitespace-nowrap font-black", level <= 1 ? "text-[32px]" : "text-[30px]", "leading-none")}>153 마켓</span>
      {v.count && (
        <span className={cn("ml-auto shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 text-[28px] font-black leading-none", SOLID)}>
          {v.count}
        </span>
      )}
    </div>
    <div className={cn("w-full text-left", level <= 1 ? "mt-4 space-y-3" : "mt-3 space-y-2")}>
      {v.rows.map((r) => (
        <div key={r.label} className={cn("rounded-[20px] px-5", BOX, level <= 1 ? "py-3.5" : "py-2.5")}>
          <div className="flex items-center justify-between gap-2">
            <span className={cn("font-black", level <= 1 ? "text-[32px]" : "text-[30px]", "leading-tight")}>{r.label}</span>
            <Sample />
          </div>
          <p className={cn("mt-1 whitespace-nowrap font-extrabold text-[#07784F]", level <= 1 ? "text-[30px]" : "text-[28px]", "leading-snug")}>
            {r.save}
          </p>
        </div>
      ))}
    </div>
  </>
);

export const AppValueVisual = ({ visual, level = 0 }: { visual: SceneVisual; level?: FitLevel }) => {
  switch (visual.kind) {
    case "pulse":
      return <PulseVisual v={visual} level={level} />;
    case "leagues":
      return <LeaguesVisual v={visual} level={level} />;
    case "shelves":
      return <ShelvesVisual v={visual} level={level} />;
    case "ladder":
      return <LadderVisual v={visual} level={level} />;
    case "calendar":
      return <CalendarVisual v={visual} level={level} />;
    case "promise":
      return <PromiseVisual v={visual} level={level} />;
    case "together":
      return <TogetherVisual v={visual} level={level} />;
    case "bodymind":
      return <BodyMindVisual v={visual} level={level} />;
    case "market":
      return <MarketVisual v={visual} level={level} />;
    default:
      return null;
  }
};

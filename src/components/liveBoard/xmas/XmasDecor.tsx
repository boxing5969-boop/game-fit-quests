/**
 * 🎄 라이브보드 크리스마스 장식 — 서울 백화점 크리스마스처럼: 금빛 전구 줄 · 내리는 눈 · 리본 · 「Merry Christmas」 · 트리
 * (2026-12-23 대표님 「우리 크리스마스인데 서울에 백화점들 처럼 크리스마스 분위기가 나는 메리크리스마스 버전으로 디자인해줘 12월 말까지」)
 *
 * 켜고 끄기 = src/lib/xmasSkin.ts(기간 · ?xmas=) → 화면이 XmasProvider(xmasContext.ts)로 내려 준다. 기본은 꺼짐(시험 · 다른 화면은 예전 그대로).
 * 화면 짜임 · 글 · 숫자는 그대로 두고 위에 장식만 얹는다.
 * TV(LG 웹OS · 크롬 94 · TV 가볍게)에서 가볍게:
 *   · 빛 번짐은 SVG 둥근 그러데이션(blur 없음)
 *   · 움직이는 것은 전구 반짝임(steps — 몇 초에 한 번 한꺼번에 바뀌어 그때만 다시 그림 · `tv-keep-anim` 이라 가볍게에서도 반짝)과
 *     눈 내림(transform 하나 · 가볍게에서는 멈춘 눈)뿐.
 */
import { useId, type CSSProperties } from "react";

import { cn } from "@/lib/utils";

/** SVG 그러데이션 이름 — 한 화면에 여러 장식이 있어도 겹치지 않게(useId 의 ':' 는 url(#…) 에서 빼 둔다) */
const useSvgId = () => useId().replace(/[^a-zA-Z0-9]/g, "");

// ───────────────────────── 전구 줄 ─────────────────────────
type BulbTone = "warm" | "gold" | "red" | "green";
const BULB_TONES: readonly BulbTone[] = ["warm", "gold", "red", "green"];
/** 전구 유리(밝은 가운데 → 가장자리) · 빛 번짐 색 — 백화점 전구처럼 따뜻한 금빛이 주인공, 빨강 · 초록은 가끔 */
const BULB: Record<BulbTone, { hi: string; mid: string; lo: string; glow: string }> = {
  warm: { hi: "#FFFDF0", mid: "#FFE6A3", lo: "#EDB04A", glow: "255,214,132" },
  gold: { hi: "#FFF3C8", mid: "#FFC74D", lo: "#D08A15", glow: "255,184,70" },
  red: { hi: "#FFE0E4", mid: "#FF4D64", lo: "#B10E29", glow: "255,74,98" },
  green: { hi: "#E4FFEC", mid: "#4BD787", lo: "#117D47", glow: "84,222,142" },
};
const PATTERN: readonly BulbTone[] = ["warm", "gold", "red", "warm", "gold", "green", "warm", "red", "gold", "warm", "green", "gold"];

interface LightStringProps {
  /** 그릴 너비(px) — slice 면 이 너비로 그려 두고 칸 폭에 맞춰 가운데를 두고 양쪽을 자른다 */
  width: number;
  /** 한 굽이 너비(이 값에 가깝게 고르게 나눈다) */
  span?: number;
  /** 굽이 처짐 */
  sag?: number;
  /** 전구 크기 */
  bulb?: number;
  /** 굽이마다 전구 수 */
  per?: number;
  /** 줄을 거는 높이 */
  top?: number;
  /** 무늬 시작 — 줄마다 다르게 */
  seed?: number;
  slice?: boolean;
  className?: string;
  style?: CSSProperties;
}

/** 금빛 전구 줄 — 굽이(2차 곡선)마다 전구가 아래로 매달리고, 빛 번짐 세 무리가 서로 다른 박자로 잠깐씩 흐려진다 */
export const LightString = ({ width, span = 200, sag = 14, bulb = 14, per = 5, top = 2, seed = 0, slice, className, style }: LightStringProps) => {
  const uid = useSvgId();
  const n = Math.max(1, Math.round(width / span));
  const w = width / n;
  const glowR = bulb * 1.5;
  const height = Math.ceil(top + sag + bulb * 2.35);
  let d = `M 0 ${top} `;
  const bulbs: { x: number; y: number; tone: BulbTone; g: number }[] = [];
  for (let i = 0; i < n; i += 1) {
    const x0 = i * w;
    const x1 = x0 + w;
    const cx = x0 + w / 2;
    const cy = top + sag * 2;
    d += `Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x1.toFixed(1)} ${top} `;
    for (let k = 0; k < per; k += 1) {
      const t = (k + 0.5) / per;
      const x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * cx + t * t * x1;
      const y = (1 - t) * (1 - t) * top + 2 * (1 - t) * t * cy + t * t * top;
      const idx = i * per + k + seed;
      bulbs.push({ x, y, tone: PATTERN[idx % PATTERN.length], g: (idx * 7 + i) % 3 });
    }
  }
  return (
    <svg
      className={className}
      style={style}
      width={slice ? "100%" : width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio={slice ? "xMidYMin slice" : undefined}
      aria-hidden
      focusable="false"
    >
      <defs>
        {BULB_TONES.map((t) => (
          <radialGradient key={`b${t}`} id={`${uid}b${t}`} cx="38%" cy="30%" r="78%">
            <stop offset="0" stopColor={BULB[t].hi} />
            <stop offset="0.45" stopColor={BULB[t].mid} />
            <stop offset="1" stopColor={BULB[t].lo} />
          </radialGradient>
        ))}
        {BULB_TONES.map((t) => (
          <radialGradient key={`g${t}`} id={`${uid}g${t}`}>
            <stop offset="0" stopColor={`rgba(${BULB[t].glow},0.78)`} />
            <stop offset="0.32" stopColor={`rgba(${BULB[t].glow},0.3)`} />
            <stop offset="1" stopColor={`rgba(${BULB[t].glow},0)`} />
          </radialGradient>
        ))}
      </defs>
      {[0, 1, 2].map((g) => (
        <g key={g} className={`xmas-tw xmas-tw${g} tv-keep-anim`}>
          {bulbs
            .filter((b) => b.g === g)
            .map((b, i) => (
              <circle key={i} cx={b.x.toFixed(1)} cy={(b.y + bulb * 0.8).toFixed(1)} r={glowR.toFixed(1)} fill={`url(#${uid}g${b.tone})`} />
            ))}
        </g>
      ))}
      <path d={d} fill="none" stroke="#1C2A22" strokeWidth={Math.max(1.6, bulb * 0.13)} strokeLinecap="round" />
      {bulbs.map((b, i) => (
        <g key={i} transform={`translate(${b.x.toFixed(1)} ${b.y.toFixed(1)})`}>
          <rect x={-bulb * 0.2} y={-bulb * 0.04} width={bulb * 0.4} height={bulb * 0.34} rx={bulb * 0.07} fill="#3B4A40" />
          <ellipse cx={0} cy={bulb * 0.8} rx={bulb * 0.34} ry={bulb * 0.5} fill={`url(#${uid}b${b.tone})`} />
          <ellipse cx={-bulb * 0.1} cy={bulb * 0.62} rx={bulb * 0.08} ry={bulb * 0.15} fill="rgba(255,255,255,0.72)" />
        </g>
      ))}
    </svg>
  );
};

// ───────────────────────── 눈 ─────────────────────────
/** 내리는 눈 — 바탕 뒤에 까는 층(카드 사이 · 맨 위 막대 뒤로만 보인다) · 작은 눈 · 큰 눈 두 겹 */
export const XmasSnow = ({ className, style }: { className?: string; style?: CSSProperties }) => (
  <div className={cn("xmas-snow", className)} style={style} aria-hidden>
    <i />
    <i />
  </div>
);

// ───────────────────────── 글씨 ─────────────────────────
/** 「Merry Christmas」 — 금박 필기체(Great Vibes · public/fonts · OFL) */
export const MerryChristmas = ({ size, className, style }: { size: number; className?: string; style?: CSSProperties }) => (
  <span className={cn("xmas-script", className)} style={{ fontSize: size, ...style }}>
    Merry Christmas
  </span>
);

// ───────────────────────── 리본 ─────────────────────────
/** 리본 — 어두운 칸 위에는 금빛, 밝은 칸 위에는 붉은 벨벳 */
export const XmasBow = ({ width = 96, color = "red", className, style }: { width?: number; color?: "red" | "gold"; className?: string; style?: CSSProperties }) => {
  const uid = useSvgId();
  const [hi, mid, lo] = color === "red" ? ["#FF6C7E", "#D11F39", "#7E0B1C"] : ["#FFF0BC", "#EDBE55", "#9B6511"];
  return (
    <svg className={className} style={style} width={width} height={(width * 70) / 120} viewBox="0 0 120 70" aria-hidden focusable="false">
      <defs>
        <linearGradient id={`${uid}l`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={hi} />
          <stop offset="0.5" stopColor={mid} />
          <stop offset="1" stopColor={lo} />
        </linearGradient>
        <linearGradient id={`${uid}t`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={mid} />
          <stop offset="1" stopColor={lo} />
        </linearGradient>
      </defs>
      <path d="M57 26 L44 66 L52 62 L56 70 L63 30 Z" fill={`url(#${uid}t)`} />
      <path d="M63 26 L76 66 L68 62 L64 70 L57 30 Z" fill={`url(#${uid}t)`} />
      <path d="M60 24 C46 4, 12 2, 12 22 C12 38, 42 36, 60 30 Z" fill={`url(#${uid}l)`} />
      <path d="M60 24 C74 4, 108 2, 108 22 C108 38, 78 36, 60 30 Z" fill={`url(#${uid}l)`} />
      <path d="M22 18 C30 10, 46 12, 54 22" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M98 18 C90 10, 74 12, 66 22" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="51" y="17" width="18" height="18" rx="6" fill={`url(#${uid}l)`} stroke={lo} strokeWidth="1.2" />
    </svg>
  );
};

// ───────────────────────── 포스터 색 칸 장식 ─────────────────────────
/** TV 2번 포스터 오른쪽 색 칸 — 위에 전구 줄 한 줄 + 가운데 리본 · 눈송이 무늬 · 벨벳처럼 가장자리를 조금 어둡게 */
export const PanelXmasDecor = ({ light }: { light: boolean }) => (
  <>
    <span aria-hidden className={cn("pointer-events-none absolute inset-0", light ? "xmas-flakes-gold" : "xmas-flakes")} />
    <span
      aria-hidden
      className="pointer-events-none absolute inset-0"
      style={{
        backgroundImage: light
          ? "radial-gradient(130% 95% at 50% 16%, transparent 55%, rgba(120,78,0,0.16))"
          : "radial-gradient(130% 95% at 50% 16%, transparent 50%, rgba(0,0,0,0.34))",
      }}
    />
    <LightString className="pointer-events-none absolute inset-x-0 top-0" width={620} span={155} sag={16} bulb={15} per={4} top={0} seed={1} slice />
    <XmasBow className="pointer-events-none absolute left-1/2 top-[-6px] -translate-x-1/2" width={96} color={light ? "red" : "gold"} />
  </>
);

// ───────────────────────── 트리 ─────────────────────────
type BaubleTone = "red" | "gold" | "silver";
const BAUBLE: Record<BaubleTone, [string, string, string]> = {
  red: ["#FF8C99", "#E0233E", "#850A1B"],
  gold: ["#FFF2B8", "#F1BE45", "#9E680C"],
  silver: ["#FFFFFF", "#DCE3EA", "#8794A2"],
};
/** 층 — 꼭대기 · 바닥 높이 · 바닥 반폭 · 바닥이 아래로 둥근 정도(아래층부터 그린다) */
const TIERS = [
  { a: 150, b: 300, hw: 132, dip: 22 },
  { a: 104, b: 236, hw: 108, dip: 18 },
  { a: 62, b: 176, hw: 84, dip: 15 },
  { a: 30, b: 118, hw: 56, dip: 12 },
] as const;
const tierPath = ({ a, b, hw, dip }: (typeof TIERS)[number]) =>
  `M150 ${a} Q ${150 + hw * 0.5} ${a + (b - a) * 0.46} ${150 + hw} ${b} Q 150 ${b + dip * 2} ${150 - hw} ${b} Q ${150 - hw * 0.5} ${a + (b - a) * 0.46} 150 ${a} Z`;
const GARLANDS = ["M100 150 Q 160 174 214 140", "M74 212 Q 160 240 238 196", "M50 276 Q 165 308 262 258"] as const;
const BAUBLES: readonly [number, number, number, BaubleTone][] = [
  [122, 112, 8, "red"], [182, 104, 7, "gold"], [98, 168, 9, "gold"], [150, 158, 8, "silver"], [204, 164, 9, "red"],
  [76, 232, 10, "red"], [128, 222, 9, "gold"], [184, 232, 9, "silver"], [230, 222, 10, "gold"],
  [58, 296, 10, "gold"], [108, 290, 9, "red"], [160, 300, 11, "gold"], [206, 290, 9, "red"], [246, 282, 10, "silver"],
];
const TREE_LIGHTS: readonly [number, number][] = [
  [116, 156], [170, 166], [200, 150], [92, 220], [140, 232], [206, 214], [70, 282], [128, 298], [196, 300], [240, 270], [150, 92], [134, 128],
];
const starPath = (cx: number, cy: number, ro: number, ri: number) =>
  Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 === 0 ? ro : ri;
    const t = -Math.PI / 2 + (i * Math.PI) / 5;
    return `${i === 0 ? "M" : "L"}${(cx + r * Math.cos(t)).toFixed(1)} ${(cy + r * Math.sin(t)).toFixed(1)}`;
  }).join(" ") + " Z";

/** 백화점 트리 — 초록 네 층 · 금빛 가랜드 · 반짝이는 장식 공 · 꼭대기 별 · 금빛 화분(높이만 주면 비율대로) */
export const XmasTree = ({ height, className, style }: { height: number; className?: string; style?: CSSProperties }) => {
  const uid = useSvgId();
  return (
    <svg className={className} style={style} width={(height * 300) / 360} height={height} viewBox="0 0 300 360" aria-hidden focusable="false">
      <defs>
        <linearGradient id={`${uid}tree`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#2FA266" />
          <stop offset="0.42" stopColor="#177A49" />
          <stop offset="1" stopColor="#0A4529" />
        </linearGradient>
        <linearGradient id={`${uid}shade`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="rgba(255,255,255,0.10)" />
          <stop offset="1" stopColor="rgba(0,0,0,0.22)" />
        </linearGradient>
        <linearGradient id={`${uid}gold`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFF0B5" />
          <stop offset="0.5" stopColor="#EDBC52" />
          <stop offset="1" stopColor="#B07A1A" />
        </linearGradient>
        <radialGradient id={`${uid}halo`}>
          <stop offset="0" stopColor="rgba(255,226,140,0.75)" />
          <stop offset="0.4" stopColor="rgba(255,214,120,0.28)" />
          <stop offset="1" stopColor="rgba(255,214,120,0)" />
        </radialGradient>
        <radialGradient id={`${uid}lamp`}>
          <stop offset="0" stopColor="rgba(255,236,170,1)" />
          <stop offset="0.3" stopColor="rgba(255,210,110,0.55)" />
          <stop offset="1" stopColor="rgba(255,210,110,0)" />
        </radialGradient>
        {(Object.keys(BAUBLE) as BaubleTone[]).map((t) => (
          <radialGradient key={t} id={`${uid}${t}`} cx="34%" cy="30%" r="75%">
            <stop offset="0" stopColor={BAUBLE[t][0]} />
            <stop offset="0.5" stopColor={BAUBLE[t][1]} />
            <stop offset="1" stopColor={BAUBLE[t][2]} />
          </radialGradient>
        ))}
      </defs>
      {/* 화분 · 기둥 */}
      <rect x="138" y="312" width="24" height="20" fill="#5A3920" />
      <rect x="108" y="324" width="84" height="9" rx="3" fill="#B98322" />
      <rect x="112" y="330" width="76" height="28" rx="5" fill={`url(#${uid}gold)`} />
      <rect x="145" y="330" width="10" height="28" fill="#C81D36" />
      {/* 네 층 — 위층이 아래층에 그림자를 드리운다 */}
      {TIERS.map((t, i) => (
        <g key={i}>
          {i > 0 && <path d={tierPath(t)} fill="rgba(0,0,0,0.28)" transform="translate(0 8)" />}
          <path d={tierPath(t)} fill={`url(#${uid}tree)`} />
          <path d={tierPath(t)} fill={`url(#${uid}shade)`} />
        </g>
      ))}
      {/* 금빛 가랜드 */}
      {GARLANDS.map((g) => (
        <g key={g}>
          <path d={g} fill="none" stroke="rgba(90,56,6,0.45)" strokeWidth="9" strokeLinecap="round" transform="translate(0 2)" />
          <path d={g} fill="none" stroke={`url(#${uid}gold)`} strokeWidth="6" strokeLinecap="round" />
        </g>
      ))}
      {/* 작은 전구 — 세 무리로 반짝 */}
      {[0, 1, 2].map((grp) => (
        <g key={grp} className={`xmas-tw xmas-tw${grp} tv-keep-anim`}>
          {TREE_LIGHTS.filter((_, i) => i % 3 === grp).map(([x, y]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r="11" fill={`url(#${uid}lamp)`} />
          ))}
        </g>
      ))}
      {/* 장식 공 */}
      {BAUBLES.map(([x, y, r, t]) => (
        <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r={r} fill={`url(#${uid}${t})`} />
          <ellipse cx={x - r * 0.32} cy={y - r * 0.36} rx={r * 0.22} ry={r * 0.14} fill="rgba(255,255,255,0.8)" />
        </g>
      ))}
      {/* 꼭대기 별 */}
      <circle cx="150" cy="26" r="46" fill={`url(#${uid}halo)`} />
      <path d={starPath(150, 28, 25, 10.5)} fill={`url(#${uid}gold)`} stroke="#A8700F" strokeWidth="1.5" strokeLinejoin="round" />
      <path d={starPath(146, 24, 9, 4)} fill="rgba(255,255,255,0.55)" />
    </svg>
  );
};

// ───────────────────────── 4번 화면 맨 위 간판 ─────────────────────────
/** 4번 화면(지금 운동 중) 맨 위 막대 가운데 — 전구 줄 아래 금빛 「Merry Christmas」(로고 · 인원 · 시각 사이 빈 칸).
 *  모두 떠 있는 장식이라 맨 위 막대 높이는 그대로(아래 회원 칸이 줄지 않게) */
export const XmasHeaderSign = ({ className }: { className?: string }) => (
  <div className={cn("pointer-events-none relative min-w-0 self-stretch", className)} aria-label="Merry Christmas">
    <LightString className="absolute left-1/2 top-[-12px] -translate-x-1/2" width={640} span={160} sag={13} bulb={14} per={5} top={0} seed={2} />
    <MerryChristmas size={66} className="absolute left-1/2 top-[10px] -translate-x-1/2" />
  </div>
);

/**
 * 라이브보드 TV 2번 포스터(「체육관 공지사항」 GymNoticeBoard · 「마이복서153」 AppValueReel)가 같이 쓰는 값 — 칸 색 · 글 크기 단계.
 *
 * 2026-12-22 대표님 「뭐가 달라진거야? 전체적인 디자인을 다시 해줘 대기업처럼」 → 시안 4장 → 「적용하자」:
 *   한 장 = 포스터(왼쪽 어두운 글 칸 + 오른쪽 색 칸) — 색 칸 하나가 그 공지 · 장면의 얼굴이다(대회 = 금 · 타이머 = 산호 · 기록 = 민트 …).
 *   글은 왼쪽(칩 → 상황 한 줄 → 큰 제목 두 줄(둘째 줄은 칸 색으로 칠함) → 답 → 내용 세 줄 → 맺는 한 줄),
 *   그림 · QR 은 오른쪽 색 칸 위(3D 아이콘 · 큰 숫자 · 제품 사진). 탭 표시는 TV 맨 위 막대(Tv2TabPills)로 올라갔다.
 * 고르는 법은 예전과 같다: 그린 뒤 넘치면(높이든 너비든) 그쪽만 한 단계 작게 — 왼쪽 글과 오른쪽 색 칸(그림 · QR)을 따로 잰다.
 * 글자는 28px 이상. TV 브라우저(LG 웹OS · 크롬 94)에서 그려지도록 color-mix · :has 는 쓰지 않는다(칸 색마다 값을 적어 둔다).
 */
import type { CSSProperties } from "react";

/** 0 = 넉넉(제목 92px) … 4 = 가장 촘촘(제목 60px · 3D 아이콘 없이) */
export type Tv2Level = 0 | 1 | 2 | 3 | 4;

export const TV2_MAX_LEVEL: Tv2Level = 4;

export const nextTv2Level = (l: Tv2Level): Tv2Level => (l < TV2_MAX_LEVEL ? ((l + 1) as Tv2Level) : l);

/** 넘침 — 높이 · 너비 모두(한 줄로 쓰는 상황 · 제목 · 답이 칸보다 길면 한 단계 작게) */
export const overflows = (el: HTMLElement | null): boolean =>
  !!el && (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth);

/** 가운데 정렬 칸 안의 판이 칸보다 큰가 — 가운데 정렬은 넘친 만큼이 위아래로 나뉘어 칸의 scrollHeight 로는 반만 보인다.
 *  그래서 안쪽 판(첫 자식)의 높이를 칸 높이와 견주고, 너비는 판 안의 한 줄 글이 판보다 긴지 본다. */
export const innerOverflows = (box: HTMLElement | null): boolean => {
  const inner = box?.firstElementChild;
  if (!box || !(inner instanceof HTMLElement)) return false;
  return inner.offsetHeight > box.clientHeight + 1 || inner.scrollWidth > inner.clientWidth + 1;
};

// ───────────────────────── 칸 색 ─────────────────────────
/** 칸 색 — 공지 종류 · 장면마다 하나(tv2ToneOfNotice · tv2ToneOfScene) */
export type Tv2Tone = "gold" | "coral" | "mint" | "blue" | "white" | "cream";

/** 칸 색 값(CSS 변수) — --c 칸 · --ci 칸 위 글 · --pi2/--pi3 흐린 글 · --pbox/--pbox2 칸 위 상자 · --pring 칸 위 테두리
 *  --cs 어두운 바탕 위 은은한 칸 색(칩 · 체크 동그라미) · --a 어두운 바탕 위 글 색(답 · 칩 글자) */
const tone = (c: string, ink: [number, number, number], cs: string, a: string, light = false): CSSProperties => {
  const [r, g, b] = ink;
  const alpha = (x: number) => `rgba(${r},${g},${b},${x})`;
  return {
    "--c": c,
    "--ci": `rgb(${r},${g},${b})`,
    "--pi2": alpha(light ? 0.82 : 0.74),
    "--pi3": alpha(light ? 0.68 : 0.58),
    "--pbox": alpha(light ? 0.13 : 0.08),
    "--pbox2": alpha(light ? 0.2 : 0.13),
    "--pring": alpha(light ? 0.28 : 0.16),
    "--cs": cs,
    "--a": a,
  } as CSSProperties;
};

export const TV2_TONE: Record<Tv2Tone, CSSProperties> = {
  gold: tone("#F7C948", [27, 20, 4], "rgba(247,201,72,0.16)", "#F7C948"),
  coral: tone("#FF6B57", [32, 11, 7], "rgba(255,107,87,0.16)", "#FF8B7B"),
  mint: tone("#2FD3A7", [3, 20, 15], "rgba(47,211,167,0.16)", "#3FE8C0"),
  blue: tone("#4C88F2", [255, 255, 255], "rgba(76,136,242,0.18)", "#86AEF8", true),
  white: tone("#FFFFFF", [11, 15, 18], "rgba(63,232,192,0.14)", "#3FE8C0"),
  cream: tone("#F2EDE3", [11, 15, 18], "rgba(63,232,192,0.14)", "#3FE8C0"),
};

/** 🎄 크리스마스 옷(xmasSkin.ts · 12/23~12/31)을 입은 날의 칸 색 — 서울 백화점 크리스마스처럼 벨벳 빨강 · 상록 초록 · 샴페인 금 ·
 *  한밤 남색 · 눈 흰색 · 상아색. 칸 종류(금 · 산호 · 민트 …)는 그대로 두고 값만 바꾼다(산호 → 빨강 · 민트 → 초록 · 파랑 → 남색). */
export const TV2_XMAS_TONE: Record<Tv2Tone, CSSProperties> = {
  gold: tone("#E8BE5E", [38, 24, 4], "rgba(232,190,94,0.18)", "#F3D27E"),
  coral: tone("#B5142D", [255, 255, 255], "rgba(214,40,64,0.22)", "#FF8A98", true),
  mint: tone("#156E46", [255, 255, 255], "rgba(46,170,110,0.2)", "#6FE0A6", true),
  blue: tone("#1D3A6E", [255, 255, 255], "rgba(70,110,190,0.24)", "#A9C2F2", true),
  white: tone("#FFFDF7", [20, 24, 22], "rgba(232,190,94,0.16)", "#F3D27E"),
  cream: tone("#F3E7D0", [24, 20, 14], "rgba(232,190,94,0.16)", "#F3D27E"),
};

/** 흰 · 크림 칸 — 흰 QR 판이 칸과 붙어 보이지 않게 테두리를 두른다 */
export const isLightTone = (t: Tv2Tone): boolean => t === "white" || t === "cream";

// 칸 위 글 · 상자(칸 색 변수) — 문자열 그대로 적어야 Tailwind 가 찾는다
export const INK = "text-[color:var(--ci)]";
export const INK2 = "text-[color:var(--pi2)]";
export const INK3 = "text-[color:var(--pi3)]";
export const BOX = "bg-[color:var(--pbox)]";
export const BOX2 = "bg-[color:var(--pbox2)]";
/** 칸 위 꽉 찬 판 — 칸 글 색으로 칠하고 글은 칸 색(대비가 가장 크다) */
export const SOLID = "bg-[color:var(--ci)] text-[color:var(--c)]";

/** TV 2번 화면 바탕 — 아주 어두운 남색 위 왼쪽 가운데에 은은한 민트 빛 한 겹(움직이지 않음) */
export const TV2_SCREEN_BG: CSSProperties = {
  backgroundColor: "#07090C",
  backgroundImage: "radial-gradient(1100px 700px at 28% 45%, rgba(47,211,167,0.07), transparent 70%)",
};

/** 🎄 크리스마스 날의 TV 2번 바탕 — 상록 초록빛 밤 · 위에서 내려오는 따뜻한 전구 빛 · 오른쪽 아래 벨벳 빨강(움직이지 않음) */
export const TV2_XMAS_SCREEN_BG: CSSProperties = {
  backgroundColor: "#06110D",
  backgroundImage: [
    "radial-gradient(1000px 420px at 50% -6%, rgba(255,196,96,0.16), transparent 72%)",
    "radial-gradient(1100px 720px at 24% 58%, rgba(28,122,76,0.16), transparent 72%)",
    "radial-gradient(900px 620px at 94% 104%, rgba(170,22,44,0.16), transparent 70%)",
  ].join(", "),
};

/** 색 칸 위 3D 아이콘 · 선수 사진 그림자(움직이지 않음) */
export const TV2_ICON_SHADOW: CSSProperties = { filter: "drop-shadow(0 22px 28px rgba(0,0,0,0.28))" };

/** 포스터 · 오른쪽 기둥 바탕 */
export const TV2_POSTER_BG: CSSProperties = {
  backgroundImage: "linear-gradient(160deg, #131A20, #0C1115 60%)",
  boxShadow: "0 30px 80px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.06)",
};
export const TV2_RAIL_BG: CSSProperties = {
  backgroundImage: "linear-gradient(170deg, #121920, #0C1115 70%)",
  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.06)",
};
/** 🎄 크리스마스 날 — 포스터 · 기둥 바탕을 짙은 상록빛으로 · 테두리에 금실 한 줄 */
export const TV2_XMAS_POSTER_BG: CSSProperties = {
  backgroundImage: "linear-gradient(160deg, #12201A, #0A1411 60%)",
  boxShadow: "0 30px 80px rgba(0,0,0,0.5), inset 0 0 0 1.5px rgba(232,190,94,0.22), inset 0 1px 0 rgba(255,236,180,0.1)",
};
export const TV2_XMAS_RAIL_BG: CSSProperties = {
  backgroundImage: "linear-gradient(170deg, #12201A, #0A1411 70%)",
  boxShadow: "inset 0 0 0 1.5px rgba(232,190,94,0.2), inset 0 1px 0 rgba(255,236,180,0.08)",
};

// ───────────────────────── 글 크기 단계 ─────────────────────────
/** 왼쪽 글 — 칩 · 상황 · 제목 두 줄 · 답 · 내용 세 줄 · 맺는 한 줄(맨 아래로). 줄 높이는 cn 에서 크기 뒤에 붙인다(tailwind-merge) */
export const POSTER_LEFT = [
  {
    chip: "px-[22px] py-3",
    kicker: "mt-[34px] text-[34px]",
    hook: "mt-3.5 text-[92px]",
    hl: "mt-3 rounded-[22px] px-[22px] pb-2",
    answer: "mt-[26px] text-[44px]",
    proofs: "mt-10 gap-5",
    proof: "gap-[18px] text-[34px]",
    check: "h-[46px] w-[46px]",
    checkIcon: "h-[26px] w-[26px]",
    ease: "pt-2 text-[30px]",
    shield: "h-[34px] w-[34px]",
  },
  {
    chip: "px-5 py-2.5",
    kicker: "mt-7 text-[32px]",
    hook: "mt-3 text-[84px]",
    hl: "mt-2.5 rounded-[20px] px-5 pb-2",
    answer: "mt-6 text-[40px]",
    proofs: "mt-8 gap-4",
    proof: "gap-4 text-[32px]",
    check: "h-[42px] w-[42px]",
    checkIcon: "h-6 w-6",
    ease: "pt-2 text-[30px]",
    shield: "h-8 w-8",
  },
  {
    chip: "px-5 py-2",
    kicker: "mt-6 text-[30px]",
    hook: "mt-2.5 text-[76px]",
    hl: "mt-2 rounded-[18px] px-[18px] pb-1.5",
    answer: "mt-5 text-[38px]",
    proofs: "mt-7 gap-3.5",
    proof: "gap-3.5 text-[30px]",
    check: "h-10 w-10",
    checkIcon: "h-[22px] w-[22px]",
    ease: "pt-2 text-[28px]",
    shield: "h-[30px] w-[30px]",
  },
  {
    chip: "px-[18px] py-2",
    kicker: "mt-5 text-[28px]",
    hook: "mt-2 text-[68px]",
    hl: "mt-2 rounded-2xl px-4 pb-1.5",
    answer: "mt-4 text-[34px]",
    proofs: "mt-6 gap-3",
    proof: "gap-3 text-[28px]",
    check: "h-9 w-9",
    checkIcon: "h-5 w-5",
    ease: "pt-2 text-[28px]",
    shield: "h-7 w-7",
  },
  {
    chip: "px-4 py-1.5",
    kicker: "mt-4 text-[28px]",
    hook: "mt-1.5 text-[60px]",
    hl: "mt-1.5 rounded-2xl px-3.5 pb-1",
    answer: "mt-3 text-[32px]",
    proofs: "mt-5 gap-2",
    proof: "gap-3 text-[28px]",
    check: "h-[34px] w-[34px]",
    checkIcon: "h-[18px] w-[18px]",
    ease: "pt-2 text-[28px]",
    shield: "h-7 w-7",
  },
] as const;

/** 오른쪽 색 칸 — QR 판(넉넉한 날은 크게 · 멀리서도 카메라가 잡게) · 칸 안쪽 여백 */
export const POSTER_QR = [
  { qr: 150, pad: "gap-[22px] px-[22px] py-[18px]", cap: "text-[34px]", oneLine: false, panel: "px-9 pb-9 pt-11", gap: "gap-6" },
  { qr: 132, pad: "gap-5 px-5 py-4", cap: "text-[32px]", oneLine: false, panel: "px-8 pb-8 pt-10", gap: "gap-5" },
  { qr: 120, pad: "gap-[18px] px-[18px] py-3.5", cap: "text-[30px]", oneLine: false, panel: "px-8 pb-7 pt-9", gap: "gap-4" },
  { qr: 108, pad: "gap-4 px-4 py-3", cap: "text-[30px]", oneLine: true, panel: "px-7 pb-7 pt-8", gap: "gap-4" },
  { qr: 100, pad: "gap-4 px-4 py-3", cap: "text-[28px]", oneLine: true, panel: "px-7 pb-6 pt-7", gap: "gap-3" },
] as const;

/** 색 칸 위 3D 아이콘 크기(단계마다 · 4단계는 아이콘 없이) — 그림마다 기본 크기에 곱한다 */
export const HERO_ICON_SCALE = [1, 0.84, 0.7, 0.56, 0] as const;

/** 단계별 값 고르기 — [넉넉, …, 가장 촘촘] 다섯 칸 */
export const pickLevel = <T,>(level: Tv2Level, values: readonly [T, T, T, T, T]): T => values[level];

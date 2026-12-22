/**
 * 라이브보드 TV 2번 카드(「체육관 공지사항」 GymNoticeBoard · 「마이복서153」 AppValueReel)가 같이 쓰는 글 크기 단계.
 * 두 탭이 1분씩 번갈아 나오므로 같은 값을 한 곳에 둔다(예전엔 두 파일에 같은 표를 따로 적어 두었다).
 *
 * 2026-12-22 대표님 「라이브 보드2번도 업그레이드 하자 현재 공지사항용」 — 아래 띠가 다섯 줄에서 세 줄로 줄며(12/21 사이니지 업그레이드)
 *   카드가 약 120px 커졌는데 글 · 그림은 예전 크기 그대로라 왼쪽 글 아래 · 그림 칸 위아래가 비어 보였다.
 *   → 맨 앞에 넉넉한 단계(0)를 더했다. 1~4 단계는 예전 0~3 단계 그대로(칸이 좁은 날은 예전처럼 줄어든다).
 * 고르는 법은 예전과 같다: 그린 뒤 넘치면(높이든 너비든 1px 이라도) 그쪽만 한 단계 작게 — 왼쪽 글과 오른쪽 그림 · QR 을 따로 잰다.
 * 글자는 28px 이상.
 */
import type { CSSProperties } from "react";

/** 0 = 넉넉(2026-12-22) · 1 = 예전 0 · 2 · 3 = 촘촘 · 4 = 가장 촘촘(그림의 서버 숫자 칸까지 뺀다) */
export type Tv2Level = 0 | 1 | 2 | 3 | 4;

export const TV2_MAX_LEVEL: Tv2Level = 4;

export const nextTv2Level = (l: Tv2Level): Tv2Level => (l < TV2_MAX_LEVEL ? ((l + 1) as Tv2Level) : l);

/** 넘침 — 높이 · 너비 모두(한 줄로 쓰는 상황 · 제목 · 답이 칸보다 길면 한 단계 작게) */
export const overflows = (el: HTMLElement | null): boolean =>
  !!el && (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth);

/** 그림 칸 안쪽 판의 높이 넘침 — 행사 카드처럼 판이 자기 넘침을 잘라 숨기면(번지는 빛 때문에 overflow-hidden) 바깥 칸에서는 넘침이 안 보여
 *  메달 · 날짜가 위아래로 잘린 채 남았다(2026-12-22 캡처). 너비는 재지 않는다 — 번지는 빛이 일부러 판 밖으로 나가 있다. */
export const overflowsY = (el: Element | null | undefined): boolean =>
  el instanceof HTMLElement && el.scrollHeight > el.clientHeight;

/** 오른쪽 그림 칸이 넘치나 — 바깥 칸(높이 · 너비) + 안쪽 판(높이) */
export const visualOverflows = (el: HTMLElement | null): boolean => overflows(el) || overflowsY(el?.firstElementChild);

/** 왼쪽 글 — 상황 · 제목 두 줄 · 답 / 내용 세 줄 / 맺는 한 줄 (세 묶음이 칸 높이에 고르게 놓인다) */
export const TV2_FIT_LEFT = [
  {
    kicker: "text-[34px]",
    hook: "mt-2 text-[68px] leading-[1.1]",
    answer: "mt-3 text-[42px]",
    proofs: "mt-6 space-y-3",
    proof: "text-[32px] leading-snug",
    chip: "h-10 w-10",
    check: "h-6 w-6",
    ease: "pt-6",
    pill: "py-2.5",
  },
  {
    kicker: "text-[32px]",
    hook: "mt-1.5 text-[60px] leading-[1.12]",
    answer: "mt-2.5 text-[40px]",
    proofs: "mt-2.5 space-y-1.5",
    proof: "text-[30px] leading-snug",
    chip: "h-8 w-8",
    check: "h-5 w-5",
    ease: "pt-2.5",
    pill: "py-2",
  },
  {
    kicker: "text-[30px]",
    hook: "mt-1.5 text-[52px] leading-[1.12]",
    answer: "mt-2.5 text-[35px]",
    proofs: "mt-2.5 space-y-1",
    proof: "text-[29px] leading-snug",
    chip: "h-7 w-7",
    check: "h-[18px] w-[18px]",
    ease: "pt-2.5",
    pill: "py-2",
  },
  {
    kicker: "text-[28px]",
    hook: "mt-1 text-[48px] leading-[1.12]",
    answer: "mt-2 text-[34px]",
    proofs: "mt-2 space-y-1",
    proof: "text-[28px] leading-snug",
    chip: "h-7 w-7",
    check: "h-[18px] w-[18px]",
    ease: "pt-2",
    pill: "py-1.5",
  },
  {
    kicker: "text-[28px]",
    hook: "mt-1 text-[44px] leading-[1.1]",
    answer: "mt-1.5 text-[32px]",
    proofs: "mt-1.5 space-y-0.5",
    proof: "text-[28px] leading-tight",
    chip: "h-7 w-7",
    check: "h-[18px] w-[18px]",
    ease: "pt-1.5",
    pill: "py-1.5",
  },
] as const;

/** 오른쪽 QR — 넉넉한 날은 크게(멀리서도 카메라가 잡게) */
export const TV2_FIT_QR = [
  { qr: 148, oneLine: false },
  { qr: 120, oneLine: false },
  { qr: 108, oneLine: true },
  { qr: 100, oneLine: true },
  { qr: 92, oneLine: true },
] as const;

/** 카드 바탕 — 예전 어두운 대각선 바탕(gray-900 → 검정) 위에 왼쪽 위 · 오른쪽 아래로 은은하게 번지는 민트 빛.
 *  움직이지 않는 바탕 그림 한 장이라 TV 가 다시 칠하지 않는다(TV 가볍게에서도 그대로) · 글 위를 덮지 않게 카드 자신의 바탕으로 칠한다. */
export const TV2_CARD_BG: CSSProperties = {
  backgroundImage: [
    "radial-gradient(60% 75% at 0% 0%, hsl(var(--primary) / 0.13), transparent 70%)",
    "radial-gradient(45% 60% at 100% 100%, hsl(var(--primary) / 0.07), transparent 70%)",
    "linear-gradient(to bottom right, #111827, rgb(17 24 39 / 0.95), #000)",
  ].join(", "),
};

/** 오른쪽 그림 칸 — 위가 조금 밝은 판 */
export const tv2PanelBase =
  "flex h-full min-h-0 flex-col justify-center rounded-3xl bg-gradient-to-b from-white/[0.07] to-white/[0.02] ring-1 ring-inset ring-white/10";

export const tv2PanelPad = (level: Tv2Level): string => (level === 0 ? "p-6" : level === 1 ? "p-5" : "p-4");

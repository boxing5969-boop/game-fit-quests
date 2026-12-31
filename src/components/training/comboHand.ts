/** 콤보 글자 색 — 앞손 초록 · 뒷손 빨강 · 피하기와 발은 검정 (콤보 구령 · 문서 110). 글자의 text-primary 는 한 톤 진한 민트다(tailwind textColor) */
import type { Hand } from "@/lib/comboCall";

export const HAND_CLS: Readonly<Record<Hand, string>> = { l: "text-primary", r: "text-red-600", b: "text-foreground" };

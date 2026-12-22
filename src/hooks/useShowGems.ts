import { useKidsMode } from "@/hooks/useKidsMode";

/** 챔피언 머니 보상 글을 보여 줄지 — 쓸 곳(캐릭터)이 있는 아이 화면만. 성인에게는 지급은 그대로, 글만 뺀다 (2026-12-22 대표님 · 문서 95) */
export const useShowGems = (): boolean => useKidsMode().on;

/**
 * 🎄 크리스마스 옷을 입었나 — TV 화면(LiveBoardPage → Tv2Screen)이 xmasSkinOn(기간 · ?xmas=)으로 정해 내려 준다.
 * 기본은 꺼짐(시험 · 다른 화면은 예전 그대로). 장식 부품은 XmasDecor.tsx.
 */
import { createContext, useContext } from "react";

const XmasCtx = createContext(false);
export const XmasProvider = XmasCtx.Provider;
export const useXmas = (): boolean => useContext(XmasCtx);
